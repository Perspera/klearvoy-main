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

/**
 * 站内语言代码 → BCP-47 区域标签。
 *
 * 不直接拿 `en`/`zh` 当区域标签用：`zh` 只表示"中文"，取不到 `zh-CN` 的书写习惯；
 * 其余 8 种语言此前更是**一律按 en-US 输出**（俄语页面显示 "April 20, 2026"）。
 */
const LANG_TAGS: Record<string, string> = {
  en: 'en-US',
  zh: 'zh-CN',
  ru: 'ru-RU',
  es: 'es-ES',
  // 此前是 pt-PT，但语言切换器给葡萄牙语配的是**巴西国旗**（FlagBR）。
  // 本表其余各项都是"国旗区域 == 区域标签"（es→es-ES、sr→sr-RS），只有这项不一致，
  // 结果是巴西访客看到葡萄牙的日期写法。按内部一致性取 pt-BR。
  // 若目标市场其实是葡萄牙，应改的是那面国旗，不是这里。
  pt: 'pt-BR',
  ar: 'ar',
  he: 'he-IL',
  pl: 'pl-PL',
  sr: 'sr-RS',
  uk: 'uk-UA',
};

const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();

function dateFormatterFor(lang: string): Intl.DateTimeFormat {
  let formatter = dateFormatterCache.get(lang);
  if (!formatter) {
    const tag = LANG_TAGS[lang] ?? lang;
    try {
      formatter = new Intl.DateTimeFormat(tag, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        // 固定 UTC：见 formatDate 的说明
        timeZone: 'UTC',
      });
    } catch {
      // 非法语言标签在个别运行时会抛错：退回默认区域，不能让页面崩掉。
      formatter = new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      });
    }
    dateFormatterCache.set(lang, formatter);
  }
  return formatter;
}

/**
 * 从后端时间串里取出日期部分（`YYYY-MM-DD`）。
 *
 * 后端 `LocalDateTime` **不带时区**（如 "2026-04-19T20:00:00"），它表达的是"公司所在时区的墙上时间"。
 * 直接 `new Date(iso)` 会被 JS 按**本地时区**解释：服务端（通常 UTC）与访客浏览器（如 UTC+8）
 * 会把同一条新闻算成相差一天的两个日期 —— 页面一旦服务端渲染，这就是 hydration mismatch
 * 加"日期显示漂移"。所以这里只取日期部分，交给 formatDate 按 UTC 解释。
 */
export function isoDatePart(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  return match ? match[0] : null;
}

/** 后端时间串 → 按当前语言本地化的年月日；无法解析时返回空串（不抛异常）。 */
export function formatDate(value: string | null | undefined, lang: string): string {
  const part = isoDatePart(value);
  if (!part) return '';
  const date = new Date(`${part}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return dateFormatterFor(lang).format(date);
}
