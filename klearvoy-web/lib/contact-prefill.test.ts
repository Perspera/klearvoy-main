import { describe, expect, it } from 'vitest';
import { resolveContactPrefill, resolveContactPrefillFromSearch } from './contact-prefill';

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
