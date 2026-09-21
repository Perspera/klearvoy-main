#!/usr/bin/env node
/**
 * i18n SSR 并发串语言探针（B11 修复的可复现证据）。
 *
 * ## 它证明什么
 * 一个 Node 进程同时服务多个请求。若 i18n 是**进程级单例**、且 SSR 期间被
 * `changeLanguage` 改写，那么并发请求会互相串语言：某个 ru 请求可能渲染成 en（双向）。
 *
 * ## 判据为什么这么取（三条硬要求，缺一条就会假绿）
 * 1. **不看 `<html lang>`**：它由 cookie 在 SSR 输出，**恒正确**，用它断言永远 0 失败。
 *    必须断言**客户端组件在 SSR 渲染出的文案**——这里取 `productDetail.customizationAvailable`
 *    的 en / ru 文案（`ProductDetailClient` 用 `i18n.language` 决定，正是 bug 现场）。
 * 2. **取语言包里的标记串**（不是数据库里的产品名）：否则探针要先往库里插 ru 译文才能跑，很脆。
 * 3. **防空转前置断言**：先单线程抓一次，确认该语言的标记串**确实出现在渲染区**。
 *    否则"错误语言计数 = 0"可能只是"标记串压根不在 HTML 里"的假绿。
 *
 * ## 为什么要剥掉 <script>
 * Next 会把整份 i18n `resources`（当前语言 + en 回退）序列化进 `self.__next_f.push(...)`
 * 的 <script> 里——那里**同时**含 en 与 ru 文案，直接在整页 HTML 里找标记串会恒真。
 * 所以先剥掉 <script>…</script>，只在**渲染出的标记**里找。
 *
 * 用法：I18N_PROBE_BASE_URL=http://localhost:3100 node scripts/i18n-ssr-concurrency.mjs
 * 退出码：0 = 无串语言；1 = 有串语言；2 = 前置断言失败（探针无效，别信结果）。
 */

// 环境变量支持两种前缀：I18N_PROBE_*（本任务口径）与 SSR_PROBE_*（架构师设计 §6.1 口径）。
// 二者等价，后者仅作兼容，避免两处文档各写一个名字后跑不起来。
const env = (suffix, fallback) => process.env[`I18N_PROBE_${suffix}`] ?? process.env[`SSR_PROBE_${suffix}`] ?? fallback;

const BASE = env('BASE_URL', 'http://localhost:3000').replace(/\/$/, '');
const PATH = env('PATH', '/products/7');
// 默认 60 并发 × 4 轮 = 240 次（与 QA 实测 7/240、验收口径 0/240 对齐）。
// ⚠️ 架构师设计 §6.1 正文原写“M=6 轮（=240 次）”，但算式自相矛盾（20×6=120≠240）；
// 该设计文档已订正为与实现一致的 60×4，此处取 240 为准。
// 60 并发是实测出来的：20 并发在 dev 上偶发 0/240（探针太弱 → 会假绿），
// 60 并发连续三次均能稳定复现（>0），故定稿为 60×4。
const CONCURRENCY = Number(env('CONCURRENCY', 60));
const ROUNDS = Number(env('ROUNDS', 4));

/** 语言 → 该语言下 `productDetail.customizationAvailable` 的文案（取自 i18n/locales/*.ts）。 */
const MARKERS = {
  en: 'Customization Available',
  ru: 'Доступна кастомизация',
};
const LANGS = Object.keys(MARKERS);

/** 剥掉 <script>…</script>（含 Next 的 RSC 负载），只留下 SSR 渲染出的标记。 */
function renderedMarkup(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, '');
}

async function fetchPage(lang) {
  const res = await fetch(BASE + PATH, { headers: { Cookie: `language=${lang}` } });
  const html = await res.text();
  return { status: res.status, markup: renderedMarkup(html) };
}

async function main() {
  console.log(`▶ 探针：${BASE}${PATH}  并发=${CONCURRENCY} 轮数=${ROUNDS}`);

  // —— 防空转前置断言：单线程各抓一次，标记串必须真的在渲染区 ——
  for (const lang of LANGS) {
    const { status, markup } = await fetchPage(lang);
    if (status !== 200) {
      console.error(`✗ 前置断言失败：${lang} 请求返回 ${status}（后端没起？产品不存在？）`);
      process.exit(2);
    }
    if (!markup.includes(MARKERS[lang])) {
      console.error(
        `✗ 前置断言失败：${lang} 的渲染区里找不到标记串「${MARKERS[lang]}」——` +
          `探针无效（"0 失败"会是假绿）。检查页面/文案是否变了。`
      );
      process.exit(2);
    }
  }
  console.log('✓ 防空转前置断言通过：en/ru 标记串都出现在渲染区');

  // —— 并发交替：偶数下标 ru、奇数下标 en ——
  let wrong = 0;
  let total = 0;
  const samples = [];
  for (let round = 0; round < ROUNDS; round++) {
    const jobs = [];
    for (let i = 0; i < CONCURRENCY; i++) {
      const lang = i % 2 === 0 ? 'ru' : 'en';
      jobs.push(
        fetchPage(lang)
          .then(({ markup }) => {
            total++;
            // 判据：该语言的标记串是否出现在**渲染区**。缺失 = 渲染成了别的语言。
            if (!markup.includes(MARKERS[lang])) {
              wrong++;
              if (samples.length < 3) {
                const other = lang === 'ru' ? 'en' : 'ru';
                samples.push(
                  `  例：cookie=${lang} 的响应渲染区里没有「${MARKERS[lang]}」` +
                    (markup.includes(MARKERS[other]) ? `，却出现了「${MARKERS[other]}」` : '')
                );
              }
            }
          })
          .catch((e) => {
            total++;
            wrong++;
            if (samples.length < 3) samples.push(`  例：cookie=${lang} 请求异常 ${e.message}`);
          })
      );
    }
    await Promise.all(jobs);
  }

  console.log(`\n错误语言渲染：${wrong}/${total}`);
  for (const s of samples) console.log(s);
  process.exit(wrong > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('探针异常：', e);
  process.exit(2);
});
