import type { Sql } from '../db/database';
import { nowMoment } from '../utils/dates';
import { AppError } from '../utils/errors';
import {
  nonNegative,
  optionalDate,
  optionalText,
  requirePositive,
  requireRange,
  requireText,
} from '../utils/validate';
import type { Share } from './partners';
import { like, mustGet, removeUnused, save } from './records';

export type Fuel = 'petrol' | 'diesel' | 'hybrid' | 'electric' | 'cng';
export const FUELS: Fuel[] = ['petrol', 'diesel', 'hybrid', 'electric', 'cng'];
export type CarStatus = 'active' | 'maintenance' | 'retired';
export const CAR_STATUSES: CarStatus[] = ['active', 'maintenance', 'retired'];
/** Whether partners bear their part of the car's expenses (net) or are paid on rent alone (gross). */
export type ShareBasis = 'net' | 'gross';

export interface CarInput {
  id?: number;
  reg_no: string;
  make: string;
  model: string;
  year?: number | null;
  color?: string | null;
  fuel?: Fuel;
  transmission?: 'manual' | 'automatic';
  share_basis?: ShareBasis;
  daily_rate: number | null;
  km_limit?: number | null;
  extra_km_rate?: number | null;
  odometer?: number | null;
  purchase_price?: number | null;
  insurance_expiry?: string | null;
  token_expiry?: string | null;
  service_date?: string | null;
  service_km?: number | null;
  status?: CarStatus;
  notes?: string | null;
  /** Partners and their percentages. Empty means the car is fully mine. */
  shares?: Share[];
}

export interface Car {
  id: number;
  reg_no: string;
  make: string;
  model: string;
  year: number | null;
  color: string | null;
  fuel: Fuel;
  transmission: 'manual' | 'automatic';
  share_basis: ShareBasis;
  daily_rate: number;
  km_limit: number | null;
  extra_km_rate: number;
  odometer: number;
  purchase_price: number | null;
  insurance_expiry: string | null;
  token_expiry: string | null;
  service_date: string | null;
  service_km: number | null;
  status: CarStatus;
  notes: string | null;
  partner_percent: number;
  /** The booking the car is out on now. */
  active_booking: number | null;
}

export const carName = (car: Pick<Car, 'make' | 'model'>) => `${car.make} ${car.model}`;

function checkShares(shares: Share[]) {
  for (const share of shares) {
    if (!share.partner_id) {
      throw new AppError('required', { field: 'partner_id' });
    }
    requirePositive(share.percent, 'percent');
  }
  if (new Set(shares.map(s => s.partner_id)).size !== shares.length) {
    throw new AppError('partnerTwice');
  }
  if (shares.reduce((sum, s) => sum + s.percent, 0) > 100.0001) {
    throw new AppError('sharesTooBig');
  }
}

export const saveCar = (db: Sql, input: CarInput) =>
  db.transaction(async tx => {
    const reg_no = requireText(input.reg_no, 'reg_no').toUpperCase().replace(/\s+/g, ' ');
    const taken = await tx.get('SELECT 1 FROM cars WHERE reg_no = ? AND id <> ?', [
      reg_no,
      input.id ?? 0,
    ]);
    if (taken) {
      throw new AppError('regTaken', { reg: reg_no });
    }
    const shares = input.shares ?? [];
    checkShares(shares);
    const id = await save(tx, 'cars', input.id, {
      reg_no,
      make: requireText(input.make, 'make'),
      model: requireText(input.model, 'model'),
      year: requireRange(input.year, 1950, 2100, 'year'),
      color: optionalText(input.color),
      fuel: input.fuel ?? 'petrol',
      transmission: input.transmission ?? 'manual',
      share_basis: input.share_basis ?? 'net',
      daily_rate: requirePositive(input.daily_rate, 'daily_rate'),
      km_limit: nonNegative(input.km_limit, 'km_limit') || null,
      extra_km_rate: nonNegative(input.extra_km_rate, 'extra_km_rate'),
      odometer: nonNegative(input.odometer, 'odometer'),
      purchase_price: nonNegative(input.purchase_price, 'purchase_price') || null,
      insurance_expiry: optionalDate(input.insurance_expiry, 'insurance_expiry'),
      token_expiry: optionalDate(input.token_expiry, 'token_expiry'),
      service_date: optionalDate(input.service_date, 'service_date'),
      service_km: nonNegative(input.service_km, 'service_km') || null,
      status: input.status ?? 'active',
      notes: optionalText(input.notes),
    });
    await tx.run('DELETE FROM car_shares WHERE car_id = ?', [id]);
    for (const { partner_id, percent } of shares) {
      await save(tx, 'car_shares', undefined, { car_id: id, partner_id, percent });
    }
    return id;
  });

const SELECT = `SELECT c.*,
  COALESCE((SELECT SUM(percent) FROM car_shares WHERE car_id = c.id), 0) partner_percent,
  (SELECT id FROM bookings WHERE car_id = c.id AND status = 'active' LIMIT 1) active_booking
  FROM cars c`;

export const listCars = (db: Sql, search = '') =>
  db.all<Car>(
    `${SELECT} WHERE c.reg_no LIKE ?1 ESCAPE '\\' OR c.make || ' ' || c.model LIKE ?1 ESCAPE '\\'
     ORDER BY c.status = 'retired', c.make COLLATE NOCASE, c.model COLLATE NOCASE, c.reg_no`,
    [like(search)],
  );

export const getCar = (db: Sql, id: number) => mustGet<Car>(db, `${SELECT} WHERE c.id = ?`, [id]);

export const getShares = (db: Sql, carId: number) =>
  db.all<Share & { name: string }>(
    `SELECT s.partner_id, s.percent, p.name FROM car_shares s JOIN partners p ON p.id = s.partner_id
     WHERE s.car_id = ? ORDER BY s.percent DESC, p.name`,
    [carId],
  );

export const deleteCar = (db: Sql, id: number) =>
  db.transaction(tx =>
    removeUnused(tx, 'cars', id, [
      'SELECT 1 FROM bookings WHERE car_id = ?',
      'SELECT 1 FROM expenses WHERE car_id = ?',
    ]),
  );

/**
 * A car is busy while any reservation or running booking overlaps the time asked for. An overdue
 * car is still out, so it stays busy until now, whatever its agreed end was.
 */
export const OVERLAPS = `b.status IN ('reserved','active') AND b.start_at < ?2
  AND CASE b.status WHEN 'active' THEN MAX(b.end_at, ?3) ELSE b.end_at END > ?1`;

export const availableCars = (db: Sql, from: string, to: string, now = nowMoment()) =>
  db.all<Car>(
    `${SELECT} WHERE c.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id AND ${OVERLAPS})
     ORDER BY c.make COLLATE NOCASE, c.model COLLATE NOCASE`,
    [from, to, now],
  );

/** The same rule as OVERLAPS, for filtering a list while the times are being chosen. */
export const isBusy = (
  b: { status: string; start_at: string; end_at: string },
  from: string,
  to: string,
  now: string,
): boolean => {
  const end = b.status === 'active' && b.end_at < now ? now : b.end_at;
  return (b.status === 'active' || b.status === 'reserved') && b.start_at < to && end > from;
};
