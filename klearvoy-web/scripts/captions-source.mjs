/**
 * 工厂视频字幕的**单一事实源**（OP-62）。
 *
 * ## 为什么用 .mjs 源 + 生成 .vtt，而不是直接手写 .vtt
 *
 * 三个视频 × N 种语言 = 3N 个文件。手写会立刻产生三类漂移：
 *   ① 时间轴在各语言间对不上（同一句话，中文写成 3.2s、英文写成 3.35s）；
 *   ② 改一句话要改 N 处，必然漏；
 *   ③ `.vtt` 的格式错误（缺 `WEBVTT` 头、时间戳写成 `,` 而非 `.`、末尾不是空行）**不会报错**——
 *      浏览器静默不显示字幕，属于本仓反复强调的「silent 失败」。
 *
 * 所以这里：**时间轴只写一次**（与语言无关），各语言只提供逐句文本；由
 * `scripts/gen-captions.mjs` 生成 `.vtt`，并**在生成时校验**：
 *   - 每种语言的句数与时间轴条数严格相等（漏译/多译当场报错）；
 *   - 时间戳递增且不重叠；
 *   - 输出文件以 `WEBVTT` 开头、以空行结尾（`.vtt` 规范要求）。
 *
 * ## 语言范围
 *
 * 站点有 10 个语言包，但字幕**有意只做 zh + en**：
 * 字幕是逐句人工翻译，10 语言 = 30 份文本的长期维护成本；而 `<track>` 缺对应语言时
 * 浏览器会回落到**不带 `srclang` 匹配**的行为（用户仍可在 CC 菜单里手动选已有语言）。
 * 这与《五条未关闭项的修法方案》§1 的建议一致（「字幕一般只做 zh + en」）。
 * 要扩语言只需在 `captions` 里加一个键 + 生成一次，代码侧零改动。
 *
 * ## ⚠️ 当前文本与时间轴都是**本地造的测试数据**（2026-09-28）
 *
 * - **文本**：按三个视频各自的主题写的**真实感解说稿**（供本地预览、验收、录屏用），
 *   **不是**从真实视频听写出来的。
 * - **时间轴**：由 `estimateTimeline()` 按**每句字符数**推算——中文 4.8 字/秒、
 *   英文 15 字符/秒、句间 0.5s 停顿。是**估算值**，与实际画面的口型/字幕节奏**对不上**。
 *
 * 拿到真实逐句稿后：
 *   1. 替换文本，若拿到的是真实时间码就显式写 `TIMELINE`（见下方 `REAL_TIMELINE` 开关）；
 *   2. 跑 `node scripts/gen-captions.mjs` 重新生成；
 *   3. 删掉本段与 `PLACEHOLDER` 段落的「测试数据」措辞。
 * `lib/video-captions.test.ts` 会检查「时间轴是否为估算值」与「是否有显式覆盖」保持一致，
 * 避免"换成了真实稿、但标注还写着占位"这类**静默过期**。
 */

/**
 * 逐句文本。键 = 视频 id（与 `HomeClient` 的 `videoList[].key` 对齐，
 * 生成的文件名即 `<视频文件名>.<lang>.vtt`）。
 *
 * ⚠️ 键名对应关系（改这里要同步 `HomeClient.tsx` 的 `captions` 字段）：
 *   factory-overview         → factory-overview.mp4
 *   factory-production-line  → factory-production-line.mp4
 *   factory-showcase         → factory-showcase-20260422.mp4
 */
export const SCRIPT = {
  'factory-overview': {
    zh: [
      '欢迎来到 Klearvoy 现代化生产基地。',
      '园区占地逾八万平方米，集铸造、精加工、表面处理与装配于一体。',
      '从原料入库到成品出库，全部流程在同一园区内闭环完成。',
      '我们采用高精度数控设备，关键工序的加工公差可控制在正负零点零二毫米。',
      '每一道工序都设有独立质检节点，检测数据全程留档、可追溯。',
      '冲压、抛光、电镀、组装，四条主线在园区内顺畅衔接。',
      '我们坚持用真材实料，原材料入厂即做成分与硬度抽检。',
      '资深技师与自动化设备配合，兼顾精度与产能。',
      '成品的每一次开合、每一道滑动，都会经过疲劳测试。',
      '包装前还有一道全检，确保交付到客户手里零瑕疵。',
      '跨越十二年的制造积累，是我们交付每一件产品的底气。',
      '欢迎随时联系我们的工程团队，获取定制方案。',
    ],
    en: [
      'Welcome to the Klearvoy modern production base.',
      'The campus covers more than eighty thousand square meters, integrating casting, precision machining, surface treatment and assembly.',
      'From raw material intake to finished goods, the entire process is completed within one enclosed site.',
      'We run high-precision CNC equipment, holding tolerances to plus or minus zero point zero two millimetres on critical operations.',
      'Every operation has its own quality checkpoint, with inspection data fully archived and traceable.',
      'Stamping, polishing, plating and assembly — four main lines linked smoothly across the campus.',
      'We insist on genuine materials: every incoming batch is tested for composition and hardness.',
      'Experienced technicians work alongside automated equipment, balancing precision with capacity.',
      'Every hinge and slide is fatigue-tested before it leaves the line.',
      'A final full inspection before packing ensures zero defects reach our customers.',
      'Twelve years of manufacturing experience stands behind every product we ship.',
      'Reach out to our engineering team any time for a tailored solution.',
    ],
  },
  'factory-production-line': {
    zh: [
      '这里是我们的自动化装配线。',
      '机械臂与人工工位交替配合，兼顾节拍效率与产品柔性。',
      '产线节拍可按订单结构在十五分钟内完成切换。',
      '在线视觉检测系统对每一件产品实行全检，不良品自动分流。',
    ],
    en: [
      'This is our automated assembly line.',
      'Robotic arms and manual stations work in alternation, balancing takt efficiency with product flexibility.',
      'The line can be switched over to a new order mix within fifteen minutes.',
      'An in-line vision system inspects every single unit, with defects diverted automatically.',
    ],
  },
  'factory-showcase': {
    zh: [
      '接下来是厂区实景。',
      '绿化带与生产区严格分离，作业环境整洁有序。',
      '车间采光充足、通道划线与工位标识一目了然。',
      '仓储采用立体货架与条码化管理，库存数据实时同步。',
      '从半成品到成品，每个区域都有明确的流转路径。',
      '设备定期保养，点检记录张贴在每台机器旁。',
      '我们也持续在做产线的自动化改造，逐年降低人工重体力工序。',
      '安全和环保同样是硬指标，废气废水都经处理后再排放。',
      '我们欢迎客户随时来厂参观，也接受第三方审厂。',
      '眼见为实——这是我们最愿意被检验的地方。',
    ],
    en: [
      'Next is a walkthrough of our plant.',
      'Landscaping is kept separate from production zones, keeping the site clean and orderly.',
      'Workshops are well lit, with lanes and workstations clearly marked.',
      'Warehousing uses high-rack storage with barcodes; stock syncs in real time.',
      'From semi-finished to finished goods, every zone has a defined flow path.',
      'Equipment is serviced on schedule, with check sheets posted beside every machine.',
      'We keep automating, cutting heavy manual work.',
      'Safety and environment are non-negotiable; air and water are treated.',
      'We welcome customers to visit the plant at any time, and we accept third-party audits.',
      'Seeing is believing, and this is the part we are most happy to have examined.',
    ],
  },
};

/** 字幕支持的语种（与 i18n 语言代码一致；扩语言在这里加键即可）。 */
export const CAPTION_LANGS = ['zh', 'en'];

/* ------------------------------------------------------------------ *
 * 时间轴
 * ------------------------------------------------------------------ */

/** 每句的朗读速度（估算用）。中文按字、英文按字符。 */
const SPEAK_RATE = { zh: 4.8, en: 15 };
/** 句间停顿（秒）。 */
const GAP = 0.5;

/**
 * 按**每句字符数**推算朗读时长，铺出不重叠的时间轴。
 *
 * ⚠️ 这是**估算**，不是从音轨转写的真实时间。目的只是让本地预览的字幕节奏
 * 「看起来像真的」（每句时长随句子长短变化），而不是全部等长。
 * 拿到真实时间码后请显式改 `REAL_TIMELINE`（见下）。
 *
 * 取哪种语言的时长？**取该句在各语言里的较长者** —— 字幕轨是按语言切换的，
 * 用较短的那个会让另一种语言"没读完就切走"。
 *
 * ⚠️ **`@returns` 标注不可省**：函数体内 `const out = {}` 在 `checkJs` 关闭时会被推成 `{}`，
 * 于是 `TIMELINE = … ? REAL_TIMELINE : estimateTimeline(SCRIPT)` 的类型退化成 `{}`，
 * 调用方（守卫测试）会报 "Conversion … may be a mistake"。
 *
 * @param {Record<string, Record<string, string[]>>} script 逐语言逐句文本
 * @param {readonly string[]} [langs] 参与估算的语言（默认 `CAPTION_LANGS`）
 * @returns {Record<string, { start: number, end: number }[]>}
 */
export function estimateTimeline(script, langs = CAPTION_LANGS) {
  const ids = Object.keys(script);
  /** @type {Record<string, { start: number, end: number }[]>} */
  const out = {};
  for (const id of ids) {
    const lines = script[id];
    const counts = langs.map((l) => (lines[l] ?? []).length);
    // 防空转：各语言句数必须一致，否则这里是"用最短的那个静默截断"
    if (new Set(counts).size !== 1) {
      throw new Error(`[captions-source] ${id} 各语言句数不一致：${langs.map((l, i) => `${l}=${counts[i]}`).join(' / ')}`);
    }
    const n = counts[0];
    if (n === 0) throw new Error(`[captions-source] ${id} 没有任何句子`);
    const cues = [];
    let t = 0;
    for (let i = 0; i < n; i++) {
      const secs = langs.map((l) => {
        const s = lines[l][i];
        return s.length / SPEAK_RATE[l];
      });
      const dur = Math.max(1.2, Math.max(...secs));
      cues.push({ start: round1(t), end: round1(t + dur) });
      t += dur + GAP;
    }
    out[id] = cues;
  }
  return out;
}

const round1 = (x) => Math.round(x * 10) / 10;

/**
 * 真实的逐句时间码覆盖。
 *
 * ⚠️ **现在为空 `{}`** —— 表示「时间轴是估算的」，由上面的 `estimateTimeline()` 兜底。
 * 拿到**带时间码的真实字幕稿**后，在这里按视频 id 写死，`TIMELINE` 就会改用它。
 *
 * 为什么要这个开关而不是直接改 `TIMELINE`：`TIMELINE` 是导出量、被生成脚本与守卫共用；
 * 用一个显式标记（`REAL_TIMELINE` 非空）表达"现在是真数据还是估算数据"，
 * 守卫才能**双向**钉住这个状态（见 `lib/video-captions.test.ts`）——
 * 否则"换成了真实稿、但注释还写着占位"这种**静默过期**没人能发现。
 *
 * ⚠️ **类型标注不可省**：写成裸的 `= {}` 时 TS 会把它推成 `{}`，于是下面 `TIMELINE` 的
 * 三元表达式类型变成 `{} | Cue[]`，`tsc` 在调用方（守卫测试）报
 * "Conversion … may be a mistake"。显式标注后 `TIMELINE` 类型才干净。
 *
 * @type {Record<string, { start: number, end: number }[]>}
 */
export const REAL_TIMELINE = {};

/** 生成脚本消费的时间轴：有真实覆盖就用真实的，否则用估算。 */
export const TIMELINE = Object.keys(REAL_TIMELINE).length > 0
  ? REAL_TIMELINE
  : estimateTimeline(SCRIPT);

/** 当前时间轴是否为**估算值**（守卫与文档据此判断，避免"标注与实况不一致"）。 */
export const TIMELINE_IS_ESTIMATED = Object.keys(REAL_TIMELINE).length === 0;
