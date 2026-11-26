import { describe, expect, it } from 'vitest';
import { publishedFromPage } from './published-sections';

describe('publishedFromPage', () => {
  it('totalElements 为 0 时栏目是空的，大于 0 时有内容', () => {
    expect(publishedFromPage({ totalElements: 0, content: [] })).toBe(false);
    expect(publishedFromPage({ totalElements: 3, content: [] })).toBe(true);
  });

  it('没有总数时看当前页有没有条目', () => {
    expect(publishedFromPage({ content: [] })).toBe(false);
    expect(publishedFromPage({ content: [{ id: 1 }] })).toBe(true);
  });

  it('认不出的载荷返回 null，调用方不要据此把链接藏掉', () => {
    expect(publishedFromPage(null)).toBeNull();
    expect(publishedFromPage({})).toBeNull();
    expect(publishedFromPage('nope')).toBeNull();
  });
});
