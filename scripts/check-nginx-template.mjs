// 守卫：nginx 站点模板的关键指令不许被静默删改。
//
// 为什么需要它（OP-123，2026-10-07）：
//   本轮给 `deploy/nginx/klearvoy.conf` 补了三样东西，**每一样的失效都是静默的**：
//     ① `gzip on;` —— 删掉后站点照常工作，只是全部 JS/CSS/JSON 又变回明文传输；
//     ② `location /assets/` —— 删掉后请求退回 `location /` 由 Node 读盘再吐回，
//        页面看不出差别，只是 Node 白扛 56MB 视频的流量；
//     ③ upstream 的 **keepalive 三件套**（`upstream … keepalive N;` +
//        `proxy_http_version 1.1;` + `proxy_set_header Connection "";`）——
//        **漏任一条都不报错**，只是退化成"每请求新建连接"。
//   而这份模板**不常被读**（只在首次部署 / 改域名时才打开），所以"被谁顺手删掉"完全可能
//   长期无人发现。故用登记制守卫把这三样钉住。
//
// 规则（**登记制**：钉住"必须存在的形态"，与"禁止出现的形态"互补）：
//   R1 非注释文本里必须有 `gzip on;` + `gzip_vary on;` + `gzip_types` 且列出 ≥8 个类型。
//   R2 必须有 `location /assets/`，块内含 `alias` 或 `root`，且含缓存指令
//      （`expires` 或 `Cache-Control`）。
//   R3 每个 `upstream` 块内必须有 `keepalive`。
//   R4 **每个** `proxy_pass http://<upstream名>` 所在块必须同时含
//      `proxy_http_version 1.1;` 与 `proxy_set_header Connection "";`
//      —— 这条是 R4 里唯一"跨行配对"的判据，也是最容易漏的一条。
//   R5 **字幕目录的 MIME 覆盖**：必须有 `location /assets/videos/captions/` 且块内含
//      `types { text/vtt vtt; }`；**同时** `location /assets/` 里**不许**出现 `types`。
//      为什么单独一条：nginx 自带的 `mime.types` **不含 `vtt`**（逐行核过上游全文），
//      而 `<track>` 对 MIME 是硬要求 ⇒ 少了这条映射，6 个字幕文件会**静默**从"字幕"
//      变成"下载"（页面照常、字幕没了）。而 `types` 在 location 里是**覆盖**语义，
//      把这条挪到 `/assets/` 会反过来把 png/jpg/mp4/pdf 的映射全冲掉 —— 两个方向都要拦。
//
// 用法：
//   node scripts/check-nginx-template.mjs --self-test   # 先跑自检：坏样例必红、好样例必绿
//   node scripts/check-nginx-template.mjs               # 正式扫描
//
// ⚠️ 扫描根用 `import.meta.url` 定位，不用 `process.cwd()`（CI 与本机 cwd 不同）。
// ⚠️ 有**防空转下限**：看不到预期的 upstream / location / proxy_pass 数量，
//    判"扫描失效"而不是"没问题"（失效的守卫比没有守卫更危险——它会报绿）。
// ⚠️ **必须先剥注释**（§守卫设计 第 2 条）：本文件头部注释里为解释来龙去脉**故意写了**
//    `gzip on;`、`location /assets/`、`proxy_set_header Connection "";` 这些串，
//    不剥注释就会拿注释里的说明去"证明"配置还在 —— 那是**假绿**。

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, relative, sep } from 'node:path';

const REPO_ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const CONF = 'deploy/nginx/klearvoy.conf';

// ----------------------------------------------------------------- 剥注释
// nginx：引号外的 `#` 到行尾都是注释。涂成等长空白（保留换行），引号内原样保留。
export function stripComments(text) {
  const out = [];
  let quote = null;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (quote) {
      out.push(c);
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      out.push(c);
      quote = c;
      i += 1;
      continue;
    }
    if (c === '#') {
      while (i < n && text[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }
    out.push(c);
    i += 1;
  }
  return out.join('');
}

// 数一行的 `{` / `}`（跳过引号内的）
function countBraces(line) {
  let opens = 0;
  let closes = 0;
  let quote = null;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '{') opens += 1;
    else if (ch === '}') closes += 1;
  }
  return { opens, closes };
}

// 取以 startIdx 为起始行的块**体内文本**（不含该行本身与外层大括号）
function blockBody(lines, startIdx) {
  let depth = 0;
  const body = [];
  for (let j = startIdx; j < lines.length; j += 1) {
    const { opens, closes } = countBraces(lines[j]);
    depth += opens - closes;
    if (j === startIdx) {
      if (depth <= 0) return { body: '', endIdx: j }; // 单行块
      continue;
    }
    if (depth <= 0) return { body: body.join('\n'), endIdx: j };
    body.push(lines[j]);
  }
  return { body: body.join('\n'), endIdx: lines.length - 1 };
}

const UPSTREAM_RE = /^\s*upstream\s+([A-Za-z0-9_.-]+)\s*\{/;
const LOCATION_RE = /^\s*location\s+(?:=\s*|\^~\s*)?([^\s{]+)\s*\{/;
const PROXY_PASS_UPSTREAM_RE = /proxy_pass\s+http:\/\/([A-Za-z0-9_.-]+)\s*;/;

// ----------------------------------------------------------------- 审计
export function audit(confText) {
  const problems = [];
  const seen = { upstreams: 0, locations: 0, proxyToUpstream: 0, gzipTypes: 0 };

  const clean = stripComments(confText);
  const lines = clean.split('\n');

  // ---- 收集 upstream 与 location
  const upstreams = [];
  lines.forEach((line, idx) => {
    const m = line.match(UPSTREAM_RE);
    if (m) upstreams.push({ name: m[1], line: idx + 1, body: blockBody(lines, idx).body });
  });

  const locations = [];
  lines.forEach((line, idx) => {
    const m = line.match(LOCATION_RE);
    if (m) locations.push({ pattern: m[1], line: idx + 1, body: blockBody(lines, idx).body });
  });

  seen.upstreams = upstreams.length;
  seen.locations = locations.length;

  // ---- R1 gzip
  if (!/^\s*gzip\s+on\s*;/m.test(clean)) {
    problems.push({ rule: 'R1', line: 0, why: '缺 `gzip on;` —— 全部文本资源会退回明文传输' });
  }
  if (!/^\s*gzip_vary\s+on\s*;/m.test(clean)) {
    problems.push({ rule: 'R1', line: 0, why: '缺 `gzip_vary on;` —— 中间缓存可能把压缩版发给不支持 gzip 的客户端' });
  }
  const gt = clean.match(/gzip_types([\s\S]*?);/);
  if (!gt) {
    problems.push({ rule: 'R1', line: 0, why: '缺 `gzip_types` —— 只压 text/html，JS/CSS/JSON 仍不压' });
  } else {
    const types = gt[1]
      .split(/\s+/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('#'));
    seen.gzipTypes = types.length;
    if (types.length < 8) {
      problems.push({
        rule: 'R1',
        line: 0,
        why: `\`gzip_types\` 只列了 ${types.length} 个类型（下限 8）—— 疑似被删减`,
      });
    }
  }

  // ---- R2 location /assets/
  const assets = locations.filter((l) => l.pattern === '/assets/');
  if (assets.length !== 1) {
    problems.push({
      rule: 'R2',
      line: assets[0]?.line ?? 0,
      why: `\`location /assets/\` 应恰好 1 处，实际 ${assets.length} 处 —— 删掉后 56MB 视频会退回由 Node 读盘直吐`,
    });
  } else {
    const b = assets[0].body;
    if (!/\b(alias|root)\s+\S/.test(b)) {
      problems.push({ rule: 'R2', line: assets[0].line, why: '`location /assets/` 里没有 `alias` / `root`' });
    }
    if (!/\bexpires\s+\S|Cache-Control/.test(b)) {
      problems.push({
        rule: 'R2',
        line: assets[0].line,
        why: '`location /assets/` 里没有缓存指令（`expires` 或 `Cache-Control`）—— 静态资产会每次都回源',
      });
    }
  }

  // ---- R3 upstream 必须带 keepalive
  upstreams.forEach((u) => {
    if (!/^\s*keepalive\s+\d+\s*;/m.test(u.body)) {
      problems.push({
        rule: 'R3',
        line: u.line,
        why: `upstream \`${u.name}\` 里没有 \`keepalive N;\` —— 连接池失效，退化成每请求新建连接`,
      });
    }
  });

  // ---- R4 proxy_pass 到 upstream 的块必须配齐 keepalive 两件套
  const names = new Set(upstreams.map((u) => u.name));
  locations.forEach((l) => {
    const m = l.body.match(PROXY_PASS_UPSTREAM_RE);
    if (!m || !names.has(m[1])) return;
    seen.proxyToUpstream += 1;
    if (!/proxy_http_version\s+1\.1\s*;/.test(l.body)) {
      problems.push({
        rule: 'R4',
        line: l.line,
        why: `\`location ${l.pattern}\` 代理到 upstream \`${m[1]}\`，但缺 \`proxy_http_version 1.1;\` —— keepalive 静默失效`,
      });
    }
    if (!/proxy_set_header\s+Connection\s+""\s*;/.test(l.body)) {
      problems.push({
        rule: 'R4',
        line: l.line,
        why: `\`location ${l.pattern}\` 代理到 upstream \`${m[1]}\`，但缺 \`proxy_set_header Connection "";\` —— nginx 会塞 Connection: close，连接不可复用`,
      });
    }
  });

  // ---- R5 字幕目录的 MIME 覆盖（nginx 自带 mime.types 不含 vtt）
  const CAPTIONS = '/assets/videos/captions/';
  const captions = locations.filter((l) => l.pattern === CAPTIONS);
  if (captions.length !== 1) {
    problems.push({
      rule: 'R5',
      line: captions[0]?.line ?? 0,
      why: `\`location ${CAPTIONS}\` 应恰好 1 处，实际 ${captions.length} 处 —— 删掉后 .vtt 会按 default_type（octet-stream）发出，字幕**静默**失效`,
    });
  } else if (!/text\/vtt\s+vtt\s*;/.test(captions[0].body)) {
    problems.push({
      rule: 'R5',
      line: captions[0].line,
      why: `\`location ${CAPTIONS}\` 里缺 \`text/vtt vtt;\` —— nginx 自带 mime.types 不含 vtt，\`<track>\` 会加载失败（且不报错）`,
    });
  }
  // 反向：`types` 绝不许出现在 `/assets/` —— 覆盖语义会把 png/jpg/mp4/pdf 的映射一起冲掉
  const assetsLoc = locations.find((l) => l.pattern === '/assets/');
  if (assetsLoc && /\btypes\s*\{/.test(assetsLoc.body)) {
    problems.push({
      rule: 'R5',
      line: assetsLoc.line,
      why: '`location /assets/` 里出现了 `types` —— 它是**覆盖**语义，会冲掉 png/jpg/mp4/pdf 的 MIME 映射；vtt 的映射必须留在字幕子目录',
    });
  }

  // ---- R6 维护页（OP-132）
  // 停服窗口里 `release.sh deploy` 会先后停掉两个 upstream（后端门禁最长 150s、前端 90s），
  // 期间用户看到的是 nginx 默认的 502/504 —— 一句 "Bad Gateway" 对访客等于"站点挂了"。
  // 这套规则守的不是"有没有维护页"，而是**它会不会真的生效**：这四件事漏任一件，
  // 表现都是"配了维护页但用户还是看到 502"，且不报错。
  //
  // 判据只用剥过注释的 `clean`（本文件的注释里**故意**写着 `error_page` 等字样，
  // 拿原文匹配会假绿 —— 与文件头所述同一理由）。
  const errPage = clean.match(/^\s*error_page\s+([^;]*);/m);
  if (!errPage) {
    problems.push({
      rule: 'R6',
      line: 0,
      why: '缺 `error_page 502 503 504 …` —— 停服窗口内用户看到的是 nginx 默认的 502/504 错误页，而不是维护页',
    });
  } else {
    const args = errPage[1].trim().split(/\s+/);
    const codes = args.slice(0, -1);
    const target = args[args.length - 1];
    // ① 必须覆盖三个"上游挂了"的码
    for (const c of ['502', '503', '504']) {
      if (!codes.includes(c)) {
        problems.push({
          rule: 'R6',
          line: 0,
          why: `\`error_page\` 没覆盖 ${c} —— 该种停服表现仍会吐默认错误页`,
        });
      }
    }
    // ② **不许**把 404 也换成维护页：产品详情页找不到是 404，换成维护页会让用户
    //    以为站点在维护，而不是"这个产品没了"。
    if (codes.includes('404')) {
      problems.push({
        rule: 'R6',
        line: 0,
        why: '`error_page` 含 404 —— 详情页找不到会被说成"站点维护中"，把"内容不存在"误报成"服务不可用"',
      });
    }
    // ③ 跳转目标必须有对应的 location 接住。`error_page` 末参是**内部跳转的 URI**，
    //    会再走一遍 location 匹配；没人接就会掉进 `location /` 被代理给已经挂掉的
    //    upstream，形成 502 套 502（用户仍看不到维护页）。
    const catcher = locations.find((l) => l.pattern === target);
    if (!catcher) {
      problems.push({
        rule: 'R6',
        line: 0,
        why: `\`error_page\` 指向 ${target}，但**没有任何 location 接住它** —— 内部跳转会掉进 \`location /\` 再代理给已挂的 upstream，用户看到的仍是 502`,
      });
    } else {
      // ④ 接住它的 location 必须真指向维护页文件（`alias`/`root` 都算）
      if (!/\b(alias|root)\s+\S/.test(catcher.body)) {
        problems.push({
          rule: 'R6',
          line: catcher.line,
          why: `接 \`error_page\` 的 \`location ${target}\` 里没有 \`alias\` / \`root\` —— 维护页文件无处可寻`,
        });
      }
      // ⑤ 443 段那条必须带 `internal`：否则访客能拿 /maintenance.html 当正常页面直访，
      //    维护态就不再是一道门。80 段那条则**必须不带**（它正是 `return 503` 的落点）。
      if (target === '/maintenance.html' && !/^\s*internal\s*;/m.test(catcher.body)) {
        problems.push({
          rule: 'R6',
          line: catcher.line,
          why: `\`location ${target}\` 缺 \`internal;\` —— 访客可直访维护页，绕过维护标记`,
        });
      }
    }
    // ⑥ `error_page` 必须在 **server 层**（缩进 4 空格 = server 直属；8 空格 = 在
    //    location 里）。写进某个 location 只对那条 location 生效，其余路径照旧 502。
    const errLineIdx = lines.findIndex((l) => /^\s*error_page\s/.test(l));
    if (errLineIdx >= 0 && /^\s{8,}/.test(lines[errLineIdx])) {
      problems.push({
        rule: 'R6',
        line: errLineIdx + 1,
        why: '`error_page` 缩进 ≥8 空格 —— 它落在了某个 location 里，只对该 location 生效；必须写在 server 层才能覆盖全部路径',
      });
    }
  }

  return { problems, seen };
}

// ----------------------------------------------------------------- 自检
const GOOD = [
  'gzip on;',
  'gzip_vary on;',
  'gzip_types text/plain text/css text/xml text/javascript application/javascript application/json application/xml image/svg+xml;',
  'upstream be {',
  '    server 127.0.0.1:8080;',
  '    keepalive 32;',
  '}',
  'server {',
  '    location /assets/videos/captions/ {',
  '        alias /opt/klearvoy/web/public/assets/videos/captions/;',
  '        types {',
  '            text/vtt   vtt;',
  '        }',
  '        expires 1d;',
  '    }',
  '    location /assets/ {',
  '        alias /opt/klearvoy/web/public/assets/;',
  '        expires 30d;',
  '    }',
  '    location /api/ {',
  '        proxy_pass http://be;',
  '        proxy_http_version 1.1;',
  '        proxy_set_header Connection "";',
  '    }',
  '    error_page 502 503 504 /maintenance.html;',
  '    location = /maintenance.html {',
  '        internal;',
  '        alias /var/www/klearvoy/maintenance.html;',
  '        add_header Cache-Control "no-store" always;',
  '    }',
  '}',
].join('\n');

function mutate(from, to) {
  if (!GOOD.includes(from)) throw new Error(`自检夹具失配：找不到 ${from}`);
  return GOOD.replace(from, to);
}

export function runSelfTest() {
  const problems = [];

  const bad = [
    ['gzip on;', 'gzip off;', 'R1'], // 关掉 gzip
    ['gzip_vary on;', '', 'R1'], // 删掉 vary
    ['    keepalive 32;', '', 'R3'], // upstream 少 keepalive
    ['        proxy_http_version 1.1;\n', '', 'R4'], // 少 http_version
    ['        proxy_set_header Connection "";\n', '', 'R4'], // 少 Connection
    ['            text/vtt   vtt;\n', '', 'R5'], // 删掉字幕的 MIME 映射
  ];

  // 好样例必须 0 问题
  const goodRes = audit(GOOD);
  if (goodRes.problems.length !== 0) {
    problems.push(`好样例应 0 问题，实际 ${goodRes.problems.length}：${goodRes.problems.map((p) => p.rule).join(',')}`);
  }
  if (goodRes.seen.upstreams < 1 || goodRes.seen.proxyToUpstream < 1) {
    problems.push('好样例的下限计数没起来（upstream / proxy_pass 未被识别）—— 提取逻辑失效');
  }

  // R2：删掉 /assets/ 必须报 R2
  const noAssets = GOOD.split('\n')
    .filter((l) => !l.includes('/assets/') && !l.includes('public/assets') && !l.trim().startsWith('expires 30d'))
    .join('\n');
  const r2 = audit(noAssets);
  if (!r2.problems.some((p) => p.rule === 'R2')) problems.push('删掉 location /assets/ 应报 R2，实际没报');

  // 每处变异都必须红，且**红在预期规则上**
  for (const [from, to, expectRule] of bad) {
    const res = audit(mutate(from, to));
    if (res.problems.length === 0) {
      problems.push(`变异「${from.trim() || from}」应报红，实际全绿（守卫失效）`);
    } else if (!res.problems.some((p) => p.rule === expectRule)) {
      problems.push(
        `变异「${from.trim()}」应报 ${expectRule}，实际只报了 ${res.problems.map((p) => p.rule).join(',')}`
      );
    }
  }

  // R5 反向一：把 `types` 挪进 `/assets/` —— 覆盖语义会冲掉 png/jpg/mp4/pdf 的映射
  const movedTypes = GOOD.replace(
    '    location /assets/ {',
    '    location /assets/ {\n        types { text/vtt vtt; }',
  );
  if (movedTypes === GOOD) {
    problems.push('R5 反向夹具失配：没能在 /assets/ 里插入 types');
  } else if (!audit(movedTypes).problems.some((p) => p.rule === 'R5')) {
    problems.push('把 types 挪进 /assets/ 应报 R5，实际没报');
  }

  // R5 反向二：整块删掉字幕 location
  const capLines = GOOD.split('\n');
  const capStart = capLines.findIndex((l) => l.includes('/assets/videos/captions/'));
  let capEnd = -1;
  for (let i = capStart + 1; i < capLines.length; i += 1) {
    if (/^ {4}\}\s*$/.test(capLines[i])) {
      capEnd = i;
      break;
    }
  }
  if (capStart < 0 || capEnd < 0) {
    problems.push('R5 反向夹具失配：找不到字幕 location 的边界');
  } else {
    const noCaptions = [...capLines.slice(0, capStart), ...capLines.slice(capEnd + 1)].join('\n');
    if (!audit(noCaptions).problems.some((p) => p.rule === 'R5')) {
      problems.push('整块删掉字幕 location 应报 R5，实际没报');
    }
  }

  // R6 五处变异：每一处都对应「配了维护页但用户还是看到 502」的一个真实成因
  const r6Bad = [
    // ① 整条 error_page 删掉 → 停服窗口回到 nginx 默认错误页
    ['    error_page 502 503 504 /maintenance.html;\n', '', 'R6'],
    // ② 少了 504：上游超时时仍吐默认页（网关超时是停服期最常见的表现）
    ['    error_page 502 503 504 /maintenance.html;', '    error_page 502 503 /maintenance.html;', 'R6'],
    // ③ 把 404 也换成维护页 → 详情页找不到被说成"站点维护中"
    ['    error_page 502 503 504 /maintenance.html;', '    error_page 404 502 503 504 /maintenance.html;', 'R6'],
    // ④ 没有 location 接住内部跳转 → 掉进 location / 再代理给已挂的 upstream，502 套 502
    ['    location = /maintenance.html {\n        internal;\n        alias /var/www/klearvoy/maintenance.html;\n        add_header Cache-Control "no-store" always;\n    }\n', '', 'R6'],
    // ⑤ 接住它的 location 缺 internal → 访客可直访维护页，绕过维护标记
    ['        internal;\n', '', 'R6'],
  ];
  for (const [from, to, expectRule] of r6Bad) {
    const res = audit(mutate(from, to));
    if (res.problems.length === 0) {
      problems.push(`R6 变异「${from.trim().split('\n')[0]}」应报红，实际全绿（守卫失效）`);
    } else if (!res.problems.some((p) => p.rule === expectRule)) {
      problems.push(
        `R6 变异「${from.trim().split('\n')[0]}」应报 ${expectRule}，实际只报了 ${res.problems
          .map((p) => p.rule)
          .join(',')}`
      );
    }
  }

  // R6 反向：接住 error_page 的 location 里没有 alias/root → 维护页文件无处可寻。
  // （这条与 ④ 不同：④ 是整块删掉没人接，这里是接了但接错了。）
  const noAlias = GOOD.replace('        alias /var/www/klearvoy/maintenance.html;\n', '');
  if (noAlias === GOOD) {
    problems.push('R6 反向夹具失配：没能删掉维护页 location 的 alias');
  } else if (!audit(noAlias).problems.some((p) => p.rule === 'R6')) {
    problems.push('维护页 location 缺 alias/root 应报 R6，实际没报');
  }

  // R6 防空转：好样例必须**真的含**维护页三件套，否则上面「删掉就报红」的断言
  // 会在夹具本身就缺件时**假绿**（删一个不存在的东西，audit 无变化）。
  if (!/error_page\s+502\s+503\s+504/.test(GOOD) || !/location\s+=\s+\/maintenance\.html/.test(GOOD)) {
    problems.push('R6 夹具失配：好样例里没有完整的维护页三件套，相关断言等于空转');
  }

  if (problems.length) {
    problems.forEach((p) => console.error(`  ✗ ${p}`));
    return 1;
  }
  console.log(
    '✓ 自检通过（好样例 0 误报；R1/R2/R3/R4/R5 七处变异各自红在预期规则上，' +
      '含 R5 两个反向：types 挪进 /assets/、整块删字幕 location；' +
      'R6 五处变异 + 一个反向各自红在预期规则上）'
  );
  return 0;
}

// ----------------------------------------------------------------- 主流程
function main() {
  if (process.argv.includes('--self-test')) process.exit(runSelfTest());

  const confPath = join(REPO_ROOT, CONF);
  if (!existsSync(confPath)) {
    console.error(`✗ 找不到 ${CONF} —— 扫描路径可能失效`);
    process.exit(1);
  }

  const { problems, seen } = audit(readFileSync(confPath, 'utf8'));

  // 防空转下限：数量对不上 = 提取逻辑失效，而不是"没问题"
  const FLOOR = { upstreams: 2, locations: 5, proxyToUpstream: 2, gzipTypes: 8 };
  for (const [k, min] of Object.entries(FLOOR)) {
    if (seen[k] < min) {
      console.error(
        `✗ 只识别到 ${seen[k]} 个 ${k}（下限 ${min}）—— 判为扫描失效，而不是通过`
      );
      process.exit(1);
    }
  }

  console.log(
    `${CONF}：upstream ${seen.upstreams} 个 / location ${seen.locations} 个 / ` +
      `代理到 upstream ${seen.proxyToUpstream} 处 / gzip_types ${seen.gzipTypes} 个`
  );

  if (problems.length) {
    for (const p of problems) {
      const where = p.line ? `:${p.line}` : '';
      console.error(`✗ ${p.rule} ${CONF}${where}`);
      console.error(`    → ${p.why}`);
    }
    console.error(`\n✗ 共 ${problems.length} 处：nginx 模板的关键指令缺失或被改动`);
    process.exit(1);
  }

  console.log('✓ nginx 模板的关键指令齐备（gzip / assets 直出 / keepalive 三件套）');
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
