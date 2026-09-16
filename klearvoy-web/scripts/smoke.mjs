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
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const BASE = (process.env.SMOKE_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const START_DEV = process.env.SMOKE_START_DEV === '1';
const DEV_PORT = 3210; // 自动起 server 时用的端口，避免覆盖用户正在跑的 3000
const DEV_URL = `http://localhost:${DEV_PORT}`;

// OP-13 点名的关键页 + 详情页 + /admin（验证前端 auth guard 不崩、能落到登录页）
const PAGES = [
  { path: '/', name: '首页' },
  { path: '/products', name: '产品列表' },
  { path: '/products/1', name: '产品详情' },
  { path: '/cases', name: '案例' },
  { path: '/news', name: '新闻' },
  { path: '/admin', name: '后台（应重定向到登录页）' },
];

// 后端未起 / SSR 取数失败时，前端会打印 fetch failed / ERR_CONNECTION_REFUSED 之类的
// console.error——这是数据层问题，不是页面渲染崩溃。把这些"网络噪声"与真正的
// 运行时错误区分开：网络噪声只警告，不判失败；pageerror（未捕获异常）与真正的
// console.error 才判失败。这样后端没起时 runner 仍能验证"页面没崩"，后端就绪时
// 又能暴露真实问题。
function isNetworkNoise(s) {
  return /ERR_CONNECTION_REFUSED|fetch failed|Failed to load resource|Failed to fetch/i.test(s);
}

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

  const results = [];
  for (const p of PAGES) {
    const page = await browser.newPage();
    const errors = [];
    const realErrors = [];
    page.on('pageerror', (e) => {
      const s = 'pageerror: ' + e.message;
      errors.push(s);
      realErrors.push(s);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const s = 'console.error: ' + m.text();
        errors.push(s);
        // 后端未起造成的取数失败是网络噪声（警告），不算渲染崩溃
        if (!isNetworkNoise(s)) realErrors.push(s);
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
      // 200 且能渲染主体 → PASS；3xx 重定向（如 /admin → /login）视为 auth guard 生效 → PASS；500 → FAIL；
      // 存在非网络噪声的运行时错误（pageerror / 真实 console.error）→ FAIL（页面崩了）
      const ok = status < 500 && (status !== 200 || (title && hasContent)) && realErrors.length === 0;
      results.push({ ...p, status, title, ok, errors });
    } catch (e) {
      results.push({ ...p, status: 'ERR', title: '', ok: false, errors: [e.message] });
    }
    await page.close();
  }

  await browser.close();
  if (devChild) devChild.kill('SIGTERM');

  let failed = 0;
  for (const r of results) {
    const tag = r.ok ? 'PASS' : 'FAIL';
    if (!r.ok) failed++;
    console.log(`[${tag}] ${r.name} ${r.path} — status=${r.status} title=${JSON.stringify(r.title)}`);
    r.errors.forEach((e) => {
      const warn = isNetworkNoise(e);
      console.log(`     ${warn ? '⚠' : '! '} ${e}`);
    });
  }
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(3);
});
