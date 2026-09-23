#!/usr/bin/env node
/**
 * 迁移幂等性检查（CI 门禁）。
 *
 * 为什么需要它：V8~V11 是"把存量中英列搬进翻译表"的**破坏性数据迁移**。MySQL 的 DDL
 * 逐条隐式提交、无法整体回滚，所以一旦半途失败（INSERT 已落库、DROP COLUMN 还没执行），
 * 重跑时若 INSERT 没有幂等守卫，就会撞翻译表上的唯一键
 * （`uk_*_translations_*_lang`）报 1062，把"原地续跑"这条路堵死 —— 只能整库恢复。
 *
 * 本门禁就盯这一件事：**凡是往"带唯一键的表"里 INSERT ... SELECT 的语句，必须带
 * `WHERE NOT EXISTS`**。它是一条**静态**检查（正则级，不解 SQL 语义），刻意的窄：
 *   · 只认 `INSERT INTO <t> ... SELECT ...`（纯 VALUES 插入不在此列）；
 *   · 只有当 <t> 在**任意迁移**里定义了 `UNIQUE KEY` 时才要求守卫；
 *   · 判据是"语句文本里出现过 `WHERE NOT EXISTS`"（注释已被剥掉，注释里的守卫不算数）。
 *
 * 盲区（已知、可接受）：动态 SQL（PREPARE/EXECUTE 拼出来的 INSERT）它看不见；跨库/跨 schema
 * 的同名表不区分。真要覆盖这些，得在 CI 起真 MySQL 连跑两遍——成本高、且对 ADD COLUMN 类
 * 天然不可重入的迁移会大面积误报，所以先上这条静态门禁。
 *
 * 用法：node scripts/check-migration-idempotency.mjs [--dir <迁移目录>] [--min-inserts N] [--min-unique-tables N]
 *   默认目录：klearvoy-backend/src/main/resources/db/migration
 * 退出码：0 通过 / 1 有违规（打印 file:line）
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_DIR = path.join(
  'klearvoy-backend',
  'src',
  'main',
  'resources',
  'db',
  'migration',
);

/**
 * 防空转下限：解析逻辑或路径一旦坏掉，扫到的条数会骤降，此时必须**拒绝静默通过**。
 * 默认值按当前仓库（V7 定义 4 张带唯一键的翻译表；V8~V11 共 8 条 INSERT...SELECT）设定。
 * 变异/局部测试可用 --min-inserts / --min-unique-tables 调低。
 */
const DEFAULT_MIN_INSERTS = 8;
const DEFAULT_MIN_UNIQUE_TABLES = 4;

function parseArgs(argv) {
  const opts = {
    dir: DEFAULT_DIR,
    minInserts: DEFAULT_MIN_INSERTS,
    minUniqueTables: DEFAULT_MIN_UNIQUE_TABLES,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dir') opts.dir = argv[++i];
    else if (a.startsWith('--dir=')) opts.dir = a.slice('--dir='.length);
    else if (a === '--min-inserts') opts.minInserts = Number(argv[++i]);
    else if (a.startsWith('--min-inserts=')) opts.minInserts = Number(a.slice('--min-inserts='.length));
    else if (a === '--min-unique-tables') opts.minUniqueTables = Number(argv[++i]);
    else if (a.startsWith('--min-unique-tables=')) opts.minUniqueTables = Number(a.slice('--min-unique-tables='.length));
    else if (a === '-h' || a === '--help') {
      console.log('用法：node scripts/check-migration-idempotency.mjs [--dir <目录>] [--min-inserts N] [--min-unique-tables N]');
      process.exit(0);
    } else {
      console.error(`未知参数：${a}`);
      process.exit(1);
    }
  }
  return opts;
}

/** 把注释替换成空格，但**保留换行**（这样行号仍然对得上）。 */
function blankComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/--[^\n]*/g, (m) => ' '.repeat(m.length));
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** 收集所有迁移文件（按文件名排序）。 */
function collectMigrations(dir) {
  return readdirSync(dir)
    .filter((n) => /^V\d+__.*\.sql$/.test(n))
    .sort()
    .map((n) => path.join(dir, n));
}

/** 找出所有"定义了 UNIQUE KEY 的表名"。 */
function uniqueKeyTables(files) {
  const tables = new Map(); // table -> file
  for (const file of files) {
    const code = blankComments(readFileSync(file, 'utf8'));
    const re = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z0-9_]+)`?\s*\(([\s\S]*?)\n\)\s*ENGINE/gi;
    let m;
    while ((m = re.exec(code)) !== null) {
      const [, table, body] = m;
      if (/UNIQUE\s+KEY/i.test(body)) tables.set(table.toLowerCase(), file);
    }
  }
  return tables;
}

/** 按未转义分号切语句（保留每条的起始下标以算行号）。 */
function statements(code) {
  const out = [];
  let start = 0;
  for (let i = 0; i < code.length; i += 1) {
    if (code[i] === ';') {
      out.push({ text: code.slice(start, i), start });
      start = i + 1;
    }
  }
  if (start < code.length) out.push({ text: code.slice(start), start });
  return out;
}

const opts = parseArgs(process.argv.slice(2));

let files;
try {
  if (!statSync(opts.dir).isDirectory()) throw new Error('not a dir');
  files = collectMigrations(opts.dir);
} catch {
  console.error(`✗ 迁移目录不存在或不可读：${opts.dir}`);
  process.exit(1);
}

const uniqueTables = uniqueKeyTables(files);
const problems = [];
let insertSelectCount = 0;

for (const file of files) {
  const raw = readFileSync(file, 'utf8');
  const code = blankComments(raw);
  for (const stmt of statements(code)) {
    const insert = /INSERT\s+INTO\s+`?([A-Za-z0-9_]+)`?/i.exec(stmt.text);
    if (!insert) continue;
    if (!/\bSELECT\b/i.test(stmt.text)) continue; // 纯 VALUES 插入不在此列
    insertSelectCount += 1;

    const table = insert[1].toLowerCase();
    if (!uniqueTables.has(table)) continue; // 目标表没有唯一键 → 重跑天然安全

    // 认 `NOT EXISTS` 而不只是 `WHERE NOT EXISTS`：en 行的守卫常写作
    // `WHERE <空值守卫> AND NOT EXISTS (...)`，两者都是幂等守卫。
    if (!/\bNOT\s+EXISTS\b/i.test(stmt.text)) {
      problems.push(
        `${file}:${lineOf(code, stmt.start + insert.index)} ` +
          `INSERT INTO \`${insert[1]}\` ... SELECT 缺 \`WHERE NOT EXISTS\` 幂等守卫` +
          `（该表有 UNIQUE KEY，半途失败后重跑会撞唯一键）`,
      );
    }
  }
}

// 防空转：解析/路径坏掉时条数会骤降，必须拒绝"静默通过"。
if (insertSelectCount < opts.minInserts) {
  console.error(
    `✗ 只扫到 ${insertSelectCount} 条 INSERT...SELECT（期望 ≥ ${opts.minInserts}）` +
      `—— 目录或解析逻辑可能坏了，拒绝静默通过`,
  );
  process.exit(1);
}
if (uniqueTables.size < opts.minUniqueTables) {
  console.error(
    `✗ 只识别出 ${uniqueTables.size} 张带 UNIQUE KEY 的表（期望 ≥ ${opts.minUniqueTables}）` +
      `—— 目录或解析逻辑可能坏了，拒绝静默通过`,
  );
  process.exit(1);
}

if (problems.length > 0) {
  console.error(`✗ 迁移幂等性检查未通过，共 ${problems.length} 处：\n`);
  for (const p of problems) console.error('  ' + p);
  console.error(
    '\n修法：给该 INSERT 的 SELECT 加 `WHERE NOT EXISTS (SELECT 1 FROM <目标表> t ' +
      'WHERE t.<外键> = <源表>.id AND t.lang = \'<lang>\')`；' +
      '恢复步骤见 docs/handbook/迁移半途失败恢复手顺.md。',
  );
  process.exit(1);
}

console.log(
  `✓ 迁移幂等性检查通过：${files.length} 个迁移文件 / ${insertSelectCount} 条 INSERT...SELECT，` +
    `${uniqueTables.size} 张带 UNIQUE KEY 的表全部带 WHERE NOT EXISTS 守卫`,
);
