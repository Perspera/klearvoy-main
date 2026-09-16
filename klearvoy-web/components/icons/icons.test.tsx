// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Check as PhCheck } from '@phosphor-icons/react/dist/ssr';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronEnd,
  ChevronStart,
  Phone,
  XMark,
} from './index';

/**
 * 图标集的行为断言（基于 Phosphor）。
 *
 * 重点是**方向性图标内置 RTL 镜像**：这是把 86 处手写 svg 收敛成一个模块的主要动机。
 * 收敛之前，每份箭头都要调用方自己记得写 `rtl:rotate-180`，实测有 5 处漏了
 * （后台返回箭头 ×3、灯箱翻页 ×2）。这里把"不该再漏"钉死。
 *
 * 用 jsdom：断言的是渲染出的属性，不需要真实布局。
 */

const DIRECTIONS = [
  ['ArrowRight', ArrowRight],
  ['ArrowLeft', ArrowLeft],
  ['ChevronStart', ChevronStart],
  ['ChevronEnd', ChevronEnd],
] as const;

const NORMAL = [
  ['XMark', XMark],
  ['Check', Check],
  ['Phone', Phone],
] as const;

describe('图标集', () => {
  afterEach(() => cleanup());

  it.each(DIRECTIONS)('%s 内置 rtl:rotate-180（调用方不需要自己判断）', (_name, Icon) => {
    const { container } = render(<Icon />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('class')).toContain('rtl:rotate-180');
  });

  it.each(DIRECTIONS)('%s 的镜像类与调用方 className 共存', (_name, Icon) => {
    const { container } = render(<Icon className="ms-2 text-zinc-500" />);
    const cls = container.querySelector('svg')!.getAttribute('class')!;
    expect(cls).toContain('rtl:rotate-180');
    expect(cls).toContain('ms-2');
    expect(cls).toContain('text-zinc-500');
  });

  it.each(NORMAL)('%s 不是方向性图标，不带镜像类', (_name, Icon) => {
    const { container } = render(<Icon />);
    expect(container.querySelector('svg')!.getAttribute('class') ?? '').not.toContain('rtl:rotate-180');
  });

  it('size 落到 width/height，默认 20', () => {
    const { container } = render(<Check size={16} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('16');
    expect(svg.getAttribute('height')).toBe('16');

    cleanup();
    const { container: c2 } = render(<Check />);
    expect(c2.querySelector('svg')!.getAttribute('width')).toBe('20');
  });

  it('默认 aria-hidden，装饰性图标不会被读屏念出来', () => {
    const { container } = render(<XMark />);
    expect(container.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('颜色交给父级 text-*：填充用 currentColor', () => {
    const { container } = render(<Check />);
    expect(container.querySelector('svg')!.getAttribute('fill')).toBe('currentColor');
  });

  it('渲染的是 Phosphor（viewBox 256），不再是那套 24 视口的手写图标', () => {
    const { container } = render(<Check />);
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 256 256');
  });

  it('字重档位是 bold，且不在调用点逐个传 weight', () => {
    // 直接和 Phosphor 的 bold 变体比路径数据：这比断言某个 CSS 值更硬——
    // 它同时锁住"用的是 bold"和"档位在模块里统一决定"两件事。
    const { container } = render(<Check />);
    const ours = container.querySelector('path')!.getAttribute('d');
    cleanup();
    const { container: c2 } = render(<PhCheck weight="bold" />);
    expect(ours).toBe(c2.querySelector('path')!.getAttribute('d'));
    // 反证：regular 的路径必须不同，否则这条断言其实什么都没验
    cleanup();
    const { container: c3 } = render(<PhCheck weight="regular" />);
    expect(ours).not.toBe(c3.querySelector('path')!.getAttribute('d'));
  });

  it('方向性图标靠 CSS 类镜像，不用 Phosphor 的 mirrored（它是静态的，不认 RTL）', () => {
    const { container } = render(<ArrowRight />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('transform')).toBeNull();
    expect(svg.getAttribute('class')).toContain('rtl:rotate-180');
  });
});
