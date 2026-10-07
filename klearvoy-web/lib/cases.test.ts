import { describe, expect, it } from 'vitest';
import {
  SECTOR_ORDER,
  caseDescription,
  caseDetailPath,
  caseHasImage,
  caseSector,
  caseTitle,
  sectorKeys,
  sectorLabel,
  type CaseProject,
} from './cases';

/**
 * 只想补几个字段时用它兜上 id/translations/sector，避免每个用例都写一遍。
 *
 * ⚠️ 值类型放开成 `unknown` 并整体 `as CaseProject` 是**有意**的（与 `lib/news.test.ts` 同）：
 * 用例要守的正是取值函数对"空串 / null / 不传"三种缺失形态的兜底，夹具必须能喂进
 * 类型不允许的值；键名仍受检查（字段名拼错会红）。
 */
const c = (fields: Partial<Record<keyof CaseProject, unknown>>): CaseProject =>
  ({
    id: 1,
    translations: {},
    sector: 'office',
    // createdAt 是 DB NOT NULL 列（V1__baseline.sql 的 case_projects），契约里被标成可选，
    // 故由 `CaseProject` 的必填清单补回；用例不读日期，给空串即可。
    createdAt: '',
    ...fields,
  }) as CaseProject;

/**
 * 造一份**已校对**的译文映射：`tr({ zh: { title: '案例' }, en: { title: 'Case' } })`。
 *
 * ⚠️ 取值口径是**严格白名单**（只有显式 `reviewStatus: 'reviewed'` 可读），缺了它这些
 * 夹具会被当成"未校对"而不可读——那不是在测回退链，而是测错了东西。需要测 draft 的
 * 用例（见下方"draft 译文视同不存在"）请直接写对象字面量。
 */
const tr = (
  byLang: Record<string, Record<string, string | null>>
): Record<string, Record<string, string | null>> =>
  Object.fromEntries(
    Object.entries(byLang).map(([lang, entry]) => [lang, { ...entry, reviewStatus: 'reviewed' }])
  );

/**
 * 案例数据层（本轮新建）。
 *
 * 与 `lib/news.test.ts` 守同一类东西，但**必须各守一份**：这两条链路
 * （`cases.sectors.*` 与 `news.categories.*`）的取值逻辑此前是分别内联在
 * `CasesClient` / `NewsClient` 里的，抽成 `lib/cases.ts` 与 `lib/news.ts` 正是为了
 * 让"改了会静默出错、肉眼很难发现"的几件事有落点：
 *
 * 1. 取值的回退链（旧实现 `c.titleEn || c.title` 两侧都空时渲染出空标题且不报错；
 *    现在标题/描述都在 `translations` 里，回退链是"请求语言 → en → zh"）；
 * 2. 空串封面图会渲染成破图；
 * 3. 未知行业会让徽章文案变成 `cases.sectors.xxx` 这个 **i18n key 字面量**；
 * 4. 列表卡片指向哪里（`caseDetailPath`）—— 写错的表现是"点进去 404"，页面本身不报错。
 */

describe('caseTitle / caseDescription（按语言取值 + 回退链）', () => {
  it('按语言取对应字段', () => {
    const item = c({
      translations: tr({
        zh: { title: '案例', description: '描述' },
        en: { title: 'Case', description: 'Description' },
      }),
    });
    expect(caseTitle(item, 'zh')).toBe('案例');
    expect(caseTitle(item, 'en')).toBe('Case');
    // 第三种语言（既不是中文也不是英文）没有自己的行 → 回退英文侧
    expect(caseTitle(item, 'ru')).toBe('Case');
    expect(caseDescription(item, 'zh')).toBe('描述');
    expect(caseDescription(item, 'en')).toBe('Description');
  });

  it('zh-CN / zh-TW / ZH 都按中文侧处理', () => {
    const item = c({ translations: tr({ zh: { title: '案例' }, en: { title: 'Case' } }) });
    expect(caseTitle(item, 'zh-CN')).toBe('案例');
    expect(caseTitle(item, 'zh-TW')).toBe('案例');
    expect(caseTitle(item, 'ZH')).toBe('案例');
  });

  it('有请求语言的译文行 → 显示该语言（旧的两列口径做不到）', () => {
    const item = c({
      translations: tr({ zh: { title: '案例' }, en: { title: 'Case' }, ru: { title: 'Кейс' } }),
    });
    expect(caseTitle(item, 'ru')).toBe('Кейс');
    expect(caseTitle(item, 'es')).toBe('Case');
  });

  it('中文缺失时英文侧回退（旧实现会渲染 undefined）', () => {
    // `title` 在后端是非空列，所以"缺失"的现实形态是空串/该语言无行；
    // 描述列可空，两种形态都测一遍。
    expect(caseTitle(c({ translations: tr({ en: { title: 'Case' } }) }), 'zh')).toBe('Case');
    expect(
      caseDescription(c({ translations: tr({ zh: { description: '' }, en: { description: 'Description' } }) }), 'zh')
    ).toBe('Description');
    expect(
      caseDescription(c({ translations: tr({ zh: { description: null }, en: { description: 'Description' } }) }), 'zh')
    ).toBe('Description');
  });

  it('英文缺失时中文侧回退', () => {
    expect(caseTitle(c({ translations: tr({ zh: { title: '案例' }, en: { title: '' } }) }), 'en')).toBe('案例');
    expect(caseTitle(c({ translations: tr({ zh: { title: '案例' }, en: { title: null } }) }), 'en')).toBe('案例');
    expect(caseTitle(c({ translations: tr({ zh: { title: '案例' } }) }), 'en')).toBe('案例');
  });

  it('两侧都空时返回空串，绝不是字面量 "undefined"', () => {
    for (const lang of ['zh', 'en', 'ru']) {
      const title = caseTitle(c({ translations: tr({ zh: { title: '' } }) }), lang);
      expect(title).toBe('');
      expect(title).not.toBe('undefined');
      expect(title).not.toBe('null');
    }
    expect(caseDescription(c({ translations: tr({ zh: { description: null } }) }), 'en')).toBe('');
  });

  it('去掉首尾空白，"只有空格"视为缺失', () => {
    expect(caseTitle(c({ translations: tr({ zh: { title: '  案例  ' }, en: { title: 'Case' } }) }), 'zh')).toBe('案例');
    expect(caseTitle(c({ translations: tr({ zh: { title: '   ' }, en: { title: 'Case' } }) }), 'zh')).toBe('Case');
    expect(caseTitle(c({ translations: tr({ zh: { title: '  ' }, en: { title: '  ' } }) }), 'zh')).toBe('');
  });

  it('draft 译文视同不存在（回退到下一语言）', () => {
    const item = c({
      translations: {
        zh: { title: '案例', reviewStatus: 'draft' },
        en: { title: 'Case', reviewStatus: 'reviewed' },
      },
    });
    expect(caseTitle(item, 'zh')).toBe('Case');
  });

  it('缺 reviewStatus 的译文视同不存在（严格白名单）', () => {
    expect(caseTitle(c({ translations: { zh: { title: '案例' } } }), 'zh')).toBe('');
  });
});

describe('caseSector / caseHasImage', () => {
  it('行业缺失或空白视为无行业', () => {
    expect(caseSector(c({ sector: ' hotel ' }))).toBe('hotel');
    expect(caseSector(c({ sector: '' }))).toBe('');
    expect(caseSector(c({ sector: '   ' }))).toBe('');
  });

  it('空串封面图视为无图（<Image src=""> 会渲染成破图）', () => {
    expect(caseHasImage(c({ image: 'https://x/a.png' }))).toBe(true);
    expect(caseHasImage(c({ image: '' }))).toBe(false);
    expect(caseHasImage(c({ image: '   ' }))).toBe(false);
    expect(caseHasImage(c({ image: null }))).toBe(false);
    expect(caseHasImage(c({}))).toBe(false);
  });
});

describe('sectorLabel（未知行业不得把 i18n key 渲染给访客）', () => {
  const fakeT = (key: string) => (key === 'cases.sectors.office' ? '办公空间' : key);

  it('已翻译的行业直接用译文', () => {
    expect(sectorLabel('office', fakeT)).toBe('办公空间');
  });

  it('清单外的行业退回原始代码并首字母大写，不泄漏 key 字面量', () => {
    const label = sectorLabel('logistics', fakeT);
    expect(label).toBe('Logistics');
    expect(label).not.toContain('cases.sectors');
  });

  it('空行业返回空串（调用方据此不渲染徽章）', () => {
    expect(sectorLabel('', fakeT)).toBe('');
  });
});

describe('sectorKeys（固定顺序 + 服务端去重清单里的新行业）', () => {
  it('没有额外行业时就是固定清单', () => {
    expect(sectorKeys([])).toEqual([...SECTOR_ORDER]);
  });

  it('服务端清单里出现清单外的新行业时自动补上（否则前台无法收窄到它）', () => {
    // ⚠️ B13 起入参是**服务端去重清单**（`GET /api/public/cases/sectors`），不是当前页的数据 ——
    // 公开列表已服务端分页，从当前页派生会让筛选项随翻页变化、新行业静默消失。
    const keys = sectorKeys(['office', 'logistics']);
    expect(keys.slice(0, SECTOR_ORDER.length)).toEqual([...SECTOR_ORDER]);
    expect(keys).toContain('logistics');
    // 去重：同一个行业出现多次只补一个筛选项
    expect(keys.filter((k) => k === 'logistics')).toHaveLength(1);
  });

  it('忽略空行业，且不重复固定清单里已有的项', () => {
    expect(sectorKeys(['', '   ', 'hotel'])).toEqual([...SECTOR_ORDER]);
  });
});

describe('caseDetailPath（列表卡片与 sitemap 共用的唯一路径口径）', () => {
  it('形如 /cases/<id>', () => {
    expect(caseDetailPath(1)).toBe('/cases/1');
    expect(caseDetailPath(42)).toBe('/cases/42');
  });

  it('反证：不是列表页本身（卡片曾指向 /cases，点进去原地打转）', () => {
    expect(caseDetailPath(7)).not.toBe('/cases');
    expect(caseDetailPath(7).startsWith('/cases/')).toBe(true);
  });
});
