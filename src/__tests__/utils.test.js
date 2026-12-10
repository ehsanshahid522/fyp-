import { normalizePhoneNumber } from '../utils/phoneNumber';

describe('normalizePhoneNumber', () => {
  test('normalizes Pakistani 03 format', () => {
    expect(normalizePhoneNumber('03001234567')).toBe('+923001234567');
  });

  test('normalizes Pakistani 3 format', () => {
    expect(normalizePhoneNumber('3001234567')).toBe('+923001234567');
  });

  test('normalizes 92 format', () => {
    expect(normalizePhoneNumber('923001234567')).toBe('+923001234567');
  });

  test('preserves valid international format', () => {
    expect(normalizePhoneNumber('+447911123456')).toBe('+447911123456');
  });

  test('normalizes international 00 format', () => {
    expect(normalizePhoneNumber('00447911123456')).toBe('+447911123456');
  });

  test('removes formatting characters', () => {
    expect(normalizePhoneNumber('+92 (300) 123-4567')).toBe('+923001234567');
  });

  test('rejects missing and malformed phone values', () => {
    expect(normalizePhoneNumber()).toBeNull();
    expect(normalizePhoneNumber('abc')).toBeNull();
    expect(normalizePhoneNumber('123')).toBeNull();
  });
});
