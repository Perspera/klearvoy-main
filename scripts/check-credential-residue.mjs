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
 * 一份脚本、三个调用点：
 *   · **仓库侧（CI）**：扫**仓库里**是否出现"本该被忽略却入了仓"的凭据文件
 *     （`deploy/env.prod` / `deploy/local.env` / `*.env.production.local` …），
 *     以及跟踪文件内容里的 **AK 形态** 与 **凭据赋值 / 私钥头 / URL 内嵌凭据**
 *     （2026-10-20 扩展：评估报告正文引用口令也是入仓泄漏，只查 `LTAI` 会漏）。
 *   · **工作区侧（默认同跑）**：扫**被 .gitignore 忽略、但仍留在盘上**的文本文件，
 *     找"凭据赋值 / 私钥头 / URL 内嵌凭据 / AK 形态"。这条路径是 2026-10-12
 *     补上的：当时生产 root 口令明文躺在 `logs/ssh_pw_test.py` 里，而它被
 *     `/logs/` 忽略 ⇒ 只扫 `git ls-files` 的旧守卫**完全看不见**。
 *     ⚠️ 已登记的本地凭据文件（`deploy/env.prod`、`config/application-dev.yml` …）
 *     与可重建的依赖/构建产物目录会被剪掉，见 `IGNORED_CREDENTIAL_FILE_ALLOWLIST`
 *     与 `IGNORED_PRUNE_PREFIXES`。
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
 *   node scripts/check-credential-residue.mjs --no-scan-ignored            # 只扫跟踪文件
 *   node scripts/check-credential-residue.mjs --files-from <列表文件>       # 外部喂跟踪文件列表
 *   node scripts/check-credential-residue.mjs --ignored-files-from <列表文件> # 外部喂忽略文件列表
 *   node scripts/check-credential-residue.mjs --scan-dir /root             # 服务器侧
 *
 * ## 为什么默认要扫忽略文件
 *
 * "被 .gitignore 忽略"只说明**不该入仓**，不说明**不该留在盘上**。生产凭据
 * 反而最常住在这些文件里（`deploy/env.prod`、`config/application-dev.yml`、
 * `logs/` 下的临时脚本）。旧实现只看得见 `git ls-files`，于是：
 *
 *   · 正确的本地凭据文件 → 应当被登记放行（否则每次本地运行都红，守卫会被关掉）；
 *   · **不该出现的副本**（`logs/ssh_pw_test.py` 这种把口令写进脚本的） → 必须报红。
 *
 * 剪枝只做两件事：① 跳过可重建的依赖/构建产物（`node_modules` / `.next` /
 * `target` / 图谱产物）；② 跳过 `.workbuddy-ai/tmp/` —— 那是**有意**存放
 * 一次探针与守卫变异夹具的目录，里面必然出现假 AK 形态。`logs/` **不剪**：
 * 2026-10-12 的事故就住在那儿。
 *
 * ⚠️ `--files-from` 存在的理由：本机沙箱里 Node 的 `spawnSync('git', …)` 可能返回
 * `EBUSY`（实测三个候选全失败），导致守卫在开发机上**无法被验证**。本仓规矩是
 * "没红过的绿不算证明"，所以留这条后门：`git -c core.quotepath=false ls-files > /tmp/f.txt` 由 shell 侧
 * 生成列表，再 `--files-from /tmp/f.txt` 喂进来，即可在无 spawn 权限的环境下验证。
 * CI（Ubuntu）不受此限，走默认的 `git ls-files` 路径。
 * 同一后门也适用于忽略文件：`git -c core.quotepath=false ls-files -o -i --exclude-standard > /tmp/i.txt`
 * + `--ignored-files-from /tmp/i.txt`。只给 `--files-from` 时，忽略文件扫描会
 * **打印一条警告并跳过**（而不是假装扫过）。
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
 * 跟踪 / 忽略文件里**允许出现的凭据赋值值**（按值**全等**登记，不按文件或目录豁免）。
 *
 * 为什么需要它：把「凭据赋值」判据从忽略文件扩展到**跟踪文件**后，测试夹具会命中：
 * `TEST_SECRET = "test-secret-key-…"`、`TOKEN = "ZzComboTokenQ9"` 这类常量不是可用凭据，
 * 但静态判据分不清。按**值**登记比按**文件**登记更紧（同 `AK_SHAPE_KNOWN_VALUES` 的教训：
 * 整文件豁免会让该文件里将来出现的真凭据一起躲过扫描）。
 *
 * ⚠️ 判据是全等；差一个字符照旧报红。
 * ⚠️ 每条必须写 `reason`（自检会查）。
 * ⚠️ **不要**把真实历史口令加进来 —— 真凭据应当轮换 + 从文件/历史清除，而不是豁免。
 */
const CREDENTIAL_VALUE_ALLOWLIST = [
  {
    value: 'ADMIN_PASSWORD',
    reason: 'AdminBootstrapInitializer 的 `ENV_PASSWORD` 常量值是**环境变量名**，不是口令本身',
  },
  {
    value: 'TRANSLATION_API_KEY',
    reason: 'TranslationSettingsService 的 `KEY_API_KEY` 常量值是**环境变量名**，不是 API key 本身',
  },
  {
    value: 'test-secret-key-at-least-32-bytes-long-for-hs256!!',
    reason: 'AuthTestSupport 的 HS256 测试密钥（仅集成测试签名用，非生产）',
  },
  {
    value: 'header.payload.signature',
    reason: 'JwtAuthenticationFilterTest 的假 JWT 三段式（不可解析、不可用）',
  },
  {
    value: 'ZzMultiFilterTokenQ9',
    reason: 'ProductMultiFilterIntegrationTest 的查询关键词夹具（不是 JWT）',
  },
  {
    value: 'ZzMultiFilterDraftOnlyQ9',
    reason: 'ProductMultiFilterIntegrationTest 的草稿态查询关键词夹具（不是 JWT）',
  },
  {
    value: 'ZzComboTokenQ9',
    reason: 'ProductQueryCombinationIntegrationTest 的查询关键词夹具（不是 JWT）',
  },
  {
    value: 'ZzDraftOnlyComboQ9',
    reason: 'ProductQueryCombinationIntegrationTest 的草稿态查询关键词夹具（不是 JWT）',
  },
  {
    value: 'ZzVisibilityTokenQ7',
    reason: 'ProductVisibilityIntegrationTest 的查询关键词夹具（不是 JWT）',
  },
  {
    value: 'ZzShtOnlyToken',
    reason: 'PublicContentIntegrationTest 的供应商型号夹具（只用于证明公开搜索不按 shtModel 命中，不是 JWT）',
  },
  {
    value: 'smoke-token',
    reason: 'admin-smoke.mjs 在非 LIVE 模式下注入的假 localStorage token（不访问真实 API）',
  },
  {
    value: 'correct-password',
    reason: 'DisabledAccountLoginIntegrationTest 的集成测试登录口令夹具（不是生产口令）',
  },
  {
    value: 'original-pass-1',
    reason: 'RegisterEmailEnumerationIntegrationTest 的集成测试口令夹具（注册枚举测试，不是生产口令）',
  },
  {
    value: 'attacker-pass-1',
    reason: 'RegisterEmailEnumerationIntegrationTest 的集成测试口令夹具（注册枚举测试，不是生产口令）',
  },
  {
    value: 'MAIL_PASSWORD',
    reason: 'MailSettingsService 的 KEY_PASSWORD 常量值是环境变量名，不是口令本身',
  },
  {
    value: 'SuperSecretValue',
    reason: 'MailSettingsServiceTest 的测试口令夹具（只用于证明响应不回明文，不是生产口令）',
  },
];
const CREDENTIAL_VALUE_SET = new Set(CREDENTIAL_VALUE_ALLOWLIST.map((v) => v.value));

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
 * 凭据赋值 / 私钥头扫描的**整文件**白名单（与上面的 AK 白名单分开，避免把
 * `AK_SHAPE_ALLOWLIST` 的历史语义改掉）。
 *
 * 目前只有一条：`check-repo-hygiene.mjs` 是**私钥头判据的定义者**，必须把
 * `-----BEGIN … PRIVATE KEY-----` 写成字面量才能识别它们；与本脚本 `SELF`
 * 同性质。它不接触任何真实私钥。
 */
const CREDENTIAL_SHAPE_FILE_ALLOWLIST = [
  {
    file: 'scripts/check-repo-hygiene.mjs',
    reason: '私钥头守卫自身：必须把 PEM 头写成字面量才能识别私钥，不含真实私钥',
  },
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

/**
 * 忽略文件扫描时**整目录剪掉**的前缀（"可重建 / 第三方 / 一次性探针"三类）。
 *
 * 判据不是"大不大"，而是"**源头是否已在别处被扫过**"：
 *   · `node_modules` / `.next` / `target` 是依赖与构建产物，内容来自入仓源码；
 *   · `graphify-*` / `graphflow-*` / `.graphflow*` 是同一批源码的图谱缓存；
 *   · `.workbuddy-ai/tmp/` 是**有意**存放一次性探针与守卫变异夹具的目录，
 *     里面必然出现"假 AK 形态"（例如把 `LTAI0exampleKeyId00` 再复制一份做
 *     近邻变异），扫它只会制造永久红灯。
 *
 * ⚠️ **不剪 `logs/`**：2026-10-12 的明文 root 口令就住在 `logs/ssh_pw_test.py`。
 *    也不剪 `.workbuddy-ai/memory/`、`deliverables/`（它们是入仓的）。
 */
const IGNORED_PRUNE_PREFIXES = [
  'klearvoy-web/node_modules/',
  'klearvoy-web/.next/',
  'klearvoy-backend/target/',
  'web/node_modules/',
  'web/dist/',
  'web/.astro/',
  'graphify-out/',
  'graphflow-out/',
  '.graphflow/',
  '.graphflow-cache/',
  '.workbuddy-ai/tmp/',
];

/**
 * 忽略文件里**预期就该有凭据**的文件（逐文件登记 + 理由，不做目录豁免）。
 *
 * 这份名单与 `.gitignore` 的"Secrets / 本地配置"段同源：它们本来就不入仓，
 * 存在的目的就是放真实凭据。扫到它们不算残留，**副本出现在别处**才算。
 * ⚠️ 只写**精确路径**，不写通配符 —— 通配会连 `*.example` 模板一起放行。
 */
const IGNORED_CREDENTIAL_FILE_ALLOWLIST = [
  {
    file: 'deploy/env.prod',
    reason: '生产部署密钥文件本体（gitignore）；发布脚本读取它，存在即预期',
  },
  {
    file: 'deploy/local.env',
    reason: '本机发布配置（gitignore）；含服务器地址/私钥路径，存在即预期',
  },
  {
    file: 'klearvoy-backend/config/application-dev.yml',
    reason: '本地开发配置（gitignore）；含 DB 口令与 OSS AK/SK，存在即预期',
  },
  {
    file: 'klearvoy-backend/src/main/resources/application-dev.yml',
    reason: '旧路径的本地开发配置（gitignore 覆盖 `**/application-dev.yml`），存在即预期',
  },
  {
    file: 'klearvoy-web/.env.local',
    reason: '前端本地环境变量（gitignore），存在即预期',
  },
  {
    file: 'klearvoy-web/.env.production',
    reason: '前端生产环境变量（gitignore），存在即预期',
  },
  {
    file: 'klearvoy-web/.env.production.local',
    reason: '前端生产本地覆盖（gitignore），存在即预期',
  },
];

/**
 * 跟踪 / 忽略文件里要抓的**四类高信号形态**。
 *
 * 两类文件共用：跟踪文件里也可能把口令写进文档（2026-10-12 评估报告正文
 * 直接引用了 root 口令，只查 `LTAI` 会漏）；忽略文件里更常见的是
 * "把口令写进临时脚本 / 私钥落到工作区"。**赋值、私钥头、URL 内嵌凭据**
 * 三类都要抓 —— 2026-10-12 的 `PASSWORD = "…"` 正是第一类。
 *
 * 精确度优先的取舍（都会漏掉一些真凭据，但保证守卫不被误报淹没）：
 *   · 值必须是**引号包起来的**、≥8 字符、**无空白**、**纯 ASCII**；
 *   · 值命中 `example` / `placeholder` / `${…}` / `xxx` 等占位符形态则放行；
 *   · 小写配置键只在**配置文件扩展名**里扫（避免 i18n 的 `password: 'Password'`）；
 *   · 大写 env/常量键额外要求"值不等于键名"。
 */
const CONFIG_SECRET_EXTENSIONS = [
  '.yml',
  '.yaml',
  '.properties',
  '.env',
  '.conf',
  '.ini',
  '.toml',
  '.json',
  '.xml',
];

/** 值占位符 / 说明文本的放行形态（大小写不敏感）。 */
const PLACEHOLDER_VALUE =
  /(example|placeholder|changeme|change-me|your[-_]?|redacted|dummy|sample|fake|todo|<[^>]*>|\$\{|\$[A-Z_]+|\*{3,}|x{5,}|\.{3,})/i;

/**
 * 大写 env / 常量键：`PASSWORD = "…"`、`DB_PASSWORD: "…"`、`JWT_SECRET=…`、
 * `OSS_ACCESS_KEY_ID=…`。前缀可选（`PASSWORD` 本身也要命中）。
 * `["']?` 兼容 JSON / Python dict 的 `"PASSWORD": "…"` 形态；
 * `[rRbBuUfF]{1,2}?` 兼容 Python 的 `r"…"` / `b"…"` 原始字节串。
 */
const ENV_SECRET_ASSIGNMENT =
  /\b(?:[A-Z][A-Z0-9_]*_)?(PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|ACCESS_?KEY(?:_?ID)?|PRIVATE_?KEY)\b["']?\s*[:=]\s*(?:[rRbBuUfF]{1,2})?(['"])([^'"]{8,})\2/g;

/** 小写配置键；只在 `CONFIG_SECRET_EXTENSIONS` 里生效。 */
const CONFIG_SECRET_ASSIGNMENT =
  /\b(password|passwd|secret|token|api[_-]?key|access[_-]?key(?:[_-]?id)?|private[_-]?key)\b["']?\s*[:=]\s*(?:[rRbBuUfF]{1,2})?(['"])([^'"]{8,})\2/gi;

/** PEM 私钥头（与 `check-repo-hygiene.mjs` 同口径，但这里只看忽略文件）。 */
const PRIVATE_KEY_HEADER = /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/;

/** `scheme://user:password@host` —— 连接串里内嵌的凭据。 */
const URL_EMBEDDED_CREDENTIAL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"']+:[^\s/@"']+@/i;

/**
 * URL 里的**占位符 userinfo**（文档示例 / 模板），不算真凭据。
 * 典型：`jdbc:mysql://user:pass@host`、`https://example.com`、`${DB_URL}`。
 * ⚠️ 不把 `user:pass` 加进通用 `PLACEHOLDER_VALUE`：那一层还会匹配"值"，
 *    而这里的判据只针对整条 URL，范围更窄。
 */
const URL_PLACEHOLDER =
  /(?:user:pass(?:word)?|example|placeholder|redacted|your[-_]?|xxx|\*\*\*|<[^>]*>|\$\{)/i;

/** 占位符 / 说明文本 / 非 ASCII（i18n 译文）都不算凭据。 */
function isPlaceholderCredentialValue(value) {
  if (value.length < 8) return true;
  if (!/^[\x21-\x7e]+$/.test(value)) return true; // 含空白或非 ASCII
  return PLACEHOLDER_VALUE.test(value);
}

/**
 * 从**一行文本**里抽出凭据形态（跟踪文件与忽略文件共用同一份判据）。
 * 抽成纯函数供扫描与自检共用（同 `residualAkShapesInLine`，避免两处判据漂移）。
 *
 * @param {string} line
 * @param {string} file 归一化后的仓库相对路径（用于判断配置扩展名）
 * @returns {Array<{ kind: string, sample: string }>}
 */
function credentialShapesInLine(line, file) {
  const shapes = [];
  // 同一行里 `"PASSWORD": "…"` 会被大写 env 判据与小写配置判据同时命中；
  // 按**键名**去重，避免同一处泄漏报两遍（键名大小写不敏感）。
  const reportedKeys = new Set();

  if (PRIVATE_KEY_HEADER.test(line)) {
    shapes.push({ kind: '私钥头', sample: '-----BEGIN … PRIVATE KEY-----' });
  }

  let m;
  ENV_SECRET_ASSIGNMENT.lastIndex = 0;
  while ((m = ENV_SECRET_ASSIGNMENT.exec(line))) {
    if (isPlaceholderCredentialValue(m[3])) continue;
    if (CREDENTIAL_VALUE_SET.has(m[3])) continue;
    const key = m[1].toUpperCase();
    if (reportedKeys.has(key)) continue;
    reportedKeys.add(key);
    shapes.push({ kind: '凭据赋值', sample: `${m[1]} = "***"` });
  }

  const ext = path.extname(file).toLowerCase();
  if (CONFIG_SECRET_EXTENSIONS.includes(ext)) {
    CONFIG_SECRET_ASSIGNMENT.lastIndex = 0;
    while ((m = CONFIG_SECRET_ASSIGNMENT.exec(line))) {
      if (isPlaceholderCredentialValue(m[3])) continue;
      if (CREDENTIAL_VALUE_SET.has(m[3])) continue;
      if (m[3].toLowerCase() === m[1].toLowerCase()) continue; // password: 'Password'
      const key = m[1].toUpperCase();
      if (reportedKeys.has(key)) continue;
      reportedKeys.add(key);
      shapes.push({ kind: '凭据赋值', sample: `${m[1]}: "***"` });
    }
  }

  const urlMatch = line.match(URL_EMBEDDED_CREDENTIAL);
  if (urlMatch && !URL_PLACEHOLDER.test(urlMatch[0])) {
    shapes.push({
      kind: 'URL 内嵌凭据',
      sample: line
        .replace(URL_EMBEDDED_CREDENTIAL, (match) => match.replace(/\/\/[^@]*@/, '//***:***@'))
        .trim()
        .slice(0, 120),
    });
  }

  return shapes;
}

// ---------------------------------------------------------------------------
// 工具
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    repoRoot: '.',
    minTracked: DEFAULT_MIN_TRACKED,
    scanDir: null,
    filesFrom: null,
    ignoredFilesFrom: null,
    scanIgnored: true,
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
    else if (a === '--ignored-files-from') opts.ignoredFilesFrom = argv[++i];
    else if (a.startsWith('--ignored-files-from=')) opts.ignoredFilesFrom = a.slice('--ignored-files-from='.length);
    else if (a === '--no-scan-ignored') opts.scanIgnored = false;
    else if (a === '--scan-ignored') opts.scanIgnored = true;
    else if (a === '--scan-dir') opts.scanDir = argv[++i];
    else if (a.startsWith('--scan-dir=')) opts.scanDir = a.slice('--scan-dir='.length);
    else if (a === '-h' || a === '--help') {
      console.log(
        '用法：node scripts/check-credential-residue.mjs [--self-test] [--repo-root <路径>] [--min-tracked N]\n' +
          '      node scripts/check-credential-residue.mjs [--no-scan-ignored]   # 默认同时扫被忽略的工作区文件\n' +
          '      node scripts/check-credential-residue.mjs --files-from <列表文件> [--ignored-files-from <列表文件>]\n' +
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

/**
 * 逐个跟踪文件扫两类形态，返回 `{ file, line, kind, sample }` 列表：
 *   ① `LTAI` + 长串（真 AK 入仓）；
 *   ② 凭据赋值 / 私钥头 / URL 内嵌凭据。
 *
 * 为什么把 ② 也放进跟踪文件：2026-10-12 的评估报告把明文 root 口令写进了
 * `deliverables/…-2026-10-12.md` 并随 `2857027` 入仓 —— 只查 `LTAI` 的旧版
 * 对「报告正文引用口令」完全无感。测试夹具按**值**登记在
 * `CREDENTIAL_VALUE_ALLOWLIST`，不按文件豁免。
 */
function scanTrackedForCredentialShapes(repoRoot, tracked) {
  const hits = [];
  for (const rel of tracked) {
    const abs = path.join(repoRoot, rel);
    let text;
    try {
      const st = statSync(abs);
      // 只扫文本类且 < 2MB 的文件（大二进制里出现凭据形态的概率极低且噪音大）。
      if (!st.isFile() || st.size > 2 * 1024 * 1024) continue;
      const buf = readFileSync(abs);
      if (buf.includes(0)) continue; // 含 NUL 字节 → 二进制
      text = buf.toString('utf8');
    } catch {
      continue; // 删了但仍在索引里（未提交的删除）等，跳过
    }

    // 整文件白名单：AK 判据的 `SELF` + 凭据形态判据的私钥头守卫自身。
    // 测试夹具一律按值豁免，不按文件。
    const allow =
      AK_SHAPE_ALLOWLIST.find((a) => a.file === rel) ||
      CREDENTIAL_SHAPE_FILE_ALLOWLIST.find((a) => a.file === rel);
    if (allow) continue;

    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      for (const shape of credentialShapesInLine(lines[i], rel)) {
        hits.push({ file: rel, line: i + 1, kind: shape.kind, sample: shape.sample });
      }
      // ⚠️ 用 `residualAkShapesInLine`（遍历该行**全部**命中）而不是只看第一个：
      //    一行里若同时出现「已知占位符 + 真形态」，只取第一个会因为跳过占位符而把真形态
      //    一起漏掉 —— 那是**假绿**（自检里有反向用例钉住）。
      for (const raw of residualAkShapesInLine(lines[i])) {
        hits.push({
          file: rel,
          line: i + 1,
          kind: 'AK 形态',
          sample: raw.slice(0, 8) + '…', // 只留前 8 位，避免守卫自己成为泄漏点
        });
      }
    }
  }
  return hits;
}

/**
 * 工作区侧：扫**被 gitignore 忽略、但仍留在盘上**的文本文件。
 *
 * 返回 `{ hits, scanned, skipped }`。`skipped` 是"剪枝 + 预期凭据文件 + 二进制 +
 * 超大文件"的合计，用来证明扫描没有静默缩水（防空转）。
 *
 * 判据与跟踪文件一致：都查 `credentialShapesInLine`（赋值 / 私钥头 / URL 内嵌凭据）
 * **外加** `residualAkShapesInLine` 的 `LTAI` 形态。差别只在**豁免方式**：
 *   · 跟踪文件按值登记测试夹具（`CREDENTIAL_VALUE_ALLOWLIST`），整文件只放行守卫自身；
 *   · 忽略文件按**预期凭据文件**逐条放行（`IGNORED_CREDENTIAL_FILE_ALLOWLIST`），
 *     并剪掉可重建的依赖 / 构建产物。
 */
function scanIgnoredForCredentials(repoRoot, ignored) {
  const hits = [];
  let scanned = 0;
  let skipped = 0;

  for (const rel of ignored) {
    const norm = rel.split(path.sep).join('/');

    if (IGNORED_PRUNE_PREFIXES.some((p) => norm.startsWith(p))) {
      skipped += 1;
      continue;
    }
    if (IGNORED_CREDENTIAL_FILE_ALLOWLIST.some((a) => a.file === norm)) {
      skipped += 1;
      continue;
    }

    let text;
    try {
      const st = statSync(path.join(repoRoot, rel));
      if (!st.isFile() || st.size > 2 * 1024 * 1024) {
        skipped += 1;
        continue;
      }
      const buf = readFileSync(path.join(repoRoot, rel));
      if (buf.includes(0)) {
        skipped += 1;
        continue;
      }
      text = buf.toString('utf8');
    } catch {
      skipped += 1;
      continue; // 枚举后被删 / 权限不足，跳过
    }

    scanned += 1;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      for (const shape of credentialShapesInLine(lines[i], norm)) {
        hits.push({ file: norm, line: i + 1, kind: shape.kind, sample: shape.sample });
      }
      // AK 形态与跟踪文件同一判据（含"已知固定值按值豁免"）。
      for (const raw of residualAkShapesInLine(lines[i])) {
        hits.push({
          file: norm,
          line: i + 1,
          kind: 'AK 形态',
          sample: raw.slice(0, 8) + '…',
        });
      }
    }
  }

  return { hits, scanned, skipped };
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

  // 6e) 凭据赋值登记表：每条必须带 reason；已登记值放行、差一个字符照旧报红
  check(
    '凭据赋值登记表每条都写了理由',
    CREDENTIAL_VALUE_ALLOWLIST.every((v) => typeof v.reason === 'string' && v.reason.length > 5),
  );
  const knownCredential = CREDENTIAL_VALUE_ALLOWLIST[2].value;
  check(
    '已登记的测试夹具值不被报',
    credentialShapesInLine(`TOKEN = "${knownCredential}"`, 'x.java').length === 0,
  );
  check(
    '登记值 +1 字符仍被报（全等）',
    credentialShapesInLine(`TOKEN = "${knownCredential}0"`, 'x.java').length === 1,
  );

  // 7) 禁用名单里的路径必须是**精确名**，不能含通配符（OP-57 的坑）
  check(
    '禁用名单无通配符',
    FORBIDDEN_TRACKED_PATHS.every((p) => !p.includes('*') && !p.includes('?')),
  );

  // 8) 忽略文件：大写 env / 常量赋值必须命中
  //    固件值一律是假串；别用真实历史凭据（那等于把已泄露的串再抄一遍）。
  const fakeSecret = 's3cret-Pass';
  check(
    '忽略文件：PASSWORD 赋值命中',
    credentialShapesInLine(`PASSWORD = "${fakeSecret}"`, 'logs/probe.py').length === 1,
  );
  check(
    '忽略文件：DB_PASSWORD 赋值命中',
    credentialShapesInLine(`DB_PASSWORD: "${fakeSecret}"`, 'deploy/x.yml').length === 1,
  );
  check(
    '忽略文件：JWT_SECRET 赋值命中',
    credentialShapesInLine(`JWT_SECRET = '0123456789abcdef'`, 'deploy/x.env').length === 1,
  );
  check(
    '忽略文件：JSON 键形态命中',
    credentialShapesInLine(`"PASSWORD": "${fakeSecret}"`, 'conf/x.json').length === 1,
  );
  check(
    '忽略文件：Python raw string 命中',
    credentialShapesInLine(`PASSWORD = r"${fakeSecret}"`, 'logs/x.py').length === 1,
  );

  // 9) 忽略文件：占位符 / 环境变量 / i18n 译文**不许**命中（防误报）
  check(
    '忽略文件：${VAR} 占位符不命中',
    credentialShapesInLine('API_KEY = "${API_KEY}"', 'deploy/x.env').length === 0,
  );
  check(
    '忽略文件：example 占位符不命中',
    credentialShapesInLine('PASSWORD = "example-password"', 'deploy/x.env').length === 0,
  );
  check(
    '忽略文件：i18n 句子不命中（含空格）',
    credentialShapesInLine(
      "INVALID_TOKEN: 'Invalid authentication, please log in again'",
      'i18n/en.ts',
    ).length === 0,
  );
  check(
    '忽略文件：CJK 译文不命中（非 ASCII）',
    credentialShapesInLine("INVALID_TOKEN: '无效的身份认证'", 'i18n/zh.ts').length === 0,
  );

  // 10) 小写配置键只在配置文件扩展名里生效；值等于键名时放行
  check(
    '忽略文件：yml 里的 password 命中',
    credentialShapesInLine(`password: "${fakeSecret}"`, 'conf/app.yml').length === 1,
  );
  check(
    '忽略文件：ts 里的 password 不命中（i18n 误报面）',
    credentialShapesInLine(`password: "${fakeSecret}"`, 'i18n/locales/en.ts').length === 0,
  );
  check(
    '忽略文件：password: Password 不命中',
    credentialShapesInLine("password: 'Password'", 'conf/app.yml').length === 0,
  );

  // 11) 私钥头 / URL 内嵌凭据
  //     私钥头用分段拼接造：整段字面量会被 check-repo-hygiene 的私钥头守卫抓到。
  const pemHeader = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
  check(
    '忽略文件：私钥头命中',
    credentialShapesInLine(pemHeader, 'logs/id_rsa').length === 1,
  );
  const urlShape = credentialShapesInLine('DATABASE_URL=mysql://user:hunter2pass@db:3306/x', 'deploy/x.env');
  check('忽略文件：URL 内嵌凭据命中', urlShape.length === 1);
  check(
    '忽略文件：URL 内嵌凭据被掩码',
    urlShape.length === 1 && urlShape[0].sample.includes('***') && !urlShape[0].sample.includes('hunter2pass'),
  );
  check(
    '文档里的占位 URL（user:pass）不命中',
    credentialShapesInLine('jdbc:mysql://user:pass@host', 'docs/x.md').length === 0,
  );

  // 12) 忽略文件的白名单 / 剪枝名单本身要可维护
  check(
    '忽略文件白名单每条都写了理由且是精确路径',
    IGNORED_CREDENTIAL_FILE_ALLOWLIST.every(
      (a) => typeof a.reason === 'string' && a.reason.length > 5 && !a.file.includes('*') && !a.file.includes('?'),
    ),
  );
  check(
    '凭据形态整文件白名单每条都写了理由',
    CREDENTIAL_SHAPE_FILE_ALLOWLIST.every(
      (a) => typeof a.reason === 'string' && a.reason.length > 5 && !a.file.includes('*') && !a.file.includes('?'),
    ),
  );
  check(
    '忽略文件剪枝名单非空且都是目录前缀',
    IGNORED_PRUNE_PREFIXES.length > 0 && IGNORED_PRUNE_PREFIXES.every((p) => p.endsWith('/')),
  );
  check(
    '忽略文件剪枝不包含 logs/（2026-10-12 的事故就在 logs/）',
    !IGNORED_PRUNE_PREFIXES.includes('logs/') && !IGNORED_PRUNE_PREFIXES.includes('klearvoy-backend/logs/'),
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
        '  git -c core.quotepath=false ls-files > /tmp/tracked.txt && node scripts/check-credential-residue.mjs --files-from /tmp/tracked.txt',
    );
    process.exit(1);
  }
  try {
    // `-c core.quotepath=false`：默认 git 会把非 ASCII 路径转义成 `"\346\226…"`，
    // 那种串 `statSync` 找不到 → 中文名文件会被静默跳过（本仓有中文文档名）。
    const out = execFileSync(
      gitBin,
      ['-c', 'core.quotepath=false', '-C', opts.repoRoot, 'ls-files'],
      {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      },
    );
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

const trackedHits = scanTrackedForCredentialShapes(opts.repoRoot, tracked);
if (trackedHits.length > 0) {
  problems.push({
    kind: '跟踪文件里的凭据形态',
    items: trackedHits.map((h) => `${h.file}:${h.line}   [${h.kind}] ${h.sample}`),
  });
}

// ---- 工作区侧：被 gitignore 忽略、但仍留在盘上的文件 ----
// 这条路径是 2026-10-12 补的：当时生产 root 口令明文躺在 `logs/ssh_pw_test.py`，
// 而 `/logs/` 被忽略 ⇒ 只扫 `git ls-files` 的旧守卫完全看不见。
let ignoredScan = null;
if (opts.scanIgnored) {
  let ignored = null;

  if (opts.ignoredFilesFrom) {
    // 沙箱后门（与 --files-from 同族；见文件头说明）
    try {
      ignored = readFileSync(opts.ignoredFilesFrom, 'utf8')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    } catch (e) {
      console.error(`✗ 无法读取忽略文件列表：${opts.ignoredFilesFrom}（${e.message}）`);
      process.exit(1);
    }
  } else if (opts.filesFrom) {
    // 只给了跟踪文件列表：不能假装忽略文件也扫过了（loud 优于 silent）。
    console.log(
      '⚠ 跳过忽略文件扫描：--files-from 模式下无法枚举忽略文件；' +
        '需要时加 `--ignored-files-from <列表文件>`（`git -c core.quotepath=false ls-files -o -i --exclude-standard`）。',
    );
  } else if (!gitBin) {
    console.error(
      '✗ 找不到可用的 git，无法枚举被忽略的工作区文件。\n' +
        '  若确实只想扫跟踪文件，显式加 `--no-scan-ignored`。',
    );
    process.exit(1);
  } else {
    try {
      const out = execFileSync(
        gitBin,
        [
          '-c',
          'core.quotepath=false',
          '-C',
          opts.repoRoot,
          'ls-files',
          '--others',
          '--ignored',
          '--exclude-standard',
        ],
        { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
      );
      ignored = out.split('\n').filter(Boolean);
    } catch (e) {
      console.error(`✗ 无法列出被忽略的工作区文件（repo-root=${opts.repoRoot}）：${e.message}`);
      process.exit(1);
    }
  }

  if (ignored) {
    ignoredScan = scanIgnoredForCredentials(opts.repoRoot, ignored);
    if (ignoredScan.hits.length > 0) {
      problems.push({
        kind: '忽略文件里的凭据形态',
        items: ignoredScan.hits.map((h) => `${h.file}:${h.line}   [${h.kind}] ${h.sample}`),
      });
    }
  }
}

if (problems.length > 0) {
  console.error(`✗ 凭据残留守卫未通过（${problems.length} 类问题）：\n`);
  for (const p of problems) {
    console.error(`【${p.kind}】`);
    for (const it of p.items) console.error(`  ${it}`);
    console.error('');
  }
  console.error(
    '说明：守卫不判断凭据真假，只报"位置不对"或"形态可疑"。\n' +
      '  · 跟踪文件里的测试夹具 → 按值加进 AK_SHAPE_KNOWN_VALUES（AK）或 CREDENTIAL_VALUE_ALLOWLIST（凭据赋值）并写清 reason；\n' +
      '  · 忽略文件里的预期本地凭据 → 加进 IGNORED_CREDENTIAL_FILE_ALLOWLIST 并写清 reason；\n' +
      '  · 若是真凭据 → 按 docs/handbook/部署手顺.md §15 轮换，并销毁副本 / 清洗历史。',
  );
  process.exit(1);
}

console.log(
  `✓ 凭据残留守卫通过（扫描 ${tracked.length} 个跟踪文件，来源 ${sourceDesc}；` +
    `禁用路径 ${FORBIDDEN_TRACKED_PATHS.length} 条均未入仓；` +
    `AK 形态整文件白名单 ${AK_SHAPE_ALLOWLIST.length} 条 / 已知固定值 ${AK_SHAPE_KNOWN_VALUES.length} 条；` +
    `凭据形态整文件白名单 ${CREDENTIAL_SHAPE_FILE_ALLOWLIST.length} 条 / 按值白名单 ${CREDENTIAL_VALUE_ALLOWLIST.length} 条` +
    (ignoredScan
      ? `；忽略文件 ${ignoredScan.scanned} 个（剪枝 ${ignoredScan.skipped} 个））`
      : '；忽略文件未扫描）'),
);
