/**
 * Real Embedder (Brain Upgrade)
 * Превращает текст в реальные векторы с помощью локальной модели AI.
 * 
 * Модель: Xenova/all-MiniLM-L6-v2
 * - Мультиязычная (русский + английский)
 * - Легкая (20MB)
 * - Размер вектора: 384
 * - Работает локально, ничего не стоит
 */

import { pipeline } from "@xenova/transformers";

let generator = null;
let isInitializing = false;

/**
 * Инициализация модели AI
 */
async function initEmbedder() {
  if (generator) return generator;
  
  if (isInitializing) {
    // Ждем завершения инициализации
    while (isInitializing) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return generator;
  }
  
  isInitializing = true;
  
  try {
    console.log("🧠 Загружаю модель AI (Multi-lingual)...");
    console.log("   Модель: Xenova/all-MiniLM-L6-v2");
    console.log("   Размер: ~20MB (скачивается с HuggingFace)");
    console.log("   Поддержка: русский, английский и 100+ языков\n");
    
    generator = await pipeline(
      "feature-extraction", 
      "Xenova/all-MiniLM-L6-v2",
      {
        progress_callback: (progress) => {
          if (progress.status === "progress") {
            const percent = progress.progress.toFixed(0);
            process.stdout.write(`\r   Загрузка: ${percent}%`);
          }
        }
      }
    );
    
    console.log("\n✅ Модель загружена. Готов считать смыслы.");
    isInitializing = false;
    return generator;
  } catch (error) {
    console.error("\n❌ Ошибка загрузки модели:", error.message);
    isInitializing = false;
    throw error;
  }
}

/**
 * Превращает текст в вектор (embedding)
 * @param {string} text - Текст для векторизации
 * @returns {Promise<number[]>} - Вектор (массив чисел)
 */
export async function textToVector(text) {
  if (!text || typeof text !== "string") {
    throw new Error("text должен быть непустой строкой");
  }
  
  const model = await initEmbedder();
  
  // Генерируем векторы
  const output = await generator(text, {
    pooling: "mean",        // Усреднение токенов
    normalize: true,        // Нормализация вектора
  });
  
  // Возвращаем массив чисел (Vector)
  // Размер вектора: 384 (для all-MiniLM-L6-v2)
  return Array.from(output.data);
}

/**
 * Косинусное сходство между двумя векторами
 * @param {number[]} vecA - Первый вектор
 * @param {number[]} vecB - Второй вектор
 * @returns {number} - Сходство (0..1, где 1 = полностью похожие)
 */
export function cosineSimilarity(vecA, vecB) {
  if (vecA.length !== vecB.length) {
    throw new Error(`Векторы разной длины: ${vecA.length} vs ${vecB.length}`);
  }
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  
  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  
  // Коррекция для floating point ошибок
  return Math.max(-1, Math.min(1, similarity));
}

/**
 * Тестирование модели
 */
export async function testEmbedding() {
  console.log("🧪 Тестирование модели...\n");
  
  await initEmbedder();
  
  const texts = [
    "автосалон",
    "ремонт автомобилей",
    "станция техобслуживания",
    "салон красоты",
  ];
  
  console.log("📊 Создаю векторы для тестовых фраз:\n");
  
  const vectors = await Promise.all(
    texts.map(text => textToVector(text))
  );
  
  console.log("✅ Векторы созданы. Размер:", vectors[0].length);
  console.log("\n📈 Сходство фраз:\n");
  
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const similarity = cosineSimilarity(vectors[i], vectors[j]);
      const percentage = (similarity * 100).toFixed(1);
      
      console.log(`   "${texts[i]}" ↔ "${texts[j]}"`);
      console.log(`   Сходство: ${percentage}%\n`);
    }
  }
  
  console.log("💡 Ожидаем высокое сходство между:");
  console.log("   - автосалон ↔ ремонт автомобилей (~70-80%)");
  console.log("   - автосалон ↔ станция техобслуживания (~60-70%)");
  console.log("   - низкое сходство с салоном красоты (~10-30%)");
}
