// 守卫：两个编排层的**选项集必须对等**（release.ps1 传给远端的 flag ⊆ release.sh 接受的 flag）。
//
// 为什么需要它（2026-10-26 审查实证）：
//   `release.sh` 在 `b921e48` 里把 `--skip-backend` 全链路修通了（`cmd_plan` 早退打
//   `PLAN_SKIPPED=1`、`cmd_deploy` 不换 jar），但**只改了 .sh**：
//     · `release.ps1` 的 `Invoke-PlanOnly` 在入口硬拒 `-SkipBackend`（"plan 需要后端 jar"）；
//     · `Get-RemotePlan` 拼远端命令时只写 `plan --staged-jar`，**从不传 `--skip-backend`**。
//   ⇒ `PLAN_SKIPPED=1` 这条能力**经 ps1 走不到**：本地开关存在、服务器侧也实现了，
//     但中间的编排层没接线。这类"半截能力"最坏的地方是它**看起来是通的**——用法里有这个
//     开关、远端也确实支持，只有真跑起来才发现本地先把你拒了。
//
//   根因是结构性的：deploy job 里已有十来个静态守卫（合计 4000+ 行），
//   **没有一行校验两侧的选项集** —— `check-plan-verdict-contract.mjs` 只读 `release.sh`，
//   `check-ps-*.mjs` 只读 `release.ps1`。两份实现各自"自洽"，端到端却接不上。
//
// 规则（三条，少一条都留着同一类缺口）：
//   R0 **防空转**：切不出 `main()`、或切出的 case 分支数为 0 ⇒ 判"扫描失效"，不判通过。
//      失效的守卫比没有守卫更危险 —— 它会报绿（§守卫设计 第 2 条）。
//   R1 **ps1 → sh**（防"传了远端不认的参数"）：`release.ps1` 往远端命令串里追加的每个
//      `--flag`，必须在 `release.sh#main()` 的 `case` 分支里有对应项。否则远端会
//      `die "未知参数：…"` —— 本地一路顺，到服务器最后一步才炸。
//   R2 **sh → ps1**（防"只在服务器侧可用"，也就是上面那次的漂移方向）：`release.sh` 接受、
//      但 `release.ps1` 从不传的 flag，必须在 `SH_ONLY` 里**登记理由**。没登记就报红，
//      逼人做一次决定：是接上，还是承认它只是运维手工入口。
//      ⚠️ 只做 R1 的单向规则**堵不住**这次的缺陷 —— 漂移方向恰好是"sh 有、ps1 没有"。
//   R3 **白名单防腐**：`SH_ONLY` 里的 flag 一旦被 ps1 接上，就报红要求删登记。
//      否则白名单会随时间变成"什么都能塞"的垃圾桶，R2 随即失效。
//
// ⚠️ 提取的是**语义动作**、不是任意 `--xxx`（本守卫最容易写错的地方）：
//   ps1 里 `--` 还出现在 `tsc --noEmit`、`npm ci --no-audit --no-fund`、
//   `certbot certonly --webroot`、`certbot --nginx` 上 —— 它们**不是**发版脚本的选项。
//   全文件扫 `--[a-z-]+` 会把这些当成远端 flag，R1 立刻假红一批。
//   ⇒ 只认"往远端命令串里追加"这一动作：行内出现 `$remote =` / `$remote +=` / `$a =` / `$a +=`。
//   （先剥注释：`.ps1` 的解释性注释大量原文引用 flag，不剥会重复命中。）
//
// 用法：
//   node scripts/check-orchestrator-parity.mjs --self-test   # 先自检：坏样例必红、好样例必绿
//   node scripts/check-orchestrator-parity.mjs                # 正式扫描
//
// ⚠️ 扫描根用 `import.meta.url` 定位，不用 `process.cwd()`（CI 与本机 cwd 不同）。
// ⚠️ 本守卫与 `check-plan-verdict-contract.mjs` **职责不重叠、不可互相替代**：
//    那个守的是"迁移预检的结论契约"（`check_pending_migrations` 恰好 2 处 `return 1`、
//    `cmd_deploy` 用 `|| die` 依赖它），是破坏性迁移的最后一道闸；本守卫只管选项集对等。

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, relative, sep } from 'node:path';
import { stripComments } from './check-deploy-next-steps.mjs';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const PS1 = join(REPO_ROOT, 'deploy', 'release.ps1');
const SH = join(REPO_ROOT, 'deploy', 'release.sh');

// sh 独有、ps1 刻意不透传的开关。每条都必须写清"为什么 ps1 不需要它"——
// 这一行的存在感是"做过一次决定"，不是"暂时没接"。
export const SH_ONLY = new Map([
  ['--skip-db-backup', '只在服务器侧有意义：本地判断不了线上备份盘状态与保留份数'],
  ['--no-system-upgrade', '系统包升级只发生在服务器侧，本地没有对应开关'],
  ['--staged-web', '手工只换前端的运维入口（产物由人先传好）；ps1 走 deploy 时用 -SkipBackend 表达「只换前端」'],
  ['--help', 'sh 侧的用法入口；ps1 有独立的 help 子命令与参数校验'],
]);

// 防空转下限（现状 ps1 12 个 / sh 16 个，取保守值）。低于它判"扫描失效"。
const FLOOR = { ps1Flags: 10, shFlags: 12 };

// ps1 里"往远端命令串追加"的动作。⚠️ 必须按**行内出现**匹配、不能行首锚定：
// `if ($AllowDestructive) { $remote += ' --allow-destructive' }` 这类单行 if 最常见。
//
// ⚠️ 这里认的是**变量名约定**，不是任意变量：远端命令串叫 `$remote`、ssh 参数数组叫 `$a`。
//    这是既有代码本来就有的写法（`Invoke-Deploy` / `Invoke-Init` 都拼在 `$remote` 里）。
//    新代码要拼远端选项就沿用这两个名字 —— 别另起 `$planCmd` 之类，那会让本守卫漏看。
const PS1_APPEND_RE = /\$(?:script:)?(?:remote|a)\s*\+?=/;
const FLAG_RE = /--[a-z][a-z0-9-]*/g;

// case 臂的一行：`--yes|-y) …` / `-h|--help) …` / `--keep) …`
// 组 1 只到 `)` 为止 —— 行尾 `${1:?--keep 需要数值}` 是提示文案，不是选项。
const CASE_RE = /^\s*((?:--?[A-Za-z][\w-]*)(?:\s*\|\s*(?:--?[A-Za-z][\w-]*))*)\)/;

// ----------------------------------------------------------------- 提取
/** ps1 传给远端的 flag（Map: flag → [行号]）。先剥注释，再只认追加动作所在行。 */
export function ps1RemoteFlags(rawText) {
  const stripped = stripComments(rawText, 'ps1');
  const out = new Map();
  stripped.split('\n').forEach((line, idx) => {
    if (!PS1_APPEND_RE.test(line)) return;
    for (const m of line.matchAll(FLAG_RE)) {
      if (!out.has(m[0])) out.set(m[0], []);
      out.get(m[0]).push(idx + 1);
    }
  });
  return out;
}

/** 切出 `name() { … }` 的函数体。返回 { text, startLine }（startLine = 体首行的 1-based 行号）。 */
export function bodyOf(text, name) {
  const lines = text.split('\n');
  const re = new RegExp(`^\\s*(?:function\\s+)?${name}\\s*\\(\\)\\s*\\{`);
  const start = lines.findIndex((l) => re.test(l));
  if (start < 0) return null;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\}\s*$/.test(lines[i])) {
      return { text: lines.slice(start + 1, i).join('\n'), startLine: start + 2 };
    }
  }
  return null;
}

/** `main()` 体里 case 分支接受的**长** flag（Map: flag → [文件行号]）。短别名 -y/-h 不计。 */
export function shCaseFlags(bodyText, startLine = 1) {
  const out = new Map();
  bodyText.split('\n').forEach((line, idx) => {
    const m = line.match(CASE_RE);
    if (!m) return;
    for (const f of m[1].match(/--[a-z][a-z0-9-]*/g) || []) {
      if (!out.has(f)) out.set(f, []);
      out.get(f).push(startLine + idx);
    }
  });
  return out;
}

// ----------------------------------------------------------------- 审计
export function audit({ ps1Text, shText, shOnly = SH_ONLY }) {
  const problems = [];
  const ps1 = ps1RemoteFlags(ps1Text);

  // 只对 `main()` 体剥注释：整份 release.sh 里有多处 heredoc（内嵌 Python），
  // 逐字符扫描器会把 heredoc 里的引号当字符串起始，可能吞掉后面的 case 臂。
  // 缩小作用域是最省事也最稳的规避 —— main() 体内没有 heredoc。
  const main = bodyOf(shText, 'main');
  if (main === null) {
    problems.push('R0 切不出 `main()` 函数体 —— 更像"切片失效"而不是函数没了，先查 bodyOf()');
    return { problems, ps1, shAccepted: new Map() };
  }
  const shAccepted = shCaseFlags(stripComments(main.text, 'sh'), main.startLine);
  if (shAccepted.size === 0) {
    problems.push('R0 `main()` 里一个 `--flag` 的 case 分支都没扫到 —— 判为扫描失效');
  }
  if (ps1.size === 0) {
    problems.push('R0 release.ps1 里一个远端 flag 都没扫到 —— 判为扫描失效（查 PS1_APPEND_RE）');
  }

  // R1：ps1 传的，sh 必须认
  for (const [flag, lines] of ps1) {
    if (shAccepted.has(flag)) continue;
    problems.push(
      `R1 release.ps1 第 ${lines.join(',')} 行把 \`${flag}\` 传给远端，但 release.sh#main() 没有这个 case 分支` +
        ` —— 远端会 die "未知参数"`
    );
  }

  // R2：sh 认的，ps1 要么传、要么登记
  for (const [flag, lines] of shAccepted) {
    if (ps1.has(flag) || shOnly.has(flag)) continue;
    problems.push(
      `R2 release.sh 第 ${lines.join(',')} 行接受 \`${flag}\`，但 release.ps1 从不传它、也没在 SH_ONLY 登记` +
        ` —— 这条能力「经 ps1 走不到」`
    );
  }

  // R3：白名单防腐
  for (const flag of shOnly.keys()) {
    if (!ps1.has(flag)) continue;
    problems.push(
      `R3 SH_ONLY 里登记为"ps1 不透传"的 \`${flag}\`，其实已被 release.ps1 第 ${ps1.get(flag).join(',')} 行传了` +
        ` —— 请删掉 SH_ONLY 里那行登记`
    );
  }

  return { problems, ps1, shAccepted };
}

// ----------------------------------------------------------------- 自检
export function runSelfTest() {
  const problems = [];

  const goodSh = [
    'main() {',
    '  while (( $# > 0 )); do',
    '    case "$1" in',
    '      --dry-run) DRY_RUN=1 ;;',
    '      --yes|-y) ASSUME_YES=1 ;;',
    '      --skip-backend) SKIP_BACKEND=1 ;;',
    '      --keep) shift; KEEP_BACKUPS="${1:?--keep 需要数值}" ;;',
    '      --staged-jar) shift; STAGED_JAR="${1:?--staged-jar 需要路径}" ;;',
    '      -h|--help) usage; return 0 ;;',
    '    esac',
    '    shift',
    '  done',
    '}',
  ].join('\n');

  // 与 goodSh 一一对应（多一个 --help 由 shOnly 登记）——「好样例必绿」才有意义。
  const goodPs1 = [
    'function Get-RemotePlan {',
    '    $a = New-SshArgs',
    '    $remote = "bash \'release.sh\' plan --staged-jar \'/tmp/x.jar\'"',
    '    if ($SkipBackend) { $remote += \' --skip-backend\' }',
    '    $a += $remote',
    '    if ($DryRun)  { $remote += \' --dry-run\' }',
    '    if ($Yes)     { $remote += \' --yes\' }',
    '    if ($Keep -gt 0) { $remote += " --keep $Keep" }',
    '}',
  ].join('\n');

  const baseOnly = new Map([['--help', '自检用']]);
  const count = (ps1Text, shText, shOnly) => audit({ ps1Text, shText, shOnly }).problems;

  // ① 好样例：0 问题。⚠️ 特意塞了三处"看起来像 flag 但不是远端选项"的东西 ——
  //    它们正是真实文件里会让守卫假红的形态（见文件头）。
  const noisyButClean = [
    "    Invoke-External -Exe 'npx.cmd' -Arguments @('tsc', '--noEmit')",
    "    Invoke-External -Exe 'npm.cmd' -Arguments @('ci', '--no-audit', '--no-fund')",
    "    Write-Host '  3) certbot certonly --webroot -d a.com'",
    '    # 注释里提到 --fake-flag 也不算（先剥注释）',
  ].join('\n');
  const g1 = count(goodPs1 + '\n' + noisyButClean, goodSh, baseOnly);
  if (g1.length !== 0) problems.push(`好样例应 0 问题，实际 ${g1.length} 条：${g1[0]}`);

  // ② R1 坏样例：ps1 多传一个 sh 不认的 flag
  const b1 = count(goodPs1 + "\n    $remote += ' --fake-flag'", goodSh, baseOnly);
  const b1r1 = b1.filter((p) => p.startsWith('R1'));
  if (b1r1.length !== 1 || !b1r1[0].includes('--fake-flag')) {
    problems.push(`R1 坏样例应恰好抓 1 处 --fake-flag，实际 ${b1r1.length} 条`);
  }
  if (b1.some((p) => /--noEmit|--no-audit|--webroot/.test(p))) {
    problems.push('R1 把 tsc/npm/certbot 的选项误当远端 flag 了 —— 提取规则漏了"只看追加动作"');
  }

  // ③ R2 坏样例：sh 多一个 ps1 不传的 flag，且未登记
  const shWithExtra = goodSh.replace('      -h|--help)', '      --new-flag) X=1 ;;\n      -h|--help)');
  const b2 = count(goodPs1, shWithExtra, baseOnly);
  if (b2.filter((p) => p.startsWith('R2') && p.includes('--new-flag')).length !== 1) {
    problems.push(`R2 坏样例应恰好抓 1 处 --new-flag，实际 ${b2.filter((p) => p.startsWith('R2')).length} 条 R2`);
  }

  // ④ R2 白名单：同一个 flag 登记后不该再报
  const g2 = count(goodPs1, shWithExtra, new Map([...baseOnly, ['--new-flag', '自检用']]));
  if (g2.some((p) => p.startsWith('R2') && p.includes('--new-flag'))) {
    problems.push('R2 白名单失效：已登记的 --new-flag 仍被报');
  }

  // ⑤ R3 坏样例：白名单里登记了、但 ps1 其实在传（用最小组合，避免 R1/R2 串扰）
  const r3Sh = ['main() {', '  case "$1" in', '    --skip-db-backup) X=1 ;;', '  esac', '}'].join('\n');
  const b3 = count("    $remote += ' --skip-db-backup'", r3Sh, new Map([['--skip-db-backup', '自检用']]));
  if (b3.filter((p) => p.startsWith('R3')).length !== 1) {
    problems.push(`R3 坏样例应恰好抓 1 处，实际 ${b3.filter((p) => p.startsWith('R3')).length} 条`);
  }

  // ⑥ R0 切片失效
  const b0 = count(goodPs1, 'function other() {\n  echo hi\n}', new Map());
  if (b0.filter((p) => p.startsWith('R0')).length !== 1) {
    problems.push('R0 切不出 main() 时应报 1 条，实际没有');
  }

  if (problems.length) {
    problems.forEach((p) => console.error(`  ✗ ${p}`));
    return 1;
  }
  console.log(
    '✓ 自检通过（好样例 0 误报，含 tsc/npm/certbot 选项与注释；R1/R2/R3/R0 坏样例各恰好 1 处）'
  );
  return 0;
}

// ----------------------------------------------------------------- 主流程
function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const missing = [PS1, SH].filter((p) => !existsSync(p));
  if (missing.length) {
    console.error(`✗ 找不到 ${missing.map((p) => relative(REPO_ROOT, p)).join(', ')} —— 扫描路径失效`);
    process.exit(1);
  }

  const { problems, ps1, shAccepted } = audit({
    ps1Text: readFileSync(PS1, 'utf8'),
    shText: readFileSync(SH, 'utf8'),
  });

  if (ps1.size < FLOOR.ps1Flags) {
    console.error(
      `✗ 只扫到 ${ps1.size} 个远端 flag（下限 ${FLOOR.ps1Flags}）—— 判为扫描失效，而不是通过`
    );
    process.exit(1);
  }
  if (shAccepted.size < FLOOR.shFlags) {
    console.error(
      `✗ 只扫到 ${shAccepted.size} 个 case 分支 flag（下限 ${FLOOR.shFlags}）—— 判为扫描失效，而不是通过`
    );
    process.exit(1);
  }

  console.log(
    `扫描 release.ps1 远端 flag ${ps1.size} 个 / release.sh#main() case flag ${shAccepted.size} 个` +
      `（SH_ONLY 登记 ${SH_ONLY.size} 个）`
  );

  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`);
    console.error(
      `\n✗ 共 ${problems.length} 处：两个编排层的选项集不对等 —— 本地能跑通、远端未必认，反之亦然`
    );
    process.exit(1);
  }

  console.log('✓ 两侧选项集对等（ps1 传的都被 sh 接受；sh 独有项均已登记）');
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
