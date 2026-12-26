import type { Sql } from '../db/database';
import { AppError } from '../utils/errors';
import { round2 } from '../utils/numbers';
import { formatCnic, phoneKey } from '../utils/phone';
import { optionalText, requireDate, requirePositive, requireText } from '../utils/validate';
import { mustGet, removeUnused, save } from './records';

export type Method = 'cash' | 'bank' | 'easypaisa' | 'jazzcash' | 'card';
export const METHODS: Method[] = ['cash', 'bank', 'easypaisa', 'jazzcash', 'card'];

export interface ContactInput {
  name: string;
  phone?: string | null;
  whatsapp?: string | null;
  cnic?: string | null;
  address?: string | null;
  notes?: string | null;
}

export interface Partner {
  id: number;
  name: string;
  phone: string | null;
  phone_key: string | null;
  whatsapp: string | null;
  whatsapp_key: string | null;
  cnic: string | null;
  address: string | null;
  notes: string | null;
  /** Owed to the partner; negative when the partner owes the business. */
  balance: number;
  cars: number;
}

/** Stores a number as typed, with its searchable key. Empty is fine, unreadable is not. */
export function readPhone(value: string | null | undefined, field: string, countryCode: string) {
  const text = optionalText(value);
  const key = phoneKey(text, countryCode);
  if (text && !key) {
    throw new AppError('invalidPhone', { field });
  }
  return { text, key };
}

export const contactValues = (input: ContactInput, countryCode: string) => {
  const phone = readPhone(input.phone, 'phone', countryCode);
  const whatsapp = readPhone(input.whatsapp, 'whatsapp', countryCode);
  return {
    name: requireText(input.name, 'name'),
    phone: phone.text,
    phone_key: phone.key,
    whatsapp: whatsapp.text,
    whatsapp_key: whatsapp.key,
    cnic: input.cnic?.trim() ? formatCnic(input.cnic) : null,
    address: optionalText(input.address),
    notes: optionalText(input.notes),
  };
};

export const savePartner = (db: Sql, input: ContactInput & { id?: number }, countryCode = '92') =>
  db.transaction(tx => save(tx, 'partners', input.id, contactValues(input, countryCode)));

const SELECT = `SELECT p.*,
  ROUND(COALESCE((SELECT SUM(amount) FROM partner_entries WHERE partner_id = p.id), 0), 2) balance,
  (SELECT COUNT(*) FROM car_shares WHERE partner_id = p.id) cars
  FROM partners p`;

export const listPartners = (db: Sql) => db.all<Partner>(`${SELECT} ORDER BY p.name COLLATE NOCASE`);
export const getPartner = (db: Sql, id: number) =>
  mustGet<Partner>(db, `${SELECT} WHERE p.id = ?`, [id]);

export const deletePartner = (db: Sql, id: number) =>
  db.transaction(tx =>
    removeUnused(tx, 'partners', id, [
      'SELECT 1 FROM car_shares WHERE partner_id = ?',
      'SELECT 1 FROM partner_entries WHERE partner_id = ?',
    ]),
  );

export interface Share {
  partner_id: number;
  percent: number;
}

/**
 * Posts one booking's or expense's amount to the partners of its car, replacing what was posted
 * before. `shares` must be the ones that applied when it happened.
 */
export async function postShares(
  tx: Sql,
  source: { type: 'booking' | 'expense'; id: number; carId: number; date: string },
  amount: number,
  shares: Share[],
): Promise<void> {
  await tx.run('DELETE FROM partner_entries WHERE ref_type = ? AND ref_id = ?', [
    source.type,
    source.id,
  ]);
  for (const { partner_id, percent } of shares) {
    const part = round2((amount * percent) / 100);
    if (part !== 0) {
      await save(tx, 'partner_entries', undefined, {
        date: source.date,
        partner_id,
        car_id: source.carId,
        type: source.type === 'booking' ? 'rent' : 'expense',
        amount: part,
        percent,
        ref_type: source.type,
        ref_id: source.id,
      });
    }
  }
}

export interface PartnerEntryInput {
  id?: number;
  partnerId: number;
  date: string;
  /** Paying a partner lowers what is owed; an adjustment may go either way. */
  type: 'payout' | 'adjustment';
  amount: number | null;
  method?: Method;
  notes?: string | null;
}

export const savePartnerEntry = (db: Sql, input: PartnerEntryInput) =>
  db.transaction(async tx => {
    let amount = input.amount ?? 0;
    if (input.type === 'payout') {
      amount = -requirePositive(input.amount, 'amount');
    } else if (!Number.isFinite(amount) || amount === 0) {
      throw new AppError('required', { field: 'amount' });
    }
    if (input.id != null) {
      await requireManual(tx, input.id);
    }
    return save(tx, 'partner_entries', input.id, {
      partner_id: input.partnerId,
      date: requireDate(input.date),
      type: input.type,
      amount: round2(amount),
      method: input.method ?? 'cash',
      notes: optionalText(input.notes),
    });
  });

async function requireManual(tx: Sql, id: number) {
  const entry = await mustGet<{ ref_type: string | null }>(
    tx, 'SELECT ref_type FROM partner_entries WHERE id = ?', [id]);
  if (entry.ref_type) {
    throw new AppError('automaticEntry');
  }
}

export const deletePartnerEntry = (db: Sql, id: number) =>
  db.transaction(async tx => {
    await requireManual(tx, id);
    await tx.run('DELETE FROM partner_entries WHERE id = ?', [id]);
  });
