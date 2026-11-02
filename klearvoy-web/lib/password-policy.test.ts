import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MAX_UTF8_BYTES,
  passwordExceedsBcryptLimit,
  utf8ByteLength,
} from './password-policy';

describe('password-policy', () => {
  it('72 个 ASCII 字节不超限，73 个超限', () => {
    expect(utf8ByteLength('a'.repeat(72))).toBe(PASSWORD_MAX_UTF8_BYTES);
    expect(passwordExceedsBcryptLimit('a'.repeat(72))).toBe(false);
    expect(passwordExceedsBcryptLimit('a'.repeat(73))).toBe(true);
  });

  it('24 个汉字恰好 72 字节，25 个超限', () => {
    expect(utf8ByteLength('密')).toBe(3);
    expect(passwordExceedsBcryptLimit('密'.repeat(24))).toBe(false);
    expect(passwordExceedsBcryptLimit('密'.repeat(25))).toBe(true);
  });
});
