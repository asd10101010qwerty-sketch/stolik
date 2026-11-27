import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS restaurants (
  id                  INTEGER PRIMARY KEY,
  slug                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  address             TEXT NOT NULL DEFAULT '',
  phone               TEXT NOT NULL DEFAULT '',
  currency            TEXT NOT NULL DEFAULT 'UZS',
  timezone            TEXT NOT NULL,
  open_time           TEXT NOT NULL DEFAULT '10:00',
  close_time          TEXT NOT NULL DEFAULT '23:00',
  closed_weekdays     TEXT NOT NULL DEFAULT '',
  slot_minutes        INTEGER NOT NULL DEFAULT 30,
  booking_minutes     INTEGER NOT NULL DEFAULT 120,
  deposit_per_guest   INTEGER NOT NULL DEFAULT 0 CHECK (deposit_per_guest >= 0),
  booking_window_days INTEGER NOT NULL DEFAULT 30,
  min_lead_minutes    INTEGER NOT NULL DEFAULT 60,
  accepting_bookings  INTEGER NOT NULL DEFAULT 1,
  trial_ends_at       TEXT NOT NULL,
  paid_until          TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner','staff')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS dining_tables (
  id            INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  label         TEXT NOT NULL,
  seats_min     INTEGER NOT NULL CHECK (seats_min >= 1),
  seats_max     INTEGER NOT NULL CHECK (seats_max >= seats_min),
  zone          TEXT NOT NULL DEFAULT '',
  shape         TEXT NOT NULL DEFAULT 'square' CHECK (shape IN ('round','square','rect')),
  x             REAL NOT NULL DEFAULT 50 CHECK (x BETWEEN 0 AND 100),
  y             REAL NOT NULL DEFAULT 50 CHECK (y BETWEEN 0 AND 100),
  active        INTEGER NOT NULL DEFAULT 1,
  UNIQUE (restaurant_id, label)
);

CREATE TABLE IF NOT EXISTS menu_categories (
  id            INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  sort          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dishes (
  id            INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id   INTEGER REFERENCES menu_categories(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  price         INTEGER NOT NULL CHECK (price >= 0),
  image_url     TEXT,
  available     INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bookings (
  id              INTEGER PRIMARY KEY,
  restaurant_id   INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  table_id        INTEGER REFERENCES dining_tables(id) ON DELETE SET NULL,
  table_label     TEXT NOT NULL,
  code            TEXT NOT NULL UNIQUE,
  access_token    TEXT NOT NULL UNIQUE,
  date            TEXT NOT NULL,
  start_min       INTEGER NOT NULL,
  end_min         INTEGER NOT NULL CHECK (end_min > start_min),
  guests          INTEGER NOT NULL CHECK (guests >= 1),
  customer_name   TEXT NOT NULL,
  customer_phone  TEXT NOT NULL,
  customer_email  TEXT NOT NULL DEFAULT '',
  comment         TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL CHECK (status IN ('pending_payment','confirmed','completed','no_show','cancelled','expired')),
  source          TEXT NOT NULL CHECK (source IN ('online','admin')),
  items_total     INTEGER NOT NULL DEFAULT 0,
  deposit_total   INTEGER NOT NULL DEFAULT 0,
  total           INTEGER NOT NULL DEFAULT 0,
  hold_expires_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_bookings_restaurant_date ON bookings (restaurant_id, date);
CREATE INDEX IF NOT EXISTS idx_bookings_table_date ON bookings (table_id, date);

CREATE TABLE IF NOT EXISTS booking_items (
  id         INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  dish_id    INTEGER REFERENCES dishes(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  price      INTEGER NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty > 0)
);

CREATE TABLE IF NOT EXISTS payments (
  id             INTEGER PRIMARY KEY,
  booking_id     INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount         INTEGER NOT NULL,
  currency       TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('succeeded','failed')),
  provider       TEXT NOT NULL,
  card_brand     TEXT,
  card_last4     TEXT,
  failure_reason TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments (booking_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id            INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  entity_id     INTEGER,
  details       TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_restaurant ON audit_log (restaurant_id, created_at);
`;

function openDatabase(): DatabaseSync {
  const file = process.env.DB_FILE
    ?? path.join(path.resolve(process.env.DATA_DIR ?? 'data'), 'stolik.db');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const database = new DatabaseSync(file);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  database.exec(SCHEMA);
  return database;
}

export const db = openDatabase();

const statements = new Map<string, StatementSync>();

function stmt(sql: string): StatementSync {
  let s = statements.get(sql);
  if (!s) {
    s = db.prepare(sql);
    statements.set(sql, s);
  }
  return s;
}

export type Row = Record<string, SQLInputValue>;

export function get<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return stmt(sql).get(...params) as T | undefined;
}

export function all<T = Row>(sql: string, ...params: SQLInputValue[]): T[] {
  return stmt(sql).all(...params) as T[];
}

export function run(sql: string, ...params: SQLInputValue[]): { changes: number; lastId: number } {
  const r = stmt(sql).run(...params);
  return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
}

let depth = 0;

/**
 * Транзакция с блокировкой записи (BEGIN IMMEDIATE): проверка свободного столика
 * и вставка брони выполняются атомарно, без гонки двух гостей за один столик.
 */
export function transaction<T>(fn: () => T): T {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    depth--;
  }
}

export function audit(
  restaurantId: number,
  userId: number | null,
  action: string,
  entity: string,
  entityId: number | null,
  details: Record<string, unknown> = {},
): void {
  run(
    'INSERT INTO audit_log (restaurant_id, user_id, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    restaurantId, userId, action, entity, entityId, JSON.stringify(details),
  );
}
