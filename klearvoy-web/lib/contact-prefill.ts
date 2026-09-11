/**
 * 联系表单的预填解析。
 *
 * 为什么单独抽出来并加单测：这段逻辑此前的判断依据是**预填文案本身的语言**
 * （`subject.includes('定制') || subject.includes('Customize')`），于是只有中文和英文能命中 ——
 * 德/俄/西/葡/阿/希/波/塞/乌 9 种语言下 products.customize 是 PERSONALIZAR / PRIVATE 之类，
 * 一律不包含 'Customize'，"定制请求"的琥珀色提示条与下拉框预选都不生效。
 * 案例页发的 'Project Inquiry'（英文）同样不命中，从来就没生效过。
 *
 * 现在改为**由发起页显式声明类型**（`?type=custom` / `?type=project`），
 * 文案嗅探只作为旧链接的兼容兜底保留。判断逻辑集中在这里，避免下一个调用方又各写一套。
 */

export type PrefillKind = 'custom' | 'project' | 'none';

/** 与 contact.subjects.* 的键一致；contact 页据此预选"咨询类型"下拉框。 */
export type PrefillSubjectKey = 'custom' | 'inquiry' | null;

export interface ContactPrefill {
  kind: PrefillKind;
  /** 预选的下拉项；none 时不改动用户的选择。 */
  subjectKey: PrefillSubjectKey;
  /** 是否显示"这是定制请求"的提示条。 */
  showCustomizeNotice: boolean;
}

/** 旧链接的兼容兜底：只认中英文文案。新链接不应该依赖它。 */
function looksLikeCustomize(text: string | null): boolean {
  if (!text) return false;
  return text.includes('定制') || text.includes('Customize');
}

export function resolveContactPrefill(params: URLSearchParams): ContactPrefill {
  const type = params.get('type');

  // 显式声明的 type 优先，且**先于**旧文案嗅探判断：否则一个带 type=project、
  // 但 subject 恰好含"定制"/"Customize"的链接会被误判成定制请求。
  if (type === 'custom') {
    return { kind: 'custom', subjectKey: 'custom', showCustomizeNotice: true };
  }
  if (type === 'project') {
    return { kind: 'project', subjectKey: 'inquiry', showCustomizeNotice: false };
  }

  // 旧链接兼容（无 type）：只认中英文文案。新链接不应依赖这条路径。
  if (looksLikeCustomize(params.get('subject'))) {
    return { kind: 'custom', subjectKey: 'custom', showCustomizeNotice: true };
  }
  return { kind: 'none', subjectKey: null, showCustomizeNotice: false };
}

/** 从查询串解析；非法查询串不抛异常，按"无预填"处理。 */
export function resolveContactPrefillFromSearch(search: string): ContactPrefill {
  try {
    return resolveContactPrefill(new URLSearchParams(search));
  } catch {
    return { kind: 'none', subjectKey: null, showCustomizeNotice: false };
  }
}
