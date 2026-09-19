import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { collectSourceFiles, stripComments, PROJECT_ROOT } from './sourceScan';

/**
 * 邮箱正则"只剩一份"守卫。
 *
 * 背景：同一份 `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` 曾在 login / register / contact-form /
 * EmailCaptureModal 里各写一份（4 处）。这种"逐字复制的口径"改一处必漏其余，而漏了不会有
 * 任何测试报红——各处的校验都还能跑，只是悄悄分叉。本守卫把"只许有一份"变成可执行约束。
 *
 * 唯一放行：定义处 `lib/useFormState.ts`（`EMAIL_PATTERN`）。按**相对路径精确匹配**，
 * 不用"文件名包含 useFormState"这类模糊判据——否则 `foo/useFormState.helper.ts` 也会被放过。
 *
 * 扫描目录**手动传** `app`/`components`/`lib`：`sourceScan.SCAN_DIRS` 默认只有前两个
 * （那是给样式口径守卫用的），这里不能直接沿用，否则定义处 `lib/` 根本不在扫描范围。
 *
 * `collectSourceFiles` 已排除 `*.test.ts(x)`，所以**本守卫文件自身不会被误判**
 * （它里面为了自证写了字面量字符串）。若哪天它不再排除测试文件，这里会立刻因"命中自己"变红，
 * 那是刻意的：说明扫描器语义变了，需要重新审视。
 */
const EMAIL_LITERAL = /\/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$\//;

/** 允许出现邮箱正则字面量的唯一文件（相对 PROJECT_ROOT，正斜杠）。 */
const ALLOWED = new Set(['lib/useFormState.ts']);

/** 防空转下限：扫到的源码文件数低于它就判失败——路径写错时不能静默通过。 */
const MIN_FILES = 20;

const SCAN_DIRS = ['app', 'components', 'lib'];

function findEmailLiterals(): { files: number; offenders: string[] } {
  const offenders: string[] = [];
  let files = 0;
  for (const dir of SCAN_DIRS) {
    for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
      files++;
      const rel = relative(PROJECT_ROOT, file).replace(/\\/g, '/');
      if (ALLOWED.has(rel)) continue;
      if (EMAIL_LITERAL.test(stripComments(readFileSync(file, 'utf8')))) offenders.push(rel);
    }
  }
  return { files, offenders };
}

describe('邮箱正则只剩一份（口径守卫）', () => {
  it('源码里除 lib/useFormState.ts 外不出现邮箱正则字面量', () => {
    const { files, offenders } = findEmailLiterals();
    expect(
      offenders,
      `邮箱格式请统一走 lib/useFormState.ts 的 EMAIL_PATTERN / isEmail，别再手写正则：\n${offenders.join('\n')}`,
    ).toEqual([]);
    // 防空转：路径写错 / 遍历断掉时 files 会是 0，上面会"全绿"——这里挡住。
    expect(files).toBeGreaterThanOrEqual(MIN_FILES);
  });

  it('守卫自身有效：能识别字面量正则，且不误报 isEmail / EMAIL_PATTERN 调用', () => {
    expect(EMAIL_LITERAL.test('/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/')).toBe(true);
    expect(EMAIL_LITERAL.test('isEmail(email)')).toBe(false);
    expect(EMAIL_LITERAL.test('EMAIL_PATTERN.test(x)')).toBe(false);
  });
});
