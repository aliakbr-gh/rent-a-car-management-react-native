import { addHours, hoursBetween, isValidMoment, monthRange, toMoment } from '../src/utils/dates';
import { formatNumber, parseNumber, round2 } from '../src/utils/numbers';
import { formatCnic, localPhone, phoneKey, phoneSearch } from '../src/utils/phone';
import { requireMoment, requirePositive, requireText } from '../src/utils/validate';

describe('phone numbers', () => {
  it('gives one key however the number is typed', () => {
    for (const typed of ['0300-1234567', '+92 300 1234567', '00923001234567', '923001234567',
      '3001234567', '(0300) 123 4567', '۰۳۰۰۱۲۳۴۵۶۷']) {
      expect([typed, phoneKey(typed)]).toEqual([typed, '923001234567']);
    }
  });
  it('keeps foreign numbers and refuses fragments', () => {
    expect(phoneKey('+44 7700 900123')).toBe('447700900123');
    expect([phoneKey(''), phoneKey(null), phoneKey('0300'), phoneKey('+1234567890123456')])
      .toEqual([null, null, null, null]);
  });
  it('searches with a partly typed number', () => {
    expect('923001234567').toContain(phoneSearch('0300-12'));
    expect('923001234567').toContain(phoneSearch('+92 300'));
    expect('923001234567').toContain(phoneSearch('4567'));
  });
  it('writes numbers and CNICs the local way', () => {
    expect(localPhone('923001234567')).toBe('0300 1234567');
    expect(localPhone('447700900123')).toBe('+447700900123');
    expect(formatCnic('3520212345671')).toBe('35202-1234567-1');
    expect(formatCnic('AB123')).toBe('AB123');
  });
});

describe('moments', () => {
  it('counts hours across days, months and years', () => {
    expect(hoursBetween('2026-12-31T22:00', '2027-01-01T01:30')).toBe(3.5);
    expect(addHours('2026-02-28T20:00', 6)).toBe('2026-03-01T02:00');
  });
  it('accepts only real moments', () => {
    expect(isValidMoment(toMoment(new Date()))).toBe(true);
    for (const bad of ['2026-02-30T10:00', '2026-01-01T24:00', '2026-01-01 10:00', '2026-01-01']) {
      expect(isValidMoment(bad)).toBe(false);
    }
  });
  it('knows month ends', () => {
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('numbers', () => {
  it('rounds money without binary drift', () => {
    expect([round2(1.005), round2(-2.675), round2(0.1 + 0.2)]).toEqual([1.01, -2.68, 0.3]);
  });
  it('reads typed numbers, including Urdu digits', () => {
    expect([parseNumber('12,500'), parseNumber('۱۲۵۰'), parseNumber('abc'), parseNumber('')])
      .toEqual([12500, 1250, null, null]);
  });
  it('writes thousands separators', () => {
    expect([formatNumber(1234567.5), formatNumber(-0.001)]).toEqual(['1,234,567.5', '0']);
  });
});

it('names the field that failed', () => {
  expect(() => requireText('  ', 'name')).toThrow(
    expect.objectContaining({ code: 'required', params: { field: 'name' } }));
  expect(() => requirePositive(0, 'amount')).toThrow('mustBePositive');
  expect(() => requireMoment('2026-13-01T10:00', 'start_at')).toThrow('invalidDate');
});
