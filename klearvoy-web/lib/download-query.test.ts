import { describe, expect, it } from 'vitest';
import {
  DOWNLOAD_CATEGORIES,
  downloadFilterPath,
  isDownloadCategory,
  parseDownloadQuery,
} from './download-query';

/**
 * `/download` 筛选状态的纯函数口径：URL 是唯一状态源。
 *
 * 这些函数错了都不报错：非法 category 被当成某个分类时会渲染空列表（用户以为"没资料"），
 * 地址不唯一会让 canonical 与浏览器后退不确定。逐条钉死。
 */

describe('DOWNLOAD_CATEGORIES / isDownloadCategory', () => {
  it('五类资料齐备，且 all 不是资料类别（只是筛选态）', () => {
    expect(DOWNLOAD_CATEGORIES).toEqual(['catalog', 'specsheet', 'guide', 'brochure', 'video']);
    expect(isDownloadCategory('all')).toBe(false);
  });

  it('大小写与多余空格都不算合法（URL 值精确匹配）', () => {
    expect(isDownloadCategory('Catalog')).toBe(false);
    expect(isDownloadCategory(' catalog')).toBe(false);
  });
});

describe('parseDownloadQuery：URL → 类型化查询', () => {
  it('缺省时不过滤', () => {
    expect(parseDownloadQuery({})).toEqual({ category: 'all', q: '' });
  });

  it('合法 category 原样返回，q 去首尾空格', () => {
    expect(parseDownloadQuery({ category: 'video', q: '  factory  ' })).toEqual({
      category: 'video',
      q: 'factory',
    });
  });

  it('白名单外的 category 收敛为 all（不渲染空列表）', () => {
    for (const bad of ['all', 'garbage', 'catalog, video', '']) {
      expect(parseDownloadQuery({ category: bad }).category).toBe('all');
    }
  });

  it('重复参数取第一个（与 cases/products 同一口径）', () => {
    expect(parseDownloadQuery({ category: ['video', 'catalog'] }).category).toBe('video');
    expect(parseDownloadQuery({ q: ['factory', 'overview'] }).q).toBe('factory');
  });
});

describe('downloadFilterPath：状态 → 站内链接', () => {
  it('默认态省略全部参数（保持 /download 唯一）', () => {
    expect(downloadFilterPath()).toBe('/download');
    expect(downloadFilterPath({ category: 'all', q: '' })).toBe('/download');
  });

  it('单条件只拼该条件', () => {
    expect(downloadFilterPath({ category: 'video' })).toBe('/download?category=video');
    expect(downloadFilterPath({ q: 'factory' })).toBe('/download?q=factory');
  });

  it('两条件都带时参数顺序稳定（category 先、q 后）', () => {
    expect(downloadFilterPath({ category: 'catalog', q: 'closet 2026' })).toBe(
      '/download?category=catalog&q=closet+2026',
    );
  });

  it('非法 category 被丢弃，不会生成脏链接', () => {
    expect(downloadFilterPath({ category: 'garbage' as 'all' })).toBe('/download');
  });
});
