/**
 * 后端 `ErrorCode` ↔ 前端 `auth.errors` 键的跨端对齐守卫。
 *
 * ## 为什么必须有这条守卫
 *
 * 后端异常响应有**两个**文案字段（见 `dto/response/ApiResponse.java`）：
 * `message` = 机器码（`ErrorCode.getCode()`，即枚举名），`description` = 中文文案
 * （`GlobalExceptionHandler` 里 `body.setDescription(code.getZh())`）。
 *
 * 前端 `lib/api.ts` 的 `handleResponse()` 是**先查自己的 i18n 表**：
 *
 * ```ts
 * const translated = this.translateErrorCode(body.message ?? '');
 * const isUntranslated = translated === body.message || translated.startsWith('auth.errors.');
 * const message = !isUntranslated ? translated : body.description || body.message || ...;
 * ```
 *
 * 也就是说：**只要后端某个 code 在前端表里查不到，用户看到的就是
 * `body.description`，也就是后端的中文 `getZh()` 文案。** 英文/俄文/阿拉伯文
 * 界面上的"请先登录""权限不足"就是这么漏出来的。
 *
 * 这与 `locales-parity.test.ts` 是**互补**的两件事：那个守卫管"10 个语言包彼此对齐"
 * （纯前端内部一致性），本守卫管"前端表的键集覆盖后端枚举"（跨端覆盖）。
 * 两者都绿才说明"用户不会看到半截中文 / 半截英文"。
 *
 * ## 为什么是运行期测试而不是编译期
 *
 * 后端是 Java、前端是 TS，没有共享类型。可选路线只有两条：①生成代码（会给构建
 * 加一条前后端耦合的产物链）；②运行期读文件对账（本守卫，零依赖、零产物、
 * 失败信息直接给出缺失键）。本仓库既有的 `lib/gitattributes-eol.test.ts` 同样是
 * "用测试跨目录读文件做登记表对账"，这里沿用同一范式。
 *
 * ## 判据
 *
 * ① 后端枚举里每个 code 都必须在 **en** 的 `auth.errors` 下有键（缺失 → 英文界面见中文）；
 * ② 其余 9 个语言若缺该键，`locales-parity` 会先报「键集不一致」——所以这里只需断言
 *    en 覆盖，再单独断言"所有语言在这些键上都不是 en 原文"（防复制粘贴英文漏翻）。
 *
 * ⚠️ 允许例外，但**必须显式登记**并写明理由，不允许悄悄放宽。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import ar from './locales/ar';
import en from './locales/en';
import es from './locales/es';
import he from './locales/he';
import pl from './locales/pl';
import pt from './locales/pt';
import ru from './locales/ru';
import sr from './locales/sr';
import uk from './locales/uk';
import zh from './locales/zh';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** 前端仓库根（`klearvoy-web/`）。 */
const WEB_ROOT = path.resolve(HERE, '..');
/** 后端 `ErrorCode.java` 的相对路径（相对仓库根）。 */
const ERROR_CODE_REL = 'klearvoy-backend/src/main/java/com/klearvoy/common/ErrorCode.java';
const ERROR_CODE_ABS = path.resolve(WEB_ROOT, '..', ERROR_CODE_REL);

/**
 * 后端有 code、但**有意**不给前端键的枚举项。
 * 每一条都要写清"为什么用户看不到它"，否则就该补键。
 */
const ALLOWED_MISSING: Record<string, string> = {};

/** 已知的非 code 枚举解析噪声（正则可能把枚举类名之类吞进来）。 */
const IGNORED_NAMES = new Set(['ErrorCode']);

/**
 * 从 `ErrorCode.java` 源码里抽出枚举常量名。
 *
 * 只认"枚举体内部的常量声明"形态：缩进 + 全大写标识符 + `(`。
 * 刻意不解析 Java AST —— 零依赖且这份文件的结构稳定（约 50 行），
 * 匹配失败会在下面的防空转断言里炸出来，而不是静默放过。
 */
export function extractErrorCodes(source: string): string[] {
  const names: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trimStart();
    // 跳过注释行，避免注释里的大写词（如 OP-142、HTTP）被误收
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
    const m = /^([A-Z][A-Z0-9_]{2,})\s*\(/.exec(trimmed);
    // 正则只有一个捕获组，匹配成功即必然存在（`if (m)` 就是这条不变式）
    if (m) names.push(m[1]!);
  }
  return names;
}

const LANGS: Record<string, unknown> = { en, zh, ru, es, pt, ar, he, pl, sr, uk };
const EXPECTED_LANGS = ['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk'];

/** 取 `auth.errors` 子树；结构不对时返回 null（由断言报出来，而不是抛异常）。 */
function errorsTable(lang: unknown): Record<string, string> | null {
  const auth = (lang as { auth?: unknown } | null)?.auth;
  const errors = (auth as { errors?: unknown } | null)?.errors;
  if (!errors || typeof errors !== 'object') return null;
  return errors as Record<string, string>;
}

const source = readFileSync(ERROR_CODE_ABS, 'utf8');
const backendCodes = extractErrorCodes(source).filter((n) => !IGNORED_NAMES.has(n));

describe('后端 ErrorCode ↔ 前端 auth.errors 对齐', () => {
  it('防空转：枚举解析确实读到了后端 code（防路径写错/正则失效导致全绿）', () => {
    // 断言下限而非精确值：后端新增错误码不该让这条守卫红
    expect(backendCodes.length).toBeGreaterThanOrEqual(20);
    // 抽查两个必然存在的稳定项，确认解析器真的在读那份文件
    expect(backendCodes).toContain('INVALID_CREDENTIALS');
    expect(backendCodes).toContain('ACCESS_DENIED');
  });

  it('前端 auth.errors 表结构完好（10 个语言都在）', () => {
    expect(Object.keys(LANGS).sort()).toEqual([...EXPECTED_LANGS].sort());
    for (const lang of EXPECTED_LANGS) {
      expect({ lang, hasTable: errorsTable(LANGS[lang]) !== null }).toEqual({ lang, hasTable: true });
    }
  });

  it('每个后端 ErrorCode 都在 en 里有译文（缺失 → 英文界面回落到中文 description）', () => {
    const enErrors = errorsTable(en) ?? {};
    const missing = backendCodes.filter((c) => !(c in enErrors)).filter((c) => !(c in ALLOWED_MISSING));
    expect({ missing, missingCount: missing.length }).toEqual({ missing: [], missingCount: 0 });
  });

  it.each(EXPECTED_LANGS.filter((l) => l !== 'en'))(
    '%s 给每个后端 ErrorCode 都提供了**非英文原文**的译文',
    (lang) => {
      const table = errorsTable(LANGS[lang]) ?? {};
      const enErrors = errorsTable(en) ?? {};
      const missing: string[] = [];
      const untranslated: string[] = [];
      for (const code of backendCodes) {
        if (code in ALLOWED_MISSING) continue;
        const value = table[code];
        if (typeof value !== 'string' || value.trim() === '') {
          missing.push(code);
          continue;
        }
        // zh 与 en 有极少数键天然同形（品牌词等），这里比对的具体 code 都是完整句子，
        // 不豁免同值：真出现同值就是漏翻。
        if (lang !== 'zh' && value === enErrors[code]) untranslated.push(`${code}=${JSON.stringify(value)}`);
      }
      expect({ lang, missing, untranslated }).toEqual({ lang, missing: [], untranslated: [] });
    }
  );
});

describe('守卫自身有效性（反证：判据必须能报出问题）', () => {
  it('extractErrorCodes 能抽出枚举常量，且跳过注释行', () => {
    const sample = [
      'public enum ErrorCode {',
      '    // ── Authentication ──',
      '    /** OP-142 的注释里可能有 HTTP 这种大写词 */',
      '    INVALID_CREDENTIALS  ("邮箱或密码错误", "Invalid email or password"),',
      '    ACCESS_DENIED        ("权限不足", "Access denied"),',
      '    ;',
      '}',
    ].join('\n');
    expect(extractErrorCodes(sample)).toEqual(['INVALID_CREDENTIALS', 'ACCESS_DENIED']);
  });

  it('extractErrorCodes 不会把注释里的大写词当枚举项', () => {
    const sample = '// HTTP 404 NOT_FOUND_LIKE\n/* OP-142 OP-136 */\n    REAL_CODE ("x", "y"),\n';
    expect(extractErrorCodes(sample)).toEqual(['REAL_CODE']);
  });

  it('真实文件里没有未被登记却缺失的 code（防空转的反证：ALLOWED_MISSING 不是万能挡箭牌）', () => {
    // 造一个"必定缺失"的假 code，确认判据本身不是恒真
    const fake = ['THIS_CODE_DOES_NOT_EXIST_ANYWHERE'];
    const enErrors = errorsTable(en) ?? {};
    const wouldBeMissing = fake.filter((c) => !(c in enErrors) && !(c in ALLOWED_MISSING));
    expect(wouldBeMissing).toEqual(fake);
  });

  it('ALLOWED_MISSING 里登记的理由都非空（登记即留痕）', () => {
    for (const [code, reason] of Object.entries(ALLOWED_MISSING)) {
      expect({ code, hasReason: typeof reason === 'string' && reason.trim().length > 0 }).toEqual({
        code,
        hasReason: true,
      });
    }
  });
});
