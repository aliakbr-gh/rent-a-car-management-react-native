import type { Sql } from '../db/database';
import { round2 } from '../utils/numbers';
import { optionalText, requireDate, requirePositive } from '../utils/validate';
import type { Method } from './partners';
import { mustGet, save } from './records';

/** A line of a customer's or partner's account. `balance` runs from the oldest line. */
export interface LedgerLine {
  id: number;
  date: string;
  /** A key under `entry` in the translations. */
  kind: string;
  booking_id: number | null;
  car: string | null;
  notes: string | null;
  debit: number;
  credit: number;
  balance: number;
}

export interface Ledger {
  opening: number;
  lines: LedgerLine[];
  debit: number;
  credit: number;
  closing: number;
}

type RawLine = Omit<LedgerLine, 'balance'>;

/** `sign` is 1 when debits raise the balance (customers) and -1 when credits do (partners). */
function runBalance(start: number, rows: RawLine[], from: string, to: string, sign: 1 | -1): Ledger {
  let balance = start;
  let opening = start;
  let debit = 0;
  let credit = 0;
  const lines: LedgerLine[] = [];
  for (const row of rows) {
    if (row.date > to) {
      break;
    }
    balance = round2(balance + sign * (row.debit - row.credit));
    if (row.date < from) {
      opening = balance;
      continue;
    }
    debit += row.debit;
    credit += row.credit;
    lines.push({ ...row, balance });
  }
  return { opening, lines, debit: round2(debit), credit: round2(credit), closing: balance };
}

const ALWAYS = { from: '0000-01-01', to: '9999-12-31' };
type Range = { from: string; to: string };

/** What a customer was charged and paid. Deposits appear only when used, as they are not payment. */
export async function customerLedger(db: Sql, id: number, range: Range = ALWAYS): Promise<Ledger> {
  const customer = await mustGet<{ opening_balance: number }>(
    db, 'SELECT opening_balance FROM customers WHERE id = ?', [id]);
  const rows = await db.all<RawLine>(
    `SELECT b.id, SUBSTR(b.start_at, 1, 10) date, 'booking' kind, b.id booking_id,
       c.make || ' ' || c.model || ' ' || c.reg_no car, b.destination notes, b.total debit, 0 credit, 0 seq
     FROM bookings b JOIN cars c ON c.id = b.car_id
     WHERE b.customer_id = ?1 AND b.status IN ('active','returned')
     UNION ALL
     SELECT id, date, type, booking_id, NULL, notes,
       CASE type WHEN 'refund' THEN amount ELSE 0 END,
       CASE type WHEN 'refund' THEN 0 ELSE amount END, 1
     FROM payments WHERE customer_id = ?1 AND type IN ('payment','refund','deposit_used')
     ORDER BY date, seq, id`,
    [id],
  );
  return runBalance(customer.opening_balance, rows, range.from, range.to, 1);
}

/** What a partner earned, shared in costs, and was paid. */
export async function partnerLedger(db: Sql, id: number, range: Range = ALWAYS): Promise<Ledger> {
  const rows = await db.all<RawLine>(
    `SELECT e.id, e.date, e.type kind,
       CASE e.ref_type WHEN 'booking' THEN e.ref_id END booking_id,
       c.make || ' ' || c.model || ' ' || c.reg_no car, e.notes,
       MAX(-e.amount, 0) debit, MAX(e.amount, 0) credit
     FROM partner_entries e LEFT JOIN cars c ON c.id = e.car_id
     WHERE e.partner_id = ? ORDER BY e.date, e.id`,
    [id],
  );
  return runBalance(0, rows, range.from, range.to, -1);
}

export type CashType = 'opening' | 'capital' | 'other_income' | 'drawing';
export const CASH_TYPES: CashType[] = ['opening', 'capital', 'other_income', 'drawing'];

export const saveCashEntry = (
  db: Sql,
  input: {
    id?: number;
    date: string;
    type: CashType;
    amount: number | null;
    method?: Method;
    notes?: string | null;
  },
) =>
  db.transaction(tx =>
    save(tx, 'cash_entries', input.id, {
      date: requireDate(input.date),
      type: input.type,
      amount: round2(requirePositive(input.amount, 'amount')),
      method: input.method ?? 'cash',
      notes: optionalText(input.notes),
    }),
  );

export const deleteCashEntry = (db: Sql, id: number) =>
  db.run('DELETE FROM cash_entries WHERE id = ?', [id]);

export interface CashLine {
  source: 'payment' | 'expense' | 'partner' | 'cash';
  id: number;
  date: string;
  /** A key under `entry` or, for expenses, under `category`. */
  kind: string;
  party: string | null;
  method: Method;
  /** Positive: money in. */
  amount: number;
  notes: string | null;
}

/** Every movement of real money. Using a deposit moves none: it was already in the till. */
const CASH = `
  SELECT 'payment' source, p.id, p.date, p.type kind, u.name party, p.method,
    CASE WHEN p.type IN ('payment','deposit') THEN p.amount ELSE -p.amount END amount, p.notes
  FROM payments p JOIN customers u ON u.id = p.customer_id WHERE p.type <> 'deposit_used'
  UNION ALL
  SELECT 'expense', e.id, e.date, e.category, COALESCE(c.reg_no, e.vendor), e.method, -e.amount, e.notes
  FROM expenses e LEFT JOIN cars c ON c.id = e.car_id
  UNION ALL
  SELECT 'partner', e.id, e.date, e.type, p.name, e.method, e.amount, e.notes
  FROM partner_entries e JOIN partners p ON p.id = e.partner_id WHERE e.type = 'payout'
  UNION ALL
  SELECT 'cash', id, date, type, NULL, method,
    CASE type WHEN 'drawing' THEN -amount ELSE amount END, notes
  FROM cash_entries`;

export interface CashBook {
  opening: number;
  lines: CashLine[];
  received: number;
  paid: number;
  closing: number;
  byMethod: { method: Method; amount: number }[];
}

export async function cashBook(db: Sql, { from, to }: Range): Promise<CashBook> {
  const [before, lines, byMethod] = await Promise.all([
    db.get<{ total: number }>(
      `SELECT COALESCE(SUM(amount), 0) total FROM (${CASH}) WHERE date < ?`, [from]),
    db.all<CashLine>(
      `SELECT * FROM (${CASH}) WHERE date BETWEEN ? AND ? ORDER BY date DESC, source, id DESC`,
      [from, to]),
    db.all<{ method: Method; amount: number }>(
      `SELECT method, ROUND(SUM(amount), 2) amount FROM (${CASH}) WHERE date <= ?
       GROUP BY method ORDER BY amount DESC`, [to]),
  ]);
  const opening = round2(before!.total);
  const received = round2(lines.reduce((sum, l) => sum + Math.max(l.amount, 0), 0));
  const paid = round2(lines.reduce((sum, l) => sum - Math.min(l.amount, 0), 0));
  return { opening, lines, received, paid, closing: round2(opening + received - paid), byMethod };
}
