import type { FormParams, Routes } from '../app/routes';
import type { Database } from '../db/database';
import {
  bookingTotal, countDays, getBooking, handOver, returnCar, saveBooking, suggestReturn, type Booking,
} from '../features/bookings';
import {
  CAR_STATUSES, carName, deleteCar, FUELS, getCar, getShares, isBusy, listCars, saveCar, type CarInput,
} from '../features/cars';
import { deleteCustomer, getCustomer, listCustomers, saveCustomer } from '../features/customers';
import { deleteExpense, EXPENSE_CATEGORIES, getExpense, saveExpense, type ExpenseCategory } from '../features/expenses';
import { CASH_TYPES, saveCashEntry, type CashType } from '../features/ledgers';
import {
  deletePartner, getPartner, listPartners, METHODS, savePartner, savePartnerEntry, type Method,
} from '../features/partners';
import { addPayment, PAYMENT_TYPES, type PaymentType } from '../features/payments';
import { saveSettings, type Settings } from '../features/settings';
import type { Translate } from '../i18n';
import type { Formatter } from '../i18n/format';
import type { Option } from '../ui/Fields';
import { addHours, nowMoment, today } from '../utils/dates';
import { AppError } from '../utils/errors';
import { parseNumber, round2 } from '../utils/numbers';
import { phoneSearch } from '../utils/phone';

export type Value = string | number | null;
export type Values = Record<string, Value>;

export interface FieldSpec {
  name: string;
  /** A key under `fields`, when it is not the name. */
  label?: string;
  type?: 'text' | 'number' | 'signed' | 'phone' | 'note' | 'chips' | 'select' | 'date' | 'moment';
  options?: Option[] | ((values: Values) => Option[]);
  required?: boolean;
  /** Already translated. */
  hint?: string | ((values: Values) => string | undefined);
  when?: (values: Values) => boolean;
  emptyText?: string;
  /** Lets the person add a new record from the list. */
  create?: { form: FormName; label: string };
}

export interface FormSpec {
  title: string;
  fields: FieldSpec[];
  values: Values;
  /** Resolves with the id of what was saved. */
  save: (values: Values) => Promise<number | void>;
  remove?: () => Promise<unknown>;
  /** Fills in other fields after one changes. */
  derive?: (changed: string, values: Values) => Values;
  /** Figures that follow the form as it is filled in. */
  summary?: (values: Values) => [label: string, value: string, strong?: boolean][];
  /** Where to go after adding, instead of back. */
  next?: (id: number) => { name: 'Booking'; params: Routes['Booking'] };
}

interface Context {
  db: Database;
  t: Translate;
  f: Formatter;
  settings: Settings;
  params: FormParams;
}

export const text = (v: Values, name: string): string => String(v[name] ?? '').trim();

/** The number in a field; null when empty. Refuses text that is not a number. */
export function num(v: Values, name: string, field = name): number | null {
  const typed = text(v, name);
  if (!typed) {
    return null;
  }
  const value = parseNumber(typed);
  if (value == null) {
    throw new AppError('invalidNumber', { field });
  }
  return value;
}

/** For live totals, where a half-typed number counts as nothing yet. */
const soft = (v: Values, name: string): number => parseNumber(text(v, name)) ?? 0;
const id = (v: Values, name: string): number | null => (v[name] ? Number(v[name]) : null);
const pick = (row: object, names: string[]): Values => {
  const source = row as Values;
  return Object.fromEntries(names.map(n => [n, source[n] ?? null]));
};

const choices = (t: Translate, group: string, values: readonly (string | number)[]): Option[] =>
  values.map(value => ({ value, label: t(`${group}.${value}`) }));
const methodField = (t: Translate): FieldSpec => ({
  name: 'method', type: 'chips', options: choices(t, 'method', METHODS),
});
const tank = (t: Translate, name: string): FieldSpec => ({
  name, type: 'chips', options: choices(t, 'options.tank', [0, 1, 2, 3, 4]),
});
const optional = (names: string[], type?: FieldSpec['type']): FieldSpec[] =>
  names.map(name => ({ name, type }));

const PARTNER_SLOTS = [1, 2, 3, 4];

const CONTACT = ['name', 'phone', 'whatsapp', 'cnic', 'address', 'notes'];

export const FORMS = {
  async car({ db, t, f, params }: Context): Promise<FormSpec> {
    const partners = (await listPartners(db)).map(p => ({ value: p.id, label: p.name }));
    const car = params.id == null ? null : await getCar(db, params.id);
    const shares = car ? await getShares(db, car.id) : [];
    const own = [
      'reg_no', 'make', 'model', 'year', 'color', 'fuel', 'transmission', 'share_basis', 'daily_rate', 'km_limit',
      'extra_km_rate', 'odometer', 'purchase_price', 'insurance_expiry', 'token_expiry', 'service_date', 'service_km',
      'status', 'notes',
    ];
    const shared = (v: Values) => v.ownership === 'shared';
    return {
      title: t(car ? 'screens.carEdit' : 'screens.carNew'),
      fields: [
        { name: 'reg_no', required: true },
        { name: 'make', required: true },
        { name: 'model', required: true },
        { name: 'daily_rate', type: 'number', required: true },
        {
          name: 'ownership', type: 'chips', options: choices(t, 'options.ownership', ['own', 'shared']),
          hint: v => (shared(v) && !partners.length ? t('car.needPartner') : undefined),
        },
        ...PARTNER_SLOTS.flatMap((n): FieldSpec[] => {
          // The next partner appears once the one before is chosen.
          const when = (v: Values) => shared(v) && (n === 1 || !!v[`partner_${n - 1}`]);
          return [
            {
              name: `partner_${n}`, label: 'partner_id', type: 'select', options: partners, required: n === 1, when,
              create: { form: 'partner', label: t('screens.partnerNew') },
            },
            { name: `percent_${n}`, label: 'percent', type: 'number', required: true, when: v => when(v) && !!v[`partner_${n}`] },
          ];
        }),
        {
          name: 'share_basis', type: 'chips', options: choices(t, 'options.basis', ['net', 'gross']), when: shared,
          hint: v => t(v.share_basis === 'gross' ? 'hints.gross' : 'hints.net'),
        },
        { name: 'km_limit', type: 'number', hint: t('hints.kmLimit') },
        { name: 'extra_km_rate', type: 'number', when: v => soft(v, 'km_limit') > 0 },
        ...optional(['odometer', 'year'], 'number'),
        { name: 'color' },
        { name: 'fuel', type: 'chips', options: choices(t, 'options.fuel', FUELS) },
        { name: 'transmission', type: 'chips', options: choices(t, 'options.transmission', ['manual', 'automatic']) },
        { name: 'purchase_price', type: 'number' },
        ...optional(['insurance_expiry', 'token_expiry', 'service_date'], 'date'),
        { name: 'service_km', type: 'number' },
        { name: 'status', type: 'chips', options: choices(t, 'options.carStatus', CAR_STATUSES) },
        { name: 'notes', type: 'note' },
      ],
      values: {
        ...(car
          ? pick(car, own)
          : { fuel: 'petrol', transmission: 'manual', share_basis: 'net', status: 'active' }),
        ownership: shares.length ? 'shared' : 'own',
        ...Object.assign({}, ...shares.map((s, i) => ({
          [`partner_${i + 1}`]: s.partner_id, [`percent_${i + 1}`]: s.percent,
        }))),
      },
      summary: v =>
        shared(v)
          ? [[t('fields.ownership'), t('hints.myShare', {
              n: f.number(100 - PARTNER_SLOTS.reduce((sum, n) => sum + (v[`partner_${n}`] ? soft(v, `percent_${n}`) : 0), 0)),
            })]]
          : [],
      save: v => {
        const chosen = shared(v) ? PARTNER_SLOTS.filter(n => v[`partner_${n}`]) : [];
        if (shared(v) && !chosen.length) {
          throw new AppError('required', { field: 'partner_id' });
        }
        return saveCar(db, {
          ...(pick(v, ['color', 'insurance_expiry', 'token_expiry', 'service_date', 'notes']) as Partial<CarInput>),
          ...(pick(v, ['fuel', 'transmission', 'share_basis', 'status']) as Partial<CarInput>),
          id: params.id,
          reg_no: text(v, 'reg_no'),
          make: text(v, 'make'),
          model: text(v, 'model'),
          year: num(v, 'year'),
          daily_rate: num(v, 'daily_rate'),
          km_limit: num(v, 'km_limit'),
          extra_km_rate: num(v, 'extra_km_rate'),
          odometer: num(v, 'odometer'),
          purchase_price: num(v, 'purchase_price'),
          service_km: num(v, 'service_km'),
          shares: chosen.map(n => ({
            partner_id: id(v, `partner_${n}`)!, percent: num(v, `percent_${n}`, 'percent') ?? 0,
          })),
        });
      },
      remove: car ? () => deleteCar(db, car.id) : undefined,
    };
  },

  async customer({ db, t, settings, params }: Context): Promise<FormSpec> {
    const customer = params.id == null ? null : await getCustomer(db, params.id);
    const names = [...CONTACT, 'license_no', 'license_expiry', 'guarantor_name', 'guarantor_phone', 'opening_balance'];
    const search = params.search ?? '';
    const isNumber = phoneSearch(search).length >= 3 && !/\p{L}/u.test(search);
    return {
      title: t(customer ? 'screens.customerEdit' : 'screens.customerNew'),
      fields: [
        { name: 'name', required: true },
        { name: 'phone', type: 'phone', required: true },
        { name: 'whatsapp', type: 'phone', hint: t('hints.whatsapp') },
        { name: 'cnic', type: 'phone' },
        { name: 'address' },
        { name: 'license_no' },
        { name: 'license_expiry', type: 'date' },
        { name: 'guarantor_name' },
        { name: 'guarantor_phone', type: 'phone' },
        { name: 'opening_balance', type: 'signed', hint: t('hints.opening') },
        { name: 'blocked', type: 'chips', options: choices(t, 'options.blocked', ['no', 'yes']), when: () => !!customer },
        { name: 'notes', type: 'note' },
      ],
      values: customer
        ? { ...pick(customer, names), blocked: customer.blocked ? 'yes' : 'no' }
        : { [isNumber ? 'phone' : 'name']: search },
      save: v =>
        saveCustomer(
          db,
          {
            ...(pick(v, names) as object),
            id: params.id,
            name: text(v, 'name'),
            opening_balance: num(v, 'opening_balance'),
            blocked: v.blocked === 'yes',
          },
          settings.countryCode,
        ),
      remove: customer ? () => deleteCustomer(db, customer.id) : undefined,
    };
  },

  async partner({ db, t, settings, params }: Context): Promise<FormSpec> {
    const partner = params.id == null ? null : await getPartner(db, params.id);
    return {
      title: t(partner ? 'screens.partnerEdit' : 'screens.partnerNew'),
      fields: [
        { name: 'name', required: true },
        { name: 'phone', type: 'phone' },
        { name: 'whatsapp', type: 'phone', hint: t('hints.whatsapp') },
        { name: 'cnic', type: 'phone' },
        { name: 'address' },
        { name: 'notes', type: 'note' },
      ],
      values: partner ? pick(partner, CONTACT) : { name: params.search ?? '' },
      save: v =>
        savePartner(db, { ...(pick(v, CONTACT) as object), id: params.id, name: text(v, 'name') }, settings.countryCode),
      remove: partner ? () => deletePartner(db, partner.id) : undefined,
    };
  },

  async partnerEntry({ db, t, f, params }: Context): Promise<FormSpec> {
    const partner = await getPartner(db, params.partnerId!);
    return {
      title: t('screens.partnerEntry'),
      fields: [
        { name: 'type', type: 'chips', options: choices(t, 'entry', ['payout', 'adjustment']) },
        {
          name: 'amount', type: 'signed', required: true,
          hint: v => (v.type === 'adjustment' ? t('hints.adjustment') : undefined),
        },
        { ...methodField(t), when: v => v.type === 'payout' },
        { name: 'date', type: 'date', required: true },
        { name: 'notes', type: 'note' },
      ],
      values: { type: 'payout', method: 'cash', date: today(), amount: partner.balance > 0 ? partner.balance : null },
      summary: v => [
        [t('partner.owed'), f.money(partner.balance)],
        [t('booking.remaining'), f.money(round2(partner.balance + (v.type === 'payout' ? -1 : 1) * soft(v, 'amount'))), true],
      ],
      save: v =>
        savePartnerEntry(db, {
          partnerId: partner.id,
          date: text(v, 'date'),
          type: v.type as 'payout' | 'adjustment',
          amount: num(v, 'amount'),
          method: v.method as Method,
          notes: text(v, 'notes'),
        }),
    };
  },

  async booking({ db, t, f, settings, params }: Context): Promise<FormSpec> {
    const [booking, cars, customers, open] = await Promise.all([
      params.id == null ? null : getBooking(db, params.id),
      listCars(db),
      listCustomers(db),
      db.all<{ id: number; car_id: number; status: string; start_at: string; end_at: string }>(
        "SELECT id, car_id, status, start_at, end_at FROM bookings WHERE status IN ('active','reserved')"),
    ]);
    const grace = Number(settings.graceHours) || 0;
    const now = nowMoment();
    const start = `${now.slice(0, 14)}00`;
    const carTerms = (carId: Value): Values => {
      const car = cars.find(c => c.id === carId);
      return car ? { rate: car.daily_rate, km_limit: car.km_limit, extra_km_rate: car.extra_km_rate } : {};
    };
    const freeCars = (v: Values): Option[] => {
      const busy = new Set(open
        .filter(b => b.id !== params.id && isBusy(b, String(v.start_at), String(v.end_at), now))
        .map(b => b.car_id));
      return cars
        .filter(c => c.id === booking?.car_id || (c.status === 'active' && !busy.has(c.id)))
        .map(c => ({ value: c.id, label: `${carName(c)} · ${c.reg_no} · ${f.money(c.daily_rate)}` }));
    };
    const total = (v: Values) =>
      bookingTotal({
        days: soft(v, 'days'), rate: soft(v, 'rate'), driver_rate: soft(v, 'driver_rate'),
        other_charges: soft(v, 'other_charges'), discount: soft(v, 'discount'),
        late_charge: 0, km_charge: 0, fuel_charge: 0, damage_charge: 0, toll_charge: 0,
      });
    const isNew = () => !booking;
    return {
      title: t(booking ? 'screens.bookingEdit' : 'screens.bookingNew'),
      fields: [
        {
          name: 'customer_id', type: 'select', required: true,
          options: customers.filter(c => !c.blocked || c.id === booking?.customer_id).map(c => ({
            value: c.id,
            label: `${c.name} · ${f.phone(c.phone_key, settings.countryCode)}`,
            keywords: [c.phone_key, c.whatsapp_key, c.cnic?.replace(/-/g, '')].filter(Boolean).join(' '),
          })),
          create: { form: 'customer', label: t('booking.newCustomer') },
        },
        { name: 'start_at', type: 'moment', required: true },
        { name: 'end_at', type: 'moment', required: true },
        { name: 'car_id', type: 'select', required: true, options: freeCars, emptyText: t('hints.noCars') },
        { name: 'days', type: 'number', required: true },
        { name: 'rate', type: 'number', required: true },
        { name: 'discount', type: 'number' },
        { name: 'advance', type: 'number', when: isNew },
        { name: 'deposit', type: 'number', when: isNew },
        { ...methodField(t), when: v => isNew() && soft(v, 'advance') + soft(v, 'deposit') > 0 },
        { name: 'destination' },
        { name: 'driver_name' },
        { name: 'driver_rate', type: 'number' },
        { name: 'km_limit', type: 'number', hint: t('hints.kmLimit') },
        { name: 'extra_km_rate', type: 'number', when: v => soft(v, 'km_limit') > 0 },
        { name: 'other_charges', type: 'number' },
        { name: 'notes', type: 'note' },
      ],
      values: booking
        ? pick(booking, [
            'customer_id', 'start_at', 'end_at', 'car_id', 'days', 'rate', 'discount', 'destination', 'driver_name',
            'driver_rate', 'km_limit', 'extra_km_rate', 'other_charges', 'notes',
          ])
        : {
            customer_id: params.customerId ?? null, car_id: params.carId ?? null, start_at: start, end_at: addHours(start, 24),
            days: 1, method: 'cash', ...carTerms(params.carId ?? null),
          },
      derive: (changed, v) => {
        if (changed === 'car_id') {
          return carTerms(v.car_id);
        }
        if (changed === 'start_at' || changed === 'end_at') {
          return { days: countDays(String(v.start_at), String(v.end_at), grace) };
        }
        return {};
      },
      summary: v => [
        [t('common.total'), f.money(total(v)), true],
        [t('booking.balance'), f.money(round2(total(v) - (booking ? booking.paid : soft(v, 'advance'))))],
      ],
      // One transaction: a booking without its advance would be wrong in the ledger.
      save: v =>
        db.transaction(async tx => {
          const saved = await saveBooking(
            tx,
            {
              id: params.id,
              carId: id(v, 'car_id'),
              customerId: id(v, 'customer_id'),
              startAt: text(v, 'start_at'),
              endAt: text(v, 'end_at'),
              days: num(v, 'days'),
              rate: num(v, 'rate'),
              kmLimit: num(v, 'km_limit'),
              extraKmRate: num(v, 'extra_km_rate'),
              driverName: text(v, 'driver_name'),
              driverRate: num(v, 'driver_rate'),
              otherCharges: num(v, 'other_charges'),
              discount: num(v, 'discount'),
              destination: text(v, 'destination'),
              notes: text(v, 'notes'),
            },
            grace,
          );
          if (!booking) {
            for (const [name, type] of [['advance', 'payment'], ['deposit', 'deposit']] as const) {
              if (num(v, name)) {
                await addPayment(tx, {
                  customerId: id(v, 'customer_id')!, bookingId: saved, date: today(), type, amount: num(v, name),
                  method: v.method as Method,
                });
              }
            }
          }
          return saved;
        }),
      next: booking ? undefined : saved => ({ name: 'Booking', params: { id: saved } }),
    };
  },

  async handOver({ db, t, params }: Context): Promise<FormSpec> {
    const booking = await getBooking(db, params.id!);
    const car = await getCar(db, booking.car_id);
    return {
      title: t('screens.handOver'),
      fields: [{ name: 'start_km', type: 'number', required: true }, tank(t, 'fuel_out')],
      values: { start_km: car.odometer, fuel_out: 4 },
      summary: () => [[t('slip.car'), `${carName(car)} · ${car.reg_no}`], [t('booking.customer'), booking.customer_name]],
      save: v => handOver(db, booking.id, { startKm: num(v, 'start_km'), fuelOut: v.fuel_out as number }),
    };
  },

  async returnCar({ db, t, f, settings, params }: Context): Promise<FormSpec> {
    const b: Booking = await getBooking(db, params.id!);
    const grace = Number(settings.graceHours) || 0;
    const suggested = (v: Values) =>
      suggestReturn(b, String(v.returned_at), parseNumber(text(v, 'end_km')), grace);
    const total = (v: Values) =>
      bookingTotal({
        ...b, late_charge: soft(v, 'late_charge'), km_charge: soft(v, 'km_charge'), fuel_charge: soft(v, 'fuel_charge'),
        damage_charge: soft(v, 'damage_charge'), toll_charge: soft(v, 'toll_charge'),
      });
    const hasDeposit = () => b.deposit > 0;
    const values: Values = { returned_at: nowMoment(), fuel_in: b.fuel_out, method: 'cash' };
    values.late_charge = suggested(values).lateCharge || null;
    return {
      title: t('screens.returnCar'),
      fields: [
        {
          name: 'returned_at', type: 'moment', required: true,
          hint: v => (suggested(v).lateDays ? t('hints.lateDays', { n: suggested(v).lateDays }) : undefined),
        },
        {
          name: 'end_km', type: 'number', required: true,
          hint: v => {
            const s = suggested(v);
            return s.extraKm
              ? t('hints.extraKm', { driven: f.number(s.driven), extra: f.number(s.extraKm) })
              : s.driven ? t('hints.driven', { driven: f.number(s.driven) }) : undefined;
          },
        },
        tank(t, 'fuel_in'),
        ...optional(['late_charge', 'km_charge', 'fuel_charge', 'toll_charge', 'damage_charge'], 'number'),
        { name: 'damage_note', type: 'note', when: v => soft(v, 'damage_charge') > 0 },
        { name: 'deposit_used', type: 'number', when: hasDeposit, hint: t('hints.held', { amount: f.money(b.deposit) }) },
        { name: 'deposit_refund', type: 'number', when: hasDeposit },
        { name: 'received', type: 'number' },
        methodField(t),
      ],
      values,
      derive: (changed, v): Values =>
        changed === 'returned_at' || changed === 'end_km'
          ? { late_charge: suggested(v).lateCharge || null, km_charge: suggested(v).kmCharge || null }
          : {},
      summary: v => [
        [t('common.total'), f.money(total(v))],
        [t('booking.paid'), f.money(b.paid)],
        [t('booking.remaining'), f.money(round2(total(v) - b.paid - soft(v, 'received') - soft(v, 'deposit_used'))), true],
      ],
      save: v => {
        if (num(v, 'end_km') == null) {
          throw new AppError('required', { field: 'end_km' });
        }
        return returnCar(db, b.id, {
          returnedAt: text(v, 'returned_at'),
          endKm: num(v, 'end_km'),
          fuelIn: v.fuel_in as number | null,
          lateCharge: num(v, 'late_charge'),
          kmCharge: num(v, 'km_charge'),
          fuelCharge: num(v, 'fuel_charge'),
          damageCharge: num(v, 'damage_charge'),
          tollCharge: num(v, 'toll_charge'),
          damageNote: text(v, 'damage_note'),
          received: num(v, 'received'),
          method: v.method as Method,
          depositUsed: num(v, 'deposit_used'),
          depositRefunded: num(v, 'deposit_refund'),
        });
      },
    };
  },

  async payment({ db, t, f, params }: Context): Promise<FormSpec> {
    const booking = params.bookingId == null ? null : await getBooking(db, params.bookingId);
    const customer = await getCustomer(db, booking?.customer_id ?? params.customerId!);
    const balance = booking ? round2(booking.total - booking.paid) : customer.balance;
    const suggest = (type: Value) =>
      type === 'payment' ? Math.max(balance, 0) || null
      : type === 'refund' ? Math.max(-balance, 0) || null
      : type === 'deposit' ? null
      : booking?.deposit || null;
    const types: PaymentType[] = booking
      ? PAYMENT_TYPES.filter(type => booking.deposit > 0 || (type !== 'deposit_refund' && type !== 'deposit_used'))
      : ['payment', 'refund'];
    return {
      title: t('screens.payment'),
      fields: [
        { name: 'type', type: 'chips', options: choices(t, 'entry', types) },
        { name: 'amount', type: 'number', required: true },
        { ...methodField(t), when: v => v.type !== 'deposit_used' },
        { name: 'date', type: 'date', required: true },
        { name: 'notes', type: 'note' },
      ],
      values: { type: 'payment', amount: suggest('payment'), method: 'cash', date: today() },
      derive: (changed, v): Values => (changed === 'type' ? { amount: suggest(v.type) } : {}),
      summary: v => {
        const sign = v.type === 'refund' ? 1 : v.type === 'payment' || v.type === 'deposit_used' ? -1 : 0;
        return [
          [t('booking.balance'), f.money(balance)],
          [t('booking.remaining'), f.money(round2(balance + sign * soft(v, 'amount'))), true],
          ...(booking?.deposit ? [[t('booking.depositHeld'), f.money(booking.deposit)] as [string, string]] : []),
        ];
      },
      save: v =>
        addPayment(db, {
          customerId: customer.id,
          bookingId: booking?.id,
          date: text(v, 'date'),
          type: v.type as PaymentType,
          amount: num(v, 'amount'),
          method: v.method as Method,
          notes: text(v, 'notes'),
        }),
    };
  },

  async expense({ db, t, params }: Context): Promise<FormSpec> {
    const expense = params.id == null ? null : await getExpense(db, params.id);
    const cars = await listCars(db);
    return {
      title: t(expense ? 'screens.expenseEdit' : 'screens.expenseNew'),
      fields: [
        {
          name: 'car_id', type: 'select', hint: t('hints.noCar'),
          options: cars.map(c => ({ value: c.id, label: `${carName(c)} · ${c.reg_no}` })),
        },
        { name: 'category', type: 'select', required: true, options: choices(t, 'category', EXPENSE_CATEGORIES) },
        { name: 'amount', type: 'number', required: true },
        methodField(t),
        { name: 'date', type: 'date', required: true },
        { name: 'vendor' },
        { name: 'notes', type: 'note' },
      ],
      values: expense
        ? pick(expense, ['car_id', 'category', 'amount', 'method', 'date', 'vendor', 'notes'])
        : { car_id: params.carId ?? null, method: 'cash', date: today() },
      save: v =>
        saveExpense(db, {
          id: params.id,
          date: text(v, 'date'),
          carId: id(v, 'car_id'),
          category: v.category as ExpenseCategory | null,
          amount: num(v, 'amount'),
          method: v.method as Method,
          vendor: text(v, 'vendor'),
          notes: text(v, 'notes'),
        }),
      remove: expense ? () => deleteExpense(db, expense.id) : undefined,
    };
  },

  async cash({ db, t }: Context): Promise<FormSpec> {
    return {
      title: t('screens.cashNew'),
      fields: [
        { name: 'type', type: 'chips', options: choices(t, 'entry', CASH_TYPES) },
        { name: 'amount', type: 'number', required: true },
        methodField(t),
        { name: 'date', type: 'date', required: true },
        { name: 'notes', type: 'note' },
      ],
      values: { type: 'capital', method: 'cash', date: today() },
      save: v =>
        saveCashEntry(db, {
          date: text(v, 'date'),
          type: v.type as CashType,
          amount: num(v, 'amount'),
          method: v.method as Method,
          notes: text(v, 'notes'),
        }),
    };
  },

  async settings({ db, t, settings }: Context): Promise<FormSpec> {
    const names = ['businessName', 'businessPhone', 'businessAddress', 'currency', 'countryCode', 'graceHours', 'slipTerms'];
    return {
      title: t('settings.business'),
      fields: [
        { name: 'businessName' },
        { name: 'businessPhone', type: 'phone' },
        { name: 'businessAddress' },
        { name: 'slipTerms', type: 'note', hint: t('settings.termsHint') },
        { name: 'currency' },
        { name: 'countryCode', type: 'number' },
        { name: 'graceHours', type: 'number' },
      ],
      values: pick(settings, names),
      save: async v => {
        const grace = num(v, 'graceHours') ?? 0;
        if (grace < 0 || grace > 23) {
          throw new AppError('outOfRange', { field: 'graceHours', min: 0, max: 23 });
        }
        await saveSettings(db, {
          ...(Object.fromEntries(names.map(n => [n, text(v, n)])) as Partial<Settings>),
          countryCode: text(v, 'countryCode').replace(/\D/g, '') || '92',
          graceHours: String(grace),
        });
      },
    };
  },
} satisfies Record<string, (context: Context) => Promise<FormSpec>>;

export type FormName =
  | 'car' | 'customer' | 'partner' | 'partnerEntry' | 'booking' | 'handOver' | 'returnCar' | 'payment'
  | 'expense' | 'cash' | 'settings';
export const loadForm = (name: FormName, context: Context): Promise<FormSpec> => FORMS[name](context);
