// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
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
 * 图标集的行为断言。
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

  it('笔触档位统一为 2，且描边用 currentColor（颜色交给父级 text-*）', () => {
    const { container } = render(<Check />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('stroke-width')).toBe('2');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('fill')).toBe('none');
  });
});
