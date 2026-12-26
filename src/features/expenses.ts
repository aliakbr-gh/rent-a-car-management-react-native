import type { Sql } from '../db/database';
import { AppError } from '../utils/errors';
import { round2 } from '../utils/numbers';
import { optionalText, requireDate, requirePositive } from '../utils/validate';
import type { ShareBasis } from './cars';
import { postShares, type Method, type Share } from './partners';
import { mustGet, save } from './records';

/** The first group belongs to a car; the rest are costs of running the business. */
export const EXPENSE_CATEGORIES = [
  'maintenance', 'fuel', 'oil', 'tyres', 'insurance', 'token', 'challan', 'installment',
  'salary', 'office_rent', 'utilities', 'marketing', 'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface ExpenseInput {
  id?: number;
  date: string;
  carId?: number | null;
  category: ExpenseCategory | null;
  amount: number | null;
  method?: Method;
  vendor?: string | null;
  notes?: string | null;
}

export interface Expense {
  id: number;
  date: string;
  car_id: number | null;
  category: ExpenseCategory;
  amount: number;
  method: Method;
  vendor: string | null;
  notes: string | null;
  reg_no: string | null;
}

export const saveExpense = (db: Sql, input: ExpenseInput) =>
  db.transaction(async tx => {
    if (!input.category) {
      throw new AppError('required', { field: 'category' });
    }
    const carId = input.carId ?? null;
    const date = requireDate(input.date);
    const amount = round2(requirePositive(input.amount, 'amount'));
    const old = input.id == null
      ? null
      : await mustGet<Expense>(tx, 'SELECT * FROM expenses WHERE id = ?', [input.id]);
    // Correcting an old expense must not apply today's percentages to it.
    const shares = old && old.car_id === carId
      ? await tx.all<Share>(
          "SELECT partner_id, percent FROM partner_entries WHERE ref_type = 'expense' AND ref_id = ?",
          [old.id])
      : await tx.all<Share>(
          `SELECT s.partner_id, s.percent FROM car_shares s JOIN cars c ON c.id = s.car_id
           WHERE s.car_id = ? AND c.share_basis = ?`,
          [carId, 'net' satisfies ShareBasis]);
    const id = await save(tx, 'expenses', input.id, {
      date,
      car_id: carId,
      category: input.category,
      amount,
      method: input.method ?? 'cash',
      vendor: optionalText(input.vendor),
      notes: optionalText(input.notes),
    });
    await postShares(tx, { type: 'expense', id, carId: carId ?? 0, date }, -amount, shares);
    return id;
  });

const SELECT = 'SELECT e.*, c.reg_no FROM expenses e LEFT JOIN cars c ON c.id = e.car_id';

export const getExpense = (db: Sql, id: number) =>
  mustGet<Expense>(db, `${SELECT} WHERE e.id = ?`, [id]);

export const listExpenses = (
  db: Sql,
  { from, to, carId }: { from: string; to: string; carId?: number | null },
) =>
  db.all<Expense>(
    `${SELECT} WHERE e.date BETWEEN ?1 AND ?2 AND (?3 IS NULL OR e.car_id = ?3)
     ORDER BY e.date DESC, e.id DESC`,
    [from, to, carId ?? null],
  );

export const deleteExpense = (db: Sql, id: number) =>
  db.run('DELETE FROM expenses WHERE id = ?', [id]);
