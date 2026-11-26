// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HomeClient from './HomeClient';

/**
 * 首页工厂视频的画面热区。
 *
 * 此前播放/暂停挂在 `<video onClick>` 上：画面能被鼠标点，但 `<video>` 不在 Tab
 * 序列里，也没有按钮角色。键盘和读屏用户只能靠下面那颗小按钮，热区和控制对不上。
 * 热区应是盖住画面的 `<button>`（名字走既有文案键），点击、Enter、Space 走同一套
 * 播放/暂停；控制条仍在按钮之后，不被整块热区吞掉。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((k: string) => k) }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: tMock, i18n: { language: 'zh' } }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, quality, sizes, preload, ...rest } = props;
    void fill; void unoptimized; void quality; void sizes; void preload;
    // next/image 的测试替身：alt 由被测组件传入。
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- 同上
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('framer-motion', () => ({
  useReducedMotion: () => true,
  motion: {
    div: ({ children, ...rest }: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => {
      const { initial, animate, transition, whileInView, viewport, ...dom } = rest;
      void initial; void animate; void transition; void whileInView; void viewport;
      return <div {...dom}>{children}</div>;
    },
  },
}));

const WATCH = 'home.factoryVideo.watchVideo';
const PAUSE = 'home.factoryVideo.pauseVideo';

/** 盖住画面的那颗按钮。控制条上的同名按钮没有 inset-0。 */
function surfaceButton(name: string): HTMLButtonElement {
  const matches = screen.getAllByRole('button', { name });
  const surface = matches.find((el) => el.className.includes('inset-0'));
  if (!surface) throw new Error(`找不到画面热区按钮（${name}）`);
  return surface as HTMLButtonElement;
}

describe('首页工厂视频画面热区', () => {
  let paused = true;
  const play = vi.fn(() => {
    paused = false;
    return Promise.resolve();
  });
  const pause = vi.fn(() => {
    paused = true;
  });

  beforeEach(() => {
    paused = true;
    play.mockClear();
    pause.mockClear();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
      configurable: true,
      get: () => paused,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('是带可访问名称的按钮，可聚焦，且焦点环用深底上的白环', () => {
    render(<HomeClient />);

    const surface = surfaceButton(WATCH);
    expect(surface.tagName).toBe('BUTTON');
    expect(surface.getAttribute('type')).toBe('button');
    expect(surface.className).toContain('focus-visible:ring-2');
    expect(surface.className).toContain('focus-visible:ring-inset');
    expect(surface.className).toContain('focus-visible:ring-white/70');

    surface.focus();
    expect(document.activeElement).toBe(surface);
  });

  it('点击、Enter、Space 都走同一套播放/暂停', async () => {
    const user = userEvent.setup();
    render(<HomeClient />);

    const video = document.querySelector('video');
    expect(video).not.toBeNull();
    fireEvent.click(video!);
    expect(play).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();

    await user.click(surfaceButton(WATCH));
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();

    const pausing = surfaceButton(PAUSE);
    pausing.focus();
    await user.keyboard('{Enter}');
    expect(pause).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);

    const playing = surfaceButton(WATCH);
    playing.focus();
    await user.keyboard(' ');
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('热区不挡住控制条：播放按钮在热区之后，仍可聚焦并播放', async () => {
    const user = userEvent.setup();
    render(<HomeClient />);

    const surface = surfaceButton(WATCH);
    const bar = screen.getAllByRole('button', { name: WATCH }).find((el) => el !== surface);
    expect(bar).toBeTruthy();
    expect(surface.contains(bar!)).toBe(false);
    expect(surface.compareDocumentPosition(bar!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    bar!.focus();
    expect(document.activeElement).toBe(bar);
    await user.click(bar!);
    expect(play).toHaveBeenCalledTimes(1);

    bar!.focus();
    await user.keyboard('{Enter}');
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe('首页 Hero 蒙层与工厂视频画幅', () => {
  afterEach(() => {
    cleanup();
  });

  it('Hero 蒙层最薄处仍是 ink/88，不再用 to-ink/45 跟着照片变浅', () => {
    const { container } = render(<HomeClient />);
    const hero = container.querySelector('section');
    expect(hero).not.toBeNull();
    const html = hero?.innerHTML ?? '';
    expect(html).toContain('from-ink');
    expect(html).toContain('via-ink/92');
    expect(html).toContain('to-ink/88');
    expect(html).toContain('rtl:bg-gradient-to-l');
    expect(html).not.toContain('to-ink/45');
    expect(html).not.toContain('opacity-60');
  });

  it('「查看全部产品」与精选标题同一行，说明在下一行', () => {
    render(<HomeClient />);
    const title = screen.getByRole('heading', { level: 2, name: 'home.featuredProducts' });
    const viewAll = screen.getByRole('link', { name: 'home.viewAll' });
    expect(viewAll.parentElement).toBe(title.parentElement);
    const description = screen.getByText('home.featuredProductsDesc');
    expect(description.parentElement).not.toBe(title.parentElement);
  });

  it('工厂视频按自身比例居中，不套 16:9 黑盒', () => {
    const { container } = render(<HomeClient />);
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.className).not.toContain('aspect-video');
    expect(container.innerHTML).not.toContain('aspect-video');
    expect(container.innerHTML).not.toContain('blur-2xl');
    expect(container.innerHTML).not.toContain('bg-black');

    const frame = video?.parentElement as HTMLElement;
    expect(frame.className).toContain('rounded-2xl');
    expect(frame.style.aspectRatio.replace(/\s/g, '')).toBe('9/16');
    const column = frame.parentElement as HTMLElement;
    expect(column.className).toContain('mx-auto');
    // jsdom 会把 9/16 折成 0.5625，两种序列化都表示竖屏窄画幅。
    expect(column.style.width).toMatch(/9\s*\/\s*16|0\.5625/);
    expect(column.style.width).toContain('min(70svh, 34rem)');

    const section = video?.closest('section');
    expect(section?.className).toContain('bg-zinc-950');
  });
});
