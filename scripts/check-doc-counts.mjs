#!/usr/bin/env node
/**
 * 文档计数一致性检查（CI 门禁）。
 *
 * 为什么需要它：CODE_WIKI.md「当前基线」与 handbook 各详解里写着「27 实体 / 17 控制器 /
 * 67 测试类」这类项目规模数字，但它们是手写基线，代码一变文档不会跟着变。此前已经漂过
 * 好几轮（实体 15→27、测试类 67→69 都是事后才发现）。手工核对会漏，所以固化成脚本门禁。
 *
 * ⚠️ 设计取舍（重要，避免误报）：
 *   1. **只锚定「当前基线」句，不扫全文**。文档里大量历史叙述会刻意写旧数（「旧稿记 12 实体」、
 *      「此前记的 40 测试类」），那些是变更史不是当前声明，扫全文会假红。每个断言只检查
 *      其 canonical 行（用 lineAnchor 正则锁定）。
 *   2. **只锁「结构性、低频变化」的事实**：实体 / 控制器 / 服务 / 仓库 / 测试类 / 页面 / 语言。
 *      这些要么不加，加了就该同步文档。
 *   3. **不锁「用例数」与「组件数」**：
 *      - 用例数随每次提交波动，文档自身明确写「用例数一律以实跑输出为准」（前端模块详解 §6.9）、
 *        「测试数变化只反映测了什么」（后端模块详解 §5.11）——锁了会制造持续 CI 噪音，违背文档哲学。
 *        用例数在 CODE_WIKI.md 基线句里保留为「以实跑输出为准」的参考值，不进本门禁。
 *      - 组件数是人工精选清单（§6.3 手列 24 个「公共组件」），其口径（排除 icons/ui/layout 等）
 *        无法从代码机械推导，锁了会假红；组件增减记在 §6.3 清单里。
 *   4. **应用文档自己的口径修正（curation）**：
 *      - 服务数 = 所有 `*Service.java` 减去 `CustomUserDetailsService`（Spring Security 适配器，
 *        非业务服务；CODE_WIKI §1 复核叙事已确认）。
 *      - 测试类数 = 所有 `*(Test|Tests).java` 减去 2 个共用支撑类
 *        `AuthTestSupport` / `CapturingStatementInspector`（CODE_WIKI 文末基线句已明确说明）。
 *
 * 判据：从**代码**实时数出权威计数（不依赖文档自报），再比对文档 canonical 行里的声明，
 * 不一致就报红。下次有人加了实体却没改文档，CI 立刻拦下。
 *
 * 用法：node scripts/check-doc-counts.mjs [目录或 .md 文件…]   默认 docs/ + CODE_WIKI.md
 *   --self-test   先跑内置自测，验证守卫逻辑本身没坏（防守卫静默失效）
 * 退出码：0 通过 / 1 有违规或自测失败（打印 file:line）
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// 计算权威计数（从代码实时数，不读文档）
// ---------------------------------------------------------------------------
function walk(dir, pred, out = []) {
  if (!fsExists(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'target') continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, pred, out);
    else if (pred(full)) out.push(full);
  }
  return out;
}
function fsExists(p) {
  try { statSync(p); return true; } catch { return false; }
}
function read(f) { return readFileSync(f, 'utf8'); }

const BE = path.join(ROOT, 'klearvoy-backend/src/main/java/com/klearvoy');
const BE_TEST = path.join(ROOT, 'klearvoy-backend/src/test/java/com/klearvoy');
const FE_APP = path.join(ROOT, 'klearvoy-web/app');
const FE_LOCALES = path.join(ROOT, 'klearvoy-web/i18n/locales');

function countEntities() {
  // 实体目录下的全部 .java 即实体（含 9 张 *_Translation 实体表）——与文档口径一致。
  const entDir = path.join(BE, 'entity');
  return walk(entDir, (f) => f.endsWith('.java')).length;
}
function countBySuffix(dir, suffix, exclude = []) {
  return walk(dir, (f) => {
    if (!f.endsWith(suffix)) return false;
    return !exclude.some((e) => f.includes(e));
  }).length;
}
function countTestClasses() {
  // 所有 *(Test|Tests).java 减去 2 个共用支撑类（非测试类）。
  const SUPPORT = ['AuthTestSupport.java', 'CapturingStatementInspector.java'];
  return walk(BE_TEST, (f) => {
    if (!/(Test|Tests)\.java$/.test(f)) return false;
    return !SUPPORT.some((s) => f.endsWith(s));
  }).length;
}
function countFePages() {
  return walk(FE_APP, (f) => f.endsWith('page.tsx')).length;
}
function countLocales() {
  if (!fsExists(FE_LOCALES)) return 0;
  return readdirSync(FE_LOCALES).filter((f) => /^[a-z]{2}\.ts$/.test(f)).length;
}

/** 实时权威计数。key 与下方 ASSERTIONS 对应（已应用文档口径修正）。 */
function computeCounts() {
  return {
    entities: countEntities(),
    controllers: countBySuffix(BE, 'Controller.java'),
    services: countBySuffix(BE, 'Service.java', ['ServiceImpl', 'ServiceTest', 'CustomUserDetailsService']),
    repositories: countBySuffix(BE, 'Repository.java'),
    testClasses: countTestClasses(),
    pages: countFePages(),
    locales: countLocales(),
  };
}

// ---------------------------------------------------------------------------
// 断言：每个规模事实锚定到文档里的 canonical 行
// ---------------------------------------------------------------------------
// lineAnchor：只在该正则命中的行里找「N[个|种|张]?单位词」，避开历史叙述里的旧数。
// unit：单位词（中文）。
// files：只考虑这些文件（相对仓库根）。
const ASSERTIONS = [
  { key: 'entities',     unit: '实体',   file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'controllers',  unit: '控制器', file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'services',     unit: '服务',   file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'repositories', unit: '仓库',   file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'testClasses',  unit: '测试类', file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'pages',        unit: '页面',   file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'locales',      unit: '语言',   file: 'CODE_WIKI.md',                 lineAnchor: /^当前基线：/, canonRe: /当前基线：([\s\S]*?)\s*\/\s*\*\*/ },
  { key: 'testClasses',  unit: '测试类', file: 'docs/handbook/后端模块详解.md', lineAnchor: /测试类.*用例/,  canonRe: /\*\*([^*]*?测试类[^*]*?用例)\*\*/ },
];

/** 在单份文档文本里，仅于 lineAnchor 命中的行中、且在 canonRe 捕获的 canonical 段里找
 *  「N 单位词」，返回 [{line, n}]。canonRe 把"当前基线"块从同行的历史叙述/旧数中隔离出来，
 *  避免误报「旧稿记 12 实体」「此前记的 40 测试类」这类变更史。 */
function findStated(text, unit, lineAnchor, canonRe) {
  const lines = text.split(/\r?\n/);
  const numPart = '\\*{0,2}(\\d+)\\*{0,2}';
  // CJK 无 \b 词边界，单位词后直接跟标点/汉字；容忍前导 **粗体** 与可选 个/种/张。
  const re = new RegExp(`${numPart}\\s*(?:个|种|张)?\\s*${unit}`, 'g');
  const out = [];
  lines.forEach((line, i) => {
    if (lineAnchor && !lineAnchor.test(line)) return;
    // 只取 canonical 段；若 canonRe 不匹配则该行无可断言内容（静默跳过，不误报）。
    const seg = canonRe ? (canonRe.exec(line)?.[1] ?? '') : line;
    if (!seg) return;
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(seg)) !== null) {
      out.push({ line: i + 1, n: parseInt(m[1], 10) });
    }
  });
  return out;
}

/** 纯函数：给定文档文本 + 期望值 + 断言，返回问题数组。供自测与真实运行共用。 */
function checkText(text, expected, assertion) {
  const found = findStated(text, assertion.unit, assertion.lineAnchor, assertion.canonRe);
  const problems = [];
  for (const f of found) {
    if (f.n !== expected) {
      problems.push(`声明 ${f.n} ${assertion.unit}，但代码实际为 ${expected}（第 ${f.line} 行）`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// 真实运行
// ---------------------------------------------------------------------------
function collect(root, out = []) {
  if (statSync(root).isFile()) {
    if (root.endsWith('.md')) out.push(root);
    return out;
  }
  for (const name of readdirSync(root).sort()) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = path.join(root, name);
    if (statSync(full).isDirectory()) collect(full, out);
    else if (name.endsWith('.md')) out.push(full);
  }
  return out;
}

function runSelfTest() {
  // 正确样本：canonical 行数字与期望值一致；另含一行历史叙述旧数（不应误报）。
  const good = [
    '旧稿记「13 Controller / 12 实体表」——与其自身清单矛盾。',
    '当前基线：后端 **27 实体 / 17 控制器 / 17 服务 / 27 仓库 / 67 测试类 / 27 页面 / 10 语言**。',
  ].join('\n');
  // 错误样本：canonical 行把实体写成 30（粗体包住整个短语，贴近真实写法）。
  const bad = '当前基线：后端 **30 实体 / 17 控制器 / 17 服务 / 27 仓库 / 67 测试类 / 27 页面 / 10 语言**。';
  const a = { key: 'entities', unit: '实体', file: '', lineAnchor: /^当前基线：/ };

  const pGood = checkText(good, 27, a);
  if (pGood.length !== 0) {
    console.error('✗ 自测失败：正确样本不应报错（含历史叙述旧数须被忽略），却报', pGood);
    return false;
  }
  const pBad = checkText(bad, 27, a);
  if (pBad.length === 0) {
    console.error('✗ 自测失败：错误样本应当报错，却通过');
    return false;
  }
  // 反向：期望值改成 30 时，bad 样本应通过（证明比对的是期望值而非写死）。
  const pBadReversed = checkText(bad, 30, a);
  if (pBadReversed.length !== 0) {
    console.error('✗ 自测失败：期望值=30 时 bad 样本应通过与 30 一致，却报', pBadReversed);
    return false;
  }
  return true;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    if (!runSelfTest()) process.exit(1);
    console.log('✓ 自测通过：守卫逻辑未失效（含历史叙述旧数被正确忽略）');
  }

  const counts = computeCounts();
  const roots = args.filter((a) => !a.startsWith('--'));
  if (roots.length === 0) roots.push('docs', 'CODE_WIKI.md');

  const files = roots.flatMap((r) => collect(path.resolve(ROOT, r)));
  const problems = [];
  let checked = 0;

  for (const a of ASSERTIONS) {
    const expected = counts[a.key];
    const fp = path.resolve(ROOT, a.file);
    if (!fsExists(fp)) continue;
    const rel = path.relative(ROOT, fp).split(path.sep).join('/');
    const ps = checkText(read(fp), expected, a);
    checked += 1;
    for (const p of ps) problems.push(`${rel}: ${p}`);
  }

  // 防空转：至少检查了若干断言，否则路径写错会静默通过
  if (checked < 5) {
    console.error(`✗ 只检查了 ${checked} 处计数断言（期望 ≥ 5）——路径或断言配置可能坏了，拒绝"静默通过"`);
    process.exit(1);
  }

  if (problems.length > 0) {
    console.error(`✗ 文档计数检查未通过，共 ${problems.length} 处：\n`);
    for (const p of problems) console.error('  ' + p);
    console.error(
      '\n修法：以代码实际数为准，把文档 canonical 行里的数字改成上面"代码实际为"的值；' +
      '或若文档数字才是真值（代码误增/误删），反向修正代码。',
    );
    process.exit(1);
  }

  console.log(
    `✓ 文档计数检查通过：实体 ${counts.entities} / 控制器 ${counts.controllers} / 服务 ${counts.services} / ` +
    `仓库 ${counts.repositories} / 测试类 ${counts.testClasses} / 页面 ${counts.pages} / 语言 ${counts.locales}，` +
    '文档 canonical 行声明一致（用例数/组件数按文档哲学不锁，见脚本头注释）',
  );
}

main();
