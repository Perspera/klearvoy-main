/**
 * xlsx 解包与结构抽取（一次性导入脚本专用，不进入生产运行时）。
 *
 * 为什么自己解 xlsx 而不用 Apache POI / exceljs：
 *   1. 2026 数据表的 208 张图是 xlsx 里的**浮动对象**（`<oneCellAnchor>`），不是单元格值。
 *      直接解 zip 读 `xl/drawings/drawing1.xml` 与 POI 读 `XSSFDrawing` 工作量相当，POI 无额外收益；
 *   2. 本项目是 Node 工具链（`scripts/*.mjs`），引入 POI 会把一次性依赖永久留在生产 jar 里。
 *
 * xlsx 本质是一个 zip：
 *   xl/worksheets/sheetN.xml        行/单元格（inlineStr 内联串，或 t="s" 索引 sharedStrings）
 *   xl/sharedStrings.xml            共享字符串表（部分导出器用；本仓库主表用 inlineStr，对应表用 shared）
 *   xl/drawings/drawingN.xml        <oneCellAnchor> 浮动图片锚定（<from><col/><row/></from> + r:embed）
 *   xl/drawings/_rels/drawingN.xml.rels   rId → ../media/imageN.jpeg
 *   xl/media/imageN.jpeg            图片二进制
 *
 * 设计意图（loud 优于 silent）：本模块只负责"忠实读出"，不做任何业务判断；
 *   行数不符 / 缺图 / 解析失败由调用方（import-2026-products.mjs）显式报错或进报告。
 */
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';

const XML_PARSER = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false, // 保持 <v> 原样字符串，数值解析交给业务层
  trimValues: false,
  isArray: (name) =>
    ['row', 'c', 'si', 't', 'r', 'oneCellAnchor', 'twoCellAnchor', 'Relationship', 'sheet'].includes(name),
});

const TEXT_DECODER = new TextDecoder('utf-8');

/** 把 Uint8Array 按 UTF-8 解码成字符串（注意：Uint8Array.toString() 不会解码，只会输出逗号分隔字节）。 */
export function decodeXml(bytes) {
  return TEXT_DECODER.decode(bytes);
}

/** 解码 XML 实体：数字字符引用（&#NNNN; / &#xHH;）与命名实体。 */
export function decodeEntities(s) {
  if (typeof s !== 'string') return s;
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** 读 xlsx（zip）→ { 内部路径: Uint8Array }。 */
export function readZip(path) {
  return unzipSync(new Uint8Array(readFileSync(path)));
}

/** 取 `xl/` 下某个内部文件的文本；不存在返回 null。 */
function zipText(zip, name) {
  return zip[name] ? decodeXml(zip[name]) : null;
}

/** 收集 `<si>`（sharedStrings 条目）的文本（含富文本 <r><t>…）。 */
function siText(si) {
  if (!si || si.t == null) {
    if (si && Array.isArray(si.r)) return si.r.map((x) => (typeof x === 'string' ? x : x.t ?? x['#text'] ?? '')).join('');
    return '';
  }
  const t = si.t;
  if (Array.isArray(t)) return t.map((x) => (typeof x === 'string' ? x : x['#text'] ?? '')).join('');
  if (typeof t === 'object') return t['#text'] ?? '';
  return t;
}

/** 读共享字符串表；没有 `xl/sharedStrings.xml`（主表用 inlineStr）时返回空数组。 */
export function readSharedStrings(zip) {
  const xml = zipText(zip, 'xl/sharedStrings.xml');
  if (!xml) return [];
  const doc = XML_PARSER.parse(xml);
  const sis = doc?.sst?.si ?? [];
  return sis.map((si) => decodeEntities(siText(si)));
}

/** 单元格 → 文本。支持 inlineStr（内联）与 s（sharedStrings 索引）与 n/str（字面）。 */
function cellText(cell, shared) {
  if (!cell) return '';
  const t = cell['@_t'];
  if (t === 'inlineStr') {
    const is = cell.is;
    if (!is || is.t == null) return '';
    const tt = is.t;
    if (Array.isArray(tt)) return decodeEntities(tt.map((x) => (typeof x === 'string' ? x : x['#text'] ?? '')).join(''));
    if (typeof tt === 'object') return decodeEntities(tt['#text'] ?? '');
    return decodeEntities(tt);
  }
  if (t === 's') {
    const idx = parseInt(cell.v, 10);
    return shared[idx] ?? '';
  }
  return cell.v == null ? '' : decodeEntities(String(cell.v));
}

/** 列引用（如 "AB12"）→ 0 基列号。 */
export function colIndex(ref) {
  const letters = (ref || '').replace(/[0-9]/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** 列引用 → 列字母（如 "AB12" → "AB"）。 */
export function colLetter(ref) {
  return (ref || '').replace(/[0-9]/g, '');
}

/**
 * 读一个 worksheet。
 * @returns {{rowNum:number, cells:Record<string,string>}[]} 仅含 XML 中真实出现的行。
 */
export function readSheet(zip, sheetPath, shared) {
  const xml = zipText(zip, sheetPath);
  if (!xml) throw new Error(`xlsx 缺少 worksheet：${sheetPath}`);
  const doc = XML_PARSER.parse(xml);
  const rows = doc?.worksheet?.sheetData?.row ?? [];
  return rows.map((r) => {
    const cells = {};
    for (const c of r.c ?? []) cells[colLetter(c['@_r'])] = cellText(c, shared);
    return { rowNum: parseInt(r['@_r'], 10), cells };
  });
}

/** 由 workbook.xml + rels 解析出「工作表名 → 内部路径」。缺 workbook.xml 时回退到 sheet1.xml。 */
export function resolveSheets(zip) {
  const wb = zipText(zip, 'xl/workbook.xml');
  const relsXml = zipText(zip, 'xl/_rels/workbook.xml.rels');
  if (!wb || !relsXml) {
    // 极简导出器（主表）没有 workbook.xml，只有单表 sheet1.xml。
    return [{ name: '__sheet1__', path: 'xl/worksheets/sheet1.xml' }];
  }
  const rels = XML_PARSER.parse(relsXml).Relationships.Relationship ?? [];
  const relMap = new Map(rels.map((r) => [r['@_Id'], r['@_Target']]));
  const sheets = XML_PARSER.parse(wb).workbook.sheets.sheet ?? [];
  return sheets.map((s) => {
    const target = relMap.get(s['@_r:id']) ?? '';
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    return { name: s['@_name'], path };
  });
}

/** worksheet 路径 → 其 drawing 路径（经 xl/worksheets/_rels/<base>.rels）。无则返回 null。 */
export function resolveDrawingPath(zip, sheetPath) {
  const base = sheetPath.split('/').pop();
  const relsXml = zipText(zip, `xl/worksheets/_rels/${base}.rels`);
  if (!relsXml) return null;
  const rels = XML_PARSER.parse(relsXml).Relationships.Relationship ?? [];
  for (const r of rels) {
    if (String(r['@_Type'] || '').endsWith('/drawing')) {
      let target = String(r['@_Target'] || '');
      // 目标可能是 ../drawings/drawing1.xml（相对 worksheet 目录）
      target = target.startsWith('/') ? target.slice(1) : target.replace(/^\.\.\//, 'xl/');
      return target;
    }
  }
  return null;
}

/** 读 drawing：返回锚点数组 [{row, col, rId}]（row 为 0 基行号）。 */
export function readDrawingAnchors(zip, drawingPath) {
  const xml = zipText(zip, drawingPath);
  if (!xml) throw new Error(`xlsx 缺少 drawing：${drawingPath}`);
  const doc = XML_PARSER.parse(xml);
  const anchors = [...(doc?.wsDr?.oneCellAnchor ?? []), ...(doc?.wsDr?.twoCellAnchor ?? [])];
  return anchors.map((a) => {
    const blip = a.pic?.blipFill?.['a:blip'] ?? a.pic?.blipFill?.blip ?? {};
    return {
      col: parseInt(a.from?.col ?? '-1', 10),
      row: parseInt(a.from?.row ?? '-1', 10),
      rId: blip['@_r:embed'] ?? null,
    };
  });
}

/** 读 drawing 的 rels：rId → 媒体内部路径（统一成 `xl/media/...` 形式）。 */
export function readDrawingRels(zip, drawingPath) {
  const dir = drawingPath.split('/').slice(0, -1).join('/');
  const base = drawingPath.split('/').pop();
  const relsXml = zipText(zip, `${dir}/_rels/${base}.rels`);
  if (!relsXml) throw new Error(`xlsx 缺少 drawing rels：${dir}/_rels/${base}.rels`);
  const rels = XML_PARSER.parse(relsXml).Relationships.Relationship ?? [];
  const map = new Map();
  for (const r of rels) {
    let target = String(r['@_Target'] || '');
    if (target.startsWith('/')) target = target.slice(1);
    else if (target.startsWith('../')) target = `${dir.replace(/\/drawings$/, '')}/${target.replace(/^\.\.\//, '')}`;
    map.set(r['@_Id'], target.replace(/\/\//g, '/'));
  }
  return map;
}

/** 列出所有媒体文件 [{name, bytes}]。 */
export function listMedia(zip) {
  return Object.keys(zip)
    .filter((k) => k.startsWith('xl/media/'))
    .map((name) => ({ name, bytes: zip[name] }));
}
