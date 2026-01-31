/**
 * Тестовый скрипт для создания тестовых данных
 * Используется для проверки базовой функциональности без реальных API
 */

import { contacts, logs } from "../database/db.js";

// Тестовые контакты
const testContacts = [
  {
    name: "Иван Петров",
    company_name: "Автоцентр Премиум",
    industry: "Ритейл",
    city: "Москва",
    telegram_id: "test_ivan_123",
    telegram_username: "ivan_petrov",
    telegram_followers: 5000,
    phone: "+7 999 123 45 67",
    email: "ivan@autopremium.ru",
    website: "https://autopremium.ru",
    instagram: "autopremium_msk",
    instagram_followers: 3500,
    vk: "https://vk.com/autopremium",
    description: "Премиальный автосервис в центре Москвы",
    source: "test",
    source_url: "test://example.com",
    validation_status: "validated",
    outreach_status: "pending",
    quality_score: 85,
    notes: "Тестовый контакт высокого качества",
  },
  {
    name: "Мария Иванова",
    company_name: "Кафе Уют",
    industry: "HoReCa",
    city: "Санкт-Петербург",
    telegram_id: "test_maria_456",
    telegram_username: "maria_ivanova",
    telegram_followers: 3200,
    phone: "+7 999 234 56 78",
    email: "maria@cafeuyut.spb.ru",
    website: "https://cafeuyut.spb.ru",
    instagram: "cafeuyut_spb",
    instagram_followers: 2800,
    vk: null,
    description: "Кофейня в центре города",
    source: "test",
    source_url: "test://example.com",
    validation_status: "validated",
    outreach_status: "pending",
    quality_score: 75,
    notes: "Тестовый контакт среднего качества",
  },
  {
    name: "Алексей Сидоров",
    company_name: "СтройМастер",
    industry: "Строительство",
    city: "Екатеринбург",
    telegram_id: "test_alex_789",
    telegram_username: "alex_sidorov",
    telegram_followers: 1500,
    phone: "+7 999 345 67 89",
    email: "alex@stroymaster.ru",
    website: null,
    instagram: null,
    instagram_followers: 0,
    vk: "https://vk.com/stroymaster",
    description: "Строительная компания",
    source: "test",
    source_url: "test://example.com",
    validation_status: "pending",
    outreach_status: "pending",
    quality_score: 45,
    notes: "Тестовый контакт низкого качества",
  },
  {
    name: "Елена Козлова",
    company_name: "Салон Красоты Элегант",
    industry: "Красота",
    city: "Казань",
    telegram_id: "test_elena_012",
    telegram_username: "elena_kozlova",
    telegram_followers: 4200,
    phone: "+7 999 456 78 90",
    email: "elena@elegant-beauty.ru",
    website: "https://elegant-beauty.ru",
    instagram: "elegant_beauty_kzn",
    instagram_followers: 5200,
    vk: null,
    description: "Премиальный салон красоты",
    source: "test",
    source_url: "test://example.com",
    validation_status: "validated",
    outreach_status: "sent",
    quality_score: 90,
    notes: "Тестовый контакт - уже отправлен outreach",
  },
  {
    name: "Дмитрий Волков",
    company_name: "IT Solutions",
    industry: "IT",
    city: "Новосибирск",
    telegram_id: "test_dmitry_345",
    telegram_username: "dmitry_volkov",
    telegram_followers: 800,
    phone: "+7 999 567 89 01",
    email: "dmitry@itsolutions.ru",
    website: "https://itsolutions.ru",
    instagram: null,
    instagram_followers: 0,
    vk: null,
    description: "IT-компания",
    source: "test",
    source_url: "test://example.com",
    validation_status: "invalid",
    outreach_status: "pending",
    quality_score: 25,
    notes: "Тестовый контакт - невалидный",
  },
];

console.log("🧪 Создание тестовых данных...\n");

let inserted = 0;
let skipped = 0;

for (const contact of testContacts) {
  try {
    contacts.insert.run(
      contact.name,
      contact.company_name,
      contact.industry,
      contact.city,
      contact.telegram_id,
      contact.telegram_username,
      contact.telegram_followers,
      contact.phone,
      contact.email,
      contact.website,
      contact.instagram,
      contact.instagram_followers,
      contact.vk,
      contact.description,
      contact.source,
      contact.source_url,
      contact.validation_status,
      contact.outreach_status,
      contact.quality_score,
      contact.notes,
    );
    inserted++;
    console.log(`✅ Создан: ${contact.name} (${contact.company_name})`);
  } catch (error) {
    if (error.message.includes("UNIQUE constraint")) {
      skipped++;
      console.log(`⏭️  Пропущен (дубликат): ${contact.name}`);
    } else {
      console.error(`❌ Ошибка: ${contact.name} - ${error.message}`);
    }
  }
}

// Добавляем тестовые логи фарминга
logs.insertFarmLog.run("test", "Тестовый поиск", inserted);
logs.insertFarmLog.run("yandex", "Поиск в Яндекс", 5);
logs.insertFarmLog.run("2gis", "Поиск в 2GIS", 3);

// Статистика
const stats = contacts.getStats.get();

console.log(`\n${"=".repeat(50)}`);
console.log("📊 Статистика базы данных:");
console.log("=".repeat(50));
console.log(`   Всего контактов: ${stats.total}`);
console.log(`   Валидировано: ${stats.validated}`);
console.log(`   Отправлено: ${stats.sent}`);
console.log(`   Отвечено: ${stats.responded}`);
console.log(`   Конвертировано: ${stats.converted}`);
console.log(`   Средний quality: ${Math.round(stats.avg_quality || 0)}/100`);
console.log("=".repeat(50));
console.log(`\n✅ Создано: ${inserted} контактов`);
console.log(`⏭️  Пропущено: ${skipped} контактов`);
console.log("\n🎉 Тестовые данные готовы!\n");
