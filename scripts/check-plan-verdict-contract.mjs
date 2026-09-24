#!/usr/bin/env node
// =============================================================================
// 守卫：上线预检的**结论通道唯一性**（OP-109）。
//
// 为什么需要它
// ------------
// 2026-09-24 真机：`./deploy/release.ps1 plan` 判定出 4 个破坏性迁移后，远端打出
//
//     [ERROR] 脚本在 /opt/klearvoy/release.sh:1241 处失败（exit=1）
//
// 这行是**误报**。`plan` 是只读预检，它成功得出了结论 `destructive`；只是 `cmd_plan`
// 把 `check_pending_migrations` 的"设计性 return 1"原样当成自己的退出码返回，
// `set -Eeuo pipefail` 于是触发 `trap on_err ERR`，打出一行通用失败文案。
// `1241` 是 `main()` 里 `plan) cmd_plan ;;` 这个 case 臂的行号（trap 里
// `${BASH_LINENO[0]}` 指向**调用方**），不是错误点 —— 也就是说这个数字**永远**是 1241，
// 与真实故障位置无关。
//
// 根因是**语义超载**：同一个退出码既表示"预检本身跑没跑完"，又被借去表达"结论是拒绝上线"。
// 操作者只看到 `[ERROR] …失败（exit=1）`，无法区分"预检崩了"和"预检说不能上线"。
//
// 契约：`cmd_plan` 的退出码**只**表示"预检本身跑没跑完"；结论**只**由 `PLAN_*` 表达。
//
// ⚠️ 而这条契约有个**必须一起守住的反向约束**：
// `check_pending_migrations` 的 `return 1` **不能**改成恒 0 —— `cmd_deploy` 的
//
//     check_pending_migrations "$STAGED_JAR" || die "待跑迁移未通过安全检查"
//
// 正是靠那个非零码兜住破坏性迁移。把函数改成恒 0，等于"消灭那行 ERROR"的同时
// **静默放行 DROP COLUMN**（MySQL DDL 隐式提交、删掉的列只能靠备份恢复）。
// 所以本守卫**同时**钉住两侧：plan 侧不许再借退出码，deploy 侧的耦合不许被拆。
//
// 判据（四条刻意独立 —— 任一条失效都不会被另外三条掩盖）
// ------------------------------------------------------
//   R1 `cmd_plan` 体内不得出现把 `check_pending_migrations` 的返回码**原样**冒泡的写法
//      （`return $rc` / `return "$rc"`）。允许的是"非设计内的非零码照旧冒泡"那种**过滤后**
//      的返回（本仓写法：`if (( rc > 1 )); then … return "$rc"; fi`）。
//   R2 `cmd_plan` 必须以 `return 0` 收尾（结论不借退出码）。
//   R3 `cmd_plan` 体内必须仍打印 **4** 条 `PLAN_*`（防空转：把函数掏空也能满足 R1/R2）。
//   R4 反向耦合：`check_pending_migrations` 仍恰好有 **2** 处 `return 1`（真·破坏性 +
//      fail-closed），且 `cmd_deploy` 仍用 `|| die` 依赖它。
//   R5 `cmd_plan` 必须保留"非设计内非零码照旧冒泡"的过滤分支（`rc > 1` 判定）。
//      ⚠️ 这条是变异验红**反过来**补上的：R1/R2 只保证"不裸冒泡 `$rc`、以 `return 0` 收尾"，
//      而**删掉整个过滤分支**同样满足 R1+R2（少了一段代码而已）—— 于是 `cmd_plan` 变成
//      "无论 `check_pending_migrations` 返回什么（哪怕 2/127）都返回 0"，真故障被咽成 `ok`。
//      R1 抓"原样冒泡"，R5 抓"一律吞掉"，两个方向都要堵。
//
// ⚠️ 为什么不用纯 grep：R1 那条判据若写成"体内有 `return $rc` 就红"，一个等价写法
//    （`local r=$?; return $r`）就能绕过；而写成"只要出现 `return` 就红"会把 R4 分支误报。
//    所以这里**按函数体切片 + 只认具体形态**，并且允许本仓已知的安全形态。
//
// ⚠️ 数字是**时点量**，别当"现状"读：OP-109 落地时实测 R3=4 条 / R4=2 处。
//    为了让"扫描路径失效"不变成"静默全绿"，下面有：
//      ① `--self-test`：对 6 个内联样例（三绿三红）断言；
//      ② **防空转下限**：解析不到 `cmd_plan` / `check_pending_migrations` 函数体即判失败
//         （"失效的守卫比没有守卫更危险"——本仓 §守卫设计 第 2 条）。
//
// 用法：node scripts/check-plan-verdict-contract.mjs [--self-test]
// 退出码：0 通过 / 1 有问题（含自检失败）
// =============================================================================
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const RELEASE_SH = join(REPO_ROOT, 'deploy', 'release.sh');

// 时点量（OP-109 落地时实测）：`cmd_plan` 里 3 条定值 + `PLAN_VERDICT` 三个分支各 1 条 = 6 条
// `printf`；`check_pending_migrations` 有 2 处 `return 1`。
// ⚠️ 这里数的是 **printf 行数**而不是"变量种数"：`PLAN_VERDICT` 有 unknown/destructive/ok 三个
//    分支，运行时只走一个 —— 所以断言的形状是"4 个变量名各自至少被打印一次"（R3a）**加上**
//    "总条数不低于 6"（R3b 防空转）。改写这两处数字前请同步 docs/handbook/优化点.md 的 OP-109 行。
const EXPECT = { planVarNames: ['PLAN_PENDING', 'PLAN_HARD', 'PLAN_FRESH_DB', 'PLAN_VERDICT'], planPrintfs: 6, hardReturns: 2 };

// 把 `name() {` 到顶格 `}` 之间的函数体切出来。
// ⚠️ 本仓两个函数体内都没有嵌套的顶格 `}`（缩进一律 ≥2 空格），所以这个朴素切片是可靠的；
//    切不出来就返回空串，由调用方判失败 —— 绝不"切不出来就当通过"。
export function bodyOf(text, name) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`${name}() {`));
  if (start === -1) return '';
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') return lines.slice(start + 1, i).join('\n');
  }
  return '';
}

// R1：体内是否有"把 rc 原样冒泡"的写法。
// 认三种等价形态：`return $rc` / `return "$rc"` / `return ${rc}`。
// 但**排除**本仓那条安全形态 —— `return "$rc"` 出现在 `if (( rc > 1 ))` 分支里（带过滤）。
export function rawRcBubbles(body) {
  const hits = [];
  const lines = body.split('\n');
  let inGuardedBranch = false;
  for (const line of lines) {
    const t = line.trim();
    if (/^if\s*\(\(\s*rc\s*>\s*1\s*\)\)/.test(t)) inGuardedBranch = true;
    // 过滤分支以 `fi` 收尾；`return` 出现在 fi 之前就算被过滤过。
    if (t === 'fi') inGuardedBranch = false;
    if (/^return\s+("?\$\{?rc\}?"?)\s*$/.test(t) && !inGuardedBranch) hits.push(t);
  }
  return hits;
}

// 剥掉 shell 注释行（`^ *#'` 开头），但**保留 shebang 与字符串里的 `#`**。
// ⚠️ 这一步是必需的，不是洁癖：本仓的注释密度很高，而 `cmd_plan` 的注释里**原文照抄**了
//    `check_pending_migrations "$STAGED_JAR" || die "待跑迁移未通过安全检查"` 这句 ——
//    不剥注释，R4 会被**注释里那句话**骗成"耦合还在"（变异 M-E 实测暴露）。
//    「会误报/漏报的守卫迟早被关掉」，所以先剥再判。
export function stripShellComments(text) {
  return text
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');
}

export function audit({ sh }) {
  const problems = [];
  const plan = bodyOf(sh, 'cmd_plan');
  const check = bodyOf(sh, 'check_pending_migrations');
  const deploy = stripShellComments(bodyOf(sh, 'cmd_deploy'));

  // 防空转下限：切不出函数体 = 扫描/切片失效，不是"通过"。
  if (!plan) {
    problems.push('R0 切不出 `cmd_plan()` 函数体 —— 更像"切片失效"而不是"函数没了"，先查 bodyOf()');
  }
  if (!check) {
    problems.push('R0 切不出 `check_pending_migrations()` 函数体 —— 同上');
  }
  if (!deploy) {
    problems.push('R0 切不出 `cmd_deploy()` 函数体 —— 同上');
  }
  if (problems.length) return problems;

  // R1：结论不借退出码
  for (const h of rawRcBubbles(plan)) {
    problems.push(
      `R1 \`cmd_plan\` 里出现 \`${h}\` —— 把 check_pending_migrations 的返回码原样冒泡，` +
        '会让"结论是拒绝上线"被 on_err 记成"脚本失败"（OP-109）。' +
        '允许的只有 `if (( rc > 1 )); then … return "$rc"; fi` 这种**过滤后**的返回。'
    );
  }

  // R2：必须以 return 0 收尾（允许最后几行是注释/空行）
  const tail = plan.split('\n').filter((l) => l.trim() !== '').slice(-1)[0]?.trim() ?? '';
  if (tail !== 'return 0') {
    problems.push(
      `R2 \`cmd_plan\` 结尾是 \`${tail || '<空>'}\`，不是 \`return 0\` —— ` +
        '结论只由 PLAN_* 表达，退出码只表示"预检本身跑没跑完"。'
    );
  }

  // R3：防空转 —— 结论行不许被顺手删掉。
  // ⚠️ 两条判据理由不同，都要：
  //   R3a「4 个变量名各自至少被打印一次」—— 保**完整性**（少一个变量，本地就解析不到那条结论）。
  //   R3b「printf 总数不低于 6」—— 保**输出通道没被掏空**（防止把 printf 改成 echo 之类的
  //        等价改写触发误报，所以不下"恰好等于 6"，只守下限）。
  // ⚠️ 两条都必须数**实际 printf 行**，不能数 `PLAN_` 出现次数：`cmd_plan` 里有大段注释在
  //    **说明** `PLAN_VERDICT`（本仓注释密度高），按出现次数数会严重高估 —— 变异验红暴露过
  //    这一点（删掉 3 条 `printf` 后仍有 7 处提及，R3 照样绿）。
  const printed = new Set(
    (plan.match(/^\s*printf\s+'(PLAN_[A-Z_]+)=/gm) || []).map((l) => l.trim().replace(/^printf\s+'/, '').replace(/=.*$/, ''))
  );
  const missing = EXPECT.planVarNames.filter((v) => !printed.has(v));
  if (missing.length) {
    problems.push(
      `R3a \`cmd_plan\` 没有打印 ${missing.join(' / ')} —— ` +
        '本地 `Get-RemotePlan` 只认这些机器可读行，少一个就有一个结论拿不到。'
    );
  }
  const printfCount = (plan.match(/^\s*printf\s+'PLAN_[A-Z_]+=/gm) || []).length;
  if (printfCount < EXPECT.planPrintfs) {
    problems.push(
      `R3b \`cmd_plan\` 里只有 ${printfCount} 条 PLAN_* 的 printf（下限 ${EXPECT.planPrintfs}）—— ` +
        '判为"输出通道被掏空"而不是"通过"。⚠️ 这条数的是 printf 行数而不是 PLAN_ 出现次数' +
        '（按出现次数数会被注释里的说明骗过）。'
    );
  }

  // R5：过滤分支必须还在 —— 否则"一律吞掉"（变异 B 暴露的洞）
  if (!/if\s*\(\(\s*rc\s*>\s*1\s*\)\)/.test(plan)) {
    problems.push(
      'R5 `cmd_plan` 里找不到 `if (( rc > 1 ))` 过滤分支 —— ' +
        'R1/R2 只保证"不裸冒泡、以 return 0 收尾"，**删掉整段过滤同样满足它们**，' +
        '于是 check_pending_migrations 返回任何非零码（含 2/127 这类真故障）都被咽成 ok。' +
        '结论不借退出码 ≠ 一律吞掉退出码。'
    );
  }

  // R4：反向耦合 —— 别为了消灭那行 ERROR 而把 check_pending_migrations 改成恒 0
  const hardReturns = (check.match(/^\s*return 1\s*$/gm) || []).length;
  if (hardReturns !== EXPECT.hardReturns) {
    problems.push(
      `R4 \`check_pending_migrations\` 有 ${hardReturns} 处 \`return 1\`（期望 ${EXPECT.hardReturns}：` +
        '真·破坏性未授权 + jar 解析失败 fail-closed）。' +
        '⚠️ 改它不是"让提示更友好"，是**拆掉 deploy 的兜底**。'
    );
  }
  if (!/check_pending_migrations[^\n]*\|\|[^\n]*die/.test(deploy)) {
    problems.push(
      'R4 `cmd_deploy` 里找不到 `check_pending_migrations … || die …` —— ' +
        'deploy 的破坏性迁移拦截靠它，删掉等于静默放行 DROP COLUMN。'
    );
  }

  return problems;
}

export function runSelfTest() {
  const mk = ({ plan, check, deploy }) =>
    [
      'cmd_plan() {',
      plan,
      '}',
      'check_pending_migrations() {',
      check,
      '}',
      'cmd_deploy() {',
      deploy,
      '}',
    ].join('\n');

  const goodPlan = [
    '  local rc=0',
    '  check_pending_migrations "$x" || rc=$?',
    '  if (( rc > 1 )); then',
    '    return "$rc"',
    '  fi',
    "  printf 'PLAN_PENDING=%s\\n' 1",
    "  printf 'PLAN_HARD=%s\\n' 1",
    "  printf 'PLAN_FRESH_DB=%s\\n' 0",
    '  if (( LAST_HARD_COUNT < 0 )); then',
    "    printf 'PLAN_VERDICT=unknown\\n'",
    '  elif (( LAST_HARD_COUNT > 0 )); then',
    "    printf 'PLAN_VERDICT=destructive\\n'",
    '  else',
    "    printf 'PLAN_VERDICT=ok\\n'",
    '  fi',
    '  return 0',
  ].join('\n');
  const goodCheck = ['  return 1', '  return 1', '  return 0'].join('\n');
  const goodDeploy = '  check_pending_migrations "$j" || die "未通过"';

  const cases = [
    // [说明, 源码, 期望 problems 数]
    ['好样例（过滤后冒泡 + return 0 + 4 条 PLAN_* + 2 处 return 1）', mk({ plan: goodPlan, check: goodCheck, deploy: goodDeploy }), 0],
    // R1 与 R2 会**同时**命中：把结尾 `return 0` 改成裸冒泡，既违反 R1（借退出码表达结论）
    // 又违反 R2（结尾不是 return 0）。这是**有意保留**的双报 —— 判据独立、不许互相掩盖。
    ['R1 裸冒泡 return $rc（同时违反 R2）', mk({ plan: goodPlan.replace('  return 0', '  return $rc'), check: goodCheck, deploy: goodDeploy }), 2],
    ['R1 裸冒泡 return "$rc"（带引号，同时违反 R2）', mk({ plan: goodPlan.replace('  return 0', '  return "$rc"'), check: goodCheck, deploy: goodDeploy }), 2],
    // 只违反 R1、不违反 R2：函数体中间多一处裸冒泡，结尾仍是 return 0。
    ['R1 中间裸冒泡 + 结尾仍 return 0（只红 R1）', mk({ plan: goodPlan.replace('  return 0', '  return "$rc"\n  return 0'), check: goodCheck, deploy: goodDeploy }), 1],
    ['R2 结尾不是 return 0', mk({ plan: goodPlan.replace('  return 0', '  return 1'), check: goodCheck, deploy: goodDeploy }), 1],
    ['R3a 少打印一个变量（PLAN_FRESH_DB）→ 同时触发 R3b 下限', mk({ plan: goodPlan.replace(/^ *printf 'PLAN_FRESH_DB=[^\n]*\n/m, ''), check: goodCheck, deploy: goodDeploy }), 2],
    ['R3 只剩 3 条 PLAN_*（删 3 条 printf）', mk({ plan: goodPlan.replace(/^ *printf 'PLAN_(PENDING|HARD|FRESH_DB)=[^\n]*\n/mg, ''), check: goodCheck, deploy: goodDeploy }), 2],
    // R3 的两条判据会同时命中（少变量 → 既有缺变量又不够条数），这是有意保留的双报。
    ['R3 掏空（只剩 1 条 PLAN_VERDICT）→ R3a 三个缺 + R3b 下限', mk({ plan: goodPlan.replace(/^ *printf 'PLAN_(PENDING|HARD|FRESH_DB)=[^\n]*\n/mg, '').replace(/^ *(if|elif|else|fi).*\n/gm, '').replace(/^ *printf 'PLAN_VERDICT=(unknown|destructive)[^\n]*\n/gm, ''), check: goodCheck, deploy: goodDeploy }), 4],
    ['R4 check 只剩 1 处 return 1（拆掉 deploy 兜底）', mk({ plan: goodPlan, check: ['  return 1', '  return 0'].join('\n'), deploy: goodDeploy }), 1],
    ['R4 deploy 不再 || die', mk({ plan: goodPlan, check: goodCheck, deploy: '  check_pending_migrations "$j"' }), 1],
    // R4 的 deploy 判据必须**先剥注释**：把 `|| die` 那句原文放进注释里，不得算耦合还在。
    ['R4 `|| die` 只出现在注释里（剥注释后应红）', mk({ plan: goodPlan, check: goodCheck, deploy: '  # check_pending_migrations "$j" || die "x"\n  check_pending_migrations "$j"' }), 1],
    // R5：删掉整段过滤分支 —— R1/R2 都满足（不裸冒泡、以 return 0 结尾），只有 R5 能抓。
    // R5：删掉整段过滤分支 —— R1/R2/R3 都满足（不裸冒泡、以 return 0 结尾、printf 齐备），
    // 只有 R5 能抓。这是变异 B 暴露的洞：**"结论不借退出码"≠"一律吞掉退出码"**。
    ['R5 删掉 rc>1 过滤分支（一律吞掉，只红 R5）', mk({ plan: [
      '  local rc=0',
      '  check_pending_migrations "$x" || rc=$?',
      "  printf 'PLAN_PENDING=%s\\n' 1",
      "  printf 'PLAN_HARD=%s\\n' 1",
      "  printf 'PLAN_FRESH_DB=%s\\n' 0",
      '  if (( LAST_HARD_COUNT < 0 )); then',
      "    printf 'PLAN_VERDICT=unknown\\n'",
      '  elif (( LAST_HARD_COUNT > 0 )); then',
      "    printf 'PLAN_VERDICT=destructive\\n'",
      '  else',
      "    printf 'PLAN_VERDICT=ok\\n'",
      '  fi',
      '  return 0',
    ].join('\n'), check: goodCheck, deploy: goodDeploy }), 1],  ];

  const problems = [];
  for (const [name, src, want] of cases) {
    const got = audit({ sh: src }).length;
    if (got !== want) problems.push(`${name}：期望 ${want} 个问题，实际 ${got}`);
  }

  if (problems.length) {
    console.error('✗ 自检失败：');
    for (const p of problems) console.error('    ' + p);
    return 1;
  }
  console.log(
    '✓ 自检通过（好样例绿；R1 两种裸冒泡 / R2 结尾 / R3 掏空 / R4 拆兜底两种 + 注释伪装 / R5 删过滤 —— 九种坏样例全红在期望的判据上）'
  );
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const problems = audit({ sh: readFileSync(RELEASE_SH, 'utf8') });
  if (problems.length === 0) {
    console.log(
      `✓ 预检结论只走 PLAN_*（cmd_plan 以 return 0 收尾、4 条 PLAN_* 齐备；` +
        `check_pending_migrations 的 ${EXPECT.hardReturns} 处 return 1 与 cmd_deploy 的 || die 耦合完好）`
    );
    process.exit(0);
  }

  console.error(`✗ 预检结论通道契约有 ${problems.length} 处问题：`);
  for (const p of problems) console.error('    ' + p);
  process.exit(1);
}

// 仅在被直接执行时跑主流程；被 import 时只暴露 bodyOf / rawRcBubbles / audit（供变异验证用）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
