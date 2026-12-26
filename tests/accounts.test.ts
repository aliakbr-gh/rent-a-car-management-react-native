import type { Database } from '../src/db/database';
import { carResults, dashboard, listAlerts, monthlyTrend, profitLoss, topCustomers } from '../src/features/analysis';
import { handOver } from '../src/features/bookings';
import { getCar, getShares, saveCar } from '../src/features/cars';
import { deleteExpense, listExpenses, saveExpense } from '../src/features/expenses';
import { cashBook, customerLedger, partnerLedger, saveCashEntry } from '../src/features/ledgers';
import { deletePartnerEntry, getPartner, savePartner, savePartnerEntry } from '../src/features/partners';
import { addPayment } from '../src/features/payments';
import { addCar, addCustomer, complete, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';

const JUNE = { from: '2026-06-01', to: '2026-06-30' };
let db: Database;
let partner: number;
let customer: number;
beforeEach(async () => {
  db = await createTestDb();
  partner = await savePartner(db, { name: 'Partner' });
  customer = await addCustomer(db);
});

describe('partner shares', () => {
  it('on net: the partner shares rent and expenses', async () => {
    const car = await addCar(db, { shares: [{ partner_id: partner, percent: 60 }] });
    await complete(db, await reserve(db, car, customer, { driverRate: 1000 }), { damageCharge: 500 });
    await saveExpense(db, { date: '2026-06-05', carId: car, category: 'oil', amount: 2000 });
    // Rent 10,000 + damage 500 = 10,500 → 6,300; expense 2,000 → 1,200.
    expect((await getPartner(db, partner)).balance).toBe(5100);
    expect(await profitLoss(db, JUNE)).toMatchObject({
      bookings: 1, rent: 10000, driver: 2000, extras: 500, income: 12500, totalExpenses: 2000,
      partners: 5100, profit: 5400,
    });
  });
  it('on gross: the partner is paid on rent alone', async () => {
    const car = await addCar(db, { share_basis: 'gross', shares: [{ partner_id: partner, percent: 60 }] });
    await complete(db, await reserve(db, car, customer), { damageCharge: 500 });
    await saveExpense(db, { date: '2026-06-05', carId: car, category: 'oil', amount: 2000 });
    expect((await getPartner(db, partner)).balance).toBe(6000);
  });
  it('leaves history alone when shares change later', async () => {
    const car = await addCar(db, { shares: [{ partner_id: partner, percent: 50 }] });
    const id = await saveExpense(db, { date: '2026-06-05', carId: car, category: 'oil', amount: 1000 });
    await saveCar(db, { ...(await getCar(db, car)), shares: [{ partner_id: partner, percent: 10 }] });
    await saveExpense(db, { id, date: '2026-06-05', carId: car, category: 'oil', amount: 2000 });
    expect((await getPartner(db, partner)).balance).toBe(-1000);
    await saveExpense(db, { date: '2026-06-06', carId: car, category: 'oil', amount: 1000 });
    expect((await getPartner(db, partner)).balance).toBe(-1100);
    expect((await getShares(db, car))[0].percent).toBe(10);
  });
  it('drops the share when an expense is deleted or moved to the business', async () => {
    const car = await addCar(db, { shares: [{ partner_id: partner, percent: 50 }] });
    const a = await saveExpense(db, { date: '2026-06-05', carId: car, category: 'oil', amount: 1000 });
    const b = await saveExpense(db, { date: '2026-06-05', carId: car, category: 'fuel', amount: 500 });
    await deleteExpense(db, a);
    await saveExpense(db, { id: b, date: '2026-06-05', category: 'salary', amount: 500 });
    expect((await getPartner(db, partner)).balance).toBe(0);
    expect(await listExpenses(db, JUNE)).toHaveLength(1);
  });
  it('runs a statement with payouts, and protects automatic entries', async () => {
    const car = await addCar(db, { shares: [{ partner_id: partner, percent: 50 }] });
    await complete(db, await reserve(db, car, customer));
    await savePartnerEntry(db, { partnerId: partner, date: '2026-06-10', type: 'payout', amount: 3000 });
    const ledger = await partnerLedger(db, partner);
    expect(ledger.lines.map(l => [l.kind, l.debit, l.credit, l.balance]))
      .toEqual([['rent', 0, 5000, 5000], ['payout', 3000, 0, 2000]]);
    expect(ledger.closing).toBe(2000);
    await expect(deletePartnerEntry(db, ledger.lines[0].id)).rejects.toThrow('automaticEntry');
    await deletePartnerEntry(db, ledger.lines[1].id);
    expect((await getPartner(db, partner)).balance).toBe(5000);
  });
});

it('runs a customer statement with an opening balance for the period', async () => {
  const car = await addCar(db);
  await complete(db, await reserve(db, car, customer), { received: 4000 });
  await addPayment(db, { customerId: customer, date: '2026-06-20', type: 'payment', amount: 1000 });
  const all = await customerLedger(db, customer);
  expect(all.lines.map(l => [l.kind, l.debit, l.credit, l.balance]))
    .toEqual([['booking', 10000, 0, 10000], ['payment', 0, 4000, 6000], ['payment', 0, 1000, 5000]]);
  expect(await customerLedger(db, customer, { from: '2026-06-10', to: '2026-06-30' }))
    .toMatchObject({ opening: 6000, debit: 0, credit: 1000, closing: 5000 });
});

it('counts only real money in the cash book', async () => {
  const car = await addCar(db);
  await saveCashEntry(db, { date: '2026-05-01', type: 'opening', amount: 10000 });
  const id = await reserve(db, car, customer);
  await addPayment(db, { customerId: customer, bookingId: id, date: '2026-06-01', type: 'deposit', amount: 5000 });
  await complete(db, id, { received: 7000, method: 'bank', depositUsed: 3000, depositRefunded: 2000 });
  await saveExpense(db, { date: '2026-06-04', carId: car, category: 'fuel', amount: 500 });
  await savePartnerEntry(db, { partnerId: partner, date: '2026-06-05', type: 'payout', amount: 1000 });
  await savePartnerEntry(db, { partnerId: partner, date: '2026-06-05', type: 'adjustment', amount: 999 });
  await saveCashEntry(db, { date: '2026-06-06', type: 'drawing', amount: 2000 });
  const book = await cashBook(db, JUNE);
  // The 2,000 refund went out by bank, as the return was settled by bank.
  expect(book).toMatchObject({ opening: 10000, received: 12000, paid: 5500, closing: 16500 });
  expect(book.byMethod).toEqual([{ method: 'cash', amount: 11500 }, { method: 'bank', amount: 5000 }]);
  expect(book.lines).toHaveLength(6);
});

describe('analysis', () => {
  it('counts income on return, never deposits, drawings or running trips', async () => {
    const id = await reserve(db, await addCar(db), customer);
    await addPayment(db, { customerId: customer, bookingId: id, date: '2026-06-01', type: 'deposit', amount: 5000 });
    await handOver(db, id, { startKm: 0 });
    await saveCashEntry(db, { date: '2026-06-06', type: 'drawing', amount: 2000 });
    await saveCashEntry(db, { date: '2026-06-06', type: 'other_income', amount: 300 });
    expect(await profitLoss(db, JUNE)).toMatchObject({ bookings: 0, income: 300, profit: 300 });
  });
  it('ranks cars by profit and measures use up to now', async () => {
    const a = await addCar(db, { shares: [{ partner_id: partner, percent: 50 }] });
    const b = await addCar(db, { reg_no: 'B-1' });
    await complete(db, await reserve(db, a, customer));
    await complete(db, await reserve(db, b, customer));
    await saveExpense(db, { date: '2026-06-05', carId: b, category: 'oil', amount: 1000 });
    const rows = await carResults(db, JUNE, '2026-06-11T00:00');
    expect(rows.map(r => [r.reg_no, r.income, r.expenses, r.partners, r.profit, r.daysOut, r.utilisation]))
      .toEqual([['B-1', 10000, 1000, 0, 9000, 2, 20], ['LEA-1234', 10000, 0, 5000, 5000, 2, 20]]);
    const total = await profitLoss(db, JUNE);
    expect(rows.reduce((sum, r) => sum + r.profit, 0)).toBe(total.profit);
    expect(await carResults(db, { from: '2026-07-01', to: '2026-07-31' }, '2026-06-11T00:00', a))
      .toMatchObject([{ utilisation: 0, income: 0 }]);
  });
  it('shows the trend by month and the best customers', async () => {
    await complete(db, await reserve(db, await addCar(db), customer));
    expect((await monthlyTrend(db, '2026-06', 2)).map(m => [m.month, m.income])).toEqual([['2026-05', 0], ['2026-06', 10000]]);
    expect(await topCustomers(db, JUNE)).toMatchObject([{ name: 'Ahmed', trips: 1, total: 10000 }]);
  });
  it('sums up the business today', async () => {
    const id = await reserve(db, await addCar(db), customer);
    await addCar(db, { reg_no: 'B' });
    await addCar(db, { reg_no: 'C', status: 'maintenance' });
    await addPayment(db, { customerId: customer, bookingId: id, date: '2026-06-01', type: 'deposit', amount: 5000 });
    await handOver(db, id, { startKm: 0 });
    // One customer's advance must not hide what another owes.
    await addPayment(db, { customerId: await addCustomer(db, 'B', '03111111111'), date: '2026-06-01', type: 'payment', amount: 9000 });
    expect(await dashboard(db)).toEqual({
      out: 1, free: 1, workshop: 1, reservedNext: 0, receivable: 10000, partnersOwed: 0, deposits: 5000,
    });
  });
});

it('lists what needs attention, late things first', async () => {
  const [a, b, c] = [
    await addCar(db, { insurance_expiry: '2026-06-10', token_expiry: '2026-12-31' }),
    await addCar(db, { reg_no: 'B', odometer: 9800, service_km: 10000 }),
    await addCar(db, { reg_no: 'C' }),
  ];
  await addCar(db, { reg_no: 'D', status: 'retired', insurance_expiry: '2020-01-01' });
  await handOver(db, await reserve(db, a, customer), { startKm: 0 });
  await handOver(db, await reserve(db, b, customer, { endAt: '2026-06-04T20:00' }), { startKm: 0 });
  await reserve(db, c, customer, { startAt: '2026-06-04T18:00', endAt: '2026-06-06T18:00' });
  const alerts = await listAlerts(db, '2026-06-04T12:00');
  expect(alerts.map(x => [x.kind, x.late])).toEqual([
    ['overdue', true], ['returnToday', false], ['pickup', false], ['insurance', false], ['serviceKm', false],
  ]);
});
