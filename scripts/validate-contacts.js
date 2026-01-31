/**
 * Скрипт для валидации контактов
 * Проверяет Telegram, Instagram, Email, Phone
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axios from "axios";
import { contacts, logs } from "../database/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

/**
 * Проверка Telegram аккаунта
 */
async function validateTelegram(telegramUsername) {
  if (!telegramUsername) return { valid: false, followers: 0 };

  try {
    const username = telegramUsername.replace("@", "").trim();
    const url = `https://t.me/${username}`;

    const response = await axios.get(url, {
      headers: {
        "User-Agent": config.farming.userAgents[0],
      },
      timeout: 5000,
    });

    if (response.status === 200) {
      // Парсим страницу для извлечения количества подписчиков
      const subscribersMatch = response.data.match(/"count":(\d+)/);
      const followers = subscribersMatch ? parseInt(subscribersMatch[1], 10) : 0;

      // Проверяем, что это не группа/канал (для нас нужны личные аккаунты)
      const isPersonal = response.data.includes("tgme_action_profile_msg");

      return {
        valid: isPersonal && followers >= 100,
        followers,
        isPersonal,
        profileUrl: url,
      };
    }

    return { valid: false, followers: 0 };
  } catch (error) {
    return { valid: false, followers: 0, error: error.message };
  }
}

/**
 * Проверка Instagram аккаунта
 */
async function validateInstagram(instagramHandle) {
  if (!instagramHandle) return { valid: false, followers: 0 };

  try {
    const handle = instagramHandle.replace("@", "").trim();

    // Используем публичный API (без аутентификации)
    const url = `https://www.instagram.com/${handle}/`;

    const response = await axios.get(url, {
      headers: {
        "User-Agent": config.farming.userAgents[0],
      },
      timeout: 5000,
    });

    if (response.status === 200) {
      // Парсим количество подписчиков из метаданных
      const followersMatch = response.data.match(/"edge_followed_by":{"count":(\d+)/);
      const followers = followersMatch ? parseInt(followersMatch[1], 10) : 0;

      return {
        valid: followers >= 500,
        followers,
        profileUrl: url,
      };
    }

    return { valid: false, followers: 0 };
  } catch (_error) {
    // Instagram часто блокирует запросы без аутентификации
    return { valid: false, followers: 0, blocked: true };
  }
}

/**
 * Проверка Email
 */
function validateEmail(email) {
  if (!email) return { valid: false };

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const isValidFormat = emailRegex.test(email);

  // Дополнительная проверка на disposable email
  const disposableDomains = ["tempmail.com", "guerrillamail.com", "mailinator.com"];
  const domain = email.split("@")[1].toLowerCase();
  const isDisposable = disposableDomains.includes(domain);

  return {
    valid: isValidFormat && !isDisposable,
  };
}

/**
 * Проверка телефона (российский формат)
 */
function validatePhone(phone) {
  if (!phone) return { valid: false };

  // Очистка телефона
  const cleaned = phone.replace(/\D/g, "");

  // Российский формат: +7 (XXX) XXX-XX-XX
  const isValid = cleaned.length === 11 && cleaned.startsWith("7");

  return {
    valid: isValid,
    cleaned,
  };
}

/**
 * Проверка сайта
 */
async function validateWebsite(website) {
  if (!website) return { valid: false };

  try {
    const url = website.startsWith("http") ? website : `https://${website}`;

    const response = await axios.head(url, {
      timeout: 5000,
      maxRedirects: 5,
    });

    return {
      valid: response.status === 200,
      finalUrl: response.request.res.responseUrl,
    };
  } catch (error) {
    return { valid: false, error: error.message };
  }
}

/**
 * Валидация одного контакта
 */
async function validateContact(contact) {
  // Проверка blacklist для индустрии
  if (contact.industry) {
    const industryLower = contact.industry.toLowerCase();
    const isBlacklisted = config.farming.blacklist?.some(
      (keyword) =>
        industryLower.includes(keyword) ||
        (contact.company_name && contact.company_name.toLowerCase().includes(keyword)),
    );

    if (isBlacklisted) {
      console.log(`   🚫 BLACKLIST: Индустрия "${contact.industry}" в черном списке`);
      contacts.updateValidationStatus.run("invalid", 0, contact.id);
      return {
        id: contact.id,
        name: contact.name,
        valid: false,
        qualityScore: 0,
        reason: "blacklisted_industry",
      };
    }
  }

  const checks = {
    telegram: null,
    instagram: null,
    email: null,
    phone: null,
    website: null,
  };

  // Проверка Telegram
  if (contact.telegram_username) {
    checks.telegram = await validateTelegram(contact.telegram_username);

    if (checks.telegram && checks.telegram.valid) {
      contacts.updateContact.run(
        contact.name,
        contact.company_name,
        contact.industry,
        contact.city,
        contact.telegram_id,
        contact.telegram_username,
        checks.telegram.followers,
        contact.phone,
        contact.email,
        contact.website,
        contact.instagram,
        contact.instagram_followers,
        contact.vk,
        contact.notes,
        contact.id,
      );
    }
  }

  // Проверка Instagram
  if (contact.instagram) {
    checks.instagram = await validateInstagram(contact.instagram);

    if (checks.instagram && checks.instagram.followers > 0) {
      contacts.updateContact.run(
        contact.name,
        contact.company_name,
        contact.industry,
        contact.city,
        contact.telegram_id,
        contact.telegram_username,
        contact.telegram_followers,
        contact.phone,
        contact.email,
        contact.website,
        contact.instagram,
        checks.instagram.followers,
        contact.vk,
        contact.notes,
        contact.id,
      );
    }
  }

  // Проверка Email
  if (contact.email) {
    checks.email = validateEmail(contact.email);
  }

  // Проверка телефона
  if (contact.phone) {
    checks.phone = validatePhone(contact.phone);
  }

  // Проверка сайта
  if (contact.website) {
    checks.website = await validateWebsite(contact.website);
  }

  // Оценка качества (БЕЗ AI - только проверки)
  let qualityScore = 0;

  if (checks.telegram?.valid) {
    qualityScore += 10;
    // Бонус за много подписчиков
    if (checks.telegram.followers >= 1000) qualityScore += 10;
    if (checks.telegram.followers >= 5000) qualityScore += 15;
  }
  if (checks.instagram?.valid) {
    qualityScore += 10;
    // Бонус за много подписчиков
    if (checks.instagram.followers >= 1000) qualityScore += 10;
    if (checks.instagram.followers >= 5000) qualityScore += 15;
  }
  if (checks.email?.valid) qualityScore += 5;
  if (checks.phone?.valid) qualityScore += 5;
  if (checks.website?.valid) qualityScore += 10;
  if (contact.description && contact.description.length > 50) qualityScore += 10;
  if (contact.industry) qualityScore += 5;

  // Сохранение результатов
  const isValid = qualityScore >= 40; // Минимальный порог

  // Очистка checks от null значений для JSON
  const cleanedChecks = {};
  for (const [key, value] of Object.entries(checks)) {
    if (value !== null && value !== undefined) {
      cleanedChecks[key] = value;
    }
  }

  contacts.updateValidationStatus.run(isValid ? "validated" : "invalid", qualityScore, contact.id);

  logs.insertValidationLog.run(
    contact.id,
    JSON.stringify(cleanedChecks),
    isValid ? 1 : 0, // SQLite boolean как integer
    `Quality Score: ${qualityScore}`,
  );

  return {
    id: contact.id,
    name: contact.name,
    valid: isValid,
    qualityScore,
    checks,
  };
}

/**
 * Основная функция валидации
 */
async function main() {
  console.log("✅ Запуск валидации контактов...\n");

  const startTime = Date.now();
  const maxContacts = 50; // Количество контактов для валидации за раз

  // Получаем контакты, которые нужно валидировать
  const contactsToValidate = contacts.selectPendingValidation.all("pending", maxContacts);

  console.log(`📋 Найдено контактов для валидации: ${contactsToValidate.length}\n`);

  if (contactsToValidate.length === 0) {
    console.log("✨ Нет контактов для валидации. Запустите фармер contacts.");
    return;
  }

  let validated = 0;
  let invalid = 0;

  for (let i = 0; i < contactsToValidate.length; i++) {
    const contact = contactsToValidate[i];
    console.log(
      `[${i + 1}/${contactsToValidate.length}] Валидация: ${contact.name || contact.company_name}...`,
    );

    try {
      const result = await validateContact(contact);

      if (result && result.valid !== undefined) {
        if (result.valid) {
          console.log(`   ✅ Валидный (Score: ${result.qualityScore})`);
          validated++;
        } else {
          console.log(`   ❌ Невалидный (Score: ${result.qualityScore})`);
          invalid++;
        }
      } else {
        console.error(`   ❌ Некорректный результат валидации`);
        invalid++;
      }

      // Пауза между запросами
      await sleep(1000);
    } catch (error) {
      console.error(`   ❌ Ошибка: ${error.message}`);
      console.error(`   Stack: ${error.stack}`);
      invalid++;
    }
  }

  const duration = Math.round((Date.now() - startTime) / 1000);
  const stats = contacts.getStats.get();

  console.log(`\n${"=".repeat(50)}`);
  console.log("📊 Итоги валидации:");
  console.log(`   Валидных контактов: ${validated}`);
  console.log(`   Невалидных: ${invalid}`);
  console.log(`   Время выполнения: ${duration} сек`);
  console.log(`   Средняя скорость: ${Math.round((validated / duration) * 60)} контактов/мин`);
  console.log("\n📈 Общая статистика базы:");
  console.log(`   Всего контактов: ${stats.total}`);
  console.log(`   Валидировано: ${stats.validated}`);
  console.log(`   Средний quality score: ${Math.round(stats.avg_quality || 0)}`);
  console.log("=".repeat(50));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Запуск
main().catch(console.error);
