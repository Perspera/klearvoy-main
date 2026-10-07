#!/usr/bin/env node
/**
 * 凭据残留守卫。
 *
 * ## 为什么需要它（OP-27 / A1 的真实教训）
 *
 * 2026-09-28 做 OSS AccessKey 轮换时，真正卡住收尾的**不是"轮换"本身**，而是
 * 轮换之后散落在各处的**旧凭据副本**：
 *
 *   1. `/root/env.bak-20260923_114009` —— 轮换前的备份，里面是**旧 AK 明文**。
 *      它在轮换过程中是"回滚依赖"（出事了要靠它回滚），可**旧 AK 一删，它立刻从
 *      "回滚依赖"变成"必须销毁的残留"** —— 这个语义翻转没有任何文档写过。
 *   2. `/root/.bash_history` —— 有人把 `OSS_ACCESS_KEY_ID=...` 当命令行参数敲过，
 *      于是明文进了 shell history。
 *   3. `logs/filter-replacements.txt` —— `git filter-repo` 清洗历史时留下的
 *      替换清单，本身就是一份"泄露了什么"的索引。
 *
 * 三条都在**服务器**上，gitleaks（只管仓库跟踪文件）一条都管不着。而当时的
 * `部署手顺.md` §15.4「轮换后的收尾」**只有两条**（标 A1 完成 / 复查 gitleaks
 * 白名单）—— 销毁残留这条**从来没写过**，纯靠操作者自己想到。
 *
 * ## 本守卫做什么
 *
 * 一份脚本、两个调用点：
 *   · **仓库侧（CI）**：扫**仓库里**是否出现"本该被忽略却入了仓"的凭据文件
 *     （`deploy/env.prod` / `deploy/local.env` / `*.env.production.local` …），
 *     以及是否有文件内容带着**真 AK 形态**（`LTAI` + 长串）却不在白名单里。
 *   · **服务器侧（手顺）**：用 `--scan-dir <目录>` 扫真机文件系统，找
 *     `env.bak*` / `.bash_history` / `filter-replacements.txt` 这类残留。
 *
 * ⚠️ 本脚本**不判断"这个 AK 是不是真的"**（无法离线判断）。它的判据是两件事：
 *     ① **位置**：凭据文件出现在"绝不该出现的地方"（入仓的路径）；
 *     ② **形态**：任何被跟踪文件里出现 `LTAI` + >=12 位字母数字，且**既不等于已知固定值**
 *        （`AK_SHAPE_KNOWN_VALUES`，如单测夹具 `LTAI` + `exampleKeyId` 人造后缀），
 *        **也不在整文件白名单里** —— 就报红，让人去确认。
 *        ⚠️ 两层豁免的分工（2026-10-07 收窄）：**整文件白名单只剩守卫自身**；
 *        单测夹具改由「已知固定值」按**值**豁免 —— 按值比按文件紧（文件重新纳入扫描）。
 *
 * ## 为什么不能只放 CI
 *
 * CI 只看得见**仓库**。而 A1 踩的雷（`env.bak` / `.bash_history`）全在服务器
 * `/root` 下 —— CI 这辈子都扫不到。所以本脚本必须支持 `--scan-dir` 才能在
 * 服务器上跑（手顺 §15.4 里给一条可粘贴命令）。**只做 CI 侧 = 漏掉真正出事的那些**。
 *
 * ## 用法
 *
 *   node scripts/check-credential-residue.mjs [--self-test]
 *   node scripts/check-credential-residue.mjs [--repo-root <路径>] [--min-tracked N]
 *   node scripts/check-credential-residue.mjs --files-from <列表文件>   # 外部喂文件列表
 *   node scripts/check-credential-residue.mjs --scan-dir /root           # 服务器侧
 *
 * ⚠️ `--files-from` 存在的理由：本机沙箱里 Node 的 `spawnSync('git', …)` 一律返回
 * `EBUSY`（实测三个候选全失败），导致守卫在开发机上**无法被验证**。本仓规矩是
 * "没红过的绿不算证明"，所以留这条后门：`git ls-files > /tmp/f.txt` 由 shell 侧
 * 生成列表，再 `--files-from /tmp/f.txt` 喂进来，即可在无 spawn 权限的环境下验证。
 * CI（Ubuntu）不受此限，走默认的 `git ls-files` 路径。
 *
 * 退出码：0 通过 / 1 有残留（打印 file:line 或路径）
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/**
 * 防空转下限：`git ls-files` 一旦返回空（不在 git 仓库里、路径给错、git 不在 PATH），
 * 整个扫描会"干干净净地通过" —— 这正是"失效的守卫比没有守卫更危险"。
 * 当前仓库跟踪文件数在 1000+，下限取 100 足够宽松又拦得住空转。
 */
const DEFAULT_MIN_TRACKED = 100;

/**
 * "绝不该入仓"的凭据文件名（精确名，不用通配 —— 通配会连 `*.example` 模板一起误报，
 * 正是 OP-57 踩过的坑：`deploy/*.env` 会把该入仓的 `.example` 一起忽略掉）。
 * 与 `.gitignore:56-61` 是同一份名单，两边必须同步。
 */
const FORBIDDEN_TRACKED_PATHS = [
  'deploy/env.prod',
  'deploy/local.env',
  'klearvoy-web/.env.local',
  'klearvoy-web/.env.production',
  'klearvoy-web/.env.production.local',
  'klearvoy-backend/config/application-dev.yml',
  'klearvoy-backend/config/application-prod.yml',
];

/** 真 AK 形态：`LTAI` + >=12 位字母数字。 */
const AK_SHAPE = /\bLTAI[0-9A-Za-z]{12,}/g;

/**
 * 「已知固定值」——**恰好全等**于这些串的命中不算残留。
 *
 * ## 为什么需要这一层，而不是把文件加进下面的 `AK_SHAPE_ALLOWLIST`
 *
 * 本仓的测试夹具统一用 `LTAI` + `exampleKeyId` 这类**人造后缀**造"看起来非空但无效"的凭据
 * （用来验证 prod 的 fail-fast 守卫）。**同一个串会同时出现在单测源码与文档/日志的散文里**
 * （2026-10-07 实测：全仓只有 `LTAI0exampleKeyId00` 这一个值，14 处，散在 4 个文件）。
 * 用文件级白名单要逐个登记、而且会把**整个文件**放行 —— 那个文件将来真出现别的 AK 形态也扫不到。
 * 换成"已知固定值"后只放行**这一个串**，其余照旧报红。这与凭据面的既有收窄取向一致
 * （`.gitleaks.toml` 那条也是从「整目录豁免」收窄为「已知固定值 + 占位符形态」）。
 *
 * ⚠️ 判据是**全等**（`===`），不是前缀、不是包含 —— 差一个字符就照旧报红，
 *    免得"豁免"在无人察觉时变宽（自检里有反向用例钉住这条）。
 * ⚠️ 每条必须写 `reason`（自检会查，防空转：变成"无理由豁免"就失去意义）。
 * ⚠️ 这里写**字面量**而不是像自检固件那样分段拼接：它是一份**登记表**，
 *    必须能被 `grep` 到才有维护价值；本文件自身在 `AK_SHAPE_ALLOWLIST` 里，不会因此自报。
 */
const AK_SHAPE_KNOWN_VALUES = [
  {
    value: 'LTAI0exampleKeyId00',
    reason:
      '单测夹具（`LTAI` + `exampleKeyId` 人造后缀），用于验证 prod fail-fast 守卫；' +
      '同一串在文档 / 工作日志里被散文引用',
  },
];
const KNOWN_VALUE_SET = new Set(AK_SHAPE_KNOWN_VALUES.map((v) => v.value));

/**
 * 从**一行文本**里挑出"该报的"AK 形态（剥掉已知固定值）。
 * 抽成纯函数是为了让扫描与自检**共用同一份判据** —— 自检若自己复述一遍实现，
 * 两处会漂移，而漂移的那一侧永远是自检（于是自检报绿、扫描报红，或反过来）。
 */
function residualAkShapesInLine(line) {
  return (line.match(AK_SHAPE) || []).filter((raw) => !KNOWN_VALUE_SET.has(raw));
}

/**
 * 允许出现 `LTAI` 形态的白名单（**必须是"(文件, 理由)"配对**，不是"整目录豁免"）。
 * 整目录豁免（如 `.gitleaks.toml` 里的 `^docs/`）会让藏进这些目录的凭据一起躲过扫描，
 * 所以这里逐文件登记，且每条都写清为什么它安全。
 *
 * ⚠️ **本守卫自己的源码也在白名单里**（`SELF`）。理由：它是"AK 形态"的定义者，
 * 自检固件与注释里必须示范"什么看着像 AK"，否则没法证明判据有效。不豁免它的话，
 * 守卫会扫到自己、CI 永远红 —— 这个坑在首次实跑时就踩到了。
 */
const SELF = 'scripts/check-credential-residue.mjs';
const AK_SHAPE_ALLOWLIST = [
  {
    file: SELF,
    reason:
      '本守卫自身：定义 AK 形态 + 已知固定值登记表 + 自检固件 + 注释示例，必须示范"看着像 AK"的串',
  },
  // ⚠️ 2026-10-07：这里原先还有一条
  //   `klearvoy-backend/src/test/java/com/klearvoy/config/OssCredentialProductionCheckTest.java`
  //   （理由：该单测用 `LTAI` + 人造后缀构造占位符）。**已撤掉** —— 它的 9 处命中全是同一个
  //   `LTAI0exampleKeyId00`，现在由 `AK_SHAPE_KNOWN_VALUES` 按**值**豁免。按值豁免比按**文件**
  //   豁免更紧：那个文件重新纳入扫描，将来真出现别的 AK 形态会被报出来。
];

/**
 * 服务器侧的残留形态（`--scan-dir` 用）。这些是 A1 实测踩到的三类：
 *   · `env.bak*` —— 轮换前的备份（旧 AK 明文）；`cp -a` 造出来的，命名可能是
 *     `env.bak-20260923_114009`，也可能因为多次手工操作变成日期与 mtime 不符的变体。
 *   · `.bash_history` —— 凭据被当命令行参数敲过。
 *   · `filter-replacements.txt` —— `git filter-repo` 的替换清单。
 */
const SERVER_RESIDUE_PATTERNS = [
  { re: /^env\.bak/, label: '轮换前的 env 备份（可能含旧凭据）' },
  { re: /^\.bash_history$/, label: 'shell history（可能含命令行传入的凭据）' },
  { re: /^filter-replacements\.txt$/, label: 'git-filter-repo 替换清单' },
  { re: /^\.env$/, label: 'dotenv（确认是否含明文凭据）' },
];

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    repoRoot: '.',
    minTracked: DEFAULT_MIN_TRACKED,
    scanDir: null,
    filesFrom: null,
    selfTest: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--repo-root') opts.repoRoot = argv[++i];
    else if (a.startsWith('--repo-root=')) opts.repoRoot = a.slice('--repo-root='.length);
    else if (a === '--min-tracked') opts.minTracked = Number(argv[++i]);
    else if (a.startsWith('--min-tracked=')) opts.minTracked = Number(a.slice('--min-tracked='.length));
    else if (a === '--files-from') opts.filesFrom = argv[++i];
    else if (a.startsWith('--files-from=')) opts.filesFrom = a.slice('--files-from='.length);
    else if (a === '--scan-dir') opts.scanDir = argv[++i];
    else if (a.startsWith('--scan-dir=')) opts.scanDir = a.slice('--scan-dir='.length);
    else if (a === '-h' || a === '--help') {
      console.log(
        '用法：node scripts/check-credential-residue.mjs [--self-test] [--repo-root <路径>] [--min-tracked N]\n' +
          '      node scripts/check-credential-residue.mjs --files-from <列表文件>\n' +
          '      node scripts/check-credential-residue.mjs --scan-dir <目录>   # 服务器侧残留扫描',
      );
      process.exit(0);
    } else {
      console.error(`未知参数：${a}`);
      process.exit(1);
    }
  }
  return opts;
}

/** 逐个跟踪文件扫 AK 形态，返回 `{ file, line, sample }` 列表。 */
function scanTrackedForAkShape(repoRoot, tracked) {
  const hits = [];
  for (const rel of tracked) {
    const abs = path.join(repoRoot, rel);
    let text;
    try {
      const st = statSync(abs);
      // 只扫文本类且 < 2MB 的文件（大二进制里出现 LTAI 形态的概率极低且噪音大）。
      if (!st.isFile() || st.size > 2 * 1024 * 1024) continue;
      const buf = readFileSync(abs);
      if (buf.includes(0)) continue; // 含 NUL 字节 → 二进制
      text = buf.toString('utf8');
    } catch {
      continue; // 删了但仍在索引里（未提交的删除）等，跳过
    }
    if (!text.includes('LTAI')) continue;

    const allow = AK_SHAPE_ALLOWLIST.find((a) => a.file === rel);
    if (allow) continue; // 整个文件在白名单里

    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      // ⚠️ 用 `residualAkShapesInLine`（遍历该行**全部**命中）而不是只看第一个：
      //    一行里若同时出现「已知占位符 + 真形态」，只取第一个会因为跳过占位符而把真形态
      //    一起漏掉 —— 那是**假绿**（自检里有反向用例钉住）。
      for (const raw of residualAkShapesInLine(lines[i])) {
        hits.push({
          file: rel,
          line: i + 1,
          sample: raw.slice(0, 8) + '…', // 只留前 8 位，避免守卫自己成为泄漏点
        });
      }
    }
  }
  return hits;
}

/** 仓库侧：有没有"本该被忽略的凭据文件"却被跟踪了。 */
function scanForbiddenTracked(repoRoot, tracked) {
  const trackedSet = new Set(tracked.map((p) => p.split(path.sep).join('/')));
  return FORBIDDEN_TRACKED_PATHS.filter((p) => trackedSet.has(p));
}

/** 服务器侧：扫一个目录（默认只一层 + 已知子目录），找残留形态。 */
function scanServerDir(dir, maxDepth = 3) {
  const hits = [];
  const walk = (cur, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      for (const { re, label } of SERVER_RESIDUE_PATTERNS) {
        if (re.test(e.name)) {
          hits.push({ path: full, label });
        }
      }
      if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.git') {
        walk(full, depth + 1);
      }
    }
  };
  walk(dir, 0);
  return hits;
}

/** 自检：守卫本身必须有效。构造固件，判定"该报的报、不该报的不报"。 */
function selfTest() {
  const failures = [];
  const check = (name, cond) => {
    if (!cond) failures.push(name);
    console.log(`${cond ? '✓' : '✗'} ${name}`);
  };

  // ⚠️ 固件里的 AK 一律**分段拼接**造出来，绝不写字面量。理由有两层：
  //   ① 写字面量 = 把这个串本身变成仓库里的一个"AK 形态"（本守卫实跑时抓到过自己）；
  //   ② 尤其不能用**真实历史凭据**当固件——那是把已泄露的串再抄一遍。
  const fakeAk = 'LTAI' + '0' + 'exampleKeyId'.padEnd(14, '0'); // LTAI + 人造后缀

  // 1) AK 形态正则：真形态要命中
  check('AK 形态命中长串', AK_SHAPE.test(`OSS_ACCESS_KEY_ID=${fakeAk}`));
  AK_SHAPE.lastIndex = 0;

  // 2) 短串不该命中（< 12 位）
  check('AK 形态不命中短串', !AK_SHAPE.test('LTAI' + 'abc'));
  AK_SHAPE.lastIndex = 0;

  // 3) 非 LTAI 前缀不该命中
  check('AK 形态不命中他串', !AK_SHAPE.test('AKIA' + 'IOSFODNN7EXAMPLE'));
  AK_SHAPE.lastIndex = 0;

  // 4) 服务器残留形态：env.bak 命中，且能覆盖"日期不符"的变体
  const bak = SERVER_RESIDUE_PATTERNS[0].re;
  check('识别 env.bak-<ts>', bak.test('env.bak-20260923_114009'));
  check('识别 env.bak 日期不符变体', bak.test('env.bak-20260928_012201'));
  check('不误报 env.example', !bak.test('env.example'));

  // 5) .bash_history 精确命中
  check('识别 .bash_history', SERVER_RESIDUE_PATTERNS[1].re.test('.bash_history'));
  check('不误报 bash_history.bak', !SERVER_RESIDUE_PATTERNS[1].re.test('bash_history.bak'));

  // 6) 白名单条目必须带 reason（防空转：白名单变成"无理由豁免"就失去意义）
  check(
    '白名单每条都写了理由',
    AK_SHAPE_ALLOWLIST.every((a) => typeof a.reason === 'string' && a.reason.length > 5),
  );

  // 6b) 已知固定值登记表：每条必须带 reason（同上，防空转）
  check(
    '已知固定值每条都写了理由',
    AK_SHAPE_KNOWN_VALUES.every((v) => typeof v.reason === 'string' && v.reason.length > 5),
  );

  // 6c) 已知固定值是**全等**豁免，不是前缀/包含 —— 差一个字符必须照旧报红
  const known = AK_SHAPE_KNOWN_VALUES[0].value;
  check('已知固定值不被报', residualAkShapesInLine(`id = ${known}`).length === 0);
  check(
    '已知固定值 +1 字符仍被报（判据是全等，不是前缀）',
    residualAkShapesInLine(`id = ${known}0`).length === 1,
  );

  // 6d) 同一行「已知值 + 真形态」时，真形态**不许被漏掉**
  //     （只取该行第一个命中的写法会漏 —— 这是本次改动最容易引入的假绿）
  check(
    '同行「已知值 + 真形态」不漏报',
    residualAkShapesInLine(`a=${known} b=${'LTAI' + 'ABCDEFGHIJKLMN'}`).length === 1,
  );

  // 7) 禁用名单里的路径必须是**精确名**，不能含通配符（OP-57 的坑）
  check(
    '禁用名单无通配符',
    FORBIDDEN_TRACKED_PATHS.every((p) => !p.includes('*') && !p.includes('?')),
  );

  if (failures.length > 0) {
    console.error(`\n✗ 自检未通过（${failures.length} 项）：${failures.join('；')}`);
    process.exit(1);
  }
  console.log('\n✓ 自检通过');
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

const opts = parseArgs(process.argv.slice(2));

if (opts.selfTest) {
  selfTest();
  process.exit(0);
}

// ---- 服务器侧模式 ----
if (opts.scanDir) {
  if (!existsSync(opts.scanDir)) {
    console.error(`✗ 目录不存在：${opts.scanDir}`);
    process.exit(1);
  }
  const hits = scanServerDir(opts.scanDir);
  if (hits.length === 0) {
    console.log(`✓ 未在 ${opts.scanDir} 下发现凭据残留（env.bak* / .bash_history / filter-replacements.txt）`);
    process.exit(0);
  }
  console.error(`✗ 在 ${opts.scanDir} 下发现 ${hits.length} 处凭据残留，请逐项确认并销毁：\n`);
  for (const h of hits) {
    console.error(`  ${h.path}   ← ${h.label}`);
  }
  console.error(
    '\n处置：确认内容后 `shred -u -z -n 3 <文件>`（销毁前先 `sha256sum` 存证）；' +
      '`.bash_history` 清掉含凭据的行。详见 docs/handbook/部署手顺.md §15.4。',
  );
  process.exit(1);
}

// ---- 仓库侧模式（默认）----
/**
 * 解析可用的 git 可执行文件。Windows（尤其 Git Bash）下 `which git` 给的是
 * `/mingw64/bin/git` 这种 MSYS 路径，Node 的 spawnSync 解析不了（实测报 `EBUSY`），
 * 所以逐个候选试一遍，谁的 `--version` 能跑通用谁。
 */
function resolveGit() {
  const candidates = [
    'git', // Linux CI / 正常 PATH
    'git.exe', // Windows PATH
    'C:/Users/Praspera/.workbuddy-ai/binaries/PortableGit/versions/1.2.0/cmd/git.exe', // 本机兜底
  ];
  for (const c of candidates) {
    try {
      execFileSync(c, ['--version'], { stdio: 'pipe' });
      return c;
    } catch {
      /* 试下一个 */
    }
  }
  return null;
}

const gitBin = resolveGit();

let tracked;
let sourceDesc;
if (opts.filesFrom) {
  // 外部喂列表（沙箱里 spawnSync 不可用时的后门；见文件头说明）
  try {
    tracked = readFileSync(opts.filesFrom, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    sourceDesc = `--files-from ${opts.filesFrom}`;
  } catch (e) {
    console.error(`✗ 无法读取文件列表：${opts.filesFrom}（${e.message}）`);
    process.exit(1);
  }
} else {
  if (!gitBin) {
    console.error(
      '✗ 找不到可用的 git 可执行文件。\n' +
        '  在本机沙箱里 Node 的 spawnSync 可能被禁（EBUSY）—— 改用手动喂列表：\n' +
        '  git ls-files > /tmp/tracked.txt && node scripts/check-credential-residue.mjs --files-from /tmp/tracked.txt',
    );
    process.exit(1);
  }
  try {
    const out = execFileSync(gitBin, ['-C', opts.repoRoot, 'ls-files'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    tracked = out.split('\n').filter(Boolean);
    sourceDesc = `git ls-files（${gitBin}）`;
  } catch (e) {
    console.error(`✗ 无法列出 git 跟踪文件（repo-root=${opts.repoRoot}，git=${gitBin}）：${e.message}`);
    process.exit(1);
  }
}

// 防空转：扫不到足够的文件 = 守卫失效，拒绝静默通过
if (tracked.length < opts.minTracked) {
  console.error(
    `✗ 只扫到 ${tracked.length} 个跟踪文件（下限 ${opts.minTracked}，来源 ${sourceDesc}）—— ` +
      '多半是 repo-root 指错或 git 不可用，拒绝静默通过。',
  );
  process.exit(1);
}

const problems = [];

const forbidden = scanForbiddenTracked(opts.repoRoot, tracked);
if (forbidden.length > 0) {
  problems.push({
    kind: '入仓的凭据文件',
    items: forbidden.map((p) => `${p}   ← 该文件应被 .gitignore 覆盖、绝不该入仓`),
  });
}

const akHits = scanTrackedForAkShape(opts.repoRoot, tracked);
if (akHits.length > 0) {
  problems.push({
    kind: '跟踪文件里的 AK 形态',
    items: akHits.map((h) => `${h.file}:${h.line}   ${h.sample}`),
  });
}

if (problems.length > 0) {
  console.error(`✗ 凭据残留守卫未通过（${problems.length} 类问题）：\n`);
  for (const p of problems) {
    console.error(`【${p.kind}】`);
    for (const it of p.items) console.error(`  ${it}`);
    console.error('');
  }
  console.error(
    '说明：守卫不判断 AK 真假，只报"位置不对"或"形态可疑"。\n' +
      '  · 若确属测试占位符 → 把该文件加进 AK_SHAPE_ALLOWLIST 并写清 reason；\n' +
      '  · 若是真凭据入仓 → 按 docs/handbook/部署手顺.md §15 轮换并清洗历史。',
  );
  process.exit(1);
}

console.log(
  `✓ 凭据残留守卫通过（扫描 ${tracked.length} 个跟踪文件，来源 ${sourceDesc}；` +
    `禁用路径 ${FORBIDDEN_TRACKED_PATHS.length} 条均未入仓；` +
    `AK 形态整文件白名单 ${AK_SHAPE_ALLOWLIST.length} 条 / 已知固定值 ${AK_SHAPE_KNOWN_VALUES.length} 条）`,
);
