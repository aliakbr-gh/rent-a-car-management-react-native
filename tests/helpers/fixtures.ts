import type { Database } from '../../src/db/database';
import { handOver, returnCar, saveBooking, type BookingInput, type ReturnInput } from '../../src/features/bookings';
import { saveCar, type CarInput } from '../../src/features/cars';
import { saveCustomer } from '../../src/features/customers';

export const NOW = '2026-06-01T08:00';

export const addCar = (db: Database, over: Partial<CarInput> = {}) =>
  saveCar(db, { reg_no: 'LEA-1234', make: 'Toyota', model: 'Corolla', daily_rate: 5000, ...over });

export const addCustomer = (db: Database, name = 'Ahmed', phone = '0300-1234567') =>
  saveCustomer(db, { name, phone });

/** Two days at 5,000 unless told otherwise. */
export const reserve = (
  db: Database,
  carId: number,
  customerId: number,
  over: Partial<BookingInput> = {},
) =>
  saveBooking(
    db,
    { carId, customerId, startAt: '2026-06-01T10:00', endAt: '2026-06-03T10:00', rate: 5000, ...over },
    2,
    NOW,
  );

export async function complete(
  db: Database,
  bookingId: number,
  over: Partial<ReturnInput> = {},
) {
  await handOver(db, bookingId, { startKm: 1000 });
  await returnCar(db, bookingId, { returnedAt: '2026-06-03T10:00', endKm: 1200, ...over });
}
