#!/usr/bin/env node
// =============================================================================
// 守卫：上线脚本的**文件编码契约**（`.ps1` 要有 BOM，`.sh` 不能有 BOM）。
//
// 为什么需要它
// ------------
// 两件都是"错了不报错、但会静默出错"的事：
//
// ① `.ps1` 含非 ASCII 却没有 UTF-8 BOM → PowerShell 5.1 会按**本机 ANSI**（中文 Windows 上是
//    CP936）读它。错位解码会**吃掉行尾换行**，把下一行语句并进上一行的注释里 —— 于是那行代码
//    静默不执行，而 `parse_errors` 仍然是 **0**。
//    实例（2026-09-23，OP-108）：探针脚本里 `# …（作用域验证）` 这行中文注释把紧跟其后的
//    `$ErrorActionPreference = 'Stop'` 整行吞掉。用 AST 看是**一眼可见**的：
//        comment lines 5-5  text=# 4) EAP 鍦ㄥ嚱鏁板唴琚敼鎴?…楠岃瘉锛?$ErrorActionPreference = 'Stop'
//    注释 token 的文本里出现了下一行的代码 —— 而解析器一声不响。
//    ⚠️ 这类失败最坏的地方是**它看起来像"修复没生效"**：症状会指向别处，排查方向被带偏。
//
// ② `.sh` 有 BOM → Linux 上 shebang 前多了 3 个字节，报 `bad interpreter: /usr/bin/env bash`。
//    与 `deploy/release.sh` 的 CRLF 是同一类"错误信息完全不指向真正原因"的坑。
//
// 判据
// ----
// - `.ps1`：**含非 ASCII** 时必须有 BOM（纯 ASCII 不需要 —— 任何编码读出来都一样）；
//           且必须能按 UTF-8 严格解码（否则文件已被某种转换弄坏）。
// - `.sh` ：**不得**有 BOM；且必须能按 UTF-8 严格解码。
//
// ⚠️ 数字是**时点量**，别当"现状"读：OP-108 落地时实测 1 个 .ps1 / 5 个 .sh，全部合规。
//    为了让"扫描路径失效"不变成"静默全绿"，下面有：
//      ① `--self-test`：对 6 个内联样例（三绿三红）断言；
//      ② **防空转下限** `FLOOR`：扫到的文件数低于下限即判失败
//         （"失效的守卫比没有守卫更危险"——本仓 §守卫设计 第 2 条）。
//
// 用法：node scripts/check-script-encoding.mjs [--self-test]
// 退出码：0 通过 / 1 有问题（含自检失败）
// =============================================================================
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SCAN_DIRS = ['deploy', 'scripts'];

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

// 扫描到少于这么多文件就判"扫描路径失效"。真要下调请同步改注释里的时点量。
const FLOOR = { ps1: 1, sh: 3 };

const utf8 = new TextDecoder('utf-8', { fatal: true });

function hasBom(buf) {
  return buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
}

function hasNonAscii(buf) {
  for (let i = 0; i < buf.length; i++) if (buf[i] > 0x7f) return true;
  return false;
}

function isUtf8(buf) {
  try {
    utf8.decode(buf);
    return true;
  } catch {
    return false;
  }
}

// 只看第一行，用来把 shebang 打进报错信息里（帮人一眼确认"BOM 真的在最前面"）。
function firstLine(buf) {
  const s = buf.toString('latin1');
  const i = s.search(/\r?\n/);
  return (i === -1 ? s : s.slice(0, i)).slice(0, 80);
}

/**
 * 判定一个脚本文件的编码契约。
 * @param {Buffer} buf 原始字节
 * @param {'.ps1'|'.sh'} ext 扩展名
 * @returns {{ bom: boolean, nonAscii: boolean, problems: string[] }}
 */
export function classify(buf, ext) {
  const bom = hasBom(buf);
  const nonAscii = hasNonAscii(buf);
  const problems = [];

  if (ext === '.ps1') {
    if (nonAscii && !bom) {
      problems.push(
        '含非 ASCII 但没有 UTF-8 BOM：PowerShell 5.1 会按本机 ANSI 读，错位解码可能吃掉行尾换行、' +
          '把下一行语句并进注释 —— 而那行代码静默不执行且 parse_errors=0'
      );
    }
    if (nonAscii && !isUtf8(buf)) {
      problems.push('含非 ASCII 但不是合法 UTF-8（文件可能已被某次编码转换弄坏）');
    }
    return { bom, nonAscii, problems };
  }

  if (ext === '.sh') {
    if (bom) {
      problems.push(
        `有 UTF-8 BOM（首行是 ${JSON.stringify(firstLine(buf))}）：Linux 上 shebang 前多 3 字节 → ` +
          '`bad interpreter: /usr/bin/env bash`'
      );
    }
    if (!isUtf8(buf)) {
      problems.push('不是合法 UTF-8');
    }
    return { bom, nonAscii, problems };
  }

  throw new Error(`未知扩展名：${ext}`);
}

function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ps1') || p.endsWith('.sh')) out.push(p);
  }
  return out;
}

function runSelfTest() {
  const enc = (s) => Buffer.from(s, 'utf8');
  const withBom = (s) => Buffer.concat([BOM, enc(s)]);

  const cases = [
    // [说明, 缓冲, 扩展名, 期望 problems 数]
    ['ps1 非 ASCII + BOM', withBom('# 中文注释\n$ErrorActionPreference = "Stop"\n'), '.ps1', 0],
    ['ps1 非 ASCII 无 BOM', enc('# 中文注释\n$ErrorActionPreference = "Stop"\n'), '.ps1', 1],
    ['ps1 纯 ASCII 无 BOM', enc('# ascii only\n$x = 1\n'), '.ps1', 0],
    ['ps1 坏 UTF-8', Buffer.concat([BOM, Buffer.from([0x23, 0x20, 0xc3, 0x28])]), '.ps1', 1],
    ['sh 无 BOM', enc('#!/usr/bin/env bash\necho hi\n'), '.sh', 0],
    ['sh 有 BOM', withBom('#!/usr/bin/env bash\necho hi\n'), '.sh', 1],
  ];

  const problems = [];
  for (const [name, buf, ext, want] of cases) {
    let got;
    try {
      got = classify(buf, ext).problems.length;
    } catch (e) {
      problems.push(`${name}：抛异常 ${e.message}`);
      continue;
    }
    if (got !== want) problems.push(`${name}：期望 ${want} 个问题，实际 ${got}`);
  }

  if (problems.length) {
    console.error('✗ 自检失败：');
    for (const p of problems) console.error('    ' + p);
    return 1;
  }
  console.log(
    '✓ 自检通过（ps1：非 ASCII+BOM 绿 / 非 ASCII 无 BOM 红 / 纯 ASCII 绿 / 坏 UTF-8 红；' +
      'sh：无 BOM 绿 / 有 BOM 红）'
  );
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const files = SCAN_DIRS.flatMap((d) => walk(join(REPO_ROOT, d)));
  const counts = { ps1: 0, sh: 0 };
  const offenders = [];

  for (const f of files) {
    const ext = f.endsWith('.ps1') ? '.ps1' : '.sh';
    counts[ext === '.ps1' ? 'ps1' : 'sh']++;
    const r = classify(readFileSync(f), ext);
    for (const p of r.problems) {
      offenders.push({ file: relative(REPO_ROOT, f).split(sep).join('/'), problem: p });
    }
  }

  console.log(
    `扫描 ${counts.ps1} 个 .ps1 / ${counts.sh} 个 .sh（${SCAN_DIRS.join(' + ')}）`
  );

  // 防空转下限
  const short = [];
  if (counts.ps1 < FLOOR.ps1) short.push(`.ps1 ${counts.ps1} < ${FLOOR.ps1}`);
  if (counts.sh < FLOOR.sh) short.push(`.sh ${counts.sh} < ${FLOOR.sh}`);
  if (short.length) {
    console.error(
      `✗ 扫到的文件数低于下限（${short.join('，')}）—— 这更像"扫描路径失效"而不是"文件变少了"。` +
        '\n  别把下限调低来让它变绿：先查 SCAN_DIRS 与 walk()。'
    );
    process.exit(1);
  }

  if (offenders.length === 0) {
    console.log('✓ .ps1 均带 BOM（或为纯 ASCII）；.sh 均无 BOM');
    process.exit(0);
  }

  console.error(`✗ 有 ${offenders.length} 处编码不合规：`);
  for (const o of offenders) console.error(`    ${o.file}\n      ${o.problem}`);
  console.error(
    '  修法：\n' +
      '    · .ps1 → 用能保留 BOM 的编辑器另存为 "UTF-8 with BOM"（或写成纯 ASCII 注释）；\n' +
      '    · .sh  → 另存为 "UTF-8"（无 BOM）。'
  );
  process.exit(1);
}

// 仅在被直接执行时跑主流程；被 import 时只暴露 classify（供变异验证用）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
