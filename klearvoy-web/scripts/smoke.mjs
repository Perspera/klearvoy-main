/**
 * 最小 CDP 冒烟 runner（D4 / OP-13 固化）
 *
 * 背景：此前的无头 Chrome / Playwright 验证都是一次性脚本，每次要手工拼命令，
 * 且第四份优化清单都提到同一件事（首页/产品/案例/新闻）。本脚本把它固化成
 * 一条可重跑命令：启动本机 Chrome（puppeteer-core，不打包浏览器、零下载），
 * 对关键页做"能渲染、不崩、无未捕获异常"的冒烟断言。
 *
 * 设计取舍：
 * - 用 puppeteer-core 而非完整 puppeteer：前者不下载 Chromium，依赖系统已装浏览器，
 *   装包体积小、不污染生产 bundle（devDependency）。
 * - 关键页断言聚焦"渲染不崩"，不校验具体数据：数据层正确性由后端测试覆盖；
 *   这里要确保的是"页面 SSR + 客户端水合不会 500 / 抛未捕获异常"。
 * - 支持自动起 dev server（SMOKE_START_DEV=1），一条命令跑完闭环；
 *   也支持连已有 server（默认 http://localhost:3000，SMOKE_BASE_URL 覆盖）。
 *
 * 用法：
 *   npm run smoke                 # 假定 dev server 已在 3000 跑着
 *   SMOKE_START_DEV=1 npm run smoke   # 脚本内自动起 next dev，跑完自动关
 *   SMOKE_BASE_URL=http://localhost:3210 npm run smoke
 *   SMOKE_CHROME=/path/to/chrome npm run smoke   # 显式指定浏览器
 *   SMOKE_API_BASE=http://127.0.0.1:8080 npm run smoke   # 详情页 id 解析用的后端基址（默认 127.0.0.1:8080）
 *   SMOKE_PRODUCT_ID=19 SMOKE_CASE_ID=6 SMOKE_NEWS_ID=10 npm run smoke   # 跳过解析、显式指定详情页 id
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { waitForHydration, noHydrationMessage } from './hydration.mjs';

const BASE = (process.env.SMOKE_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const START_DEV = process.env.SMOKE_START_DEV === '1';
const DEV_PORT = 3210; // 自动起 server 时用的端口，避免覆盖用户正在跑的 3000
const DEV_URL = `http://localhost:${DEV_PORT}`;

// OP-13 点名的关键页 + 详情页 + /admin（验证前端 auth guard 不崩、能落到登录页）
//
// 详情页的 id **不写死 '1'**：跑页面之前先尝试从后端解析出库里真实存在的 id。
// - 后端基址取 `SMOKE_API_BASE`，缺省 http://127.0.0.1:8080；
// - `SMOKE_PRODUCT_ID` / `SMOKE_CASE_ID` / `SMOKE_NEWS_ID` 显式给出时优先，不做解析；
// - 解析超时 2 秒。
//
// 端点与响应形状（曾整段写错、靠静默降级掩盖，务必按实际接口来）：
//   products → GET /api/products?size=1         （SecurityConfig 里 GET /api/products/** permitAll）
//   cases    → GET /api/public/cases            （公开白名单里的公开接口）
//   news     → GET /api/public/news
// 产品列表是分页 `ApiResponse<Page<T>>`（id 在 `data.content[0].id`）；案例/新闻是
// `ApiResponse<List<T>>`（id 在 `data[0].id`）——**两种形状都认**，别只认一种。
//
// **三种状态必须可区分**（此前只有一种"静默降级到 '1'"，把 runner 自己的假设错误也盖住了）：
//   ① 后端未起（fetch 抛异常）      → ⚠ 未覆盖，不计失败（无后端跑 smoke 的正常形态）
//   ② 该资源暂无数据（200 且列表空）→ ⚠ 未覆盖，不计失败
//   ③ runner 假设失效（非 2xx，或 200 但拿不到 id）→ ✗ **计失败**
// 判据落在**响应码与数据形状**上，绝不用"能不能解析出 id"把 ③ 兜底成 ⚠。
//
// 案例详情与新闻详情是 OP-09 新增的两条路由：它们同属"后端缺席时正确地 404"那一类，
// 但**必须进这张表** —— 段级 `loading.tsx` 造成的软 404（OP-86）恰好是"页面看着正常、
// 状态码却是 200"，只有真的发一次请求才看得出来。
const API_BASE = (process.env.SMOKE_API_BASE || 'http://127.0.0.1:8080').replace(/\/$/, '');

/**
 * 解析某类详情页真实存在的 id。
 *
 * 返回 `{ id, resolved, reason, env, label }`：
 * - `resolved=true`：拿到存在的 id（`reason='override'` 显式指定，或 `'resolved'` 从后端解析到）；
 * - `resolved=false, reason='backend-down'`：fetch 抛异常（后端未起）→ 未覆盖、不计失败；
 * - `resolved=false, reason='empty'`：200 且列表为空 → 未覆盖、不计失败；
 * - `resolved=false, reason='invalid'`：非 2xx，或 200 但形状变了拿不到 id → **计失败**。
 */
async function resolveDetailId(endpoint, envName, label) {
  const override = process.env[envName];
  if (override) return { id: override, resolved: true, reason: 'override', env: envName, label };

  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, { signal: AbortSignal.timeout(2000) });
  } catch {
    // 后端未起（ECONNREFUSED）会立刻抛错；这是 `npm run smoke` 无后端时的正常形态，不计失败。
    return { id: '1', resolved: false, reason: 'backend-down', env: envName, label };
  }

  if (!res.ok) {
    // 端点不存在 / 被鉴权拦下 → runner 的假设失效，必须计失败（本次 bug 正是这个形状）。
    return { id: '1', resolved: false, reason: 'invalid', env: envName, label, status: res.status };
  }

  let body;
  try {
    body = await res.json();
  } catch {
    return { id: '1', resolved: false, reason: 'invalid', env: envName, label, status: res.status };
  }

  const data = body?.data;
  // 两种形状都认：分页 Page 在 `data.content[]`，列表 List 直接是 `data[]`。
  let list;
  if (Array.isArray(data)) list = data;
  else if (Array.isArray(data?.content)) list = data.content;
  else return { id: '1', resolved: false, reason: 'invalid', env: envName, label, status: res.status };

  if (list.length === 0) {
    return { id: '1', resolved: false, reason: 'empty', env: envName, label };
  }
  const id = list[0]?.id;
  if (id === undefined || id === null) {
    return { id: '1', resolved: false, reason: 'invalid', env: envName, label, status: res.status };
  }
  return { id: String(id), resolved: true, reason: 'resolved', env: envName, label };
}

/**
 * 详情页在最终判据里的状态（`result.status` 为该页实际返回的状态码，'ERR' 表示导航失败）。
 * `failed=true` 的会被计入失败；`message` 非空时打印在该页下方。
 */
function detailStatus(detail, result) {
  const status = result ? result.status : 'ERR';
  // 导航失败（`page.goto` 抛异常，catch 里塞的是 `'ERR'`）：页面已 FAIL，覆盖率总结绝不能再说
  // "覆盖成功（✓）"或"未覆盖但不计失败（⚠）"——那正是这轮要消灭的"总结与事实不符"。
  // 放在最前，resolved 与否都同等处理：否则 resolved 分支会打出 `✓(id=…)`，与页面行 [FAIL] 自相矛盾。
  if (status === 'ERR') {
    return {
      symbol: '✗',
      failed: true,
      note: detail.resolved ? `导航失败(id=${detail.id})` : '导航失败',
      message: '     ! 详情页导航失败（page.goto 抛异常，页面未加载成功）——已计入失败。',
    };
  }
  if (detail.reason === 'invalid') {
    return {
      symbol: '✗',
      failed: true,
      note: `解析失效(status=${detail.status ?? '?'})`,
      message: `     ! 详情页 id 解析失效：runner 对端点/形状的假设不成立（status=${detail.status ?? '?'}）——已计入失败。`,
    };
  }
  if (detail.resolved) {
    if (status === 404) {
      return {
        symbol: '✗',
        failed: true,
        note: `id=${detail.id} 却 404`,
        message: `     ! 接口称 id=${detail.id} 存在，页面却返回 404——这是真 bug，已计入失败。`,
      };
    }
    return { symbol: '✓', failed: false, note: `id=${detail.id}`, message: null };
  }
  if (detail.reason === 'backend-down') {
    return {
      symbol: '⚠',
      failed: false,
      note: '后端未起',
      message: `     ⚠ 该页实际未被覆盖：后端未起，无法解析真实 id。用 ${detail.env}=<真实 id> 指定，或先起后端再跑。`,
    };
  }
  return {
    symbol: '⚠',
    failed: false,
    note: '该资源暂无数据',
    message: `     ⚠ 该页实际未被覆盖：该资源暂无数据（列表为空），回退到 id=1。用 ${detail.env}=<真实 id> 指定。`,
  };
}

// 后端未起 / SSR 取数失败时，前端会打印 fetch failed / ERR_CONNECTION_REFUSED 之类的
// console.error——这是数据层问题，不是页面渲染崩溃。把这些"网络噪声"与真正的
// 运行时错误区分开：网络噪声只警告，不判失败；pageerror（未捕获异常）与真正的
// console.error 才判失败。这样后端没起时 runner 仍能验证"页面没崩"，后端就绪时
// 又能暴露真实问题。
function isNetworkNoise(s) {
  return /ERR_CONNECTION_REFUSED|fetch failed|Failed to load resource|Failed to fetch/i.test(s);
}

// OP-87：这里曾有一条 `isDevOnlyNotFoundNoise(s, status)`，用来把 dev 下 404 页面多出来的
// React 警告 `Encountered a script tag while rendering React component` 当噪声屏蔽掉
// （来源是 dev 专用的回退路径——服务端渲染出错 → 回退客户端渲染——把根布局的内联 `<script>`
// 在客户端重建一遍）。**该警告的根因已修**：根布局里那个不带 `type` 的
// `window.__NEXT_LANGUAGE__` 内联脚本已删除（它本来就全仓只写不读，是死代码）。
//
// 所以这条屏蔽**必须一起删掉**，不能"留作防御"：它屏蔽不到任何现存噪声，却会在有人把内联
// `<script>` 加回根布局时**替我们把回归静音**——"失效的守卫比没有守卫更危险"。现在
// 这条警告一旦出现就是真回归，直接判失败（loud 优于 silent）。
//
// 对照实验（2026-09-22，dev server + 无头 Chrome，不过滤 console）：
//   脚本存在时 /products/99999、/cases/99999、/news/99999 各命中 1 次；
//   删掉后同三个 URL 全部归零；纯 404 路由 /this-route-does-not-exist 两种状态都是 0
//   （它不走 dev 回退路径，本来就不触发）。

function findChrome() {
  if (process.env.SMOKE_CHROME) return process.env.SMOKE_CHROME;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    (process.env.LOCALAPPDATA || '') + '/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  try {
    // 用顶层 import 的 execSync，不用 `require()`：本文件是 ESM（.mjs），
    // 混用 require 会让 eslint 的 @typescript-eslint/no-require-imports 报 error，
    // 而 CI 的门禁口径是 "lint 0 errors" —— 也就是说这一行会让 CI 一直是红的。
    return execSync('which google-chrome || which chromium || which chromium-browser 2>/dev/null')
      .toString()
      .trim();
  } catch {
    return null;
  }
}

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return true;
    } catch {
      // 连不上，继续等
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('✗ 未找到 Chrome/Chromium。请安装 Chrome，或用 SMOKE_CHROME 指向其可执行文件。');
    process.exit(2);
  }

  let devChild = null;
  let targetUrl = BASE;
  if (START_DEV) {
    targetUrl = DEV_URL;
    const nextBin = path.join(process.cwd(), 'node_modules/next/dist/bin/next');
    console.log(`▶ 启动 dev server (port ${DEV_PORT})…`);
    // 用当前 node 二进制起 next，避免 Windows 下 PATH 里 node 解析歧义
    devChild = spawn(process.execPath, [nextBin, 'dev', '-p', String(DEV_PORT)], {
      cwd: process.cwd(),
      stdio: 'ignore',
      shell: true,
    });
    const ready = await waitForServer(targetUrl, 120000);
    if (!ready) {
      console.error('✗ dev server 在 120s 内未就绪');
      devChild.kill('SIGTERM');
      process.exit(3);
    }
    console.log('✓ dev server 就绪');
  }

  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  // 详情页 id 先解析：后端没起时 ECONNREFUSED 会立刻降级，不会阻塞。
  // 端点按后端实际路由来（见文件头注释）：产品走 /api/products，案例/新闻走 /api/public/*。
  const productDetail = await resolveDetailId('/api/products?size=1', 'SMOKE_PRODUCT_ID', '产品');
  const caseDetail = await resolveDetailId('/api/public/cases', 'SMOKE_CASE_ID', '案例');
  const newsDetail = await resolveDetailId('/api/public/news', 'SMOKE_NEWS_ID', '新闻');

  const PAGES = [
    { path: '/', name: '首页' },
    { path: '/products', name: '产品列表' },
    { path: `/products/${productDetail.id}`, name: '产品详情', detail: productDetail },
    { path: '/cases', name: '案例' },
    { path: `/cases/${caseDetail.id}`, name: '案例详情', detail: caseDetail },
    { path: '/news', name: '新闻' },
    { path: `/news/${newsDetail.id}`, name: '新闻详情', detail: newsDetail },
    { path: '/admin', name: '后台（应重定向到登录页）' },
  ];

  const results = [];
  for (const p of PAGES) {
    const page = await browser.newPage();
    const errors = [];
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => {
      const s = 'pageerror: ' + e.message;
      errors.push(s);
      pageErrors.push(s);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const s = 'console.error: ' + m.text();
        errors.push(s);
        consoleErrors.push(s);
      }
    });
    try {
      const resp = await page.goto(targetUrl + p.path, {
        waitUntil: 'networkidle2',
        timeout: 30000,
      });
      const status = resp.status();
      const title = await page.title();
      const hasContent = await page.$('main, h1');
      /* OP-89：页面必须真的水合。现有判据全部建立在"页面是活的"之上，而完全没水合时
         SSR 静态 HTML 一样 status<500、一样有 <main>/<h1>、一样没有运行时错误 ——
         "渲染不崩"会在页面根本没跑起来的情况下判绿。 */
      const hydrationMsg = (await waitForHydration(page)) ? null : noHydrationMessage(targetUrl);
      if (hydrationMsg) errors.push(hydrationMsg);
      // 噪声只剩一类：网络层（后端未起 / 资源 404）。pageerror 永不静音。
      // OP-87：此前这里还额外放行过 dev 下 404 页的那条 script 警告，根因已修、屏蔽已删
      // （见文件上方注释）——现在它一旦出现即判失败。
      const realErrors = [
        ...pageErrors,
        ...consoleErrors.filter((s) => !isNetworkNoise(s)),
        ...(hydrationMsg ? [hydrationMsg] : []),
      ];
      // 200 且能渲染主体 → PASS；3xx 重定向（如 /admin → /login）视为 auth guard 生效 → PASS；
      // 404（资源不存在，页面自身渲染 not-found）→ PASS；500 → FAIL；
      // 存在非噪声的运行时错误（pageerror / 真实 console.error）→ FAIL（页面崩了）
      const ok = status < 500 && (status !== 200 || (title && hasContent)) && realErrors.length === 0;
      results.push({ ...p, status, title, ok, errors });
    } catch (e) {
      results.push({ ...p, status: 'ERR', title: '', ok: false, errors: [e.message] });
    }
    await page.close();
  }

  await browser.close();
  if (devChild) devChild.kill('SIGTERM');

  // 详情页的解析状态参与最终判据：reason='invalid'（runner 假设失效）或
  // 「resolved 却 404」（接口称该 id 存在、页面却渲染 not-found）→ 计失败。
  for (const r of results) {
    if (!r.detail) continue;
    r.detailState = detailStatus(r.detail, r);
    if (r.detailState.failed) r.ok = false;
  }

  let failed = 0;
  for (const r of results) {
    const tag = r.ok ? 'PASS' : 'FAIL';
    if (!r.ok) failed++;
    console.log(`[${tag}] ${r.name} ${r.path} — status=${r.status} title=${JSON.stringify(r.title)}`);
    r.errors.forEach((e) => {
      const warn = isNetworkNoise(e);
      console.log(`     ${warn ? '⚠' : '! '} ${e}`);
    });
    // 详情页：⚠（未覆盖，不计失败）与 ✗（假设失效 / 接口称存在却 404，已计失败）分开打印。
    if (r.detail && r.detailState.message) console.log(r.detailState.message);
  }

  // 覆盖率总结：三种状态（✓ / ⚠ / ✗）一眼可分；✗ 已在上面的循环里计入 failed。
  const detailSummary = results
    .filter((r) => r.detail)
    .map((r) => `${r.detail.label} ${r.detailState.symbol}(${r.detailState.note})`)
    .join(' / ');
  console.log(`详情页覆盖：${detailSummary}`);
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(3);
});
