// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import StatisticsBand from './StatisticsBand';
import en from '@/i18n/locales/en';
import zh from '@/i18n/locales/zh';
import ru from '@/i18n/locales/ru';
import es from '@/i18n/locales/es';
import pt from '@/i18n/locales/pt';
import ar from '@/i18n/locales/ar';
import he from '@/i18n/locales/he';
import pl from '@/i18n/locales/pl';
import sr from '@/i18n/locales/sr';
import uk from '@/i18n/locales/uk';

/**
 * 首页转化数据带（B5 / OP-61 A 档）的守卫。
 *
 * 这一块的风险全在"看不出来"的地方：
 * 1. **键名写错**：`home.statistics.*` 有 8 个键（4 值 + 4 标签）。少一个，i18next 会把
 *    key 本身渲染到页面上（访客看到 "home.statistics.clientsValue"），而页面照样不报错。
 *    这里用"mock 的 t 直接回 key"把引用到的键**原样**取出来断言，键名写错会立刻红。
 * 2. **多了一个 Tab 停靠点**：整块是纯展示内容，一旦有人给它加个"了解更多"链接，键盘用户
 *    就会在这个数据带上多停一次。断言"零可聚焦元素"把这条钉死。
 * 3. **越界成认证条**：那 4 项认证（ISO 9001 / CE / ISO 14001 / FSC）客户已确认**一项都不持有**
 *    （OP-64 撤下认证条与全部 ISO 文案）。断言渲染结果里不出现这些认证名。
 *
 * 另用 10 个语言包断言 `home.statistics` 的 8 个键在每种语言里都齐备（B5 的前提）。
 */

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/** framer-motion 的 `whileInView` 依赖 IntersectionObserver，jsdom 没有——补一个最小替身。 */
class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);

const STAT_KEYS = ['years', 'countries', 'clients', 'products'] as const;

describe('StatisticsBand（B5 首页转化数据带）', () => {
  afterEach(() => cleanup());

  it('渲染 4 项的数值与说明，引用的是 home.statistics.* 的 8 个键', () => {
    render(<StatisticsBand />);

    for (const key of STAT_KEYS) {
      // getByText 找不到会抛错——即"该键没被渲染"就是失败。
      expect(screen.getByText(`home.statistics.${key}Value`)).toBeDefined();
      expect(screen.getByText(`home.statistics.${key}`)).toBeDefined();
    }
  });

  it('零键盘停靠点：整块没有任何可聚焦元素（纯展示，不引入多余的 Tab 停靠）', () => {
    const { container } = render(<StatisticsBand />);

    expect(
      container.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'),
      '数据带里出现了可聚焦元素——它是纯展示内容，不该让键盘用户多停一次',
    ).toHaveLength(0);
  });

  it('不是认证/资质条：渲染结果里不出现任何认证名', () => {
    const { container } = render(<StatisticsBand />);
    const text = container.textContent ?? '';

    // OP-64：认证条已撤下，`about.certifications` 这个 key 也已从语言包删除——认证名改为在此**写死**，
    // 让这条守卫不再依赖被删掉的文案，继续挡住"有人把认证名重新挂到数据带上"。
    const CERT_NAMES = ['ISO 9001', 'CE', 'ISO 14001', 'FSC'] as const;
    for (const name of CERT_NAMES) {
      expect(text, `数据带里出现了认证「${name}」——客户确认一项都不持有，不得替客户做事实声明`).not.toContain(
        name,
      );
    }
  });

  it('10 个语言包里 home.statistics 的 8 个键都齐备（B5 的前提，缺键会渲染出字面量 key）', () => {
    const LOCALES: Record<string, typeof en> = { en, zh, ru, es, pt, ar, he, pl, sr, uk };
    for (const [lang, dict] of Object.entries(LOCALES)) {
      const stats = dict.home.statistics as Record<string, unknown>;
      for (const key of STAT_KEYS) {
        for (const suffix of ['', 'Value'] as const) {
          const value = stats[`${key}${suffix}`];
          expect(typeof value, `${lang}.home.statistics.${key}${suffix}`).toBe('string');
          expect((value as string).length, `${lang}.home.statistics.${key}${suffix} 为空`).toBeGreaterThan(0);
        }
      }
    }
  });
});
