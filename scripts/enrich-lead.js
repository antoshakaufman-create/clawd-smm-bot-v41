/**
 * Обогащение лида: поиск описания и формирование скрипта для коммуникации
 * ИСПОЛЬЗУЕТ ТОЛЬКО HTML СКРАПИНГ - БЕЗ AI
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axios from "axios";
import * as cheerio from "cheerio";
import { contacts, db } from "../database/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const _config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

/**
 * Скрапинг описания с сайта компании
 */
async function scrapeSiteDescription(url) {
  if (!url) return null;

  try {
    const response = await axios.get(url, {
      timeout: 5000,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    const $ = cheerio.load(response.data);

    // 1. Пытаемся взять Meta Description
    let desc = $('meta[name="description"]').attr("content");

    // 2. Если нет, берем первый параграф с хорошей длиной
    if (!desc || desc.length < 50) {
      const paragraphs = $("p").filter(function () {
        return $(this).text().length > 50 && $(this).text().length < 300;
      });
      if (paragraphs.length > 0) {
        desc = paragraphs.first().text().trim();
      }
    }

    // 3. Если нет, берем Title
    if (!desc || desc.length < 50) {
      desc = $("title").text();
    }

    // 4. Если ничего не помогло, берем h1
    if (!desc || desc.length < 50) {
      desc = $("h1").first().text().trim();
    }

    return desc?.substring(0, 500) || null;
  } catch (e) {
    console.error(`   ⚠️ Ошибка скрапинга ${url}: ${e.message}`);
    return null;
  }
}

/**
 * Поиск описания компании через скрапинг её сайта
 */
async function findCompanyDescription(contact) {
  console.log(`   🔍 Скрапинг сайта: ${contact.website || contact.company_name}`);

  let description = contact.description || "";

  // Если есть сайт - скрапим его
  if (contact.website) {
    const scrapedDesc = await scrapeSiteDescription(contact.website);
    if (scrapedDesc && scrapedDesc.length > 50) {
      description = scrapedDesc;
      console.log(`   ✅ Описание найдено: ${description.substring(0, 100)}...`);
      return description;
    }
  }

  // Если сайт недоступен или нет описания - используем то, что есть
  if (contact.company_name && contact.industry) {
    description = `${contact.company_name} - компания в сфере ${contact.industry}`;
    console.log(`   ℹ️ Используем базовое описание на основе индустрии`);
  }

  return description;
}

/**
 * Генерация скрипта для начала коммуникации (БЕЗ AI)
 */
function generateCommunicationScript(contact) {
  console.log(`   💬 Генерация скрипта для: ${contact.name || contact.company_name}`);

  const hook = contact.description
    ? `Вижу, что вы занимаетесь: ${contact.description.substring(0, 100)}...`
    : `Вижу интересный проект у ${contact.company_name || contact.company_name}`;

  const industry = contact.industry || "вашей сферы";

  return `Здравствуйте, ${contact.name || "Коллега"}! 👋

${hook}

Мы помогаем компаниям в сфере ${industry} приводить клиентов через Telegram-ботов и AI-контент.

Хотите, покажу кейсы конкурентов?`.trim();
}

/**
 * Обогащение одного лида
 */
async function enrichLead(contact) {
  console.log(`\n📋 Обогащение лида: ${contact.name || contact.company_name}`);

  let updated = false;

  // 1. Поиск описания через скрапинг
  if (!contact.description || contact.description.length < 50) {
    const description = await findCompanyDescription(contact);
    if (description && description.length > 50) {
      contacts.updateDescription.run(description, contact.id);
      updated = true;
    }
  }

  // 2. Генерация скрипта для коммуникации
  const script = generateCommunicationScript(contact);
  if (script) {
    // Сохраняем скрипт в notes или создаем отдельное поле
    const currentNotes = contact.notes || "";
    const scriptNote = `\n\n--- OUTREACH SCRIPT ---\n${script}`;
    contacts.updateNotes.run(currentNotes + scriptNote, contact.id);
    updated = true;
    console.log(`   ✅ Скрипт сгенерирован`);
  }

  return updated;
}

/**
 * Основная функция обогащения
 */
async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  Обогащение лидов - Скрапинг сайтов и скрипты ║");
  console.log("╚══════════════════════════════════════════════════╝\n");

  // Получаем валидированные лиды без скриптов
  const leadsToEnrich = db
    .prepare(`
    SELECT * FROM contacts
    WHERE validation_status = 'validated'
      AND outreach_status = 'pending'
      AND (description IS NULL OR LENGTH(description) < 50 OR notes NOT LIKE '%OUTREACH SCRIPT%')
    ORDER BY quality_score DESC
    LIMIT 20
  `)
    .all();

  console.log(`📋 Найдено лидов для обогащения: ${leadsToEnrich.length}\n`);

  if (leadsToEnrich.length === 0) {
    console.log("✨ Нет лидов для обогащения");
    return;
  }

  let enriched = 0;

  for (let i = 0; i < leadsToEnrich.length; i++) {
    const lead = leadsToEnrich[i];
    console.log(`[${i + 1}/${leadsToEnrich.length}]`);

    try {
      const updated = await enrichLead(lead);
      if (updated) {
        enriched++;
      }

      // Пауза между запросами
      if (i < leadsToEnrich.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    } catch (error) {
      console.error(`   ❌ Ошибка: ${error.message}`);
    }
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log("📊 Итоги обогащения:");
  console.log(`   Обогащено лидов: ${enriched}`);
  console.log("=".repeat(50));
}

main().catch(console.error);
