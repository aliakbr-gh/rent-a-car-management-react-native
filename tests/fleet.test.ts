import type { Database } from '../src/db/database';
import { availableCars, deleteCar, getCar, getShares, listCars, saveCar } from '../src/features/cars';
import { deleteCustomer, getCustomer, listCustomers, saveCustomer, whatsappOf } from '../src/features/customers';
import { deletePartner, getPartner, savePartner, savePartnerEntry } from '../src/features/partners';
import { handOver } from '../src/features/bookings';
import { addCar, addCustomer, NOW, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';

let db: Database;
beforeEach(async () => { db = await createTestDb(); });

describe('cars', () => {
  it('keeps my own car and cars held on shares', async () => {
    const [ali, bilal] = [await savePartner(db, { name: 'Ali' }), await savePartner(db, { name: 'Bilal' })];
    const mine = await addCar(db);
    const shared = await addCar(db, {
      reg_no: 'abc  99', shares: [{ partner_id: ali, percent: 30 }, { partner_id: bilal, percent: 50 }],
    });
    expect((await getCar(db, mine)).partner_percent).toBe(0);
    expect(await getCar(db, shared)).toMatchObject({ partner_percent: 80, reg_no: 'ABC 99' });
    expect((await getShares(db, shared)).map(s => [s.name, s.percent])).toEqual([['Bilal', 50], ['Ali', 30]]);
    expect((await getPartner(db, ali)).cars).toBe(1);
  });
  it('refuses shares over 100% or the same partner twice', async () => {
    const a = await savePartner(db, { name: 'A' });
    const b = await savePartner(db, { name: 'B' });
    await expect(addCar(db, { shares: [{ partner_id: a, percent: 60 }, { partner_id: b, percent: 41 }] }))
      .rejects.toThrow('sharesTooBig');
    await expect(addCar(db, { shares: [{ partner_id: a, percent: 10 }, { partner_id: a, percent: 10 }] }))
      .rejects.toThrow('partnerTwice');
    await expect(addCar(db, { shares: [{ partner_id: a, percent: 0 }] })).rejects.toThrow('mustBePositive');
    expect(await listCars(db)).toEqual([]);
  });
  it('refuses a registration number already used, in any case', async () => {
    const id = await addCar(db);
    await expect(addCar(db, { reg_no: 'lea-1234' })).rejects.toThrow('regTaken');
    await saveCar(db, { ...(await getCar(db, id)), daily_rate: 6000 });
    expect((await getCar(db, id)).daily_rate).toBe(6000);
  });
  it('searches by number plate or name, taking % literally', async () => {
    await addCar(db);
    await addCar(db, { reg_no: 'BKT-7', make: 'Honda', model: 'City' });
    expect((await listCars(db, 'da ci')).map(c => c.reg_no)).toEqual(['BKT-7']);
    expect((await listCars(db, '1234')).map(c => c.reg_no)).toEqual(['LEA-1234']);
    expect(await listCars(db, '%')).toEqual([]);
  });
  it('lists only cars free for the whole period', async () => {
    const car = await addCar(db);
    await addCar(db, { reg_no: 'SHOP-1', status: 'maintenance' });
    await reserve(db, car, await addCustomer(db));
    const free = async (from: string, to: string, now = NOW) =>
      (await availableCars(db, from, to, now)).length;
    expect(await free('2026-06-02T10:00', '2026-06-05T10:00')).toBe(0);
    expect(await free('2026-06-03T10:00', '2026-06-05T10:00')).toBe(1);
    expect(await free('2026-05-30T10:00', '2026-06-01T10:00')).toBe(1);
  });
  it('treats an overdue car as still out', async () => {
    const car = await addCar(db);
    await handOver(db, await reserve(db, car, await addCustomer(db)), { startKm: 0 });
    const late = '2026-06-06T12:00';
    expect(await availableCars(db, '2026-06-06T11:00', '2026-06-07T11:00', late)).toEqual([]);
    expect(await availableCars(db, '2026-06-06T13:00', '2026-06-07T11:00', late)).toHaveLength(1);
  });
  it('deletes a car only while nothing refers to it', async () => {
    const car = await addCar(db);
    await reserve(db, car, await addCustomer(db));
    await expect(deleteCar(db, car)).rejects.toThrow('inUse');
    await deleteCar(db, await addCar(db, { reg_no: 'X-1' }));
    expect(await listCars(db)).toHaveLength(1);
  });
});

describe('customers', () => {
  it('finds a returning customer by mobile, WhatsApp or CNIC in any format', async () => {
    await saveCustomer(db, {
      name: 'Ahmed Raza', phone: '0300-1234567', whatsapp: '+92 321 7654321', cnic: '3520212345671',
    });
    await addCustomer(db, 'Other', '0333 9998887');
    for (const typed of ['03001234567', '+923001234567', '00923001234567', '0300-1234', '4567',
      '0321 7654321', '35202-1234567-1', '35202123', 'raza', '۰۳۰۰۱۲۳۴۵۶۷']) {
      expect([typed, (await listCustomers(db, typed)).map(c => c.name)]).toEqual([typed, ['Ahmed Raza']]);
    }
    expect(await listCustomers(db, '')).toHaveLength(2);
  });
  it('refuses the same mobile twice and says whose it is', async () => {
    await addCustomer(db);
    await expect(addCustomer(db, 'Copy', '+923001234567')).rejects.toMatchObject({
      code: 'phoneTaken', params: { name: 'Ahmed' },
    });
  });
  it('needs a real mobile number', async () => {
    await expect(addCustomer(db, 'A', '')).rejects.toThrow('required');
    await expect(addCustomer(db, 'A', '0300')).rejects.toThrow('invalidPhone');
  });
  it('messages the WhatsApp number, or the mobile when there is none', async () => {
    const a = await getCustomer(db, await addCustomer(db));
    const b = await getCustomer(db, await saveCustomer(db, { name: 'B', phone: '03111111111', whatsapp: '03222222222' }));
    expect([whatsappOf(a), whatsappOf(b)]).toEqual(['923001234567', '923222222222']);
  });
  it('starts from an opening balance', async () => {
    const id = await saveCustomer(db, { name: 'Old', phone: '03001112223', opening_balance: 1500 });
    expect((await getCustomer(db, id)).balance).toBe(1500);
  });
  it('keeps customers that have bookings', async () => {
    const id = await addCustomer(db);
    await reserve(db, await addCar(db), id);
    await expect(deleteCustomer(db, id)).rejects.toThrow('inUse');
  });
});

it('keeps partners that have cars or entries', async () => {
  const [a, b, c] = [await savePartner(db, { name: 'A' }), await savePartner(db, { name: 'B' }), await savePartner(db, { name: 'C' })];
  await addCar(db, { shares: [{ partner_id: a, percent: 50 }] });
  await savePartnerEntry(db, { partnerId: b, date: '2026-06-01', type: 'payout', amount: 100 });
  await expect(deletePartner(db, a)).rejects.toThrow('inUse');
  await expect(deletePartner(db, b)).rejects.toThrow('inUse');
  await deletePartner(db, c);
});
