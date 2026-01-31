/**
 * Скрипт для фарминга контактов из интернета
 * Источники: Яндекс, 2GIS, VK, Telegram
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axios from "axios";
import * as cheerio from "cheerio";
import puppeteer from "puppeteer";
import { contacts, logs } from "../database/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

/**
 * Фарминг контактов из Яндекс.Справочника
 */
async function farmFromYandex() {
  console.log("🔍 Фарминг из Яндекс.Справочника...");
  let totalFound = 0;

  for (const industry of config.farming.industries) {
    for (const region of config.farming.regions) {
      try {
        const searchUrl = `https://yandex.ru/search/?text=${encodeURIComponent(`${industry} ${region} instagram`)}&lr=213`;

        const response = await axios.get(searchUrl, {
          headers: {
            "User-Agent": getRandomUserAgent(),
            Accept: "text/html,application/xhtml+xml",
          },
          timeout: 10000,
        });

        const $ = cheerio.load(response.data);

        // Парсим результаты поиска
        $(".organic").each((_index, element) => {
          const $el = $(element);

          const name = $el.find(".organic__title").first().text().trim();
          const link = $el.find("a").first().attr("href");
          const description = $el.find(".organic__text").first().text().trim();

          // Проверка blacklist
          const nameLower = name.toLowerCase();
          const descriptionLower = description.toLowerCase();
          const isBlacklisted = config.farming.blacklist?.some((keyword) =>
            nameLower.includes(keyword) || descriptionLower.includes(keyword)
          );

          if (isBlacklisted) {
            console.log(`   ⏭️ BLACKLIST: Пропускаем ${name}`);
            // Пропускаем этот контакт
            return;
          }

          if (name && link) {
            try {
              // Попытка вставить контакт
              contacts.insert.run(
                name,
                extractCompanyName(description),
                industry,
                region,
                null, // telegram_id (нужна валидация)
                null, // telegram_username
                0,
                null, // phone
                extractEmail(description),
                link.startsWith("http") ? link : `https://yandex.ru${link}`,
                null, // instagram
                0,
                null, // vk
                description,
                "yandex",
                searchUrl,
                "pending",
                "pending",
                0,
                null,
              );
              totalFound++;
            } catch (_error) {
              // Дубликат telegram_id или другая ошибка
            }
          }
        });

        await sleep(config.farming.delayBetweenRequests);
      } catch (error) {
        console.error(`Ошибка при парсинге Яндекс: ${error.message}`);
      }
    }
  }

  logs.insertFarmLog.run("yandex", "", totalFound);
  console.log(`✅ Найдено контактов в Яндекс: ${totalFound}`);
  return totalFound;
}

/**
 * Фарминг контактов из 2GIS
 */
async function farmFrom2GIS() {
  console.log("🗺️ Фарминг из 2GIS...");
  let totalFound = 0;

  for (const region of config.farming.regions) {
    for (const industry of config.farming.industries.slice(0, 3)) {
      // Первые 3 индустрии
      try {
        const searchUrl = `https://2gis.ru/${region}/search/${encodeURIComponent(industry)}`;

        const response = await axios.get(searchUrl, {
          headers: {
            "User-Agent": getRandomUserAgent(),
            Accept: "application/json",
          },
          timeout: 10000,
        });

        // 2GIS API возвращает JSON
        const data = response.data;

        if (data.result && Array.isArray(data.result)) {
          for (const item of data.result.slice(0, 20)) {
            const name = item.name || "";
            const _address = item.address_name || region;
            const contactInfo = item.contacts || {};
            const link = `https://2gis.ru${item.detail_url || ""}`;
            const description = item.description || "";

            // Проверка blacklist
            const nameLower = name.toLowerCase();
            const descriptionLower = description.toLowerCase();
            const isBlacklisted = config.farming.blacklist?.some((keyword) =>
              nameLower.includes(keyword) || descriptionLower.includes(keyword)
            );

            if (isBlacklisted) {
              console.log(`   ⏭️ BLACKLIST: Пропускаем ${name}`);
              continue;
            }

            try {
              contacts.insert.run(
                name,
                name,
                industry,
                region,
                null,
                null,
                0,
                contactInfo.phone || null,
                contactInfo.email || null,
                link,
                null,
                0,
                null,
                description,
                "2gis",
                searchUrl,
                "pending",
                "pending",
                0,
                null,
              );
              totalFound++;
            } catch (_error) {
              // Дубликат
            }
          }
        }

        await sleep(config.farming.delayBetweenRequests);
      } catch (error) {
        console.error(`Ошибка при парсинге 2GIS: ${error.message}`);
      }
    }
  }

  logs.insertFarmLog.run("2gis", "", totalFound);
  console.log(`✅ Найдено контактов в 2GIS: ${totalFound}`);
  return totalFound;
}

/**
 * Фарминг контактов из VK групп
 */
async function farmFromVK() {
  console.log("💬 Фарминг из VK...");
  let totalFound = 0;

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });

        for (const query of ["интернет-магазин", "салон красоты", "строительство"]) {
      try {
        const searchUrl = `https://vk.com/search?c[group]=1&c[section]=groups&c[q]=${encodeURIComponent(query)}&c[per_page]=20`;

        await page.goto(searchUrl, { waitUntil: "networkidle0", timeout: 30000 });
        await sleep(3000);

        const groups = await page.evaluate(() => {
          const items = document.querySelectorAll(".GroupItem");
          const results = [];

          items.forEach((item) => {
            const nameEl = item.querySelector(".GroupItem__title");
            const linkEl = item.querySelector("a");
            const membersEl = item.querySelector(".GroupItem__membersCount");
            const descEl = item.querySelector(".GroupItem__description");

            if (nameEl && linkEl) {
              results.push({
                name: nameEl.textContent.trim(),
                link: linkEl.href,
                members: membersEl ? parseMembers(membersEl.textContent) : 0,
                description: descEl ? descEl.textContent.trim() : "",
              });
            }
          });

          return results;
        });

        for (const group of groups) {
          if (group.members < 100) continue; // Пропускаем маленькие группы

          try {
            // Парсим ID группы из ссылки
            const groupId = extractGroupId(group.link);

            contacts.insert.run(
              group.name,
              group.name,
              "Ритейл",
              "Россия",
              null,
              null,
              group.members,
              null,
              null,
              group.link,
              null,
              0,
              `https://vk.com/${groupId}`,
              group.description,
              "vk",
              searchUrl,
              "pending",
              "pending",
              0,
              null,
            );
            totalFound++;
          } catch (_error) {
            // Дубликат
          }
        }

        await sleep(config.farming.delayBetweenRequests);
      } catch (error) {
        console.error(`Ошибка при парсинге VK для "${query}": ${error.message}`);
      }
    }
  } finally {
    await browser.close();
  }

  logs.insertFarmLog.run("vk", "", totalFound);
  console.log(`✅ Найдено контактов в VK: ${totalFound}`);
  return totalFound;
}

/**
 * Фарминг контактов из Telegram каналов
 */
async function farmFromTelegram() {
  console.log("📱 Фарминг из Telegram...");
  let totalFound = 0;

  // Используем публичный API для поиска каналов
  for (const keyword of ["бизнес", "предпринимательство", "маркетинг", "smm", "instagram"]) {
    try {
      const searchUrl = `https://t.me/s/${keyword}`;

      const response = await axios.get(searchUrl, {
        headers: {
          "User-Agent": getRandomUserAgent(),
        },
        timeout: 10000,
      });

      const $ = cheerio.load(response.data);

      // Парсим информацию о канале
      const channelName = $(".tgme_page_title").first().text().trim();
      const channelUsername = $(".tgme_page_header_link").text().trim().replace("@", "");
      const subscribersText = $(".tgme_page_extra").first().text();
      const subscribers = parseSubscribers(subscribersText);
      const description = $(".tgme_page_description").first().text().trim();
      const link = `https://t.me/${channelUsername}`;

      if (channelName && subscribers >= 1000) {
        try {
          contacts.insert.run(
            channelName,
            channelName,
            "IT",
            "Россия",
            channelUsername,
            channelUsername,
            subscribers,
            null,
            null,
            link,
            null,
            0,
            link,
            description,
            "telegram",
            searchUrl,
            "pending",
            "pending",
            0,
            null,
          );
          totalFound++;
        } catch (_error) {
          // Дубликат
        }
      }

      await sleep(config.farming.delayBetweenRequests);
    } catch (error) {
      console.error(`Ошибка при парсинге Telegram для "${keyword}": ${error.message}`);
    }
  }

  logs.insertFarmLog.run("telegram", "", totalFound);
  console.log(`✅ Найдено контактов в Telegram: ${totalFound}`);
  return totalFound;
}

// Вспомогательные функции

function getRandomUserAgent() {
  const agents = config.farming.userAgents;
  return agents[Math.floor(Math.random() * agents.length)];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractCompanyName(text) {
  const match = text.match(/(?:ООО|ИП|ЗАО|АО) «?([^»"]+)»?/);
  return match ? match[1] : text.split(",").slice(0, 2).join(" ");
}

function extractEmail(text) {
  const match = text.match(/[\w.-]+@[\w.-]+\.\w+/);
  return match ? match[0] : null;
}

function extractGroupId(link) {
  const match = link.match(/public\d+|club\d+|group\d+|[\w-]+/);
  return match ? match[0] : "";
}

function parseMembers(text) {
  const match = text.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

function parseSubscribers(text) {
  const match = text.match(/([\d,]+)\s*подпис/);
  if (match) {
    return parseInt(match[1].replace(/,/g, ""), 10);
  }
  return 0;
}

// Главная функция
async function main() {
  console.log("🌾 Запуск фарминга контактов...\n");

  const startTime = Date.now();
  let totalContacts = 0;

  const sources = config.farming.sources.filter((s) => s.enabled).map((s) => s.name);

  for (const source of sources) {
    try {
      switch (source) {
        case "yandex":
          totalContacts += await farmFromYandex();
          break;
        case "2gis":
          totalContacts += await farmFrom2GIS();
          break;
        case "vk_groups":
          totalContacts += await farmFromVK();
          break;
        case "telegram_channels":
          totalContacts += await farmFromTelegram();
          break;
        default:
          console.log(`⚠️ Источник "${source}" не реализован`);
      }
    } catch (error) {
      console.error(`❌ Ошибка при фарме из ${source}: ${error.message}`);
    }
  }

  const duration = Math.round((Date.now() - startTime) / 1000);

  console.log(`\n${"=".repeat(50)}`);
  console.log("📊 Итоги фарминга:");
  console.log(`   Общее количество контактов: ${totalContacts}`);
  console.log(`   Время выполнения: ${duration} сек`);
  console.log(`   В среднем: ${Math.round((totalContacts / duration) * 60)} контактов/мин`);
  console.log("=".repeat(50));
}

// Запуск
main().catch(console.error);
