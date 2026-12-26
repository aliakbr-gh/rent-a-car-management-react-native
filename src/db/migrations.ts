import type { Database } from './database';
import { AppError } from '../utils/errors';

const METHOD = `method TEXT NOT NULL DEFAULT 'cash'
  CHECK (method IN ('cash','bank','easypaisa','jazzcash','card'))`;

/**
 * Each entry upgrades the schema by one version. Never edit a released entry: add a new one.
 * Backups record the version they were made with.
 */
const V1 = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,

  // The *_key columns hold numbers in one fixed form, for searching and matching.
  `CREATE TABLE partners (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
    phone TEXT, phone_key TEXT, whatsapp TEXT, whatsapp_key TEXT,
    cnic TEXT, address TEXT, notes TEXT)`,

  `CREATE TABLE cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT, reg_no TEXT NOT NULL UNIQUE COLLATE NOCASE,
    make TEXT NOT NULL, model TEXT NOT NULL, year INTEGER, color TEXT,
    fuel TEXT NOT NULL DEFAULT 'petrol'
      CHECK (fuel IN ('petrol','diesel','hybrid','electric','cng')),
    transmission TEXT NOT NULL DEFAULT 'manual' CHECK (transmission IN ('manual','automatic')),
    share_basis TEXT NOT NULL DEFAULT 'net' CHECK (share_basis IN ('net','gross')),
    daily_rate REAL NOT NULL CHECK (daily_rate > 0),
    km_limit INTEGER, extra_km_rate REAL NOT NULL DEFAULT 0,
    odometer INTEGER NOT NULL DEFAULT 0, purchase_price REAL,
    insurance_expiry TEXT, token_expiry TEXT, service_date TEXT, service_km INTEGER,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','maintenance','retired')),
    notes TEXT)`,
  `CREATE TABLE car_shares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
    percent REAL NOT NULL CHECK (percent > 0 AND percent <= 100),
    UNIQUE (car_id, partner_id))`,

  `CREATE TABLE customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
    phone TEXT NOT NULL, phone_key TEXT NOT NULL UNIQUE, whatsapp TEXT, whatsapp_key TEXT,
    cnic TEXT, address TEXT, license_no TEXT, license_expiry TEXT,
    guarantor_name TEXT, guarantor_phone TEXT,
    opening_balance REAL NOT NULL DEFAULT 0,
    blocked INTEGER NOT NULL DEFAULT 0, notes TEXT)`,

  `CREATE TABLE bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE RESTRICT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('reserved','active','returned','cancelled')),
    start_at TEXT NOT NULL, end_at TEXT NOT NULL CHECK (end_at > start_at),
    days INTEGER NOT NULL CHECK (days > 0), rate REAL NOT NULL CHECK (rate > 0),
    km_limit INTEGER, extra_km_rate REAL NOT NULL DEFAULT 0,
    driver_name TEXT, driver_rate REAL NOT NULL DEFAULT 0,
    other_charges REAL NOT NULL DEFAULT 0, discount REAL NOT NULL DEFAULT 0,
    destination TEXT, start_km INTEGER, fuel_out INTEGER, notes TEXT,
    returned_at TEXT, end_km INTEGER, fuel_in INTEGER,
    late_charge REAL NOT NULL DEFAULT 0, km_charge REAL NOT NULL DEFAULT 0,
    fuel_charge REAL NOT NULL DEFAULT 0, damage_charge REAL NOT NULL DEFAULT 0,
    toll_charge REAL NOT NULL DEFAULT 0, damage_note TEXT,
    total REAL NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX idx_bookings_car ON bookings(car_id, status, start_at)`,
  `CREATE INDEX idx_bookings_customer ON bookings(customer_id)`,
  `CREATE INDEX idx_bookings_returned ON bookings(status, returned_at)`,

  // A deposit is the customer's money: only 'deposit_used' ever pays for anything.
  `CREATE TABLE payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    booking_id INTEGER REFERENCES bookings(id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type IN
      ('payment','refund','deposit','deposit_refund','deposit_used')),
    amount REAL NOT NULL CHECK (amount > 0), ${METHOD}, notes TEXT,
    CHECK (booking_id IS NOT NULL OR type IN ('payment','refund')))`,
  `CREATE INDEX idx_payments_booking ON payments(booking_id)`,
  `CREATE INDEX idx_payments_customer ON payments(customer_id)`,
  `CREATE INDEX idx_payments_date ON payments(date)`,

  `CREATE TABLE expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
    car_id INTEGER REFERENCES cars(id) ON DELETE RESTRICT,
    category TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0),
    ${METHOD}, vendor TEXT, notes TEXT)`,
  `CREATE INDEX idx_expenses_date ON expenses(date)`,
  `CREATE INDEX idx_expenses_car ON expenses(car_id, date)`,

  // Positive: owed to the partner. The percent is kept, so later share changes leave history alone.
  `CREATE TABLE partner_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
    partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
    car_id INTEGER REFERENCES cars(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('rent','expense','payout','adjustment')),
    amount REAL NOT NULL, percent REAL, ${METHOD}, notes TEXT,
    ref_type TEXT CHECK (ref_type IN ('booking','expense')), ref_id INTEGER,
    UNIQUE (ref_type, ref_id, partner_id))`,
  `CREATE INDEX idx_partner_entries ON partner_entries(partner_id, date)`,
  `CREATE INDEX idx_partner_entries_date ON partner_entries(date)`,

  // Money that belongs to no booking or expense.
  `CREATE TABLE cash_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('opening','capital','other_income','drawing')),
    amount REAL NOT NULL CHECK (amount > 0), ${METHOD}, notes TEXT)`,
  `CREATE INDEX idx_cash_date ON cash_entries(date)`,

  `CREATE TRIGGER trg_bookings_shares AFTER DELETE ON bookings BEGIN
    DELETE FROM partner_entries WHERE ref_type = 'booking' AND ref_id = OLD.id; END`,
  `CREATE TRIGGER trg_expenses_shares AFTER DELETE ON expenses BEGIN
    DELETE FROM partner_entries WHERE ref_type = 'expense' AND ref_id = OLD.id; END`,
];

export const MIGRATIONS: readonly string[][] = [V1];
export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Database, migrations = MIGRATIONS): Promise<void> {
  await db.run('PRAGMA foreign_keys = ON');
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > migrations.length) {
    throw new AppError('databaseTooNew');
  }
  for (let version = current; version < migrations.length; version++) {
    await db.transaction(async tx => {
      for (const statement of migrations[version]) {
        await tx.run(statement);
      }
      await tx.run(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
