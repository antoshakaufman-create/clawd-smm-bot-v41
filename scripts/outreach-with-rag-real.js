/**
 * Outreach скрипт с интеграцией Real RAG (Retrieval-Augmented Generation)
 * Clawd использует настоящие embeddings для персонализации сообщений
 * Поиск по СМЫСЛУ, а не по словам!
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axios from "axios";
import { contacts, messages } from "../database/db.js";
import { 
  getIndustryContext, 
  getPricingContext, 
  getToneOfVoice,
  getCasesByIndustry 
} from "../utils/retriever-real.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

// Clawdbot Gateway API
const clawdbotGatewayUrl = `http://${config.server.host}:${config.server.port}`;

/**
 * Генерация сообщения с использованием Real RAG (по смыслу!)
 */
async function generateSmartMessageReal(contact) {
  const industry = contact.industry || "бизнеса";
  const name = contact.name || "Коллега";
  const companyName = contact.company_name || contact.name || "вашего проекта";

  console.log(`\n🧠 Генерация сообщения для ${name} (${companyName}, ${industry})...`);
  console.log("💡 Используется поиск по СМЫСЛУ (Real Embeddings)");

  // 1. Получаем контекст из базы знаний (по смыслу!)
  const [industryContext, pricingContext, toneContext, casesContext] = await Promise.all([
    getIndustryContext(industry),
    getPricingContext(),
    getToneOfVoice(),
    getCasesByIndustry(industry)
  ]);

  // 2. Формируем хук на основе описания компании
  let hook = "";
  if (contact.description) {
    const desc = contact.description.substring(0, 150);
    hook = `Вижу, что вы ${desc}...`;
  } else {
    hook = `Отличный проект у ${companyName}!`;
  }

  // 3. Добавляем социальное доказательство из кейсов (по смыслу!)
  let socialProof = "";
  if (casesContext && casesContext.length > 0) {
    const caseText = casesContext[0].content.substring(0, 300);
    const similarityPercent = (casesContext[0].score * 100).toFixed(0);
    socialProof = `\n\n💡 У нас есть успешный опыт в ${industry}:\n${caseText}\n`;
    console.log(`   ✓ Найден релевантный кейс (сходство по смыслу: ${similarityPercent}%)`);
  } else {
    socialProof = `\n\nПомогаем компаниям в сфере ${industry} расти через AI-маркетинг и SMM.\n`;
    console.log("   ℹ️  Кейсы не найдены, используем общий контекст");
  }

  // 4. Добавляем ценовое предложение (по смыслу!)
  let pricingOffer = "";
  if (pricingContext && pricingContext.length > 0) {
    const priceText = pricingContext[0].content.substring(0, 200);
    const similarityPercent = (pricingContext[0].score * 100).toFixed(0);
    pricingOffer = `\n💰 Наши тарифы:\n${priceText.substring(0, 150)}...\n`;
    console.log(`   ✓ Найден прайс-лист (сходство по смыслу: ${similarityPercent}%)`);
  }

  // 5. Собираем сообщение по Tone of Voice
  const message = `${name}, добрый день! 👋

${hook}

${socialProof.trim()}
${pricingOffer.trim()}

Скинуть детальный кейс?`;

  console.log(`✅ Сообщение сгенерировано (использован Real RAG)\n`);
  return message;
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
 * Проверка рабочих часов
 */
function isWorkingHours() {
  const now = new Date();
  const hours = now.getHours();
  const day = now.getDay();

  const { start, end, weekends } = config.outreach.workingHours;
  const withinHours = hours >= start && hours < end;
  const isWeekend = day === 0 || day === 6;

  return withinHours && (!isWeekend || weekends);
}

/**
 * Главная функция outreach с Real RAG
 */
async function runOutreachReal() {
  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║  Clawdbot SMM Bot - Outreach с Real RAG               ║");
  console.log("║  (Поиск по СМЫСЛУ, а не по словам!)               ║");
  console.log("╚════════════════════════════════════════════════════════╝\n");

  // Проверка включен ли outreach
  if (!config.outreach.enabled) {
    console.log("⚠️  Outreach отключен в config.json");
    console.log("   Установите 'outreach.enabled': true\n");
    return;
  }

  // Проверка рабочих часов
  if (!isWorkingHours()) {
    console.log("⚠️  Сейчас нерабочее время");
    console.log(`   Рабочие часы: ${config.outreach.workingHours.start}:00 - ${config.outreach.workingHours.end}:00\n`);
    return;
  }

  // Проверка Clawdbot Gateway
  console.log("🔌 Проверка Clawdbot Gateway...");
  try {
    await axios.get(`${clawdbotGatewayUrl}/health`, { timeout: 5000 });
    console.log("✅ Gateway доступен\n");
  } catch (error) {
    console.log("❌ Clawdbot Gateway недоступен");
    console.log(`   URL: ${clawdbotGatewayUrl}`);
    console.log("   Запустите: clawdbot gateway --port 18789\n");
    return;
  }

  // Получаем контакты для outreach
  console.log("📋 Поиск контактов для outreach...");
  const pendingContacts = contacts.all().filter(c => 
    c.validation_status === 'validated' && 
    c.outreach_status === 'pending' &&
    c.telegram_username
  );

  console.log(`✅ Найдено контактов: ${pendingContacts.length}\n`);

  if (pendingContacts.length === 0) {
    console.log("ℹ️  Нет контактов для outreach");
    console.log("   Запустите валидацию: npm run validate\n");
    return;
  }

  // Ограничиваем количество сообщений
  const maxMessages = config.outreach.maxMessagesPerHour || 10;
  const contactsToSend = pendingContacts.slice(0, maxMessages);

  console.log(`📤 Отправка сообщений: ${contactsToSend.length} из ${maxMessages} максимум\n`);

  let sent = 0;
  let failed = 0;

  for (const contact of contactsToSend) {
    try {
      console.log(`\n${'─'.repeat(60)}`);
      console.log(`👤 Контакт #${contact.id}: ${contact.name}`);
      console.log(`   Компания: ${contact.company_name}`);
      console.log(`   Индустрия: ${contact.industry}`);
      console.log(`   Telegram: @${contact.telegram_username}`);

      // Генерация сообщения с использованием Real RAG (по смыслу!)
      const message = await generateSmartMessageReal(contact);

      console.log(`\n📨 Сообщение (сгенерировано по СМЫСЛУ):`);
      console.log("─".repeat(60));
      console.log(message);
      console.log("─".repeat(60));

      // Отправка через Clawdbot
      console.log(`\n🚀 Отправка через Clawdbot...`);
      const result = await sendMessageViaClawdbot(contact.telegram_username, message);

      if (result.success) {
        console.log(`✅ Отправлено успешно`);
        
        // Сохраняем в базу
        contacts.update(contact.id, {
          outreach_status: 'sent'
        });
        
        messages.insert({
          contact_id: contact.id,
          message: message,
          sent_at: new Date().toISOString(),
          status: 'sent'
        });

        sent++;
      } else {
        console.log(`❌ Ошибка отправки: ${result.error}`);
        failed++;
      }

      // Задержка между сообщениями
      const delay = config.outreach.delayBetweenMessages || 60000;
      console.log(`⏳ Задержка ${delay / 1000} сек...\n`);
      await new Promise(resolve => setTimeout(resolve, delay));

    } catch (error) {
      console.log(`❌ Ошибка обработки контакта: ${error.message}\n`);
      failed++;
    }
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`📊 Статистика outreach:`);
  console.log(`   ✅ Успешно: ${sent}`);
  console.log(`   ❌ Ошибок: ${failed}`);
  console.log(`   📤 Всего: ${contactsToSend.length}`);
  console.log(`   🧠 Использован: Real RAG (поиск по смыслу)`);
  console.log('='.repeat(60) + '\n');
}

// Запуск
runOutreachReal().catch(console.error);
