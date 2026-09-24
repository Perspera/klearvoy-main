#!/usr/bin/env node
// =============================================================================
// 守卫：PowerShell 调用原生命令的卫生 —— 输出改道 / 远端出口 / 编码与错误偏好
//
// 为什么需要它
// ------------
// `& $Exe @Arguments` 把子进程的 stdout **当作本函数的返回值**发出去。只要调用方写的是
// `$x = MyFunc`（而不是 `MyFunc` 语句形式），这些日志就会混进 `$x`。
// 实例（2026-09-23，OP-106）：`deploy/release.ps1` 的 `Invoke-External` 里
// `& $Exe @Arguments` 没改道 → `Build-Backend` 的返回值变成「Maven 全部 stdout + jar 路径」
// 的数组 → `$jarPath = Build-Backend` → `Push-All -JarPath $jarPath`（参数是 `[string]`，
// 而 PowerShell 5.1 把数组绑到 `[string]` 时**用空格拼成一整串、不报错**）→
// `Get-LocalSha256 -Path <那一整串 Maven 日志>` → `Get-FileHash -LiteralPath` 解析不出驱动器，
// 报"在此对象上找不到属性 Hash"。实机报错原文里引号内的"驱动器名"正是 Maven 的输出：
//   找不到驱动器。名为"[INFO] Scanning for projects... [INFO]  [INFO] -------------------< com.klearvoy"…
// 两个易错点：① 症状与根因隔了 3 层调用，报错行（`Get-LocalSha256`）完全指不到 `Invoke-External`；
// ② "数组→[string] 用空格拼接"让失败看起来像"路径写错了"，而不是"类型错了"。
//
// 第二个实例（同日，OP-107）：`Get-RemotePlan` 里 `$lines = & ssh @a 2>&1` 在
// `$ErrorActionPreference = 'Stop'` 下**一抛就结束**，后面的 `PLAN_*` 解析根本没机会跑；
// 而且远端中文被按本机 GBK 解码，报错原文成了 `鏈涓婄嚎浼氭墽琛?4 涓?...`。
// 于是远端调用收敛到唯一出口 `Invoke-RemoteTool`，由它统一改口径 + 放宽错误偏好。
//
// 判据
// ----
// R1（逐处）本目录每个 .ps1 里的每处 `& <cmd> …` 都必须**显式改道**：要么被赋值
//    （`$x = & cmd …`），要么接管道（`| Out-Host` / `| Out-Null` / …）。裸写 `& cmd …` 即违规，
//    **即使当前没有任何调用方在捕获返回值** —— 那是引信，不是"暂时没事"。
// R2（整体）把"泄漏"沿调用图传递（自身有裸原生命令 / 有 `Write-Output` / 调用了泄漏函数），
//    凡是**被 `$x = Fn` 形式捕获**的函数都不得泄漏。R1 只覆盖原生命令这一种泄漏来源，R2 兜住其余。
// R3（出口）`& ssh` / `& scp` 只许出现在统一出口 `Invoke-RemoteTool` 里。理由：出口负责
//    两件本机环境特有的脏活（见 R4），散落调用就一定漏掉其中一件。
// R4（出口内容）出口本身必须**真的**做到三件事：① 把 `[Console]::OutputEncoding` 设为 UTF-8；
//    ② 把 `$ErrorActionPreference` 放宽到 `Continue`/`SilentlyContinue`；③ 在 `finally` 里
//    把两者都恢复。⚠️ 只查"出口存在"是不够的 —— 一个空壳出口能让 R3 全绿而问题照旧。
// R5（本地子进程编码，逐处按 `-Exe` 分档）`Invoke-External` 的 `-Utf8Output` 开关**不是可选的装饰**：
//    node/npm 系（`npm.cmd` / `npx.cmd`）**必须**带，`cmd.exe`（Maven）与 `tar` **必须不带**。
//    为什么必须相反处理（实测，非推断）：
//      · node 的 stdout 字节**与父进程码页无关** —— `chcp 936` 与 `chcp 65001` 两次跑出的原始字节
//        完全相同（`4f 4b 20 e9 80 9a e8 bf 87 0a e2 9c 94 …`，即恒定 UTF-8）。所以乱码不是子进程发的
//        字节变了，而是**本机按 GBK 解码**：vitest 的 `✔`（U+2714 = `E2 9C 94`）被解成 `鉁?`。
//      · Maven 正相反：默认码页下它的中文**按 GBK 解码才是对的**（`某些输入文件使用或覆盖了已过时的 API`），
//        而 `chcp 65001` 下它输出的中文**整段消失**（raw 982 字节、非 ASCII 行数为 0）——它检测到码页后
//        改了输出形态。所以"Maven 也切 UTF-8"是**引入**缺陷，不是修缺陷。
//    ⚠️ 只查"开关存在于函数签名"是不够的：开关默认关，漏写一处就静默退回旧行为。必须逐调用点查。
//
// ⚠️ 这是启发式（自己按括号配平切函数体 + 按词匹配调用关系，不引 PowerShell 解析器）。
//    为了让"解析失效"不变成"静默全绿"，有：① `--self-test`；② 防空转下限 `FLOOR`
//    （"失效的守卫比没有守卫更危险"——本仓 §守卫设计第 2 条）。
//
// 用法：node scripts/check-ps-native-output.mjs [--self-test]
// 退出码：0 通过 / 1 有问题（含自检失败）
// =============================================================================
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SCAN_DIR = join(REPO_ROOT, 'deploy');

// 远端调用的统一出口（R3 / R4 的判据锚点）。改名字要同步改这里。
const REMOTE_WRAPPER = 'Invoke-RemoteTool';
const REMOTE_CMD_RE = /^(?:ssh|scp)(?:\.exe)?$/i;

// R5：本地子进程统一出口 + 需要/禁止 UTF-8 解码的两档 `-Exe`。
// ⚠️ 这三处改名都要同步改 release.ps1，否则 R5 会因"找不到调用点"而变成空转（靠下方 FLOOR 兜住）。
const LOCAL_WRAPPER = 'Invoke-External';
const UTF8_EXES = new Set(['npm.cmd', 'npx.cmd']); // 子进程恒发 UTF-8 → 本机必须按 UTF-8 解
const PLATFORM_EXES = new Set(['cmd.exe', 'tar']); // 跟控制台码页 → 绝不能切 UTF-8
const UTF8_SWITCH = 'Utf8Output';

// release.ps1 当前有 35 个函数 / 3 处原生命令调用 / 10 个"被捕获"的函数 / 4 处远端出口调用 /
// 10 处本地出口调用（其中 6 处带 -Utf8Output）。
// 低于下限说明**解析失效**，而不是"这些东西变少了"。真要调低，请把新数一并写进注释。
// ⚠️ `nativeCalls` 由 5 降到 3 是**收敛**的结果（OP-107 把 `& ssh`/`& scp` 的 4 处收进出口，
//    出口内部只剩 2 处 `& $Exe`，加上 `Invoke-External` 的 1 处），不是"漏扫"。
const FLOOR = { functions: 30, nativeCalls: 3, captured: 3, wrapperCalls: 3, localCalls: 10, utf8Calls: 6 };

// ---------------------------------------------------------------------------
// 把「字符串字面量」与「注释」替换成空格（保留换行与长度）。
// 不这么做的话，`-What 'a & b'`、`# & cmd` 这类文本会被当成真的原生命令调用。
// `keepStrings = true` 时**只剥注释**：R4 要读 `$ErrorActionPreference = 'Continue'`
// 里的那个字面量，把字符串也涂白就分不出 'Continue' 与 'Stop' 了。
// ⚠️ 两种模式都保持"长度与换行不变"，所以同一个偏移量在两种结果里指向同一处。
// ---------------------------------------------------------------------------
function blankOut(text, keepStrings = false) {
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
    if (c === '<' && text[i + 1] === '#') {
      const end = text.indexOf('#>', i + 2);
      const stop = end === -1 ? n : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (c === '#') {
      let end = text.indexOf('\n', i);
      if (end === -1) end = n;
      blank(i, end);
      i = end;
      continue;
    }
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
      if (!keepStrings) blank(i, k);
      i = k;
      continue;
    }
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
      if (!keepStrings) blank(i, k);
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

// 反引号续行要合并成"逻辑行"：否则
//     & cmd ... `
//         | Out-Host
// 会被当成"裸调用"误报。合并后只保留起始物理行号（够定位）。
function logicalLines(blank) {
  const raw = blank.split('\n');
  const out = [];
  let i = 0;
  while (i < raw.length) {
    const line = i + 1;
    let buf = raw[i];
    while (/`[ \t]*$/.test(buf) && i + 1 < raw.length) {
      buf = buf.replace(/`[ \t]*$/, ' ');
      i++;
      buf += raw[i];
    }
    out.push({ line, text: buf });
    i++;
  }
  return out;
}

// `&` 后面必须跟空白 + 变量/命令/括号：这样 `2>&1`、`2>$null`、`&&` 都不会被误认。
// 捕获组是被调用的那个 token（`ssh` / `scp` / `$Exe` …），R3 靠它判"是不是远端命令"。
const NATIVE_RE = /&[ \t]+([$A-Za-z(][\w$.\-]*)/g;
// 赋值：`=` 且左右不是比较运算符（`==` / `!=` / `>=` / `<=`）。`+=` 算赋值。
const ASSIGN_RE = /(?:^|[^=!<>])=(?!=)/;

function scanNativeLines(blank) {
  const found = [];
  for (const { line, text } of logicalLines(blank)) {
    NATIVE_RE.lastIndex = 0;
    let m;
    while ((m = NATIVE_RE.exec(text)) !== null) {
      const at = m.index;
      const assigned = ASSIGN_RE.test(text.slice(0, at));
      const piped = /\|(?![|])/.test(text.slice(at));
      found.push({
        line,
        cmd: m[1],
        assigned,
        piped,
        snippet: text.trim().slice(0, 90),
      });
    }
  }
  return found;
}

function extractFunctions(blank) {
  const funcs = [];
  const re = /^[ \t]*function\s+([A-Za-z][\w-]*)\s*\{/gm;
  let m;
  while ((m = re.exec(blank)) !== null) {
    const braceStart = blank.indexOf('{', m.index);
    let bodyEnd;
    try {
      bodyEnd = matchBracket(blank, braceStart);
    } catch {
      continue;
    }
    const line = blank.slice(0, m.index).split('\n').length;
    const body = blank.slice(braceStart, bodyEnd + 1);
    funcs.push({
      name: m[1],
      line,
      // 函数体的**偏移区间**：R4 要用同一区间去读"只剥注释"的那份文本
      bodyStart: braceStart,
      bodyEnd,
      endLine: line + body.split('\n').length - 1,
      body,
    });
  }
  return funcs;
}

// R4：出口函数必须真的设了编码、放宽了错误偏好，并在 finally 里都恢复。
// 只查"函数存在"是不够的 —— 一个空壳出口能让 R3 全绿而缺陷照旧。
function checkRemoteWrapper(blankNoStrings, funcs) {
  const problems = [];
  const w = funcs.find((f) => f.name === REMOTE_WRAPPER);
  if (!w) {
    problems.push(`找不到远端调用出口 ${REMOTE_WRAPPER}()`);
    return problems;
  }
  const body = blankNoStrings.slice(w.bodyStart, w.bodyEnd + 1);

  // ⚠️ 判据是"右值必须提到 UTF"，不能只判 `[Console]::OutputEncoding =` ——
  //    否则 finally 里的**恢复**行（`= $enc0`）会把"没设编码"这个残缺陷掩盖过去。
  if (!/\[Console\]::OutputEncoding\s*=\s*[^\r\n]*\bUTF/i.test(body)) {
    problems.push(`${REMOTE_WRAPPER}() 没有把 [Console]::OutputEncoding 设为 UTF-8（远端 UTF-8 会被按本机 GBK 解成乱码）`);
  }
  if (!/\$ErrorActionPreference\s*=\s*['"](?:Continue|SilentlyContinue)['"]/.test(body)) {
    problems.push(`${REMOTE_WRAPPER}() 没有把 $ErrorActionPreference 放宽到 Continue/SilentlyContinue（EAP=Stop 下 2>&1 的第一条 stderr 就会终止整个调用）`);
  }

  let restore = false;
  const re = /\bfinally\b/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const brace = body.indexOf('{', m.index);
    if (brace === -1) continue;
    let end;
    try {
      end = matchBracket(body, brace);
    } catch {
      continue;
    }
    const blk = body.slice(brace, end + 1);
    if (/\[Console\]::OutputEncoding\s*=/.test(blk) && /\$ErrorActionPreference\s*=/.test(blk)) {
      restore = true;
      break;
    }
  }
  if (!restore) {
    problems.push(`${REMOTE_WRAPPER}() 的 finally 里没有把 [Console]::OutputEncoding 与 $ErrorActionPreference 都恢复（会污染后续本地命令的输出）`);
  }
  return problems;
}

// 从一处 `Invoke-External` 调用的**逻辑行**里取 `-Exe` 的取值，并判断有没有 `-Utf8Output`。
// 这一步跑在「保留字符串」的文本上，所以 `-Exe 'npm.cmd'` 会带着引号出现 —— 取值时把引号剥掉。
//   · 字面量形态：`-Exe 'npm.cmd'`（正常写法）
//   · 变量形态：`-Exe $someExe` → 取到 `$someExe`，不在两档白名单里 → 报"未归类"（比静默放过更 loud）
// ⚠️ token 首字符**不能是 `-`**：`-Exe $x -Arguments …` 里若允许前导 `-`，
//    正则会把下一个参数名 `-Arguments` 当成 Exe 的名字（本守卫第一版就踩了这个）。
function parseLocalCall(text) {
  const exeAt = /(?:^|\s)-Exe\s+('[^']*'|[$A-Za-z0-9_.\\:][\w$.\-\\:]*)/.exec(text);
  if (!exeAt) return null;
  const exe = exeAt[1].replace(/^'|'$/g, '');
  return {
    exe,
    utf8: new RegExp(`(?:^|\\s)-${UTF8_SWITCH}(?![\\w-])`).test(text),
  };
}

// R5：逐处 `Invoke-External` 调用按 `-Exe` 分档查 `-Utf8Output`。
// ⚠️ 必须传「只剥注释、**保留字符串**」的那份文本（`blankNoStrings`）：
//    `-Exe 'npm.cmd'` 的取值在单引号里，若字符串也被涂白，取值就成了空 → 全部跳过、守卫静默空转。
//    （与 R4 要读 `'Continue'` 是同一条理由。）
function scanLocalCalls(blankKeepStrings) {
  const found = [];
  for (const { line, text } of logicalLines(blankKeepStrings)) {
    // 调用点（排除函数定义行与注释块残留）
    if (!new RegExp(`\\b${LOCAL_WRAPPER}\\s+-Exe\\b`).test(text)) continue;
    if (/^\s*function\b/.test(text)) continue;
    const parsed = parseLocalCall(text);
    if (!parsed) continue;
    found.push({ line, ...parsed, snippet: text.trim().slice(0, 110) });
  }
  return found;
}

function checkLocalCalls(localCalls) {
  const problems = [];
  for (const c of localCalls) {
    if (UTF8_EXES.has(c.exe)) {
      if (!c.utf8) {
        problems.push(
          `${LOCAL_WRAPPER} -Exe '${c.exe}' 缺 -${UTF8_SWITCH}（第 ${c.line} 行）：` +
            `node 恒发 UTF-8，本机按 GBK 解会把 ✔ 显示成 鉁?`
        );
      }
    } else if (PLATFORM_EXES.has(c.exe)) {
      if (c.utf8) {
        problems.push(
          `${LOCAL_WRAPPER} -Exe '${c.exe}' 不该带 -${UTF8_SWITCH}（第 ${c.line} 行）：` +
            `它跟控制台码页走，切 UTF-8 会让中文显示不出来/变形`
        );
      }
    } else {
      problems.push(
        `${LOCAL_WRAPPER} -Exe '${c.exe}' 不在已知两档里（第 ${c.line} 行）：` +
          `新加的本地命令请明确归类（子进程恒发 UTF-8 → 加 -${UTF8_SWITCH}；跟码页走 → 不加），并同步改本脚本白名单`
      );
    }
  }
  return problems;
}

export function audit(text) {
  const blank = blankOut(text);
  const blankNoStrings = blankOut(text, true);
  const funcs = extractFunctions(blank);
  const names = new Set(funcs.map((f) => f.name));

  // ---- R1：逐处原生命令必须显式改道 ----
  const nativeLines = scanNativeLines(blank);
  const r1 = nativeLines.filter((x) => !x.assigned && !x.piped);

  // ---- R3：ssh/scp 只许出现在统一出口里 ----
  const r3 = nativeLines
    .filter((x) => REMOTE_CMD_RE.test(x.cmd))
    .filter((x) => {
      const owner = funcs.find((f) => f.line <= x.line && x.line <= f.endLine);
      return !owner || owner.name !== REMOTE_WRAPPER;
    });

  // ---- R4：出口本身必须做全三件事 ----
  const r4 = checkRemoteWrapper(blankNoStrings, funcs);

  // ---- R5：本地出口逐处按 -Exe 查 -Utf8Output ----
  // 用 blankNoStrings（保留字符串）：`-Exe 'npm.cmd'` 的取值在引号里。
  const localCalls = scanLocalCalls(blankNoStrings);
  const r5 = checkLocalCalls(localCalls);
  const utf8Calls = localCalls.filter((c) => c.utf8).length;

  // ---- 出口调用点计数（防空转：出口被改名/删掉时这里会掉到 0）----
  const wrapperCalls = (blank.match(/\bInvoke-RemoteTool\s+-Exe\b/g) || []).length;

  // ---- 泄漏传递（R2 用）----
  const writeOutput = new Set(funcs.filter((f) => /\bWrite-Output\b/.test(f.body)).map((f) => f.name));
  const bareNative = new Set();
  for (const f of funcs) {
    // 逐函数重扫一次，才能把违规归到函数上
    const inner = scanNativeLines(f.body).filter((x) => !x.assigned && !x.piped);
    if (inner.length > 0) bareNative.add(f.name);
  }
  const callees = new Map();
  for (const f of funcs) {
    const hits = new Set();
    const re = /\b([A-Z][A-Za-z0-9-]*)\b/g;
    let m;
    while ((m = re.exec(f.body)) !== null) {
      if (m[1] !== f.name && names.has(m[1])) hits.add(m[1]);
    }
    callees.set(f.name, hits);
  }

  const leaky = new Set([...bareNative, ...writeOutput]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of funcs) {
      if (leaky.has(f.name)) continue;
      for (const c of callees.get(f.name)) {
        if (leaky.has(c)) { leaky.add(f.name); changed = true; break; }
      }
    }
  }

  // ---- R2：被捕获的函数不得泄漏 ----
  const captured = new Set();
  const capRe = /\$[\w:]*\w[ \t]*=[ \t]*([A-Z][A-Za-z0-9-]*)\b/g;
  let cm;
  while ((cm = capRe.exec(blank)) !== null) {
    if (names.has(cm[1])) captured.add(cm[1]);
  }
  const r2 = [...captured].filter((n) => leaky.has(n)).sort();

  return {
    functions: funcs.map((f) => ({ name: f.name, line: f.line })),
    nativeLines,
    r1,
    r2,
    r3,
    r4,
    r5,
    wrapperCalls,
    localCalls,
    utf8Calls,
    captured: [...captured].sort(),
    leaky: [...leaky].sort(),
    bareNative: [...bareNative].sort(),
  };
}

// 把 `Fn → 中间函数 → 泄漏根` 的链条拼出来，让报错直接指到根因（这正是本缺陷最难的地方）
function chainToRoot(name, callees, roots) {
  const seen = new Set();
  const queue = [[name]];
  while (queue.length) {
    const path = queue.shift();
    const cur = path[path.length - 1];
    if (seen.has(cur)) continue;
    seen.add(cur);
    if (roots.has(cur) && path.length > 1) return path;
    if (roots.has(cur) && path.length === 1) return path;
    for (const c of callees.get(cur) || []) queue.push([...path, c]);
  }
  return [name];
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
  const problems = [];
  const has = (arr, sub) => arr.some((s) => s.includes(sub));

  const bad = `
function LeakNative {
    param([string]$Exe)
    & $Exe -v
}
function BuildThing {
    LeakNative -Exe 'node'
    return 'X'
}
$p = BuildThing
`;
  const rb = audit(bad);
  if (rb.r1.length !== 1) problems.push(`R1 坏样例没抓到（期望 1，实际 ${rb.r1.length}）`);
  if (rb.r2.length !== 1 || rb.r2[0] !== 'BuildThing') {
    problems.push(`R2 坏样例没抓到 BuildThing（实际 ${JSON.stringify(rb.r2)}）`);
  }

  const good = `
function LeakNative {
    param([string]$Exe)
    & $Exe -v | Out-Host
}
function BuildThing {
    LeakNative -Exe 'node'
    return 'X'
}
$p = BuildThing
$q = & $Exe -v
`;
  const rg = audit(good);
  if (rg.r1.length !== 0) problems.push(`R1 好样例被误报（${JSON.stringify(rg.r1)}）`);
  if (rg.r2.length !== 0) problems.push(`R2 好样例被误报（${JSON.stringify(rg.r2)}）`);
  if (!rg.captured.includes('BuildThing')) problems.push('好样例的"被捕获"识别失效');

  // 注释 / 字符串里的 `& cmd` 不算调用；反引号续行接管道也不算裸调用
  const comments = `
# & $Exe -v
function Ok1 {
    param([string]$Exe)
    Write-Host 'run & $Exe now'
    & $Exe -v \`
        | Out-Host
}
$r = Ok1 -Exe 'node'
`;
  const rc = audit(comments);
  if (rc.r1.length !== 0) problems.push(`注释/字符串/续行样例被误报（${JSON.stringify(rc.r1)}）`);
  if (rc.nativeLines.length !== 1) problems.push(`原生命令计数错（期望 1，实际 ${rc.nativeLines.length}）`);

  // Write-Output 也算泄漏（不是只有原生命令）
  const wo = `
function Leaker { Write-Output 'x' }
function Wrap { Leaker; return 'Y' }
$z = Wrap
`;
  const rw = audit(wo);
  if (rw.r2.length !== 1 || rw.r2[0] !== 'Wrap') {
    problems.push(`Write-Output 泄漏没抓到（实际 ${JSON.stringify(rw.r2)}）`);
  }

  // ---- R3 / R4 ----
  // 出口的"正确形状"（后续样例都以它为基准做减法）
  const WRAPPER_OK = `
function Invoke-RemoteTool {
    param([string]$Exe, [string[]]$Arguments)
    $enc0 = [Console]::OutputEncoding
    $eap0 = $ErrorActionPreference
    try {
        [Console]::OutputEncoding = $script:Utf8
        $ErrorActionPreference = 'Continue'
        & $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ } | Out-Host
    } finally {
        [Console]::OutputEncoding = $enc0
        $ErrorActionPreference = $eap0
    }
}
`;

  const r3bad = `
function DoRemote {
    param([string[]]$a)
    & ssh @a | Out-Host
}
`;
  const r3b = audit(r3bad);
  if (r3b.r3.length !== 1) problems.push(`R3 坏样例没抓到（期望 1，实际 ${r3b.r3.length}）`);
  if (r3b.r4.length !== 1) problems.push(`R3 坏样例应同时报「出口不存在」（实际 ${r3b.r4.length}）`);

  const r3good = WRAPPER_OK + `
function DoRemote {
    param([string[]]$a)
    Invoke-RemoteTool -Exe 'ssh' -Arguments $a
}
`;
  const r3g = audit(r3good);
  if (r3g.r3.length !== 0) problems.push(`R3 好样例被误报（${JSON.stringify(r3g.r3)}）`);
  if (r3g.r4.length !== 0) problems.push(`R4 好样例被误报（${JSON.stringify(r3g.r4)}）`);
  if (r3g.wrapperCalls !== 1) problems.push(`出口调用点计数错（期望 1，实际 ${r3g.wrapperCalls}）`);

  // R4-a：出口没设编码
  const noEnc = `
function Invoke-RemoteTool {
    param([string]$Exe, [string[]]$Arguments)
    $eap0 = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ } | Out-Host
    } finally {
        $ErrorActionPreference = $eap0
    }
}
`;
  const rn = audit(noEnc);
  if (!has(rn.r4, 'OutputEncoding')) problems.push(`R4 没抓到「出口没设编码」（实际 ${JSON.stringify(rn.r4)}）`);

  // R4-b：出口把错误偏好留着 Stop
  const eapStop = `
function Invoke-RemoteTool {
    param([string]$Exe, [string[]]$Arguments)
    $enc0 = [Console]::OutputEncoding
    $eap0 = $ErrorActionPreference
    try {
        [Console]::OutputEncoding = $script:Utf8
        $ErrorActionPreference = 'Stop'
        & $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ } | Out-Host
    } finally {
        [Console]::OutputEncoding = $enc0
        $ErrorActionPreference = $eap0
    }
}
`;
  const re2 = audit(eapStop);
  if (!has(re2.r4, 'ErrorActionPreference')) {
    problems.push(`R4 没抓到「错误偏好没放宽」（实际 ${JSON.stringify(re2.r4)}）`);
  }
  if (re2.r4.length !== 1) problems.push(`R4「错误偏好没放宽」样例应只报 1 条（实际 ${re2.r4.length}）`);

  // R4-d：出口只剩 finally 里的恢复行、真正的"设编码"被删掉
  // （这是 M10 变异暴露出的洞：只判 `[Console]::OutputEncoding =` 会被恢复行骗过）
  const setRemoved = `
function Invoke-RemoteTool {
    param([string]$Exe, [string[]]$Arguments)
    $enc0 = [Console]::OutputEncoding
    $eap0 = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ } | Out-Host
    } finally {
        [Console]::OutputEncoding = $enc0
        $ErrorActionPreference = $eap0
    }
}
`;
  const rs = audit(setRemoved);
  if (!has(rs.r4, 'UTF-8')) problems.push(`R4 没抓到「设编码被删、只剩恢复行」（实际 ${JSON.stringify(rs.r4)}）`);

  // R4-c：出口没有 finally 恢复
  const noRestore = `
function Invoke-RemoteTool {
    param([string]$Exe, [string[]]$Arguments)
    [Console]::OutputEncoding = $script:Utf8
    $ErrorActionPreference = 'Continue'
    & $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ } | Out-Host
}
`;
  const rr = audit(noRestore);
  if (!has(rr.r4, 'finally')) problems.push(`R4 没抓到「finally 没恢复」（实际 ${JSON.stringify(rr.r4)}）`);

  // ---- R5 ----
  const r5good = `
function Invoke-External {
    param([string]$Exe, [string[]]$Arguments, [switch]${UTF8_SWITCH})
    & $Exe @Arguments | Out-Host
}
Invoke-External -Exe 'npm.cmd' -Arguments @('run', 'test') -${UTF8_SWITCH}
Invoke-External -Exe 'npx.cmd' -Arguments @('tsc', '--noEmit') -${UTF8_SWITCH}
Invoke-External -Exe 'cmd.exe' -Arguments @('/c', 'mvnw.cmd', '-B', 'test')
Invoke-External -Exe 'tar' -Arguments @('-czf', 'x.tgz', '.next')
`;
  const r5g = audit(r5good);
  if (r5g.r5.length !== 0) problems.push(`R5 好样例被误报（${JSON.stringify(r5g.r5)}）`);
  if (r5g.localCalls.length !== 4) problems.push(`R5 本地出口调用计数错（期望 4，实际 ${r5g.localCalls.length}）`);
  if (r5g.utf8Calls !== 2) problems.push(`R5 带开关计数错（期望 2，实际 ${r5g.utf8Calls}）`);

  // R5-a：npm 漏了开关（最可能的漏写形态）
  const r5miss = `
function Invoke-External {
    param([string]$Exe, [string[]]$Arguments, [switch]${UTF8_SWITCH})
    & $Exe @Arguments | Out-Host
}
Invoke-External -Exe 'npm.cmd' -Arguments @('run', 'test')
`;
  const r5m = audit(r5miss);
  if (!has(r5m.r5, '缺 -' + UTF8_SWITCH)) {
    problems.push(`R5 没抓到「npm 漏了开关」（实际 ${JSON.stringify(r5m.r5)}）`);
  }
  if (r5m.r5.length !== 1) problems.push(`R5「npm 漏开关」应只报 1 条（实际 ${r5m.r5.length}）`);

  // R5-b：Maven 被误加了开关（"顺手统一"的误修）
  const r5over = `
function Invoke-External {
    param([string]$Exe, [string[]]$Arguments, [switch]${UTF8_SWITCH})
    & $Exe @Arguments | Out-Host
}
Invoke-External -Exe 'cmd.exe' -Arguments @('/c', 'mvnw.cmd', '-B', 'test') -${UTF8_SWITCH}
Invoke-External -Exe 'tar' -Arguments @('-czf', 'x.tgz', '.') -${UTF8_SWITCH}
`;
  const r5o = audit(r5over);
  if (!has(r5o.r5, '不该带')) problems.push(`R5 没抓到「Maven/tar 被误加开关」（实际 ${JSON.stringify(r5o.r5)}）`);
  if (r5o.r5.length !== 2) problems.push(`R5「Maven/tar 误加」应报 2 条（实际 ${r5o.r5.length}）`);

  // R5-c：新的本地命令没归类 → 不许静默放过
  const r5new = `
function Invoke-External {
    param([string]$Exe, [string[]]$Arguments, [switch]${UTF8_SWITCH})
    & $Exe @Arguments | Out-Host
}
Invoke-External -Exe 'pnpm.cmd' -Arguments @('run', 'lint')
`;
  const r5n = audit(r5new);
  if (!has(r5n.r5, '不在已知两档里')) {
    problems.push(`R5 没抓到「新命令未归类」（实际 ${JSON.stringify(r5n.r5)}）`);
  }

  // R5-d：函数定义头里的 `-Exe`（param 声明）不算调用点，别误报
  const r5decl = `
function Invoke-External {
    param([string]$Exe, [string[]]$Arguments, [switch]${UTF8_SWITCH})
    & $Exe @Arguments | Out-Host
}
`;
  const r5d = audit(r5decl);
  if (r5d.localCalls.length !== 0) {
    problems.push(`R5 把函数定义头当成调用点了（实际 ${JSON.stringify(r5d.localCalls)}）`);
  }

  if (problems.length) {
    console.error('✗ 自检失败：');
    for (const p of problems) console.error('    ' + p);
    return 1;
  }
  console.log(
    '✓ 自检通过（R1 坏 1 / 好 0；R2 坏 1 / 好 0；R3 坏 1 / 好 0；' +
      `R4 四种残缺陷各抓到；R5 五类各验证；注释与续行不误报）`
  );
  return 0;
}

function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const files = walk(SCAN_DIR);
  if (files.length === 0) {
    console.error(`✗ ${relative(REPO_ROOT, SCAN_DIR)} 下没有 .ps1 —— 扫描路径可能失效`);
    process.exit(1);
  }

  let fnTotal = 0;
  let nativeTotal = 0;
  let capturedTotal = 0;
  let wrapperTotal = 0;
  let localTotal = 0;
  let utf8Total = 0;
  const allR1 = [];
  const allR2 = [];
  const allR3 = [];
  const allR4 = [];
  const allR5 = [];
  for (const f of files) {
    const rel = relative(REPO_ROOT, f).split(sep).join('/');
    const r = audit(readFileSync(f, 'utf8'));
    fnTotal += r.functions.length;
    nativeTotal += r.nativeLines.length;
    capturedTotal += r.captured.length;
    wrapperTotal += r.wrapperCalls;
    localTotal += r.localCalls.length;
    utf8Total += r.utf8Calls;
    for (const x of r.r1) allR1.push({ ...x, file: rel });
    for (const n of r.r2) allR2.push({ file: rel, func: n });
    for (const x of r.r3) allR3.push({ ...x, file: rel });
    for (const s of r.r4) allR4.push({ file: rel, msg: s });
    for (const s of r.r5) allR5.push({ file: rel, msg: s });
  }

  console.log(
    `扫描 ${files.length} 个 .ps1 / ${fnTotal} 个函数 / ${nativeTotal} 处原生命令调用 / ` +
      `${capturedTotal} 个被捕获的函数 / ${wrapperTotal} 处远端出口调用 / ` +
      `${localTotal} 处本地出口调用（${utf8Total} 处标了 -${UTF8_SWITCH}）`
  );

  if (
    fnTotal < FLOOR.functions ||
    nativeTotal < FLOOR.nativeCalls ||
    capturedTotal < FLOOR.captured ||
    wrapperTotal < FLOOR.wrapperCalls ||
    localTotal < FLOOR.localCalls ||
    utf8Total < FLOOR.utf8Calls
  ) {
    console.error(
      `✗ 扫描量低于下限（函数 ${fnTotal}/${FLOOR.functions}、原生命令 ${nativeTotal}/${FLOOR.nativeCalls}、` +
        `被捕获 ${capturedTotal}/${FLOOR.captured}、远端出口调用 ${wrapperTotal}/${FLOOR.wrapperCalls}、` +
        `本地出口调用 ${localTotal}/${FLOOR.localCalls}、带 -${UTF8_SWITCH} ${utf8Total}/${FLOOR.utf8Calls}）——\n` +
        `  这更像"解析失效"而不是"这些构造变少了"。别把下限调低来让它变绿：先查解析。`
    );
    process.exit(1);
  }

  if (allR1.length === 0 && allR2.length === 0 && allR3.length === 0 && allR4.length === 0 && allR5.length === 0) {
    console.log(
      '✓ 原生命令输出全部显式改道；被捕获的函数无泄漏；ssh/scp 只走统一出口且出口三件事齐全；' +
        `本地出口的 -${UTF8_SWITCH} 按 -Exe 分档正确`
    );
    process.exit(0);
  }

  if (allR1.length > 0) {
    console.error(`✗ R1：有 ${allR1.length} 处原生命令没有显式改道（输出会混进调用方的返回值）：`);
    for (const x of allR1) console.error(`    ${x.file}:${x.line}  ${x.snippet}`);
  }
  if (allR2.length > 0) {
    console.error(`✗ R2：有 ${allR2.length} 个「被 $x = Fn 捕获」的函数会把子进程/多余输出混进返回值：`);
    for (const x of allR2) console.error(`    ${x.file}  ${x.func}()`);
  }
  if (allR3.length > 0) {
    console.error(`✗ R3：有 ${allR3.length} 处 ssh/scp 绕过了统一出口 ${REMOTE_WRAPPER}()：`);
    for (const x of allR3) console.error(`    ${x.file}:${x.line}  ${x.snippet}`);
  }
  if (allR4.length > 0) {
    console.error(`✗ R4：远端出口 ${REMOTE_WRAPPER}() 不完整：`);
    for (const x of allR4) console.error(`    ${x.file}  ${x.msg}`);
  }
  if (allR5.length > 0) {
    console.error(`✗ R5：有 ${allR5.length} 处本地出口调用的 -${UTF8_SWITCH} 分档不对：`);
    for (const x of allR5) console.error(`    ${x.file}  ${x.msg}`);
  }
  console.error('  修法：原生命令改成 `& cmd @args | Out-Host`（日志照样实时打印，但成功流为空）；');
  console.error('        ssh/scp 一律走 `Invoke-RemoteTool -Exe <ssh|scp> -Arguments $a [-Capture]`；');
  console.error('        出口里必须设 [Console]::OutputEncoding=UTF8、放宽 $ErrorActionPreference，并在 finally 里恢复。');
  console.error(`        本地命令走 \`${LOCAL_WRAPPER}\`：npm/npx 系加 -${UTF8_SWITCH}，cmd.exe(Maven)/tar 不加。`);
  console.error('        别把调用方改成语句形式来绕过 R2 —— 那是把引信留着。');
  process.exit(1);
}

// 仅在被直接执行时跑主流程；被 import 时只暴露 audit（供变异验证用）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
