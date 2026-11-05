// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import BackToTop from './BackToTop';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'a11y.backToTop' ? '回到顶部' : key),
  }),
}));

/**
 * 返回顶部按钮的"隐藏态是否真的不可达"。
 *
 * <p>这里锁的是一个**只能靠键盘才能发现**的缺陷：隐藏态此前只写了 `opacity-0` 与
 * `pointer-events-none`。前者是视觉透明（元素还在），后者只挡鼠标事件——键盘 Tab 依然会
 * 停在这个看不见的按钮上，读屏也会把它念出来。修法是补 `invisible`（`visibility: hidden`）
 * 并显式 `tabIndex={-1}`。
 *
 * <p>注意 jsdom 不加载 Tailwind 样式，`invisible` 类不会真的算出 `visibility: hidden`，
 * 因此这里断言的是**类名与 tabIndex 这份契约**，而不是计算结果。这也是为什么两者都要写：
 * 类名负责视觉与可访问性树，tabIndex 负责兜住 Tab 序列。
 * 可访问名称走 `a11y.backToTop`，测试里用中文锁住「不再写死英文」。
 */
describe('BackToTop', () => {
  const scrollToMock = vi.fn();

  beforeEach(() => {
    scrollToMock.mockClear();
    // jsdom 未实现 scrollTo（调用会抛 "Not implemented"）
    vi.stubGlobal('scrollTo', scrollToMock);
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const button = () => screen.getByRole('button', { name: '回到顶部' });

  it('未滚动时：不可见且移出 Tab 序列', () => {
    render(<BackToTop />);

    const el = button();
    expect(el.className).toContain('invisible');
    expect(el.getAttribute('tabindex')).toBe('-1');
  });

  it('滚动超过阈值后：可见且可被 Tab 聚焦', () => {
    render(<BackToTop />);

    Object.defineProperty(window, 'scrollY', { value: 500, writable: true, configurable: true });
    fireEvent.scroll(window);

    const el = button();
    expect(el.className).not.toContain('invisible');
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('滚回顶部后又变回不可达（状态是双向的，不是一次性开关）', () => {
    render(<BackToTop />);

    Object.defineProperty(window, 'scrollY', { value: 500, writable: true, configurable: true });
    fireEvent.scroll(window);
    expect(button().getAttribute('tabindex')).toBe('0');

    Object.defineProperty(window, 'scrollY', { value: 100, writable: true, configurable: true });
    fireEvent.scroll(window);

    expect(button().getAttribute('tabindex')).toBe('-1');
    expect(button().className).toContain('invisible');
  });

  it('点击回到顶部（平滑滚动）', () => {
    render(<BackToTop />);

    Object.defineProperty(window, 'scrollY', { value: 500, writable: true, configurable: true });
    fireEvent.scroll(window);
    fireEvent.click(button());

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });
});
