import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { hashPassword } from './auth.js';

const projectRoot = process.cwd();
const dataDirectory = path.join(projectRoot, 'data');
const databasePath = path.join(dataDirectory, 'restaurant.db');

if (!fs.existsSync(dataDirectory)) {
  fs.mkdirSync(dataDirectory, { recursive: true });
}

export const db = new Database(databasePath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function hasColumn(tableName, columnName) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return columns.some((column) => column.name === columnName);
}

function ensureTableLayoutColumns() {
  if (!hasColumn('tables', 'layout_row')) {
    db.exec('ALTER TABLE tables ADD COLUMN layout_row INTEGER NOT NULL DEFAULT 0');
  }

  if (!hasColumn('tables', 'layout_col')) {
    db.exec('ALTER TABLE tables ADD COLUMN layout_col INTEGER NOT NULL DEFAULT 0');
  }

  const rows = db
    .prepare('SELECT id, section_id, layout_row, layout_col FROM tables ORDER BY section_id ASC, id ASC')
    .all();

  const occupiedBySection = new Map();
  const updates = [];

  for (const row of rows) {
    const sectionKey = String(row.section_id);
    const occupied = occupiedBySection.get(sectionKey) ?? new Set();
    occupiedBySection.set(sectionKey, occupied);

    const currentRow = Number(row.layout_row);
    const currentCol = Number(row.layout_col);
    const currentKey = `${currentRow}:${currentCol}`;

    if (Number.isInteger(currentRow) && currentRow >= 0 && Number.isInteger(currentCol) && currentCol >= 0 && !occupied.has(currentKey)) {
      occupied.add(currentKey);
      continue;
    }

    let slotIndex = 0;
    let slotKey = `${Math.floor(slotIndex / 12)}:${slotIndex % 12}`;

    while (occupied.has(slotKey)) {
      slotIndex += 1;
      slotKey = `${Math.floor(slotIndex / 12)}:${slotIndex % 12}`;
    }

    occupied.add(slotKey);

    updates.push({
      id: Number(row.id),
      layout_row: Math.floor(slotIndex / 12),
      layout_col: slotIndex % 12
    });
  }

  if (updates.length > 0) {
    const updateStatement = db.prepare('UPDATE tables SET layout_row = ?, layout_col = ? WHERE id = ?');
    const updateTransaction = db.transaction((items) => {
      for (const item of items) {
        updateStatement.run(item.layout_row, item.layout_col, item.id);
      }
    });

    updateTransaction(updates);
  }
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_number TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      section_id INTEGER NOT NULL,
      layout_row INTEGER NOT NULL DEFAULT 0,
      layout_col INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(table_number, section_id),
      FOREIGN KEY(section_id) REFERENCES sections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      guests INTEGER NOT NULL,
      reservation_date TEXT NOT NULL,
      reservation_time TEXT NOT NULL,
      table_id INTEGER NOT NULL,
      section_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(table_id) REFERENCES tables(id) ON DELETE CASCADE,
      FOREIGN KEY(section_id) REFERENCES sections(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER,
      amount INTEGER NOT NULL,
      razorpay_order_id TEXT NOT NULL UNIQUE,
      razorpay_payment_id TEXT,
      payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'success', 'failed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tables_section ON tables(section_id);
    CREATE INDEX IF NOT EXISTS idx_reservations_lookup ON reservations(table_id, reservation_date, reservation_time, status);
    CREATE INDEX IF NOT EXISTS idx_reservations_date_status ON reservations(reservation_date, status);
    CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(razorpay_order_id);
    CREATE INDEX IF NOT EXISTS idx_payments_reservation_id ON payments(reservation_id);
  `);

  ensureTableLayoutColumns();

  const adminCountRow = db.prepare('SELECT COUNT(*) AS count FROM admins').get();
  const adminCount = Number(adminCountRow?.count ?? 0);

  if (adminCount === 0) {
    const defaultAdminEmail = String(process.env.ADMIN_EMAIL ?? 'admin@restaurant.com').toLowerCase().trim();
    const defaultAdminPassword = String(process.env.ADMIN_PASSWORD ?? 'admin123');

    db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)').run(
      defaultAdminEmail,
      hashPassword(defaultAdminPassword)
    );
  }
}

initializeDatabase();
