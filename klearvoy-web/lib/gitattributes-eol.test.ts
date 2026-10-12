import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from './sourceScan';

/**
 * 行尾契约守卫：`.gitattributes` 里该钉的路径有没有钉住。
 *
 * ## 为什么需要它（这是"本机永远发现不了"的一类缺陷）
 *
 * 本仓 `core.autocrlf=true`。Windows 上 **新 clone** 会把文本文件的工作区副本转成 CRLF，
 * 而生成器 / 手工写的产物是 LF ⇒ 那些**逐字节比对**或**断言行尾**的守卫
 * 在别人机器上**必红**，而**作者本机永远是绿的**（工作区是 LF）。
 *
 * `.gitattributes` 开头那段注释已经写明这类坑（"守卫只在作者机器上成立的绿比没有守卫更糟"），
 * 但它在 `.vtt` 上是**第二次**才被踩到（第一次是 `contract/openapi.json` / `lib/api-types.ts`）。
 * 原因很简单：**规则本身没有任何东西守着**。规则被删掉时，本机测试照样全绿，
 * 只有换台机器 clone 才暴露 —— 靠"跑测试"发现不了，所以必须**静态断言规则存在**。
 *
 * ## 为什么集中在这里，而不是散在各自的守卫文件里
 *
 * `video-captions.test.ts` 曾自带一份同样的检查。两份的后果是：将来 `.gitattributes` 的
 * 写法一变（例如改成 `-text`、或换成正则形式），只会有人修其中一份。
 * 现在这里持**唯一一份登记表**：每条登记的路径都必须被 `.gitattributes` 的某条
 * `text eol=lf` 覆盖；反过来，`.gitattributes` 里出现的每一条 `eol` 规则也必须在登记表里
 * （**逼人显式归类**——与本仓 `check-ps-native-output.mjs` 的 R5 同一条主线）。
 *
 * ## 判据为什么这么写
 *
 * - 只认**非注释行**：`.gitattributes` 里大段注释在解释这些规则，不剥会假绿。
 * - 匹配用**glob**（`dir/**` 覆盖目录下全部），而不是字面相等 —— 否则登记表会被
 *   "逐个文件列一遍"填满，加语言/加视频时必然漏。
 * - 带**防空转下限**：登记表被清空时判失败，而不是"没有违规"。
 */

/** 登记表：需要钉成 LF 的路径，以及**为什么**（理由要能被后来者读懂）。 */
const PINNED_LF_PATHS: { pattern: string; guardedBy: string }[] = [
  {
    pattern: 'klearvoy-web/contract/openapi.json',
    guardedBy: 'lib/api-contract.test.ts 把产物与"现场重新生成的结果"逐字节比对',
  },
  {
    pattern: 'klearvoy-web/lib/api-types.ts',
    guardedBy: '同上（它是那条逐字节比对的另一半）',
  },
  {
    pattern: 'deploy/release.sh',
    guardedBy: 'release.ps1 会把工作区副本 scp 到 Linux 再 bash 执行；CRLF 报 bad interpreter',
  },
  {
    pattern: 'scripts/verify-migrations.sh',
    guardedBy: '既在本机 Git Bash 跑、也由 CI(Linux) 跑；CRLF 报 $\'\\r\': command not found',
  },
  {
    pattern: 'klearvoy-web/public/assets/videos/captions/**',
    guardedBy:
      'lib/video-captions.test.ts 逐字节比对 + 断言 endsWith(\'\\n\\n\')（WebVTT 要求空行结尾）；' +
      'CRLF 会让末尾变成 \\r\\n\\r\\n、断言为假',
  },
  {
    pattern: 'deploy/**',
    guardedBy:
      '整目录：这里的文本就是"操作员从 Windows 工作区搬到 Linux"那批 —— harden-server.sh 以 root ' +
      '执行、env.prod.example / klearvoy-backend.service 被手工复制成 Linux 侧配置，' +
      'CRLF 报 $\'\\r\': command not found 或给配置值带上尾随 \\r；' +
      '顺带一个直接代价：CRLF 工作区副本会让本机 shellcheck / bash -n 假红（CI 是绿的）',
  },
  {
    pattern: 'scripts/**',
    guardedBy:
      'CI 与本机 Git Bash 都直接执行这批脚本（.sh / .py）；CRLF 报 $\'\\r\': command not found',
  },
];

/** 防空转下限：登记表被清空/被破坏时判失败，而不是"没有违规"。与当前条数同步，删一条即红。 */
const MIN_PINNED = 7;

const REPO_ROOT = join(PROJECT_ROOT, '..');
const GITATTRIBUTES = join(REPO_ROOT, '.gitattributes');

/**
 * 极简 glob → RegExp（够用即可，不引入依赖）。
 * `**` 跨目录、`*` 不跨 `/`。`.gitattributes` 的模式都相对仓库根，故直接锚定两端。
 */
function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const body = escaped
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${body}$`);
}

/** 解析出 `.gitattributes` 里的 `eol` 规则（已剥注释与空行）。 */
function parseEolRules(raw: string): { pattern: string; attrs: string }[] {
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'))
    .map((l) => {
      const [pattern, ...rest] = l.split(/\s+/);
      // 上面的 filter 已排除空行，split 至少产出一个元素
      return { pattern: pattern!, attrs: rest.join(' ') };
    })
    .filter((r) => r.attrs.includes('eol'));
}

const rules = existsSync(GITATTRIBUTES) ? parseEolRules(readFileSync(GITATTRIBUTES, 'utf8')) : [];

describe('行尾契约：需要 LF 的路径必须钉在 .gitattributes 里', () => {
  it('.gitattributes 存在', () => {
    expect(existsSync(GITATTRIBUTES), `.gitattributes 不存在：${GITATTRIBUTES}`).toBe(true);
  });

  it('登记表非空（防空转：被清空时不是"没有违规"）', () => {
    expect(
      PINNED_LF_PATHS.length,
      `登记表只剩 ${PINNED_LF_PATHS.length} 条（下限 ${MIN_PINNED}）—— 结构被破坏，本守卫已失去判别力`
    ).toBeGreaterThanOrEqual(MIN_PINNED);
  });

  it.each(PINNED_LF_PATHS.map((p) => [p.pattern, p.guardedBy] as const))(
    '%s 被 text eol=lf 覆盖',
    (pattern, guardedBy) => {
      // 覆盖该路径的规则：模式相等、或模式是能匹配它的 glob（如 `dir/**`）
      const re = globToRegExp(pattern);
      const covering = rules.filter((r) => {
        if (r.pattern === pattern) return true;
        // 只有当规则是 glob 时才做匹配（字面路径不做前缀放宽，避免误判）
        if (!r.pattern.includes('*')) return false;
        return globToRegExp(r.pattern).test(pattern) || re.test(r.pattern);
      });
      const pinned = covering.some((r) => /\btext\b/.test(r.attrs) && /eol=lf\b/.test(r.attrs));

      expect(
        pinned,
        `${pattern} 没有被 .gitattributes 的 "text eol=lf" 覆盖。\n` +
          `  它为什么需要：${guardedBy}\n` +
          `  core.autocrlf=true 的机器新 clone 后它会变成 CRLF ⇒ 上述守卫在别人机器上必红，` +
          `而本机永远是绿的、发现不了。\n` +
          `  修法：在 .gitattributes 补一行 —— ${pattern} text eol=lf`
      ).toBe(true);
    }
  );

  it('反向：.gitattributes 里每条 eol 规则都已在登记表登记（逼人显式归类）', () => {
    const unregistered = rules.filter((r) => {
      // 登记表里是否有能覆盖该模式的条目（字面相等或 glob 匹配）
      return !PINNED_LF_PATHS.some((p) => {
        if (p.pattern === r.pattern) return true;
        return globToRegExp(p.pattern).test(r.pattern) || globToRegExp(r.pattern).test(p.pattern);
      });
    });
    expect(
      unregistered.map((r) => `${r.pattern} (${r.attrs})`),
      '发现未登记的 eol 规则 —— 新钉一个路径时请同步加进本文件的 PINNED_LF_PATHS 并写明理由，' +
        '否则"该钉哪些路径"就没有单一事实源了'
    ).toEqual([]);
  });

  it('反证：globToRegExp 不是恒真（不匹配的路径必须判否）', () => {
    const re = globToRegExp('a/b/**');
    expect(re.test('a/b/c.txt')).toBe(true);
    expect(re.test('a/b/c/d.txt')).toBe(true);
    expect(re.test('a/x/c.txt')).toBe(false);
    expect(globToRegExp('a/*.json').test('a/c.json')).toBe(true);
    expect(globToRegExp('a/*.json').test('a/b/c.json')).toBe(false);
  });
});
