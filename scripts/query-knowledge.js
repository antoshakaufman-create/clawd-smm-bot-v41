/**
 * Скрипт для тестирования базы знаний
 * Использование: node scripts/query-knowledge.js "поисковый запрос"
 */

import { searchKnowledge, getIndustryContext, getPricingContext, getToneOfVoice, getCasesByIndustry } from "../utils/retriever.js";

const query = process.argv[2] || "";

if (!query) {
  console.log("🔍 Использование: npm run query-knowledge \"поисковый запрос\"");
  console.log("\nПримеры:");
  console.log('  npm run query-knowledge "автодилер"');
  console.log('  npm run query-knowledge "цена прайс"');
  console.log('  npm run query-knowledge "кейс салон красоты"');
  process.exit(1);
}

console.log("╔════════════════════════════════════════════════════════╗");
console.log("║     Clawdbot Knowledge Base - Поиск                      ║");
console.log("╚════════════════════════════════════════════════════════╝\n");

console.log(`🔍 Запрос: "${query}"\n`);

const results = await searchKnowledge(query, 3);

if (!results) {
  console.log("❌ Ничего не найдено\n");
  console.log("💡 Попробуйте другие ключевые слова или обновите базу знаний:");
  console.log("   npm run ingest-knowledge\n");
} else {
  console.log("📋 Результаты:\n");
  console.log("─".repeat(80));
  results.forEach((r, i) => {
    console.log(`\n${i + 1}. Источник: ${r.filename}`);
    console.log(`   Сходство: ${(r.score * 100).toFixed(1)}%`);
    console.log(`   ────────────────────────────────────────────────────────────────────────────────`);
    console.log(`   ${r.content}`);
  });
  console.log("\n" + "─".repeat(80));
}
