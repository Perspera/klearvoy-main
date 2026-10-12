import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveContactPrefill, resolveContactPrefillFromSearch } from './contact-prefill';
import { PROJECT_ROOT, SCAN_DIRS, collectSourceFiles, stripComments } from './sourceScan';

/**
 * 联系表单预填的解析规则。
 *
 * 这组用例守的是一处真实事故：旧实现靠**嗅探预填文案的语言**判断类型
 * （`subject.includes('定制') || subject.includes('Customize')`），
 * 于是除中文、英文以外的 9 种语言全部失效 —— 而失效是静默的（表单照常打开，
 * 只是"定制请求"提示条不出现、下拉框不预选），线上很难被发现。
 */
describe('resolveContactPrefill（预填类型判定）', () => {
  it('type=custom → 预选"定制"并显示定制提示条', () => {
    const r = resolveContactPrefill(new URLSearchParams('type=custom&subject=whatever&message=hi'));
    expect(r.kind).toBe('custom');
    expect(r.subjectKey).toBe('custom');
    expect(r.showCustomizeNotice).toBe(true);
  });

  it('type=project → 预选"产品咨询"，不显示定制提示条', () => {
    const r = resolveContactPrefill(new URLSearchParams('type=project&subject=Project%20Inquiry'));
    expect(r.kind).toBe('project');
    expect(r.subjectKey).toBe('inquiry');
    expect(r.showCustomizeNotice).toBe(false);
  });

  it('没有 type 时按"无预填"处理（不改动用户的选择）', () => {
    const r = resolveContactPrefill(new URLSearchParams('subject=Hello&message=World'));
    expect(r.kind).toBe('none');
    expect(r.subjectKey).toBeNull();
    expect(r.showCustomizeNotice).toBe(false);
  });

  it('空参数串 → 无预填', () => {
    expect(resolveContactPrefill(new URLSearchParams('')).kind).toBe('none');
  });

  // —— 以下是旧链接的兼容兜底：新链接一律应带 type，这几条只保证老 URL 不至于回退 ——
  it('旧链接（中文"定制"文案，无 type）仍能识别为定制请求', () => {
    const r = resolveContactPrefill(new URLSearchParams(`subject=${encodeURIComponent('定制 - 拉手')}`));
    expect(r.kind).toBe('custom');
    expect(r.showCustomizeNotice).toBe(true);
  });

  it('旧链接（英文 Customize，无 type）仍能识别为定制请求', () => {
    // 注意大小写：旧实现用的是 'Customize'（首字母大写），而 en 语言包里的值是全大写的
    // 'CUSTOMIZE' —— 所以这条旧路径在英文下其实也从来没命中过。这里两个都断言，
    // 把"旧路径到底覆盖到什么程度"这件事写清楚，避免以后误以为英文是好的。
    expect(resolveContactPrefill(new URLSearchParams('subject=Customize%20-%20Handle')).kind).toBe('custom');
    expect(resolveContactPrefill(new URLSearchParams('subject=CUSTOMIZE%20-%20Handle')).kind).toBe('none');
  });

  it('非中英文的"定制"文案（无 type）识别不了——这正是要显式传 type 的原因', () => {
    // 俄/西/葡/阿/希/波/塞/乌 的 products.customize 长这样，旧实现全部漏判
    for (const localized of ['КАСТОМИЗИРОВАТЬ - Ручка', 'PERSONALIZAR - Tirador', 'התאמה אישית - ידית']) {
      const r = resolveContactPrefill(new URLSearchParams(`subject=${encodeURIComponent(localized)}`));
      expect(r.kind, localized).toBe('none');
      // 反过来：只要带上 type，无论文案是什么语言都能正确判定
      const explicit = resolveContactPrefill(new URLSearchParams(`type=custom&subject=${encodeURIComponent(localized)}`));
      expect(explicit.kind, localized).toBe('custom');
      expect(explicit.showCustomizeNotice, localized).toBe(true);
    }
  });

  it('type 取值大小写敏感：只认小写的 custom / project（避免与未知值混淆）', () => {
    expect(resolveContactPrefill(new URLSearchParams('type=Custom')).kind).toBe('none');
    expect(resolveContactPrefill(new URLSearchParams('type=PROJECT')).kind).toBe('none');
  });

  it('type 未知取值 → 无预填，不会误判成定制', () => {
    expect(resolveContactPrefill(new URLSearchParams('type=whatever')).kind).toBe('none');
  });

  it('type 与旧文案冲突时以显式 type 为准', () => {
    const r = resolveContactPrefill(new URLSearchParams(`type=project&subject=${encodeURIComponent('定制 - 拉手')}`));
    expect(r.kind).toBe('project');
    expect(r.subjectKey).toBe('inquiry');
    expect(r.showCustomizeNotice).toBe(false);
  });

  it('resolveContactPrefillFromSearch 对非法查询串不抛异常', () => {
    expect(() => resolveContactPrefillFromSearch('%%%')).not.toThrow();
    expect(resolveContactPrefillFromSearch('%%%').kind).toBe('none');
    expect(resolveContactPrefillFromSearch('?type=custom').kind).toBe('custom');
  });
});

/**
 * 发起页的接线守卫：**凡是带查询串的 /contact 链接都必须显式声明 `type=`**。
 *
 * 上面那组用例证明的是"解析器认得 type"；这一组证明的是"调用方真的传了 type"。
 * 两者是同一件事的两半，只测解析器的话，下一个新入口照抄旧写法（只传 subject + message）
 * 照样全绿——而它在非中英文下是静默失效的，正是这个模块诞生的原因。
 *
 * 只查带 `?` 的链接：`href="/contact"` 这种纯入口链接没有预填意图，不该被拦。
 */
describe('/contact 预填链接必须显式传 type（调用方接线）', () => {
  /**
   * 取出 `/contact?` 所在的**那个字符串字面量**再判断，而不是"往后看 N 个字符"：
   * 窗口式判断会漏掉"type= 恰好排在窗口外"的写法，也会把相邻的另一条链接算进来。
   */
  function prefillLinksMissingType(source: string): string[] {
    const missing: string[] = [];
    for (const match of source.matchAll(/\/contact\?/g)) {
      const tail = source.slice(match.index);
      const end = tail.slice(1).search(/[`"'\n]/);
      const literal = end === -1 ? tail : tail.slice(0, end + 1);
      if (!literal.includes('type=')) missing.push(literal.split('\n')[0]!);
    }
    return missing;
  }

  it('源码里每个 `/contact?…` 都带 type=', () => {
    const offenders: string[] = [];
    let total = 0;
    for (const dir of SCAN_DIRS) {
      for (const file of collectSourceFiles(join(PROJECT_ROOT, dir))) {
        const source = stripComments(readFileSync(file, 'utf8'));
        total += source.match(/\/contact\?/g)?.length ?? 0;
        for (const bad of prefillLinksMissingType(source)) {
          offenders.push(`${file} → ${bad}`);
        }
      }
    }
    expect(offenders).toEqual([]);
    // 防空转：确认扫描器真的读到了这些链接（否则"零违规"只说明它没在看）。
    expect(total).toBeGreaterThanOrEqual(5);
  });

  it('反证：漏传 type 的链接会被抓出来（旧写法的真实形态）', () => {
    const legacy = "router.push(`/contact?subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=hi`);";
    expect(prefillLinksMissingType(legacy)).toHaveLength(1);

    const good = "router.push(`/contact?type=custom&subject=x&message=y`);";
    expect(prefillLinksMissingType(good)).toEqual([]);

    // 纯入口链接（没有查询串）不该被这条规则误伤。
    expect(prefillLinksMissingType('<Link href="/contact" className="btn-primary">联系我们</Link>')).toEqual([]);
  });
});
