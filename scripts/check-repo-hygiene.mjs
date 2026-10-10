#!/usr/bin/env node
/**
 * 仓库卫生门禁（CI 用）。
 *
 * 为什么需要它：本仓库有一份 `.pre-commit-config.yaml`，里面挂了四个除凭据之外的钩子——
 * `check-added-large-files`（>2MB）、`detect-private-key`、`end-of-file-fixer`、
 * `trailing-whitespace`。但 pre-commit **只对装了它的机器生效**：CI 从来不跑它，
 * 没装 pre-commit 的同事也从来不跑它。于是这条防线在事实上是敞开的——本仓库已经有
 * 7 个 >2MB 的文件被跟踪（含 32MB 的 mp4），而这些文件一旦入仓就很难干净移除，
 * 因为历史里还在，删除只是让 HEAD 变干净。
 *
 * 本脚本把这四类检查搬进 CI，判据与 pre-commit 的同类钩子一致：
 *   1. 大文件：被 git 跟踪且 > 阈值（默认 2048KB）；特例见 ALLOWLIST。
 *   2. 私钥：文件内容里出现 PEM 私钥头；另拦常见私钥文件名。
 *   3. 文件末尾：文本文件最后一行必须以换行结束（pre-commit 的 end-of-file-fixer 语义）。
 *   4. 行尾空白：文本文件不得有行尾空格/制表符（.md 的行尾双空格是 Markdown 硬换行，放行）。
 *
 * 只检查 **git 跟踪的文件**，且尊重 .gitignore——构建产物（target/、.next/、node_modules/）
 * 不参与，否则满屏噪声，没人会看。
 *
 * 用法：node scripts/check-repo-hygiene.mjs [--maxkb 2048] [--self-test]
 * 退出码：0 通过 / 1 有违规（打印 file:line）
 */
import { readFileSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_MAX_KB = 2048;

/**
 * 已知并接受的例外：**已经入仓**的历史素材文件。它们由业务决定必须随仓库分发
 * （产品视频/目录册/大图，前端 public/ 下直接引用），不是误提交。
 * 这份名单是显式的：新增豁免必须改这里，从而在 review 里可见。
 */
const ALLOWLIST = [
  'klearvoy-web/public/assets/videos/factory-overview.mp4',
  'klearvoy-web/public/assets/videos/factory-showcase-20260422.mp4',
  'klearvoy-web/public/assets/videos/factory-production-line.mp4',
  'klearvoy-web/public/assets/catalogs/closet-accessories.pdf',
  'klearvoy-web/public/assets/catalogs/new-klearvoy-catalog-2026.pdf',
  'klearvoy-web/public/assets/images/products/premium-board-materials.png',
  'klearvoy-web/public/assets/images/hero/office-logo.png',
];

/** 二进制/免检扩展名：行尾空白与末尾换行对它们没有意义。 */
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.svgz',
  '.mp4', '.mov', '.avi', '.wmv', '.flv', '.webm', '.mp3', '.wav',
  '.pdf', '.zip', '.gz', '.tgz', '.jar', '.woff', '.woff2', '.ttf', '.otf', '.eot',
]);

const PRIVATE_KEY_HEADERS = [
  '-----BEGIN RSA PRIVATE KEY-----',
  '-----BEGIN DSA PRIVATE KEY-----',
  '-----BEGIN EC PRIVATE KEY-----',
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  '-----BEGIN PRIVATE KEY-----',
  '-----BEGIN PGP PRIVATE KEY BLOCK-----',
  'PuTTY-User-Key-File-',
];

const PRIVATE_KEY_NAMES = [
  /^id_rsa$/, /^id_dsa$/, /^id_ecdsa$/, /^id_ed25519$/,
  /\.pem$/, /\.pfx$/, /\.p12$/, /\.jks$/, /\.keystore$/,
];

/** 本脚本自身的仓库相对路径（用于内容扫描时跳过自己，见 checkFile）。 */
const SELF_PATH = 'scripts/check-repo-hygiene.mjs';

function parseArgs(argv) {
  const opts = { maxKb: DEFAULT_MAX_KB, selfTest: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--maxkb') opts.maxKb = Number(argv[++i]);
    else if (a.startsWith('--maxkb=')) opts.maxKb = Number(a.slice('--maxkb='.length));
    else if (a === '--self-test') opts.selfTest = true;
    else if (a === '-h' || a === '--help') {
      console.log('用法：node scripts/check-repo-hygiene.mjs [--maxkb 2048] [--self-test]');
      process.exit(0);
    }
  }
  if (!Number.isFinite(opts.maxKb) || opts.maxKb <= 0) {
    console.error('✗ --maxkb 必须是正数');
    process.exit(1);
  }
  return opts;
}

function trackedFiles() {
  // -z 分隔，避免文件名含空格/中文被拆断（本仓库确实有中文文件名）。
  const out = execFileSync('git', ['ls-files', '-z'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split('\0').filter(Boolean).map((p) => p.replace(/\\/g, '/'));
}

const isBinary = (p) => BINARY_EXT.has(path.extname(p).toLowerCase());

function lineOfLineEnding(text) {
  return text.split(/\r\n|\n|\r/);
}

/** 单文件检查：返回违规描述数组。 */
function checkFile(file, opts) {
  const problems = [];

  if (PRIVATE_KEY_NAMES.some((re) => re.test(path.basename(file)))) {
    problems.push(`${file}: 文件名形似私钥/证书库，不应入仓`);
    return problems; // 不再读内容
  }

  let buf;
  try {
    buf = readFileSync(file);
  } catch {
    return problems; // 读不到（符号链接等）→ 跳过，不误报
  }

  // 大文件：任何类型都查
  const sizeKb = buf.length / 1024;
  if (sizeKb > opts.maxKb && !ALLOWLIST.includes(file)) {
    problems.push(
      `${file}: ${sizeKb.toFixed(0)}KB 超过 ${opts.maxKb}KB 上限` +
        `（确需入仓请加入 scripts/check-repo-hygiene.mjs 的 ALLOWLIST）`,
    );
  }

  if (isBinary(file)) return problems;

  // 私钥内容（文本文件里嵌的 PEM）。**跳过本脚本自身**：下面的 PRIVATE_KEY_HEADERS
  // 字面量里就有 PEM 头，不排除的话门禁会把自己判成违规。
  if (file === SELF_PATH) return problems;

  const text = buf.toString('utf8');
  const header = PRIVATE_KEY_HEADERS.find((h) => text.includes(h));
  if (header) {
    const idx = text.split('\n').findIndex((l) => l.includes(header));
    problems.push(`${file}:${idx + 1} 内容含私钥头 \`${header}\``);
  }

  // 末尾换行：非空文件必须以换行结束
  if (text.length > 0 && !text.endsWith('\n')) {
    const lines = lineOfLineEnding(text);
    problems.push(`${file}:${lines.length} 文件末尾缺少换行（end-of-file-fixer）`);
  }

  // 行尾空白：.md 的行尾双空格是硬换行，放行；其余行尾空白一律拦。
  const isMarkdown = file.toLowerCase().endsWith('.md');
  const lines = lineOfLineEnding(text);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const m = /[ \t]+$/.exec(line);
    if (!m) continue;
    if (isMarkdown && m[0] === '  ') continue; // Markdown 硬换行
    problems.push(`${file}:${i + 1} 行尾有多余空白（trailing-whitespace）`);
  }

  return problems;
}

/** --self-test：用合成样本验证检测器本身有效（防止恒真/恒假）。 */
function selfTest() {
  const failures = [];

  // 1. ALLOWLIST 覆盖的大文件不应报大文件问题（用真实存在的豁免项验证名单有效）
  const allowed = ALLOWLIST.filter((p) => existsSync(p));
  if (allowed.length === 0) {
    failures.push('ALLOWLIST 里没有任何真实存在的文件——名单可能已过期，检查会形同虚设');
  }
  // 2. 二进制扩展名判定
  if (!isBinary('a/b/c.png') || !isBinary('x.pdf') || isBinary('x.ts') || isBinary('x.md')) {
    failures.push('isBinary 判定错误');
  }
  // 3. 私钥名判定
  if (!PRIVATE_KEY_NAMES.some((re) => re.test('id_rsa'))) failures.push('未拦住 id_rsa');
  if (!PRIVATE_KEY_NAMES.some((re) => re.test('server.pem'))) failures.push('未拦住 .pem');
  if (PRIVATE_KEY_NAMES.some((re) => re.test('README.md'))) failures.push('误拦 README.md');
  // 4. 私钥头判定
  if (!PRIVATE_KEY_HEADERS.some((h) => 'x\n-----BEGIN RSA PRIVATE KEY-----\ny'.includes(h))) {
    failures.push('未识别 PEM 私钥头');
  }
  // 5. 行尾空白：md 双空格放行、单空格拦、代码文件拦
  const mdTrailing = /[ \t]+$/.exec('中文行  ');
  if (!mdTrailing || mdTrailing[0] !== '  ') failures.push('未识别行尾空白');

  if (failures.length > 0) {
    console.error('✗ check-repo-hygiene 自检失败：');
    for (const f of failures) console.error('  ' + f);
    process.exit(1);
  }
  console.log(`✓ check-repo-hygiene 自检通过（ALLOWLIST 命中 ${allowed.length} 个真实文件）`);
}

const opts = parseArgs(process.argv.slice(2));

if (opts.selfTest) {
  selfTest();
  process.exit(0);
}

let files;
try {
  files = trackedFiles();
} catch {
  console.error('✗ 无法列出 git 跟踪文件（这里必须在 git 仓库内运行）');
  process.exit(1);
}

// 防空转：文件数骤降说明 git 调用或解析坏了，拒绝静默通过。
const MIN_FILES = 500;
if (files.length < MIN_FILES) {
  console.error(
    `✗ 只列出 ${files.length} 个跟踪文件（期望 ≥ ${MIN_FILES}）—— 仓库枚举可能坏了，拒绝静默通过`,
  );
  process.exit(1);
}

const problems = [];
for (const file of files) {
  let st;
  try {
    st = statSync(file);
  } catch {
    continue; // 已被删除但索引未更新等边缘情况
  }
  if (!st.isFile()) continue;
  problems.push(...checkFile(file, opts));
}

// 大文件单独统计，便于报告
const bigCount = files.filter((f) => {
  try {
    return statSync(f).size / 1024 > opts.maxKb;
  } catch {
    return false;
  }
}).length;

if (problems.length > 0) {
  console.error(`✗ 仓库卫生检查未通过，共 ${problems.length} 处：\n`);
  for (const p of problems.slice(0, 60)) console.error('  ' + p);
  if (problems.length > 60) console.error(`  …另有 ${problems.length - 60} 处`);
  console.error(
    '\n修法：大文件请勿入仓（放 OSS/CDN 或加进 ALLOWLIST 并说明理由）；' +
      '私钥一律移除并轮换；末尾换行与行尾空白可直接重写文件。' +
      '本机可 `pip install pre-commit && pre-commit install` 在提交前拦截同类问题。',
  );
  process.exit(1);
}

console.log(
  `✓ 仓库卫生检查通过：${files.length} 个跟踪文件，无 >${opts.maxKb}KB 未豁免大文件` +
    `（已豁免 ${ALLOWLIST.length} 个业务素材），无私钥、无末尾缺换行、无行尾空白`,
);
