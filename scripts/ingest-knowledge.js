/**
 * Z-READ Module (Ingestion)
 * Читает папку knowledge/ и создает векторную базу.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KNOWLEDGE_PATH = path.join(__dirname, "../knowledge");
const VECTOR_STORE_PATH = path.join(__dirname, "../knowledge_vectors.json");

/**
 * Простая эмбеддинг-функция (эмуляция для примера)
 * В реальном продакшене здесь будет вызов к OpenAI / локальной модели
 */
function createEmbedding(text) {
  // Простая эмуляция: создаем хеш на основе слов
  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const uniqueWords = [...new Set(words)];
  
  // Создаем числовой вектор на основе кодов символов
  const vector = uniqueWords.slice(0, 1536).map(word => {
    let hash = 0;
    for (let i = 0; i < word.length; i++) {
      hash = word.charCodeAt(i) + ((hash << 5) - hash);
    }
    return (hash / 0x7FFFFFFF); // Нормализуем в -1..1
  });
  
  // Дополняем до 1536 (стандартный размер OpenAI)
  while (vector.length < 1536) {
    vector.push(0);
  }
  
  return vector;
}

/**
 * Сходство косинусов (Cosine Similarity)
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
 * Читает все файлы из папки knowledge/
 */
async function loadKnowledgeFiles() {
  const files = await fs.readdir(KNOWLEDGE_PATH);
  const textFiles = files.filter(f => 
    f.endsWith('.txt') || f.endsWith('.md')
  );
  
  const documents = [];
  
  for (const file of textFiles) {
    const filePath = path.join(KNOWLEDGE_PATH, file);
    const content = await fs.readFile(filePath, "utf-8");
    
    // Разбиваем на чанки по заголовкам (##)
    const chunks = content.split(/(?=^#{1,3}\s)/m).filter(chunk => chunk.trim().length > 50);
    
    for (const chunk of chunks) {
      documents.push({
        id: `${file}-${documents.length}`,
        filename: file,
        content: chunk.trim(),
        metadata: {
          filename: file,
          size: chunk.length
        }
      });
    }
  }
  
  return documents;
}

/**
 * Главная функция инжеста
 */
async function ingestKnowledge() {
  console.log("📖 Z-READ: Читаю базу знаний...\n");
  
  try {
    // 1. Проверяем папку knowledge/
    try {
      await fs.access(KNOWLEDGE_PATH);
    } catch {
      await fs.mkdir(KNOWLEDGE_PATH);
      console.log("📂 Папка knowledge создана. Положи туда текстовые файлы.\n");
      return;
    }
    
    // 2. Загружаем документы
    const docs = await loadKnowledgeFiles();
    console.log(`📄 Найдено документов: ${docs.length}\n`);
    
    if (docs.length === 0) {
      console.log("⚠️  В папке knowledge нет файлов .txt или .md\n");
      return;
    }
    
    // 3. Создаем векторы для каждого документа
    console.log("🔄 Создаю векторы...");
    const vectors = docs.map(doc => ({
      ...doc,
      embedding: createEmbedding(doc.content)
    }));
    console.log(`✅ Создано векторов: ${vectors.length}\n`);
    
    // 4. Сохраняем в JSON файл (как простое хранилище)
    await fs.writeFile(VECTOR_STORE_PATH, JSON.stringify(vectors, null, 2));
    console.log(`💾 База знаний сохранена в: ${VECTOR_STORE_PATH}\n`);
    
    // 5. Показываем статистику
    console.log("📊 Статистика базы знаний:\n");
    const byFile = {};
    vectors.forEach(v => {
      byFile[v.filename] = (byFile[v.filename] || 0) + 1;
    });
    
    for (const [file, count] of Object.entries(byFile)) {
      console.log(`   ${file}: ${count} чанков`);
    }
    
    console.log(`\n✅ База знаний насыщена! Теперь Clawd может использовать её.\n`);
    console.log("💡 Для поиска используй: node scripts/query-knowledge.js 'поисковый запрос'\n");
    
  } catch (error) {
    console.error("❌ Ошибка при инжесте:", error.message);
    throw error;
  }
}

ingestKnowledge();
