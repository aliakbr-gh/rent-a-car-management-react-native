import type { Database } from '../src/db/database';
import {
  bookingTotal, cancelBooking, carEarnings, countDays, deleteBooking, getBooking, handOver, listBookings,
  returnCar, saveBooking, suggestReturn, undoReturn,
} from '../src/features/bookings';
import { getCar, saveCar } from '../src/features/cars';
import { getCustomer, saveCustomer } from '../src/features/customers';
import { getPartner, savePartner } from '../src/features/partners';
import { addPayment, bookingPayments, deletePayment } from '../src/features/payments';
import { addCar, addCustomer, complete, NOW, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';

let db: Database;
let car: number;
let customer: number;
beforeEach(async () => {
  db = await createTestDb();
  car = await addCar(db);
  customer = await addCustomer(db);
});

it('counts days with a grace time', () => {
  const from = '2026-06-01T10:00';
  expect(['2026-06-01T12:00', '2026-06-02T10:00', '2026-06-02T12:00', '2026-06-02T12:01', '2026-06-03T10:00']
    .map(to => countDays(from, to))).toEqual([1, 1, 1, 2, 2]);
  expect(countDays(from, '2026-06-02T10:01', 0)).toBe(2);
});

const charges = {
  days: 2, rate: 5000, driver_rate: 1000, other_charges: 500, discount: 1000, late_charge: 5000,
  km_charge: 300, fuel_charge: 800, damage_charge: 2000, toll_charge: 200,
};
it('totals a bill and separates what the car earned', () => {
  expect(bookingTotal(charges)).toBe(19800);
  expect(carEarnings(charges, 'net')).toBe(16300);
  expect(carEarnings(charges, 'gross')).toBe(14300);
});

describe('booking', () => {
  it('works out days and total', async () => {
    const id = await reserve(db, car, customer, { driverRate: 1500, discount: 500, otherCharges: 200 });
    expect(await getBooking(db, id)).toMatchObject({
      status: 'reserved', days: 2, total: 12700, paid: 0, deposit: 0, customer_name: 'Ahmed',
    });
  });
  it('refuses overlapping bookings of one car but allows back to back', async () => {
    await reserve(db, car, customer);
    await expect(reserve(db, car, customer, { startAt: '2026-06-02T10:00', endAt: '2026-06-04T10:00' }))
      .rejects.toMatchObject({ code: 'carBusy', params: { number: 'RB-0001' } });
    await expect(reserve(db, car, customer, { startAt: '2026-05-31T10:00', endAt: '2026-06-09T10:00' }))
      .rejects.toThrow('carBusy');
    await reserve(db, car, customer, { startAt: '2026-06-03T10:00', endAt: '2026-06-04T10:00' });
    await reserve(db, await addCar(db, { reg_no: 'B' }), customer);
  });
  it('can be edited without clashing with itself, and frees the car when cancelled', async () => {
    const id = await reserve(db, car, customer);
    await reserve(db, car, customer, { id, endAt: '2026-06-05T10:00' });
    expect((await getBooking(db, id)).days).toBe(4);
    await cancelBooking(db, id);
    await reserve(db, car, customer);
    expect((await getCustomer(db, customer)).balance).toBe(0);
  });
  it('refuses impossible input', async () => {
    await expect(reserve(db, car, customer, { endAt: '2026-06-01T10:00' })).rejects.toThrow('endBeforeStart');
    await expect(reserve(db, car, customer, { rate: 0 })).rejects.toThrow('mustBePositive');
    await expect(reserve(db, car, customer, { discount: 10001 })).rejects.toThrow('discountTooBig');
    await expect(reserve(db, car, customer, { carId: null })).rejects.toThrow('required');
  });
  it('refuses blocked customers and cars in the workshop', async () => {
    await saveCustomer(db, { id: customer, name: 'Ahmed', phone: '03001234567', blocked: true });
    await expect(reserve(db, car, customer)).rejects.toThrow('customerBlocked');
    const other = await addCustomer(db, 'B', '03111111111');
    await saveCar(db, { ...(await getCar(db, car)), status: 'maintenance' });
    await expect(reserve(db, car, other)).rejects.toThrow('carNotActive');
  });
  it('is found by number, customer and plate', async () => {
    const id = await reserve(db, car, customer);
    for (const search of ['RB-0001', '1', 'ahm', 'lea', '']) {
      expect((await listBookings(db, { search })).map(b => b.id)).toEqual([id]);
    }
    expect(await listBookings(db, { status: 'active' })).toEqual([]);
  });
});

describe('hand-over and return', () => {
  it('charges the customer from hand-over', async () => {
    const id = await reserve(db, car, customer);
    expect((await getCustomer(db, customer)).balance).toBe(0);
    await handOver(db, id, { startKm: 5000, fuelOut: 4 });
    expect((await getCustomer(db, customer)).balance).toBe(10000);
    expect(await getCar(db, car)).toMatchObject({ odometer: 5000, active_booking: id });
    await expect(handOver(db, id, { startKm: 1 })).rejects.toThrow('notReserved');
  });
  it('will not hand over a car that is still out', async () => {
    const first = await reserve(db, car, customer);
    const second = await reserve(db, car, customer, { startAt: '2026-06-03T10:00', endAt: '2026-06-04T10:00' });
    await handOver(db, first, { startKm: 0 });
    await expect(handOver(db, second, { startKm: 0 })).rejects.toThrow('carBusy');
  });
  it('suggests late and distance charges', () => {
    const b = { start_at: '2026-06-01T10:00', days: 2, rate: 5000, driver_rate: 0, km_limit: 200, extra_km_rate: 20, start_km: 1000 };
    expect(suggestReturn(b, '2026-06-03T11:30', 1400)).toMatchObject({ lateDays: 0, extraKm: 0, lateCharge: 0 });
    expect(suggestReturn(b, '2026-06-04T09:00', 1700))
      .toEqual({ lateDays: 1, driven: 700, extraKm: 100, lateCharge: 5000, kmCharge: 2000 });
    expect(suggestReturn({ ...b, km_limit: null }, '2026-06-02T10:00', 9000).kmCharge).toBe(0);
  });
  it('closes the bill, settles the deposit and moves the odometer', async () => {
    const id = await reserve(db, car, customer);
    const base = { customerId: customer, bookingId: id, date: '2026-06-01' };
    await addPayment(db, { ...base, type: 'payment', amount: 6000 });
    await addPayment(db, { ...base, type: 'deposit', amount: 5000 });
    expect(await getBooking(db, id)).toMatchObject({ paid: 6000, deposit: 5000 });
    await complete(db, id, { damageCharge: 1000, received: 2000, depositUsed: 3000, depositRefunded: 2000 });
    expect(await getBooking(db, id)).toMatchObject({ status: 'returned', total: 11000, paid: 11000, deposit: 0 });
    expect((await getCustomer(db, customer)).balance).toBe(0);
    expect((await getCar(db, car)).odometer).toBe(1200);
  });
  it('changes nothing when part of a return is refused', async () => {
    const id = await reserve(db, car, customer);
    await handOver(db, id, { startKm: 1000 });
    const back = { returnedAt: '2026-06-03T10:00', endKm: 1200 };
    await expect(returnCar(db, id, { ...back, received: 500, depositUsed: 1 })).rejects.toThrow('depositTooSmall');
    await expect(returnCar(db, id, { ...back, endKm: 999 })).rejects.toThrow('kmWentBack');
    await expect(returnCar(db, id, { ...back, returnedAt: '2026-05-01T10:00' })).rejects.toThrow('returnBeforeStart');
    expect(await getBooking(db, id)).toMatchObject({ status: 'active', paid: 0 });
    expect(await bookingPayments(db, id)).toEqual([]);
  });
  it('can undo a return', async () => {
    const partner = await savePartner(db, { name: 'P' });
    await saveCar(db, { ...(await getCar(db, car)), shares: [{ partner_id: partner, percent: 40 }] });
    const id = await reserve(db, car, customer);
    await complete(db, id, { lateCharge: 5000 });
    expect((await getPartner(db, partner)).balance).toBe(6000);
    await undoReturn(db, id);
    expect(await getBooking(db, id)).toMatchObject({ status: 'active', total: 10000, returned_at: null });
    expect((await getPartner(db, partner)).balance).toBe(0);
  });
  it('locks a returned booking', async () => {
    const id = await reserve(db, car, customer);
    await complete(db, id);
    await expect(reserve(db, car, customer, { id })).rejects.toThrow('bookingClosed');
    await expect(cancelBooking(db, id)).rejects.toThrow('notReserved');
    await expect(deleteBooking(db, id)).rejects.toThrow('bookingInUse');
  });
});

describe('payments', () => {
  it('keeps an advance as credit when the booking is cancelled, until refunded', async () => {
    const id = await reserve(db, car, customer);
    const base = { customerId: customer, bookingId: id, date: '2026-06-01' };
    await addPayment(db, { ...base, type: 'payment', amount: 3000 });
    await cancelBooking(db, id);
    expect((await getCustomer(db, customer)).balance).toBe(-3000);
    await expect(deleteBooking(db, id)).rejects.toThrow('bookingHasPayments');
    await addPayment(db, { ...base, type: 'refund', amount: 3000 });
    expect((await getCustomer(db, customer)).balance).toBe(0);
  });
  it('never lets a deposit go below zero', async () => {
    const id = await reserve(db, car, customer);
    const base = { customerId: customer, bookingId: id, date: '2026-06-01' };
    const deposit = await addPayment(db, { ...base, type: 'deposit', amount: 1000 });
    await expect(addPayment(db, { ...base, type: 'deposit_refund', amount: 1001 })).rejects.toThrow('depositTooSmall');
    await addPayment(db, { ...base, type: 'deposit_used', amount: 400 });
    await expect(deletePayment(db, deposit)).rejects.toThrow('depositTooSmall');
    await expect(addPayment(db, { customerId: customer, date: '2026-06-01', type: 'deposit', amount: 5 }))
      .rejects.toThrow('depositNeedsBooking');
  });
  it('refuses a payment on someone else’s booking, and a booking moved after payment', async () => {
    const id = await reserve(db, car, customer);
    const other = await addCustomer(db, 'B', '03111111111');
    await expect(addPayment(db, { customerId: other, bookingId: id, date: '2026-06-01', type: 'payment', amount: 5 }))
      .rejects.toThrow('notFound');
    await addPayment(db, { customerId: customer, bookingId: id, date: '2026-06-01', type: 'payment', amount: 5 });
    await expect(saveBooking(db, {
      id, carId: car, customerId: other, startAt: '2026-06-01T10:00', endAt: '2026-06-03T10:00', rate: 5000,
    }, 2, NOW)).rejects.toThrow('customerHasPaid');
  });
});
