/**
 * 拉取后端 OpenAPI 契约快照（OP-77）
 *
 * 目的：让前端类型有**唯一来源**。此前 18 个响应/请求类型是手写在 `lib/api.ts` 里的，
 * 与后端契约漂移时**不会有任何报错**——只会在运行时表现为"某个字段是 undefined"，
 * 或者逼调用方写 `as unknown as` 双重断言把类型系统关掉（`getSeries` 那处就发生过）。
 *
 * ## 为什么快照要入仓（而不是每次生成都连后端）
 *
 * `/v3/api-docs` 在 `SecurityConfig` 里**要求 ADMIN**，且在 prod 被 `application-prod.yml`
 * 整体关闭。也就是说：新 clone、CI、任何没有后端的环境都**拿不到契约**。
 * 若"生成"依赖连后端，就等于把"能不能通过类型检查"绑死在"本机有没有起后端 + 有没有管理员口令"上。
 * 所以拆成两步：
 *
 *   contract:pull  ← 本脚本，连**运行中的**后端（需 ADMIN），产出 contract/openapi.json（**入仓**）
 *   contract:gen   ← 纯离线，从上面的快照产出 lib/api-types.ts（**入仓**，不需要后端与口令）
 *
 * 契约变了就必须重跑本脚本并提交快照 —— `lib/api-contract.test.ts` 会拦住"改了快照忘了重生成类型"，
 * 而"后端改了契约没人重拉快照"这条链路由后端侧的 `OpenApiContractTest` 兜（见该测试的注释）。
 *
 * ## 用法
 *
 *   # 1) 起后端（dev profile），并用一个 ADMIN 账号
 *   #    ADMIN_EMAIL / ADMIN_PASSWORD 只在**该邮箱不存在时**才会被创建（幂等），
 *   #    所以复用已有管理员时，这两个变量填的是"已有账号 + 其真实口令"。
 *   CONTRACT_ADMIN_EMAIL=admin@example.com CONTRACT_ADMIN_PASSWORD='...' npm run contract:pull
 *
 *   # 2) 改契约地址（默认 http://127.0.0.1:8080）
 *   CONTRACT_API_BASE=http://127.0.0.1:8080 npm run contract:pull
 *
 * ## 两条必须保留的写法
 *
 * 1. **`--noproxy` 等价物**：Node 的 fetch 默认**不走**环境变量里的 HTTP 代理（与 curl 相反），
 *    所以这里不写代理绕过；但如果你把地址换成一个"会被代理拦截"的主机名，请用 IP 直连。
 * 2. **输出必须确定性**：`JSON.stringify(obj, null, 2)` + 末尾换行。契约快照是要**逐字节比对**的
 *    （`lib/api-contract.test.ts` 的同步守卫），格式抖动会让守卫变成噪声、进而被忽略。
 *    同理**不写入拉取时间戳**之类的易变字段——那会让每次拉取都产生 diff。
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'contract/openapi.json');

const API_BASE = (process.env.CONTRACT_API_BASE || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const EMAIL = process.env.CONTRACT_ADMIN_EMAIL;
const PASSWORD = process.env.CONTRACT_ADMIN_PASSWORD;

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

if (!EMAIL || !PASSWORD) {
  fail(
    '缺少管理员凭据。请设置 CONTRACT_ADMIN_EMAIL / CONTRACT_ADMIN_PASSWORD\n' +
      '  （契约端点要求 ADMIN——见 klearvoy-backend 的 SecurityConfig）',
  );
}

async function json(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`响应不是 JSON（HTTP ${res.status}）：${text.slice(0, 200)}`);
  }
}

// 1) 登录拿 token
let token;
try {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const body = await json(res);
  token = body?.data?.accessToken;
  if (!token) throw new Error(body?.message || `HTTP ${res.status}`);
} catch (err) {
  fail(`登录失败（${API_BASE}）：${err.message}\n  后端起了吗？凭据对吗？`);
}

// 2) 取契约。不带凭证会拿到 401，此时**不要**退化成"写个空文件"——
//    空契约会让生成出 0 个类型、而 `tsc` 只会报一堆"找不到类型名"，排查方向会被带偏。
let spec;
try {
  const res = await fetch(`${API_BASE}/v3/api-docs`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401 || res.status === 403) {
    fail(
      `契约端点返回 ${res.status}：该账号不是 ADMIN，或 prod profile 把契约面关了。\n` +
        '  排查用 SPRINGDOC_API_DOCS_ENABLED=true 单次打开（别在 prod 常开）。',
    );
  }
  if (res.status === 404) {
    fail('契约端点 404：prod profile 会整体关闭它；本脚本要打的是 dev 起的后端。');
  }
  if (!res.ok) fail(`契约端点 HTTP ${res.status}`);
  spec = await json(res);
} catch (err) {
  fail(`拉取契约失败：${err.message}`);
}

// 3) 基本形状校验——空壳契约比"拉取失败"更危险（它会让下游静默生成出 0 个类型）
const paths = Object.keys(spec?.paths ?? {});
const schemas = Object.keys(spec?.components?.schemas ?? {});
if (paths.length < 20 || schemas.length < 20) {
  fail(`契约形状可疑：paths=${paths.length} / schemas=${schemas.length}（期望都在 20 以上）`);
}
if (!schemas.includes('ProductResponse')) {
  fail('契约里没有 ProductResponse —— 拉到的不是这个项目的契约？');
}

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');

console.log(`✓ 契约已写入 ${OUT}`);
console.log(`  paths ${paths.length} 个 / schemas ${schemas.length} 个`);
console.log('  下一步：npm run contract:gen（生成 lib/api-types.ts），然后提交这两个文件');
