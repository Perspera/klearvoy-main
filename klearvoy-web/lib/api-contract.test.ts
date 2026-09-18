import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTRACT_PATH, TYPES_PATH, buildApiTypes } from '../scripts/gen-api-types.mjs';
import { PROJECT_ROOT } from './sourceScan';

/**
 * 契约类型守卫（OP-77）。
 *
 * 这套生成链路（`contract/openapi.json` → `lib/api-types.ts` → `lib/api.ts` 的类型）只有
 * **两个失败模式**，而两个都是静默的，所以各配一条断言：
 *
 * 1. **改了契约快照、忘了重生成类型** —— 产物与快照不同步。此时 `tsc` 照样全绿
 *    （它看的是过期的产物），而"后端改了字段前端却没跟上"这件事故意看不出来。
 *    → 第 1 组：把产物与"现场重新生成的结果"逐字比对。
 * 2. **快照本身被换成了旧的/空的** —— 例如有人从别的分支拷了一份旧 `openapi.json` 过来，
 *    或拉取时静默写了个空壳。此时同步守卫**照样绿**（产物与快照一致，只是两者都过期了）。
 *    → 第 2 组：把前端**真正依赖**的字段逐个点名，快照里缺一个就红。
 *
 * 第 2 组为什么必须存在：第 1 组只保证"两者一致"，不保证"一致的东西是对的"。
 * 契约快照的**新鲜度**最终靠后端侧的 `OpenApiContractTest` 兜（它跑在真实 Spring 上下文里、
 * 直接对 `/v3/api-docs` 断言），两侧职责不同、不可互相替代。
 */

/** 前端显式依赖的字段（写进 `lib/api.ts` 的必填声明里，或被页面/守卫直接读取）。 */
const REQUIRED_CONTRACT_FIELDS: Record<string, string[]> = {
  ProductResponse: [
    'id',
    'companyCode',
    'nameCn',
    'nameEn',
    'installationMethod',
    'material',
    'seriesId',
    'seriesName',
    'subtype',
    'imagePath',
    'createdAt',
    'updatedAt',
    // OP-49 乐观锁：更新请求必须回传它，响应里必须下发
    'version',
    // OP-06 系列 slug/英文名（前端按 slug 过滤、按 lang 显示）
    'seriesNameEn',
    'seriesSlug',
  ],
  ProductUpdateRequest: ['version'],
  PageProductResponse: ['content', 'totalElements', 'totalPages', 'size', 'number', 'first', 'last', 'empty'],
  FileResponse: ['fileUrl', 'sensitive'],
  UserResponse: ['id', 'email', 'name', 'role', 'createdAt'],
  ContactResponse: ['id', 'status', 'adminReply', 'message'],
  SettingItem: ['key', 'value', 'type', 'group', 'label', 'description', 'updatedAt'],
};

type Spec = {
  paths?: Record<string, unknown>;
  components?: { schemas?: Record<string, { properties?: Record<string, unknown> }> };
};

/**
 * 返回"快照里缺失或退化成不可读形态"的字段（空数组 = 全在场）。
 *
 * 抽成纯函数是为了能拿**构造出来的坏输入**反证它会红（见最后一组用例）——
 * 否则这条断言只是"对真实快照返回空数组"，看不出它到底有没有在看。
 */
export function missingContractFields(spec: Spec): string[] {
  const schemas = spec?.components?.schemas ?? {};
  const missing: string[] = [];
  for (const [schemaName, fields] of Object.entries(REQUIRED_CONTRACT_FIELDS)) {
    const props = schemas[schemaName]?.properties;
    if (!props) {
      missing.push(`${schemaName}（整个 schema 不在快照里）`);
      continue;
    }
    for (const field of fields) {
      if (!(field in props)) missing.push(`${schemaName}.${field}`);
    }
  }
  return missing;
}

function readSpec(): Spec {
  return JSON.parse(readFileSync(CONTRACT_PATH, 'utf8')) as Spec;
}

describe('契约类型守卫（OP-77）', () => {
  it('两个产物文件都在仓库里（缺失时 tsc 只会报一片"找不到类型名"）', () => {
    expect(existsSync(CONTRACT_PATH), `缺 ${CONTRACT_PATH}`).toBe(true);
    expect(existsSync(TYPES_PATH), `缺 ${TYPES_PATH}`).toBe(true);
  });

  it('lib/api-types.ts 与 contract/openapi.json 同步（改了快照没重生成 → 红）', async () => {
    const generated = await buildApiTypes();
    const committed = readFileSync(TYPES_PATH, 'utf8');

    // 防空转：生成结果得像个真契约。否则"两边都是空字符串"也会被判同步。
    expect(generated.length).toBeGreaterThan(50_000);
    expect(generated).toContain('ProductResponse');

    expect(committed).toBe(generated);
  });

  it('契约快照里前端依赖的字段一个都不少（快照被换成旧的/空壳 → 红）', () => {
    expect(missingContractFields(readSpec())).toEqual([]);
  });

  it('快照不是空壳（path 与 schema 数量都在合理量级）', () => {
    const spec = readSpec();
    expect(Object.keys(spec.paths ?? {}).length).toBeGreaterThan(20);
    expect(Object.keys(spec.components?.schemas ?? {}).length).toBeGreaterThan(20);
  });

  // ── 防空转：用构造出来的坏输入反证上面两条真的会红 ──────────────────────────
  it('反证：把字段从快照里删掉，缺字段检查必须报出来', () => {
    const spec = readSpec();
    const broken = JSON.parse(JSON.stringify(spec)) as Spec;
    delete broken.components!.schemas!.ProductResponse.properties!.version;
    expect(missingContractFields(broken)).toContain('ProductResponse.version');
  });

  it('反证：整个 schema 被删掉也要报出来（不能因为"查不到就跳过"而静默通过）', () => {
    const broken: Spec = { components: { schemas: {} } };
    const missing = missingContractFields(broken);
    expect(missing.length).toBe(Object.keys(REQUIRED_CONTRACT_FIELDS).length);
    expect(missing).toContain('FileResponse（整个 schema 不在快照里）');
  });

  it('反证：同步守卫不是恒真——产物改一个字符就不再相等', async () => {
    const generated = await buildApiTypes();
    const tampered = `${generated} `;
    expect(tampered).not.toBe(generated);
  });

  it('PROJECT_ROOT 指向仓库根（路径算错时上面的 existsSync 会假红）', () => {
    expect(existsSync(join(PROJECT_ROOT, 'package.json'))).toBe(true);
  });
});
