/**
 * Скрипт для тестирования базы знаний с Real Embeddings
 * Использование: node scripts/query-knowledge-real.js "поисковый запрос"
 * 
 * Отличие от обычного поиска: здесь поиск по СМЫСЛУ, а не по словам!
 */

import { searchKnowledgeReal } from "../utils/retriever-real.js";

const query = process.argv[2] || "";

if (!query) {
  console.log("🔍 Использование: npm run query-knowledge:real \"поисковый запрос\"");
  console.log("\nПримеры:");
  console.log('  npm run query-knowledge:real "автосалон"');
  console.log('  npm run query-knowledge:real "место где продают машины"');
  console.log('  npm run query-knowledge:real "ремонт автомобилей"');
  console.log('  npm run query-knowledge:real "цена тариф"');
  console.log('  npm run query-knowledge:real "кафе где пьют кофе"');
  process.exit(1);
}

console.log("╔════════════════════════════════════════════════════════╗");
console.log("║     Clawdbot Knowledge Base - Поиск по СМЫСЛУ (RAG)    ║");
console.log("╚════════════════════════════════════════════════════════╝\n");

console.log(`🧠 Запрос: "${query}"`);
console.log("💡 Поиск по СМЫСЛУ (семантический поиск)\n");

const results = await searchKnowledgeReal(query, 3);

if (!results) {
  console.log("❌ Ничего не найдено\n");
  console.log("💡 Попробуйте:");
  console.log("   - Другие ключевые слова");
  console.log("   - Обновить базу знаний: npm run ingest-knowledge:real");
  console.log("   - Синонимы (вместо 'автосалон' попробуйте 'ремонт авто')\n");
} else {
  console.log("📋 Результаты (отсортировано по смыслу):\n");
  console.log("═".repeat(80));
  results.forEach((r, i) => {
    console.log(`\n${i + 1}. Источник: ${r.filename}`);
    console.log(`   Сходство по смыслу: ${(r.score * 100).toFixed(1)}%`);
    console.log(`   ────────────────────────────────────────────────────────────────────────────────`);
    console.log(`   ${r.content}`);
  });
  console.log("\n" + "═".repeat(80));
  
  console.log("\n💡 Что это значит:");
  console.log(`   Вы спросили: "${query}"`);
  console.log(`   Clawd нашел документы, которые имеют СМЫСЛ, близкий к вашему запросу.`);
  console.log(`   Даже если слова не совпадают, Clawd понимает синонимы и контекст!\n`);
}
