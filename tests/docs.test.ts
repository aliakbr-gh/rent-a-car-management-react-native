import type { Database } from '../src/db/database';
import { docContext } from '../src/docs/context';
import { escapeHtml, reportHtml, slipHtml } from '../src/docs/html';
import { messageText, smsUrl, templatesFor, whatsappUrl } from '../src/docs/messages';
import { buildReport, type ReportKind } from '../src/docs/reports';
import { bookingSlip, receiptSlip, slipText } from '../src/docs/slip';
import { getBooking } from '../src/features/bookings';
import { getCustomer } from '../src/features/customers';
import { saveExpense } from '../src/features/expenses';
import { savePartner } from '../src/features/partners';
import { addPayment, bookingPayments } from '../src/features/payments';
import { DEFAULT_SETTINGS } from '../src/features/settings';
import { addCar, addCustomer, complete, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';

const settings = { ...DEFAULT_SETTINGS, businessName: 'Ali <Motors>', businessPhone: '0300 1112223', slipTerms: 'No smoking\n\n Fuel by customer ' };
const en = docContext(settings);
const ur = docContext(settings, 'ur');
const JUNE = { from: '2026-06-01', to: '2026-06-30' };
let db: Database;
let partner: number;
let customer: number;
let booking: number;
beforeEach(async () => {
  db = await createTestDb();
  partner = await savePartner(db, { name: 'Bilal' });
  const car = await addCar(db, { shares: [{ partner_id: partner, percent: 50 }] });
  customer = await addCustomer(db, 'Ahmed & Sons');
  booking = await reserve(db, car, customer, { discount: 1000 });
  await addPayment(db, { customerId: customer, bookingId: booking, date: '2026-06-01', type: 'payment', amount: 4000 });
  await addPayment(db, { customerId: customer, bookingId: booking, date: '2026-06-01', type: 'deposit', amount: 5000 });
  await saveExpense(db, { date: '2026-06-02', carId: car, category: 'oil', amount: 500 });
});

describe('slip', () => {
  it('shows the bill, what is paid and what is due', async () => {
    const slip = bookingSlip(await getBooking(db, booking), en);
    expect(slip).toMatchObject({ title: 'Booking slip', number: 'RB-0001', terms: ['No smoking', 'Fuel by customer'] });
    expect(slip.sections[2].map(l => [l.label, l.value])).toEqual([
      ['Rent (2 × 5,000)', 'Rs 10,000'], ['Discount', '-Rs 1,000'], ['Total', 'Rs 9,000'], ['Paid', 'Rs 4,000'], ['Deposit held', 'Rs 5,000'],
    ]);
    expect(slip.highlight).toEqual({ label: 'Balance due', value: 'Rs 5,000' });
  });
  it('becomes the final bill after the return', async () => {
    await complete(db, booking, { lateCharge: 5000, received: 12000 });
    const slip = bookingSlip(await getBooking(db, booking), en);
    expect(slip.title).toBe('Final bill');
    expect(slip.fileName).toBe('bill-RB-0001.pdf');
    expect(slipText(slip)).toContain('Late charge: Rs 5,000');
    expect(slip.highlight).toEqual({ label: 'Advance', value: 'Rs 2,000' });
  });
  it('reads well as a message, in both languages', async () => {
    const b = await getBooking(db, booking);
    const text = slipText(bookingSlip(b, en));
    expect(text).toContain('*Booking slip RB-0001*');
    expect(text).toContain('From: 1 Jun 2026, 10:00 AM');
    expect(text).toContain('Phone: 0300 1234567');
    expect(slipText(bookingSlip(b, en), false)).not.toContain('*');
    expect(slipText(bookingSlip(b, ur))).toContain('بکنگ پرچی');
    expect(text + slipText(bookingSlip(b, ur))).not.toMatch(/undefined|null|NaN|{{/);
  });
  it('makes a receipt for one payment', async () => {
    const [payment] = await bookingPayments(db, booking);
    const slip = receiptSlip(await getBooking(db, booking), payment, en);
    expect(slip).toMatchObject({ number: 'R-0001', highlight: { label: 'Amount', value: 'Rs 4,000' } });
  });
  it('escapes typed text and sets paper width and direction', async () => {
    const b = await getBooking(db, booking);
    const html = slipHtml(bookingSlip(b, ur), 'ur', 58);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('width:58mm');
    expect(html).toContain('UrduNastaliq.ttf');
    expect(html).toContain('Ali &#60;Motors&#62;');
    expect(html).not.toContain('<Motors>');
    expect(escapeHtml(`<a href="x" b='y'>&`)).not.toMatch(/[<>"']/);
  });
});

describe('reports', () => {
  it('builds every report in both languages, with whole rows', async () => {
    await complete(db, booking);
    const kinds: [ReportKind, number?][] = [
      ['business'], ['cars'], ['bookings'], ['expenses'], ['cash'], ['dues'], ['partners'], ['customer', customer], ['partner', partner],
    ];
    for (const ctx of [en, ur]) {
      for (const [kind, id] of kinds) {
        const report = await buildReport(db, { kind, id, ...JUNE }, ctx);
        expect(report.tables[0].rows.length).toBeGreaterThan(0);
        for (const table of report.tables) {
          for (const cells of [...table.rows.map(r => r.cells), ...(table.total ? [table.total] : [])]) {
            expect(cells).toHaveLength(table.columns.length);
          }
          expect(new Set(table.rows.map(r => r.key)).size).toBe(table.rows.length);
        }
        const html = reportHtml(report, ctx.language);
        expect(html).not.toMatch(/undefined|NaN|{{|<Motors>/);
        expect(report.fileName).toMatch(/^[\w-]+\.pdf$/);
      }
    }
  });
  it('ends profit and loss with my profit', async () => {
    await complete(db, booking);
    const report = await buildReport(db, { kind: 'business', ...JUNE }, en);
    // 9,000 income, 500 expense, partner half of 8,500.
    expect(report.tables[0].total).toEqual(['My profit', 'Rs 4,250']);
    expect(report.subtitle).toBe('1 Jun 2026 to 30 Jun 2026');
  });
  it('survives an empty business', async () => {
    const report = await buildReport(await createTestDb(), { kind: 'cars', ...JUNE }, en);
    expect(reportHtml(report, 'en')).toContain('Nothing in this period.');
  });
});

describe('messages', () => {
  it('offers what fits the booking', async () => {
    const b = await getBooking(db, booking);
    expect(templatesFor(b, 0)).toEqual(['confirm', 'thanks']);
    expect(templatesFor({ ...b, status: 'active' }, 500)).toEqual(['reminder', 'overdue', 'due', 'thanks']);
    expect(templatesFor(null, 0)).toEqual(['thanks']);
  });
  it('fills in every template and signs it', async () => {
    const [b, c] = [await getBooking(db, booking), await getCustomer(db, customer)];
    for (const ctx of [en, ur]) {
      for (const template of ['confirm', 'reminder', 'overdue', 'due', 'thanks'] as const) {
        const text = messageText(template, c, b, ctx);
        expect(text).toContain('Ahmed & Sons');
        expect(text).toContain('0300 1112223');
        expect(text).not.toMatch(/{{|undefined/);
      }
    }
  });
  it('encodes text into links', () => {
    expect(whatsappUrl('923001234567', 'a & b\nسلام')).toBe(`https://wa.me/923001234567?text=${encodeURIComponent('a & b\nسلام')}`);
    expect(smsUrl('923001234567', 'a&b')).toBe('sms:+923001234567?body=a%26b');
  });
});
