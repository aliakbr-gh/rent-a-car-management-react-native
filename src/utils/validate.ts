import { AppError } from './errors';
import { isValidDate, isValidMoment } from './dates';

export function requireText(value: string | null | undefined, field: string): string {
  const text = (value ?? '').trim();
  if (!text) {
    throw new AppError('required', { field });
  }
  return text;
}

export const optionalText = (value: string | null | undefined): string | null =>
  (value ?? '').trim() || null;

export function requireDate(value: string | null | undefined, field = 'date'): string {
  if (!value) {
    throw new AppError('required', { field });
  }
  if (!isValidDate(value)) {
    throw new AppError('invalidDate', { field });
  }
  return value;
}

export const optionalDate = (value: string | null | undefined, field = 'date'): string | null =>
  value ? requireDate(value, field) : null;

export function requirePositive(value: number | null | undefined, field: string): number {
  if (value == null || !Number.isFinite(value) || value <= 0) {
    throw new AppError('mustBePositive', { field });
  }
  return value;
}

/** Missing counts as 0; negative or unreadable is refused. */
export function nonNegative(value: number | null | undefined, field: string): number {
  const n = value ?? 0;
  if (!Number.isFinite(n) || n < 0) {
    throw new AppError('mustNotBeNegative', { field });
  }
  return n;
}

export function requireRange(
  value: number | null | undefined,
  min: number,
  max: number,
  field: string,
): number | null {
  if (value == null) {
    return null;
  }
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new AppError('outOfRange', { field, min, max });
  }
  return value;
}

export function requireMoment(value: string | null | undefined, field: string): string {
  if (!value) {
    throw new AppError('required', { field });
  }
  if (!isValidMoment(value)) {
    throw new AppError('invalidDate', { field });
  }
  return value;
}
