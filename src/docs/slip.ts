import { bookingNo, type Booking } from '../features/bookings';
import type { Payment } from '../features/payments';
import { dateOf } from '../utils/dates';
import { round2 } from '../utils/numbers';
import type { DocContext } from './context';

export interface SlipLine {
  label: string;
  value: string;
  strong?: boolean;
}

/** One slip, ready to be shown, printed or sent as text. */
export interface Slip {
  fileName: string;
  business: string;
  contact: string[];
  title: string;
  number: string;
  sections: SlipLine[][];
  /** The figure that matters, printed large. */
  highlight: SlipLine;
  terms: string[];
  signatures: string[];
  thanks: string;
}

type Item = [label: string, value: string | null | undefined | false, strong?: boolean];
const lines = (items: Item[]): SlipLine[] =>
  items.flatMap(([label, value, strong]) => (value ? [{ label, value, strong }] : []));

const header = ({ t, f, settings }: DocContext) => ({
  business: settings.businessName || t('appName'),
  contact: [settings.businessAddress, settings.businessPhone && f.ltr(settings.businessPhone)]
    .filter(Boolean),
  thanks: t('slip.thanks'),
});

const people = (b: Booking, { t, f, settings }: DocContext): Item[] => [
  [t('booking.customer'), b.customer_name],
  [t('slip.phone'), f.phone(b.phone_key, settings.countryCode)],
  [t('fields.cnic'), b.cnic && f.ltr(b.cnic)],
  [t('slip.car'), `${b.make} ${b.model}`],
  [t('fields.reg_no'), f.ltr(b.reg_no)],
];

/** The booking slip, or the final bill once the car is back. */
export function bookingSlip(b: Booking, ctx: DocContext): Slip {
  const { t, f, settings } = ctx;
  const closed = b.status === 'returned';
  const money = (value: number) => value !== 0 && f.money(value);
  const balance = round2(b.total - b.paid);
  const number = bookingNo(b.id);
  return {
    ...header(ctx),
    fileName: `${closed ? 'bill' : 'booking'}-${number}.pdf`,
    title: closed ? t('slip.final') : t('slip.booking'),
    number: f.ltr(number),
    sections: [
      lines([[t('slip.date'), f.date(dateOf(b.returned_at ?? b.created_at))], ...people(b, ctx)]),
      lines([
        [t('slip.from'), f.moment(b.start_at)],
        [t('slip.to'), f.moment(b.end_at)],
        [t('slip.returned'), b.returned_at && f.moment(b.returned_at)],
        [t('slip.days'), f.number(b.days)],
        [t('fields.destination'), b.destination],
        [t('fields.driver_name'), b.driver_name],
        [t('slip.kmLimit'), b.km_limit != null && f.number(b.km_limit)],
        [t('fields.extra_km_rate'), !!b.km_limit && money(b.extra_km_rate)],
        [t('slip.kmOut'), b.start_km != null && f.number(b.start_km)],
        [t('slip.kmIn'), b.end_km != null && f.number(b.end_km)],
        [t('slip.driven'), b.end_km != null && f.number(b.end_km - (b.start_km ?? 0))],
        [t('fields.fuel_out'), b.fuel_out != null && t(`options.tank.${b.fuel_out}`)],
        [t('fields.fuel_in'), b.fuel_in != null && t(`options.tank.${b.fuel_in}`)],
      ]),
      lines([
        ...billItems(b, ctx),
        [t('common.total'), f.money(b.total), true],
        [t('booking.paid'), f.money(b.paid)],
        [t('booking.depositHeld'), money(b.deposit)],
      ]),
    ],
    highlight:
      balance < 0
        ? { label: t('booking.credit'), value: f.money(-balance) }
        : { label: t('booking.due'), value: f.money(balance) },
    terms: settings.slipTerms.split('\n').map(s => s.trim()).filter(Boolean),
    signatures: [t('slip.customerSign'), t('slip.ownerSign')],
  };
}

/** The charges that make up a bill. Screens show the same lines as the slip. */
export function billItems(b: Booking, { t, f }: Pick<DocContext, 't' | 'f'>): Item[] {
  const money = (value: number) => value !== 0 && f.money(value);
  const each = (rate: number) => ({ days: f.number(b.days), rate: f.number(rate) });
  return [
    [t('booking.rent', each(b.rate)), f.money(round2(b.days * b.rate))],
    [t('booking.driver', each(b.driver_rate)), money(round2(b.days * b.driver_rate))],
    [t('fields.other_charges'), money(b.other_charges)],
    [t('fields.late_charge'), money(b.late_charge)],
    [t('fields.km_charge'), money(b.km_charge)],
    [t('fields.fuel_charge'), money(b.fuel_charge)],
    [t('fields.damage_charge'), money(b.damage_charge)],
    [t('fields.toll_charge'), money(b.toll_charge)],
    [t('fields.discount'), money(-b.discount)],
  ];
}

/** A receipt for one payment on a booking. */
export function receiptSlip(b: Booking, payment: Payment, ctx: DocContext): Slip {
  const { t, f } = ctx;
  return {
    ...header(ctx),
    fileName: `receipt-${payment.id}.pdf`,
    title: t('slip.receipt'),
    number: f.ltr(`R-${String(payment.id).padStart(4, '0')}`),
    sections: [
      lines([
        [t('slip.date'), f.date(payment.date)],
        [t('booking.number'), f.ltr(bookingNo(b.id))],
        ...people(b, ctx),
      ]),
      lines([
        [t('fields.type'), t(`entry.${payment.type}`)],
        [t('fields.method'), payment.type !== 'deposit_used' && t(`method.${payment.method}`)],
        [t('fields.notes'), payment.notes],
        [t('common.total'), f.money(b.total)],
        [t('booking.balance'), f.money(round2(b.total - b.paid))],
      ]),
    ],
    highlight: { label: t('fields.amount'), value: f.money(payment.amount) },
    terms: [],
    signatures: [t('slip.ownerSign')],
  };
}

/** The slip as a chat message. `bold` marks text the way WhatsApp does. */
export function slipText(slip: Slip, bold = true): string {
  const strong = (text: string) => (bold ? `*${text}*` : text);
  const row = (line: SlipLine) => `${line.label}: ${line.strong ? strong(line.value) : line.value}`;
  return [
    [strong(slip.business), ...slip.contact].join('\n'),
    strong(`${slip.title} ${slip.number}`),
    ...slip.sections.map(section => section.map(row).join('\n')),
    strong(row(slip.highlight)),
    slip.terms.map(term => `• ${term}`).join('\n'),
    slip.thanks,
  ]
    .filter(Boolean)
    .join('\n\n');
}
