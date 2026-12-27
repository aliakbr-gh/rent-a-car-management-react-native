import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { en } from '../src/i18n/en';
import { createFormatter, translator } from '../src/i18n/format';
import { ur } from '../src/i18n/ur';
import { AppError } from '../src/utils/errors';

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.assign({}, ...Object.entries(tree).map(([k, v]) =>
    typeof v === 'string' ? { [prefix + k]: v } : flatten(v, `${prefix}${k}.`)));
const [english, urdu] = [flatten(en), flatten(ur)];
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(f =>
    f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []);
const source = files('src').filter(f => !f.includes('i18n/')).map(f => readFileSync(f, 'utf8')).join('\n');

it('has the same keys and the same placeholders in both languages', () => {
  expect(Object.keys(urdu).sort()).toEqual(Object.keys(english).sort());
  const holes = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort();
  for (const key of Object.keys(english)) {
    expect([key, holes(urdu[key])]).toEqual([key, holes(english[key])]);
  }
});

it('leaves nothing untranslated', () => {
  const same = Object.keys(english).filter(k => english[k] === urdu[k]);
  expect(same.sort()).toEqual(['language.en', 'language.ur']);
});

it('defines every key the code asks for', () => {
  const used = [...source.matchAll(/\bt\(\s*'([\w.]+)'/g)].map(m => m[1]);
  expect([...new Set(used)].filter(k => !(k in english))).toEqual([]);
});

it('explains every error the code can raise, naming real fields', () => {
  const codes = [...source.matchAll(/new AppError\(\s*'(\w+)'/g)].map(m => `errors.${m[1]}`);
  const fields = [...source.matchAll(/field: '(\w+)'/g)].map(m => `fields.${m[1]}`);
  const checks = [...source.matchAll(
    /(?:requireText|requireDate|optionalDate|requirePositive|nonNegative|requireRange|requireMoment|readPhone)\([^;{]*?'(\w+)'\)/g,
  )].map(m => `fields.${m[1]}`);
  expect(codes.length).toBeGreaterThan(30);
  expect([...new Set([...codes, ...fields, ...checks])].filter(k => !(k in english))).toEqual([]);
});

describe('formatting', () => {
  const f = createFormatter(translator('en'), 'en', 'Rs');
  const u = createFormatter(translator('ur'), 'ur', 'Rs');

  it('writes money, dates and times', () => {
    expect([f.money(1234.5), f.money(-1500), f.percent(33.333)]).toEqual(['Rs 1,234.5', '-Rs 1,500', '33.3%']);
    expect(['00:05', '12:00', '23:59'].map(f.time)).toEqual(['12:05 AM', '12:00 PM', '11:59 PM']);
    expect(f.moment('2026-12-07T09:30')).toBe('7 Dec 2026, 9:30 AM');
    expect(u.date('2026-12-07')).toBe('\u20677 دسمبر 2026\u2069');
    // The whole range is one right-to-left run, so the start date is read first.
    expect(u.range('2026-12-07T09:30', '2026-12-09T09:30')).toMatch(/^\u2067\u20677 .* – \u20679 .*\u2069\u2069$/);
    expect(u.money(-5)).toBe('\u2066-Rs 5\u2069');
  });
  it('names the field in errors and hides unexpected ones', () => {
    expect(f.error(new AppError('required', { field: 'name' }))).toBe('Name is required.');
    expect(u.error(new AppError('required', { field: 'name' }))).toBe('نام لازمی ہے۔');
    expect(f.error(new Error('SQLITE_BUSY'))).toBe(en.errors.unknown);
  });
});
