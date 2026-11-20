// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DownloadClient from './DownloadClient';
import { apiClient } from '@/lib/api';
import type { SeriesItem } from '@/lib/catalog';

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

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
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
  // 缩略图热区与这颗按钮同名；这里要的是带可见文案的那颗，焦点陷阱用例才仍打在原来的打开者上。
  const preview = screen
    .getAllByRole('button', { name: 'download.preview' })
    .find((el) => el.textContent?.includes('download.preview'));
  if (!preview) throw new Error('找不到预览按钮');
  return preview as HTMLButtonElement;
}

/** 缩略图上的圆形播放热区。旁边的「预览」按钮是同一名字，但没有这颗圆钮的尺寸。 */
function playHotspot(): HTMLButtonElement {
  const hotspot = screen
    .getAllByRole('button', { name: 'download.preview' })
    .find((el) => el.className.includes('w-12') && el.className.includes('h-12'));
  if (!hotspot) throw new Error('找不到视频缩略图播放热区按钮');
  return hotspot as HTMLButtonElement;
}

describe('DownloadClient 视频预览与搜索框', () => {
  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
  });

  it('搜索框有可访问名称，label 与 input 关联', () => {
    render(<DownloadClient />);
    const search = screen.getByRole('searchbox', { name: 'download.searchSubmit' });
    expect(search.id).toBe('download-search');
    expect(search.getAttribute('placeholder')).toBe('download.searchPlaceholder');
    expect(document.querySelector('label[for="download-search"]')?.textContent).toBe('download.searchSubmit');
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

  it('打开预览时锁住背景滚动，关闭后还原原先的 overflow', async () => {
    const user = userEvent.setup();
    document.body.style.overflow = 'auto';
    render(<DownloadClient />);
    await user.click(firstPreviewButton());

    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('产品数请求失败不影响已成功的系列入口，同时给出可见提示（KV-47）', async () => {
    vi.mocked(apiClient.getProducts).mockRejectedValueOnce(new Error('boom'));
    vi.mocked(apiClient.getSeries).mockResolvedValueOnce({
      success: true,
      message: '',
      data: [{ id: 1, slug: 'one-bar', translations: { en: { name: 'One Bar', reviewStatus: 'reviewed' } } } as SeriesItem],
    });

    render(<DownloadClient />);

    expect(await screen.findByText('One Bar')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});

describe('下载页视频缩略图播放热区', () => {
  afterEach(() => {
    cleanup();
  });

  it('是 type=button，可访问名来自 download.preview，且可聚焦', () => {
    render(<DownloadClient />);

    const hotspot = playHotspot();
    expect(hotspot.tagName).toBe('BUTTON');
    expect(hotspot.getAttribute('type')).toBe('button');

    hotspot.focus();
    expect(document.activeElement).toBe(hotspot);
  });

  it('点击、Enter、Space 都打开预览，且不包住旁边的预览按钮', async () => {
    const user = userEvent.setup();
    render(<DownloadClient />);

    const hotspot = playHotspot();
    const preview = screen
      .getAllByRole('button', { name: 'download.preview' })
      .find((el) => el !== hotspot && el.textContent?.includes('download.preview'));
    expect(preview).toBeTruthy();
    expect(hotspot.contains(preview!)).toBe(false);
    expect(hotspot.compareDocumentPosition(preview!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(hotspot);
    expect(screen.getByRole('dialog', { name: 'download.videos.factoryOverview' })).toBeTruthy();
    await user.keyboard('{Escape}');

    playHotspot().focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.keyboard('{Escape}');

    playHotspot().focus();
    await user.keyboard(' ');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('下载页分类筛选（URL 唯一状态源 + KV-09）', () => {
  afterEach(cleanup);

  it('默认态 all 带 aria-current，分类 chip 是带正确 href 的链接', () => {
    render(<DownloadClient />);

    const all = screen.getByRole('link', { name: 'download.categories.all' });
    const catalog = screen.getByRole('link', { name: 'download.categories.catalog' });
    expect(all.getAttribute('aria-current')).toBe('true');
    expect(catalog.getAttribute('aria-current')).toBeNull();
    // 换分类回到不带筛选的干净地址；选中分类写进 ?category=
    expect(all.getAttribute('href')).toBe('/download');
    expect(catalog.getAttribute('href')).toBe('/download?category=catalog');
  });

  it('搜索框是 role=search 表单，提交按钮有可访问名', () => {
    render(<DownloadClient />);
    const form = screen.getByRole('search');
    expect(form.className).not.toContain('sm:w-56');
    expect(form.querySelector('.sm\\:w-64')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'download.searchSubmit' }).className).toContain('rounded-full');
  });
});
