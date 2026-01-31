/**
 * Real Retriever (Мудрец V2)
 * Находит нужную информацию в базе знаний по СМЫСЛУ, а не по словам.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { textToVector, cosineSimilarity } from "./real-embedder.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VECTOR_STORE_PATH = path.join(__dirname, "../knowledge_vectors_real.json");

/**
 * Поиск знаний в базе по СМЫСЛУ (Real RAG)
 * @param {string} query - Поисковый запрос
 * @param {number} limit - Максимальное количество результатов
 * @returns {Promise<Array<{content: string, score: number, filename: string}>>}
 */
export async function searchKnowledgeReal(query, limit = 3) {
  try {
    // Проверяем наличие базы знаний
    try {
      await fs.access(VECTOR_STORE_PATH);
    } catch {
      console.log("⚠️  База знаний не найдена.");
      console.log("   Запусти: npm run ingest-knowledge:real\n");
      return null;
    }
    
    // Загружаем векторы
    const vectorsJson = await fs.readFile(VECTOR_STORE_PATH, "utf-8");
    const vectors = JSON.parse(vectorsJson);
    
    if (vectors.length === 0) {
      console.log("⚠️  База знаний пуста\n");
      return null;
    }
    
    console.log(`🔍 Поиск по смыслу для: "${query}"\n`);
    
    // Создаем вектор для запроса (настоящий embedding)
    const queryVector = await textToVector(query);
    
    // Вычисляем сходство для всех документов (по смыслу!)
    const results = vectors
      .map(doc => ({
        content: doc.content,
        filename: doc.filename,
        id: doc.id,
        score: cosineSimilarity(queryVector, doc.vector)
      }))
      .filter(r => r.score > 0.3) // Фильтруем очень непохожие
      .sort((a, b) => b.score - a.score) // Сортируем по убыванию сходства
      .slice(0, limit); // Ограничиваем количество
    
    if (results.length === 0) {
      console.log("❌ Ничего не найдено (низкое сходство по смыслу)\n");
      return null;
    }
    
    console.log("🧠 KNOWLEDGE FOUND (по смыслу):");
    results.forEach((r, i) => {
      const preview = r.content.substring(0, 80).replace(/\n/g, ' ');
      console.log(`   ${i + 1}. [${(r.score * 100).toFixed(1)}%] ${r.filename}`);
      console.log(`      "${preview}..."`);
    });
    console.log();
    
    return results;
    
  } catch (error) {
    console.error("❌ Ошибка поиска знаний:", error.message);
    return null;
  }
}

/**
 * Получить контекст по индустрии (по смыслу)
 */
export async function getIndustryContext(industry) {
  return await searchKnowledgeReal(industry, 2);
}

/**
 * Получить контекст по цене (по смыслу)
 */
export async function getPricingContext() {
  return await searchKnowledgeReal("цена тариф стоимость бюджет", 1);
}

/**
 * Получить Tone of Voice (по смыслу)
 */
export async function getToneOfVoice() {
  return await searchKnowledgeReal("tone of voice стиль общения фразы", 1);
}

/**
 * Получить кейсы по индустрии (по смыслу)
 */
export async function getCasesByIndustry(industry) {
  const query = `кейс ${industry} пример результат цифры ROI`;
  return await searchKnowledgeReal(query, 2);
}

/**
 * Поиск по произвольному запросу
 */
export async function semanticSearch(query, limit = 3) {
  return await searchKnowledgeReal(query, limit);
}
