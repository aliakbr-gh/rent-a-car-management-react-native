import type { Sql } from '../db/database';
import { dateOf, hoursBetween, nowMoment } from '../utils/dates';
import { AppError } from '../utils/errors';
import { round2 } from '../utils/numbers';
import { nonNegative, optionalText, requireMoment, requirePositive } from '../utils/validate';
import { OVERLAPS, type Car, type ShareBasis } from './cars';
import { SETTLED } from './customers';
import { addPayment } from './payments';
import { postShares, type Method, type Share } from './partners';
import { like, mustGet, save } from './records';

export type BookingStatus = 'reserved' | 'active' | 'returned' | 'cancelled';

export interface BookingInput {
  id?: number;
  carId: number | null;
  customerId: number | null;
  startAt: string;
  endAt: string;
  /** Left out: worked out from the times. */
  days?: number | null;
  rate: number | null;
  kmLimit?: number | null;
  extraKmRate?: number | null;
  driverName?: string | null;
  driverRate?: number | null;
  otherCharges?: number | null;
  discount?: number | null;
  destination?: string | null;
  notes?: string | null;
}

export interface Booking {
  id: number;
  car_id: number;
  customer_id: number;
  status: BookingStatus;
  start_at: string;
  end_at: string;
  days: number;
  rate: number;
  km_limit: number | null;
  extra_km_rate: number;
  driver_name: string | null;
  driver_rate: number;
  other_charges: number;
  discount: number;
  destination: string | null;
  start_km: number | null;
  fuel_out: number | null;
  notes: string | null;
  returned_at: string | null;
  end_km: number | null;
  fuel_in: number | null;
  late_charge: number;
  km_charge: number;
  fuel_charge: number;
  damage_charge: number;
  toll_charge: number;
  damage_note: string | null;
  total: number;
  created_at: string;
  // Joined
  reg_no: string;
  make: string;
  model: string;
  customer_name: string;
  phone: string;
  phone_key: string;
  whatsapp_key: string | null;
  cnic: string | null;
  /** Settled of this booking's bill. */
  paid: number;
  /** Deposit still held. */
  deposit: number;
}

export const bookingNo = (id: number) => `RB-${String(id).padStart(4, '0')}`;

/** Days charged for a period: each started 24 hours counts once the grace time is over. */
export function countDays(startAt: string, endAt: string, graceHours = 2): number {
  return Math.max(1, Math.ceil((hoursBetween(startAt, endAt) - graceHours) / 24));
}

export type Charges = Pick<
  Booking,
  | 'days'
  | 'rate'
  | 'driver_rate'
  | 'other_charges'
  | 'discount'
  | 'late_charge'
  | 'km_charge'
  | 'fuel_charge'
  | 'damage_charge'
  | 'toll_charge'
>;

export const bookingTotal = (b: Charges) =>
  round2(
    b.days * (b.rate + b.driver_rate) +
      b.other_charges +
      b.late_charge +
      b.km_charge +
      b.fuel_charge +
      b.damage_charge +
      b.toll_charge -
      b.discount,
  );

/**
 * The part of a bill that the car itself earned, which partners share. Driver, delivery, fuel and
 * tolls only pass through. A damage charge pays for a repair, so partners share it only when they
 * also share the car's expenses.
 */
export const carEarnings = (b: Charges, basis: ShareBasis) =>
  Math.max(
    0,
    round2(
      b.days * b.rate -
        b.discount +
        b.late_charge +
        b.km_charge +
        (basis === 'net' ? b.damage_charge : 0),
    ),
  );

const HELD = `CASE type WHEN 'deposit' THEN amount WHEN 'deposit_refund' THEN -amount
  WHEN 'deposit_used' THEN -amount ELSE 0 END`;

const SELECT = `SELECT b.*, c.reg_no, c.make, c.model, u.name customer_name, u.phone, u.phone_key,
  u.whatsapp_key, u.cnic,
  ROUND(COALESCE((SELECT SUM(${SETTLED}) FROM payments WHERE booking_id = b.id), 0), 2) paid,
  ROUND(COALESCE((SELECT SUM(${HELD}) FROM payments WHERE booking_id = b.id), 0), 2) deposit
  FROM bookings b JOIN cars c ON c.id = b.car_id JOIN customers u ON u.id = b.customer_id`;

export const getBooking = (db: Sql, id: number) =>
  mustGet<Booking>(db, `${SELECT} WHERE b.id = ?`, [id]);

export interface BookingFilter {
  status?: BookingStatus | null;
  search?: string;
  carId?: number;
  customerId?: number;
  limit?: number;
}

export function listBookings(db: Sql, filter: BookingFilter = {}) {
  const search = filter.search?.trim() ?? '';
  const number = search.replace(/^rb-?0*/i, '');
  return db.all<Booking>(
    `${SELECT} WHERE (?1 IS NULL OR b.status = ?1) AND (?2 IS NULL OR b.car_id = ?2)
       AND (?3 IS NULL OR b.customer_id = ?3)
       AND (u.name LIKE ?4 ESCAPE '\\' OR c.reg_no LIKE ?4 ESCAPE '\\' OR b.id = ?5)
     ORDER BY CASE b.status WHEN 'active' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END,
       CASE WHEN b.status IN ('active','reserved') THEN b.end_at END, b.id DESC
     LIMIT ?6`,
    [
      filter.status ?? null,
      filter.carId ?? null,
      filter.customerId ?? null,
      like(search),
      /^\d+$/.test(number) ? Number(number) : -1,
      filter.limit ?? 500,
    ],
  );
}

async function requireFree(tx: Sql, carId: number, from: string, to: string, except: number, now: string) {
  const other = await tx.get<{ id: number }>(
    `SELECT b.id FROM bookings b WHERE b.car_id = ?4 AND b.id <> ?5 AND ${OVERLAPS} LIMIT 1`,
    [from, to, now, carId, except],
  );
  if (other) {
    throw new AppError('carBusy', { number: bookingNo(other.id) });
  }
}

/** Creates a reservation, or changes a booking that has not been returned. */
export const saveBooking = (db: Sql, input: BookingInput, graceHours = 2, now = nowMoment()) =>
  db.transaction(async tx => {
    if (!input.carId) {
      throw new AppError('required', { field: 'car_id' });
    }
    if (!input.customerId) {
      throw new AppError('required', { field: 'customer_id' });
    }
    const start_at = requireMoment(input.startAt, 'start_at');
    const end_at = requireMoment(input.endAt, 'end_at');
    if (end_at <= start_at) {
      throw new AppError('endBeforeStart');
    }
    const old = input.id == null ? null : await getBooking(tx, input.id);
    if (old && old.status !== 'reserved' && old.status !== 'active') {
      throw new AppError('bookingClosed');
    }
    if (old?.status === 'active' && old.car_id !== input.carId) {
      throw new AppError('carIsOut');
    }
    if (old?.car_id !== input.carId) {
      const car = await mustGet<Car>(tx, 'SELECT * FROM cars WHERE id = ?', [input.carId]);
      if (car.status !== 'active') {
        throw new AppError('carNotActive');
      }
    }
    if (old?.customer_id !== input.customerId) {
      const customer = await mustGet<{ blocked: number }>(
        tx, 'SELECT blocked FROM customers WHERE id = ?', [input.customerId]);
      if (customer.blocked) {
        throw new AppError('customerBlocked');
      }
      if (old && (await tx.get('SELECT 1 FROM payments WHERE booking_id = ?', [old.id]))) {
        throw new AppError('customerHasPaid');
      }
    }
    await requireFree(tx, input.carId, start_at, end_at, input.id ?? 0, now);
    const charges: Charges = {
      days: Math.round(input.days ?? 0) || countDays(start_at, end_at, graceHours),
      rate: requirePositive(input.rate, 'rate'),
      driver_rate: nonNegative(input.driverRate, 'driver_rate'),
      other_charges: nonNegative(input.otherCharges, 'other_charges'),
      discount: nonNegative(input.discount, 'discount'),
      late_charge: 0,
      km_charge: 0,
      fuel_charge: 0,
      damage_charge: 0,
      toll_charge: 0,
    };
    requirePositive(charges.days, 'days');
    if (charges.discount > charges.days * charges.rate) {
      throw new AppError('discountTooBig');
    }
    return save(tx, 'bookings', input.id, {
      ...charges,
      car_id: input.carId,
      customer_id: input.customerId,
      status: old?.status ?? 'reserved',
      start_at,
      end_at,
      km_limit: nonNegative(input.kmLimit, 'km_limit') || null,
      extra_km_rate: nonNegative(input.extraKmRate, 'extra_km_rate'),
      driver_name: optionalText(input.driverName),
      destination: optionalText(input.destination),
      notes: optionalText(input.notes),
      total: bookingTotal(charges),
      created_at: old?.created_at ?? now,
    });
  });

export interface HandOverInput {
  startKm: number | null;
  /** Fuel in quarters of a tank, 0 to 4. */
  fuelOut?: number | null;
}

export const handOver = (db: Sql, id: number, input: HandOverInput) =>
  db.transaction(async tx => {
    const booking = await getBooking(tx, id);
    if (booking.status !== 'reserved') {
      throw new AppError('notReserved');
    }
    const out = await tx.get<{ id: number }>(
      "SELECT id FROM bookings WHERE car_id = ? AND status = 'active'", [booking.car_id]);
    if (out) {
      throw new AppError('carBusy', { number: bookingNo(out.id) });
    }
    const start_km = nonNegative(input.startKm, 'start_km');
    await save(tx, 'bookings', id, {
      status: 'active',
      start_km,
      fuel_out: input.fuelOut ?? null,
    });
    await tx.run('UPDATE cars SET odometer = MAX(odometer, ?) WHERE id = ?', [
      start_km,
      booking.car_id,
    ]);
  });

/** The charges a return calls for. They fill the form, where they can still be changed. */
export function suggestReturn(
  b: Pick<Booking, 'start_at' | 'days' | 'rate' | 'driver_rate' | 'km_limit' | 'extra_km_rate' | 'start_km'>,
  returnedAt: string,
  endKm: number | null,
  graceHours = 2,
) {
  const lateDays = Math.max(0, countDays(b.start_at, returnedAt, graceHours) - b.days);
  const driven = endKm == null || b.start_km == null ? 0 : Math.max(0, endKm - b.start_km);
  const extraKm = b.km_limit ? Math.max(0, driven - b.km_limit * (b.days + lateDays)) : 0;
  return {
    lateDays,
    driven,
    extraKm,
    lateCharge: round2(lateDays * b.rate),
    kmCharge: round2(extraKm * b.extra_km_rate),
  };
}

export interface ReturnInput {
  returnedAt: string;
  endKm: number | null;
  fuelIn?: number | null;
  lateCharge?: number | null;
  kmCharge?: number | null;
  fuelCharge?: number | null;
  damageCharge?: number | null;
  tollCharge?: number | null;
  damageNote?: string | null;
  /** Settled together with the return. */
  received?: number | null;
  method?: Method;
  depositUsed?: number | null;
  depositRefunded?: number | null;
}

export const returnCar = (db: Sql, id: number, input: ReturnInput) =>
  db.transaction(async tx => {
    const booking = await getBooking(tx, id);
    if (booking.status !== 'active') {
      throw new AppError('notActive');
    }
    const returned_at = requireMoment(input.returnedAt, 'returned_at');
    if (returned_at < booking.start_at) {
      throw new AppError('returnBeforeStart');
    }
    const end_km = nonNegative(input.endKm, 'end_km');
    if (end_km < (booking.start_km ?? 0)) {
      throw new AppError('kmWentBack', { km: booking.start_km ?? 0 });
    }
    const charges = {
      late_charge: nonNegative(input.lateCharge, 'late_charge'),
      km_charge: nonNegative(input.kmCharge, 'km_charge'),
      fuel_charge: nonNegative(input.fuelCharge, 'fuel_charge'),
      damage_charge: nonNegative(input.damageCharge, 'damage_charge'),
      toll_charge: nonNegative(input.tollCharge, 'toll_charge'),
    };
    const closed = { ...booking, ...charges };
    await save(tx, 'bookings', id, {
      ...charges,
      status: 'returned',
      returned_at,
      end_km,
      fuel_in: input.fuelIn ?? null,
      damage_note: optionalText(input.damageNote),
      total: bookingTotal(closed),
    });
    await tx.run('UPDATE cars SET odometer = MAX(odometer, ?) WHERE id = ?', [
      end_km,
      booking.car_id,
    ]);

    const car = await mustGet<Car>(tx, 'SELECT * FROM cars WHERE id = ?', [booking.car_id]);
    const shares = await tx.all<Share>(
      'SELECT partner_id, percent FROM car_shares WHERE car_id = ?', [car.id]);
    const date = dateOf(returned_at);
    await postShares(
      tx,
      { type: 'booking', id, carId: car.id, date },
      carEarnings(closed, car.share_basis),
      shares,
    );

    for (const [type, amount, field] of [
      ['payment', input.received, 'received'],
      ['deposit_used', input.depositUsed, 'deposit_used'],
      ['deposit_refund', input.depositRefunded, 'deposit_refund'],
    ] as const) {
      if (nonNegative(amount, field)) {
        await addPayment(tx, {
          customerId: booking.customer_id, bookingId: id, date, type, amount: amount!,
          method: input.method,
        });
      }
    }
  });

/** Puts a mistaken return back on the road. Payments stay, because the money did change hands. */
export const undoReturn = (db: Sql, id: number) =>
  db.transaction(async tx => {
    const booking = await getBooking(tx, id);
    if (booking.status !== 'returned') {
      throw new AppError('notReturned');
    }
    const later = await tx.get<{ id: number }>(
      "SELECT id FROM bookings WHERE car_id = ? AND status = 'active'", [booking.car_id]);
    if (later) {
      throw new AppError('carBusy', { number: bookingNo(later.id) });
    }
    const none = {
      late_charge: 0, km_charge: 0, fuel_charge: 0, damage_charge: 0, toll_charge: 0,
    };
    await save(tx, 'bookings', id, {
      ...none,
      status: 'active',
      returned_at: null,
      end_km: null,
      fuel_in: null,
      damage_note: null,
      total: bookingTotal({ ...booking, ...none }),
    });
    await tx.run("DELETE FROM partner_entries WHERE ref_type = 'booking' AND ref_id = ?", [id]);
  });

/** Cancels before hand-over. Money already taken stays on the customer's account until refunded. */
export const cancelBooking = (db: Sql, id: number) =>
  db.transaction(async tx => {
    if ((await getBooking(tx, id)).status !== 'reserved') {
      throw new AppError('notReserved');
    }
    await save(tx, 'bookings', id, { status: 'cancelled' });
  });

export const deleteBooking = (db: Sql, id: number) =>
  db.transaction(async tx => {
    const booking = await getBooking(tx, id);
    if (booking.status === 'active' || booking.status === 'returned') {
      throw new AppError('bookingInUse');
    }
    if (await tx.get('SELECT 1 FROM payments WHERE booking_id = ?', [id])) {
      throw new AppError('bookingHasPayments');
    }
    await tx.run('DELETE FROM bookings WHERE id = ?', [id]);
  });
