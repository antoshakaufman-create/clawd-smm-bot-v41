/**
 * Скрипт для мониторинга базы данных и автоматического запуска задач
 * Используется для Systemd сервиса
 */

import { exec } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cron from "node-cron";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = JSON.parse(await fs.readFile(path.join(__dirname, "../config.json"), "utf-8"));

const PROJECT_DIR = path.join(__dirname, "..");

// Логирование
function log(message, level = "INFO") {
  const timestamp = new Date().toISOString();
  const logLine = `[${timestamp}] [${level}] ${message}`;
  console.log(logLine);

  // Запись в файл
  const logFile = path.join(PROJECT_DIR, "logs/bot.log");
  fs.appendFile(logFile, `${logLine}\n`).catch(() => {});
}

/**
 * Выполнение команды
 */
function executeCommand(command, description) {
  return new Promise((resolve, reject) => {
    log(`Запуск: ${description}`);

    exec(command, { cwd: PROJECT_DIR }, (error, stdout, stderr) => {
      if (error) {
        log(`Ошибка выполнения "${description}": ${error.message}`, "ERROR");
        log(`stderr: ${stderr}`, "ERROR");
        reject(error);
      } else {
        log(`Успешно: ${description}`);
        resolve(stdout);
      }
    });
  });
}

/**
 * Статистика базы данных
 */
async function getDatabaseStats() {
  try {
    const Database = (await import("../database/db.js")).db;
    const stats = Database.prepare(`
      SELECT
        COUNT(*) as total,
        COUNT(CASE WHEN validation_status = 'validated' THEN 1 END) as validated,
        COUNT(CASE WHEN validation_status = 'pending' THEN 1 END) as pending_validation,
        COUNT(CASE WHEN outreach_status = 'sent' THEN 1 END) as sent,
        COUNT(CASE WHEN outreach_status = 'responded' THEN 1 END) as responded,
        COUNT(CASE WHEN outreach_status = 'converted' THEN 1 END) as converted,
        COUNT(CASE WHEN outreach_status = 'pending' THEN 1 END) as pending_outreach,
        AVG(quality_score) as avg_quality
      FROM contacts
    `).get();

    return stats;
  } catch (error) {
    log(`Ошибка получения статистики: ${error.message}`, "ERROR");
    return null;
  }
}

/**
 * Вывод статистики
 */
function printStats(stats) {
  if (!stats) return;

  log("═════════════════════════════════════════════");
  log("📊 Статистика базы данных");
  log("═════════════════════════════════════════════");
  log(`Всего контактов: ${stats.total}`);
  log(`Валидировано: ${stats.validated}`);
  log(`Ожидают валидации: ${stats.pending_validation}`);
  log(`Отправлено: ${stats.sent}`);
  log(`Отвечено: ${stats.responded}`);
  log(`Конвертировано: ${stats.converted}`);
  log(`Ожидают outreach: ${stats.pending_outreach}`);
  log(`Средний quality: ${Math.round(stats.avg_quality || 0)}/100`);
  log("═════════════════════════════════════════════");
}

/**
 * Планировщик задач
 */
class TaskScheduler {
  constructor() {
    this.tasks = [];
  }

  /**
   * Добавление задачи
   */
  addTask(cronExpression, name, command) {
    const task = cron.schedule(
      cronExpression,
      async () => {
        log(`▶️ Запуск задачи: ${name}`);
        try {
          await executeCommand(command, name);
        } catch (error) {
          log(`Ошибка в задаче "${name}": ${error.message}`, "ERROR");
        }
      },
      {
        scheduled: false,
        timezone: config.farming.timezone || "Europe/Moscow",
      },
    );

    this.tasks.push({ name, task, cronExpression });
    log(`📅 Задача добавлена: ${name} (${cronExpression})`);
  }

  /**
   * Запуск всех задач
   */
  start() {
    log("🚀 Запуск планировщика задач");
    log(`⏰ Timezone: ${config.farming.timezone || "Europe/Moscow"}`);
    log("");

    this.tasks.forEach(({ name, task }) => {
      task.start();
      log(`✅ Задача запущена: ${name}`);
    });

    log("");
    log(`📋 Всего задач: ${this.tasks.length}`);
    log("");
  }

  /**
   * Остановка всех задач
   */
  stop() {
    log("🛑 Остановка планировщика задач");
    this.tasks.forEach(({ name, task }) => {
      task.stop();
      log(`🛑 Задача остановлена: ${name}`);
    });
  }
}

/**
 * Главная функция
 */
async function main() {
  log("╔══════════════════════════════════════════════════╗");
  log("║  Clawdbot SMM Sales Bot - Мониторинг базы данных  ║");
  log("╚══════════════════════════════════════════════════╝");
  log("");
  log(`📅 Время запуска: ${new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}`);
  log(`📁 Путь проекта: ${PROJECT_DIR}`);
  log("");

  // Вывод начальной статистики
  const initialStats = await getDatabaseStats();
  printStats(initialStats);
  log("");

  // Создание планировщика
  const scheduler = new TaskScheduler();

  // Добавление задач в зависимости от конфигурации

  // 1. Фарминг (каждый день в 9 утра)
  if (config.farming.sources.some((s) => s.enabled)) {
    scheduler.addTask("0 9 * * *", "Фарминг контактов", "npm run farm");
  }

  // 2. Валидация (каждые 2 часа)
  if (config.validation) {
    scheduler.addTask("0 */2 * * *", "Валидация контактов", "npm run validate");
  }

  // 3. Outreach (каждые 30 минут в рабочее время)
  if (config.outreach && config.outreach.enabled) {
    const workingHours = config.outreach.workingHours || { start: 10, end: 19 };
    const weekends = config.outreach.workingHours?.weekends !== false;

    // Outreach каждые 30 минут с 10:00 до 19:00
    for (let hour = workingHours.start; hour < workingHours.end; hour++) {
      for (let minute = 0; minute < 60; minute += 30) {
        const dayOfWeek = weekends ? "*" : "1-5"; // 1-5 = Пн-Пт
        scheduler.addTask(
          `${minute} ${hour} * * ${dayOfWeek}`,
          `Outreach (${hour}:${String(minute).padStart(2, "0")})`,
          "npm run outreach",
        );
      }
    }
  }

  // 4. Экспорт в CRM (каждый вечер в 18:00)
  if (config.crm && config.crm.autoExport) {
    scheduler.addTask(config.crm.exportSchedule || "0 18 * * *", "Экспорт в CRM", "npm run export");
  }

  // 5. Статистика (каждый час)
  scheduler.addTask("0 * * * *", "Вывод статистики", "node scripts/watch-database.js --stats-only");

  // Запуск планировщика
  scheduler.start();

  // Периодический вывод статистики (каждую минуту)
  setInterval(async () => {
    const stats = await getDatabaseStats();
    if (stats) {
      const message = `📊 Конт: ${stats.total} | ✅: ${stats.validated} | 📤: ${stats.sent} | 💬: ${stats.responded} | 💰: ${stats.converted}`;
      console.log(message); // Только консоль, без лога в файл
    }
  }, 60000);

  // Обработка остановки
  process.on("SIGTERM", () => {
    log("🛑 Получен сигнал SIGTERM");
    scheduler.stop();
    process.exit(0);
  });

  process.on("SIGINT", () => {
    log("🛑 Получен сигнал SIGINT");
    scheduler.stop();
    process.exit(0);
  });

  // Вывод статуса каждые 10 минут в лог
  setInterval(
    () => {
      log("🟢 Сервис работает нормально", "INFO");
    },
    10 * 60 * 1000,
  );

  log("");
  log("✅ Мониторинг базы данных запущен");
  log("📋 Задачи выполняются по расписанию");
  log("🔄 Для остановки нажмите Ctrl+C");
  log("");
}

// Режим только статистики
if (process.argv.includes("--stats-only")) {
  (async () => {
    const stats = await getDatabaseStats();
    printStats(stats);
    process.exit(0);
  })();
} else {
  // Режим мониторинга
  main().catch((error) => {
    log(`Фатальная ошибка: ${error.message}`, "ERROR");
    process.exit(1);
  });
}
