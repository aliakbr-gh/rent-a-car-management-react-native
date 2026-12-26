import type { Sql } from '../db/database';
import { AppError } from '../utils/errors';
import { round2 } from '../utils/numbers';
import { optionalText, requireDate, requirePositive } from '../utils/validate';
import type { Method } from './partners';
import { mustGet, save } from './records';

export type PaymentType = 'payment' | 'refund' | 'deposit' | 'deposit_refund' | 'deposit_used';
export const PAYMENT_TYPES: PaymentType[] = [
  'payment',
  'deposit',
  'deposit_used',
  'deposit_refund',
  'refund',
];

export interface PaymentInput {
  customerId: number;
  bookingId?: number | null;
  date: string;
  type: PaymentType;
  amount: number | null;
  method?: Method;
  notes?: string | null;
}

export interface Payment {
  id: number;
  date: string;
  customer_id: number;
  booking_id: number | null;
  type: PaymentType;
  amount: number;
  method: Method;
  notes: string | null;
}

/** The deposit can never go below zero: only what was taken can be used or given back. */
async function checkDeposit(tx: Sql, bookingId: number | null) {
  if (bookingId == null) {
    return;
  }
  const row = await tx.get<{ held: number }>(
    `SELECT COALESCE(SUM(CASE type WHEN 'deposit' THEN amount WHEN 'deposit_refund' THEN -amount
       WHEN 'deposit_used' THEN -amount ELSE 0 END), 0) held
     FROM payments WHERE booking_id = ?`,
    [bookingId],
  );
  if (round2(row!.held) < 0) {
    throw new AppError('depositTooSmall');
  }
}

export const addPayment = (db: Sql, input: PaymentInput) =>
  db.transaction(async tx => {
    if (input.bookingId == null) {
      if (input.type !== 'payment' && input.type !== 'refund') {
        throw new AppError('depositNeedsBooking');
      }
    } else {
      const booking = await mustGet<{ customer_id: number }>(
        tx, 'SELECT customer_id FROM bookings WHERE id = ?', [input.bookingId]);
      if (booking.customer_id !== input.customerId) {
        throw new AppError('notFound');
      }
    }
    const id = await save(tx, 'payments', undefined, {
      date: requireDate(input.date),
      customer_id: input.customerId,
      booking_id: input.bookingId ?? null,
      type: input.type,
      amount: round2(requirePositive(input.amount, 'amount')),
      method: input.method ?? 'cash',
      notes: optionalText(input.notes),
    });
    await checkDeposit(tx, input.bookingId ?? null);
    return id;
  });

export const deletePayment = (db: Sql, id: number) =>
  db.transaction(async tx => {
    const payment = await mustGet<Payment>(tx, 'SELECT * FROM payments WHERE id = ?', [id]);
    await tx.run('DELETE FROM payments WHERE id = ?', [id]);
    await checkDeposit(tx, payment.booking_id);
  });

export const bookingPayments = (db: Sql, bookingId: number) =>
  db.all<Payment>('SELECT * FROM payments WHERE booking_id = ? ORDER BY date, id', [bookingId]);
