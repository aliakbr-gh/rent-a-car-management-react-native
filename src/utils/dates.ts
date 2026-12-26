/** Dates are plain `YYYY-MM-DD` strings in local time, so they sort and compare as text. */
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const today = (): string => toISO(new Date());

function toUTC(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

const fromUTC = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const ms = toUTC(value);
  return !Number.isNaN(ms) && fromUTC(ms) === value;
}

export const addDays = (iso: string, days: number): string =>
  fromUTC(toUTC(iso) + days * DAY_MS);

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((toUTC(to) - toUTC(from)) / DAY_MS);

export const monthOf = (iso: string): string => iso.slice(0, 7);

export function addMonths(month: string, count: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export const monthRange = (month: string): { from: string; to: string } => ({
  from: `${month}-01`,
  to: `${month}-${pad(daysInMonth(month))}`,
});

/** 0 = Sunday. */
export const weekday = (iso: string): number => new Date(toUTC(iso)).getUTCDay();

/** Moments are `YYYY-MM-DDTHH:MM` in local time. They also sort and compare as text. */
export const toMoment = (date: Date): string =>
  `${toISO(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

export const nowMoment = (): string => toMoment(new Date());
export const dateOf = (moment: string): string => moment.slice(0, 10);
export const timeOf = (moment: string): string => moment.slice(11, 16);

const momentToUTC = (moment: string): number => {
  const [h, min] = timeOf(moment).split(':').map(Number);
  return toUTC(dateOf(moment)) + (h * 60 + min) * 60_000;
};

export const isValidMoment = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(value) &&
  isValidDate(value.slice(0, 10));

export const hoursBetween = (from: string, to: string): number =>
  (momentToUTC(to) - momentToUTC(from)) / 3_600_000;

export const addHours = (moment: string, hours: number): string =>
  new Date(momentToUTC(moment) + hours * 3_600_000).toISOString().slice(0, 16);
