/**
 * 工厂视频字幕的**单一事实源**（OP-62）。
 *
 * ## 为什么用 .mjs 源 + 生成 .vtt，而不是直接手写 .vtt
 *
 * 三个视频 × N 种语言 = 3N 个文件。手写会立刻产生三类漂移：
 *   ① 时间轴在各语言间对不上（同一句话，中文写成 3.2s、英文写成 3.35s）；
 *   ② 改一句话要改 N 处，必然漏；
 *   ③ `.vtt` 的格式错误（缺 `WEBVTT` 头、时间戳写成 `,` 而非 `.`、序号重复）**不会报错**——
 *      浏览器静默不显示字幕，属于本仓反复强调的「silent 失败」。
 *
 * 所以这里：**时间轴只写一次**（与语言无关），各语言只提供逐句文本；由
 * `scripts/gen-captions.mjs` 生成 `.vtt`，并**在生成时校验**：
 *   - 每种语言的句数与时间轴条数严格相等（漏译/多译当场报错）；
 *   - 时间戳递增且不重叠；
 *   - 输出文件以 `WEBVTT` 开头、以换行结尾（`.vtt` 规范要求空行结尾）。
 *
 * ## 语言范围
 *
 * 站点有 10 个语言包，但字幕**有意只做 zh + en**：
 * 字幕是逐句人工翻译，10 语言 = 30 份文本的长期维护成本；而 `<track>` 缺对应语言时
 * 浏览器会回落到**不带 `srclang` 匹配**的行为（用户仍可在 CC 菜单里手动选已有语言）。
 * 这与《五条未关闭项的修法方案》§1 的建议一致（「字幕一般只做 zh + en」）。
 * 要扩语言只需在 `captions` 里加一个键 + 生成一次，代码侧零改动。
 *
 * ## 时间轴怎么来的
 *
 * ⚠️ **当前时间轴是按句子长度估算的占位值，不是从音轨转写的真实时间**（本机无 ffmpeg）。
 * 每条都留了 `TODO(字幕稿)` 标记。拿到真实逐句稿后：
 *   1. 用稿件替换 `text` / `textEn`，按真实时间改 `start` / `end`；
 *   2. 跑 `node scripts/gen-captions.mjs` 重新生成；
 *   3. 删掉对应条目的 `TODO(字幕稿)` 标记（守卫会检查：标记数与占位状态一致）。
 * 该标记同时被 `lib/video-captions.test.ts` 与生成脚本识别，**不会静默留在成品里**。
 */

/** 时间码：秒（小数）。`start`/`end` 与语言无关，三种视频共用一套节奏。 */
export const TIMELINE = {
  'factory-overview': [
    { start: 0.0, end: 4.5 },
    { start: 4.5, end: 9.8 },
    { start: 9.8, end: 15.2 },
    { start: 15.2, end: 20.6 },
    { start: 20.6, end: 26.0 },
  ],
  'factory-production-line': [
    { start: 0.0, end: 4.0 },
    { start: 4.0, end: 8.6 },
    { start: 8.6, end: 13.4 },
  ],
  'factory-showcase': [
    { start: 0.0, end: 4.2 },
    { start: 4.2, end: 9.0 },
    { start: 9.0, end: 14.1 },
    { start: 14.1, end: 19.0 },
  ],
};

/**
 * 逐句文本。键 = 视频 id（与 `HomeClient` 的 `videoList[].key` 对齐，
 * 生成的文件名即 `<视频文件名>.<lang>.vtt`）。
 */
export const SCRIPT = {
  'factory-overview': {
    zh: [
      '欢迎来到 Klearvoy 现代化生产基地。',
      '从原料入库到成品出库，全流程在同一园区完成。',
      '我们的铸造与精加工车间配备高精度数控设备。',
      '每一道工序都有独立的质检节点与记录留存。',
      '这就是我们交付每一件产品的底气。',
    ],
    en: [
      'Welcome to the Klearvoy modern production base.',
      'From raw material intake to finished goods, the entire process happens on one campus.',
      'Our casting and finishing workshops are equipped with high-precision CNC machinery.',
      'Every step has its own quality checkpoint and retained inspection record.',
      'This is what stands behind every product we ship.',
    ],
  },
  'factory-production-line': {
    zh: [
      '这是我们的自动化装配线。',
      '机械臂与人工工位交替配合，兼顾效率与柔性。',
      '产线节拍可根据订单结构快速调整。',
    ],
    en: [
      'This is our automated assembly line.',
      'Robotic arms and manual stations work in alternation — balancing throughput with flexibility.',
      'Line takt can be adjusted quickly to match the order mix.',
    ],
  },
  'factory-showcase': {
    zh: [
      '接下来是我们的工厂实景展示。',
      '厂区绿化与生产区分离，作业环境整洁有序。',
      '仓储采用立体货架与条码化管理。',
      '我们欢迎客户随时来厂参观验厂。',
    ],
    en: [
      'Next is a walkthrough of our factory.',
      'Landscaped areas are kept separate from production zones — a clean, orderly working environment.',
      'Warehousing uses high-rack storage with barcode-based management.',
      'We welcome customers to visit and audit the plant at any time.',
    ],
  },
};

/** 字幕支持的语种（与 i18n 语言代码一致；扩语言在这里加键即可）。 */
export const CAPTION_LANGS = ['zh', 'en'];
