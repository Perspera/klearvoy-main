import { describe, expect, it } from 'vitest';
import {
  CASES_PAGE_SIZE,
  buildCasesApiPath,
  casesFilterPath,
  parseCaseQuery,
} from './cases-query';
import {
  NEWS_PAGE_SIZE,
  buildNewsApiPath,
  newsFilterPath,
  parseNewsQuery,
} from './news-query';

/**
 * B13 的纯函数守卫：`/cases` 与 `/news` 的 URL ↔ 后端参数 ↔ 站内链接。
 *
 * 为什么必须用单测钉住：这三段翻译里的错误**都不会报错**——
 * 页码 0/1 混用会让"翻页跳过一段"（静默漏数据）、分页地址不唯一会让"第 1 页"有两个 URL
 * （canonical 与后退都不确定）、size 与页码换算不同值会让最后一页少几条。
 */

describe('parseCaseQuery / parseNewsQuery：URL → 类型化查询', () => {
  it('缺省时页码为 1（1 起）、筛选为 null', () => {
    expect(parseCaseQuery({})).toEqual({ page: 1, sector: null });
    expect(parseNewsQuery({})).toEqual({ page: 1, category: null });
  });

  it('非法页码一律收敛到第 1 页（不抛错、不产生 NaN）', () => {
    // 直接 parseInt 得到 NaN 会让后端 `PageRequest.of(NaN, …)` 抛错 → 500。
    // 这里"坏了当第一页"而不是"报错"，与后端 QueryGuard.page 同取向。
    for (const bad of ['0', '-3', 'abc', '']) {
      expect(parseCaseQuery({ page: bad }).page).toBe(1);
    }
  });

  it('小数按 parseInt 截断（`?page=2.5` → 第 2 页），不是收敛到 1', () => {
    // 原注释写成"小数也收敛到 1"是错的；行为一直是截断（2026-10-07 更正注释）。
    expect(parseCaseQuery({ page: '2.5' }).page).toBe(2);
  });

  it('同一参数出现多次时取首个（Next 的 searchParams 可能是数组）', () => {
    expect(parseCaseQuery({ page: ['3', '9'] }).page).toBe(3);
  });

  it('筛选值 trim 后为空视为不筛', () => {
    expect(parseCaseQuery({ sector: '   ' }).sector).toBeNull();
    expect(parseNewsQuery({ category: '  ' }).category).toBeNull();
    expect(parseCaseQuery({ sector: ' hotel ' }).sector).toBe('hotel');
  });
});

describe('buildCasesApiPath / buildNewsApiPath：**唯一**的 0/1 页码转换点', () => {
  it('URL 的 1 起页码转成后端的 0 起 index', () => {
    expect(buildCasesApiPath({ page: 1 })).toContain('page=0');
    expect(buildCasesApiPath({ page: 3 })).toContain('page=2');
    expect(buildNewsApiPath({ page: 2 })).toContain('page=1');
  });

  it('size 来自集中定义的常量（分页组件与后端请求必须同值）', () => {
    expect(buildCasesApiPath({ page: 1 })).toContain(`size=${CASES_PAGE_SIZE}`);
    expect(buildNewsApiPath({ page: 1 })).toContain(`size=${NEWS_PAGE_SIZE}`);
  });

  it('筛选值只在非空时才拼进查询（空值 = 不筛，而不是筛空串）', () => {
    expect(buildCasesApiPath({ page: 1, sector: null })).not.toContain('sector=');
    expect(buildCasesApiPath({ page: 1, sector: '  ' })).not.toContain('sector=');
    expect(buildCasesApiPath({ page: 1, sector: 'hotel' })).toContain('sector=hotel');
    expect(buildNewsApiPath({ page: 1, category: 'company' })).toContain('category=company');
  });

  it('非法页码兜底成第 1 页（不发 NaN 给后端）', () => {
    expect(buildCasesApiPath({ page: Number.NaN })).toContain('page=0');
  });
});

describe('casesFilterPath / newsFilterPath：站内链接的**唯一**构造点', () => {
  it('无筛选、第 1 页时就是裸路径（第 1 页省略 page，避免同一状态两个地址）', () => {
    expect(casesFilterPath()).toBe('/cases');
    expect(casesFilterPath({})).toBe('/cases');
    expect(casesFilterPath({ sector: null, page: 1 })).toBe('/cases');
    expect(newsFilterPath({ category: null, page: null })).toBe('/news');
  });

  it('第 2 页起才带 page', () => {
    expect(casesFilterPath({ page: 2 })).toBe('/cases?page=2');
    expect(newsFilterPath({ category: 'company', page: 3 })).toBe('/news?category=company&page=3');
  });

  it('筛选值会 trim，空值不落进 URL', () => {
    expect(casesFilterPath({ sector: '  ' })).toBe('/cases');
    expect(casesFilterPath({ sector: ' hotel ' })).toBe('/cases?sector=hotel');
  });
});
