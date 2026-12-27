import type { Language, Translate } from './index';
import { i18n } from './index';
import { dateOf, timeOf } from '../utils/dates';
import { AppError } from '../utils/errors';
import { formatNumber } from '../utils/numbers';
import { localPhone } from '../utils/phone';

export const translator = (language: Language) =>
  i18n.getFixedT(language) as unknown as Translate;

/** Everything that turns stored values into text for the current language. */
export function createFormatter(t: Translate, language: Language, currency: string) {
  // Isolates a left-to-right run, so "-1,500" keeps its sign in front inside Urdu text.
  const ltr = (text: string) => (language === 'ur' ? `\u2066${text}\u2069` : text);
  // Isolates a right-to-left run: beside an English name, a date's day would join the name.
  const rtl = (text: string) => (language === 'ur' ? `\u2067${text}\u2069` : text);
  const plainDate = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return `${d} ${t(`months.${m}`)} ${y}`;
  };
  const time = (hhmm: string) => {
    const [h, min] = hhmm.split(':');
    const hour = Number(h);
    return `${ltr(`${hour % 12 || 12}:${min}`)} ${t(hour < 12 ? 'common.am' : 'common.pm')}`;
  };
  const moment = (value: string) =>
    rtl(`${plainDate(dateOf(value))}${language === 'ur' ? '،' : ','} ${time(timeOf(value))}`);
  return {
    ltr,
    number: (value: number, decimals = 2) => ltr(formatNumber(value, decimals)),
    money: (value: number) =>
      ltr(`${value < 0 ? '-' : ''}${currency} ${formatNumber(Math.abs(value))}`.trim()),
    percent: (value: number) => ltr(`${formatNumber(value, 1)}%`),
    phone: (key: string | null, countryCode: string) =>
      key ? ltr(localPhone(key, countryCode)) : '',
    date: (iso: string) => rtl(plainDate(iso)),
    time,
    moment,
    /** Isolated as a whole too: Android would lay two isolates out left to right, end date first. */
    range: (from: string, to: string) => rtl(`${moment(from)} – ${moment(to)}`),
    month: (month: string) => {
      const [y, m] = month.split('-').map(Number);
      return `${t(`months.${m}`)} ${y}`;
    },
    error: (error: unknown) => {
      if (!(error instanceof AppError)) {
        return t('errors.unknown');
      }
      const params = { ...error.params };
      if (typeof params.field === 'string') {
        params.field = t(`fields.${params.field}`);
      }
      return t(`errors.${error.code}`, params);
    },
  };
}
export type Formatter = ReturnType<typeof createFormatter>;
