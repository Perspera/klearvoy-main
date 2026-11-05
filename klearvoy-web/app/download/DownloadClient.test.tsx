// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DownloadClient from './DownloadClient';

/**
 * 下载页视频预览弹层的键盘与命名。
 *
 * 邮箱弹窗的注释写「下载页视频预览已接 useFocusTrap」，但预览层此前只是
 * `div role="dialog"`：没有焦点陷阱、没有 Escape、关闭钮只有 aria-hidden 图标、
 * `<video>` 没有名字，同页搜索框也只有 placeholder。这些缺陷渲染出来看不出差别，
 * 所以用 jsdom 直接断言焦点归属与可访问名。
 */

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element -- 测试替身，非生产代码
  default: ({ alt }: { alt?: string }) => <img alt={alt ?? ''} />,
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getSeries: vi.fn(() => Promise.resolve({ success: true, data: [] })),
    getProducts: vi.fn(() => Promise.resolve({ success: true, data: { totalElements: 0 } })),
  },
}));

function firstPreviewButton(): HTMLButtonElement {
  return screen.getAllByRole('button', { name: 'download.preview' })[0] as HTMLButtonElement;
}

describe('DownloadClient 视频预览与搜索框', () => {
  afterEach(() => {
    cleanup();
  });

  it('搜索框有可访问名称，不只有 placeholder', () => {
    render(<DownloadClient />);
    const search = screen.getByRole('textbox', { name: 'download.searchPlaceholder' });
    expect(search.getAttribute('placeholder')).toBe('download.searchPlaceholder');
  });

  it('打开预览后焦点在弹层内，关闭钮和视频都有可访问名称', async () => {
    const user = userEvent.setup();
    render(<DownloadClient />);
    await user.click(firstPreviewButton());

    const dialog = screen.getByRole('dialog', { name: 'download.videos.factoryOverview' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);

    expect(screen.getByRole('button', { name: 'download.closePreview' })).toBeTruthy();
    expect(dialog.querySelector('video')?.getAttribute('aria-label')).toBe('download.videos.factoryOverview');
  });

  it('Escape 关闭预览并把焦点还给打开它的按钮', async () => {
    const user = userEvent.setup();
    render(<DownloadClient />);
    const opener = firstPreviewButton();
    opener.focus();
    await user.click(opener);

    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
