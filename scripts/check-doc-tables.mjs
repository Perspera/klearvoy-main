#!/usr/bin/env node
/**
 * 文档表格一致性检查（CI 门禁）。
 *
 * 为什么需要它：跟踪表是**唯一事实源**，但它的表格一直靠手工核对，已经连续漏过 3 次
 * （v2.48 结尾声称"改完用脚本复核全表 0 处未转义"，随后又查出 3 处裸竖线 + 12 处缺格）。
 * 手工核对的失效方式很隐蔽：**眼睛会把"内容落到了错的表头下面"读成正常**。
 *
 * 检查两类缺陷（它们常常同时出现，但成因不同）：
 *   ① **裸竖线**：单元格内容里的 `|` 没转义，会把该行截成多余列、渲染出空列。
 *      注意：**反引号里的 `|` 也照样截行**——GFM 规范要求转义，包括在内联代码里。
 *   ② **列数不符**：行的格数与表头不一致 → 内容渲染到错误的表头下面。
 *
 * 判据是"按**未转义**的竖线切格"（`\|` 算字面量），不是数竖线个数。
 *
 * 用法：node scripts/check-doc-tables.mjs [目录或 .md 文件…]   默认 docs/
 *   例：node scripts/check-doc-tables.mjs docs CODE_WIKI.md
 * 退出码：0 通过 / 1 有违规（并打印 file:line）
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

/** 至少扫到这么多张表才认为"解析没坏"——否则路径写错也会静默通过（防空转）。 */
const MIN_TABLES = 10;

const roots = process.argv.slice(2);
if (roots.length === 0) roots.push('docs');

/** 递归收集 *.md；传进来的 root 本身就是 .md 文件时直接收集它 */
function collect(root, out = []) {
  if (statSync(root).isFile()) {
    if (root.endsWith('.md')) out.push(root);
    return out;
  }
  for (const name of readdirSync(root).sort()) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = path.join(root, name);
    if (statSync(full).isDirectory()) collect(full, out);
    else if (name.endsWith('.md')) out.push(full);
  }
  return out;
}

/**
 * 按未转义的竖线切格。
 * @returns {string[]|null} 不是表格行则返回 null
 */
function splitCells(line) {
  const s = line.trim();
  if (!s.startsWith('|')) return null;
  const body = s.endsWith('|') ? s.slice(1, -1) : s.slice(1);
  const out = [];
  let cur = '';
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '\\' && body[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const isSeparator = (cells) =>
  cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c.replace(/\s/g, '')));

let tables = 0;
let rows = 0;
const problems = [];

for (const file of roots.flatMap((r) => collect(r))) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  let inFence = false;
  let header = null; // { line, n }

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      header = null;
      continue;
    }
    if (inFence) continue;

    const cells = splitCells(raw);
    if (!cells) {
      header = null;
      continue;
    }
    const ln = i + 1;

    if (header === null) {
      // 表头必须紧跟分隔行，否则不当作表格（避免误报散文里的竖线）
      const next = lines[i + 1] === undefined ? null : splitCells(lines[i + 1]);
      if (next && isSeparator(next)) {
        header = { line: ln, n: cells.length };
        tables += 1;
        if (next.length !== header.n) {
          problems.push(
            `${file}:${ln + 1} 分隔行的格数（${next.length}）与表头（${header.n}）不一致`,
          );
        }
      }
      continue;
    }

    if (isSeparator(cells)) continue;

    rows += 1;
    if (cells.length !== header.n) {
      const kind =
        cells.length > header.n ? '多了格（疑似单元格里有裸竖线）' : '少了格（内容会落到错的表头下）';
      problems.push(
        `${file}:${ln} ${kind}：本行 ${cells.length} 格，表头（第 ${header.line} 行）${header.n} 格`,
      );
    }
  }
}

if (tables < MIN_TABLES) {
  console.error(
    `✗ 只扫到 ${tables} 张表（期望 ≥ ${MIN_TABLES}）——路径或解析逻辑可能坏了，拒绝"静默通过"`,
  );
  process.exit(1);
}

if (problems.length > 0) {
  console.error(`✗ 文档表格检查未通过，共 ${problems.length} 处：\n`);
  for (const p of problems) console.error('  ' + p);
  console.error(
    '\n修法：单元格里的 `|` 写成 `\\|`（反引号内也一样）；格数与表头对齐（缺的补上、多的合并）。',
  );
  process.exit(1);
}

console.log(`✓ 文档表格检查通过：${roots.join(', ')} 下 ${tables} 张表 / ${rows} 个数据行，列数全部一致`);
