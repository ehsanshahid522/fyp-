import { normalizePhoneNumber } from '../phoneNumber';

describe('normalizePhoneNumber utility', () => {
  test('normalizes standard Pakistani local mobile numbers starting with 03', () => {
    expect(normalizePhoneNumber('03001234567')).toBe('+923001234567');
    expect(normalizePhoneNumber('03459876543')).toBe('+923459876543');
    expect(normalizePhoneNumber('03120000000')).toBe('+923120000000');
  });

  test('normalizes Pakistani numbers starting with 3 (without leading 0)', () => {
    expect(normalizePhoneNumber('3001234567')).toBe('+923001234567');
    expect(normalizePhoneNumber('3331122334')).toBe('+923331122334');
  });

  test('normalizes Pakistani numbers starting with 92 (without + sign)', () => {
    expect(normalizePhoneNumber('923001234567')).toBe('+923001234567');
  });

  test('normalizes Pakistani numbers starting with 0092 (international prefix)', () => {
    expect(normalizePhoneNumber('00923001234567')).toBe('+923001234567');
  });

  test('preserves already normalized international E.164 numbers', () => {
    expect(normalizePhoneNumber('+923001234567')).toBe('+923001234567');
    expect(normalizePhoneNumber('+14155552671')).toBe('+14155552671');
    expect(normalizePhoneNumber('+447911123456')).toBe('+447911123456');
  });

  test('strips whitespace, dashes, and parentheses formatting', () => {
    expect(normalizePhoneNumber(' 0300-123 4567 ')).toBe('+923001234567');
    expect(normalizePhoneNumber('+92 (300) 123-4567')).toBe('+923001234567');
    expect(normalizePhoneNumber('0092-(345)-987 6543')).toBe('+923459876543');
  });

  test('returns null for invalid, incomplete, or non-phone inputs', () => {
    expect(normalizePhoneNumber('')).toBeNull();
    expect(normalizePhoneNumber(null)).toBeNull();
    expect(normalizePhoneNumber(undefined)).toBeNull();
    expect(normalizePhoneNumber('12345')).toBeNull(); // too short
    expect(normalizePhoneNumber('abcdefghijk')).toBeNull(); // letters
    expect(normalizePhoneNumber('0300-INVALID')).toBeNull();
    expect(normalizePhoneNumber('+0123456789')).toBeNull(); // country code cannot start with 0
  });
});
