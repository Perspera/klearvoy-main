// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import zh from '../i18n/locales/zh';
import CookieConsent, { CONSENT_KEY } from './CookieConsent';

/**
 * Cookie 横幅的可访问名。
 *
 * 横幅是非模态的（没有焦点陷阱），却标成 `role="dialog"`，并且
 * `aria-label` 用了 `cookieConsent.learnMore`。中文里那条文案是「隐私政策」
 * ——隐私链接自己的名字——读屏会把整条横幅念成一个叫「隐私政策」的对话框，
 * 正文 `cookieConsent.message` 进不了可访问名。
 *
 * 这里用中文语言包锁两件事：选择前，region 的可访问名等于正文、不等于链接文案；
 * 同意或拒绝之后横幅从无障碍树里消失。
 */

const message = zh.cookieConsent.message;
const learnMore = zh.cookieConsent.learnMore;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const [group, name] = key.split('.') as [keyof typeof zh, string];
      const table = zh[group] as Record<string, string> | undefined;
      const value = table?.[name];
      if (typeof value !== 'string') throw new Error(`missing i18n key ${key}`);
      return value;
    },
  }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

describe('CookieConsent 可访问名', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('选择前：region 的可访问名等于正文，隐私链接只保留「隐私政策」', () => {
    render(<CookieConsent />);

    // getByRole 的 name 是精确匹配（大小写不敏感）。正文与链接文案必须对得上，
    // 不能是 learnMore，也不能是「正文 + 链接文案」拼在一起。
    const region = screen.getByRole('region', { name: message });
    expect(region.className).toContain('cookie-consent');
    expect(region.className).not.toContain('bottom-4');
    expect(region.getAttribute('aria-label')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('region', { name: learnMore })).toBeNull();

    const link = screen.getByRole('link', { name: learnMore });
    expect(link.getAttribute('href')).toBe('/privacy');
    expect(link.textContent).toBe(learnMore);
    expect(link.textContent).not.toContain(message);
  });

  it('同意后横幅消失', () => {
    render(<CookieConsent />);
    expect(screen.getByRole('region', { name: message })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: zh.cookieConsent.accept }));

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText(message)).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe('granted');
  });

  it('拒绝后横幅消失', () => {
    render(<CookieConsent />);
    expect(screen.getByRole('region', { name: message })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: zh.cookieConsent.decline }));

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText(message)).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe('denied');
  });
});

/**
 * 存储不可用的降级（P1）：Safari 隐私模式 / sandbox opaque origin / 企业策略禁用站点数据时，
 * localStorage 的读写都抛 SecurityError。useSyncExternalStore 在渲染期同步调用 getSnapshot，
 * 这里若不吞掉异常，整个 ClientLayout 会被错误页替换——不是横幅不显示，是整页挂掉。
 */
describe('CookieConsent 存储不可用时的降级', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('getItem 抛 SecurityError 时不崩，横幅静默隐藏', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('access denied', 'SecurityError');
    });

    expect(() => render(<CookieConsent />)).not.toThrow();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('setItem 抛 SecurityError 时，点同意仍能收起横幅（本标签页生效）', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    });

    render(<CookieConsent />);
    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: zh.cookieConsent.accept })),
    ).not.toThrow();
    // 写入失败也要通知订阅者收起，否则用户面对一个点了没反应的按钮
    expect(screen.queryByRole('region')).toBeNull();
  });
});
