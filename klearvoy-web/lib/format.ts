/**
 * 展示层数字格式化。
 *
 * 只用于"给访客看的数字"（产品计数等）。用 Intl 按当前语言出格式（千位分隔符随语言变化），
 * 而不是在文案里硬拼数字——否则 10 种语言会各自看到同一种不地道的写法。
 */

const formatterCache = new Map<string, Intl.NumberFormat>();

function formatterFor(lang: string): Intl.NumberFormat {
  let formatter = formatterCache.get(lang);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(lang);
    } catch {
      // 非法语言标签在个别运行时会抛错：退回默认区域，不能让页面崩掉。
      formatter = new Intl.NumberFormat();
    }
    formatterCache.set(lang, formatter);
  }
  return formatter;
}

/** 1234 → 依语言输出 "1,234" / "1 234" 等。 */
export function formatCount(value: number, lang: string): string {
  if (!Number.isFinite(value)) return '0';
  return formatterFor(lang).format(value);
}
