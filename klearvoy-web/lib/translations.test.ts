import { describe, expect, it } from 'vitest';
import {
  hasReadableName,
  pickTranslated,
  translationEntry,
  type Translations,
} from './translations';

/**
 * 多语言译文的**唯一取值原语**（B11）。
 *
 * 为什么值得单独一组用例：名称/描述/标题/正文的取值在迁移前是四处各写一份的
 * "中英双向回退"（`zh ? cn || en : en || cn`），每份都能独立漂移；迁移后收敛到
 * `pickTranslated` 一处，于是**这一处的口径就是全站的口径**。它的三种坏法都不报错：
 * <ol>
 *   <li>回退链写反/写漏 → 某语言访客看到空标题（页面照常渲染）；</li>
 *   <li>可见性口径写反 → 未校对内容被公开页显示（设计 §1.2 明确禁止）；</li>
 *   <li>返回 `undefined`/`null` → React 渲染出空、或字面量 `undefined` 直接进 DOM
 *       （本仓库修过的事故）。</li>
 * </ol>
 *
 * ⚠️ 可见性口径为**严格白名单**：只有显式 `reviewStatus: 'reviewed'` 才可读；
 * `draft` 与**任何缺 `reviewStatus` 的条目**都视同不存在。故本文件里凡"应可读"的夹具
 * **必须**带上 `reviewStatus: 'reviewed'`（这不是啰嗦，而是把口径写进夹具）。
 */

/** 三种语言各一条，覆盖"有值 / 值为 null / 只有中文"三种行形态。 */
const T: Translations = {
  zh: { name: '铰链', description: '中文描述', reviewStatus: 'reviewed' },
  en: { name: 'Hinge', description: 'English description', reviewStatus: 'reviewed' },
  ru: { name: 'Петля', description: null, reviewStatus: 'reviewed' },
};

describe('pickTranslated：回退链「请求语言 → en → zh」', () => {
  it('有请求语言的行 → 用该语言（这正是本次迁移要的新能力）', () => {
    expect(pickTranslated(T, 'ru', 'name')).toBe('Петля');
    expect(pickTranslated(T, 'zh', 'name')).toBe('铰链');
  });

  it('没有请求语言的行 → 回退 en', () => {
    expect(pickTranslated(T, 'es', 'name')).toBe('Hinge');
    expect(pickTranslated(T, 'ar', 'name')).toBe('Hinge');
  });

  it('en 也缺失 → 再回退 zh（绝不返回空串）', () => {
    expect(pickTranslated({ zh: { name: '铰链', reviewStatus: 'reviewed' } }, 'ru', 'name')).toBe('铰链');
  });

  it('zh-CN / zh-TW 归一到 zh（带地区的写法不会被当成"不存在的语言"而先落 en）', () => {
    const onlyZhEn: Translations = {
      zh: { name: '铰链', reviewStatus: 'reviewed' },
      en: { name: 'Hinge', reviewStatus: 'reviewed' },
    };
    expect(pickTranslated(onlyZhEn, 'zh-CN', 'name')).toBe('铰链');
    expect(pickTranslated(onlyZhEn, 'zh-TW', 'name')).toBe('铰链');
  });

  it('语言码大小写不敏感', () => {
    expect(pickTranslated({ en: { name: 'Hinge', reviewStatus: 'reviewed' } }, 'EN', 'name')).toBe('Hinge');
  });

  it('draft 视同不存在 → 落到下一个语言（设计 §1.2 的两层过滤）', () => {
    const t: Translations = {
      zh: { name: '草稿名', reviewStatus: 'draft' },
      en: { name: 'Reviewed', reviewStatus: 'reviewed' },
    };
    expect(pickTranslated(t, 'zh', 'name')).toBe('Reviewed');
  });

  it('draft 且没有别的语言可回退 → 返回空串（绝不显示未校对内容）', () => {
    expect(pickTranslated({ zh: { name: '草稿名', reviewStatus: 'draft' } }, 'zh', 'name')).toBe('');
  });

  /**
   * **严格白名单**：缺 `reviewStatus` 的条目视同不可读。
   *
   * 这是从"fail-open（只有 draft 不可读）"改过来的——旧口径下"后端漏填/字段被裁剪/旧数据"
   * 都会被当成已校对而显示出来，等于把纵深防御做成了摆设。只有显式 `reviewed` 才放行。
   */
  it('reviewStatus 缺省视为不可读（严格白名单：只有显式 reviewed 可读）', () => {
    expect(pickTranslated({ zh: { name: '铰链' } }, 'zh', 'name')).toBe('');
  });

  it('大小写不敏感：REVIEWED / Reviewed 都算 reviewed', () => {
    expect(pickTranslated({ zh: { name: '铰链', reviewStatus: 'REVIEWED' } }, 'zh', 'name')).toBe('铰链');
    expect(pickTranslated({ zh: { name: '铰链', reviewStatus: 'Reviewed' } }, 'zh', 'name')).toBe('铰链');
  });

  it('只有空白字符视为缺失 → 回退下一个语言', () => {
    expect(
      pickTranslated(
        {
          zh: { name: '   ', reviewStatus: 'reviewed' },
          en: { name: 'Hinge', reviewStatus: 'reviewed' },
        },
        'zh',
        'name'
      )
    ).toBe('Hinge');
  });

  it('去掉首尾空白', () => {
    expect(pickTranslated({ zh: { name: '  铰链  ', reviewStatus: 'reviewed' } }, 'zh', 'name')).toBe('铰链');
  });

  it('字段为 null 或非字符串视为缺失', () => {
    expect(
      pickTranslated(
        {
          zh: { name: null, reviewStatus: 'reviewed' },
          en: { name: 'Hinge', reviewStatus: 'reviewed' },
        },
        'zh',
        'name'
      )
    ).toBe('Hinge');
    expect(pickTranslated({ zh: { name: 123 as unknown as string, reviewStatus: 'reviewed' } }, 'zh', 'name')).toBe(
      ''
    );
  });

  it('translations 整体缺失（null/undefined）→ 空串，不抛异常', () => {
    expect(pickTranslated(null, 'en', 'name')).toBe('');
    expect(pickTranslated(undefined, 'en', 'name')).toBe('');
  });

  it('永远返回字符串（绝不 undefined/null，渲染层不出现字面量）', () => {
    for (const value of [
      pickTranslated(null, 'en', 'name'),
      pickTranslated({}, 'zh', 'title'),
      pickTranslated({ zh: {} }, 'zh', 'content'),
    ]) {
      expect(typeof value).toBe('string');
      expect(value).not.toBe('undefined');
    }
  });

  it('各字段互不串味：news 的 content 是正文，不是 description', () => {
    const t: Translations = {
      en: {
        title: 'Title',
        summary: 'Summary',
        content: 'Body',
        description: 'Not a news field',
        reviewStatus: 'reviewed',
      },
    };
    expect(pickTranslated(t, 'en', 'content')).toBe('Body');
    expect(pickTranslated(t, 'en', 'summary')).toBe('Summary');
    expect(pickTranslated(t, 'en', 'title')).toBe('Title');
  });
});

describe('translationEntry：数据口径（某语言的原始条目）', () => {
  it('原样取出某语言的条目（草稿也要能取到——管理端编辑用）', () => {
    const t: Translations = { zh: { name: '草稿名', reviewStatus: 'draft' } };
    expect(translationEntry(t, 'zh')).toEqual({ name: '草稿名', reviewStatus: 'draft' });
  });

  it('不做回退：没有该语言就返回 undefined（与 pickTranslated 的口径刻意不同）', () => {
    expect(translationEntry({ zh: { name: '铰链' } }, 'en')).toBeUndefined();
  });

  it('zh-CN 归一到 zh（与回退链同口径）', () => {
    expect(translationEntry({ zh: { name: '铰链' } }, 'zh-CN')?.name).toBe('铰链');
  });

  it('空语言码 / 空映射 → undefined', () => {
    expect(translationEntry({ zh: { name: '铰链' } }, '')).toBeUndefined();
    expect(translationEntry(null, 'zh')).toBeUndefined();
  });

  it('数据口径不做可见性过滤：缺 reviewStatus 的条目也原样取出（管理端要能编辑）', () => {
    expect(translationEntry({ zh: { name: '铰链' } }, 'zh')).toEqual({ name: '铰链' });
  });
});

describe('hasReadableName：这份译文整体上有没有可用名称', () => {
  it('任意语言有 reviewed 非空名称 → true', () => {
    expect(hasReadableName({ en: { name: 'Hinge', reviewStatus: 'reviewed' } })).toBe(true);
  });

  it('一种语言是 draft、另一种可用 → true', () => {
    expect(
      hasReadableName({
        zh: { name: '草稿', reviewStatus: 'draft' },
        en: { name: 'Hinge', reviewStatus: 'reviewed' },
      })
    ).toBe(true);
  });

  it('只有 draft 名称 → false', () => {
    expect(hasReadableName({ zh: { name: '草稿', reviewStatus: 'draft' } })).toBe(false);
  });

  it('缺 reviewStatus → false（严格白名单，与 pickTranslated 同口径）', () => {
    expect(hasReadableName({ zh: { name: '铰链' } })).toBe(false);
  });

  it('只有空白 / 缺 name / 空映射 / null → false', () => {
    expect(hasReadableName({ zh: { name: '   ', reviewStatus: 'reviewed' } })).toBe(false);
    expect(hasReadableName({ zh: { description: '只有描述', reviewStatus: 'reviewed' } })).toBe(false);
    expect(hasReadableName({})).toBe(false);
    expect(hasReadableName(null)).toBe(false);
  });
});
