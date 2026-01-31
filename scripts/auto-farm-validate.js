/**
 * Автоматический фарминг и валидация контактов
 * Работает 24/7 на сервере
 */

import { exec } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

/**
 * Запуск фарминга
 */
async function runFarming() {
  console.log(`\n${"=".repeat(50)}`);
  console.log("🌾 ЗАПУСК ФАРМИНГА КОНТАКТОВ");
  console.log("=".repeat(50));

  try {
    const { stdout, stderr } = await execAsync("npm run farm", {
      cwd: path.join(__dirname, ".."),
      timeout: 300000, // 5 минут
    });

    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);

    console.log("✅ Фарминг завершен");
    return true;
  } catch (error) {
    console.error("❌ Ошибка фарминга:", error.message);
    return false;
  }
}

/**
 * Запуск валидации
 */
async function runValidation() {
  console.log(`\n${"=".repeat(50)}`);
  console.log("✅ ЗАПУСК ВАЛИДАЦИИ КОНТАКТОВ");
  console.log("=".repeat(50));

  try {
    const { stdout, stderr } = await execAsync("npm run validate", {
      cwd: path.join(__dirname, ".."),
      timeout: 300000, // 5 минут
    });

    if (stdout) console.log(stdout);
    if (stderr) console.error(stderr);

    console.log("✅ Валидация завершена");
    return true;
  } catch (error) {
    console.error("❌ Ошибка валидации:", error.message);
    return false;
  }
}

/**
 * Главная функция
 */
async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  Clawdbot SMM Bot - Автоматический цикл        ║");
  console.log("╚══════════════════════════════════════════════════╝");
  console.log(`📅 ${new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}`);

  // Проверка лимитов
  const { db } = await import("../database/db.js");
  const stats = db
    .prepare(`
    SELECT 
      COUNT(*) as total,
      COUNT(CASE WHEN created_at >= date('now', '-1 day') THEN 1 END) as today
    FROM contacts
  `)
    .get();

  if (stats.today >= config.farming.maxContactsPerDay) {
    console.log(
      `⚠️ Достигнут лимит контактов на сегодня: ${stats.today}/${config.farming.maxContactsPerDay}`,
    );
    console.log("   Пропускаем фарминг, запускаем только валидацию");
  } else {
    // Фарминг
    const farmSuccess = await runFarming();
    if (!farmSuccess) {
      console.log("⚠️ Фарминг завершился с ошибками, но продолжаем валидацию");
    }
  }

  // Валидация
  await runValidation();

  console.log(`\n${"=".repeat(50)}`);
  console.log("✅ Цикл завершен");
  console.log("=".repeat(50));
}

main().catch(console.error);
