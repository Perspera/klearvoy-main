import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROJECT_ROOT, stripComments } from './sourceScan';

/**
 * 首页磁贴与页脚的取数边界。
 *
 * 页脚只要系列名和链接，再去拉 `GET /api/products` 会把整页产品图带上。
 * 首页磁贴必须在服务端取数，封面不能退回只读旧列的客户端聚合。
 */
const read = (rel: string) => stripComments(readFileSync(join(PROJECT_ROOT, rel), 'utf8'));

describe('首页磁贴与页脚取数接线', () => {
  it('页脚只读系列字典，不拉产品列表', () => {
    const footer = read('components/layout/Footer.tsx');
    expect(footer).toContain('fetchSeries(');
    expect(footer).not.toContain('fetchSeriesGroups');
    expect(footer).not.toContain('fetchProducts');
    expect(footer).not.toContain('fetchHomeTiles');
    expect(footer).not.toContain('/api/products');
  });

  it('首页磁贴由页面服务端取数，展示组件不再自己发请求', () => {
    const page = read('app/page.tsx');
    const showcase = read('components/home/ProductShowcase.tsx');
    expect(page).toContain('fetchHomeTiles');
    expect(page).toContain('productGroups');
    expect(showcase).not.toContain('fetchSeriesGroups');
    expect(showcase).not.toContain('fetchProducts');
    expect(showcase).not.toContain('fetchHomeTiles');
    expect(showcase).not.toContain('useEffect');
  });
});
