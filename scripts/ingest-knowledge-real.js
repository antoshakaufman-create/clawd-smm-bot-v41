/**
 * Z-READ Module V2 (Real Ingestion)
 * Читает папку knowledge/ и создает векторную базу с настоящими embeddings.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { textToVector } from "../utils/real-embedder.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KNOWLEDGE_PATH = path.join(__dirname, "../knowledge");
const VECTOR_STORE_PATH = path.join(__dirname, "../knowledge_vectors_real.json");

/**
 * Разбивает текст на чанки по заголовкам (##)
 */
function splitTextByHeaders(content) {
  // Разбиваем по заголовкам уровня 1-3
  const chunks = content.split(/(?=^#{1,3}\s)/m).filter(chunk => {
    return chunk.trim().length > 50; // Игнорируем слишком короткие
  });
  
  return chunks;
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
  
  console.log("📄 Обработка файлов:\n");
  
  for (const file of textFiles) {
    const filePath = path.join(KNOWLEDGE_PATH, file);
    const content = await fs.readFile(filePath, "utf-8");
    
    // Разбиваем на чанки
    const chunks = splitTextByHeaders(content);
    
    console.log(`   ${file}: ${chunks.length} чанков`);
    
    for (let i = 0; i < chunks.length; i++) {
      documents.push({
        id: `${file}-${i}`,
        filename: file,
        content: chunks[i].trim(),
        metadata: {
          filename: file,
          chunkIndex: i,
          size: chunks[i].length
        }
      });
    }
  }
  
  return documents;
}

/**
 * Главная функция инжеста с реальными embeddings
 */
async function ingestKnowledgeReal() {
  console.log("╔════════════════════════════════════════════════════════╗");
  console.log("║     Z-READ V2: Ingestion с Real Embeddings         ║");
  console.log("╚════════════════════════════════════════════════════════╝\n");
  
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
    console.log(`\n📊 Всего документов: ${docs.length}\n`);
    
    if (docs.length === 0) {
      console.log("⚠️  В папке knowledge нет файлов .txt или .md\n");
      return;
    }
    
    // 3. Создаем векторы для каждого документа с настоящими embeddings
    console.log("🔄 Векторизация базы знаний с Real Embeddings...");
    console.log("   Модель: Xenova/all-MiniLM-L6-v2");
    console.log("   Размер вектора: 384\n");
    
    const vectorStore = [];
    const totalDocs = docs.length;
    
    for (let i = 0; i < totalDocs; i++) {
      const doc = docs[i];
      
      try {
        // Превращаем текст в настоящий вектор (embedding)
        const vector = await textToVector(doc.content);
        
        vectorStore.push({
          ...doc,
          vector: vector // Сохраняем "Мышление" (384 числа)
        });
        
        // Прогресс-бар
        const percent = ((i + 1) / totalDocs * 100).toFixed(0);
        process.stdout.write(`\r   Прогресс: ${percent}% (${i + 1}/${totalDocs})`);
        
      } catch (error) {
        console.error(`\n❌ Ошибка векторизации документа ${doc.id}:`, error.message);
      }
    }
    
    console.log("\n");
    
    // 4. Сохраняем в JSON файл
    await fs.writeFile(VECTOR_STORE_PATH, JSON.stringify(vectorStore, null, 2));
    console.log(`💾 База знаний сохранена в: ${VECTOR_STORE_PATH}\n`);
    
    // 5. Показываем статистику
    console.log("📊 Статистика базы знаний:\n");
    const byFile = {};
    vectorStore.forEach(v => {
      byFile[v.filename] = (byFile[v.filename] || 0) + 1;
    });
    
    for (const [file, count] of Object.entries(byFile)) {
      console.log(`   ${file}: ${count} чанков`);
    }
    
    console.log(`\n✅ База знаний насыщена! Теперь Clawd может искать по СМЫСЛУ, а не по словам.\n`);
    console.log("💡 Для поиска используй: npm run query-knowledge:real 'поисковый запрос'\n");
    console.log("🧠 Теперь Clawd понимает что:");
    console.log("   - 'автосалон' = 'ремонт авто' = 'станция техобслуживания'");
    console.log("   - 'кафе' = 'кофейня' = 'место для кофе'");
    console.log("   - Даже если слова не совпадают, смысл будет найден!\n");
    
  } catch (error) {
    console.error("\n❌ Ошибка при инжесте:", error.message);
    throw error;
  }
}

ingestKnowledgeReal();
