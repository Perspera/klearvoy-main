/**
 * 口令长度与 BCrypt 的 72 字节上限。
 *
 * 字符数和 UTF-8 字节数不是一回事：72 个 ASCII 字符恰好 72 字节，可以通过；
 * 大约 25 个汉字就是 75 字节，字符数仍不到 72，但编码器会拒绝。
 * 注册表单和管理员重置都用这里，避免两边各写一个会漂移的数字。
 */
export const PASSWORD_MIN_CHARS = 12;
export const PASSWORD_MAX_CHARS = 72;
export const PASSWORD_MAX_UTF8_BYTES = 72;

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** 超过 BCrypt 能接受的字节数。空串不算超限，最短长度另判。 */
export function passwordExceedsBcryptLimit(value: string): boolean {
  return utf8ByteLength(value) > PASSWORD_MAX_UTF8_BYTES;
}
