/**
 * 语言包「键全量对齐」守卫（OP-136）。
 *
 * ## 为什么编译期已有 `satisfies LocaleMessages`，还要这条运行时守卫
 *
 * `satisfies` 是**第一道**：它让"键多一个少一个"在 `tsc` 阶段直接报错，且报错点就落在
 * 语言包文件上（实测 `zh.ts(4,3): Property 'home' is missing …`）。但它是**类型层**的，
 * 存在两条它管不到的路：
 *   ① 有人把 `satisfies LocaleMessages` 删掉（或换成 `as`）—— `tsc` 依旧全绿，
 *      从此键漂移再也无人拦；
 *   ② 值本身没变类型、但**内容**退化：把某一块（如 `privacy` 17 个键）整段留成英文。
 *      类型检查对"值是字符串"完全满意 —— 而这正是 2026-10-07 实测到的真实缺陷
 *      （8 个语言的 `privacy` + `cookieConsent` 共 21 键全是英文原文，线上没人发现）。
 *
 * 所以这条守卫补两件事：**键集双向相等** + **`{{占位符}}` 多重集相等** + **内容没整块退回英文**。
 *
 * ## 为什么"同值率"能当判据（以及阈值怎么来的）
 *
 * 各语言里总有一些键**天然**与英文同值：品牌词（`WhatsApp`）、专有名词（`PDF`）、
 * 纯数字（`15+`）。2026-10-07 修完翻译后实测同值数：ar 5 / es 10 / he 6 / pl 10 /
 * pt 14 / ru 12 / sr 11 / uk 12 / zh 7（分母 490）—— **最高 2.9%**。
 * 故取 **15%** 作为上限：留了 5 倍余量（不会因品牌词误报），但任何"整块没翻"
 * （`privacy` 17 键 = 3.5%，`privacy`+`cookieConsent` 21 键 = 4.3%…… 单块仍可能不触发）
 * 只要与新增未翻的键叠加就会越过线。
 * ⚠️ 这条判据是**启发式**，所以：① 阈值写在断言里、越线时打印**具体是哪些键**；
 * ② 只对"整块"级别的退化敏感，不追求抓单个键。
 *
 * 但 15% 是**全局**判据——单块（如 `privacy` 17 键 = 3.5%）单独不足以越线。
 * 故再加一层更锐的**逐顶层分组**判据（`findFullyUntranslatedGroups`）：任一顶层命名空间
 * ≥5 键且逐键全同英文即判可疑。两层叠加：全局 15% 兜"分散的小退化"，
 * 逐组检测兜"整块没翻"（即 2026-10-07 那类单块全英文缺陷）。两层都越线才放行空壳同理。
 */
import { describe, expect, it } from 'vitest';

import en from './locales/en';
import ar from './locales/ar';
import es from './locales/es';
import he from './locales/he';
import pl from './locales/pl';
import pt from './locales/pt';
import ru from './locales/ru';
import sr from './locales/sr';
import uk from './locales/uk';
import zh from './locales/zh';

const LANGS: Record<string, unknown> = { en, zh, ru, es, pt, ar, he, pl, sr, uk };
/** 与 `lib/lang.ts` 的 SUPPORTED_LANGS 同集合 —— 这里刻意重复一遍，漏一个语言本身就是缺陷。 */
const EXPECTED_LANGS = ['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk'];

type Tree = Record<string, unknown>;

/** 把嵌套对象摊平成 `a.b.c` → 值 的映射（数组按叶子处理，整只比较）。 */
export function flatten(obj: Tree, prefix = '', out = new Map<string, unknown>()): Map<string, unknown> {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v as Tree, path, out);
    else out.set(path, v);
  }
  return out;
}

/** 取出字符串里全部 `{{name}}` 占位符（排序后比较，避免"顺序不同"被当成不一致）。 */
export function placeholders(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  return [...value.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)].map((m) => m[1]!).sort();
}

/** 比较两个键集：返回 `{ missing, extra }`（都为空即对齐）。 */
export function diffKeys(base: Map<string, unknown>, other: Map<string, unknown>) {
  return {
    missing: [...base.keys()].filter((k) => !other.has(k)),
    extra: [...other.keys()].filter((k) => !base.has(k)),
  };
}

/**
 * 找出「整组（顶层分组）≥ minKeys 个键、且与 en 逐键全同」的退化块，返回顶层分组名列表。
 *
 * 这是比全局同值率更锐的判据：能抓到「某一整块（如 `privacy` 17 键）完全没翻」
 * 这类**单块占比 < 15%**、因而逃过全局阈值的真实缺陷（即 2026-10-07 实测到的 8 语言
 * privacy + cookieConsent 共 21 键全英文）。顶层分组粒度足够——翻译的最小自洽单位就是
 * 一个命名空间，没人会"只翻命名空间里一半"。`allowlist` 用于登记合法「天然全英文」的
 * 顶层分组（如纯品牌词），避免误报。
 */
export function findFullyUntranslatedGroups(
  enFlat: Map<string, unknown>,
  otherFlat: Map<string, unknown>,
  minKeys = GROUP_MIN_KEYS,
  allowlist: string[] = GROUP_ALLOWLIST_FULLY_SAME
): string[] {
  const groups = new Map<string, string[]>();
  for (const key of enFlat.keys()) {
    // 键必含 `.` 分隔的命名空间；无 `.` 时整键即分组名，split 至少产出一个元素
    const g = key.split('.')[0]!;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(key);
  }
  const flagged: string[] = [];
  for (const [g, keys] of groups) {
    if (allowlist.includes(g)) continue;
    const present = keys.filter((k) => otherFlat.has(k));
    if (present.length < minKeys) continue;
    const allSame = present.every((k) => otherFlat.get(k) === enFlat.get(k));
    if (allSame) flagged.push(g);
  }
  return flagged;
}

// 防空转下限：语言包被换成空壳（或 import 失效）时，下面的断言会"全部通过"
const MIN_KEYS = 400;
const MAX_SAME_AS_EN_RATIO = 0.15;
// 整块退化检测：顶层分组 ≥ 此键数且「逐键全同英文」即判为可疑（防「单块没翻」逃过 15%）
const GROUP_MIN_KEYS = 5;
// 合法「整组天然英文」的顶层分组（如全是品牌词/专有名词）。当前为空；今后若有真实合法块，
// 在此显式登记，而不是悄悄放宽阈值 —— 登记即留痕。
const GROUP_ALLOWLIST_FULLY_SAME: string[] = [];

const enFlat = flatten(en as Tree);

describe('语言包键全量对齐（OP-136）', () => {
  it('防空转：10 个语言都在，且 en 的叶子键数在合理量级', () => {
    expect(Object.keys(LANGS).sort()).toEqual([...EXPECTED_LANGS].sort());
    expect(enFlat.size).toBeGreaterThanOrEqual(MIN_KEYS);
  });

  it.each(EXPECTED_LANGS.filter((l) => l !== 'en'))('%s 的键集与 en 完全一致（双向）', (lang) => {
    const other = flatten(LANGS[lang] as Tree);
    const { missing, extra } = diffKeys(enFlat, other);
    expect({ lang, missing: missing.slice(0, 10), missingCount: missing.length }).toEqual({
      lang,
      missing: [],
      missingCount: 0,
    });
    expect({ lang, extra: extra.slice(0, 10), extraCount: extra.length }).toEqual({
      lang,
      extra: [],
      extraCount: 0,
    });
  });

  it.each(EXPECTED_LANGS.filter((l) => l !== 'en'))('%s 的 {{占位符}} 与 en 逐个键一致', (lang) => {
    const other = flatten(LANGS[lang] as Tree);
    const mismatched: string[] = [];
    for (const [key, value] of enFlat) {
      const a = placeholders(value).join(',');
      const b = placeholders(other.get(key)).join(',');
      if (a !== b) mismatched.push(`${key}: en=[${a}] ${lang}=[${b}]`);
    }
    expect({ lang, mismatched: mismatched.slice(0, 10), count: mismatched.length }).toEqual({
      lang,
      mismatched: [],
      count: 0,
    });
  });

  it.each(EXPECTED_LANGS)('%s 没有空字符串值（防空壳/误删）', (lang) => {
    const other = flatten(LANGS[lang] as Tree);
    const empty = [...other.entries()].filter(([, v]) => typeof v === 'string' && v.trim() === '').map(([k]) => k);
    expect({ lang, empty: empty.slice(0, 10), count: empty.length }).toEqual({ lang, empty: [], count: 0 });
  });

  it.each(EXPECTED_LANGS.filter((l) => l !== 'en'))(
    '%s 与 en 的同值键占比 < 15%（防「整块没翻」）',
    (lang) => {
      const other = flatten(LANGS[lang] as Tree);
      const same = [...enFlat.entries()].filter(([k, v]) => other.get(k) === v).map(([k]) => k);
      const ratio = same.length / enFlat.size;
      expect({
        lang,
        ratio: Number(ratio.toFixed(4)),
        overLimit: ratio >= MAX_SAME_AS_EN_RATIO,
        sample: ratio >= MAX_SAME_AS_EN_RATIO ? same.slice(0, 15) : [],
      }).toEqual({ lang, ratio: Number(ratio.toFixed(4)), overLimit: false, sample: [] });
    }
  );

  it.each(EXPECTED_LANGS.filter((l) => l !== 'en'))(
    '%s 没有「整组 ≥5 键全同英文」的退化块（防单块没翻逃过 15%%）',
    (lang) => {
      const other = flatten(LANGS[lang] as Tree);
      const flagged = findFullyUntranslatedGroups(enFlat, other);
      expect({ lang, flagged }).toEqual({ lang, flagged: [] });
    }
  );
});

describe('守卫自身有效性（反证：判据必须能报出问题）', () => {
  it('少一个键时 diffKeys 能报 missing', () => {
    const broken = flatten({ nav: { home: 'x' } } as Tree);
    const base = flatten({ nav: { home: 'x', about: 'y' } } as Tree);
    expect(diffKeys(base, broken).missing).toEqual(['nav.about']);
    expect(diffKeys(base, broken).extra).toEqual([]);
  });

  it('多一个键时 diffKeys 能报 extra', () => {
    const broken = flatten({ nav: { home: 'x', bogus: 'z' } } as Tree);
    const base = flatten({ nav: { home: 'x' } } as Tree);
    expect(diffKeys(base, broken).extra).toEqual(['nav.bogus']);
  });

  it('占位符能被抽出来，且顺序无关', () => {
    expect(placeholders('Showing {{shown}} of {{total}} items')).toEqual(['shown', 'total']);
    expect(placeholders('Showing {{ total }} of {{shown}}')).toEqual(['shown', 'total']);
    expect(placeholders('no placeholder')).toEqual([]);
    expect(placeholders(123)).toEqual([]);
  });

  it('占位符漏掉一个能被报出来', () => {
    const a = placeholders('Page {{page}} of {{total}}').join(',');
    const b = placeholders('Page {{page}}').join(',');
    expect(a).not.toBe(b);
  });

  it('findFullyUntranslatedGroups 能抓出「整组 5+ 键全同英文」', () => {
    const enFlat = flatten({ privacy: { a: '1', b: '2', c: '3', d: '4', e: '5' }, other: { x: 'y' } } as Tree);
    const bad = flatten({ privacy: { a: '1', b: '2', c: '3', d: '4', e: '5' }, other: { x: 'z' } } as Tree);
    expect(findFullyUntranslatedGroups(enFlat, bad)).toEqual(['privacy']);
  });

  it('findFullyUntranslatedGroups 在「有一键已翻」时不误报', () => {
    const enFlat = flatten({ privacy: { a: '1', b: '2', c: '3', d: '4', e: '5' } } as Tree);
    const partial = flatten({ privacy: { a: '一', b: '2', c: '3', d: '4', e: '5' } } as Tree);
    expect(findFullyUntranslatedGroups(enFlat, partial)).toEqual([]);
  });

  it('findFullyUntranslatedGroups 在「组 <5 键」时不误报', () => {
    const enFlat = flatten({ cookie: { a: '1', b: '2', c: '3', d: '4' } } as Tree);
    const same = flatten({ cookie: { a: '1', b: '2', c: '3', d: '4' } } as Tree);
    expect(findFullyUntranslatedGroups(enFlat, same)).toEqual([]);
  });

  it('findFullyUntranslatedGroups 尊重 allowlist（合法全英文块不误报）', () => {
    const enFlat = flatten({ brand: { a: '1', b: '2', c: '3', d: '4', e: '5' } } as Tree);
    const same = flatten({ brand: { a: '1', b: '2', c: '3', d: '4', e: '5' } } as Tree);
    expect(findFullyUntranslatedGroups(enFlat, same, 5, ['brand'])).toEqual([]);
  });
});
