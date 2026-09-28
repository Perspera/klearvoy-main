#!/usr/bin/env node
/**
 * 从 `scripts/captions-source.mjs` 生成 `.vtt` 字幕文件（OP-62）。
 *
 * 用法：
 *   node scripts/gen-captions.mjs            # 生成到 public/assets/videos/captions/
 *   node scripts/gen-captions.mjs --check    # 只校验不写盘（CI / 守卫用）
 *
 * 为什么要有 `--check`：生成物与源可能被不同步地改（有人手改了 `.vtt`、或加了句子忘了跑生成）。
 * `lib/video-captions.test.ts` 调 `--check`，因此**源与产物不一致时 CI 会红**，
 * 而不是让页面静默少显示一句字幕。
 *
 * 校验规则（任一不满足即非零退出）：
 *   1. 每种语言句数 == 时间轴条数（漏译 / 多译当场报错）；
 *   2. 时间戳严格递增、相邻条目不重叠（`end <= 下一条 start`）；
 *   3. 文本非空、不含裸 `-->`（会被解析成时间行）；
 *   4. 产物首行必须是 `WEBVTT`、末行必须为空（`.vtt` 规范：文件以空行结束）；
 *   5. 音轨时间外没有多余条目（`start >= 0`）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TIMELINE, SCRIPT, CAPTION_LANGS } from './captions-source.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(HERE, '..');
const OUT_DIR = path.join(WEB_ROOT, 'public', 'assets', 'videos', 'captions');

const CHECK_ONLY = process.argv.includes('--check');

/** 0.0 -> `00:00:00.000`（VTT 时间码：`hh:mm:ss.mmm`，毫秒用**点**不是逗号） */
function timecode(sec) {
  const total = Math.round(sec * 1000);
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const ms = total % 1000;
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
}

/** 生成单个视频单语言的 `.vtt` 文本 */
function renderVtt(videoId, lang, lines, cues) {
  const parts = ['WEBVTT', ''];
  for (let i = 0; i < cues.length; i++) {
    const { start, end } = cues[i];
    // 显式序号：便于人工核对与定位（规范里可选，但可读性明显更好）
    parts.push(String(i + 1));
    parts.push(`${timecode(start)} --> ${timecode(end)}`);
    parts.push(lines[i]);
    parts.push('');
  }
  // 规范要求文件**以空行结束**，即末尾要有两个换行。
  // ⚠️ 踩过：循环里每次 push 一个 `''`，join 后末尾只有**一个** `\n`（最后一个 cue 的行尾），
  //    那不是空行。必须再补一个 `''` 才会 join 出 `\n\n`。
  parts.push('');
  return parts.join('\n');
}

const errors = [];
const outputs = [];

for (const [videoId, cues] of Object.entries(TIMELINE)) {
  const langs = SCRIPT[videoId];
  if (!langs) {
    errors.push(`[${videoId}] captions-source 里缺 ${videoId} 的逐句文本`);
    continue;
  }

  // 规则 2 / 5：时间轴自身合法性（与语言无关，但只报一次）
  let prevEnd = -1;
  cues.forEach((c, i) => {
    if (!(c.start >= 0)) errors.push(`[${videoId}] 第 ${i + 1} 条 start < 0（${c.start}）`);
    if (!(c.end > c.start)) errors.push(`[${videoId}] 第 ${i + 1} 条 end(${c.end}) 未大于 start(${c.start})`);
    if (prevEnd >= 0 && c.start < prevEnd) {
      errors.push(`[${videoId}] 第 ${i + 1} 条 start(${c.start}) 早于上一条 end(${prevEnd})，时间轴重叠`);
    }
    prevEnd = c.end;
  });

  for (const lang of CAPTION_LANGS) {
    const lines = langs[lang];
    if (!Array.isArray(lines)) {
      errors.push(`[${videoId}] 缺语言 ${lang}`);
      continue;
    }
    // 规则 1：句数与时间轴条数严格相等
    if (lines.length !== cues.length) {
      errors.push(
        `[${videoId}.${lang}] 句数(${lines.length}) != 时间轴条数(${cues.length}) ` +
          `—— 漏译或多译，时间轴与文本必须一一对应`
      );
      continue;
    }
    // 规则 3：文本合法性
    lines.forEach((t, i) => {
      if (typeof t !== 'string' || t.trim() === '') {
        errors.push(`[${videoId}.${lang}] 第 ${i + 1} 条文本为空`);
      } else if (t.includes('-->')) {
        errors.push(`[${videoId}.${lang}] 第 ${i + 1} 条文本含 "-->"，会被解析成时间行`);
      }
    });

    const content = renderVtt(videoId, lang, lines, cues);

    // 规则 4：产物形态自检（防止 renderVtt 自己写错）
    if (!content.startsWith('WEBVTT\n')) {
      errors.push(`[${videoId}.${lang}] 产物未以 "WEBVTT" 开头`);
    }
    if (!content.endsWith('\n')) {
      errors.push(`[${videoId}.${lang}] 产物未以换行结尾（.vtt 规范要求以空行结束）`);
    }

    outputs.push({ file: `${videoId}.${lang}.vtt`, content });
  }
}

if (errors.length > 0) {
  console.error('✗ 字幕生成前校验失败：');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

// 防空转下限：扫描量太小说明源文件结构变了（TIMELINE / SCRIPT 被清空等），不是"都合法"
const MIN_OUTPUTS = 6; // 3 视频 × 2 语言
if (outputs.length < MIN_OUTPUTS) {
  console.error(`✗ 只生成 ${outputs.length} 个文件（下限 ${MIN_OUTPUTS}）—— 源结构可能被破坏，拒绝继续`);
  process.exit(1);
}

if (CHECK_ONLY) {
  // 比对产物与磁盘现状：不一致 → 红
  let drift = 0;
  for (const { file, content } of outputs) {
    const abs = path.join(OUT_DIR, file);
    const disk = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (disk !== content) {
      drift++;
      console.error(disk === null ? `  - 缺失：${file}` : `  - 内容与源不一致：${file}`);
    }
  }
  if (drift > 0) {
    console.error(`✗ ${drift} 个字幕文件与 captions-source.mjs 不一致 —— 跑 npm run gen:captions 重新生成`);
    process.exit(1);
  }
  console.log(`✓ 字幕产物与源一致（${outputs.length} 个文件：${outputs.map((o) => o.file).join(', ')}）`);
  process.exit(0);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const { file, content } of outputs) {
  fs.writeFileSync(path.join(OUT_DIR, file), content, 'utf8');
}
console.log(`✓ 已生成 ${outputs.length} 个字幕文件到 public/assets/videos/captions/：`);
for (const { file } of outputs) console.log(`  - ${file}`);
