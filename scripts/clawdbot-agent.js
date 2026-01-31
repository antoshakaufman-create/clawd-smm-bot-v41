/**
 * Clawdbot Agent для продаж SMM услуг
 * Интеграция с Clawdbot Gateway для работы 24/7
 * БЕЗ YANDEX GPT - использует простые шаблоны
 */

import axios from "axios";
import fs from "fs/promises";
import { contacts, db, logs, messages } from "../database/db.js";
import { generateSimpleResponse } from "./outreach.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

// Clawdbot Gateway URL (на сервере)
const gatewayUrl = process.env.CLAWDBOT_GATEWAY_URL || "http://127.0.0.1:18789";

/**
 * Получение контекста о контакте
 */
async function getContactContext(telegramUsername) {
  const contact = contacts.getByTelegramUsername.get(telegramUsername);

  if (!contact) {
    return null;
  }

  // Получаем историю диалога
  const conversationHistory = messages.getConversation
    .all(contact.id)
    .map((m) => ({
      role: m.sender === "bot" ? "assistant" : "user",
      text: m.sender === "bot" ? m.message : m.response || m.message,
      timestamp: m.created_at,
    }))
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    .slice(-10); // Последние 10 сообщений

  return {
    contact,
    conversationHistory,
  };
}

/**
 * Генерация ответа с использованием простых шаблонов (БЕЗ AI)
 */
async function generateResponse(userMessage, context) {
  const { contact } = context;

  // Используем простые ответы на основе generateSimpleResponse
  try {
    const response = generateSimpleResponse(userMessage);

    // Если есть контакт, добавляем персонализацию
    if (contact && contact.name) {
      return `${contact.name}, ${response}`;
    }

    return response;
  } catch (error) {
    console.error("Ошибка генерации ответа:", error.message);
    return null;
  }
}

/**
 * Обработка входящего сообщения от Clawdbot Gateway
 */
async function handleIncomingMessage(messageData) {
  const { platform, sender, message } = messageData;

  if (platform !== "telegram") {
    return;
  }

  console.log(`📨 Получено сообщение от @${sender}: ${message}`);

  // Получаем контекст контакта
  const context = await getContactContext(sender);

  if (!context) {
    console.log(`⚠️ Контакт @${sender} не найден в базе`);
    // Можно создать новый контакт или проигнорировать
    return;
  }

  const { contact } = context;

  // Генерируем ответ
  console.log("🤖 Генерация ответа с помощью шаблонов...");
  const botResponse = await generateResponse(message, context);

  if (!botResponse) {
    console.error("❌ Не удалось сгенерировать ответ");
    return;
  }

  // Отправляем ответ через Clawdbot Gateway
  try {
    const response = await axios.post(
      `${gatewayUrl}/api/send`,
      {
        platform: "telegram",
        recipient: sender,
        message: botResponse,
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000,
      },
    );

    console.log(`✅ Ответ отправлен: ${botResponse.substring(0, 50)}...`);

    // Сохраняем в базу данных
    messages.insert.run(contact.id, botResponse, "bot");
    messages.insert.run(contact.id, message, "user");

    // Обновляем статус контакта
    if (contact.outreach_status === "sent") {
      contacts.updateOutreachStatus.run("responded", contact.id);
    }

    // Логируем
    logs.insertValidationLog.run(
      contact.id,
      JSON.stringify({ type: "conversation", platform, sender }),
      true,
      `Ответ сгенерирован и отправлен`,
    );
  } catch (error) {
    console.error(`❌ Ошибка отправки: ${error.message}`);
    if (error.response) {
      console.error(`Статус: ${error.response.status}`);
      console.error(`Данные: ${JSON.stringify(error.response.data)}`);
    }
  }
}

/**
 * Проверка Gateway
 */
async function checkGateway() {
  try {
    const response = await axios.get(`${gatewayUrl}/health`, {
      timeout: 5000,
    });
    console.log("✅ Clawdbot Gateway доступен");
    return true;
  } catch (error) {
    console.error("❌ Clawdbot Gateway недоступен");
    console.error(`URL: ${gatewayUrl}`);
    console.error(`Ошибка: ${error.message}`);
    return false;
  }
}

/**
 * Основной цикл работы
 */
async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  Clawdbot SMM Sales Agent - Запуск              ║");
  console.log("╚══════════════════════════════════════════════════╝\n");

  // Проверка Gateway
  const gatewayAvailable = await checkGateway();
  if (!gatewayAvailable) {
    console.log("⚠️ Gateway недоступен. Убедитесь, что он запущен.");
    console.log("   Команда: clawdbot gateway --port 18789");
    process.exit(1);
  }

  console.log("📋 Конфигурация:");
  console.log(`   Gateway URL: ${gatewayUrl}`);
  console.log(`   Telegram Bot: ${config.telegram.botToken.substring(0, 10)}...`);
  console.log(`   AI Provider: ${config.ai.provider}`);
  console.log("");

  // В реальной работе здесь будет webhook от Clawdbot Gateway
  // Для тестирования можно использовать polling или webhook endpoint

  console.log("🔄 Ожидание сообщений от Clawdbot Gateway...");
  console.log("   Для работы через webhook настройте endpoint в Clawdbot");
  console.log("   Или используйте polling для получения сообщений\n");

  // Для работы 24/7 нужно настроить webhook или использовать polling
  // Это будет реализовано через Clawdbot Gateway API
}

// Экспорт функций для использования в других модулях
export { handleIncomingMessage, generateResponse, getContactContext };

// Запуск если скрипт вызван напрямую
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error);
}
