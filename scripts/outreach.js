/**
 * Скрипт для outreach сообщений
 * Отправляет персонализированные сообщения через Clawdbot
 * БЕЗ AI - использует только шаблоны
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axios from "axios";
import { contacts, messages } from "../database/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

// Clawdbot Gateway API
const clawdbotGatewayUrl = `http://${config.server.host}:${config.server.port}`;

/**
 * Генерация простого шаблонного сообщения (БЕЗ AI)
 */
function generateSimpleTemplate(contact) {
  // Если есть описание с сайта - используем его, иначе общая фраза
  const hook = contact.description
    ? `Вижу, что вы занимаетесь: ${contact.description.substring(0, 100)}...`
    : `Вижу интересный проект у ${contact.company_name || contact.company_name}`;

  const industry = contact.industry || "авто/ритейла";

  return `Здравствуйте, ${contact.name || "Коллега"}! 👋

${hook}

Мы помогаем компаниям в сфере ${industry} приводить клиентов через Telegram-ботов и AI-контент.

Хотите, покажу кейсы конкурентов?`.trim();
}

/**
 * Отправка сообщения через Clawdbot Gateway
 */
async function sendMessageViaClawdbot(telegramUsername, message) {
  if (!telegramUsername) {
    throw new Error("Нет Telegram username для отправки");
  }

  try {
    const response = await axios.post(
      `${clawdbotGatewayUrl}/api/send`,
      {
        platform: "telegram",
        recipient: telegramUsername.replace("@", ""),
        message: message,
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      },
    );

    return {
      success: true,
      data: response.data,
    };
  } catch (error) {
    if (error.response) {
      return {
        success: false,
        error: error.response.data,
        status: error.response.status,
      };
    } else {
      return {
        success: false,
        error: error.message,
      };
    }
  }
}

/**
 * Отправка outreach одному контакту С АНТИ-СПАМ ФИЛЬТРАМИ
 */
async function sendOutreach(contact) {
  console.log(
    `📤 Отправка: ${contact.name || contact.company_name} (@${contact.telegram_username})`,
  );

  // ============================================
  // АНТИ-СПАМ GATE (Если не прошел - НЕ СЛАТЬ)
  // ============================================

  // 1. Нет данных для письма -> Выход
  if (!contact.telegram_username && !contact.email) {
    console.log(`[SPAM BLOCK] No contact info for ${contact.company_name}`);
    return { skipped: true, reason: "no_contact_info" };
  }

  // 2. Нет описания или сайта -> Выход (Слишком малый информации)
  if (!contact.description && !contact.website) {
    console.log(`[SPAM BLOCK] Empty description for ${contact.company_name}`);
    return { skipped: true, reason: "no_description" };
  }

  // 3. Нет Telegram username -> Выход
  if (!contact.telegram_username) {
    console.log(`[SPAM BLOCK] No Telegram username for ${contact.company_name}`);
    return { skipped: true, reason: "no_telegram" };
  }

  // 4. Слишком маленький ТГ -> Выход (Слишком мелкий клиент)
  if (contact.telegram_followers && contact.telegram_followers < 500) {
    console.log(
      `[SPAM BLOCK] Too few Telegram followers (${contact.telegram_followers}) for ${contact.company_name}`,
    );
    return { skipped: true, reason: "too_few_followers" };
  }
  // ============================================

  // Проверка рабочих часов
  if (!isWorkingHours()) {
    console.log("   ⏰ Вне рабочих часов. Пропускаем.");
    return { skipped: true, reason: "outside_working_hours" };
  }

  // Генерация простого шаблонного сообщения (БЕЗ AI)
  console.log("   💬 Генерация шаблонного сообщения...");
  const message = generateSimpleTemplate(contact);
  console.log(`   ${message.substring(0, 100)}...`);

  // Отправка через Clawdbot
  console.log("   🚀 Отправка через Clawdbot...");
  const result = await sendMessageViaClawdbot(contact.telegram_username, message);

  if (result.success) {
    // Обновляем статус в базе
    contacts.updateOutreachStatus.run("sent", contact.id);

    // Сохраняем сообщение в историю
    messages.insert.run(contact.id, message);

    console.log("   ✅ Успешно отправлено!");

    return {
      success: true,
      contactId: contact.id,
      message,
    };
  } else {
    console.error(`   ❌ Ошибка отправки: ${result.error}`);

    // Если аккаунт не найден или заблокирован
    if (result.status === 404 || result.error?.includes("not found")) {
      contacts.updateValidationStatus.run("invalid", 0, contact.id);
    }

    return {
      success: false,
      error: result.error,
    };
  }
}

/**
 * Проверка рабочих часов
 */
function isWorkingHours() {
  const now = new Date();
  const timezone = config.outreach.timezone || "Europe/Moscow";

  const options = {
    timeZone: timezone,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  };

  const timeStr = now.toLocaleString("ru-RU", options);
  const hour = parseInt(timeStr.split(":")[0], 10);
  const dayOfWeek = now.getDay();

  const workingHours = config.outreach.workingHours || { start: 10, end: 19 };

  // Проверка часа
  if (hour < workingHours.start || hour >= workingHours.end) {
    return false;
  }

  // Проверка выходных (0 = воскресенье, 6 = суббота)
  if (!workingHours.weekends && (dayOfWeek === 0 || dayOfWeek === 6)) {
    return false;
  }

  return true;
}

/**
 * Обработка ответа клиента (БЕЗ AI - простые ответы)
 */
async function handleClientResponse(contact, response) {
  console.log(`💬 Ответ от ${contact.name}: ${response}`);

  // Сохраняем ответ в базу
  const lastMessage = messages.getConversation.all(contact.id).pop();
  if (lastMessage) {
    messages.updateResponse.run(response, lastMessage.id);

    // Обновляем статус лида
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
      contact.instagram_followers,
      contact.vk,
      contact.notes,
      contact.id,
    );
  }

  contacts.updateOutreachStatus.run("responded", contact.id);

  // Простой ответ на интерес (БЕЗ AI)
  try {
    const reply = generateSimpleResponse(response);

    // Отправляем ответ
    await sendMessageViaClawdbot(contact.telegram_username, reply);

    // Сохраняем в историю
    messages.insert.run(contact.id, reply);

    console.log("   ✅ Ответ отправлен");
  } catch (error) {
    console.error("   ❌ Ошибка отправки ответа:", error.message);
  }
}

/**
 * Генерация простого ответа (БЕЗ AI)
 */
function generateSimpleResponse(clientResponse) {
  const lowerResponse = clientResponse.toLowerCase();

  // Если клиент спрашивает цены
  if (lowerResponse.includes("цен") || lowerResponse.includes("сколько стоит")) {
    return `У нас есть 3 пакета:

🥉 Базовый: 15 000-30 000 ₽/мес (15 постов, 2 Reels)
🥈 Продвинутый: 30 000-60 000 ₽/мес (+ Stories, таргет)
🥇 Комплексный: 60 000-150 000 ₽/мес (+ контент-стратегия)

Какой пакет вас интересует?`;
  }

  // Если клиент спрашивает про кейсы
  if (lowerResponse.includes("кейс") || lowerResponse.includes("пример")) {
    return `Конечно! Вот один из недавних кейсов:

🏪 Кафе в центре Москвы:
• Бюджет: 35 000 ₽/мес
• Результат: +40% заказов за 2 месяца
• Instagram вырос с 500 до 3 500 подписчиков

Хотите провести бесплатный аудит вашего Instagram?`;
  }

  // Если клиент говорит "да" или "интересно"
  if (lowerResponse.includes("да") || lowerResponse.includes("интересн")) {
    return `Отлично! Могу провести бесплатный аудит вашего Instagram/Telegram.

Скажите, какой канал вас интересует больше?
1. Instagram
2. Telegram`;
  }

  // Дефолтный ответ
  return `Спасибо за ответ! Расскажите подробнее о вашем бизнесе - чем занимаетесь, какие цели у вас сейчас?`;
}

// Экспорт функции для использования в других модулях
export { handleClientResponse, generateSimpleResponse };

/**
 * Основная функция outreach
 */
async function main() {
  console.log("🚀 Запуск outreach кампании...\n");

  if (!config.outreach.enabled) {
    console.log("⚠️ Outreach отключен в конфигурации");
    return;
  }

  const startTime = Date.now();
  const maxContacts = config.outreach.maxMessagesPerHour || 10;

  // Получаем высококачественные контакты
  const contactsToSend = contacts.getHighQualityContacts.all(maxContacts);

  console.log(`📋 Найдено контактов для outreach: ${contactsToSend.length}\n`);

  if (contactsToSend.length === 0) {
    console.log("✨ Нет контактов для outreach. Запустите валидацию или фармер.");
    return;
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < contactsToSend.length; i++) {
    const contact = contactsToSend[i];
    console.log(`[${i + 1}/${contactsToSend.length}]`);

    try {
      const result = await sendOutreach(contact);

      if (result.success) {
        sent++;
      } else if (result.skipped) {
        skipped++;
      } else {
        failed++;
      }

      // Пауза между сообщениями
      if (i < contactsToSend.length - 1) {
        await sleep(config.outreach.delayBetweenMessages || 60000);
      }
    } catch (error) {
      console.error(`❌ Ошибка: ${error.message}`);
      failed++;
    }
  }

  const duration = Math.round((Date.now() - startTime) / 1000);
  const stats = contacts.getStats.get();

  console.log(`\n${"=".repeat(50)}`);
  console.log("📊 Итоги outreach:");
  console.log(`   Отправлено: ${sent}`);
  console.log(`   Пропущено: ${skipped}`);
  console.log(`   Ошибок: ${failed}`);
  console.log(`   Время выполнения: ${duration} сек`);
  console.log("\n📈 Общая статистика базы:");
  console.log(`   Всего контактов: ${stats.total}`);
  console.log(`   Валидировано: ${stats.validated}`);
  console.log(`   Отправлено: ${stats.sent}`);
  console.log(`   Отвечено: ${stats.responded}`);
  console.log(`   Конвертировано: ${stats.converted}`);
  console.log("=".repeat(50));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Запуск
main().catch(console.error);

// Экспорт функций для использования в других модулях
export { handleClientResponse, generateSimpleResponse };
