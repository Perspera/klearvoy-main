import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { PROJECT_ROOT } from './sourceScan';
import manifest from '../app/manifest';

/**
 * PWA 图标口径守卫（C2）。
 *
 * **守的是什么**：`app/manifest.ts` 里每条 icon 声明的 `sizes` 必须与它 `src` 指向的**文件实际尺寸**
 * 一致；且必须存在 maskable 变体，其内容真的收在 maskable 规范的中心 80% 安全圆内。
 *
 * **为什么值得一个测试**：C2 之前没人守这条，于是 `icons` 把
 * `public/assets/images/hero/office-logo.png`（**2512x1402 的横版场景照**）同时声明成
 * `192x192` 与 `512x512`。浏览器按声明取图 → 拿到尺寸对不上的资源；`purpose` 一个都没有。
 * 这类缺陷**不会让页面报错**：manifest 照样是合法 JSON，装到桌面才发现图标是糊的。
 * 光看代码也看不出来——得真去量文件。
 *
 * **为什么守到像素级**：maskable 的规格不是"有个 maskable 条目就行"，而是
 * **内容必须落在中心 80% 直径的圆内**，否则圆形/异形裁切会把边缘切掉。
 * 所以本测试自带一个最小 PNG 解码器（node:zlib，无新依赖），真的把像素读出来量半径。
 * 只断 `purpose: 'maskable'` 的守卫在"图缩得太满被裁"时照样全绿——**那是失效的守卫**。
 *
 * 另外守一条构建门：`app/favicon.ico` 里每张内嵌 PNG 必须是 8-bit RGBA（color type 6）。
 * Next 16 默认 Turbopack 用 image crate 解 ICO，规范要求内嵌 PNG 为 32bpp RGBA。
 * RGB（color type 2）不会让页面报错，但会让 `npm run build` 直接失败：
 * `Format error decoding Ico: The PNG is not in RGBA format!`。
 *
 * **覆盖不到的**（别以为这里绿了就万事大吉）：
 *   - 图标**好不好看 / 字认不认得出**（那是设计判断，不是断言）；
 *   - `apple-icon.png` 会被 iOS 怎么裁（iOS 自己加圆角，本测试只量它存在、方形、180x180）；
 *   - 图标是否与品牌色一致（颜色口径归 `lib/design.test.ts`）。
 *
 * 同族守卫：`lib/icon.test.ts`（内联 svg 单一来源）、`lib/image-optimization.test.ts`（图片优化开关）。
 */

// ---------------------------------------------------------------------------
// 最小 PNG 解码器（8bit、非隔行；够用即可，遇到别的形态直接抛错而不是猜）
// ---------------------------------------------------------------------------

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CHANNELS_BY_COLOR_TYPE: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

interface PngImage {
  width: number;
  height: number;
  channels: number;
  /** 逐行、每像素 channels 个字节（已去 filter）。 */
  data: Buffer;
}

function pngChunks(buf: Buffer): { type: string; data: Buffer }[] {
  const chunks: { type: string; data: Buffer }[] = [];
  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    chunks.push({ type: buf.toString('ascii', off + 4, off + 8), data: buf.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  return chunks;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function unfilter(raw: Buffer, width: number, height: number, bpp: number): Buffer {
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    // cur/prev 都是长度 stride 的切片，line 是长度 stride 的行；循环上界即 stride，
    // 且 i >= bpp 时 i-bpp 落在 [0, stride) 内，故这些下标都必然有效
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp]! : 0;
      const b = prev ? prev[i]! : 0;
      const c = prev && i >= bpp ? prev[i - bpp]! : 0;
      const v = line[i]!;
      switch (filter) {
        case 0:
          cur[i] = v;
          break;
        case 1:
          cur[i] = (v + a) & 0xff;
          break;
        case 2:
          cur[i] = (v + b) & 0xff;
          break;
        case 3:
          cur[i] = (v + ((a + b) >> 1)) & 0xff;
          break;
        case 4:
          cur[i] = (v + paeth(a, b, c)) & 0xff;
          break;
        default:
          throw new Error(`未知的 PNG filter ${filter}（第 ${y} 行）`);
      }
    }
  }
  return out;
}

function decodePng(buf: Buffer): PngImage {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('不是 PNG（签名不对）');
  const chunks = pngChunks(buf);
  const ihdr = chunks.find((c) => c.type === 'IHDR');
  if (!ihdr) throw new Error('PNG 缺 IHDR');
  const width = ihdr.data.readUInt32BE(0);
  const height = ihdr.data.readUInt32BE(4);
  const bitDepth = ihdr.data[8];
  // IHDR 数据段固定 13 字节，偏移 9 必是 colorType（长度已在上面按签名校验过）
  const colorType = ihdr.data[9]!;
  const interlace = ihdr.data[12];
  if (bitDepth !== 8) throw new Error(`本解码器只处理 8bit PNG，实际 ${bitDepth}`);
  if (interlace !== 0) throw new Error('本解码器只处理非隔行 PNG');
  const channels = CHANNELS_BY_COLOR_TYPE[colorType];
  if (!channels) throw new Error(`本解码器不处理 colorType=${colorType}（调色板/灰度需另写）`);
  const idat = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data));
  return { width, height, channels, data: unfilter(inflateSync(idat), width, height, channels) };
}

/** 取像素的 RGB（忽略 alpha 通道）。 */
function pixel(img: PngImage, x: number, y: number): [number, number, number] {
  const o = (y * img.width + x) * img.channels;
  // 调用方保证 (x, y) 在画布内，故 o+2 必落在 data 内
  return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
}

/**
 * 非背景像素到画布中心的**最大**距离（px）。背景色取左上角像素。
 *
 * maskable 规范：这个值必须 ≤ 0.4 * 画布宽（即中心 80% 直径的安全圆），
 * 否则圆形/异形裁切会切到内容。
 */
function maxContentRadius(img: PngImage, tolerance = 24): number {
  const bg = pixel(img, 0, 0);
  const cx = (img.width - 1) / 2;
  const cy = (img.height - 1) / 2;
  let max = 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const p = pixel(img, x, y);
      const diff = Math.max(Math.abs(p[0] - bg[0]), Math.abs(p[1] - bg[1]), Math.abs(p[2] - bg[2]));
      if (diff <= tolerance) continue;
      const r = Math.hypot(x - cx, y - cy);
      if (r > max) max = r;
    }
  }
  return max;
}

// ---------------------------------------------------------------------------
// 合成 PNG（只为反证解码器本身没坏）
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  // 表长 256，下标已 `& 0xff` 收敛到 0..255，必然有效
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** 合成一张 RGB8、非隔行、全 filter=0 的 PNG。`rows[y][x] = [r,g,b]`。 */
function synthPng(rows: [number, number, number][][]): Buffer {
  const height = rows.length;
  // 调用方只会传至少一行的图（本函数只为反证解码器而用）
  const width = rows[0]!.length;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(height * (1 + width * 3));
  let o = 0;
  for (const row of rows) {
    raw[o++] = 0; // filter: None
    for (const [r, g, b] of row) {
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  return Buffer.concat([PNG_SIG, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// manifest 图标解析
// ---------------------------------------------------------------------------

type ManifestIcon = { src: string; sizes?: string; type?: string; purpose?: string };

const ICONS: ManifestIcon[] = (manifest().icons ?? []) as ManifestIcon[];

/**
 * 把 manifest 里的 `src` 解析成仓库内的真实文件。
 *
 * 先找 `public/`（静态资源都在这），再找 `app/`——因为 `/favicon.ico` 是由
 * App Router 的文件约定 `app/favicon.ico` 提供的，`public/` 下并没有这个文件。
 */
function resolveIconFile(src: string): string | null {
  const rel = src.replace(/^\//, '');
  const candidates = [join(PROJECT_ROOT, 'public', rel), join(PROJECT_ROOT, 'app', rel)];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function parseSizes(sizes: string): { w: number; h: number }[] {
  return sizes.split(/\s+/).filter(Boolean).map((token) => {
    const m = /^(\d+)x(\d+)$/.exec(token);
    if (!m) throw new Error(`sizes 里的 "${token}" 不是 WxH 形式`);
    return { w: Number(m[1]), h: Number(m[2]) };
  });
}

/** 读 ico 头里的 entry 尺寸（0 表示 256，按 ICO 规范）。 */
function icoEntries(buf: Buffer): { w: number; h: number }[] {
  const count = buf.readUInt16LE(4);
  const out: { w: number; h: number }[] = [];
  for (let i = 0; i < count; i++) {
    const e = 6 + i * 16;
    out.push({ w: buf[e] || 256, h: buf[e + 1] || 256 });
  }
  return out;
}

/**
 * 读每个目录项内嵌 PNG 的 IHDR（bit depth / color type）。
 * 非 PNG（BMP/DIB）直接抛错：本仓 favicon 是 PNG-in-ICO，这条守卫只认这种容器。
 */
function icoEmbeddedPngHeaders(buf: Buffer): { w: number; h: number; bitDepth: number; colorType: number }[] {
  const count = buf.readUInt16LE(4);
  const out: { w: number; h: number; bitDepth: number; colorType: number }[] = [];
  for (let i = 0; i < count; i++) {
    const e = 6 + i * 16;
    const w = buf[e]! || 256;
    const h = buf[e + 1]! || 256;
    const size = buf.readUInt32LE(e + 8);
    const offset = buf.readUInt32LE(e + 12);
    const chunk = buf.subarray(offset, offset + size);
    if (!chunk.subarray(0, 8).equals(PNG_SIG)) {
      throw new Error(`${w}x${h} 不是内嵌 PNG（签名不对）`);
    }
    // 签名 8 字节 + chunk 头 8 字节之后是 IHDR：宽 4、高 4、bit depth、color type。
    const bitDepth = chunk[24]!;
    const colorType = chunk[25]!;
    out.push({ w, h, bitDepth, colorType });
  }
  return out;
}

const pngIcons = ICONS.filter((i) => i.src.toLowerCase().endsWith('.png'));
const maskableIcons = ICONS.filter((i) => i.purpose === 'maskable');

describe('PWA 图标口径（C2：声明尺寸必须与文件相符）', () => {
  it('每条 icon 的 src 都能在仓库里找到对应文件', () => {
    const missing = ICONS.filter((i) => !resolveIconFile(i.src)).map((i) => i.src);
    expect(
      missing,
      `manifest 声明了不存在的图标文件——浏览器会拿到 404，装到桌面就是个破图。缺失清单：\n${missing.join('\n')}`,
    ).toEqual([]);
  });

  it('PNG 图标声明的 sizes 与文件实际尺寸逐条相等（C2 的原始缺陷）', () => {
    const mismatches: string[] = [];
    for (const icon of pngIcons) {
      const file = resolveIconFile(icon.src);
      if (!file) continue; // 上一条已单独报缺失
      const img = decodePng(readFileSync(file));
      const declared = parseSizes(icon.sizes ?? '');
      if (declared.length !== 1) {
        mismatches.push(`${icon.src}: PNG 应声明恰好一个尺寸，实际声明 "${icon.sizes}"`);
        continue;
      }
      // 上一行已断言恰好一个尺寸
      if (declared[0]!.w !== img.width || declared[0]!.h !== img.height) {
        mismatches.push(
          `${icon.src}: 声明 ${declared[0]!.w}x${declared[0]!.h}，文件实际 ${img.width}x${img.height}`,
        );
      }
    }
    expect(
      mismatches,
      `声明的 sizes 与文件实际尺寸不符：浏览器按声明取图会拿到对不上的资源（C2 就是这么来的：\n` +
        `把 2512x1402 的横版场景照声明成了 192x192 / 512x512）。\n` +
        `要么把图改成声明的尺寸，要么把声明改成图的真实尺寸：\n${mismatches.join('\n')}`,
    ).toEqual([]);
  });

  it('ico 图标声明的每个尺寸都在该 ico 容器里真实存在', () => {
    const mismatches: string[] = [];
    for (const icon of ICONS.filter((i) => i.src.toLowerCase().endsWith('.ico'))) {
      const file = resolveIconFile(icon.src);
      if (!file) continue;
      const entries = icoEntries(readFileSync(file));
      for (const declared of parseSizes(icon.sizes ?? '')) {
        if (!entries.some((e) => e.w === declared.w && e.h === declared.h)) {
          mismatches.push(
            `${icon.src}: 声明 ${declared.w}x${declared.h}，但容器里只有 ${entries
              .map((e) => `${e.w}x${e.h}`)
              .join(' / ')}`,
          );
        }
      }
    }
    expect(
      mismatches,
      `ico 的 sizes 声明了容器里并不存在的尺寸：\n${mismatches.join('\n')}`,
    ).toEqual([]);
  });

  it('存在 maskable 变体，且至少有一个 ≥512 的正方形', () => {
    expect(
      maskableIcons.length,
      'manifest 必须至少有一个 purpose: "maskable" 的图标——否则 Android 会用非 maskable 图去套圆形/异形遮罩，把边缘切掉。',
    ).toBeGreaterThan(0);

    const bigSquare = maskableIcons.filter((icon) => {
      const declared = parseSizes(icon.sizes ?? '');
      // 左侧已断言恰好一个尺寸，故 declared[0] 必然存在
      return declared.length === 1 && declared[0]!.w === declared[0]!.h && declared[0]!.w >= 512;
    });
    expect(
      bigSquare.length,
      `maskable 变体里至少要有一个 ≥512x512 的正方形（启动画面/高分屏要用）。实际：\n${maskableIcons
        .map((i) => `${i.src} → ${i.sizes}`)
        .join('\n')}`,
    ).toBeGreaterThan(0);
  });

  it('maskable 图的内容全部落在中心 80% 安全圆内（逐像素实测）', () => {
    const violations: string[] = [];
    for (const icon of maskableIcons) {
      const file = resolveIconFile(icon.src);
      if (!file) continue;
      const img = decodePng(readFileSync(file));
      if (img.width !== img.height) {
        violations.push(`${icon.src}: maskable 必须是正方形，实际 ${img.width}x${img.height}`);
        continue;
      }
      const radius = maxContentRadius(img);
      const safe = 0.4 * img.width;
      if (radius > safe) {
        violations.push(
          `${icon.src}: 内容最远到 ${radius.toFixed(1)}px，超过安全半径 ${safe.toFixed(1)}px` +
            `（超出 ${(radius - safe).toFixed(1)}px，圆形遮罩会切到内容）`,
        );
      }
    }
    expect(
      violations,
      `maskable 的规格是"内容收在中心 80% 直径的圆内"，不是"有个 maskable 条目就行"。\n` +
        `超界的那几条，在圆形/异形遮罩下边缘会被切掉：\n${violations.join('\n')}`,
    ).toEqual([]);
  });

  it('favicon.ico 的内嵌 PNG 都是 8-bit RGBA，Turbopack 才能解码', () => {
    const file = join(PROJECT_ROOT, 'app', 'favicon.ico');
    const headers = icoEmbeddedPngHeaders(readFileSync(file));
    const bad = headers.filter((h) => h.bitDepth !== 8 || h.colorType !== 6);
    expect(
      bad.map((h) => `${h.w}x${h.h} bit=${h.bitDepth} colorType=${h.colorType}`),
      'Next 16 的 `npm run build`（默认 Turbopack）用 image crate 解 app/favicon.ico。' +
        '内嵌 PNG 必须是 8-bit RGBA（color type 6、bit depth 8）。' +
        'RGB（color type 2）会报：Format error decoding Ico: The PNG is not in RGBA format! ' +
        '重编码时保留 RGB 像素，把 alpha 写成 255（不透明）即可，观感不变。',
    ).toEqual([]);
    expect(new Set(headers.map((h) => `${h.w}x${h.h}`))).toEqual(
      new Set(['16x16', '32x32', '48x48', '256x256']),
    );
  });

  it('apple-touch-icon 走文件约定 app/apple-icon.png，且是 180x180 正方形', () => {
    const file = join(PROJECT_ROOT, 'app', 'apple-icon.png');
    expect(
      existsSync(file),
      'app/apple-icon.png 不存在——iOS"添加到主屏幕"会退回截图缩略图。' +
        'App Router 的文件约定（与 app/favicon.ico 同一套）比在 metadata 里手写 icons.apple 更不容易漏。',
    ).toBe(true);
    const img = decodePng(readFileSync(file));
    expect(
      img.width === 180 && img.height === 180,
      `apple-touch-icon 应为 180x180（iPhone 标准），实际 ${img.width}x${img.height}。` +
        '改尺寸时请一并确认 iOS 的圆角裁切没切到内容。',
    ).toBe(true);
  });
});

describe('守卫自身有效（反证，防空转通过）', () => {
  it('PNG 解码器解得出真实像素值（不是一堆 0）', () => {
    // 合成一张 3x2、颜色刻意不对称的图：既验解码，也验行/列没搞反。
    const png = synthPng([
      [
        [10, 20, 30],
        [40, 50, 60],
        [70, 80, 90],
      ],
      [
        [11, 21, 31],
        [41, 51, 61],
        [71, 81, 91],
      ],
    ]);
    const img = decodePng(png);
    expect(img.width).toBe(3);
    expect(img.height).toBe(2);
    expect(pixel(img, 0, 0)).toEqual([10, 20, 30]);
    expect(pixel(img, 2, 0)).toEqual([70, 80, 90]);
    expect(pixel(img, 0, 1)).toEqual([11, 21, 31]);
    expect(pixel(img, 2, 1)).toEqual([71, 81, 91]);
  });

  it('真实图标解出的角点就是品牌底色（解码器对 PIL 产出的 PNG 也成立）', () => {
    // 生成的图标底色是 #171717。这条同时证明：解码器能处理 PIL 的 filter 选择。
    const img = decodePng(readFileSync(join(PROJECT_ROOT, 'public', 'assets', 'images', 'icons', 'maskable-512.png')));
    expect(pixel(img, 0, 0)).toEqual([23, 23, 23]);
    // 而且确实有内容（否则上面的"安全圆"断言会因为"整张都是底色"而空转通过）。
    expect(maxContentRadius(img)).toBeGreaterThan(0);
  });

  it('安全圆判定认得出越界内容', () => {
    // 4x4 全底色 + 左上角一个亮像素：到中心的距离远超 0.4*4=1.6px，必须被判出来。
    const bg: [number, number, number] = [23, 23, 23];
    const rows: [number, number, number][][] = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => bg));
    rows[0]![0] = [255, 0, 0];
    const img = decodePng(synthPng(rows));
    expect(maxContentRadius(img)).toBeGreaterThan(0.4 * img.width);

    // 纯底色则应判为 0（没有内容 → 不该有半径）。
    const plain: [number, number, number][][] = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => bg));
    expect(maxContentRadius(decodePng(synthPng(plain)))).toBe(0);
  });
});
