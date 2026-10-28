#!/usr/bin/env node
/**
 * 公开读端点的「draft 过滤」守卫（CI 门禁）。
 *
 * 为什么需要它：译文可见性不变量（只有 review_status='reviewed' 可对外）由**控制器层**保证——
 * `ProductController.hideInternalForPublic` 一次收口 6 类译文，Series/News/Case 与五个字典控制器
 * 各自调 `stripUnreviewedTranslations`。Service 返回的是全量（含 draft），所以：
 *
 *   · 新增一个公开 `@GetMapping` 却忘了调用 strip → 访客能看到未校对内容；
 *   · 这**不会编译报错、不会让现有测试变红**（除非恰好补了对应断言）；
 *   · 症状只在「该实体恰好有 draft 译文」时出现，本地用 seed 数据往往看不出来。
 *
 * 本守卫把「靠人记得」换成「漏调就红」：扫描 controller 下所有 `@GetMapping`，凡判定为
 * **公开**（无类级/方法级 `@PreAuthorize`、路径不含 `/admin`）的端点，方法体必须出现
 * `stripUnreviewed` 或 `hideInternalForPublic`；否则报违规。
 *
 * 已知盲区（有意接受）：
 *   · 只认注解，不解析 SecurityConfig —— `GET /api/files/**` 那种「无 @PreAuthorize 但要求
 *     authenticated」的端点会被判成公开候选，故用显式白名单登记（并写明理由）；
 *   · 只查「方法体里有没有调用」，不查调用是否覆盖全部译文维度（产品侧 6 个 strip 的完整性
 *     由 `DraftOnlyTranslationPublicListIntegrationTest` 负责）；
 *   · 不解析 `@RequestMapping` 的数组形式与 `value =` 之外的写法（当前仓库没有）。
 *
 * 用法：
 *   node scripts/check-public-endpoint-strips.mjs
 *   node scripts/check-public-endpoint-strips.mjs --dir <controller 目录>
 *   node scripts/check-public-endpoint-strips.mjs --min-public 18
 *   node scripts/check-public-endpoint-strips.mjs --self-test
 *
 * 退出码：0 通过 / 1 有违规或防空转下限未达标。
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const DEFAULT_DIR = path.join(
  'klearvoy-backend',
  'src',
  'main',
  'java',
  'com',
  'klearvoy',
  'controller',
);

/**
 * 防空转下限：解析逻辑一旦坏掉（正则不匹配、目录搬走），扫到的公开端点数会骤降。
 * 当前仓库实测 24 个公开 GET（17 个需过滤 + 7 个白名单）；取 18 留余量，
 * 既能在解析器退化时报警，也不会因为删掉一两个端点就误报。
 */
const DEFAULT_MIN_PUBLIC = 18;

/**
 * 白名单：**确实不含译文**、或**不是匿名可达**的公开候选。
 * 每一条都必须写理由——白名单是守卫的豁免口，不写理由的豁免迟早变成漏洞。
 * 键 = `类名#方法名`（方法名比路径稳定，重命名路径不该让白名单失效）。
 */
const ALLOWED = new Map([
  ['AuthController#getCurrentUser', '需认证（SecurityConfig: anyRequest().authenticated()），返回 UserResponse，无译文'],
  ['FileController#getFilesByBusinessType', '需认证（GET /api/files/** → authenticated），返回文件元数据，无译文'],
  ['FileController#getFileById', '同上'],
  ['ProductController#checkCompanyCodeExists', '返回 boolean，无响应实体'],
  ['PublicHealthController#health', '探活端点，无业务实体'],
  ['PublicHealthController#readiness', '就绪探针，无业务实体'],
  ['CaseController#getPublicCaseSectors', '返回 List<String>（行业标签），无译文'],
  ['NewsController#getPublicNewsCategories', '返回 List<String>（分类标签），无译文'],
  ['SystemSettingController#getPublicSettings', '站点设置，无译文'],
]);

/** 方法体出现任一即视为「已过滤」。 */
const STRIP_MARKERS = ['stripUnreviewed', 'hideInternalForPublic'];

/**
 * 剥掉 Java 注释，但保留字符串字面量内容（路径解析要用）。
 * 不能简单正则替换：`"https://..."` 里的 `//` 会被当成行注释，把后半行吃掉。
 */
export function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      out += c;
      i += 1;
      while (i < n) {
        out += src[i];
        if (src[i] === '\\') {
          i += 1;
          if (i < n) out += src[i];
          i += 1;
          continue;
        }
        if (src[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** 从 `from` 往前找注解块起点（上一个 `}` / `;` / `{` 之后）。 */
function annotationBlockStart(src, from) {
  for (let i = from - 1; i >= 0; i -= 1) {
    const ch = src[i];
    if (ch === '}' || ch === ';' || ch === '{') return i + 1;
  }
  return 0;
}

/** 从 `open` 位置的 `{` 开始做括号配对，返回闭合 `}` 的下标（找不到返回 -1）。 */
function matchBrace(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** 取注解括号里的第一个字符串字面量；`@GetMapping` 无参数时返回 ''。 */
function annotationPath(text) {
  const m = /"([^"]*)"/.exec(text);
  return m ? m[1] : '';
}

/** 解析一个 controller 源文件里的全部 GET 端点。 */
export function parseGetEndpoints(rawSrc, fileName = '') {
  const src = stripComments(rawSrc);
  const classMatch = /public\s+class\s+(\w+)/.exec(src);
  const className = classMatch ? classMatch[1] : path.basename(fileName, '.java');

  // 类级 @RequestMapping / @PreAuthorize：只看 class 声明之前的那段。
  const classHeader = classMatch ? src.slice(0, classMatch.index) : '';
  const classMapping = /@RequestMapping\s*\(([^)]*)\)/.exec(classHeader);
  const classPath = classMapping ? annotationPath(classMapping[1]) : '';
  const classIsAdmin = /@PreAuthorize\s*\(/.test(classHeader);

  const endpoints = [];
  const re = /@GetMapping\b/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const at = m.index;
    // 注解的参数（可能跨行、可能带 produces）
    let cursor = at + '@GetMapping'.length;
    while (cursor < src.length && /\s/.test(src[cursor])) cursor += 1;
    let annotationText = '';
    if (src[cursor] === '(') {
      let depth = 0;
      let end = cursor;
      for (; end < src.length; end += 1) {
        if (src[end] === '(') depth += 1;
        else if (src[end] === ')') {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      annotationText = src.slice(cursor, end + 1);
      cursor = end + 1;
    }

    // 注解块：从上一个语句边界到方法签名，检查是否带 @PreAuthorize。
    // ⚠️ 必须看 `@GetMapping` **前后两侧**——本仓两种写法都存在：
    //   ① @PreAuthorize 写在 @GetMapping 之前；② 写在之后（ContactController / FileController 就是）。
    // 只看前侧会把 ② 误判成公开端点（首版实测 7 个误报，全是这个原因）。
    const blockStart = annotationBlockStart(src, at);

    // 方法签名：注解之后到第一个 `{`
    const braceAt = src.indexOf('{', cursor);
    if (braceAt === -1) continue;
    const annotationBlock = src.slice(blockStart, braceAt);
    const methodIsAdmin = /@PreAuthorize\s*\(/.test(annotationBlock);
    const signature = src.slice(cursor, braceAt);
    const sigMatch = /public\s+[\w<>,\[\]\s.?]+\s+(\w+)\s*\(/.exec(signature);
    if (!sigMatch) continue;
    const methodName = sigMatch[1];

    const closeAt = matchBrace(src, braceAt);
    const body = closeAt === -1 ? '' : src.slice(braceAt, closeAt + 1);

    const rawPath = annotationPath(annotationText);
    const fullPath = rawPath.startsWith('/api/')
      ? rawPath
      : `${classPath}${rawPath}`;

    const isAdmin = classIsAdmin || methodIsAdmin || /\/admin(\/|$)/.test(fullPath);
    endpoints.push({
      className,
      methodName,
      path: fullPath || '(class-level)',
      isAdmin,
      line: src.slice(0, at).split('\n').length,
      hasStrip: STRIP_MARKERS.some((marker) => body.includes(marker)),
    });
  }
  return endpoints;
}

/** 对一组端点判定违规。返回 { checked, allowed, violations }。 */
export function evaluate(endpoints) {
  const violations = [];
  const allowed = [];
  let checked = 0;
  for (const ep of endpoints) {
    if (ep.isAdmin) continue;
    checked += 1;
    const key = `${ep.className}#${ep.methodName}`;
    if (ep.hasStrip) continue;
    if (ALLOWED.has(key)) {
      allowed.push(key);
      continue;
    }
    violations.push(ep);
  }
  return { checked, allowed, violations };
}

function loadControllers(dir) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.java'));
  const all = [];
  for (const file of files) {
    const raw = readFileSync(path.join(dir, file), 'utf8');
    all.push(...parseGetEndpoints(raw, file));
  }
  return all;
}

function selfTest() {
  const cases = [
    {
      name: '公开 + strip → 通过',
      src: `
        @RestController
        public class DemoController {
          @GetMapping("/api/demo")
          public ResponseEntity<ApiResponse<List<Demo>>> list() {
            List<Demo> data = service.list();
            data.forEach(DemoController::stripUnreviewedTranslations);
            return ResponseEntity.ok(ApiResponse.success("ok", data));
          }
        }`,
      expectChecked: 1,
      expectViolations: 0,
    },
    {
      name: '公开 + 无 strip → 违规',
      src: `
        @RestController
        @RequestMapping("/api/demo")
        public class DemoController {
          @GetMapping("/{id}")
          public ResponseEntity<ApiResponse<Demo>> get(@PathVariable Long id) {
            return ResponseEntity.ok(ApiResponse.success("ok", service.get(id)));
          }
        }`,
      expectChecked: 1,
      expectViolations: 1,
    },
    {
      name: '方法级 @PreAuthorize → 跳过',
      src: `
        @RestController
        public class DemoController {
          @GetMapping("/api/admin/demo")
          @PreAuthorize("hasRole('ADMIN')")
          public ResponseEntity<ApiResponse<Demo>> adminList() {
            return ResponseEntity.ok(ApiResponse.success("ok", null));
          }
        }`,
      expectChecked: 0,
      expectViolations: 0,
    },
    {
      name: '类级 @PreAuthorize → 整类跳过',
      src: `
        @RestController
        @RequestMapping("/api/admin/logs")
        @PreAuthorize("hasRole('ADMIN')")
        public class DemoController {
          @GetMapping
          public ResponseEntity<ApiResponse<Demo>> list() {
            return ResponseEntity.ok(ApiResponse.success("ok", null));
          }
        }`,
      expectChecked: 0,
      expectViolations: 0,
    },
    {
      name: '注释里的 @GetMapping 不算数',
      src: `
        @RestController
        public class DemoController {
          // @GetMapping("/api/ghost")
          @GetMapping("/api/demo")
          public ResponseEntity<ApiResponse<List<Demo>>> list() {
            hideInternalForPublic(data);
            return ResponseEntity.ok(ApiResponse.success("ok", data));
          }
        }`,
      expectChecked: 1,
      expectViolations: 0,
    },
  ];

  let failed = 0;
  for (const c of cases) {
    const result = evaluate(parseGetEndpoints(c.src, 'DemoController.java'));
    const ok = result.checked === c.expectChecked && result.violations.length === c.expectViolations;
    if (!ok) {
      failed += 1;
      console.error(`  ✗ ${c.name}: checked=${result.checked} violations=${result.violations.length}`);
    } else {
      console.log(`  ✓ ${c.name}`);
    }
  }
  if (failed > 0) {
    console.error(`self-test 失败 ${failed}/${cases.length}`);
    process.exit(1);
  }
  console.log(`self-test 通过 ${cases.length}/${cases.length}`);
  process.exit(0);
}

function main() {
  const argv = process.argv.slice(2);
  const opts = { dir: DEFAULT_DIR, minPublic: DEFAULT_MIN_PUBLIC };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--self-test') selfTest();
    else if (a === '--dir') opts.dir = argv[++i];
    else if (a.startsWith('--dir=')) opts.dir = a.slice('--dir='.length);
    else if (a === '--min-public') opts.minPublic = Number(argv[++i]);
    else if (a.startsWith('--min-public=')) opts.minPublic = Number(a.slice('--min-public='.length));
    else if (a === '-h' || a === '--help') {
      console.log('用法：node scripts/check-public-endpoint-strips.mjs [--dir <目录>] [--min-public N] [--self-test]');
      process.exit(0);
    } else {
      console.error(`未知参数：${a}`);
      process.exit(1);
    }
  }

  const endpoints = loadControllers(opts.dir);
  const { checked, allowed, violations } = evaluate(endpoints);

  if (checked < opts.minPublic) {
    console.error(
      `❌ 防空转下限未达标：只解析到 ${checked} 个公开 GET 端点（下限 ${opts.minPublic}）。` +
        '解析器或目录可能已失效——拒绝静默通过。',
    );
    process.exit(1);
  }

  if (violations.length > 0) {
    console.error(`❌ ${violations.length} 个公开读端点未调用 strip：`);
    for (const v of violations) {
      console.error(`   ${v.className}#${v.methodName}  ${v.path}  (line ${v.line})`);
    }
    console.error(
      '\n修法：公开读必须在方法体里调用 hideInternalForPublic(...) 或 stripUnreviewed*(...)。' +
        '\n若该端点确实不含译文，把它登记到本脚本的 ALLOWED 并写明理由。',
    );
    process.exit(1);
  }

  console.log(
    `✅ 公开 GET 端点 ${checked} 个：${checked - allowed.length} 个已过滤，${allowed.length} 个白名单`,
  );
}

// 仅在被直接执行时跑主流程；被 import（单测/其它守卫复用 parseGetEndpoints）时只暴露函数。
// 用 fileURLToPath 而不是手写 pathname 转换：Windows 的 pathname 是 `/D:/…`、Linux 是 `/home/…`，
// 手写 replace 在两个平台各有一套边界，标准 API 一次解决。
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun || process.env.KLEARVOY_STRIP_GUARD_FORCE_MAIN === '1') main();
