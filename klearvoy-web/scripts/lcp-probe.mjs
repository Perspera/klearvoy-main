/**
 * 远程图 LCP 探针（OP-67 的"可先行准备"件）
 *
 * 目的：把"远程图一律 unoptimized → 每张拉原图"这件事**量出来**，而不是凭印象判断。
 * 预发环境到位前先写好，届时一条命令出数；本地也能跑，但**本地读数不能代表生产**
 * （本机到 OSS 的网络与真实用户差得远，绝对延迟不可用；只有"同一环境下的 A/B 方向"可用）。
 *
 * 用法：
 *   npm run lcp -- http://localhost:3000/products
 *   npm run lcp -- http://localhost:3000/products --throttle=mobile --runs=5
 *   SMOKE_CHROME=/path/to/chrome npm run lcp -- <url>
 *
 * 输出每轮：**最大图片的字节数与完成时间**、TTFB、图片请求总数/总字节、其中 `_next/image`
 * 的请求数/字节/非 200 数；以及多轮中位数。
 *
 * ## 两条"读数不可信"的坑（都实测踩过，别改回去）
 *
 * 1. **跨域资源的 `transferSize` 会被浏览器归零**（OSS 没发 `Timing-Allow-Origin`）：
 *    用页面内 `performance.getEntriesByType('resource')` 找"最大图片"会**只看到同源那张**
 *    （实测错认成 30KB 的本地图，而真正的 3.2MB 跨域图读数是 0）。
 *    所以图片字节数与完成时间都从 **puppeteer 的 `requestfinished` 事件 + 响应头 `content-length`** 取。
 * 2. **无头 Chrome 里 LCP 条目取不到**（实测 `largest-contentful-paint` 条数 = 0，而
 *    first-paint / first-contentful-paint 都在、`visibilityState` 也是 visible）。
 *    因此 lab 里用"**最大图片完成时间**"当代理指标——对"远程图拉原图"这个问题足够敏感；
 *    真实 LCP 以 field 数据（CrUX / GA）为准，**别把这里的绝对值当 LCP**。
 *
 * ## 方法学要求（本仓踩过的坑）
 *
 * - **先做对照实验**：同一份代码连测两轮，差异应接近 0；差异很大说明读数不可信，别急着下结论。
 * - **受控 A/B**：用 git stash 或改一处开关切 `unoptimized`，别拿不同时间点的读数比。
 * - 每轮用**独立的新 context**（保证冷缓存），否则第二轮会命中图片缓存。
 * - **优化器的 7s 超时**在客户端只能看到"该请求非 200"这个代理信号，权威数字要去服务端日志里数。
 */

import fs from 'node:fs';
import { execSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const url = process.argv[2];
if (!url) {
  console.error('用法：node scripts/lcp-probe.mjs <url> [--throttle=mobile|none] [--runs=N]');
  process.exit(2);
}
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : fallback;
};
const RUNS = Number(arg('runs', '3'));
const THROTTLE = arg('throttle', 'none');

function findChrome() {
  if (process.env.SMOKE_CHROME) return process.env.SMOKE_CHROME;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    (process.env.LOCALAPPDATA || '') + '/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
  ];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  try {
    return execSync('which google-chrome || which chromium 2>/dev/null').toString().trim();
  } catch {
    return null;
  }
}

async function measureOnce(browser, targetUrl) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const images = [];
  const t0 = Date.now();

  // 用 requestfinished（响应体收完）而不是 response（只到响应头），并读响应头里的 content-length：
  // 跨域图片在页面内 Resource Timing 里 transferSize 为 0，只有这条路拿得到真实字节数。
  page.on('requestfinished', (req) => {
    if (req.resourceType() !== 'image') return;
    const res = req.response();
    if (!res) return;
    images.push({
      url: res.url(),
      status: res.status(),
      bytes: Number(res.headers()['content-length'] || 0),
      finishedAt: Date.now() - t0,
    });
  });

  if (THROTTLE === 'mobile') {
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (4 * 1024 * 1024) / 8,
      uploadThroughput: (1 * 1024 * 1024) / 8,
    });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true });
  }

  await page.evaluateOnNewDocument(() => {
    window.__lcp = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__lcp.push(entry.startTime);
    }).observe({ type: 'lcp', buffered: true });
  });

  const nav = await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2500));

  const perf = await page.evaluate(() => {
    const navEntry = performance.getEntriesByType('navigation')[0];
    const buffered = performance.getEntriesByType('largest-contentful-paint');
    const fromBuffer = buffered.length ? buffered[buffered.length - 1].startTime : null;
    const fromObserver = (window.__lcp || []).length ? window.__lcp[window.__lcp.length - 1] : null;
    return { lcp: fromBuffer ?? fromObserver, ttfb: navEntry ? navEntry.responseStart - navEntry.requestStart : null };
  });

  await context.close();

  const biggest = [...images].sort((a, b) => b.bytes - a.bytes)[0] || null;
  const optimizer = images.filter((x) => x.url.includes('/_next/image'));
  return {
    status: nav ? nav.status() : 0,
    ...perf,
    images,
    biggest,
    optimizerCount: optimizer.length,
    optimizerBytes: optimizer.reduce((a, x) => a + x.bytes, 0),
    optimizerFailed: optimizer.filter((x) => x.status !== 200).length,
  };
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('✗ 未找到 Chrome/Chromium；用 SMOKE_CHROME 指定');
    process.exit(2);
  }
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  console.log(`▶ ${url}（节流=${THROTTLE}，${RUNS} 轮，每轮独立 context 保证冷缓存）`);
  const runs = [];
  for (let i = 1; i <= RUNS; i++) {
    const r = await measureOnce(browser, url);
    const bytes = r.images.reduce((a, x) => a + x.bytes, 0);
    console.log(
      `  第 ${i} 轮  最大图片 ${r.biggest ? `${Math.round(r.biggest.bytes / 1024)}KB@${r.biggest.finishedAt}ms` : 'n/a'}` +
        `  图片 ${r.images.length} 张/${(bytes / 1024).toFixed(0)}KB` +
        `  优化器 ${r.optimizerCount} 张/${(r.optimizerBytes / 1024).toFixed(0)}KB` +
        (r.optimizerFailed ? `  ⚠ 非 200：${r.optimizerFailed}` : '') +
        `  TTFB=${r.ttfb != null ? Math.round(r.ttfb) + 'ms' : 'n/a'}` +
        `  LCP=${r.lcp != null ? Math.round(r.lcp) + 'ms' : 'n/a（无头下取不到）'}`,
    );
    runs.push(r);
  }

  await browser.close();

  const bytes = runs.map((r) => r.images.reduce((a, x) => a + x.bytes, 0));
  const biggest = runs.map((r) => r.biggest).filter(Boolean);
  const finished = biggest.map((b) => b.finishedAt);
  console.log(`\n图片总字节中位数 ${(median(bytes) / 1024).toFixed(0)}KB`);
  if (biggest.length) {
    console.log(
      `最大图片：中位数 ${Math.round(median(biggest.map((b) => b.bytes)) / 1024)}KB，` +
        `完成时间中位数 ${Math.round(median(finished))}ms（范围 ${Math.min(...finished)}–${Math.max(...finished)}ms）`,
    );
  }
  const optimizerBytes = runs.map((r) => r.optimizerBytes);
  console.log(`走优化器的图片字节中位数 ${(median(optimizerBytes) / 1024).toFixed(0)}KB`);
  if (runs.some((r) => r.optimizerFailed > 0)) {
    console.log('⚠ 出现优化器非 200：这是 7s 超时/抓取失败的客户端信号，去服务端日志里核对');
  }
  if (!runs.some((r) => r.lcp != null)) {
    console.log('LCP：一条都没取到（无头 Chrome 的已知限制，见文件头注释）——用「最大图片完成时间」做代理');
  }
  console.log('（提醒：本地读数绝对值不代表生产；请用同环境下的 A/B 对比来下结论）');
}

main().catch((e) => {
  console.error(e);
  process.exit(3);
});
