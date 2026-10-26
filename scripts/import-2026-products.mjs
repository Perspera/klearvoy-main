#!/usr/bin/env node
/**
 * 2026 产品数据导入流水线（一次性脚本）。
 *
 * 状态：**已执行完毕，不再维护**（2026 年商品数据；V16 落库、V18 补图片均已执行过）。
 * 用途留档：记录这批数据从旧结构到新结构的映射规则，供后来人对照——它不是可复用工具。
 * 不要改这里。要改商品字段映射或校验，请改 `service/ProductService`（后台只有逐条新建与复制，
 * 没有运行期批量导入）。
 *
 * 做什么：读两个源 xlsx（主数据表 + 目录型号对应表），归一化后生成
 *   ① `V16__import_2026_products.sql` 的**草稿**（dry-run 落 `.workbuddy-ai/tmp/V16.draft.sql`，仅审阅；
 *      已执行过的 V16 由 V18 承接真实图片，绝不重写——见下）
 *   ② `docs/design/import-report-2026.md`（异常清单）
 *   ③ `docs/design/material-code-mapping.md`（材质/表面处理源词 → code 映射，供人工勾选）
 *   ④ `docs/design/image-contact-sheet.html`（行号｜型号｜缩略图 图文对照页）
 *
 * 两种模式（默认 dry-run）：
 *   · `--dry-run`（默认）：**只读源、只产报告与 SQL 草稿**，不写库、不上传图片。
 *     V16 草稿落 `.workbuddy-ai/tmp/V16.draft.sql`（**不再覆盖仓库里的 V16**：V16 已被库执行，
 *     改了会让 Flyway checksum 失配、后端起不来），图片 URL 用不可解析的占位前缀
 *     （`PENDING-OSS-UPLOAD.invalid`）。
 *   · `--commit [--api-base=http://localhost:8080]`，并**必须**先设环境变量
 *     `KLEARVOY_IMPORT_TOKEN=<ADMIN JWT>`（不收 `--token` 参数：命令行会进 shell 历史与进程表）：
 *     逐张把图片经后端 `POST /api/files/upload`（businessType=products）传 OSS，用返回的
 *     `fileUrl` 生成 **V18 向前修复迁移** `V18__fix_2026_image_paths.sql`（把库里仍是占位地址的
 *     `product_images.image_path` UPDATE 成真实 URL）。**不重写 V16**。
 *     ⚠️ 会写生产 OSS 桶；每张图对象名带随机 hex，**重复跑会产生重复对象** → 只跑一次。
 *
 * 为什么是"外部脚本生成 SQL"而不是 Java 导入器：见设计 §1.2①（不引 POI、不污染生产 jar、
 *   复用 Flyway 版本历史与幂等门禁）。
 *
 * loud 优于 silent：行数不符 / 缺图 / 多余图 / join 不上 / 解析失败 / 无法映射 → 一律显式进报告，
 *   绝不静默跳过。
 */
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  readZip,
  readSharedStrings,
  readSheet,
  resolveSheets,
  resolveDrawingPath,
  readDrawingAnchors,
  readDrawingRels,
  listMedia,
} from './lib/xlsx-extract.mjs';
import {
  normalizeText,
  splitMultiValue,
  splitMultiModels,
  normalizeModelKey,
  stripVariantWords,
  splitNameZhEn,
  splitRemark,
  parseSpec,
} from './lib/normalize.mjs';

// ---------------------------------------------------------------------------
// 路径与常量
// ---------------------------------------------------------------------------
const REPO_ROOT = path.resolve(process.cwd());
const MAIN_XLSX = path.join(REPO_ROOT, 'docx', 'KLEARVOY_2026产品数据表.xlsx');
const CORR_XLSX = path.join(REPO_ROOT, 'docs', 'handbook', '尚宏堂&克莱 目录型号对应 V2.xlsx');
const OUT_V16 = path.join(REPO_ROOT, 'klearvoy-backend', 'src', 'main', 'resources', 'db', 'migration', 'V16__import_2026_products.sql');
/** --commit 的真实图片 URL 向前修复迁移（**新增迁移，不重写已执行的 V16**）。 */
const OUT_V18 = path.join(REPO_ROOT, 'klearvoy-backend', 'src', 'main', 'resources', 'db', 'migration', 'V18__fix_2026_image_paths.sql');
/**
 * dry-run 的 V16 草稿落点：**不落仓库**（`.workbuddy-ai/tmp/` 已 gitignore）。
 * V16 已被本地库执行（`flyway_schema_history` version=16 success=1），覆盖它 → checksum 失配 →
 * 所有已迁移的库 Flyway 校验失败、后端起不来。故草稿只写 tmp 供审阅。
 */
const OUT_V16_DRAFT = path.join(REPO_ROOT, '.workbuddy-ai', 'tmp', 'V16.draft.sql');
const OUT_REPORT = path.join(REPO_ROOT, 'docs', 'design', 'import-report-2026.md');
const OUT_MATERIAL = path.join(REPO_ROOT, 'docs', 'design', 'material-code-mapping.md');
const OUT_CONTACT = path.join(REPO_ROOT, 'docs', 'design', 'image-contact-sheet.html');

/** dry-run 下图片 URL 的占位前缀：`.invalid` 顶级域保证不可解析，一眼看出未上传。 */
const PENDING_URL_PREFIX = 'https://PENDING-OSS-UPLOAD.invalid/products/2026';

/** 类目：对应表 A 列中文 → product_categories.code（V15 已种子）。 */
const CATEGORY_CODE = {
  拉手: 'HANDLE',
  功能五金: 'FUNCTIONAL',
  衣柜收纳: 'CLOSET_STORAGE',
  衣钩: 'CLOTHES_HOOK',
  收纳五金: 'STORAGE',
  LED照明五金: 'LED_LIGHTING',
  客厅收纳: 'LIVING_STORAGE',
  厨房收纳: 'KITCHEN_STORAGE',
};

/** 风格系列：对应表 E 列索引 → product_styles.code（V15 已种子）。空 → 缺失。 */
const STYLE_CODE = {
  '1': 'MODERN_MINIMAL',
  '2': 'LIGHT_LUXURY',
  '4': 'NORDIC',
};

/** 材质源词 → materials.code（V4 现有 6 + V15 新增 7）。不合并同义词（loud）。 */
const MATERIAL_CODE = {
  铝合金: 'AL',
  锌合金: 'ZA',
  不锈钢: 'SS',
  黄铜: 'BR',
  塑料: 'PL',
  实木: 'WO',
  钢: 'ST',
  锌: 'ZN',
  镁: 'MG',
  尼龙塑料: 'PA',
  压铸实心铝合金: 'DCAL',
  镁铝合金: 'MGAL',
  铁: 'FE',
};

/**
 * 表面处理源词 → surface_finishes.code（V15 已种子的 13 个规范家族）。
 * 规则：源词是"颜色/工艺"短词，归并到 13 个规范家族；同义词各记 source_token（原文不丢）。
 */
const FINISH_ALIAS = {
  // → 哑黑
  黑: 'MATTE_BLACK', 黑色: 'MATTE_BLACK', 哑黑: 'MATTE_BLACK', 砂黑: 'MATTE_BLACK',
  '哑黑（喷涂）': 'MATTE_BLACK', '黑（喷涂）': 'MATTE_BLACK',
  // → 金
  金: 'GOLD', 金色: 'GOLD', 哑金: 'GOLD', 亮金: 'GOLD', 砂金: 'GOLD', 珍珠金: 'GOLD',
  // → 灰
  灰: 'GREY', 灰色: 'GREY', 哑灰: 'GREY', 砂灰: 'GREY', 深灰: 'GREY', 浅灰: 'GREY',
  铁灰: 'GREY', 罗马灰: 'GREY', 香槟灰: 'GREY', 珍珠灰: 'GREY', 高级灰: 'GREY',
  英伦灰: 'GREY', 绅士灰: 'GREY', 米兰灰: 'GREY', 粉末喷涂灰: 'GREY', 喷涂灰: 'GREY', 珠光灰: 'GREY',
  // → 亮铬
  亮铬: 'CHROME', 珍珠铬: 'CHROME',
  // → 珍珠镍
  珍珠镍: 'PEARL_NICKEL',
  // → 古铜
  古铜: 'ANTIQUE_BRONZE', 砂古铜: 'ANTIQUE_BRONZE', 青铜色: 'ANTIQUE_BRONZE', 黄铜: 'ANTIQUE_BRONZE',
  黄铜色: 'ANTIQUE_BRONZE', 做旧黄铜: 'ANTIQUE_BRONZE', 做旧青铜纹理: 'ANTIQUE_BRONZE',
  // → 白
  白色: 'WHITE', 烤漆白: 'WHITE',
  // → 古铜拉丝
  古铜拉丝: 'BRUSHED_ANTIQUE_BRONZE', 青铜拉丝: 'BRUSHED_ANTIQUE_BRONZE', 做旧青铜拉丝: 'BRUSHED_ANTIQUE_BRONZE',
  // → 香槟拉丝
  香槟拉丝: 'BRUSHED_CHAMPAGNE',
  // → 黑拉丝
  黑色拉丝: 'BRUSHED_BLACK', 哑黑拉丝: 'BRUSHED_BLACK',
  // → 铁灰拉丝
  铁灰拉丝: 'BRUSHED_IRON_GREY',
  // → 拉丝金
  拉丝金: 'BRUSHED_GOLD', 铜拉丝: 'BRUSHED_GOLD',
  // → 拉丝镍
  拉丝镍: 'BRUSHED_NICKEL', 哑拉丝镍: 'BRUSHED_NICKEL',
};

/**
 * 13 个规范家族之外的源词 → 新建 code（不丢信息：宁可新建也不硬塞进不合适的家族）。
 * 这些 code 由 V16 头部 INSERT IGNORE 落库，产品标 needs_review。
 */
const NEW_FINISH_CODES = {
  缎面枪色: { code: 'SATIN_GUNMETAL', zh: '缎面枪色', en: 'Satin Gunmetal', sort: 101 },
  深咖啡: { code: 'DARK_COFFEE', zh: '深咖啡', en: 'Dark Coffee', sort: 102 },
  咖啡: { code: 'COFFEE', zh: '咖啡', en: 'Coffee', sort: 103 },
  亮红: { code: 'BRIGHT_RED', zh: '亮红', en: 'Bright Red', sort: 104 },
};

/**
 * 安装方式（遗留兼容列 `products.installation_method`，NOT NULL，无 FK）。
 * 源数据无安装方式列 → **三级优先**推断，取值一律落字典 code（不写裸中文，前端才能映射）：
 *   ① company_code 前缀命中字典（`LM.`/`LQ.`/`LJ.`/`LT.` → 对应 code）；
 *   ② 名称变体（`（侧装）`→`SM`、`（顶装）`→`TM`）；
 *   ③ 都推断不出 → 回落通用默认 `'LM'`（螺钉安装）。
 * 其中 `SM`/`TM` 为既有字典（V4 的 LM/LQ/ZA/LJ/LT/WL）之外的新增 code，由 V16 补录（见 renderSql §1.5）。
 */
const DEFAULT_INSTALL_METHOD = 'LM';

/** company_code 前缀恰为字典既有安装方式 code 的映射（其余前缀无对应，走名称变体/回落）。 */
const INSTALL_PREFIX = { LM: 'LM', LQ: 'LQ', LJ: 'LJ', LT: 'LT' };

/** 名称变体词 → 安装方式 code（侧装/顶装 = 新增字典 code）。 */
const INSTALL_VARIANT = { 侧装: 'SM', 顶装: 'TM' };

/** 新增安装方式字典（源数据有侧装/顶装，既有字典无 → 补 2 个 code，风格与既有两字母一致）。 */
const NEW_INSTALL_METHODS = [
  { code: 'SM', zh: '侧装', en: 'Side-mount' },
  { code: 'TM', zh: '顶装', en: 'Top-mount' },
];

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------
const log = (...a) => console.log(...a);
const warn = (...a) => console.error(...a);

/** SQL 字符串字面量。同时做"防门禁误伤"清洗：ASCII 分号、行注释、块注释标记会破坏静态门禁的切分。 */
function sqlStr(v) {
  if (v == null) return 'NULL';
  const s = String(v)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")
    .replace(/;/g, '；')
    .replace(/--/g, '—')
    .replace(/\/\*/g, '／*')
    .replace(/\*\//g, '*／');
  return `'${s}'`;
}

/** SQL 数值字面量（null → NULL）。 */
function sqlNum(v) {
  return v == null ? 'NULL' : String(v);
}

/** 读整个 xlsx：返回 { zip, sheets, byName }。 */
function loadWorkbook(file) {
  const zip = readZip(file);
  const shared = readSharedStrings(zip);
  const sheets = resolveSheets(zip);
  const byName = {};
  for (const s of sheets) byName[s.name] = readSheet(zip, s.path, shared);
  return { zip, shared, sheets, byName };
}

// ---------------------------------------------------------------------------
// 主数据表读取（208 行 + 208 图锚定）
// ---------------------------------------------------------------------------
function readMainProducts() {
  const wb = loadWorkbook(MAIN_XLSX);
  const sheet = wb.sheets[0];
  const rows = wb.byName[sheet.name];
  const dataRows = rows.filter((r) => r.rowNum >= 2); // 第 1 行为表头
  const problems = [];

  // 列序：A序号 B大图 C型号 D名称 E规格 F材质 G表面处理 H备注
  const products = dataRows.map((r, idx) => {
    const dataRow = idx + 1; // 1..208（与图片锚定 row 对齐）
    const cells = r.cells;
    return {
      companyCode: normalizeText(cells.C),
      rawName: normalizeText(cells.D),
      rawSize: normalizeText(cells.E),
      rawMaterial: normalizeText(cells.F),
      rawFinish: normalizeText(cells.G),
      rawRemark: normalizeText(cells.H),
      sourceRow: dataRow,
      excelRow: r.rowNum,
      image: null,
    };
  });

  // 图片锚定：drawing row（0 基）↔ 数据行（1 基）
  const sheetPath = sheet.path;
  const drawingPath = resolveDrawingPath(wb.zip, sheetPath);
  const anchors = drawingPath ? readDrawingAnchors(wb.zip, drawingPath) : [];
  const rels = drawingPath ? readDrawingRels(wb.zip, drawingPath) : new Map();
  const media = listMedia(wb.zip);
  const mediaNames = new Set(media.map((m) => m.name));

  const anchorByRow = new Map();
  for (const a of anchors) {
    if (anchorByRow.has(a.row)) problems.push(`图片锚定 row=${a.row} 重复（多个 oneCellAnchor 指向同一行）`);
    anchorByRow.set(a.row, a);
  }
  for (const p of products) {
    const a = anchorByRow.get(p.sourceRow);
    if (!a) {
      problems.push(`数据行 ${p.sourceRow}（${p.companyCode}）无图片锚定`);
      continue;
    }
    const mediaPath = rels.get(a.rId);
    if (!mediaPath || !mediaNames.has(mediaPath)) {
      problems.push(`数据行 ${p.sourceRow}（${p.companyCode}）锚定 rId=${a.rId} 未解析到媒体文件`);
      continue;
    }
    p.image = { rId: a.rId, mediaPath, anchorRow: a.row };
  }
  if (anchors.length !== products.length) {
    problems.push(`图片锚定数 ${anchors.length} ≠ 数据行数 ${products.length}`);
  }

  return { products, media, problems, anchorCount: anchors.length, mediaCount: media.length };
}

// ---------------------------------------------------------------------------
// 对应表读取
// ---------------------------------------------------------------------------
function readCorrespondence() {
  const wb = loadWorkbook(CORR_XLSX);
  const sheet1 = wb.byName['Sheet1'] ?? wb.byName[wb.sheets[0].name];
  const wallSheet = wb.sheets.find((s) => s.name.includes('壁挂'));
  const wall = wallSheet ? wb.byName[wallSheet.name] : [];

  const problems = [];
  const sheet1ByCode = new Map();
  const multiModelRows = [];
  let styleEmptyRows = 0; // 源行级：对应表 E 列为空的行数

  // Sheet1：数据从第 3 行起；A类目 B名称 C材质 D表面处理 E系列 F尚宏堂型号 G克莱恩路型号 H备注 I尺寸
  for (const r of sheet1) {
    if (r.rowNum < 3) continue;
    const c = r.cells;
    const rawCodes = normalizeText(c.G);
    if (!rawCodes) continue;
    const codes = splitMultiModels(rawCodes); // 一格多型号 → 按换行拆
    const shts = splitMultiModels(normalizeText(c.F));
    const category = normalizeText(c.A);
    const styleIndex = normalizeText(c.E);
    if (!styleIndex) styleEmptyRows += 1;
    if (codes.length > 1) {
      multiModelRows.push({ rowNum: r.rowNum, rawCodes, rawShts: normalizeText(c.F), count: codes.length });
    }
    for (let i = 0; i < codes.length; i += 1) {
      const code = normalizeModelKey(codes[i]);
      if (!code) continue;
      // 尚宏堂型号按位置与 company_code 对齐（一格多值：F 与 G 同序）。
      const shtModel = shts[i] ?? shts[0] ?? null;
      if (sheet1ByCode.has(code)) {
        problems.push(`对应表 company_code 重复：${codes[i]}（r${r.rowNum}，前次 r${sheet1ByCode.get(code).rowNum}）`);
      }
      sheet1ByCode.set(code, { category, styleIndex, shtModel, rowNum: r.rowNum, rawCode: codes[i] });
    }
  }

  // 壁挂 sheet：数据从第 3 行起；A类目 B名称 C尚宏堂型号 D克莱恩路型号 E备注
  const wallByCode = new Map();
  for (const r of wall) {
    if (r.rowNum < 3) continue;
    const c = r.cells;
    const rawCode = normalizeText(c.D);
    if (!rawCode) continue;
    const code = normalizeModelKey(rawCode);
    if (!code) continue;
    wallByCode.set(code, { category: normalizeText(c.A), shtModel: normalizeText(c.C), rowNum: r.rowNum, rawCode });
  }

  // Q-139 冲突：同一尚宏堂型号映射多个 company_code
  const shtToCodes = new Map();
  for (const [code, v] of wallByCode) {
    if (!v.shtModel) continue;
    if (!shtToCodes.has(v.shtModel)) shtToCodes.set(v.shtModel, []);
    shtToCodes.get(v.shtModel).push(code);
  }
  for (const [sht, codes] of shtToCodes) {
    if (codes.length > 1) {
      problems.push(`尚宏堂型号 ${sht} 映射到多个 company_code：${codes.join(', ')}（按 company_code 精确匹配，勿假设唯一）`);
    }
  }

  return { sheet1ByCode, wallByCode, problems, multiModelRows, styleEmptyRows };
}

// ---------------------------------------------------------------------------
// 安装方式推断（三级优先，见 DEFAULT_INSTALL_METHOD 注释）
// ---------------------------------------------------------------------------
/**
 * @param {string} companyCode 主表型号（如 `LM.2001（边拉手）`）
 * @param {string[]} variantWords 名称剥离出的变体词
 * @returns {{value:string, source:'prefix'|'variant'|'fallback'}}
 */
function inferInstallationMethod(companyCode, variantWords) {
  const m = /^([A-Za-z]{2})\./.exec(normalizeText(companyCode));
  if (m && INSTALL_PREFIX[m[1].toUpperCase()]) {
    return { value: INSTALL_PREFIX[m[1].toUpperCase()], source: 'prefix' };
  }
  for (const w of variantWords) {
    if (INSTALL_VARIANT[w]) return { value: INSTALL_VARIANT[w], source: 'variant' };
  }
  return { value: DEFAULT_INSTALL_METHOD, source: 'fallback' };
}

// ---------------------------------------------------------------------------
// 组装产品（主表 208 + 壁挂新增）
// ---------------------------------------------------------------------------
function buildProducts(main, corr) {
  const products = [];
  const anomalies = [];
  const materialTokenCount = new Map();
  const finishTokenCount = new Map();
  const unmappedMaterials = new Map();
  const unmappedFinishes = new Map();
  const usedNewFinishCodes = new Map();
  const finishMerges = new Map(); // #5 复合色归并清单：token -> { token, code, mergedFrom, count }
  const recordMerge = (token, code, mergedFrom) => {
    const cur = finishMerges.get(token) || { token, code, mergedFrom, count: 0 };
    cur.count += 1;
    finishMerges.set(token, cur);
  };
  const variantWordsAll = new Map();
  const remarkStats = { duplicate: 0, substantive: 0 };
  const joinMissing = [];
  const joinMissingViaWall = [];
  const reviewReasons = new Map(); // reason -> count
  const styleBreakdown = { sheet1EmptyE: 0, wallOnly: 0, noJoin: 0, wallNew: 0 };
  const installSource = { prefix: 0, variant: 0, fallback: 0 };
  const rowsByJoinKey = new Map();
  const codeCount = new Map();

  const bump = (reason) => reviewReasons.set(reason, (reviewReasons.get(reason) || 0) + 1);

  for (const raw of main.products) {
    if (!raw.companyCode) {
      anomalies.push(`主表数据行 ${raw.sourceRow} 缺 company_code，跳过`);
      continue;
    }
    // 主表型号可能重号（如 LM.2003（表面安装拉手）出现两次，且两行数据不同）。
    // products.company_code 有 UNIQUE 约束 → 保留两行、给重复者加 `#n` 后缀（不丢信息，loud）。
    const joinKey = normalizeModelKey(raw.companyCode);
    const n = (codeCount.get(raw.companyCode) || 0) + 1;
    codeCount.set(raw.companyCode, n);
    let companyCode = raw.companyCode;
    if (n > 1) {
      companyCode = `${raw.companyCode}#${n}`;
      anomalies.push(`主表型号重号：${raw.companyCode}（数据行 ${raw.sourceRow}）第 ${n} 次出现 → 落库为 ${companyCode}（保留两行避免撞 UNIQUE，需人工确认）`);
    }
    if (!rowsByJoinKey.has(joinKey)) rowsByJoinKey.set(joinKey, []);
    rowsByJoinKey.get(joinKey).push(companyCode);

    const corrRow = corr.sheet1ByCode.get(joinKey);
    const wallRow = corr.wallByCode.get(joinKey);

    // sht_model：壁挂 sheet 优先（更权威，含 FI.0148–0172），否则对应表 F 列。
    let shtModel = wallRow?.shtModel || corrRow?.shtModel || null;
    if (wallRow?.shtModel && corrRow?.shtModel && wallRow.shtModel !== corrRow.shtModel) {
      anomalies.push(`${raw.companyCode} sht_model 两源不一致：对应表=${corrRow.shtModel} 壁挂=${wallRow.shtModel}，取壁挂`);
    }

    const categoryZh = corrRow?.category || wallRow?.category || '';
    const categoryCode = CATEGORY_CODE[categoryZh] ?? null;
    if (categoryZh && !categoryCode) anomalies.push(`${raw.companyCode} 未识别的类目中文：${JSON.stringify(categoryZh)}`);

    const styleCode = corrRow ? (STYLE_CODE[corrRow.styleIndex] ?? null) : null;

    const reasons = [];
    if (!corrRow && !wallRow) {
      joinMissing.push(raw.companyCode);
      reasons.push('join_missing');
      if (!styleCode) styleBreakdown.noJoin += 1;
    } else if (!corrRow && wallRow) {
      joinMissingViaWall.push(raw.companyCode);
      if (!styleCode) styleBreakdown.wallOnly += 1;
    } else if (!styleCode) {
      styleBreakdown.sheet1EmptyE += 1;
    }
    if (!categoryCode) reasons.push('category_missing');
    if (!styleCode) reasons.push('style_missing');

    const { cleanName, variantWords } = stripVariantWords(raw.rawName);
    if (variantWords.length) variantWordsAll.set(raw.companyCode, variantWords);
    const { zh, en } = splitNameZhEn(cleanName);
    if (!zh) reasons.push('name_empty');

    // 安装方式：三级优先（company_code 前缀 → 名称变体 → 回落 LM）。
    const install = inferInstallationMethod(raw.companyCode, variantWords);
    const installationMethod = install.value;
    installSource[install.source] += 1;

    // 材质（按 + 拆）
    const materialTokens = splitMultiValue(raw.rawMaterial, { splitPlus: true });
    const materials = [];
    for (const tok of materialTokens) {
      materialTokenCount.set(tok, (materialTokenCount.get(tok) || 0) + 1);
      const code = MATERIAL_CODE[tok];
      if (!code) {
        unmappedMaterials.set(tok, (unmappedMaterials.get(tok) || 0) + 1);
        if (!reasons.includes('material_unmapped')) reasons.push('material_unmapped');
        continue;
      }
      materials.push({ code, token: tok });
    }

    // 表面处理（按 / ； 、 换行 拆，+ 不拆）
    const finishTokens = splitMultiValue(raw.rawFinish, { splitPlus: false });
    const finishes = [];
    const usedCodes = new Set();
    for (const tok of finishTokens) {
      finishTokenCount.set(tok, (finishTokenCount.get(tok) || 0) + 1);
      const candidates = tok.includes('+') ? tok.split('+').map(normalizeText) : [tok];
      let code = null;
      let mergedFrom = null;
      for (const cand of candidates) {
        if (FINISH_ALIAS[cand]) { code = FINISH_ALIAS[cand]; mergedFrom = cand; break; }
      }
      if (code) {
        // #5：复合色（含 +）按第一个可命中分量归并 —— 显式登记归并规则，不静默合并。
        if (candidates.length > 1) recordMerge(tok, code, mergedFrom);
      } else {
        const primary = candidates[0];
        const def = NEW_FINISH_CODES[primary];
        if (def) {
          code = def.code;
          const rec = usedNewFinishCodes.get(def.code) || { ...def, tokens: new Set() };
          rec.tokens.add(tok);
          usedNewFinishCodes.set(def.code, rec);
          if (candidates.length > 1) recordMerge(tok, code, primary);
        } else {
          unmappedFinishes.set(tok, (unmappedFinishes.get(tok) || 0) + 1);
          if (!reasons.includes('finish_unmapped')) reasons.push('finish_unmapped');
          continue;
        }
      }
      if (usedCodes.has(code)) continue;
      usedCodes.add(code);
      finishes.push({ code, token: tok });
    }

    // 规格 → 变体
    const { variants: rawVariants, garbled } = parseSpec(raw.rawSize);
    if (garbled.length) {
      anomalies.push(`${raw.companyCode} 规格无法解析：${garbled.map((g) => JSON.stringify(g)).join(', ')}`);
      if (!reasons.includes('size_garbled')) reasons.push('size_garbled');
    }

    // 安全网：同一产品的变体 size_text 必须唯一（DB 有 uk_product_variants_product_size）。
    // parseSpec 已按「标签作用于整组」消歧，但源数据若真出现同组重复（如 `门板厚18/18`）→ 此处兜底去重，loud。
    const variants = [];
    const seenSizeText = new Set();
    for (const v of rawVariants) {
      const key = v.sizeText ?? '\u0000NULL';
      if (seenSizeText.has(key)) {
        anomalies.push(`${raw.companyCode} 变体 size_text 重复（${JSON.stringify(v.sizeText)}）→ 保留首个，丢弃重复项（避免撞 uk_product_variants_product_size）`);
        if (!reasons.includes('variant_dup_dropped')) reasons.push('variant_dup_dropped');
        continue;
      }
      seenSizeText.add(key);
      variants.push(v);
    }

    // 备注：分号后是否有补充信息；纯名称重复丢弃，实质段 → description(zh)
    let description = null;
    const remark = splitRemark(raw.rawRemark);
    if (remark.isDuplicate) remarkStats.duplicate += 1;
    else {
      remarkStats.substantive += 1;
      description = remark.substantive;
    }

    const needsReview = reasons.length > 0;
    if (needsReview) for (const rr of reasons) bump(rr);

    products.push({
      companyCode,
      shtModel,
      installationMethod,
      sourceRow: raw.sourceRow,
      zhName: zh,
      enName: en,
      variantWords,
      categoryCode,
      styleCode,
      materials,
      finishes,
      variants,
      description,
      needsReview,
      reasons,
      image: raw.image,
    });
  }

  // 归一型号冲突：同一基码对应主表多行（如 LM.2001 的「表面安装拉手」与「边拉手」），
  // 它们会共享对应表数据 —— 记入报告供人工确认（不静默合并）。
  for (const [joinKey, codes] of rowsByJoinKey) {
    if (codes.length > 1) {
      anomalies.push(`归一型号 ${joinKey} 对应主表多行：${codes.join(' / ')}（将共享同一份对应表数据，需人工确认）`);
    }
  }

  // 壁挂 sheet 中"主表没有"的新增型号（本轮预期 1 个：FI.0166）
  for (const [joinKey, wallRow] of corr.wallByCode) {
    if (rowsByJoinKey.has(joinKey)) continue; // 主表已有该型号（含带括注变体）
    const code = wallRow.rawCode;
    const categoryCode = CATEGORY_CODE[wallRow.category] ?? null;
    const reasons = ['wall_new', 'no_image', 'size_missing', 'material_missing', 'finish_missing'];
    if (!categoryCode) reasons.push('category_missing');
    reasons.push('style_missing');
    styleBreakdown.wallNew += 1;
    for (const rr of reasons) bump(rr);
    const wallInstall = inferInstallationMethod(code, []);
    installSource[wallInstall.source] += 1;
    products.push({
      companyCode: code,
      shtModel: wallRow.shtModel || null,
      installationMethod: wallInstall.value,
      sourceRow: null,
      zhName: code,
      enName: code,
      variantWords: [],
      categoryCode,
      styleCode: null,
      materials: [],
      finishes: [],
      variants: [{ sizeText: null, lengthMm: null, widthMm: null, heightMm: null, thicknessMm: null, needsReview: true }],
      description: null,
      needsReview: true,
      reasons,
      image: null,
    });
    anomalies.push(`壁挂 sheet 新增型号 ${code}（${wallRow.shtModel}）：无图/无规格/无材质/无表面处理，needs_review=1`);
  }

  return {
    products,
    anomalies,
    joinMissing,
    joinMissingViaWall,
    materialTokenCount,
    finishTokenCount,
    unmappedMaterials,
    unmappedFinishes,
    usedNewFinishCodes,
    finishMerges,
    variantWordsAll,
    remarkStats,
    reviewReasons,
    styleBreakdown,
    installSource,
  };
}

// ---------------------------------------------------------------------------
// V16 SQL 生成
// ---------------------------------------------------------------------------
function renderUnion(rows, columns) {
  const head = 'SELECT ' + columns.map((c) => `${c.render(rows[0])} AS \`${c.name}\``).join(', ');
  const rest = rows.slice(1).map((r) => '  UNION ALL SELECT ' + columns.map((c) => c.render(r)).join(', '));
  return [head, ...rest].join('\n    ');
}

function renderSql(model, { committed, imageUrls }) {
  const { products, usedNewFinishCodes } = model;
  const out = [];
  const now = new Date().toISOString();

  out.push('-- V16__import_2026_products.sql');
  out.push('-- 由 scripts/import-2026-products.mjs 生成（勿手改；重跑脚本覆盖）。');
  out.push(`-- 生成时间：${now}｜模式：${committed ? '--commit（图片已上传 OSS）' : '--dry-run（图片 URL 为占位，不可执行）'}`);
  out.push('--');
  out.push(`-- 目的：把 2026 产品数据（${products.length} 个产品）灌入 V13/V14 新建的表结构。`);
  out.push('-- 幂等：每条 INSERT...SELECT 均带 WHERE NOT EXISTS 守卫（过 scripts/check-migration-idempotency.mjs）。');
  out.push('-- 范围：products + product_translations(zh/en) + product_materials + product_finishes + product_variants + product_images。');
  if (!committed) {
    out.push('--');
    out.push('-- ⚠️⚠️ 本文件是 --dry-run 草稿：product_images 的 image_path 全部是');
    out.push(`--   ${PENDING_URL_PREFIX}/... 占位地址（不可解析）。`);
    out.push('--   **执行前必须**先设 KLEARVOY_IMPORT_TOKEN=<ADMIN JWT> 环境变量，再跑');
    out.push('--   `node scripts/import-2026-products.mjs --commit` 重新生成（不收 --token 参数）。');
  }
  out.push('');

  out.push('-- ============================================================');
  out.push('-- 0) products.series_id 放宽为可空（2026 数据无结构系列信息，保留 FK）');
  out.push('--    理由：结构系列（1条形/2条形…）只对拉手有意义，与风格系列正交；');
  out.push('--    2026 数据无结构系列 → 置 NULL，不新建「其他」系列、不塞兜底 id。');
  out.push('--    幂等：MODIFY COLUMN 为幂等 DDL（重复执行结果一致）。');
  out.push('-- ============================================================');
  out.push('ALTER TABLE `products` MODIFY COLUMN `series_id` bigint(20) DEFAULT NULL COMMENT \'系列ID（关联series表，可空）\';');
  out.push('');

  if (usedNewFinishCodes.size > 0) {
    out.push('-- ============================================================');
    out.push('-- 1) 表面处理字典补录（13 规范家族之外的源词，按主分量新建 code）');
    out.push('-- ============================================================');
    const defs = [...usedNewFinishCodes.values()].sort((a, b) => a.sort - b.sort);
    out.push('INSERT IGNORE INTO `surface_finishes` (`code`, `sort_order`, `version`) VALUES');
    out.push(defs.map((d) => `(${sqlStr(d.code)}, ${d.sort}, 0)`).join(',\n') + ';');
    out.push('');
    out.push('INSERT INTO `surface_finish_translations` (`finish_id`, `lang`, `name`, `review_status`, `created_at`)');
    out.push("SELECT f.`id`, v.`lang`, v.`name`, 'reviewed', NOW()");
    out.push('  FROM `surface_finishes` f');
    out.push('  JOIN (');
    const trRows = [];
    for (const d of defs) {
      trRows.push(`SELECT ${sqlStr(d.code)} AS code, 'zh' AS lang, ${sqlStr(d.zh)} AS name`);
      trRows.push(`SELECT ${sqlStr(d.code)} AS code, 'en' AS lang, ${sqlStr(d.en)} AS name`);
    }
    out.push('    ' + trRows.join('\n    UNION ALL '));
    out.push('  ) v ON v.`code` = f.`code`');
    out.push(' WHERE NOT EXISTS (SELECT 1 FROM `surface_finish_translations` t');
    out.push('                    WHERE t.`finish_id` = f.`id` AND t.`lang` = v.`lang`);');
    out.push('');
  }

  out.push('-- ============================================================');
  out.push('-- 1.5) 安装方式字典补录（源数据有「侧装/顶装」，既有字典 6 个 code 无对应 → 补 SM/TM）');
  out.push('-- ============================================================');
  out.push('INSERT IGNORE INTO `installation_methods` (`code`, `name`) VALUES');
  out.push(NEW_INSTALL_METHODS.map((d) => `(${sqlStr(d.code)}, ${sqlStr(d.zh)})`).join(',\n') + ';');
  out.push('');
  out.push('INSERT INTO `installation_method_translations` (`installation_method_id`, `lang`, `name`, `review_status`, `created_at`)');
  out.push("SELECT im.`id`, v.`lang`, v.`name`, 'reviewed', NOW()");
  out.push('  FROM `installation_methods` im');
  out.push('  JOIN (');
  const imRows = [];
  for (const d of NEW_INSTALL_METHODS) {
    imRows.push(`SELECT ${sqlStr(d.code)} AS code, 'zh' AS lang, ${sqlStr(d.zh)} AS name`);
    imRows.push(`SELECT ${sqlStr(d.code)} AS code, 'en' AS lang, ${sqlStr(d.en)} AS name`);
  }
  out.push('    ' + imRows.join('\n    UNION ALL '));
  out.push('  ) v ON v.`code` = im.`code`');
  out.push(' WHERE NOT EXISTS (SELECT 1 FROM `installation_method_translations` t');
  out.push('                    WHERE t.`installation_method_id` = im.`id` AND t.`lang` = v.`lang`);');
  out.push('');

  out.push('-- ============================================================');
  out.push(`-- 2) 产品主表（${products.length} 行）`);
  out.push('--    · installation_method：三级优先（company_code 前缀 LM/LQ/LJ/LT → 名称变体 侧装=SM/顶装=TM → 回落 LM）');
  out.push('--    · material 遗留兼容列取首个材质 code（空串表示源数据缺失）');
  out.push('--    · series_id 置 NULL（2026 数据无结构系列，见第 0 节）');
  out.push('-- ============================================================');
  out.push('INSERT INTO `products`');
  out.push('  (`company_code`, `sht_model`, `installation_method`, `material`, `series_id`,');
  out.push('   `category_id`, `style_id`, `subtype`, `status`, `creator`, `remark`, `needs_review`, `created_at`)');
  out.push("SELECT v.`company_code`, v.`sht_model`, v.`installation_method`, v.`material`, NULL,");
  out.push("       c.`id`, s.`id`, NULL, '正常', 'import-2026', NULL, v.`needs_review`, NOW()");
  out.push('  FROM (');
  out.push('    ' + renderUnion(products, [
    { name: 'company_code', render: (p) => sqlStr(p.companyCode) },
    { name: 'sht_model', render: (p) => sqlStr(p.shtModel) },
    { name: 'installation_method', render: (p) => sqlStr(p.installationMethod) },
    { name: 'material', render: (p) => sqlStr(p.materials[0]?.code ?? '') },
    { name: 'category_code', render: (p) => sqlStr(p.categoryCode) },
    { name: 'style_code', render: (p) => sqlStr(p.styleCode) },
    { name: 'needs_review', render: (p) => (p.needsReview ? 1 : 0) },
  ]));
  out.push('  ) v');
  out.push('  LEFT JOIN `product_categories` c ON c.`code` = v.`category_code`');
  out.push('  LEFT JOIN `product_styles`     s ON s.`code` = v.`style_code`');
  out.push(' WHERE NOT EXISTS (SELECT 1 FROM `products` p WHERE p.`company_code` = v.`company_code`);');
  out.push('');

  for (const lang of ['zh', 'en']) {
    out.push('-- ============================================================');
    out.push(`-- 3) 产品名称/描述（${lang}）`);
    out.push('-- ============================================================');
    out.push('INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)');
    out.push(`SELECT p.\`id\`, '${lang}', v.\`name\`, v.\`description\`, 'reviewed', NOW()`);
    out.push('  FROM (');
    out.push('    ' + renderUnion(products, [
      { name: 'company_code', render: (p) => sqlStr(p.companyCode) },
      { name: 'name', render: (p) => sqlStr(lang === 'zh' ? p.zhName : p.enName) },
      { name: 'description', render: (p) => (lang === 'zh' ? sqlStr(p.description) : 'NULL') },
    ]));
    out.push('  ) v');
    out.push('  JOIN `products` p ON p.`company_code` = v.`company_code`');
    out.push(` WHERE NOT EXISTS (SELECT 1 FROM \`product_translations\` t WHERE t.\`product_id\` = p.\`id\` AND t.\`lang\` = '${lang}');`);
    out.push('');
  }

  const matRows = [];
  for (const p of products) p.materials.forEach((m, i) => matRows.push({ code: p.companyCode, materialCode: m.code, sort: i, token: m.token }));
  if (matRows.length) {
    out.push('-- ============================================================');
    out.push('-- 4) 产品 ↔ 材质 多对多');
    out.push('-- ============================================================');
    out.push('INSERT INTO `product_materials` (`product_id`, `material_id`, `sort_order`, `source_token`)');
    out.push('SELECT p.`id`, m.`id`, v.`sort_order`, v.`source_token`');
    out.push('  FROM (');
    out.push('    ' + renderUnion(matRows, [
      { name: 'company_code', render: (r) => sqlStr(r.code) },
      { name: 'material_code', render: (r) => sqlStr(r.materialCode) },
      { name: 'sort_order', render: (r) => String(r.sort) },
      { name: 'source_token', render: (r) => sqlStr(r.token) },
    ]));
    out.push('  ) v');
    out.push('  JOIN `products`  p ON p.`company_code` = v.`company_code`');
    out.push('  JOIN `materials` m ON m.`code` = v.`material_code`');
    out.push(' WHERE NOT EXISTS (SELECT 1 FROM `product_materials` pm');
    out.push('                    WHERE pm.`product_id` = p.`id` AND pm.`material_id` = m.`id`);');
    out.push('');
  }

  const finRows = [];
  for (const p of products) p.finishes.forEach((f, i) => finRows.push({ code: p.companyCode, finishCode: f.code, sort: i, token: f.token }));
  if (finRows.length) {
    out.push('-- ============================================================');
    out.push('-- 5) 产品 ↔ 表面处理 多对多（source_token 记源词原词，含复合色原文）');
    out.push('-- ============================================================');
    out.push('INSERT INTO `product_finishes` (`product_id`, `finish_id`, `sort_order`, `source_token`)');
    out.push('SELECT p.`id`, f.`id`, v.`sort_order`, v.`source_token`');
    out.push('  FROM (');
    out.push('    ' + renderUnion(finRows, [
      { name: 'company_code', render: (r) => sqlStr(r.code) },
      { name: 'finish_code', render: (r) => sqlStr(r.finishCode) },
      { name: 'sort_order', render: (r) => String(r.sort) },
      { name: 'source_token', render: (r) => sqlStr(r.token) },
    ]));
    out.push('  ) v');
    out.push('  JOIN `products`        p ON p.`company_code` = v.`company_code`');
    out.push('  JOIN `surface_finishes` f ON f.`code` = v.`finish_code`');
    out.push(' WHERE NOT EXISTS (SELECT 1 FROM `product_finishes` pf');
    out.push('                    WHERE pf.`product_id` = p.`id` AND pf.`finish_id` = f.`id`);');
    out.push('');
  }

  // 变体行：随产品带上两个字段（此前漏传，导致 D-2/D-3 两个导入缺陷）：
  //   · installMethod：源数据无逐变体安装方式 → 沿用该产品三级推断出的 installationMethod
  //     （否则变体的 install_method_code 恒为 NULL，「安装方式」筛选维度整条失效）；
  //   · isDefault：源数据无显式默认标记 → 每个产品的**第一个**变体（i===0）为默认
  //     （含「无规格分化 → 单个 size_text=NULL 变体」的兜底分支，它天然 i===0）。
  const varRows = [];
  for (const p of products) {
    p.variants.forEach((v, i) =>
      varRows.push({
        code: p.companyCode,
        ...v,
        sort: i,
        installMethod: p.installationMethod,
        isDefault: v.isDefault ?? i === 0,
      }),
    );
  }
  out.push('-- ============================================================');
  out.push('-- 6) 产品变体（规格；无规格分化的产品 = 1 个 is_default 变体，size_text 为 NULL）');
  out.push('-- ============================================================');
  out.push('INSERT INTO `product_variants`');
  out.push('  (`product_id`, `variant_code`, `size_text`, `length_mm`, `width_mm`, `height_mm`, `thickness_mm`,');
  out.push('   `install_method_code`, `is_default`, `needs_review`, `sort_order`, `version`, `created_at`)');
  out.push('SELECT p.`id`, NULL, v.`size_text`, v.`length_mm`, v.`width_mm`, v.`height_mm`, v.`thickness_mm`,');
  out.push('       v.`install_method_code`, v.`is_default`, v.`needs_review`, v.`sort_order`, 0, NOW()');
  out.push('  FROM (');
  out.push('    ' + renderUnion(varRows, [
    { name: 'company_code', render: (r) => sqlStr(r.code) },
    { name: 'size_text', render: (r) => sqlStr(r.sizeText) },
    { name: 'length_mm', render: (r) => sqlNum(r.lengthMm) },
    { name: 'width_mm', render: (r) => sqlNum(r.widthMm) },
    { name: 'height_mm', render: (r) => sqlNum(r.heightMm) },
    { name: 'thickness_mm', render: (r) => sqlNum(r.thicknessMm) },
    { name: 'install_method_code', render: (r) => sqlStr(r.installMethod) },
    { name: 'is_default', render: (r) => (r.isDefault ? 1 : 0) },
    { name: 'needs_review', render: (r) => (r.needsReview ? 1 : 0) },
    { name: 'sort_order', render: (r) => String(r.sort) },
  ]));
  out.push('  ) v');
  out.push('  JOIN `products` p ON p.`company_code` = v.`company_code`');
  out.push(' WHERE NOT EXISTS (SELECT 1 FROM `product_variants` pv');
  out.push('                    WHERE pv.`product_id` = p.`id` AND pv.`size_text` <=> v.`size_text`);');
  out.push('');

  const imgRows = [];
  for (const p of products) {
    if (!p.image) continue;
    const url = committed ? imageUrls.get(p.companyCode) : `${PENDING_URL_PREFIX}/${p.companyCode}/${p.sourceRow}.jpeg`;
    if (!url) continue;
    imgRows.push({ code: p.companyCode, url, alt: p.zhName, row: p.sourceRow });
  }
  out.push('-- ============================================================');
  out.push('-- 7) 产品图片（SPU 级；is_cover=1，source_row 溯源）');
  out.push('-- ============================================================');
  out.push('INSERT INTO `product_images` (`product_id`, `image_path`, `alt_text`, `is_cover`, `sort_order`, `source_row`, `variant_id`, `created_at`)');
  out.push('SELECT p.`id`, v.`image_path`, v.`alt_text`, 1, 0, v.`source_row`, NULL, NOW()');
  out.push('  FROM (');
  out.push('    ' + renderUnion(imgRows, [
    { name: 'company_code', render: (r) => sqlStr(r.code) },
    { name: 'image_path', render: (r) => sqlStr(r.url) },
    { name: 'alt_text', render: (r) => sqlStr(r.alt) },
    { name: 'source_row', render: (r) => String(r.row) },
  ]));
  out.push('  ) v');
  out.push('  JOIN `products` p ON p.`company_code` = v.`company_code`');
  out.push(' WHERE NOT EXISTS (SELECT 1 FROM `product_images` pi');
  out.push('                    WHERE pi.`product_id` = p.`id` AND pi.`image_path` = v.`image_path`);');
  out.push('');

  out.push('-- 回滚：本迁移为追加导入（insert-only）+ 一处可空放宽。回滚需先删关系与译文，再删产品，例如：');
  out.push("--   DELETE FROM product_images WHERE product_id IN (SELECT id FROM products WHERE creator='import-2026');");
  out.push('--   （product_translations/product_materials/product_finishes/product_variants 有 ON DELETE CASCADE，随产品删除）');
  out.push("--   DELETE FROM products WHERE creator='import-2026';");
  out.push('-- 注意：新建的 surface_finishes code（见第 1 节）回滚时按需 DELETE；series_id 可空放宽一般无需回滚。');
  out.push('');

  return out.join('\n');
}

// ---------------------------------------------------------------------------
// V18：真实图片 URL 的**向前修复**迁移（仅 --commit）
// ---------------------------------------------------------------------------
/**
 * 生成 `V18__fix_2026_image_paths.sql`：把库里仍是占位地址的 `product_images.image_path`
 * UPDATE 成真实 OSS URL。
 *
 * ## 为什么是"新增迁移"而不是重写 V16
 *
 * V16 已被本地库执行（`flyway_schema_history` version=16 success=1）。重写 V16 → 其 checksum
 * 与库里记录不符 → 所有已迁移的库 Flyway 校验失败、后端起不来。所以 V16 **冻结不动**，
 * 真实 URL 由这条新增迁移**向前修复**。
 *
 * ## 幂等
 *
 * `WHERE` 只命中 `image_path` 仍以占位前缀开头的行；重复执行不再改动（过
 * `scripts/check-migration-idempotency.mjs`——它只盯 `INSERT ... SELECT`，UPDATE 不在其列，
 * 但幂等仍是本迁移的硬要求：半途失败后要能原地续跑）。
 *
 * @param {object} model      buildProducts 产出的模型
 * @param {Map<string,string>} imageUrls 型号 → 真实 fileUrl（来自 uploadImages）
 */
function renderImageFixup(model, { imageUrls }) {
  const { products } = model;
  const out = [];
  const now = new Date().toISOString();
  out.push('-- V18__fix_2026_image_paths.sql');
  out.push('-- 由 scripts/import-2026-products.mjs --commit 生成（勿手改；重跑脚本覆盖）。');
  out.push(`-- 生成时间：${now}｜模式：--commit（图片已上传 OSS）`);
  out.push('--');
  out.push('-- 背景：V16__import_2026_products.sql 是生成器的 --dry-run 草稿被误执行进库，');
  out.push(`--   product_images.image_path 落的是占位地址 ${PENDING_URL_PREFIX}/...（前端 100% 裂图）。`);
  out.push('-- 为什么是新增迁移而不是改 V16：V16 已被已迁移的库执行，重写它 → checksum 失配 →');
  out.push('--   Flyway 校验失败 → 后端起不来。故 V16 冻结，真实 URL 由本迁移向前修复。');
  out.push('-- 做法：把仍是占位地址的行 UPDATE 成真实 OSS URL（一型号一条；导入时每产品 1 张封面图）。');
  out.push('-- 幂等：WHERE 只命中 image_path 仍以占位前缀开头的行；重复执行不再改动。');
  out.push('');
  let count = 0;
  for (const p of products) {
    if (!p.image) continue;
    const url = imageUrls.get(p.companyCode);
    if (!url) continue;
    count += 1;
    out.push('UPDATE `product_images` pi');
    out.push('  JOIN `products` p ON p.`id` = pi.`product_id`');
    out.push(`   SET pi.\`image_path\` = ${sqlStr(url)}`);
    out.push(` WHERE p.\`company_code\` = ${sqlStr(p.companyCode)}`);
    out.push(`   AND pi.\`image_path\` LIKE ${sqlStr(`${PENDING_URL_PREFIX}/%`)};`);
    out.push('');
  }
  out.push(`-- 共 ${count} 条产品图 URL 向前修复。`);
  out.push('');
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// 报告生成
// ---------------------------------------------------------------------------
function renderImportReport(model, main, corr, opts) {
  const {
    products, anomalies, joinMissing, unmappedMaterials, unmappedFinishes,
    usedNewFinishCodes, finishMerges, variantWordsAll, remarkStats, reviewReasons, installSource,
  } = model;
  const withImage = products.filter((p) => p.image).length;
  const needReview = products.filter((p) => p.needsReview).length;
  const styleMissing = products.filter((p) => !p.styleCode).length;
  const catMissing = products.filter((p) => !p.categoryCode).length;
  const L = [];
  L.push('# 2026 产品数据导入报告');
  L.push('');
  L.push(`> 生成：scripts/import-2026-products.mjs（模式：${opts.committed ? '--commit' : '--dry-run'}）`);
  L.push('> 源：`docx/KLEARVOY_2026产品数据表.xlsx` + `docs/handbook/尚宏堂&克莱 目录型号对应 V2.xlsx`');
  L.push('');
  L.push('## 1. 总量核对');
  L.push('');
  L.push('| 指标 | 数值 | 期望 |');
  L.push('|---|---|---|');
  L.push(`| 导入产品数 | ${products.length} | 209（主表 208 + 壁挂新增 1） |`);
  L.push(`| 主表数据行 | ${main.products.length} | 208 |`);
  L.push(`| 图片锚定数 | ${main.anchorCount} | 208 |`);
  L.push(`| 媒体文件数 | ${main.mediaCount} | 208 |`);
  L.push(`| 成功锚定图片的产品 | ${withImage} | 208（FI.0166 无图） |`);
  L.push(`| needs_review 产品 | ${needReview}（${((needReview / products.length) * 100).toFixed(1)}%） | — |`);
  L.push(`| 类目缺失 | ${catMissing} | 6（FI.0173–FI.0178） |`);
  L.push(`| 风格系列缺失（对应表 E 列为空，**源行级**） | ${corr.styleEmptyRows} | 62 |`);
  L.push(`| 风格系列缺失（**产品级**，含壁挂-only/无 join/壁挂新增） | ${styleMissing} | 见 §3.2 |`);
  L.push(`| 备注：实质信息（保留） | ${remarkStats.substantive} | 107 |`);
  L.push(`| 备注：名称重复（丢弃） | ${remarkStats.duplicate} | 101 |`);
  L.push('');

  L.push('## 2. 异常清单（loud）');
  L.push('');
  if (anomalies.length === 0) L.push('（无结构性异常）');
  else for (const a of anomalies) L.push(`- ${a}`);
  L.push('');
  if (main.problems.length) {
    L.push('### 2.1 主表读取异常');
    L.push('');
    for (const p of main.problems) L.push(`- ${p}`);
    L.push('');
  }
  if (corr.problems.length) {
    L.push('### 2.2 对应表读取异常');
    L.push('');
    for (const p of corr.problems) L.push(`- ${p}`);
    L.push('');
  }

  L.push('## 3. join 情况');
  L.push('');
  L.push(`- 主表有、两源均无（真缺失）：${joinMissing.length} 个 → ${joinMissing.join(', ') || '（无）'}`);
  L.push(`- 主表有、仅壁挂 sheet 有（补 sht_model/类目）：${model.joinMissingViaWall.length} 个`);
  L.push('');
  if (corr.multiModelRows.length) {
    L.push('### 3.1 对应表「一格多型号」已拆分（按换行 + 位置对齐尚宏堂型号）');
    L.push('');
    for (const m of corr.multiModelRows) {
      L.push(`- r${m.rowNum}：${m.count} 个 → ${JSON.stringify(m.rawCodes)}（尚宏堂型号 ${JSON.stringify(m.rawShts)}）`);
    }
    L.push('');
  }

  const sb = model.styleBreakdown;
  L.push('### 3.2 风格系列缺失拆解（源行级 62 → 产品级 ' + styleMissing + '）');
  L.push('');
  L.push('| 来源 | 产品数 | 说明 |');
  L.push('|---|---|---|');
  L.push(`| 对应表 E 列为空（可 join） | ${sb.sheet1EmptyE} | 源行 62 行，其中 r116–r118 三行「一格多型号」展开为 8 个产品（62 − 3 + 8 = ${sb.sheet1EmptyE}） |`);
  L.push(`| 仅壁挂 sheet 有（无风格列） | ${sb.wallOnly} | FI.0148–FI.0172 |`);
  L.push(`| 两源均无 join | ${sb.noJoin} | FI.0173–FI.0178 |`);
  L.push(`| 壁挂新增型号 | ${sb.wallNew} | FI.0166 |`);
  L.push(`| **合计** | ${styleMissing} | |`);
  L.push('');

  L.push('## 4. 材质：未识别源词（需人工确认）');
  L.push('');
  if (unmappedMaterials.size === 0) L.push('（无）');
  else for (const [k, v] of unmappedMaterials) L.push(`- ${JSON.stringify(k)} × ${v}`);
  L.push('');

  L.push('## 5. 表面处理');
  L.push('');
  L.push('### 5.1 命中 13 规范家族');
  L.push('');
  L.push('见 material-code-mapping.md 的「表面处理」段。');
  L.push('');
  L.push('### 5.2 复合色（含 `+`）归并规则与清单（**保留 source_token 原词，不丢信息**）');
  L.push('');
  L.push('规则：源词含 `+`（双色/多色）时，**按第一个可命中 13 家族的分量**归入该家族 code；');
  L.push('原文（含 `+`）完整写入 `product_finishes.source_token` 供人工复核。归并清单：');
  L.push('');
  if (finishMerges.size === 0) L.push('（无）');
  else {
    L.push('| 源词（原词） | 归入 code | 命中分量 | 出现产品数 |');
    L.push('|---|---|---|---|');
    for (const m of [...finishMerges.values()].sort((a, b) => b.count - a.count)) L.push(`| ${m.token} | \`${m.code}\` | ${m.mergedFrom} | ${m.count} |`);
  }
  L.push('');
  L.push('### 5.3 未命中家族 → 已新建 code（不丢信息，产品标 needs_review）');
  L.push('');
  if (usedNewFinishCodes.size === 0) L.push('（无）');
  else for (const d of usedNewFinishCodes.values()) L.push(`- ${JSON.stringify([...d.tokens])} → 新建 code \`${d.code}\`（zh=${d.zh}）`);
  L.push('');
  if (unmappedFinishes.size) {
    L.push('### 5.4 完全无法映射（已跳过该表面处理，产品标 needs_review）');
    L.push('');
    for (const [k, v] of unmappedFinishes) L.push(`- ${JSON.stringify(k)} × ${v}`);
    L.push('');
  }

  L.push('## 6. 名称变体词（已从名称剥离）');
  L.push('');
  if (variantWordsAll.size === 0) L.push('（无）');
  else for (const [code, words] of variantWordsAll) L.push(`- ${code}: ${words.join(' / ')}`);
  L.push('');

  L.push('## 7. needs_review 比例与原因分布');
  L.push('');
  L.push(`- 待复核产品：**${needReview} / ${products.length}（${((needReview / products.length) * 100).toFixed(1)}%）**`);
  L.push('- 原因分布（一个产品可命中多个原因，故合计 ≥ 产品数）：');
  L.push('');
  L.push('| 原因 | 含义 | 产品数 |');
  L.push('|---|---|---|');
  const REASON_DESC = {
    join_missing: '主表型号在两源（对应表 Sheet1 + 壁挂 sheet）均找不到',
    category_missing: '类目缺失（对应表 A 列为空或未识别）',
    style_missing: '风格系列缺失（对应表 E 列为空；壁挂/无 join 行天然缺失）',
    size_garbled: '规格有数字但无法解析为尺寸',
    material_unmapped: '材质源词无对应 code',
    finish_unmapped: '表面处理源词无对应 code',
    name_empty: '名称为空',
    wall_new: '壁挂 sheet 新增型号（主表无，本轮新增 1 个）',
    no_image: '无图片（FI.0166）',
    size_missing: '源数据无规格',
    material_missing: '源数据无材质',
    finish_missing: '源数据无表面处理',
  };
  for (const [reason, count] of [...reviewReasons.entries()].sort((a, b) => b[1] - a[1])) {
    L.push(`| ${reason} | ${REASON_DESC[reason] ?? ''} | ${count} |`);
  }
  L.push('');
  L.push(`> 说明：修完 join 补齐（一格多型号拆分 + 壁挂 sheet 补 sht_model/类目）后，`);
  L.push(`> needs_review 从"两源都找不到"的 ${joinMissing.length} 行 + 风格缺失 ${styleMissing} 行等大幅收敛。`);
  L.push('');

  L.push('## 8. 安装方式（installation_method）来源分布');
  L.push('');
  L.push('源数据**无安装方式列** → 三级优先推断，取值一律落字典 code（不写裸中文，前端才能 code→name 映射）：');
  L.push('');
  L.push('1. company_code 前缀命中字典（`LM.`/`LQ.`/`LJ.`/`LT.` → `LM`/`LQ`/`LJ`/`LT`）；');
  L.push('2. 名称变体（`（侧装）`→`SM`、`（顶装）`→`TM`；`SM`/`TM` 为本轮**新增字典 code**，见 V16 §1.5）；');
  L.push('3. 都推断不出 → 回落 `LM`（螺钉安装，通用默认）。');
  L.push('');
  L.push('| 来源 | 产品数 | 说明 |');
  L.push('|---|---|---|');
  L.push(`| ① company_code 前缀命中字典 | ${installSource.prefix} | LM./LQ./LJ./LT. |`);
  L.push(`| ② 名称变体 | ${installSource.variant} | （侧装）→SM /（顶装）→TM |`);
  L.push(`| ③ 回落 LM | ${installSource.fallback} | FI./WA./LG./LH./KI. 等前缀无对应、且名称无安装语义 |`);
  L.push(`| **合计** | ${products.length} | |`);
  L.push('');
  L.push('> ⚠️ 「回落」= 源数据**确无**安装方式信息（非解析失败），置通用默认 `LM`；如需精确区分请业务补充源列。');
  L.push('');

  L.push('## 9. 待确认事项（设计缺口）');
  L.push('');
  L.push('1. **series_id 放宽为可空**：2026 数据无结构系列信息，V16 头部 `ALTER TABLE products MODIFY COLUMN series_id bigint(20) DEFAULT NULL`（保留 FK），产品 series_id 一律 NULL；不新建「其他」系列。');
  L.push('2. **installation_method 取值**：源数据无安装方式列，已按**三级优先**推断（company_code 前缀 → 名称变体 → 回落 `LM`），取值一律落字典 code；来源分布见 §8。`SM`/`TM` 为本轮新增字典 code（V16 §1.5 补录），非既有 6 code。');
  L.push('3. **图片落点**：本设计取 OSS（经 /api/files/upload）。--dry-run 下 image_path 为占位地址，执行前须 --commit。');
  L.push('4. **复合色归并**：见 §5.2；source_token 保留原词，归并规则已显式列出。');
  L.push('5. **FI.0166**（壁挂 sheet 新增，尚宏堂 Q-139）：无图/无规格/无材质/无表面处理，needs_review=1，待运营补全。');
  L.push('');
  return L.join('\n');
}

function renderMaterialMapping(model) {
  const L = [];
  L.push('# 材质 & 表面处理「源词 → 字典 code」映射');
  L.push('');
  L.push('> 由 scripts/import-2026-products.mjs 生成。供人工复核：**默认 1:1，不合并同义词**（loud 优于 silent）。');
  L.push('');
  L.push('## 1. 材质（materials.code）');
  L.push('');
  L.push('| 源词 | 出现次数 | code | 说明 |');
  L.push('|---|---|---|---|');
  for (const [token, count] of [...model.materialTokenCount.entries()].sort((a, b) => b[1] - a[1])) {
    const code = MATERIAL_CODE[token];
    L.push(`| ${token} | ${count} | ${code ?? '**未映射**'} | ${code ? '已映射' : '需人工补 code'} |`);
  }
  L.push('');
  L.push('## 2. 表面处理（surface_finishes.code）');
  L.push('');
  L.push('| 源词 | 出现次数 | 归入 code | 说明 |');
  L.push('|---|---|---|---|');
  for (const [token, count] of [...model.finishTokenCount.entries()].sort((a, b) => b[1] - a[1])) {
    const candidates = token.includes('+') ? token.split('+') : [token];
    let code = null;
    for (const c of candidates) if (FINISH_ALIAS[c]) { code = FINISH_ALIAS[c]; break; }
    let note = token.includes('+') ? '复合色，按主色归类' : '';
    if (!code) {
      const def = NEW_FINISH_CODES[candidates[0]];
      code = def ? `${def.code}（新建）` : '**未映射**';
      note = '新建 code，产品标 needs_review';
    }
    L.push(`| ${token} | ${count} | ${code} | ${note} |`);
  }
  L.push('');
  return L.join('\n');
}

function renderContactSheet(model, main) {
  const mediaByName = new Map(main.media.map((m) => [m.name, m.bytes]));
  const L = [];
  L.push('<!doctype html>');
  L.push('<html lang="zh"><head><meta charset="utf-8"><title>2026 导入图文对照表</title>');
  L.push('<style>body{font-family:system-ui,sans-serif;margin:16px}h1{font-size:18px}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px;font-size:13px;vertical-align:middle}img{height:72px;display:block}tr:nth-child(even){background:#fafafa}</style>');
  L.push('</head><body>');
  L.push('<h1>2026 产品导入 · 图文对照表（行号｜型号｜缩略图）</h1>');
  L.push(`<p>共 ${model.products.length} 个产品，${model.products.filter((p) => p.image).length} 张图。供人工抽样校验图文一致（R9）。</p>`);
  L.push('<table><thead><tr><th>源行</th><th>company_code</th><th>sht_model</th><th>名称</th><th>缩略图</th></tr></thead><tbody>');
  for (const p of model.products) {
    const bytes = p.image ? mediaByName.get(p.image.mediaPath) : null;
    const src = bytes ? `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}` : '';
    L.push('<tr>');
    L.push(`<td>${p.sourceRow ?? ''}</td>`);
    L.push(`<td>${p.companyCode}</td>`);
    L.push(`<td>${p.shtModel ?? ''}</td>`);
    L.push(`<td>${p.zhName}</td>`);
    L.push(`<td>${src ? `<img src="${src}" alt="${p.companyCode}">` : '（无图）'}</td>`);
    L.push('</tr>');
  }
  L.push('</tbody></table></body></html>');
  return L.join('\n');
}

// ---------------------------------------------------------------------------
// 图片上传（仅 --commit）
// ---------------------------------------------------------------------------
async function uploadImages(model, main, { apiBase, token }) {
  const mediaByName = new Map(main.media.map((m) => [m.name, m.bytes]));
  const urls = new Map();
  let done = 0;
  // 遍历**模型产品**（而非主表原始行）：模型里重号型号已加 `#n` 后缀（见 buildProducts），
  // 这样 imageUrls 的键与 renderImageFixup 里 `model.products` 的 companyCode 一一对应。
  // 若改用主表原始行，两行同基码会共用同一个键 → 后一次上传覆盖前一次 → 前一张图丢失、
  // 且带 `#n` 的产品在 renderImageFixup 里查不到 URL（本仓真实踩过：LM.2003（表面安装拉手））。
  for (const p of model.products) {
    if (!p.image) continue;
    const bytes = mediaByName.get(p.image.mediaPath);
    if (!bytes) {
      warn(`✗ ${p.companyCode} 缺媒体字节，跳过上传`);
      continue;
    }
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: 'image/jpeg' }), `${p.companyCode}.jpeg`);
    form.append('businessType', 'products');
    form.append('businessId', p.companyCode);
    // 这里**曾经**还 append 过 `uploaderName: 'import-2026'`，想给这批图留个来源标记。
    // 后端已不再接受该参数：FileController 从 SecurityContextHolder 取当前登录者
    // （见 com.klearvoy.controller.FileController#currentUploader），请求里的
    // uploaderId/uploaderName 一律被忽略。留着它只会让人误以为能覆盖留痕，
    // 故删除。这批图的 uploader 记为执行导入的那个管理员账号。
    const res = await fetch(`${apiBase}/api/files/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!res.ok) throw new Error(`上传 ${p.companyCode} 失败：HTTP ${res.status} ${await res.text()}`);
    const json = await res.json();
    const fileUrl = json?.data?.fileUrl;
    if (!fileUrl) throw new Error(`上传 ${p.companyCode} 响应缺 fileUrl：${JSON.stringify(json)}`);
    urls.set(p.companyCode, fileUrl);
    done += 1;
    if (done % 20 === 0) log(`  已上传 ${done} 张…`);
  }
  log(`图片上传完成：${done} 张`);
  return urls;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = { dryRun: true, committed: false, apiBase: 'http://localhost:8080', token: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') { opts.dryRun = true; opts.committed = false; }
    else if (a === '--commit') { opts.dryRun = false; opts.committed = true; }
    else if (a === '--api-base') opts.apiBase = argv[++i];
    else if (a.startsWith('--api-base=')) opts.apiBase = a.slice('--api-base='.length);
    else if (a === '--token' || a.startsWith('--token=')) {
      // 刻意**拒绝**从命令行收 token，而不是"支持但劝退"。
      //
      // 命令行参数会同时留在两个地方：shell 历史（~/.bash_history、PSReadLine
      // 的 ConsoleHost_history.txt）与进程表（`ps aux` / 任务管理器，同机任何用户
      // 都能看到）。这是一枚 ADMIN JWT——等于把管理员权限交给同机所有人，且事后
      // 很难发现。环境变量只进当前进程的环境块，不进这两处。
      console.error(
        [
          '✗ 不再支持 --token：命令行参数会留在 shell 历史与进程表里，',
          '  等于把 ADMIN JWT 公开。请改用环境变量：',
          '',
          '    KLEARVOY_IMPORT_TOKEN=<ADMIN JWT> node scripts/import-2026-products.mjs --commit',
          '',
          '  PowerShell：$env:KLEARVOY_IMPORT_TOKEN = "<ADMIN JWT>"（用完关掉该窗口，别写进 profile）',
        ].join('\n'),
      );
      process.exit(1);
    }
    else if (a === '-h' || a === '--help') {
      console.log('用法：node scripts/import-2026-products.mjs [--dry-run（默认）| --commit] [--api-base=http://localhost:8080]');
      console.log('  --commit 需要环境变量 KLEARVOY_IMPORT_TOKEN=<ADMIN JWT>（不接受命令行传 token，理由见源码注释）。');
      process.exit(0);
    } else { console.error(`未知参数：${a}`); process.exit(1); }
  }
  return opts;
}

/**
 * 取本次导入用的 ADMIN JWT。
 *
 * <p>只从环境变量 `KLEARVOY_IMPORT_TOKEN` 读（理由见 parseArgs 里那段注释：
 * 命令行会进 shell 历史与进程表）。读到后 `trim()`——PowerShell 里
 * `$env:X = "..."` 一般不带空格，但从文件/管道读时很容易带换行，
 * 而 JWT 里多一个 `\n` 会让后端判成无效 token，报错又完全不指向这里。
 */
function resolveToken() {
  const raw = process.env.KLEARVOY_IMPORT_TOKEN;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  for (const f of [MAIN_XLSX, CORR_XLSX]) {
    try { statSync(f); } catch { console.error(`✗ 源文件不存在：${f}`); process.exit(1); }
  }
  if (opts.committed) {
    opts.token = resolveToken();
    if (!opts.token) {
      console.error(
        [
          '✗ --commit 需要环境变量 KLEARVOY_IMPORT_TOKEN=<ADMIN JWT>',
          '',
          '  PowerShell：$env:KLEARVOY_IMPORT_TOKEN = "<ADMIN JWT>"',
          '  bash：      KLEARVOY_IMPORT_TOKEN=<ADMIN JWT> node scripts/import-2026-products.mjs --commit',
          '',
          '  （不接受 --token 命令行参数：会留在 shell 历史与进程表里。）',
        ].join('\n'),
      );
      process.exit(1);
    }
  }

  log(`▶ 模式：${opts.committed ? '--commit' : '--dry-run'}`);
  log('  读主数据表…');
  const mainWb = readMainProducts();
  log(`  主表 ${mainWb.products.length} 行，图片锚定 ${mainWb.anchorCount}，媒体 ${mainWb.mediaCount}`);
  log('  读对应表…');
  const corr = readCorrespondence();
  log(`  对应表 Sheet1 ${corr.sheet1ByCode.size} 行，壁挂 ${corr.wallByCode.size} 行`);

  const model = buildProducts(mainWb, corr);
  log(`  组装产品 ${model.products.length} 个（含壁挂新增）`);

  let imageUrls = new Map();
  if (opts.committed) {
    log('  上传图片到 OSS（经后端 /api/files/upload）…');
    imageUrls = await uploadImages(model, mainWb, opts);
  }

  // --commit：产出 V18 向前修复迁移（**不重写 V16**）；--dry-run：V16 草稿落 gitignore 的 tmp。
  // 两条路径都**不碰**仓库里的 V16__import_2026_products.sql（已执行，改了会 checksum 失配、后端起不来）。
  const sqlOut = opts.committed
    ? { path: OUT_V18, content: renderImageFixup(model, { imageUrls }) }
    : { path: OUT_V16_DRAFT, content: renderSql(model, { committed: false, imageUrls }) };
  mkdirSync(path.dirname(sqlOut.path), { recursive: true });
  mkdirSync(path.dirname(OUT_REPORT), { recursive: true });
  writeFileSync(sqlOut.path, sqlOut.content, 'utf8');
  writeFileSync(OUT_REPORT, renderImportReport(model, mainWb, corr, opts), 'utf8');
  writeFileSync(OUT_MATERIAL, renderMaterialMapping(model), 'utf8');
  writeFileSync(OUT_CONTACT, renderContactSheet(model, mainWb), 'utf8');

  log('');
  log('✔ 已生成：');
  log(`  · ${path.relative(REPO_ROOT, sqlOut.path)}`);
  log(`  · ${path.relative(REPO_ROOT, OUT_REPORT)}`);
  log(`  · ${path.relative(REPO_ROOT, OUT_MATERIAL)}`);
  log(`  · ${path.relative(REPO_ROOT, OUT_CONTACT)}`);
  log('');
  log(`  产品 ${model.products.length}｜图片 ${model.products.filter((p) => p.image).length}｜needs_review ${model.products.filter((p) => p.needsReview).length}｜join 缺失 ${model.joinMissing.length}｜异常 ${model.anomalies.length}`);
}

main().catch((e) => {
  console.error('✗ 导入脚本失败：', e);
  process.exit(1);
});
