import { describe, expect, it } from 'vitest';
import {
  SERIES_PAGE_SIZE,
  buildSeriesProductsApiPath,
  parsePageParam,
  seriesPageHref,
  seriesPageOverflowTarget,
} from './series-products';

function paramsOf(path: string): URLSearchParams {
  return new URL(path, 'http://local').searchParams;
}

describe('系列页产品分页（与公开列表同一口径）', () => {
  it('正常分页：第 2 页发给后端的是 page=1，size 是集中定义的页大小', () => {
    const params = paramsOf(buildSeriesProductsApiPath(7, 2));
    expect(params.get('seriesId')).toBe('7');
    expect(params.get('page')).toBe('1');
    expect(params.get('size')).toBe(String(SERIES_PAGE_SIZE));
    expect(SERIES_PAGE_SIZE).toBe(12);
  });

  it('第 1 页是 0 起的 page=0，站内链接不带 page', () => {
    expect(paramsOf(buildSeriesProductsApiPath(7, 1)).get('page')).toBe('0');
    expect(seriesPageHref('one-bar', 1)).toBe('/series/one-bar');
    expect(seriesPageHref('one-bar', 2)).toBe('/series/one-bar?page=2');
  });

  it('非法页码收敛到第 1 页，不把 NaN 或负数发给后端', () => {
    for (const bad of ['0', '-3', 'abc', '']) {
      expect(parsePageParam(bad)).toBe(1);
    }
    const params = paramsOf(buildSeriesProductsApiPath(7, Number.NaN));
    expect(params.get('page')).toBe('0');
    expect(params.get('size')).toBe('12');
  });

  it('超大 size 不会出现在请求里（页大小不是 URL 参数）', () => {
    const path = buildSeriesProductsApiPath(7, 1);
    expect(path).not.toContain('size=1000000');
    expect(path).not.toContain('size=500');
    expect(paramsOf(path).get('size')).toBe(String(SERIES_PAGE_SIZE));
  });

  it('越界页纠正到末页；空系列（totalPages=0）不跳', () => {
    expect(seriesPageOverflowTarget(1, 3)).toBeNull();
    expect(seriesPageOverflowTarget(3, 3)).toBeNull();
    expect(seriesPageOverflowTarget(99, 3)).toBe(3);
    expect(seriesPageOverflowTarget(4, 1)).toBe(1);
    expect(seriesPageOverflowTarget(2, 0)).toBeNull();
    expect(seriesPageHref('one-bar', 3)).toBe('/series/one-bar?page=3');
    expect(seriesPageHref('隐藏式拉手', 2)).toBe(`/series/${encodeURIComponent('隐藏式拉手')}?page=2`);
  });
});
