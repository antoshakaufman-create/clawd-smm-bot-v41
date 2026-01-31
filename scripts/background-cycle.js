/**
 * Автоматический цикл работы в фоне:
 * 1. Фарминг (фон)
 * 2. Валидация
 * 3. Обогащение (поиск описания + генерация скрипта)
 * 4. Отправка лидов в Telegram каждый час
 */

import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const _config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

/**
 * Запуск скрипта в фоне
 */
function runInBackground(scriptPath, logFile) {
  return new Promise((resolve, _reject) => {
    const logStream = createWriteStream(logFile, { flags: "a" });

    const child = spawn("node", [scriptPath], {
      cwd: path.join(__dirname, ".."),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    // Перенаправляем вывод в файл
    child.stdout.pipe(logStream);
    child.stderr.pipe(logStream);

    child.unref(); // Позволяет родительскому процессу завершиться

    // Даем время на запуск
    setTimeout(() => {
      resolve(child.pid);
    }, 1000);
  });
}

/**
 * Запуск скрипта синхронно
 */
function runSync(scriptPath) {
  return new Promise((resolve, reject) => {
    const child = spawn("node", [scriptPath], {
      cwd: path.join(__dirname, ".."),
      stdio: "inherit",
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Process exited with code ${code}`));
      }
    });

    child.on("error", reject);
  });
}

/**
 * Основной цикл
 */
async function main() {
  console.log("╔══════════════════════════════════════════════════╗");
  console.log("║  Clawdbot SMM Bot - Автоматический цикл        ║");
  console.log("╚══════════════════════════════════════════════════╝");
  console.log(`📅 ${new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}`);
  console.log("");

  // Создаем директорию для логов
  const logsDir = path.join(__dirname, "../logs");
  await fs.mkdir(logsDir, { recursive: true });

  // Шаг 1: Запуск фарминга в фоне
  console.log("🌾 ШАГ 1: Запуск фарминга в фоне...");
  const farmLogFile = path.join(logsDir, `farm-${Date.now()}.log`);
  try {
    const farmPid = await runInBackground(path.join(__dirname, "farm-contacts.js"), farmLogFile);
    console.log(`   ✅ Фарминг запущен в фоне (PID: ${farmPid})`);
    console.log(`   📝 Логи: ${farmLogFile}`);
  } catch (error) {
    console.error(`   ❌ Ошибка запуска фарминга: ${error.message}`);
  }

  // Небольшая пауза перед валидацией
  await new Promise((resolve) => setTimeout(resolve, 5000));

  // Шаг 2: Валидация
  console.log("\n✅ ШАГ 2: Запуск валидации...");
  try {
    await runSync(path.join(__dirname, "validate-contacts.js"));
    console.log("   ✅ Валидация завершена");
  } catch (error) {
    console.error(`   ❌ Ошибка валидации: ${error.message}`);
  }

  // Шаг 3: Обогащение лидов
  console.log("\n🔍 ШАГ 3: Обогащение лидов (поиск описания + генерация скрипта)...");
  try {
    await runSync(path.join(__dirname, "enrich-lead.js"));
    console.log("   ✅ Обогащение завершено");
  } catch (error) {
    console.error(`   ❌ Ошибка обогащения: ${error.message}`);
  }

  // Шаг 4: Отправка лидов в Telegram
  console.log("\n📤 ШАГ 4: Отправка лидов в Telegram...");
  try {
    await runSync(path.join(__dirname, "send-leads-to-telegram.js"));
    console.log("   ✅ Отправка завершена");
  } catch (error) {
    console.error(`   ❌ Ошибка отправки: ${error.message}`);
  }

  console.log(`\n${"=".repeat(50)}`);
  console.log("✅ Цикл завершен");
  console.log("=".repeat(50));
}

main().catch(console.error);
