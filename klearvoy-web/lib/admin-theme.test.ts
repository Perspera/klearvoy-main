import { describe, expect, it } from 'vitest';
import { adminErrorStyle, adminSuccessStyle } from './admin-theme';

/**
 * 后台反馈条的对比度守卫。
 *
 * **为什么值得一个测试**：后台在 2026-09 的设计统一批里从深色系改成了浅色系
 * （`--admin-bg: #f9fafb`），但反馈条的**文字色**没跟着改——它们还是深色主题的浅色字
 * （`#fca5a5` / `#6ee7b7`）。浅色字落到浅底上只有 **1.66:1 / 1.39:1**，低于 WCAG AA
 * 文本 4.5:1 一倍以上：错误提示与成功提示**等于看不见**，而这不会报错、也不会被任何
 * 现有测试或 lint 抓到。
 *
 * 这类"主题换了、某个色值留在上一套里"的漂移，肉眼很容易被当成"设计如此"。
 * 把数字算出来钉住，下一次改后台底色时会立刻红。
 *
 * 底色按 `--admin-bg-card: #ffffff` 与 `--admin-bg: #f9fafb` 里更亮的那个（白）算，
 * 并先把半透明背景合成上去——直接拿文字色比 `rgba()` 背景会得出没有意义的数字。
 */

/** sRGB 相对亮度（WCAG 2.x 定义）。 */
function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
  // WCAG 定义：先把 sRGB 分量线性化，再加权求和（漏掉这一步数字会完全不同）
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  // 上面固定遍历 3 个偏移量，通道数恒为 3，故三个下标都必然存在
  const r = linear[0]!;
  const g = linear[1]!;
  const b = linear[2]!;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const sorted = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  // 上面是长度为 2 的字面量数组，排序不改变长度
  const a = sorted[0]!;
  const b = sorted[1]!;
  return (a + 0.05) / (b + 0.05);
}

/** 把 `rgba(r,g,b,a)` 合成到不透明底色上，得到实际渲染出来的颜色。 */
function composite(color: string, overHex: string): string {
  const match = color.match(/rgba?\(([^)]+)\)/);
  if (!match) return color;
  // 正则只有一个捕获组，匹配成功即必然存在
  const parts = match[1]!.split(',').map((v) => parseFloat(v.trim()));
  // `rgb()`/`rgba()` 至少三个分量（正则已限定括号内非空）
  const r = parts[0]!;
  const g = parts[1]!;
  const b = parts[2]!;
  // 第四个分量才是 alpha；上面的长度判断已证明它存在
  const alpha: number = parts.length > 3 ? parts[3]! : 1;
  const base = overHex.replace('#', '');
  const mix = (channel: number, index: number) => {
    const bg = parseInt(base.slice(index * 2, index * 2 + 2), 16);
    return Math.round(channel * alpha + bg * (1 - alpha));
  };
  return `#${[mix(r, 0), mix(g, 1), mix(b, 2)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** 反馈条实际渲染的对比度（背景先合成到白底，取后台两张底里更亮的那个）。 */
function feedbackContrast(style: { background?: unknown; color?: unknown }): number {
  const surface = composite(String(style.background), '#ffffff');
  return contrast(String(style.color), surface);
}

describe('后台反馈条对比度（浅色后台）', () => {
  it('错误提示达到 WCAG AA 文本 4.5:1', () => {
    expect(feedbackContrast(adminErrorStyle)).toBeGreaterThanOrEqual(4.5);
  });

  it('成功提示达到 WCAG AA 文本 4.5:1', () => {
    expect(feedbackContrast(adminSuccessStyle)).toBeGreaterThanOrEqual(4.5);
  });

  it('反证：旧值确实不达标（否则这组断言说明不了什么）', () => {
    // 深色主题遗留的浅色字——就是本轮修掉的那两个值。
    expect(feedbackContrast({ background: 'rgba(239,68,68,0.1)', color: '#fca5a5' })).toBeLessThan(2);
    expect(feedbackContrast({ background: 'rgba(16,185,129,0.1)', color: '#6ee7b7' })).toBeLessThan(2);
    // 合成函数本身也要可信：不合成的话 rgba 背景会被当成黑色，数字完全不同。
    expect(contrast('#B42318', '#FEE4E2')).toBeGreaterThan(5);
    expect(adminErrorStyle.color).toBe('#B42318');
    expect(adminSuccessStyle.color).toBe('#067647');
  });
});
