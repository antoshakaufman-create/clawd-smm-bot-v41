/**
 * Скрипт для отправки лидов в Telegram каждый час
 * Запускается через cron: 0 * * * *
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const scriptPath = path.join(__dirname, "send-leads-to-telegram.js");

// Запуск скрипта отправки
const child = spawn("node", [scriptPath], {
  cwd: path.join(__dirname, ".."),
  stdio: "inherit",
});

child.on("close", (code) => {
  process.exit(code || 0);
});

child.on("error", (error) => {
  console.error("Ошибка запуска:", error);
  process.exit(1);
});
