import type { Sql } from '../db/database';
import { carResults, profitLoss, topCustomers } from '../features/analysis';
import { bookingNo } from '../features/bookings';
import { getCustomer, listCustomers } from '../features/customers';
import { listExpenses } from '../features/expenses';
import { cashBook, customerLedger, partnerLedger, type Ledger } from '../features/ledgers';
import { getPartner, listPartners } from '../features/partners';
import { today } from '../utils/dates';
import { round2 } from '../utils/numbers';
import type { DocContext } from './context';

export interface ReportTable {
  title: string;
  columns: { label: string; numeric?: boolean }[];
  rows: { key: string; cells: string[] }[];
  total?: string[];
}
export interface Report {
  fileName: string;
  business: string;
  contact: string[];
  title: string;
  subtitle: string;
  facts: { label: string; value: string; tone?: 'good' | 'bad' }[];
  tables: ReportTable[];
  empty: string;
  footer: string;
}

export type PeriodReport = 'business' | 'cars' | 'bookings' | 'expenses' | 'cash';
export type ReportKind = PeriodReport | 'dues' | 'partners' | 'customer' | 'partner';
/** Reports of how things stand now have no period. */
export const hasPeriod = (kind: ReportKind) => kind !== 'dues' && kind !== 'partners';

export interface ReportRequest {
  kind: ReportKind;
  /** The customer or partner, for a statement. */
  id?: number;
  from: string;
  to: string;
}

type Body = Pick<Report, 'facts' | 'tables'> & { name?: string };
const sum = <T>(rows: T[], pick: (row: T) => number) => round2(rows.reduce((n, r) => n + pick(r), 0));

export async function buildReport(db: Sql, request: ReportRequest, ctx: DocContext): Promise<Report> {
  const { t, f, settings } = ctx;
  const { kind, from, to } = request;
  const body = await builders[kind](db, request, ctx);
  const period = !hasPeriod(kind)
    ? t('reports.asOf', { date: f.date(today()) })
    : from <= '1900-01-01'
      ? t('reports.allTime')
      : t('reports.range', { from: f.date(from), to: f.date(to) });
  return {
    fileName: `${kind}-${request.id ?? ''}${hasPeriod(kind) ? `${from}-${to}` : today()}.pdf`,
    business: settings.businessName || t('appName'),
    contact: [settings.businessAddress, settings.businessPhone && f.ltr(settings.businessPhone)].filter(Boolean),
    title: t(`reports.${kind}`),
    subtitle: body.name ? `${body.name} · ${period}` : period,
    facts: body.facts,
    tables: body.tables,
    empty: t('reports.empty'),
    footer: t('reports.made', { date: f.date(today()) }),
  };
}

const tone = (value: number) => (value < 0 ? 'bad' as const : 'good' as const);

const builders: Record<ReportKind, (db: Sql, r: ReportRequest, ctx: DocContext) => Promise<Body>> = {
  async business(db, range, { t, f }) {
    const [pl, best] = await Promise.all([profitLoss(db, range), topCustomers(db, range)]);
    const line = (key: string, amount: number) => ({ key, cells: [t(`reports.${key}`), f.money(amount)] });
    const heads = [{ label: t('reports.details') }, { label: t('fields.amount'), numeric: true }];
    return {
      facts: [
        { label: t('reports.totalIncome'), value: f.money(pl.income) },
        { label: t('reports.totalExpenses'), value: f.money(pl.totalExpenses) },
        { label: t('reports.partnersShare'), value: f.money(pl.partners) },
        { label: t('reports.myProfit'), value: f.money(pl.profit), tone: tone(pl.profit) },
      ],
      tables: [
        {
          title: t('reports.business'),
          columns: heads,
          rows: [
            line('rentIncome', pl.rent),
            line('driverIncome', pl.driver),
            line('extras', pl.extras),
            line('otherIncome', pl.otherIncome),
            line('totalIncome', pl.income),
            line('totalExpenses', -pl.totalExpenses),
            line('partnersShare', -pl.partners),
          ],
          total: [t('reports.myProfit'), f.money(pl.profit)],
        },
        {
          title: t('reports.byCategory'),
          columns: heads,
          rows: pl.expenses.map(x => ({ key: x.category, cells: [t(`category.${x.category}`), f.money(x.amount)] })),
          total: [t('common.total'), f.money(pl.totalExpenses)],
        },
        {
          title: t('reports.topCustomers'),
          columns: [{ label: t('fields.name') }, { label: t('reports.trips'), numeric: true }, { label: t('fields.amount'), numeric: true }],
          rows: best.map(c => ({ key: String(c.id), cells: [c.name, f.number(c.trips), f.money(c.total)] })),
        },
      ],
    };
  },

  async cars(db, range, { t, f }) {
    const rows = await carResults(db, range);
    const total = (pick: (r: (typeof rows)[number]) => number) => f.money(sum(rows, pick));
    return {
      facts: [
        { label: t('reports.totalIncome'), value: total(r => r.income) },
        { label: t('car.profit'), value: total(r => r.profit), tone: tone(sum(rows, r => r.profit)) },
      ],
      tables: [{
        title: t('reports.cars'),
        columns: [
          { label: t('slip.car') },
          ...['booking.busyList', 'reports.use', 'car.income', 'car.expenses', 'car.partnersShare', 'car.profit']
            .map(key => ({ label: t(key), numeric: true })),
        ],
        rows: rows.map(r => ({
          key: String(r.id),
          cells: [
            `${r.name} ${f.ltr(r.reg_no)}`, f.number(r.bookings), f.percent(r.utilisation), f.money(r.income),
            f.money(r.expenses), f.money(r.partners), f.money(r.profit),
          ],
        })),
        total: [
          t('common.total'), f.number(sum(rows, r => r.bookings)), '', total(r => r.income),
          total(r => r.expenses), total(r => r.partners), total(r => r.profit),
        ],
      }],
    };
  },

  async bookings(db, { from, to }, { t, f }) {
    const rows = await db.all<{
      id: number; start_at: string; status: string; days: number; total: number; name: string; car: string; reg_no: string;
    }>(
      `SELECT b.id, b.start_at, b.status, b.days, b.total, u.name, c.make || ' ' || c.model car, c.reg_no
       FROM bookings b JOIN customers u ON u.id = b.customer_id JOIN cars c ON c.id = b.car_id
       WHERE SUBSTR(b.start_at, 1, 10) BETWEEN ? AND ? ORDER BY b.start_at, b.id`,
      [from, to],
    );
    const billed = rows.filter(r => r.status === 'active' || r.status === 'returned');
    const total = f.money(sum(billed, r => r.total));
    return {
      facts: [
        { label: t('reports.bookings'), value: f.number(billed.length) },
        { label: t('common.total'), value: total },
      ],
      tables: [{
        title: t('reports.bookings'),
        columns: [
          { label: t('booking.number') }, { label: t('slip.from') }, { label: t('booking.customer') }, { label: t('slip.car') },
          { label: t('slip.days'), numeric: true }, { label: t('fields.status') }, { label: t('fields.amount'), numeric: true },
        ],
        rows: rows.map(r => ({
          key: String(r.id),
          cells: [
            f.ltr(bookingNo(r.id)), f.date(r.start_at.slice(0, 10)), r.name, `${r.car} ${f.ltr(r.reg_no)}`, f.number(r.days),
            t(`status.${r.status}`), f.money(r.total),
          ],
        })),
        total: [t('reports.bookings'), '', '', '', f.number(sum(billed, r => r.days)), '', total],
      }],
    };
  },

  async expenses(db, range, { t, f }) {
    const rows = await listExpenses(db, range);
    const total = f.money(sum(rows, r => r.amount));
    return {
      facts: [{ label: t('reports.totalExpenses'), value: total }],
      tables: [{
        title: t('reports.expenses'),
        columns: [
          { label: t('fields.date') }, { label: t('fields.category') }, { label: t('slip.car') }, { label: t('reports.details') },
          { label: t('fields.amount'), numeric: true },
        ],
        rows: rows.map(r => ({
          key: String(r.id),
          cells: [
            f.date(r.date), t(`category.${r.category}`), r.reg_no ? f.ltr(r.reg_no) : t('money.business'),
            [r.vendor, r.notes].filter(Boolean).join(' · '), f.money(r.amount),
          ],
        })),
        total: [t('common.total'), '', '', '', total],
      }],
    };
  },

  async cash(db, range, { t, f }) {
    const book = await cashBook(db, range);
    return {
      facts: [
        { label: t('money.opening'), value: f.money(book.opening) },
        { label: t('money.received'), value: f.money(book.received) },
        { label: t('money.paid'), value: f.money(book.paid) },
        { label: t('money.closing'), value: f.money(book.closing), tone: tone(book.closing) },
      ],
      tables: [
        {
          title: t('reports.byMethod'),
          columns: [{ label: t('fields.method') }, { label: t('fields.amount'), numeric: true }],
          rows: book.byMethod.map(m => ({ key: m.method, cells: [t(`method.${m.method}`), f.money(m.amount)] })),
        },
        {
          title: t('reports.cash'),
          columns: [
            { label: t('fields.date') }, { label: t('reports.details') }, { label: t('fields.method') },
            { label: t('reports.cashIn'), numeric: true }, { label: t('reports.cashOut'), numeric: true },
          ],
          // On paper a cash book reads from the oldest entry down.
          rows: [...book.lines].reverse().map(l => ({
            key: `${l.source}${l.id}`,
            cells: [
              f.date(l.date),
              [t(l.source === 'expense' ? `category.${l.kind}` : `entry.${l.kind}`), l.party, l.notes].filter(Boolean).join(' · '),
              t(`method.${l.method}`), l.amount > 0 ? f.money(l.amount) : '', l.amount < 0 ? f.money(-l.amount) : '',
            ],
          })),
          total: [t('common.total'), '', '', f.money(book.received), f.money(book.paid)],
        },
      ],
    };
  },

  async dues(db, _range, { t, f, settings }) {
    const rows = (await listCustomers(db)).filter(c => c.balance > 0).sort((a, b) => b.balance - a.balance);
    const total = f.money(sum(rows, r => r.balance));
    return {
      facts: [{ label: t('home.receivable'), value: total }],
      tables: [{
        title: t('reports.dues'),
        columns: [{ label: t('fields.name') }, { label: t('fields.phone') }, { label: t('booking.balance'), numeric: true }],
        rows: rows.map(c => ({ key: String(c.id), cells: [c.name, f.phone(c.phone_key, settings.countryCode), f.money(c.balance)] })),
        total: [t('common.total'), '', total],
      }],
    };
  },

  async partners(db, _range, { t, f, settings }) {
    const rows = await listPartners(db);
    return {
      facts: [{ label: t('home.partnersOwed'), value: f.money(sum(rows, p => Math.max(p.balance, 0))) }],
      tables: [{
        title: t('reports.partners'),
        columns: [
          { label: t('fields.name') }, { label: t('fields.phone') }, { label: t('tabs.cars'), numeric: true },
          { label: t('booking.balance'), numeric: true },
        ],
        rows: rows.map(p => ({
          key: String(p.id),
          cells: [p.name, f.phone(p.phone_key, settings.countryCode), f.number(p.cars), f.money(p.balance)],
        })),
        total: [t('common.total'), '', '', f.money(sum(rows, p => p.balance))],
      }],
    };
  },

  async customer(db, { id, from, to }, ctx) {
    const [customer, ledger] = await Promise.all([getCustomer(db, id!), customerLedger(db, id!, { from, to })]);
    return { name: customer.name, ...statement('customer', ledger, ctx) };
  },

  async partner(db, { id, from, to }, ctx) {
    const [partner, ledger] = await Promise.all([getPartner(db, id!), partnerLedger(db, id!, { from, to })]);
    return { name: partner.name, ...statement('partner', ledger, ctx) };
  },
};

function statement(kind: 'customer' | 'partner', ledger: Ledger, { t, f }: DocContext): Body {
  return {
    facts: [
      { label: t('money.opening'), value: f.money(ledger.opening) },
      { label: t('money.closing'), value: f.money(ledger.closing) },
    ],
    tables: [{
      title: t(`reports.${kind}`),
      columns: [
        { label: t('fields.date') }, { label: t('reports.details') },
        ...['reports.debit', 'reports.credit', 'booking.balance'].map(key => ({ label: t(key), numeric: true })),
      ],
      rows: ledger.lines.map(l => ({
        key: `${l.kind}${l.id}`,
        cells: [
          f.date(l.date),
          [t(`entry.${l.kind}`), l.booking_id && f.ltr(bookingNo(l.booking_id)), l.car, l.notes].filter(Boolean).join(' · '),
          l.debit ? f.money(l.debit) : '', l.credit ? f.money(l.credit) : '', f.money(l.balance),
        ],
      })),
      total: [t('common.total'), '', f.money(ledger.debit), f.money(ledger.credit), f.money(ledger.closing)],
    }],
  };
}
