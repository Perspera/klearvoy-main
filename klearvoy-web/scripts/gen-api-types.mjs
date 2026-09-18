/**
 * 从契约快照生成前端类型（OP-77 的离线半边）
 *
 *   contract/openapi.json  ──(本脚本)──▶  lib/api-types.ts
 *
 * **不连后端、不需要口令** —— 契约快照已入仓，所以新 clone / CI 都能跑。
 * 需要更新契约时先 `npm run contract:pull`（那一步才连后端、才要 ADMIN）。
 *
 * ## 为什么产物要入仓
 *
 * 生成的类型是 `lib/api.ts` 的类型来源，而 `lib/api.ts` 被全站调用。
 * 若产物不入仓，则"能不能通过 `tsc`"就取决于"本机有没有先跑过一次生成"——
 * CI 与 IDE 会在**新 clone 上**看到一片"找不到类型名"，而不是一个明确的失败。
 * 入仓的代价是"可能过期"，这一点由 `lib/api-contract.test.ts` 的同步守卫兜住：
 * 改了契约快照却没重生成 → 守卫红（不是静默）。
 *
 * ## 用法
 *
 *   npm run contract:gen            # 写入 lib/api-types.ts
 *   node scripts/gen-api-types.mjs --check   # 只校验是否同步（守卫测试走这条）
 */

import { readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONTRACT_PATH = resolve(ROOT, 'contract/openapi.json');
export const TYPES_PATH = resolve(ROOT, 'lib/api-types.ts');

/**
 * 生成产物文件内容（含抬头）。
 *
 * 抬头里写"不要手改"是必要的：生成产物被手改后，下次生成会**静默**把它覆盖回去，
 * 而覆盖发生在"有人重跑生成"时——中间这段时间里改动是生效的，于是出现
 * "本地好、别人拉下来就没了"这类最难查的差异。
 */
export async function buildApiTypes() {
  const spec = JSON.parse(await readFile(CONTRACT_PATH, 'utf8'));
  const ast = await openapiTS(spec);
  const body = astToString(ast);

  const header = [
    '/**',
    ' * 本文件由 `npm run contract:gen` 从 `contract/openapi.json` 生成 —— **不要手改**。',
    ' * 契约变更流程：改后端 → `npm run contract:pull`（连运行中的后端，需 ADMIN）→',
    ' * `npm run contract:gen` → 提交 contract/openapi.json 与 lib/api-types.ts 两个文件。',
    ' *',
    ' * 为什么要有这层：此前这些类型是手写在 `lib/api.ts` 里的，与后端契约漂移时没有任何报错，',
    ' * 只会在运行时表现为"字段是 undefined"，或逼调用方写 `as unknown as` 把类型系统关掉。',
    ' * 生成之后，契约漂移会变成 `tsc` 错误。',
    ' *',
    ' * 守卫：lib/api-contract.test.ts（产物与快照必须同步 + 关键字段必须在场）。',
    ' */',
    '',
  ].join('\n');

  return `${header}${body}`;
}

/** 本文件是否被当作 CLI 直接执行（被测试 import 时不执行下面这段）。 */
async function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return (await realpath(process.argv[1])) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (await isDirectRun()) {
  const generated = await buildApiTypes();

  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = await readFile(TYPES_PATH, 'utf8');
    } catch {
      console.error(`✗ ${TYPES_PATH} 不存在 —— 跑 npm run contract:gen 生成它`);
      process.exit(1);
    }
    if (current !== generated) {
      console.error('✗ lib/api-types.ts 与 contract/openapi.json 不同步');
      console.error('  跑 npm run contract:gen 重新生成，然后提交');
      process.exit(1);
    }
    console.log('✓ lib/api-types.ts 与契约快照同步');
  } else {
    await writeFile(TYPES_PATH, generated, 'utf8');
    console.log(`✓ 已生成 ${TYPES_PATH}`);
  }
}
