import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = path.join(__dirname, 'contacts.db');
const db = new Database(dbPath);

// Включаем WAL mode для лучшей производительности
db.pragma('journal_mode = WAL');

// Создание таблиц
function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      company_name TEXT,
      industry TEXT,
      city TEXT,
      telegram_id TEXT UNIQUE,
      telegram_username TEXT,
      telegram_followers INTEGER DEFAULT 0,
      phone TEXT,
      email TEXT,
      website TEXT,
      instagram TEXT,
      instagram_followers INTEGER DEFAULT 0,
      vk TEXT,
      description TEXT,
      source TEXT,
      source_url TEXT,
      validation_status TEXT DEFAULT 'pending', -- pending, validated, invalid
      validation_date DATETIME,
      outreach_status TEXT DEFAULT 'pending', -- pending, sent, responded, converted, not_interested
      outreach_date DATETIME,
      last_contact_date DATETIME,
      quality_score INTEGER DEFAULT 0, -- 0-100, на основе валидации
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_telegram ON contacts(telegram_id);
    CREATE INDEX IF NOT EXISTS idx_validation_status ON contacts(validation_status);
    CREATE INDEX IF NOT EXISTS idx_outreach_status ON contacts(outreach_status);
    CREATE INDEX IF NOT EXISTS idx_industry ON contacts(industry);
    CREATE INDEX IF NOT EXISTS idx_quality ON contacts(quality_score);

    CREATE TABLE IF NOT EXISTS outreach_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id INTEGER,
      message TEXT,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      response TEXT,
      responded_at DATETIME,
      status TEXT DEFAULT 'sent', -- sent, responded, failed
      FOREIGN KEY (contact_id) REFERENCES contacts(id)
    );

    CREATE TABLE IF NOT EXISTS farm_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT,
      query TEXT,
      contacts_found INTEGER,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS validation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id INTEGER,
      checks TEXT, -- JSON объект с результатами проверок
      passed BOOLEAN,
      notes TEXT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id)
    );
  `);
}

// Инициализация базы данных ПЕРЕД созданием prepared statements
initializeDatabase();

// CRUD операции для контактов
const contacts = {
  insert: db.prepare(`
    INSERT INTO contacts (
      name, company_name, industry, city, telegram_id, telegram_username,
      telegram_followers, phone, email, website, instagram, instagram_followers,
      vk, description, source, source_url, validation_status, outreach_status,
      quality_score, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),

  select: db.prepare('SELECT * FROM contacts WHERE id = ?'),
  selectByTelegramId: db.prepare('SELECT * FROM contacts WHERE telegram_id = ?'),
  selectPendingValidation: db.prepare('SELECT * FROM contacts WHERE validation_status = ? LIMIT ?'),
  selectPendingOutreach: db.prepare('SELECT * FROM contacts WHERE outreach_status = ? AND validation_status = ? ORDER BY quality_score DESC LIMIT ?'),

  updateValidationStatus: db.prepare(`
    UPDATE contacts
    SET validation_status = ?, validation_date = CURRENT_TIMESTAMP, quality_score = ?
    WHERE id = ?
  `),

  updateOutreachStatus: db.prepare(`
    UPDATE contacts
    SET outreach_status = ?, outreach_date = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  updateContact: db.prepare(`
    UPDATE contacts
    SET name = ?, company_name = ?, industry = ?, city = ?, telegram_id = ?,
        telegram_username = ?, telegram_followers = ?, phone = ?, email = ?,
        website = ?, instagram = ?, instagram_followers = ?, vk = ?,
        notes = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  getStats: db.prepare(`
    SELECT
      COUNT(*) as total,
      COUNT(CASE WHEN validation_status = 'validated' THEN 1 END) as validated,
      COUNT(CASE WHEN outreach_status = 'sent' THEN 1 END) as sent,
      COUNT(CASE WHEN outreach_status = 'responded' THEN 1 END) as responded,
      COUNT(CASE WHEN outreach_status = 'converted' THEN 1 END) as converted,
      AVG(quality_score) as avg_quality
    FROM contacts
  `),

  getHighQualityContacts: db.prepare(`
    SELECT * FROM contacts
    WHERE validation_status = 'validated' AND outreach_status = 'pending' AND quality_score >= 70
    ORDER BY quality_score DESC
    LIMIT ?
  `),

  getByTelegramUsername: db.prepare('SELECT * FROM contacts WHERE telegram_username = ?'),

  updateDescription: db.prepare(`
    UPDATE contacts
    SET description = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  updateNotes: db.prepare(`
    UPDATE contacts
    SET notes = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),
};

// CRUD операции для outreach сообщений
const messages = {
  insert: db.prepare(`
    INSERT INTO outreach_messages (contact_id, message, status)
    VALUES (?, ?, 'sent')
  `),

  updateResponse: db.prepare(`
    UPDATE outreach_messages
    SET response = ?, responded_at = CURRENT_TIMESTAMP, status = 'responded'
    WHERE id = ?
  `),

  getConversation: db.prepare(`
    SELECT * FROM outreach_messages
    WHERE contact_id = ?
    ORDER BY sent_at ASC
  `),
};

// CRUD операции для логов
const logs = {
  insertFarmLog: db.prepare(`
    INSERT INTO farm_logs (source, query, contacts_found)
    VALUES (?, ?, ?)
  `),

  insertValidationLog: db.prepare(`
    INSERT INTO validation_logs (contact_id, checks, passed, notes)
    VALUES (?, ?, ?, ?)
  `),

  getFarmStats: db.prepare(`
    SELECT
      source,
      SUM(contacts_found) as total_found,
      COUNT(*) as searches,
      MAX(timestamp) as last_search
    FROM farm_logs
    WHERE timestamp >= datetime('now', '-7 days')
    GROUP BY source
  `),
};

export { db, contacts, messages, logs };
