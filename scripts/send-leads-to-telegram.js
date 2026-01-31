/**
 * Отправка найденных лидов в Telegram каждый час
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axios from "axios";
import { db } from "../database/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

// Clawdbot Gateway URL
const gatewayUrl = process.env.CLAWDBOT_GATEWAY_URL || "http://127.0.0.1:18789";

/**
 * Форматирование лида для отправки
 */
function formatLeadForTelegram(lead) {
  const scriptMatch = lead.notes?.match(/--- OUTREACH SCRIPT ---\n([\s\S]+?)(?=\n---|$)/);
  const script = scriptMatch ? scriptMatch[1].trim() : "Скрипт не сгенерирован";

  let message = `🎯 *Новый лид*\n\n`;
  message += `*Имя:* ${lead.name || "Не указано"}\n`;
  message += `*Компания:* ${lead.company_name || "Не указано"}\n`;
  message += `*Индустрия:* ${lead.industry || "Не указано"}\n`;
  message += `*Город:* ${lead.city || "Не указано"}\n`;

  if (lead.telegram_username) {
    message += `*Telegram:* @${lead.telegram_username}`;
    if (lead.telegram_followers) {
      message += ` (${lead.telegram_followers} подписчиков)`;
    }
    message += `\n`;
  }

  if (lead.instagram) {
    message += `*Instagram:* ${lead.instagram}`;
    if (lead.instagram_followers) {
      message += ` (${lead.instagram_followers} подписчиков)`;
    }
    message += `\n`;
  }

  if (lead.website) {
    message += `*Сайт:* ${lead.website}\n`;
  }

  if (lead.description) {
    message += `\n*Описание:*\n${lead.description.substring(0, 200)}${lead.description.length > 200 ? "..." : ""}\n`;
  }

  message += `\n*Quality Score:* ${lead.quality_score || 0}/100\n`;
  message += `*Источник:* ${lead.source || "Неизвестно"}\n`;

  message += `\n---\n`;
  message += `*📝 Скрипт для outreach:*\n\n`;
  message += `\`\`\`\n${script}\n\`\`\``;

  return message;
}

/**
 * Отправка сообщения в Telegram через Clawdbot Gateway
 */
async function sendToTelegram(message) {
  try {
    const response = await axios.post(
      `${gatewayUrl}/api/send`,
      {
        platform: "telegram",
        recipient: config.telegram.adminChatId,
        message: message,
        parse_mode: "Markdown",
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      },
    );

    return { success: true, data: response.data };
  } catch (error) {
    if (error.response) {
      return {
        success: false,
        error: error.response.data,
        status: error.response.status,
      };
    }
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Получение новых лидов за последний час
 */
function getNewLeads() {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  return db
    .prepare(`
    SELECT * FROM contacts
    WHERE validation_status = 'validated'
      AND outreach_status = 'pending'
      AND updated_at >= ?
      AND notes LIKE '%OUTREACH SCRIPT%'
    ORDER BY quality_score DESC
    LIMIT 10
  `)
    .all(oneHourAgo);
}

/**
 * Основная функция
 */
async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  Отправка лидов в Telegram                       ║");
  console.log("╚══════════════════════════════════════════════════╝\n");

  // Проверка Gateway
  try {
    await axios.get(`${gatewayUrl}/health`, { timeout: 5000 });
    console.log("✅ Clawdbot Gateway доступен\n");
  } catch (_error) {
    console.error("❌ Clawdbot Gateway недоступен");
    console.error(`URL: ${gatewayUrl}`);
    process.exit(1);
  }

  // Получение новых лидов
  const newLeads = getNewLeads();

  console.log(`📋 Найдено новых лидов за последний час: ${newLeads.length}\n`);

  if (newLeads.length === 0) {
    console.log("✨ Нет новых лидов для отправки");
    return;
  }

  // Отправка лидов
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < newLeads.length; i++) {
    const lead = newLeads[i];
    console.log(`[${i + 1}/${newLeads.length}] Отправка лида: ${lead.name || lead.company_name}`);

    const message = formatLeadForTelegram(lead);
    const result = await sendToTelegram(message);

    if (result.success) {
      console.log("   ✅ Отправлено");
      sent++;
    } else {
      console.error(`   ❌ Ошибка: ${result.error}`);
      failed++;
    }

    // Пауза между отправками
    if (i < newLeads.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log(`📊 Итоги отправки:`);
  console.log(`   Отправлено: ${sent}`);
  console.log(`   Ошибок: ${failed}`);
  console.log("=".repeat(50));
}

main().catch(console.error);
