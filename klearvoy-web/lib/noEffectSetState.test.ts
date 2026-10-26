import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { collectSourceFiles, PROJECT_ROOT } from './sourceScan';

/**
 * 「取数不许再走 set-state-in-effect 白条」守卫（OP-12）。
 *
 * **守的是什么**：后台页面此前 11 处各自手写 `useEffect` + 带 setState 的取数函数，
 * 每处挂一条 `eslint-disable react-hooks/set-state-in-effect`。这些白条一旦成为惯例，
 * 后面新页面照抄，规则就等于不存在。现在取数统一走 `lib/useAdminFetch.ts`
 * （effect 内新建 async 闭包，setState 全部发生在闭包内），disable 一处都不该再有。
 *
 * **为什么静态检查就够**：这是一条"文本形态"的约定——写了 disable 就是写了，
 * 不需要跑起来才知道。反过来，真正会写坏的是"新页面又抄了旧写法 + 又加了 disable"，
 * 那一步一定会在这个扫描里现形。
 *
 * **为什么不复用 `sourceScan.stripComments`**：它正是把整行 `//` 注释删掉的，
 * 而这里要抓的东西就在注释里。所以本守卫**刻意读原始源码**。
 */
const FORBIDDEN = /^[ \t]*(?:\/\/|\/\*)[ \t]*eslint-disable\b[^\n]*set-state-in-effect/;

/** 取数已统一走 useAdminFetch 的后台页面（与 OP-12 的清单一致）。 */
const CONVERGED_PAGES = [
  'app/admin/page.tsx',
  'app/admin/cases/page.tsx',
  'app/admin/contacts/page.tsx',
  'app/admin/dict/page.tsx',
  'app/admin/files/page.tsx',
  'app/admin/logs/page.tsx',
  'app/admin/news/page.tsx',
  'app/admin/products/page.tsx',
  'app/admin/products/[id]/edit/page.tsx',
  'app/admin/settings/page.tsx',
  'app/admin/translations/page.tsx',
  'app/admin/users/page.tsx',
];

const read = (rel: string) => readFileSync(join(PROJECT_ROOT, rel), 'utf8');

/** 违规清单：`相对路径:行号`。逐行判，避免 `matchAll` 对 `g` 标志的依赖与 `lastIndex` 状态。 */
function findDisables(): string[] {
  const hits: string[] = [];
  for (const dir of ['app', 'components', 'lib']) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      const rel = relative(PROJECT_ROOT, file).replace(/\\/g, '/');
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (FORBIDDEN.test(line)) hits.push(`${rel}:${i + 1}`);
      });
    }
  }
  return hits;
}

describe('取数不再需要 set-state-in-effect 白条（OP-12 守卫）', () => {
  it('全仓没有 react-hooks/set-state-in-effect 的 disable', () => {
    const offenders = findDisables();
    expect(
      offenders,
      '这些位置又出现了取数相关的 eslint-disable 白条。\n' +
        '后台取数请走 lib/useAdminFetch.ts（effect 里新建 async 闭包，setState 都在闭包内）：\n' +
        offenders.join('\n'),
    ).toEqual([]);
  });

  it('清单里的后台页面确实都改用了 useAdminFetch', () => {
    const offenders = CONVERGED_PAGES.filter(rel => !read(rel).includes("from '@/lib/useAdminFetch'"));
    expect(offenders, `这些页面没有引用 useAdminFetch（改回手写取数就会重新需要白条）：\n${offenders.join('\n')}`).toEqual(
      [],
    );
  });

  it('守卫自身有效：正则能抓到真 disable，且不会把"文档里提到规则名"判成违规', () => {
    // 反证：两种真写法都要被抓到
    expect(FORBIDDEN.test('  // eslint-disable-next-line react-hooks/set-state-in-effect -- 理由')).toBe(true);
    expect(FORBIDDEN.test('/* eslint-disable react-hooks/set-state-in-effect */')).toBe(true);
    // 本仓的注释文化会"提到"规则名（解释为什么不再需要它），那不是违规——
    // 所以正则要求 `eslint-disable` 出现在注释起始处，而不是出现在句子中间。
    expect(FORBIDDEN.test(' * 旧写法挂 `eslint-disable react-hooks/set-state-in-effect` 白条')).toBe(false);
    expect(FORBIDDEN.test("// 取数走 useAdminFetch：不再需要 set-state-in-effect 白条")).toBe(false);
  });

  it('守卫自身有效：扫描器确实读到了后台源码（防空转）', () => {
    // 路径写错 / 目录改名时上面两条会"全绿"，用必然存在的文件与规则反证。
    const appFiles = collectSourceFiles(join(PROJECT_ROOT, 'app'));
    expect(appFiles.some(f => f.endsWith(join('admin', 'page.tsx')))).toBe(true);
    expect(appFiles.length).toBeGreaterThan(40);
    expect(read('lib/useAdminFetch.ts')).toContain('useAdminFetch');
  });
});
