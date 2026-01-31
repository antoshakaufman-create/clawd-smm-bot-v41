/**
 * Скрипт для экспорта контактов в CRM
 * Поддерживаемые форматы: JSON, CSV, SQL
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contacts, db, messages } from "../database/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, "../config.json");
const _config = JSON.parse(await fs.readFile(configPath, "utf-8"));

// Используем локальную директорию для тестирования
const exportPath = path.join(__dirname, "../exports");

/**
 * Экспорт в JSON
 */
function exportToJSON(contactsList, _filename) {
  const data = contactsList.map((contact) => {
    const conversation = messages.getConversation.all(contact.id);

    return {
      id: contact.id,
      name: contact.name,
      company_name: contact.company_name,
      industry: contact.industry,
      city: contact.city,
      phone: contact.phone,
      email: contact.email,
      website: contact.website,
      telegram: {
        username: contact.telegram_username,
        followers: contact.telegram_followers,
        id: contact.telegram_id,
      },
      instagram: {
        handle: contact.instagram,
        followers: contact.instagram_followers,
      },
      vk: contact.vk,
      description: contact.description,
      source: contact.source,
      validation: {
        status: contact.validation_status,
        date: contact.validation_date,
        quality_score: contact.quality_score,
      },
      outreach: {
        status: contact.outreach_status,
        date: contact.outreach_date,
      },
      conversation: conversation.map((msg) => ({
        message: msg.message,
        sent_at: msg.sent_at,
        response: msg.response,
        responded_at: msg.responded_at,
      })),
      notes: contact.notes,
      created_at: contact.created_at,
      updated_at: contact.updated_at,
    };
  });

  return JSON.stringify(data, null, 2);
}

/**
 * Экспорт в CSV
 */
function exportToCSV(contactsList, _filename) {
  const headers = [
    "id",
    "name",
    "company_name",
    "industry",
    "city",
    "phone",
    "email",
    "website",
    "telegram_username",
    "telegram_followers",
    "instagram",
    "instagram_followers",
    "vk",
    "description",
    "source",
    "validation_status",
    "quality_score",
    "outreach_status",
    "notes",
    "created_at",
  ];

  const rows = [headers.join(",")];

  for (const contact of contactsList) {
    const row = [
      contact.id,
      escapeCSV(contact.name),
      escapeCSV(contact.company_name),
      escapeCSV(contact.industry),
      escapeCSV(contact.city),
      escapeCSV(contact.phone),
      escapeCSV(contact.email),
      escapeCSV(contact.website),
      escapeCSV(contact.telegram_username),
      contact.telegram_followers,
      escapeCSV(contact.instagram),
      contact.instagram_followers,
      escapeCSV(contact.vk),
      escapeCSV(contact.description),
      escapeCSV(contact.source),
      contact.validation_status,
      contact.quality_score,
      contact.outreach_status,
      escapeCSV(contact.notes),
      contact.created_at,
    ];

    rows.push(row.join(","));
  }

  return rows.join("\n");
}

/**
 * Экспорт в SQL (INSERT statements)
 */
function exportToSQL(contactsList, _filename) {
  const statements = [
    `-- Экспорт из Clawdbot SMM Bot`,
    `-- Дата: ${new Date().toISOString()}`,
    `-- Количество контактов: ${contactsList.length}`,
    ``,
    `BEGIN TRANSACTION;`,
    ``,
  ];

  for (const contact of contactsList) {
    const sql = `INSERT OR REPLACE INTO smm_contacts (
      id, name, company_name, industry, city, phone, email, website,
      telegram_id, telegram_username, telegram_followers,
      instagram, instagram_followers, vk,
      description, source, source_url,
      validation_status, validation_date, quality_score,
      outreach_status, outreach_date,
      notes, created_at, updated_at
    ) VALUES (
      ${contact.id},
      ${escapeSQL(contact.name)},
      ${escapeSQL(contact.company_name)},
      ${escapeSQL(contact.industry)},
      ${escapeSQL(contact.city)},
      ${escapeSQL(contact.phone)},
      ${escapeSQL(contact.email)},
      ${escapeSQL(contact.website)},
      ${escapeSQL(contact.telegram_id)},
      ${escapeSQL(contact.telegram_username)},
      ${contact.telegram_followers},
      ${escapeSQL(contact.instagram)},
      ${contact.instagram_followers},
      ${escapeSQL(contact.vk)},
      ${escapeSQL(contact.description)},
      ${escapeSQL(contact.source)},
      ${escapeSQL(contact.source_url)},
      ${escapeSQL(contact.validation_status)},
      ${escapeSQL(contact.validation_date)},
      ${contact.quality_score},
      ${escapeSQL(contact.outreach_status)},
      ${escapeSQL(contact.outreach_date)},
      ${escapeSQL(contact.notes)},
      ${escapeSQL(contact.created_at)},
      ${escapeSQL(contact.updated_at)}
    );`;

    statements.push(sql);

    // Экспорт сообщений
    const conversation = messages.getConversation.all(contact.id);
    for (const msg of conversation) {
      statements.push(`INSERT OR REPLACE INTO smm_conversations (
        id, contact_id, message, sent_at, response, responded_at, status
      ) VALUES (
        ${msg.id},
        ${contact.id},
        ${escapeSQL(msg.message)},
        ${escapeSQL(msg.sent_at)},
        ${escapeSQL(msg.response)},
        ${escapeSQL(msg.responded_at)},
        ${escapeSQL(msg.status)}
      );`);
    }
  }

  statements.push("");
  statements.push("COMMIT;");

  return statements.join("\n");
}

/**
 * Вспомогательные функции
 */
function escapeCSV(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeSQL(value) {
  if (value === null || value === undefined) return "NULL";
  const str = String(value).replace(/'/g, "''");
  return `'${str}'`;
}

/**
 * Основная функция экспорта
 */
async function main() {
  console.log("📦 Запуск экспорта в CRM...\n");

  // Создаем директорию для экспорта
  await fs.mkdir(exportPath, { recursive: true });

  // Формируем имя файла с датой
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").split("T")[0];

  const formats = ["json", "csv", "sql"];

  for (const format of formats) {
    try {
      // Получаем все валидированные контакты
      const contactsList = db
        .prepare(`
        SELECT * FROM contacts
        WHERE validation_status = 'validated'
        ORDER BY quality_score DESC
      `)
        .all();

      if (contactsList.length === 0) {
        console.log(`⚠️ Нет контактов для экспорта в формате ${format}`);
        continue;
      }

      let content;
      let extension;

      switch (format) {
        case "json":
          content = exportToJSON(contactsList, `contacts_${timestamp}.json`);
          extension = "json";
          break;
        case "csv":
          content = exportToCSV(contactsList, `contacts_${timestamp}.csv`);
          extension = "csv";
          break;
        case "sql":
          content = exportToSQL(contactsList, `contacts_${timestamp}.sql`);
          extension = "sql";
          break;
      }

      // Сохраняем файл
      const filename = `contacts_${timestamp}.${extension}`;
      const filepath = path.join(exportPath, filename);

      await fs.writeFile(filepath, content, "utf-8");

      console.log(`✅ Экспортировано: ${filename} (${contactsList.length} контактов)`);
    } catch (error) {
      console.error(`❌ Ошибка экспорта в формате ${format}:`, error.message);
    }
  }

  // Статистика
  const stats = contacts.getStats.get();

  console.log(`\n${"=".repeat(50)}`);
  console.log("📊 Статистика базы:");
  console.log(`   Всего контактов: ${stats.total}`);
  console.log(`   Валидировано: ${stats.validated}`);
  console.log(`   Отправлено: ${stats.sent}`);
  console.log(`   Отвечено: ${stats.responded}`);
  console.log(`   Конвертировано: ${stats.converted}`);
  console.log(`   Средний quality score: ${Math.round(stats.avg_quality || 0)}`);
  console.log("\n📁 Экспортированные файлы:");
  console.log(`   Путь: ${exportPath}`);
  console.log("=".repeat(50));
}

// Запуск
main().catch(console.error);
