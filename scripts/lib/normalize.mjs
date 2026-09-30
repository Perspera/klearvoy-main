/**
 * 归一化 / 拆分 / 数值解析（一次性导入脚本专用，不进入生产运行时）。
 *
 * 2026 产品数据表的单元格里塞了多种"复合值"：
 *   · 多规格用 `/ ； ; 、 换行` 分隔；
 *   · 复合材质用 `+ ＋` 分隔；
 *   · 多色表面处理用 `/ ； ; 、 换行` 分隔（**`+` 不拆**，双色算一种）；
 *   · 名称里混了中英与尾部括注变体（`…（25MM板）`）。
 * 本模块把这些原始文本变成结构化字段，并给出**可复核的判定**：
 *   解析不确定一律标 `needsReview`（loud 优于 silent），不静默丢弃。
 *
 * 依赖：无（纯函数，便于单测）。
 */

// ============================================================
// 0) XML 实体 & 基础文本
// ============================================================

/** 解码 XML 数字字符引用与命名实体（源表单元格文本常以 `&#NNNN;` 形式出现）。 */
export function decodeXmlEntities(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, d) => {
      try { return String.fromCodePoint(Number(d)); } catch { return ''; }
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** 全角 → 半角（仅处理影响解析的字符），解码实体，统一首尾空白。 */
export function normalizeText(s) {
  if (s == null) return '';
  return decodeXmlEntities(s)
    .replace(/＋/g, '+')
    .replace(/＊/g, '*')
    .replace(/×/g, 'x')
    .replace(/．/g, '.')
    .replace(/\u3000/g, ' ')
    .trim();
}

/** 空值占位符（源表用破折号/短横线/“无”表示空）。 */
const EMPTY_TOKENS = new Set(['—', '-', '–', '－', '无', 'N/A', 'n/a', '/', '']);

/** 判断一个 token 是否等价于"空"。 */
export function isBlankToken(token) {
  return EMPTY_TOKENS.has(normalizeText(token));
}

// ============================================================
// 1) 型号归一 & 一格多型号拆分
// ============================================================

/**
 * 型号 join 键：去括注（`LM.2001（表面安装拉手）` → `LM.2001`）、去空白、大写。
 * 主表 产品型号 列带括注变体后缀，对应表型号无括注，故 join 前必须归一。
 * ⚠️ 归一后可能出现"同一基码多行"（如 LM.2001 的「表面安装拉手」与「边拉手」），
 *   由调用方记入报告（loud），不静默合并。
 */
export function normalizeModelKey(s) {
  return normalizeText(s)
    .replace(/[（(][^（）()]*[）)]/g, '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

/**
 * 一格多型号拆分（如 `WA.0001\nWA.0002\nWA.0003`）。
 * @returns {string[]} 去空、保序
 */
export function splitMultiModels(s) {
  return normalizeText(s)
    .split(/[\n\r]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

// ============================================================
// 2) 多值 / 复合值拆分
// ============================================================

/**
 * 多值拆分。
 * @param {string} text 原始单元格
 * @param {{splitPlus?: boolean}} [opts] splitPlus=true 时同时按 `+` 拆（材质用）
 * @returns {string[]} 去空、去重、保序
 */
export function splitMultiValue(text, opts = {}) {
  const raw = normalizeText(text);
  if (!raw) return [];
  const seps = opts.splitPlus ? /[\/／；;、\n\r]+|\+/ : /[\/／；;、\n\r]+/;
  const seen = new Set();
  const out = [];
  for (const part of raw.split(seps)) {
    const t = normalizeText(part);
    if (isBlankToken(t)) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

/**
 * 剥离名称尾部括注变体词（`嵌入式拉手 INSERT HANDLE（25MM板）` → base + variant=25MM板）。
 * 变体词不是产品名的一部分，是"同款不同规格/安装"的标记，单独回传供人工核对。
 * 源表实测：括注**全部在名称尾部**（11 处），故只剥尾部括注，中间括注（若有）视为名称一部分。
 * @returns {{cleanName:string, variantWords:string[]}}
 */
export function stripVariantWords(name) {
  const s = normalizeText(name).replace(/\s+/g, ' ').trim();
  const variantWords = [];
  const cleanName = s.replace(/\s*[（(]([^（）()]*)[)）]\s*$/g, (_, inner) => {
    const w = normalizeText(inner);
    if (w) variantWords.push(w);
    return '';
  }).trim();
  return { cleanName, variantWords };
}

/**
 * 名称中英分离（源形如 `门板矫正器 DOOR PANEL STRAIGHTENER`）。
 * 规则：中文名与英文名以空白为界（英文段以 ASCII 字母开头）。
 * 只有单一语言时中英同名兜底（翻译表 name NOT NULL，不允许空）。
 * @returns {{zh:string, en:string}}
 */
export function splitNameZhEn(name) {
  const n = normalizeText(name).replace(/\s+/g, ' ').trim();
  if (!n) return { zh: '', en: '' };
  const m = n.match(/^([\s\S]*?[\u4e00-\u9fff])\s+([A-Za-z][\s\S]*)$/);
  if (m) return { zh: m[1].trim(), en: m[2].trim() };
  return { zh: n, en: n };
}

/**
 * 备注分流：判据 = **分号（`；`/`;`）后是否有补充信息**。
 *   · 有分号且其后非空 → 实质信息（保留，迁 `product_translations.description` 中文）；
 *   · 无分号（或分号后为空）→ 与产品名重复，丢弃（源表备注列首段几乎都是产品名）。
 * @returns {{substantive:string|null, isDuplicate:boolean, segments:string[]}}
 */
export function splitRemark(remark) {
  const s = normalizeText(remark);
  if (!s) return { substantive: null, isDuplicate: true, segments: [] };
  const segments = s.split(/[；;]/).map((x) => x.trim()).filter(Boolean);
  const idx = s.search(/[；;]/);
  if (idx < 0) return { substantive: null, isDuplicate: true, segments };
  const rest = s.slice(idx + 1).trim();
  if (!rest) return { substantive: null, isDuplicate: true, segments };
  return { substantive: rest, isDuplicate: false, segments };
}

// ============================================================
// 3) 规格 / 尺寸解析
// ============================================================

/** 单位 → 毫米换算因子。 */
const UNIT_TO_MM = { M: 1000, 米: 1000, CM: 10, 厘米: 10, MM: 1, 毫米: 1 };

function round2(n) {
  return Math.round(n * 100) / 100;
}

/** 去掉括注（解析数值时忽略括注内容，但 sizeText 保留原样）。 */
function stripParens(s) {
  return String(s).replace(/[（(][^（）()]*[)）]/g, '').trim();
}

/** 段内是否含"非尺寸"信号词（源标注"见图/可定制/色温/电源"等）。 */
const NON_SIZE_HINT = /见图|可定制|定制|色温|电源|灯光|驱动|开关|感应|遥控|触摸|手势|门控|客户自备|背板由|单位|标准尺寸|不可定制|等$/;

/** 中文维度标签 → 维度字段。顺序敏感：长标签在前，避免"门板厚"被"厚"截断。 */
const LABEL_RE = /(门板厚|面板厚|板材厚|板厚|背板|托座|长度|宽度|高度|深度|厚度|长|宽|高|深|厚)\s*[＜<>=≥~约]*\s*(\d+(?:\.\d+)?)\s*(MM|CM|米|厘米|毫米|M)?/gi;

function labelToDim(label) {
  if (/长度|^长$/.test(label)) return 'lengthMm';
  if (/宽度|^宽$|深度|^深$|托座/.test(label)) return 'widthMm';
  if (/高度|^高$/.test(label)) return 'heightMm';
  return 'thicknessMm'; // 门板厚/面板厚/板材厚/板厚/背板/厚
}

/** 判断一个 `/` 分段是否是"完整尺寸"（自带单位或长×宽复合），用于多变体拆分。 */
function isCompleteSizeToken(tok) {
  const t = stripParens(tok).replace(/[×xX*]/g, '*').trim();
  if (!t) return false;
  if (/(?:MM|CM|M|米|厘米|毫米)$/i.test(t)) return true;
  if (/\d\s*\*\s*\d/.test(t)) return true;
  return false;
}

/** 取段首的中文标签（用于多变体时把标签应用到每个分段）。 */
function leadingLabel(seg) {
  const m = /^\s*(门板厚|面板厚|板材厚|板厚|背板|托座|长度|宽度|高度|深度|厚度|长|宽|高|深|厚)/.exec(seg);
  return m ? m[1] : '';
}

/**
 * 解析单条规格 token 的数值尺寸。
 * 支持：`2.0M` / `2.4米` / `199*52*13MM` / `45*45*13mm` / `96/140MM`（长/宽）/ `140MM` /
 *      `长度600MM` / `门板厚25MM` / `高＜3850MM` / `H1855*W330*D210MM`。
 * 解析不确定（含括注、无法识别单位）→ needsReview=true（loud，不猜）。
 * @returns {{sizeText:string, lengthMm:number|null, widthMm:number|null, heightMm:number|null, thicknessMm:number|null, needsReview:boolean}}
 */
export function parseSizeToken(token) {
  const sizeText = normalizeText(token);
  const result = { sizeText, lengthMm: null, widthMm: null, heightMm: null, thicknessMm: null, needsReview: false };
  const hasParen = /[（(]/.test(sizeText);
  if (hasParen) result.needsReview = true;

  // 去掉括注 + “N孔”噪声（`9孔/2800MM` 的 `9孔`）+ 直径符号 Ø/Φ（`H480xØ650x650MM`）。
  let core = stripParens(sizeText).replace(/[×xX]/g, '*').replace(/[Øø⌀Φφ]/g, '');
  core = core.replace(/\d+\s*孔\s*\/?/g, '');
  if (!core.trim()) return result;

  // 1) 带中文标签的维度（可多个）—— 优先，覆盖 `长度600MM`/`门板厚25MM`/`高＜3850MM`。
  const labeled = { lengthMm: null, widthMm: null, heightMm: null, thicknessMm: null };
  let labeledFound = 0;
  LABEL_RE.lastIndex = 0;
  let lm;
  while ((lm = LABEL_RE.exec(core)) !== null) {
    const dim = labelToDim(lm[1]);
    const unit = lm[3] ? lm[3].toUpperCase() : null;
    const scale = unit ? (UNIT_TO_MM[unit] ?? 1) : 1;
    if (labeled[dim] === null) labeled[dim] = round2(Number(lm[2]) * scale);
    labeledFound += 1;
  }
  if (labeledFound > 0) return { ...result, ...labeled };

  // 1.5) 去掉段首描述性噪声（如 `旋钮96/120MM`、`搁架730*550*1400MM` 的 `旋钮`/`搁架`）与残留分隔符。
  core = core.replace(/^[^\dLHWDlhwd]+/, '').replace(/^[\/、\s]+/, '').replace(/[\/、\s]+$/, '').trim();
  if (!core) { result.needsReview = true; return result; }

  // 2) 结尾单位
  let unit = null;
  const um = /(MM|CM|米|厘米|毫米|M)$/i.exec(core);
  if (um) {
    unit = um[1].toUpperCase();
    core = core.slice(0, um.index).trim();
  }
  const scale = unit ? (UNIT_TO_MM[unit] ?? 1) : 1;

  // 3) 长×宽×高 复合（支持 L/W/H/D 前缀）
  if (core.includes('*')) {
    const parts = core.split('*').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return result;
    const out = { ...result, lengthMm: null, widthMm: null, heightMm: null, thicknessMm: null };
    const positional = ['lengthMm', 'widthMm', 'heightMm', 'thicknessMm'];
    let pos = 0;
    for (const p of parts) {
      const pm = /^([LHWD]?)\s*(\d+(?:\.\d+)?)$/i.exec(p);
      if (!pm) return { ...result, needsReview: true };
      const prefix = pm[1].toUpperCase();
      const dim = prefix === 'L' ? 'lengthMm' : prefix === 'W' ? 'widthMm' : prefix === 'H' ? 'heightMm' : prefix === 'D' ? 'thicknessMm' : positional[pos];
      out[dim] = round2(Number(pm[2]) * scale);
      pos += 1;
    }
    return out;
  }

  // 4) 长/宽（a/b）
  const slash = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(core);
  if (slash) {
    return { ...result, lengthMm: round2(Number(slash[1]) * scale), widthMm: round2(Number(slash[2]) * scale) };
  }

  // 5) 单值（容忍前后缀噪声，如 `单位3M` → `3`）
  const single = /(\d+(?:\.\d+)?)/.exec(core);
  if (single && /^[^\d]*\d+(?:\.\d+)?[^\d]*$/.test(core)) {
    return { ...result, lengthMm: round2(Number(single[1]) * scale) };
  }

  // 无法识别：原样保留，标记复核。
  return { ...result, needsReview: true };
}

/**
 * 规格原文 → 变体列表。
 * 拆分口径：
 *   1. 先按强分隔符 `； ; 、 换行` 切"规格段"；
 *   2. 段内若含 `/` 且（每段都是完整尺寸 或 段数 ≥3）→ 再按 `/` 拆成多变体
 *      （`1.9M / 2.3M / 2.7M`、`长度200/500/1000/2440MM`）；否则 `/` 视为"长/宽"（`96/140MM` → 1 变体）；
 *   3. 解析不出数值的段：若含"非尺寸信号词/无数字"→ 记为 **nonNumeric**（可接受，非异常）；
 *      否则记为 **garbled**（真异常，标 needsReview 并进报告）。
 * @returns {{variants:Array<object>, nonNumeric:string[], garbled:string[]}}
 */
export function parseSpec(rawSpec) {
  const raw = normalizeText(rawSpec);
  const variants = [];
  const nonNumeric = [];
  const garbled = [];
  if (!raw) return { variants, nonNumeric, garbled };

  const segments = raw.split(/[；;、\n\r]+/).map((x) => x.trim()).filter(Boolean);

  const pushParsed = (sizeText, r) => {
    variants.push({
      sizeText,
      lengthMm: r.lengthMm,
      widthMm: r.widthMm,
      heightMm: r.heightMm,
      thicknessMm: r.thicknessMm,
      needsReview: false,
    });
  };

  for (const seg of segments) {
    const stripped = stripParens(seg);
    const slashParts = stripped.split('/').map((x) => x.trim()).filter(Boolean);
    const allComplete = slashParts.length > 1 && slashParts.every((p) => isCompleteSizeToken(p));
    const label = leadingLabel(stripped);
    // 带标签且标签后即以数字开头（`长度200/1100MM`、`门板厚18/25MM`）→ 按 `/` 拆成多变体。
    const labeledMulti = Boolean(label) && slashParts.length > 1 && /^\d/.test(stripped.replace(label, '').trim());

    if (slashParts.length > 1 && (allComplete || slashParts.length >= 3 || labeledMulti)) {
      let anyOk = false;
      for (const p of slashParts) {
        // 带标签的多值组：标签作用于**整组**（`门板厚18/25MM` → `门板厚18` + `门板厚25MM`），
        // 每个子项都带上标签。否则不同组的同名子项（`门板厚25MM` 与 `面板厚25MM`）会归一成
        // 同一个 size_text，撞 product_variants 唯一键 uk_product_variants_product_size。
        // 注意：组内首个子项通常已含标签（`门板厚18`），此时不再重复前置。
        const sizeText = label && !p.startsWith(label) ? `${label}${p}` : p;
        const r = parseSizeToken(sizeText);
        if (r.lengthMm != null || r.widthMm != null || r.heightMm != null || r.thicknessMm != null) {
          pushParsed(sizeText, r);
          anyOk = true;
        }
      }
      if (anyOk) continue;
    }

    const r = parseSizeToken(seg);
    if (r.lengthMm != null || r.widthMm != null || r.heightMm != null || r.thicknessMm != null) {
      pushParsed(seg, r);
      continue;
    }
    if (!/\d/.test(stripped) || NON_SIZE_HINT.test(stripped)) {
      nonNumeric.push(seg);
    } else {
      garbled.push(seg);
    }
  }

  // 完全无变体：保留整串原文作为 1 个变体（loud，不丢信息）。
  // garbled 段 → needsReview=1；纯 nonNumeric → 不标复核（源数据本就无数值尺寸）。
  if (variants.length === 0) {
    const isGarbled = garbled.length > 0;
    variants.push({
      sizeText: raw,
      lengthMm: null,
      widthMm: null,
      heightMm: null,
      thicknessMm: null,
      needsReview: isGarbled,
    });
  }

  return { variants, nonNumeric, garbled };
}
