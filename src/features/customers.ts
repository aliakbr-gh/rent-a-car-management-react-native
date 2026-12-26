import type { Sql } from '../db/database';
import { AppError } from '../utils/errors';
import { round2 } from '../utils/numbers';
import { cnicDigits, phoneSearch } from '../utils/phone';
import { optionalDate, optionalText } from '../utils/validate';
import { contactValues, type ContactInput } from './partners';
import { like, mustGet, removeUnused, save } from './records';

export interface CustomerInput extends ContactInput {
  id?: number;
  license_no?: string | null;
  license_expiry?: string | null;
  guarantor_name?: string | null;
  guarantor_phone?: string | null;
  /** What the customer already owed when added; negative for an advance. */
  opening_balance?: number | null;
  blocked?: boolean;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  phone_key: string;
  whatsapp: string | null;
  whatsapp_key: string | null;
  cnic: string | null;
  address: string | null;
  license_no: string | null;
  license_expiry: string | null;
  guarantor_name: string | null;
  guarantor_phone: string | null;
  opening_balance: number;
  blocked: number;
  notes: string | null;
  /** Owed by the customer; negative for an advance. */
  balance: number;
  trips: number;
  last_trip: string | null;
}

export const saveCustomer = (db: Sql, input: CustomerInput, countryCode = '92') =>
  db.transaction(async tx => {
    const { phone_key, phone, ...values } = contactValues(input, countryCode);
    if (!phone || !phone_key) {
      throw new AppError('required', { field: 'phone' });
    }
    const taken = await tx.get<{ name: string }>(
      'SELECT name FROM customers WHERE phone_key = ? AND id <> ?',
      [phone_key, input.id ?? 0],
    );
    if (taken) {
      throw new AppError('phoneTaken', { name: taken.name });
    }
    return save(tx, 'customers', input.id, {
      ...values,
      phone,
      phone_key,
      license_no: optionalText(input.license_no),
      license_expiry: optionalDate(input.license_expiry, 'license_expiry'),
      guarantor_name: optionalText(input.guarantor_name),
      guarantor_phone: optionalText(input.guarantor_phone),
      opening_balance: round2(input.opening_balance ?? 0),
      blocked: input.blocked ? 1 : 0,
    });
  });

/** What payments have settled of a bill. Deposits count only once they are used. */
export const SETTLED = `CASE type WHEN 'payment' THEN amount WHEN 'deposit_used' THEN amount
  WHEN 'refund' THEN -amount ELSE 0 END`;

const SELECT = `SELECT c.*,
  ROUND(c.opening_balance
    + COALESCE((SELECT SUM(total) FROM bookings
        WHERE customer_id = c.id AND status IN ('active','returned')), 0)
    - COALESCE((SELECT SUM(${SETTLED}) FROM payments WHERE customer_id = c.id), 0), 2) balance,
  (SELECT COUNT(*) FROM bookings WHERE customer_id = c.id AND status IN ('active','returned')) trips,
  (SELECT MAX(start_at) FROM bookings
    WHERE customer_id = c.id AND status IN ('active','returned')) last_trip
  FROM customers c`;

/** Finds by name, or by mobile, WhatsApp or CNIC however the number is written. */
export function listCustomers(db: Sql, search = '') {
  const number = phoneSearch(search);
  // Two stray digits would match nearly every number.
  const byNumber = number.length >= 3 && !/\p{L}/u.test(search);
  return db.all<Customer>(
    `${SELECT} WHERE c.name LIKE ?1 ESCAPE '\\'
       ${byNumber
         ? `OR c.phone_key LIKE ?2 OR c.whatsapp_key LIKE ?2
            OR REPLACE(c.cnic, '-', '') LIKE ?3` : ''}
     ORDER BY last_trip DESC, c.name COLLATE NOCASE`,
    byNumber ? [like(search), `%${number}%`, `%${cnicDigits(search)}%`] : [like(search)],
  );
}

export const getCustomer = (db: Sql, id: number) =>
  mustGet<Customer>(db, `${SELECT} WHERE c.id = ?`, [id]);

export const deleteCustomer = (db: Sql, id: number) =>
  db.transaction(tx =>
    removeUnused(tx, 'customers', id, [
      'SELECT 1 FROM bookings WHERE customer_id = ?',
      'SELECT 1 FROM payments WHERE customer_id = ?',
    ]),
  );

/** The number to message on: WhatsApp when given, otherwise the mobile number. */
export const whatsappOf = (c: { whatsapp_key: string | null; phone_key: string | null }) =>
  c.whatsapp_key ?? c.phone_key ?? '';
