// 守卫：操作者照着敲的"下一步"命令、以及读到的结论，必须与权威口径一致。
//
// 为什么需要它（OP-105，2026-09-23 实证）：
//   `release.ps1` 的 `init` 收尾提示写着"上线（空库首装判为 ok，**无需** -AllowDestructive）"，
//   而《部署手顺》§0.3 的现网快照写着：线上**尚无** `flyway_schema_history`，首次部署会依次跑
//   V2~V11，其中 **V8~V11 是 `DROP COLUMN`** → `plan` 必然给出 destructive → `deploy` 会直接拒绝。
//   同一份《上线脚本使用手顺》§2.4 又写着"**必须加** -AllowDestructive"。四处说法两两矛盾，
//   而操作者只会照最后读到的那句做 → 撞上一次注定被拒的命令。
//   同批还发现手顺 §2.4 的代码块让人敲 `certbot --nginx`，而 §14.2、`deploy/README.md`、
//   `deploy/nginx/klearvoy.conf` 头部、两个脚本都明说"别用 `--nginx`"（它会改写站点配置）。
//
// 规则（**白名单式**：断言"不许再出现某种形态"，堵整类，而不是只堵被修的那一处）：
//   R1 `deploy/*.sh` / `deploy/*.ps1` 的**非注释**文本里，不许出现"无需 …allow-destructive"
//      这种**无条件否定**。结论一律由 `plan` 出，提示里只能写条件式（"仅当 plan 判为 destructive…"）。
//   R2 `docs/handbook/*.md` 与 `deploy/README.md` 的 **fenced code block 里的可执行行**不许出现
//      `certbot --nginx`。⚠️ **只查代码块、且剥掉 `#` 注释行**——"为什么不用 `--nginx`"这类
//      说明**必须**能写在注释里（本仓多处就是这么写的），把注释一起算进去会变成误报，
//      而"会误报的守卫迟早被关掉"（§守卫设计 第 2 条）。
//
// 用法：
//   node scripts/check-deploy-next-steps.mjs --self-test   # 先跑自检：坏样例必红、好样例必绿
//   node scripts/check-deploy-next-steps.mjs               # 正式扫描
//
// ⚠️ 扫描根用 `import.meta.url` 定位，不用 `process.cwd()`（CI 与本机 cwd 不同）。
// ⚠️ 有**防空转下限**：看不到文件、或看不到预期的关键词，判"扫描失效"而不是"没问题"。
//    （失效的守卫比没有守卫更危险——它会报绿。）

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, relative, sep } from 'node:path';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');

const SCRIPTS = ['deploy/release.sh', 'deploy/release.ps1'];
const DOCS = ['docs/handbook', 'deploy/README.md'];

// "无需 … allow-destructive"：无条件否定。允许中间夹少量字（"无需加" / "无需 -"）。
const ABSOLUTE_NEGATION_RE = /无需[^\n]{0,12}allow-?destructive/i;
// 只认 `--nginx` 这种**给 certbot 的选项**形态；`certonly --webroot` 不含它。
const CERTBOT_NGINX_RE = /\bcertbot\s+--nginx\b/;

// ----------------------------------------------------------------- 剥注释
// 目标：把注释涂成等长空白（保留换行与字节长度），**字符串字面量原样保留**——
// 因为要找的结论就写在 `Write-Host '…'` 这种字符串里，而"为什么不用"写在注释里。
// 这正是 §守卫设计 第 2 条"源码口径守卫必须先剥注释"的反向用法。
export function stripComments(text, lang) {
  const out = [];
  let i = 0;
  const n = text.length;
  let quote = null; // "'" | '"' | '@"' | "@'" | null
  let blockComment = false;

  const push = (ch) => out.push(ch);

  while (i < n) {
    const c = text[i];
    const c2 = text.slice(i, i + 2);

    if (blockComment) {
      if (c2 === '#>') {
        push(' ');
        push(' ');
        i += 2;
        blockComment = false;
      } else {
        push(c === '\n' ? '\n' : ' ');
        i += 1;
      }
      continue;
    }

    // 在字符串里：找配对引号，原样保留
    if (quote) {
      push(c);
      if (quote === "'" || quote === '"') {
        // bash 的 '' 与 PS 的 '' 都是"转义一个引号"
        if (c === quote) {
          if (text[i + 1] === quote) {
            push(text[i + 1]);
            i += 2;
            continue;
          }
          quote = null;
        } else if (quote === '"' && c === '\\' && lang === 'ps1') {
          // PS 双引号里 ` 是转义符；反斜杠不是。此处只处理 bash 的 \"
          push(text[i + 1] ?? '');
          i += 2;
          continue;
        } else if (quote === '"' && c === '\\' && lang !== 'ps1') {
          push(text[i + 1] ?? '');
          i += 2;
          continue;
        }
      } else {
        // here-string：找行首的结束标记
        const end = quote === '@"' ? '"@' : "'@";
        if (c2 === end) {
          push('"');
          i += 2;
          quote = null;
          continue;
        }
      }
      i += 1;
      continue;
    }

    // 非字符串、非块注释
    if (lang === 'ps1' && c2 === '<#') {
      push(' ');
      push(' ');
      i += 2;
      blockComment = true;
      continue;
    }
    if (lang === 'ps1' && (c2 === '@"' || c2 === "@'")) {
      push(c2);
      i += 2;
      quote = c2;
      continue;
    }
    if (c === "'" || c === '"') {
      push(c);
      quote = c;
      i += 1;
      continue;
    }
    if (c === '#') {
      // bash 只在"行首或前面是空白"时才算注释（`echo a#b` 不是注释）；
      // PS 里 `#` 在字符串外一律是注释。
      const prev = i === 0 ? '\n' : text[i - 1];
      if (lang === 'ps1' || prev === '\n' || prev === ' ' || prev === '\t') {
        while (i < n && text[i] !== '\n') {
          push(' ');
          i += 1;
        }
        continue;
      }
    }
    push(c);
    i += 1;
  }
  return out.join('');
}

// ------------------------------------------- 从 markdown 里取 fenced code block
// 返回 [{ lang, startLine, lines: [{ no, text }] }]（只含非 `#` 注释行）
export function fencedCodeLines(md) {
  const out = [];
  const lines = md.split('\n');
  let cur = null;
  lines.forEach((line, idx) => {
    const fence = line.match(/^\s*```(\S*)/);
    if (fence && !cur) {
      cur = { lang: fence[1] || '', startLine: idx + 1, lines: [] };
      return;
    }
    if (cur && /^\s*```\s*$/.test(line)) {
      out.push(cur);
      cur = null;
      return;
    }
    if (cur) {
      const t = line.trim();
      if (t === '' || t.startsWith('#')) return; // 空行与注释行不算"可执行行"
      cur.lines.push({ no: idx + 1, text: line });
    }
  });
  return out;
}

// ----------------------------------------------------------------- 审计
export function audit({ scripts, docs }) {
  const offenders = [];
  const seen = { allowDestructive: 0, certbot: 0, files: 0 };

  for (const f of scripts) {
    if (!existsSync(f)) continue;
    seen.files += 1;
    const raw = readFileSync(f, 'utf8');
    const lang = f.endsWith('.ps1') ? 'ps1' : 'sh';
    seen.allowDestructive += (raw.match(/allow-?destructive/gi) || []).length;
    const stripped = stripComments(raw, lang);
    stripped.split('\n').forEach((line, idx) => {
      if (ABSOLUTE_NEGATION_RE.test(line)) {
        offenders.push({
          rule: 'R1',
          file: f,
          line: idx + 1,
          text: line.trim(),
          why: '无条件否定"无需 -AllowDestructive"：结论必须由 plan 出，提示只能写条件式',
        });
      }
    });
  }

  for (const d of docs) {
    if (!existsSync(d)) continue;
    const files = d.endsWith('.md')
      ? [d]
      : readdirSync(d)
          .filter((x) => x.endsWith('.md'))
          .map((x) => join(d, x));
    for (const f of files) {
      const raw = readFileSync(f, 'utf8');
      seen.certbot += (raw.match(/\bcertbot\b/g) || []).length;
      for (const block of fencedCodeLines(raw)) {
        for (const l of block.lines) {
          if (CERTBOT_NGINX_RE.test(l.text)) {
            offenders.push({
              rule: 'R2',
              file: f,
              line: l.no,
              text: l.text.trim(),
              why: '代码块里让人敲 `certbot --nginx`：它会改写站点配置，应走 `certonly --webroot`',
            });
          }
        }
      }
    }
  }

  return { offenders, seen };
}

// ----------------------------------------------------------------- 自检
export function runSelfTest() {
  const problems = [];

  const badPs1 = [
    "Write-Host '  2) deploy      # 上线（空库首装判为 ok，无需 -AllowDestructive）'",
    "Write-Host '  3) certbot certonly --webroot'",
  ].join('\n');
  const goodPs1 = [
    "# 原先是\"无需 -AllowDestructive\"，已改（注释里可以出现，不该报）",
    "Write-Host '  2) deploy      # 上线；仅当 plan 判为 destructive 才需加 -AllowDestructive'",
  ].join('\n');

  const badMd = ['```bash', 'certbot --nginx -d a.com -d www.a.com', '```'].join('\n');
  const goodMd = [
    '```bash',
    '# 别用 certbot --nginx（注释行，不该报）',
    'certbot certonly --webroot -w /var/www/certbot \\',
    '    -d a.com -d www.a.com',
    '```',
  ].join('\n');

  const badCount = (text, lang, kind) => {
    if (kind === 'script') {
      const stripped = stripComments(text, lang);
      return stripped.split('\n').filter((l) => ABSOLUTE_NEGATION_RE.test(l)).length;
    }
    return fencedCodeLines(text)
      .flatMap((b) => b.lines)
      .filter((l) => CERTBOT_NGINX_RE.test(l.text)).length;
  };

  const b1 = badCount(badPs1, 'ps1', 'script');
  const g1 = badCount(goodPs1, 'ps1', 'script');
  const b2 = badCount(badMd, 'md', 'doc');
  const g2 = badCount(goodMd, 'md', 'doc');

  if (b1 !== 1) problems.push(`坏样例 R1 应恰好抓 1 处，实际 ${b1}`);
  if (g1 !== 0) problems.push(`好样例 R1 应 0 误报，实际 ${g1}`);
  if (b2 !== 1) problems.push(`坏样例 R2 应恰好抓 1 处，实际 ${b2}`);
  if (g2 !== 0) problems.push(`好样例 R2 应 0 误报（注释里的"别用 certbot --nginx"不该报），实际 ${g2}`);

  if (problems.length) {
    problems.forEach((p) => console.error(`  ✗ ${p}`));
    return 1;
  }
  console.log('✓ 自检通过（R1 坏样例抓 1 处 / 好样例 0 误报；R2 坏样例抓 1 处 / 注释里的说明 0 误报）');
  return 0;
}

// ----------------------------------------------------------------- 主流程
function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const scripts = SCRIPTS.map((p) => join(REPO_ROOT, p));
  const docs = DOCS.map((p) => join(REPO_ROOT, p));

  const found = scripts.filter(existsSync).length;
  if (found !== SCRIPTS.length) {
    console.error(`✗ 只找到 ${found}/${SCRIPTS.length} 个脚本 —— 扫描路径可能失效`);
    process.exit(1);
  }

  const { offenders, seen } = audit({ scripts, docs });

  // 防空转下限：关键词都看不见，说明扫描/读取失效，而不是"没问题"
  const FLOOR = { allowDestructive: 10, certbot: 5 };
  if (seen.allowDestructive < FLOOR.allowDestructive) {
    console.error(
      `✗ 只看到 ${seen.allowDestructive} 处 allow-destructive 提及（下限 ${FLOOR.allowDestructive}）` +
        ` —— 判为扫描失效，而不是通过`
    );
    process.exit(1);
  }
  if (seen.certbot < FLOOR.certbot) {
    console.error(
      `✗ 只看到 ${seen.certbot} 处 certbot 提及（下限 ${FLOOR.certbot}）—— 判为扫描失效，而不是通过`
    );
    process.exit(1);
  }

  console.log(
    `扫描 ${SCRIPTS.length} 个脚本 + ${DOCS.length} 个文档位置；` +
      `allow-destructive 提及 ${seen.allowDestructive} 处 / certbot 提及 ${seen.certbot} 处`
  );

  if (offenders.length) {
    for (const o of offenders) {
      console.error(`✗ ${o.rule} ${relative(REPO_ROOT, o.file).split(sep).join('/')}:${o.line}`);
      console.error(`    ${o.text}`);
      console.error(`    → ${o.why}`);
    }
    console.error(`\n✗ 共 ${offenders.length} 处：操作者会照着敲 / 会读到的结论与权威口径不一致`);
    process.exit(1);
  }

  console.log('✓ 未发现"下一步提示"与权威口径不一致的写法');
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
