import { describe, expect, it } from 'vitest';
import { formatCount, formatDate, isoDatePart } from './format';
import { SUPPORTED_LANGS } from './lang';

/**
 * 展示层格式化（本轮新增日期）。
 *
 * 守的是本轮修掉的一条真实缺陷与一条**新引入的风险**：
 * 1. 旧实现 `new Date(d).toLocaleDateString(isZh ? 'zh-CN' : 'en-US')` —— 其余 8 种语言
 *    一律看到 en-US 的月份写法（俄语页面显示 "April 20, 2026"）。
 * 2. 后端 `LocalDateTime` **不带时区**，直接 `new Date(iso)` 会按本地时区解释：
 *    页面改成服务端渲染后，服务端（UTC）与访客浏览器（如 UTC+8）会把同一条新闻算成
 *    相差一天的两个日期 —— 既是 hydration mismatch，也是"日期显示漂移"。
 */

describe('isoDatePart', () => {
  it('取出日期部分，忽略时间', () => {
    expect(isoDatePart('2026-04-19T23:30:00')).toBe('2026-04-19');
    expect(isoDatePart('2026-04-19')).toBe('2026-04-19');
    expect(isoDatePart('  2026-04-19T00:00:00  ')).toBe('2026-04-19');
  });

  it('缺失或非法返回 null（不抛异常）', () => {
    expect(isoDatePart(null)).toBeNull();
    expect(isoDatePart(undefined)).toBeNull();
    expect(isoDatePart('')).toBeNull();
    expect(isoDatePart('not-a-date')).toBeNull();
    expect(isoDatePart('19/04/2026')).toBeNull();
  });
});

describe('formatDate（按语言本地化 + 不随时区漂移）', () => {
  it('10 种语言都产出非空结果', () => {
    for (const lang of SUPPORTED_LANGS) {
      const value = formatDate('2026-04-19T10:00:00', lang);
      expect(value, lang).toBeTypeOf('string');
      expect(value.length, lang).toBeGreaterThan(0);
      // 任何语言下都不应该出现"未解析"的原始串
      expect(value, lang).not.toContain('T10:00:00');
    }
  });

  it('非英文语言确实按自己的语言出月份（旧实现一律 en-US）', () => {
    const en = formatDate('2026-04-19T10:00:00', 'en');
    expect(en).toContain('2026');
    for (const lang of ['ru', 'pl', 'uk', 'sr', 'es', 'pt', 'ar', 'he', 'zh'] as const) {
      expect(formatDate('2026-04-19T10:00:00', lang), lang).not.toBe(en);
    }
  });

  it('中文输出中文写法', () => {
    const zh = formatDate('2026-04-19T10:00:00', 'zh');
    expect(zh).toMatch(/[\u4e00-\u9fff]/);
    expect(zh).toContain('2026');
  });

  it('日期部分按 UTC 解释：跨零点的时间不会被算成第二天', () => {
    // 2026-04-19T23:30 在 UTC+8 下按本地时区解析会变成 04-20 —— 必须仍是 19
    const late = formatDate('2026-04-19T23:30:00', 'en');
    const early = formatDate('2026-04-19T00:30:00', 'en');
    expect(late).toContain('19');
    expect(early).toContain('19');
    expect(late).toBe(early);
  });

  it('同一输入重复调用结果稳定（SSR 与客户端必须一致）', () => {
    const first = formatDate('2026-04-19T23:30:00', 'de');
    expect(formatDate('2026-04-19T23:30:00', 'de')).toBe(first);
  });

  it('未知语言不抛异常（退回默认区域）', () => {
    expect(() => formatDate('2026-04-19T10:00:00', 'xx-YY')).not.toThrow();
    expect(formatDate('2026-04-19T10:00:00', 'xx-YY').length).toBeGreaterThan(0);
  });

  it('无法解析时返回空串', () => {
    expect(formatDate(null, 'en')).toBe('');
    expect(formatDate(undefined, 'en')).toBe('');
    expect(formatDate('', 'en')).toBe('');
    expect(formatDate('oops', 'en')).toBe('');
    // 月份/日期越界：正则能过，但 Date 会得到 Invalid Date
    expect(formatDate('2026-13-45T00:00:00', 'en')).toBe('');
  });
});

describe('formatCount（既有行为不变）', () => {
  it('按语言输出千位分隔', () => {
    expect(formatCount(1234, 'en')).toBe('1,234');
    expect(formatCount(1234, 'ru')).not.toBe(formatCount(1234, 'en'));
  });

  it('非法数字返回 0', () => {
    expect(formatCount(Number.NaN, 'en')).toBe('0');
    expect(formatCount(Number.POSITIVE_INFINITY, 'en')).toBe('0');
  });
});
