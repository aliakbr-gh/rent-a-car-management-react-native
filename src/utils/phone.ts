const latinDigits = (text: string): string =>
  text
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '');

/**
 * The same number however it was typed: 0300-1234567, +92 300 1234567 and 00923001234567
 * all give 923001234567. Null when there are too few or too many digits to be a number.
 */
export function phoneKey(input: string | null | undefined, countryCode = '92'): string | null {
  const text = (input ?? '').trim();
  let digits = latinDigits(text);
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (!text.startsWith('+')) {
    if (digits.startsWith('0')) {
      digits = countryCode + digits.slice(1);
    } else if (!(digits.startsWith(countryCode) && digits.length > 10)) {
      digits = countryCode + digits;
    }
  }
  return digits.length >= 9 + countryCode.length - 1 && digits.length <= 15 ? digits : null;
}

/**
 * What to look for inside stored keys while a number is still being typed. The leading zero
 * goes, because keys hold the country code in its place.
 */
export function phoneSearch(input: string): string {
  const digits = latinDigits(input);
  return digits.startsWith('00') ? digits.slice(2) : digits.replace(/^0/, '');
}

/** 923001234567 → 0300 1234567, the way numbers are written locally. */
export function localPhone(key: string, countryCode = '92'): string {
  if (!key.startsWith(countryCode)) {
    return `+${key}`;
  }
  const rest = `0${key.slice(countryCode.length)}`;
  return `${rest.slice(0, 4)} ${rest.slice(4)}`;
}

export const cnicDigits = latinDigits;

/** 3520212345671 → 35202-1234567-1; anything else is kept as typed. */
export function formatCnic(input: string): string {
  const d = latinDigits(input);
  return d.length === 13 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d[12]}` : input.trim();
}
