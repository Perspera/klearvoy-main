#!/usr/bin/env node
// =============================================================================
// 守卫：PowerShell 函数里「声明为 Mandatory、但函数体内从未被引用」的参数。
//
// 为什么需要它
// ------------
// `[Parameter(Mandatory)]` 的语义是"调用方必须传"。于是一个**从未被用过**的 Mandatory 参数
// 就是纯粹的"会咬人的死参数"：调用点少传一个，交互式终端会**强制提示输入**（看起来像卡住），
// 非交互式直接抛 ParameterBindingException。
// 实例（2026-09-23，OP-104）：`deploy/release.ps1` 的 `Get-RemotePlan` 声明了
// `[Parameter(Mandatory)][string]$JarPath` 却一次没用过（真正用的是 `$script:RemoteIncoming`
// + `$JarName`），而 `Invoke-PlanOnly`（`plan` 子命令）正是**裸调用** →
// `./deploy/release.ps1 plan` 一跑就要求输入 JarPath，而那个值根本不参与任何逻辑。
//
// 判据
// ----
// 对每个 `function NAME { ... }`：取其首个 `param(...)` 块，对其中带 `Mandatory` 的参数名，
// 在**函数体内、param 块之外**找引用（`$Name` / `${Name}` / `$script:Name` 都算）。
// 引用数为 0 即违规。
//
// ⚠️ 这是**启发式**（自己按括号配平切函数体，不引 PowerShell 解析器），但它与本机
//    PowerShell AST 的结果在 `deploy/release.ps1` 上**逐项一致**。⚠️ 数字是**时点量**，
//    别当"现状"读：OP-104 修复前实测 34 个函数 / 17 个 Mandatory / 1 处违规；
//    OP-107（同日）之后是 35 个函数 / 18 个 Mandatory / 0 处违规。为了让"解析失效"不变成"静默全绿"，下面有：
//      ① `--self-test`：对一好一坏两个内联样例断言（坏样例必须被抓、好样例必须不报）；
//      ② **防空转下限** `MIN_MANDATORY_PARAMS`：扫到的 Mandatory 参数总数低于下限即判失败
//         （"失效的守卫比没有守卫更危险"——本仓 §守卫设计第 2 条）。
//
// 用法：node scripts/check-ps-mandatory-params.mjs [--self-test]
// 退出码：0 通过 / 1 有问题（含自检失败）
// =============================================================================
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SCAN_DIR = join(REPO_ROOT, 'deploy');

// release.ps1 当前有 18 个 Mandatory 参数（OP-107 之后）。低于这个数说明**解析失效**，
// 而不是"没有 Mandatory 参数了"。真要把它降到 10 以下，请同步改这里（并把新数写进注释）。
const MIN_MANDATORY_PARAMS = 10;

// ---------------------------------------------------------------------------
// 把「字符串字面量」与「注释」替换成空格（保留换行与长度）。
// 不这么做的话，`"${x}"` 里的花括号会把括号配平带偏，而 PowerShell 里字符串插值很常见。
// ---------------------------------------------------------------------------
function blankOut(text) {
  const out = text.split('');
  const n = text.length;
  let i = 0;
  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
    }
  };
  while (i < n) {
    const c = text[i];
    // 块注释 <# ... #>
    if (c === '<' && text[i + 1] === '#') {
      const end = text.indexOf('#>', i + 2);
      const stop = end === -1 ? n : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    // 行注释 #
    if (c === '#') {
      let end = text.indexOf('\n', i);
      if (end === -1) end = n;
      blank(i, end);
      i = end;
      continue;
    }
    // 单引号串：'' 表示一个引号
    if (c === "'") {
      let k = i + 1;
      while (k < n) {
        if (text[k] === "'") {
          if (text[k + 1] === "'") { k += 2; continue; }
          k++;
          break;
        }
        k++;
      }
      blank(i, k);
      i = k;
      continue;
    }
    // 双引号串：`` ` `` 转义 + "" 表示一个引号
    if (c === '"') {
      let k = i + 1;
      while (k < n) {
        if (text[k] === '`') { k += 2; continue; }
        if (text[k] === '"') {
          if (text[k + 1] === '"') { k += 2; continue; }
          k++;
          break;
        }
        k++;
      }
      blank(i, k);
      i = k;
      continue;
    }
    i++;
  }
  return out.join('');
}

function matchBracket(blank, start) {
  const open = blank[start];
  const close = open === '{' ? '}' : open === '(' ? ')' : null;
  if (!close) throw new Error(`不是括号：${open}`);
  let depth = 0;
  for (let i = start; i < blank.length; i++) {
    if (blank[i] === open) depth++;
    else if (blank[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error(`括号不配平（起点 ${start}）`);
}

// 按顶层分隔符切分（忽略嵌套括号内的分隔符）
function splitTopLevel(s, sep = ',') {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === sep && depth === 0) {
      parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function isMandatoryParam(part) {
  // [Parameter(Mandatory)] / [Parameter(Mandatory=$true)] → 是
  // [Parameter(Mandatory=$false)]                         → 否
  const m = part.match(/\[\s*Parameter\s*\(([^)]*)\)\s*\]/is);
  if (!m) return false;
  const args = m[1];
  const mm = args.match(/Mandatory\s*(=\s*(\$?\w+))?/i);
  if (!mm) return false;
  if (mm[2] && /^\$?false$/i.test(mm[2])) return false;
  return true;
}

export function audit(text) {
  const blank = blankOut(text);
  const functions = [];
  const offenders = [];
  let mandatoryTotal = 0;

  const re = /^[ \t]*function\s+([A-Za-z][\w-]*)\s*\{/gm;
  let m;
  while ((m = re.exec(blank)) !== null) {
    const name = m[1];
    const braceStart = blank.indexOf('{', m.index);
    let bodyEnd;
    try {
      bodyEnd = matchBracket(blank, braceStart);
    } catch {
      continue;
    }
    const body = text.slice(braceStart, bodyEnd + 1);
    const bodyBlank = blank.slice(braceStart, bodyEnd + 1);
    functions.push(name);

    const pm = bodyBlank.match(/\bparam\s*\(/);
    if (!pm) continue;
    const parenStart = bodyBlank.indexOf('(', pm.index);
    let parenEnd;
    try {
      parenEnd = matchBracket(bodyBlank, parenStart);
    } catch {
      continue;
    }
    const paramBlock = body.slice(parenStart + 1, parenEnd);

    for (const part of splitTopLevel(paramBlock)) {
      if (!isMandatoryParam(part)) continue;
      // ⚠️ 必须先剥掉属性块再取变量名：`[Parameter(Mandatory=$true)][string]$AlsoUsed` 里
      //    第一个 `$xxx` 是 `$true`，不剥的话会把参数名认成 `true`（自检抓到的就是这个）。
      const bare = part.replace(/\[[^\]]*\]/g, ' ');
      const nm = bare.match(/\$([A-Za-z_]\w*)/);
      if (!nm) continue;
      const pname = nm[1];
      mandatoryTotal++;
      const outside = body.slice(0, parenStart) + body.slice(parenEnd + 1);
      // $Name / ${Name} / $script:Name 都算引用。
      // ⚠️ `@Name` 也是**真正的引用**（splatting：`& cmd @Arguments` 就是在用 `$Arguments`）。
      //    只认 `$Name` 会把"整个函数体只用 splat"的参数误判成"声明了没用过"——
      //    而"会误报的守卫迟早被关掉"（§守卫设计 第 2 条）。
      //    这条是 OP-107 新增 `Invoke-RemoteTool` 时踩出来的：它的函数体只用 `@Arguments`。
      const useRe = new RegExp(`(?:\\$|@)(?:\\w+:)?\\{?${pname}\\}?\\b`, 'i');
      const uses = (outside.match(useRe) || []).length;
      const lineNo = text.slice(0, braceStart).split('\n').length;
      if (uses === 0) {
        offenders.push({ file: null, line: lineNo, func: name, param: pname, uses });
      }
    }
  }
  return { functions, mandatoryTotal, offenders };
}

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ps1')) out.push(p);
  }
  return out;
}

function runSelfTest() {
  const bad = `
function Foo {
    param([Parameter(Mandatory)][string]$Unused, [string]$B)
    Write-Output $B
}
`;
  const good = `
function Bar {
    param([Parameter(Mandatory)][string]$Used)
    Write-Output $Used
}
function Baz {
    param([Parameter(Mandatory=$true)][string]$AlsoUsed)
    Write-Output ("x" + $AlsoUsed)
}
function Qux {
    param([Parameter(Mandatory=$false)][string]$Optional)
    Write-Output "no use required"
}
`;
  const rb = audit(bad);
  const rg = audit(good);
  const problems = [];
  if (rb.offenders.length !== 1 || rb.offenders[0].param !== 'Unused') {
    problems.push(`坏样例没被抓到（期望命中 $Unused，实际 ${JSON.stringify(rb.offenders)}）`);
  }
  if (rg.offenders.length !== 0) {
    problems.push(`好样例被误报（${JSON.stringify(rg.offenders)}）`);
  }
  if (rg.mandatoryTotal !== 2) {
    problems.push(`好样例的 Mandatory 计数错（期望 2，实际 ${rg.mandatoryTotal}）——解析可能失效`);
  }
  // splatting（`@Name`）也算"用了" —— 这条是 OP-107 踩出来的误报，必须钉住
  const splat = `
function Splat {
    param([Parameter(Mandatory)][string[]]$Args2)
    & cmd @Args2
}
`;
  const rsp = audit(splat);
  if (rsp.mandatoryTotal !== 1) {
    problems.push(`splatting 样例的 Mandatory 计数错（期望 1，实际 ${rsp.mandatoryTotal}）`);
  }
  if (rsp.offenders.length !== 0) {
    problems.push(`splatting 样例被误报（${JSON.stringify(rsp.offenders)}）`);
  }

  if (problems.length) {
    console.error('✗ 自检失败：');
    for (const p of problems) console.error('    ' + p);
    return 1;
  }
  console.log('✓ 自检通过（坏样例被抓 1 处、好样例 0 误报、splatting 0 误报、Mandatory 计数 2）');
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const files = walk(SCAN_DIR);
  if (files.length === 0) {
    console.error(`✗ ${relative(REPO_ROOT, SCAN_DIR)} 下没有 .ps1 —— 扫描路径可能失效`);
    process.exit(1);
  }

  let mandatoryTotal = 0;
  let fnTotal = 0;
  const all = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    const r = audit(text);
    mandatoryTotal += r.mandatoryTotal;
    fnTotal += r.functions.length;
    for (const o of r.offenders) all.push({ ...o, file: relative(REPO_ROOT, f).split(sep).join('/') });
  }

  console.log(
    `扫描 ${files.length} 个 .ps1 / ${fnTotal} 个函数 / ${mandatoryTotal} 个 Mandatory 参数`
  );

  // 防空转下限
  if (mandatoryTotal < MIN_MANDATORY_PARAMS) {
    console.error(
      `✗ 只扫到 ${mandatoryTotal} 个 Mandatory 参数（下限 ${MIN_MANDATORY_PARAMS}）——` +
        `\n  这更像"解析失效"而不是"参数变少了"。别把下限调低来让它变绿：先查解析。`
    );
    process.exit(1);
  }

  if (all.length === 0) {
    console.log('✓ 没有「声明了却从未在函数体内使用」的 Mandatory 参数');
    process.exit(0);
  }
  console.error(`✗ 有 ${all.length} 处「Mandatory 参数声明了却从未使用」：`);
  for (const o of all) {
    console.error(`    ${o.file}:${o.line}  ${o.func}()  参数 $${o.param}`);
  }
  console.error('  修法：要么在函数体里真正用它，要么删掉它（参数不存在就不可能被漏传）。');
  process.exit(1);
}

// 仅在被直接执行时跑主流程；被 import 时只暴露 audit（供"对历史版本做变异验证"用）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
