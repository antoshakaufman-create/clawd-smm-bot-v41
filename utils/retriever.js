/**
 * Retriever (Мудрец)
 * Находит нужную информацию в базе знаний.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VECTOR_STORE_PATH = path.join(__dirname, "../knowledge_vectors.json");

/**
 * Простая эмбеддинг-функция (такая же как в ingest-knowledge.js)
 */
function createEmbedding(text) {
  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const uniqueWords = [...new Set(words)];
  
  const vector = uniqueWords.slice(0, 1536).map(word => {
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = word.charCodeAt(i) + ((hash << 5) - hash);
    }
    return (hash / 0x7FFFFFFF);
  });
  
  while (vector.length < 1536) {
    vector.push(0);
  }
  
  return vector;
}

/**
 * Сходство косинусов
 */
function cosineSimilarity(vec1, vec2) {
  let dotProduct = 0;
  let norm1 = 0;
  let norm2 = 0;
  
  for (let i = 0; i < vec1.length; i++) {
    dotProduct += vec1[i] * vec2[i];
    norm1 += vec1[i] * vec1[i];
    norm2 += vec2[i] * vec2[i];
  }
  
  return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
}

/**
 * Поиск знаний в базе
 * @param {string} query - Поисковый запрос
 * @param {number} limit - Максимальное количество результатов
 * @returns {Promise<Array<{content: string, score: number, filename: string}>>}
 */
export async function searchKnowledge(query, limit = 3) {
  try {
    // Проверяем наличие базы знаний
    try {
      await fs.access(VECTOR_STORE_PATH);
    } catch {
      console.log("⚠️  База знаний не найдена. Запусти: npm run ingest-knowledge\n");
      return null;
    }
    
    // Загружаем векторы
    const vectorsJson = await fs.readFile(VECTOR_STORE_PATH, "utf-8");
    const vectors = JSON.parse(vectorsJson);
    
    if (vectors.length === 0) {
      console.log("⚠️  База знаний пуста\n");
      return null;
    }
    
    // Создаем вектор для запроса
    const queryEmbedding = createEmbedding(query);
    
    // Вычисляем сходство для всех документов
    const results = vectors
      .map(doc => ({
        content: doc.content,
        filename: doc.filename,
        score: cosineSimilarity(queryEmbedding, doc.embedding)
      }))
      .filter(r => r.score > 0.1) // Фильтруем очень непохожие
      .sort((a, b) => b.score - a.score) // Сортируем по убыванию сходства
      .slice(0, limit); // Ограничиваем количество
    
    if (results.length === 0) {
      return null;
    }
    
    console.log(`🧠 KNOWLEDGE FOUND for "${query}":`);
    results.forEach((r, i) => {
      const preview = r.content.substring(0, 80).replace(/\n/g, ' ');
      console.log(`   ${i + 1}. [${r.score.toFixed(3)}] ${r.filename}: "${preview}..."`);
    });
    console.log();
    
    return results;
    
  } catch (error) {
    console.error("❌ Ошибка поиска знаний:", error.message);
    return null;
  }
}

/**
 * Получить контекст по индустрии
 */
export async function getIndustryContext(industry) {
  return await searchKnowledge(industry, 2);
}

/**
 * Получить контекст по цене
 */
export async function getPricingContext() {
  return await searchKnowledge("цена прайс тариф", 1);
}

/**
 * Получить Tone of Voice
 */
export async function getToneOfVoice() {
  return await searchKnowledge("tone of voice как общаться", 1);
}

/**
 * Получить кейсы по индустрии
 */
export async function getCasesByIndustry(industry) {
  const query = `кейс ${industry} пример результат цифры`;
  return await searchKnowledge(query, 2);
}
