/**
 * Тестирование Real Embeddings модели
 * Проверяет как модель понимает смысл фраз и синонимов
 */

import { textToVector, cosineSimilarity, testEmbedding } from "../utils/real-embedder.js";

console.log("╔════════════════════════════════════════════════════════╗");
console.log("║     Тестирование Real Embeddings (Xenova)            ║");
console.log("╚════════════════════════════════════════════════════════╝\n");

console.log("🧠 Модель: Xenova/all-MiniLM-L6-v2");
console.log("   - Мультиязычная (русский + английский)");
console.log("   - Размер вектора: 384");
console.log("   - Работает локально (20MB)\n");

// Запускаем тест
await testEmbedding();

console.log("\n" + "=".repeat(70));
console.log("✅ Тест завершен!\n");
console.log("💡 Что вы видите:");
console.log("   - Высокое сходство (~70-90%) = модель понимает это одно и то же");
console.log("   - Среднее сходство (~40-60%) = модель видит связь");
console.log("   - Низкое сходство (~10-30%) = разные понятия\n");
console.log("🚀 Теперь вы можете:");
console.log("   1. Запустить ingest: npm run ingest-knowledge:real");
console.log("   2. Искать по смыслу: npm run query-knowledge:real 'запрос'");
console.log("   3. Использовать в outreach: npm run outreach:real\n");
