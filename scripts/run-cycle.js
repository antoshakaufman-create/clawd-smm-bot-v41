/**
 * Главный скрипт для запуска полного цикла Clawdbot SMM Sales Bot
 * Фарминг → Валидация → Outreach → Экспорт
 */

import { exec } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

/**
 * Выполнение команды и возврат результата
 */
function executeCommand(command, description) {
  return new Promise((resolve, reject) => {
    console.log(`\n${"=".repeat(50)}`);
    console.log(`🚀 ${description}`);
    console.log("=".repeat(50));

    exec(command, { cwd: path.join(__dirname, "..") }, (error, stdout, stderr) => {
      if (error) {
        console.error(`❌ Ошибка: ${error.message}`);
        console.error(stderr);
        reject(error);
      } else {
        console.log(`\n✅ ${description} завершен`);
        resolve(stdout);
      }
    });
  });
}

/**
 * Главная функция
 */
async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  Clawdbot SMM Sales Bot - Полный цикл работы   ║");
  console.log("╚══════════════════════════════════════════════════╝\n");

  const startTime = Date.now();

  try {
    // Шаг 1: Фарминг контактов
    if (config.farming.sources.some((s) => s.enabled)) {
      await executeCommand("npm run farm", "ШАГ 1: Фарминг контактов");
    } else {
      console.log("\n⚠️  Фарминг отключен в конфигурации");
    }

    // Шаг 2: Валидация контактов
    if (config.validation) {
      await executeCommand("npm run validate", "ШАГ 2: Валидация контактов");
    } else {
      console.log("\n⚠️  Валидация отключена в конфигурации");
    }

    // Шаг 3: Outreach кампания
    if (config.outreach && config.outreach.enabled) {
      await executeCommand("npm run outreach", "ШАГ 3: Outreach кампания");
    } else {
      console.log("\n⚠️  Outreach отключен в конфигурации");
      console.log("   Включите его в config.json → outreach → enabled: true");
    }

    // Шаг 4: Экспорт в CRM
    if (config.crm && config.crm.autoExport) {
      await executeCommand("npm run export", "ШАГ 4: Экспорт в CRM");
    } else {
      console.log("\n⚠️  Автоэкспорт отключен в конфигурации");
      console.log("   Включите его в config.json → crm → autoExport: true");
    }

    // Итоги
    const duration = Math.round((Date.now() - startTime) / 1000);
    const minutes = Math.floor(duration / 60);
    const seconds = duration % 60;

    console.log(`\n${"═".repeat(50)}`);
    console.log("📊 ИТОГИ ПОЛНОГО ЦИКЛА");
    console.log("═".repeat(50));
    console.log(`⏱️  Время выполнения: ${minutes} мин ${seconds} сек`);
    console.log(`📅 Дата: ${new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}`);

    // Чтение статистики из базы данных
    try {
      const Database = (await import("../database/db.js")).db;
      const stats = Database.prepare(`
        SELECT
          COUNT(*) as total,
          COUNT(CASE WHEN validation_status = 'validated' THEN 1 END) as validated,
          COUNT(CASE WHEN outreach_status = 'sent' THEN 1 END) as sent,
          COUNT(CASE WHEN outreach_status = 'responded' THEN 1 END) as responded,
          COUNT(CASE WHEN outreach_status = 'converted' THEN 1 END) as converted,
          AVG(quality_score) as avg_quality
        FROM contacts
      `).get();

      console.log("\n📈 Статистика базы данных:");
      console.log(`   📁 Всего контактов: ${stats.total}`);
      console.log(`   ✅ Валидировано: ${stats.validated}`);
      console.log(`   📤 Отправлено: ${stats.sent}`);
      console.log(`   💬 Отвечено: ${stats.responded}`);
      console.log(`   💰 Конвертировано: ${stats.converted}`);
      console.log(`   ⭐ Средний quality: ${Math.round(stats.avg_quality || 0)}/100`);
    } catch (_error) {
      console.log("\n⚠️  Не удалось прочитать статистику базы данных");
    }

    console.log(`\n${"═".repeat(50)}`);
    console.log("✅ Полный цикл завершен успешно!");
    console.log(`${"═".repeat(50)}\n`);

    console.log("📁 Экспортированные файлы:");
    console.log("   Путь: /var/www/clawd-smm/exports/\n");
  } catch (error) {
    console.error(`\n${"═".repeat(50)}`);
    console.error("❌ Ошибка при выполнении полного цикла");
    console.error("═".repeat(50));
    console.error(error);
    process.exit(1);
  }
}

// Запуск
main().catch((error) => {
  console.error("Фатальная ошибка:", error);
  process.exit(1);
});
