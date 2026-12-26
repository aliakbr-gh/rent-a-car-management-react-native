import type { Sql } from '../db/database';
import { addDays, addMonths, dateOf, hoursBetween, monthRange, nowMoment } from '../utils/dates';
import { round2 } from '../utils/numbers';
import type { ExpenseCategory } from './expenses';

type Range = { from: string; to: string };

export interface ProfitLoss {
  bookings: number;
  rent: number;
  driver: number;
  /** Late days, extra km, fuel, damage, tolls and other charges. */
  extras: number;
  otherIncome: number;
  income: number;
  expenses: { category: ExpenseCategory; amount: number }[];
  totalExpenses: number;
  /** Partners' part of rent, less their part of expenses. */
  partners: number;
  /** What is left for the business owner. */
  profit: number;
}

/** Income counts on the day a car comes back, when its bill is final. */
export async function profitLoss(db: Sql, { from, to }: Range): Promise<ProfitLoss> {
  const [income, other, expenses, partners] = await Promise.all([
    db.get<{ bookings: number; rent: number; driver: number; total: number }>(
      `SELECT COUNT(*) bookings, COALESCE(SUM(days * rate - discount), 0) rent,
         COALESCE(SUM(days * driver_rate), 0) driver, COALESCE(SUM(total), 0) total
       FROM bookings WHERE status = 'returned' AND SUBSTR(returned_at, 1, 10) BETWEEN ? AND ?`,
      [from, to]),
    db.get<{ total: number }>(
      `SELECT COALESCE(SUM(amount), 0) total FROM cash_entries
       WHERE type = 'other_income' AND date BETWEEN ? AND ?`, [from, to]),
    db.all<{ category: ExpenseCategory; amount: number }>(
      `SELECT category, ROUND(SUM(amount), 2) amount FROM expenses
       WHERE date BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC`, [from, to]),
    db.get<{ total: number }>(
      `SELECT COALESCE(SUM(amount), 0) total FROM partner_entries
       WHERE type IN ('rent','expense') AND date BETWEEN ? AND ?`, [from, to]),
  ]);
  const { bookings, rent, driver, total } = income!;
  const totalExpenses = round2(expenses.reduce((sum, e) => sum + e.amount, 0));
  const all = round2(total + other!.total);
  return {
    bookings,
    rent: round2(rent),
    driver: round2(driver),
    extras: round2(total - rent - driver),
    otherIncome: round2(other!.total),
    income: all,
    expenses,
    totalExpenses,
    partners: round2(partners!.total),
    profit: round2(all - totalExpenses - partners!.total),
  };
}

export interface CarResult {
  id: number;
  reg_no: string;
  name: string;
  bookings: number;
  income: number;
  expenses: number;
  partners: number;
  profit: number;
  daysOut: number;
  /** Percent of the period the car was out. */
  utilisation: number;
  purchase_price: number | null;
}

export async function carResults(
  db: Sql,
  { from, to }: Range,
  now = nowMoment(),
  carId: number | null = null,
): Promise<CarResult[]> {
  const cars = await db.all<Omit<CarResult, 'profit' | 'daysOut' | 'utilisation'>>(
    `SELECT c.id, c.reg_no, c.make || ' ' || c.model name, c.purchase_price,
       COALESCE(b.n, 0) bookings, COALESCE(b.total, 0) income,
       COALESCE((SELECT SUM(amount) FROM expenses
         WHERE car_id = c.id AND date BETWEEN ?1 AND ?2), 0) expenses,
       COALESCE((SELECT SUM(amount) FROM partner_entries
         WHERE car_id = c.id AND type IN ('rent','expense') AND date BETWEEN ?1 AND ?2), 0) partners
     FROM cars c LEFT JOIN (
       SELECT car_id, COUNT(*) n, SUM(total) total FROM bookings
       WHERE status = 'returned' AND SUBSTR(returned_at, 1, 10) BETWEEN ?1 AND ?2 GROUP BY car_id
     ) b ON b.car_id = c.id
     WHERE ?3 IS NULL OR c.id = ?3`,
    [from, to, carId],
  );
  // Days still to come would make a car look idle, so the period stops at the present.
  const start = `${from}T00:00`;
  const fullEnd = `${addDays(to, 1)}T00:00`;
  const end = fullEnd < now ? fullEnd : now;
  const trips = await db.all<{ car_id: number; start_at: string; finish: string }>(
    `SELECT car_id, start_at, COALESCE(returned_at, ?2) finish FROM bookings
     WHERE status IN ('active','returned') AND start_at < ?2 AND COALESCE(returned_at, ?2) > ?1`,
    [start, end],
  );
  const hours = new Map<number, number>();
  for (const trip of trips) {
    const a = trip.start_at > start ? trip.start_at : start;
    const b = trip.finish < end ? trip.finish : end;
    hours.set(trip.car_id, (hours.get(trip.car_id) ?? 0) + Math.max(0, hoursBetween(a, b)));
  }
  const period = Math.max(0, hoursBetween(start, end));
  return cars
    .map(car => {
      const out = hours.get(car.id) ?? 0;
      return {
        ...car,
        income: round2(car.income),
        expenses: round2(car.expenses),
        partners: round2(car.partners),
        profit: round2(car.income - car.expenses - car.partners),
        daysOut: Math.round((out / 24) * 10) / 10,
        utilisation: period ? Math.min(100, Math.round((out / period) * 100)) : 0,
      };
    })
    .sort((a, b) => b.profit - a.profit || a.reg_no.localeCompare(b.reg_no));
}

export async function monthlyTrend(db: Sql, lastMonth: string, count = 6) {
  const months = Array.from({ length: count }, (_, i) => addMonths(lastMonth, i - count + 1));
  return Promise.all(
    months.map(async month => {
      const { income, totalExpenses, partners, profit } = await profitLoss(db, monthRange(month));
      return { month, income, costs: round2(totalExpenses + partners), profit };
    }),
  );
}

export const topCustomers = (db: Sql, { from, to }: Range, limit = 10) =>
  db.all<{ id: number; name: string; phone: string; trips: number; total: number }>(
    `SELECT u.id, u.name, u.phone, COUNT(*) trips, ROUND(SUM(b.total), 2) total
     FROM bookings b JOIN customers u ON u.id = b.customer_id
     WHERE b.status = 'returned' AND SUBSTR(b.returned_at, 1, 10) BETWEEN ? AND ?
     GROUP BY u.id ORDER BY total DESC, trips DESC LIMIT ?`,
    [from, to, limit],
  );

export interface Dashboard {
  out: number;
  free: number;
  workshop: number;
  reservedNext: number;
  receivable: number;
  partnersOwed: number;
  deposits: number;
}

export async function dashboard(db: Sql): Promise<Dashboard> {
  const row = await db.get<Dashboard>(`SELECT
    (SELECT COUNT(*) FROM bookings WHERE status = 'active') out,
    (SELECT COUNT(*) FROM cars c WHERE status = 'active'
      AND NOT EXISTS (SELECT 1 FROM bookings WHERE car_id = c.id AND status = 'active')) free,
    (SELECT COUNT(*) FROM cars WHERE status = 'maintenance') workshop,
    (SELECT COUNT(*) FROM bookings WHERE status = 'reserved') reservedNext,
    (SELECT COALESCE(SUM(MAX(balance, 0)), 0) FROM (
      SELECT ROUND(c.opening_balance
        + COALESCE((SELECT SUM(total) FROM bookings
            WHERE customer_id = c.id AND status IN ('active','returned')), 0)
        - COALESCE((SELECT SUM(CASE type WHEN 'payment' THEN amount WHEN 'deposit_used' THEN amount
            WHEN 'refund' THEN -amount ELSE 0 END) FROM payments WHERE customer_id = c.id), 0), 2) balance
      FROM customers c)) receivable,
    (SELECT COALESCE(SUM(MAX(total, 0)), 0) FROM (
      SELECT ROUND(SUM(amount), 2) total FROM partner_entries GROUP BY partner_id)) partnersOwed,
    (SELECT COALESCE(SUM(CASE type WHEN 'deposit' THEN amount WHEN 'deposit_refund' THEN -amount
      WHEN 'deposit_used' THEN -amount ELSE 0 END), 0) FROM payments) deposits`);
  return row!;
}

export type AlertKind =
  | 'overdue'
  | 'returnToday'
  | 'pickup'
  | 'insurance'
  | 'token'
  | 'serviceDate'
  | 'serviceKm';

export interface Alert {
  kind: AlertKind;
  late: boolean;
  bookingId: number | null;
  carId: number;
  car: string;
  customer: string | null;
  /** A date, or a moment for bookings. Null for a service due by distance. */
  due: string | null;
  km: number | null;
}

const PAPERS_DAYS = 15;
const SERVICE_KM = 500;

/** What needs doing, most urgent first. */
export async function listAlerts(db: Sql, now = nowMoment()): Promise<Alert[]> {
  const day = dateOf(now);
  const soon = addDays(day, PAPERS_DAYS);
  const rows = await db.all<Omit<Alert, 'late'>>(
    `SELECT CASE WHEN b.status = 'reserved' THEN 'pickup' WHEN b.end_at < ?1 THEN 'overdue'
         ELSE 'returnToday' END kind,
       b.id bookingId, c.id carId, c.make || ' ' || c.model || ' ' || c.reg_no car, u.name customer,
       CASE b.status WHEN 'reserved' THEN b.start_at ELSE b.end_at END due, NULL km
     FROM bookings b JOIN cars c ON c.id = b.car_id JOIN customers u ON u.id = b.customer_id
     WHERE (b.status = 'active' AND SUBSTR(b.end_at, 1, 10) <= ?2)
        OR (b.status = 'reserved' AND SUBSTR(b.start_at, 1, 10) <= ?2)
     UNION ALL
     SELECT kind, NULL, id, car, NULL, due, NULL FROM (
       SELECT 'insurance' kind, id, make || ' ' || model || ' ' || reg_no car, insurance_expiry due, status FROM cars
       UNION ALL SELECT 'token', id, make || ' ' || model || ' ' || reg_no, token_expiry, status FROM cars
       UNION ALL SELECT 'serviceDate', id, make || ' ' || model || ' ' || reg_no, service_date, status FROM cars)
     WHERE status <> 'retired' AND due <= ?3
     UNION ALL
     SELECT 'serviceKm', NULL, id, make || ' ' || model || ' ' || reg_no, NULL, NULL, service_km - odometer
     FROM cars WHERE status <> 'retired' AND service_km - odometer <= ${SERVICE_KM}`,
    [now, day, soon],
  );
  const order: AlertKind[] = [
    'overdue', 'returnToday', 'pickup', 'insurance', 'token', 'serviceDate', 'serviceKm',
  ];
  return rows
    .map(row => ({
      ...row,
      late: row.due == null ? row.km! < 0 : row.due.length > 10 ? row.due < now : row.due < day,
    }))
    .sort((a, b) =>
      Number(b.late) - Number(a.late) ||
      order.indexOf(a.kind) - order.indexOf(b.kind) ||
      (a.due ?? '').localeCompare(b.due ?? ''));
}
