/**
 * 产品详情路径参数。
 *
 * 数字 id（`/products/229`）继续按主键查。人类 SKU / companyCode（`/products/FI.0166`）
 * 走 `/api/products/code/{companyCode}`。两条都要能打开同一个产品；canonical 仍指向数字 id，
 * 避免同一条记录被收成两页。
 *
 * 不用 `Number()` 判断：`1.5`、`1e3`、`0x10` 都会被当成有效 id，同一产品就能出现在多条 URL 上。
 * 与新闻、案例详情的 `parseId` 同一口径。
 */

/** 非零十进制整数。纯数字只解释成主键，不再拿去当编码查一遍。 */
export function parseProductId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

/** 与后台表单的编码长度上限一致（`PRODUCT_SCALAR_LIMITS.companyCode`）。 */
const COMPANY_CODE_MAX = 50;

/**
 * 允许出现在路径里的编码：字母或数字开头，其余是字母、数字、点、下划线、连字符。
 * 拒绝空串、空格、斜杠和 `..`，避免把路径穿越送进后端。
 */
const COMPANY_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** 不是主键的路径段。能当 companyCode 查才返回原文，否则 null（页面走 404，不发请求）。 */
export function parseCompanyCodeParam(raw: string): string | null {
  const code = raw.trim();
  if (parseProductId(code) !== null) return null;
  if (code.length < 1 || code.length > COMPANY_CODE_MAX) return null;
  if (!COMPANY_CODE.test(code)) return null;
  return code;
}
