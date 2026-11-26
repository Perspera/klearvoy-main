import { describe, expect, it } from 'vitest';
import { productColumnLinks } from './Footer';

const categories = [
  { name: '拉手', href: '/products?category=HANDLE' },
  { name: '铰链', href: '/products?category=HINGE' },
  { name: '滑轨', href: '/products?category=SLIDE' },
  { name: '产品中心', href: '/products' },
];

describe('页脚产品列', () => {
  it('没有系列时只留类目，不再重复「产品中心」', () => {
    expect(productColumnLinks([], categories, '产品中心').map((link) => link.name)).toEqual([
      '拉手',
      '铰链',
      '滑轨',
    ]);
  });

  it('有系列时用系列名，和快速链接同名的那条丢掉', () => {
    const links = productColumnLinks(
      [
        { name: '1条形', href: '/series/one-bar' },
        { name: '产品中心', href: '/series/products' },
      ],
      categories,
      '产品中心',
    );
    expect(links.map((link) => link.name)).toEqual(['1条形']);
  });
});
