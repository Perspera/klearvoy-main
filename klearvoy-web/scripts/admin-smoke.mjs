/**
 * 后台页面回归冒烟 runner（OP-12 固化）
 *
 * 背景：OP-12 把后台 11 个页面的取数统一收敛到 `lib/useAdminFetch.ts`。这类改动的坏法
 * 全在**页面接线**上——取数 Promise 没有终态（一直转圈）、改了筛选不再重新取数、
 * 分页点了没反应、错误态丢失。`tsc` 与单测都抓不到这些，而"登录后台逐页点一遍"
 * 此前只能人工做（OP-12 的备注就写着"需登录后台逐页回归"）。
 *
 * 两种模式：
 * - **打桩模式（默认）**：`page.setRequestInterception` 拦下 `/api/**` 返回固定 fixture。
 *   不需要后端、不需要管理员密码，断言"数据真渲染出来"（fixture 里带页码标记）。
 * - **联调模式（`SMOKE_ADMIN_LIVE=1` + `SMOKE_ADMIN_TOKEN=<JWT>`）**：不拦请求，直接打真实后端。
 *   用来补打桩模式**验不到**的那一半：真实响应形状与加载器读的字段是否一致
 *   （fixture 是手写的，形状写错了打桩测试照样绿）。
 *
 * 每个页面断言四件事：
 * 1. 渲染不崩（无 pageerror / 无真实 console.error）；
 * 2. **取数有终态**：骨架（`.animate-pulse`）与"加载中"最终消失；
 * 3. 数据真的渲染出来了（打桩模式断言 fixture 标记；联调模式断言"有数据行或明确空态"且无失败文案）；
 * 4. 分页页点「下一页」后能取到第 2 页（联调模式下若只有一页则跳过）。
 *
 * 用法：
 *   SMOKE_START_DEV=1 npm run smoke:admin                  # 打桩模式，自动起 dev server
 *   npm run smoke:admin                                    # 打桩模式，连已有 server（默认 3000）
 *   SMOKE_ADMIN_LIVE=1 SMOKE_ADMIN_TOKEN=<JWT> SMOKE_START_DEV=1 npm run smoke:admin   # 联调模式
 *   SMOKE_ADMIN_BASE_URL=http://localhost:3000 npm run smoke:admin
 *   SMOKE_CHROME=/path/to/chrome npm run smoke:admin
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import { waitForHydration, noHydrationMessage } from './hydration.mjs';

const BASE = (process.env.SMOKE_ADMIN_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const START_DEV = process.env.SMOKE_START_DEV === '1';
const DEV_PORT = 3211; // 与 smoke.mjs 的 3210 错开，避免同时跑时抢端口
const DEV_URL = `http://localhost:${DEV_PORT}`;

/** 联调模式：不拦请求、打真实后端。需要 `SMOKE_ADMIN_TOKEN`（管理员 JWT）。 */
const LIVE = process.env.SMOKE_ADMIN_LIVE === '1';
const LIVE_TOKEN = process.env.SMOKE_ADMIN_TOKEN || '';

/** 注入的登录态：形状必须满足 lib/auth.tsx 的 isValidUser（id 数字 + email/name/role 字符串）。 */
const ADMIN_USER = { id: 1, email: 'admin@klearvoy.com', name: '测试管理员', role: 'ADMIN' };

function findChrome() {
  if (process.env.SMOKE_CHROME) return process.env.SMOKE_CHROME;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    (process.env.LOCALAPPDATA || '') + '/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  try {
    return execSync('which google-chrome || which chromium 2>/dev/null').toString().trim();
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
      // 还没起来，继续等
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

// ── fixture：按路径返回后台各接口的形状（字段取自 lib/api.ts 的响应类型） ──────────
const NOW = '2026-09-01T10:00:00';

function paged(content) {
  return { content, totalElements: content.length * 3, totalPages: 3 };
}

/** 列表项都带页码标记（P1/P2），用来断言"翻页后换了一批数据"。 */
function fixtureFor(url) {
  const page = Number(new URL(url).searchParams.get('page') || 0) + 1;
  const t = (name) => `P${page}-${name}`;

  if (url.includes('/api/contacts')) {
    return paged([{ id: 1, name: t('张三'), email: 'a@b.com', phone: '1', company: 'ACME', subject: '询价', message: 'm', status: 'PENDING', createdAt: NOW }]);
  }
  if (url.includes('/api/admin/cases')) {
    return paged([{ id: 1, sector: 'office', image: '', status: 'PUBLISHED', sortOrder: 1, createdAt: NOW, version: 0, translations: { zh: { title: t('案例'), description: 'd', reviewStatus: 'reviewed' }, en: { title: 'case', description: 'd', reviewStatus: 'reviewed' } } }]);
  }
  if (url.includes('/api/admin/news')) {
    return paged([{ id: 1, category: 'product', image: '', status: 'PUBLISHED', featured: true, sortOrder: 1, publishedAt: NOW, createdAt: NOW, version: 0, translations: { zh: { title: t('新闻'), summary: 's', content: 'c', reviewStatus: 'reviewed' }, en: { title: 'news', summary: 's', content: 'c', reviewStatus: 'reviewed' } } }]);
  }
  if (url.includes('/api/files/admin/list')) {
    return paged([{ id: 1, originalName: t('文档.pdf'), fileUrl: null, filePath: 'p', fileType: 'application/pdf', businessType: 'document', fileSize: 2048, suffix: 'pdf', createdAt: NOW, sensitive: true }]);
  }
  if (url.includes('/api/admin/logs')) {
    return paged([{ id: 1, operatorId: 1, operatorName: '管理员', action: 'CREATE', targetType: 'PRODUCT', targetId: 1, targetName: t('产品'), detail: 'd', ip: '127.0.0.1', createdAt: NOW }]);
  }
  if (url.includes('/api/products/admin/list')) {
    return paged([{ id: 1, companyCode: 'K-001', installationMethod: 'i', material: 'm', materialName: '材质A', seriesId: 1, seriesSlug: 'series-a', seriesTranslations: { zh: { name: '系列A' } }, subtype: 's', status: '正常', imagePath: '', images: [], createdAt: NOW, updatedAt: NOW, version: 0, translations: { zh: { name: t('产品'), description: '' }, en: { name: 'prod', description: '' } } }]);
  }
  if (/\/api\/products\/admin\/\d+/.test(url)) {
    return { id: 1, companyCode: 'K-001', installationMethod: 'i', material: 'm', materialName: '材质A', seriesId: 1, seriesSlug: 'series-a', seriesTranslations: { zh: { name: '系列A' } }, subtype: 's', status: '正常', imagePath: '', images: [], createdAt: NOW, updatedAt: NOW, version: 0, translations: { zh: { name: '产品详情', description: '' }, en: { name: 'prod', description: '' } } };
  }
  if (url.includes('/api/admin/users')) {
    return paged([{ id: 1, email: 'u@b.com', name: t('用户'), company: 'ACME', country: 'CN', role: 'USER', enabled: true, createdAt: NOW }]);
  }
  // 翻译管理页（B11 第 7 批）：provider 概览 + series 管理端读（含 draft）。
  // ⚠️ `/api/series/admin/list` 必须排在下面的 `/api/series` 之前——后者用的是 includes 匹配。
  if (url.includes('/api/admin/translations/providers')) {
    return { enabled: true, configuredProvider: 'stub', activeProvider: 'stub-provider', model: 'stub-model' };
  }
  if (url.includes('/api/series/admin/list')) {
    return [{ id: 1, slug: 'series-a', version: 0, translations: { zh: { name: t('系列'), description: 'd', reviewStatus: 'reviewed' }, ru: { name: 'Серия', description: 'd', reviewStatus: 'draft' } } }];
  }
  if (url.includes('/api/series')) return [{ id: 1, slug: 'series-a', version: 0, translations: { zh: { name: '系列A', description: 'd' } } }];
  if (url.includes('/api/materials')) return [{ code: 'm', name: '材质A' }];
  if (url.includes('/api/installation-methods')) return [{ code: 'i', name: '安装A' }];
  // 三个分类字典：产品表单页会拉它们，缺了会 `data.map is not a function`
  // （落到函数末尾的 `return {}`，而前端期望的是数组）。
  // 顺序要求：admin/list 必须排在公开读之前，否则 includes 会误命中。
  if (url.includes('/api/product-categories/admin/list')) {
    return [{ id: 1, code: 'wardrobe', sortOrder: 1, version: 0, translations: { zh: { name: t('类目'), description: 'd', reviewStatus: 'reviewed' } } }];
  }
  if (url.includes('/api/product-categories')) {
    return [{ id: 1, code: 'wardrobe', sortOrder: 1, version: 0, translations: { zh: { name: '类目A', description: 'd', reviewStatus: 'reviewed' } } }];
  }
  if (url.includes('/api/product-styles/admin/list')) {
    return [{ id: 1, code: 'modern', sortOrder: 1, version: 0, translations: { zh: { name: t('风格'), description: 'd', reviewStatus: 'reviewed' } } }];
  }
  if (url.includes('/api/product-styles')) {
    return [{ id: 1, code: 'modern', sortOrder: 1, version: 0, translations: { zh: { name: '风格A', description: 'd', reviewStatus: 'reviewed' } } }];
  }
  if (url.includes('/api/surface-finishes/admin/list')) {
    return [{ id: 1, code: 'brushed', sortOrder: 1, version: 0, translations: { zh: { name: t('表面'), description: 'd', reviewStatus: 'reviewed' } } }];
  }
  if (url.includes('/api/surface-finishes')) {
    return [{ id: 1, code: 'brushed', sortOrder: 1, version: 0, translations: { zh: { name: '表面A', description: 'd', reviewStatus: 'reviewed' } } }];
  }
  if (url.includes('/api/admin/settings')) {
    return {
      groups: {
        SITE: [{ key: 'site.name', value: 'Klearvoy', type: 'STRING', group: 'SITE', label: '站点名称', description: 'd', updatedAt: NOW }],
        UPLOAD: [{ key: 'upload.max', value: '10', type: 'NUMBER', group: 'UPLOAD', label: '上传上限', description: 'd', updatedAt: NOW }],
        SECURITY: [{ key: 'security.audit', value: 'true', type: 'BOOLEAN', group: 'SECURITY', label: '审计', description: 'd', updatedAt: NOW }],
      },
    };
  }
  return {};
}

/**
 * `expect`：打桩模式要断言的 fixture 标记；`liveExpect`：联调模式要断言的文案（可省略）。
 * `list`：该页是否渲染列表（联调模式据此断言"有数据行或明确空态"）；`listSelector` 默认表格行，
 *   文件库默认是网格视图（渲染的是 div 不是 table）。
 * `paged`：该页是否有分页 UI（联调模式下若只有一页会自动跳过翻页断言）。
 *
 * 注意：input 的 value 不在 innerText 里，所以设置页断言的是 label 文案而不是值。
 */
/** 联调模式下编辑页要用**真实存在**的产品 id（库里的 id 不是从 1 开始的）。 */
const EDIT_PRODUCT_ID = process.env.SMOKE_ADMIN_PRODUCT_ID || '5';

const PAGES = [
  { path: '/admin', name: '仪表盘', expect: '概览', liveExpect: '概览', list: false, paged: false },
  { path: '/admin/products', name: '产品管理', expect: 'P1-产品', liveExpect: null, list: true, paged: true },
  { path: '/admin/products?created=1', name: '产品管理（创建成功提示）', expect: '产品创建成功', liveExpect: '产品创建成功', list: false, paged: false },
  { path: `/admin/products/${EDIT_PRODUCT_ID}/edit`, name: '产品编辑', expect: '产品详情', liveExpect: '编辑产品', list: false, paged: false },
  // OP-77 顺带修掉的一处：这一页的 `creator` 缺失时会走新增的显式中断分支（见该页注释），
  // 页面上多了一条错误横幅 —— 加进页表是为了让"这页还渲染得出来"有回归。
  { path: '/admin/products/new', name: '产品新增', expect: '添加产品', liveExpect: '添加产品', list: false, paged: false },
  { path: '/admin/cases', name: '案例管理', expect: 'P1-案例', liveExpect: null, list: true, paged: true },
  { path: '/admin/news', name: '新闻管理', expect: 'P1-新闻', liveExpect: null, list: true, paged: true },
  // 本页的行渲染在 `<div className="space-y-4">` 内（不是 `<table>`），默认选择器 `tbody tr` 恒命中 0
  // → 联调模式会假报「列表页既没有数据行、也没有空态文案」。与 /admin/files 同样用 listSelector 覆盖。
  { path: '/admin/translations', name: '翻译管理', expect: '翻译管理', liveExpect: '翻译管理', list: true, listSelector: '[class*="space-y-4"] > div', paged: false },
  { path: '/admin/contacts', name: '联系表单', expect: 'P1-张三', liveExpect: null, list: true, paged: false },
  { path: '/admin/dict', name: '字典管理', expect: '系列A', liveExpect: null, list: true, paged: false },
  { path: '/admin/files', name: '文件库', expect: 'P1-文档.pdf', liveExpect: null, list: true, listSelector: '[class*="grid-cols-2"] > div', paged: true },
  { path: '/admin/logs', name: '操作日志', expect: 'P1-产品', liveExpect: null, list: true, paged: true },
  { path: '/admin/users', name: '用户管理', expect: 'P1-用户', liveExpect: null, list: true, paged: true },
  { path: '/admin/settings', name: '系统设置', expect: '站点名称', liveExpect: null, list: false, paged: false },
];

/** 各页的取数失败文案（联调模式下出现任一即判失败）。 */
const FAILURE_TEXT = /获取[^\n]{0,16}失败|加载仪表盘数据失败|操作失败/;

function isNetworkNoise(s) {
  return /ERR_CONNECTION_REFUSED|fetch failed|Failed to load resource|Failed to fetch/i.test(s);
}

const bodyText = (page) => page.evaluate(() => document.body.innerText);

/** 等待"取数有终态"：骨架与"加载中"都不再出现。 */
async function waitSettled(page, timeout = 10000) {
  await page.waitForFunction(
    () => !document.querySelector('.animate-pulse') && !document.body.innerText.includes('加载中'),
    { timeout },
  );
}

/** 等页面上出现某段文本（翻页等异步结果）。 */
function waitForText(page, text, timeout = 10000) {
  return page.waitForFunction((m) => document.body.innerText.includes(m), { timeout }, text);
}

/** 联调模式的翻页断言：只有一页时跳过（不把"数据量不够"当成失败）。 */
async function checkPagination(page, failures, notes) {
  const state = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '下一页');
    return btn ? { found: true, disabled: btn.disabled } : { found: false };
  });
  if (!state.found || state.disabled) {
    notes.push('只有一页，跳过翻页断言');
    return;
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '下一页');
    btn.click();
  });
  try {
    await waitForText(page, '第 2');
    notes.push('翻页取到第 2 页');
  } catch {
    failures.push('点「下一页」后页码没有变到第 2 页');
  }
  await waitSettled(page);
}

async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('✗ 未找到 Chrome/Chromium。请安装 Chrome，或用 SMOKE_CHROME 指向其可执行文件。');
    process.exit(2);
  }
  if (LIVE && !LIVE_TOKEN) {
    console.error('✗ 联调模式（SMOKE_ADMIN_LIVE=1）必须提供 SMOKE_ADMIN_TOKEN=<管理员 JWT>，否则会静默测出一堆登录页。');
    process.exit(2);
  }
  console.log(LIVE ? '▶ 模式：联调（真实后端，不拦请求）' : '▶ 模式：打桩（拦截 /api/** 返回 fixture）');

  let devChild = null;
  let targetUrl = BASE;
  if (START_DEV) {
    targetUrl = DEV_URL;
    const nextBin = path.join(process.cwd(), 'node_modules/next/dist/bin/next');
    console.log(`▶ 启动 dev server (port ${DEV_PORT})…`);
    devChild = spawn(process.execPath, [nextBin, 'dev', '-p', String(DEV_PORT)], {
      cwd: process.cwd(),
      stdio: 'ignore',
      shell: true,
    });
    if (!(await waitForServer(targetUrl, 120000))) {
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
  for (const spec of PAGES) {
    const page = await browser.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !isNetworkNoise(m.text())) problems.push('console.error: ' + m.text());
    });

    // 注入登录态（localStorage Bearer 模式：NEXT_PUBLIC_API_URL 是绝对地址时生效）
    const token = LIVE ? LIVE_TOKEN : 'smoke-token';
    await page.evaluateOnNewDocument((t, user) => {
      localStorage.setItem('authToken', t);
      localStorage.setItem('authUser', JSON.stringify(user));
    }, token, ADMIN_USER);

    if (!LIVE) {
      // 网络层打桩：/api/** 一律返回 fixture，浏览器侧 CORS 头一并补齐
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const url = req.url();
        if (!url.includes('/api/')) return req.continue();
        const cors = {
          'access-control-allow-origin': targetUrl,
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': 'authorization,content-type',
          'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
        };
        if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: cors, body: '' });
        req.respond({
          status: 200,
          headers: { ...cors, 'content-type': 'application/json' },
          body: JSON.stringify({ success: true, message: 'ok', data: fixtureFor(url) }),
        });
      });
    }

    const failures = [];
    const notes = [];
    try {
      const resp = await page.goto(targetUrl + spec.path, { waitUntil: 'networkidle2', timeout: 30000 });
      if (resp.status() >= 400) failures.push(`HTTP ${resp.status()}`);
      // 仍在登录页 = 登录态注入没生效，后面的断言都没有意义
      if (page.url().includes('/login')) failures.push('被重定向到 /login（登录态注入失效）');

      /* OP-89：先确认页面真的水合了。
         没水合时下面每一条断言都必然失败，且失败文案会指向"页面上没有某段文本"——
         看起来像页面文案写错，真因却在客户端 JS 没跑（典型：访问 origin 与 dev origin
         不一致，Next 16 拦掉跨源 /_next dev 资源）。这条守卫把那个误导性表象掐掉。 */
      if (!(await waitForHydration(page))) failures.push(noHydrationMessage(targetUrl));

      await waitSettled(page);
      notes.push('取数已终态');

      const text = await bodyText(page);
      if (LIVE) {
        // 真实后端：出现取数失败文案 = 加载器读错了响应形状（打桩模式抓不到这类问题）
        const bad = text.match(FAILURE_TEXT);
        if (bad) failures.push(`页面上出现取数失败文案「${bad[0]}」`);
        if (spec.liveExpect && !text.includes(spec.liveExpect)) {
          failures.push(`页面上找不到期望文本「${spec.liveExpect}」`);
        }
        if (spec.list) {
          const sel = spec.listSelector || 'tbody tr';
          const rows = await page.evaluate((s) => document.querySelectorAll(s).length, sel);
          if (rows === 0 && !/暂无|没有匹配/.test(text)) {
            failures.push('列表页既没有数据行、也没有空态文案');
          } else {
            notes.push(rows > 0 ? `渲染出 ${rows} 行数据` : '空态文案正常（该表无数据）');
          }
        }
        if (spec.paged) await checkPagination(page, failures, notes);
      } else {
        if (!text.includes(spec.expect)) failures.push(`页面上找不到期望文本「${spec.expect}」`);
        if (spec.paged) {
          const clicked = await page.evaluate(() => {
            const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '下一页');
            if (!btn || btn.disabled) return false;
            btn.click();
            return true;
          });
          if (!clicked) failures.push('找不到可用的「下一页」按钮');
          else {
            try {
              await waitForText(page, 'P2-');
              notes.push('翻页取到第 2 页');
            } catch {
              failures.push('点「下一页」后没看到第 2 页数据');
            }
            await waitSettled(page);
          }
        }
      }
    } catch (e) {
      failures.push('异常: ' + e.message);
    }
    await page.close();
    results.push({ ...spec, failures, notes, problems });
  }

  await browser.close();
  if (devChild) devChild.kill('SIGTERM');

  let failed = 0;
  for (const r of results) {
    const ok = r.failures.length === 0 && r.problems.length === 0;
    if (!ok) failed++;
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${r.name} ${r.path}`);
    r.notes.forEach((n) => console.log(`     · ${n}`));
    r.failures.forEach((f) => console.log(`     ✗ ${f}`));
    r.problems.forEach((p) => console.log(`     ! ${p}`));
  }
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(3);
});
