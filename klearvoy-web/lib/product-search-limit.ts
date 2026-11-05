/**
 * 公开产品搜索的关键字上限。
 *
 * 与后端 `ProductQueryLimits.MAX_SEARCH_LENGTH` 一致。后端按**原文**长度计：
 * 先 trim 再比较会把两端空格垫出的超长关键字放行，而原样送去又会 400。
 * 这里只判断，不截断。
 */
export const PRODUCT_SEARCH_MAX_LENGTH = 200;

/** 原文长度超过上限。`null` / 缺省不是超长；不 trim。 */
export function isProductSearchTooLong(raw: string | null | undefined): boolean {
  return typeof raw === 'string' && raw.length > PRODUCT_SEARCH_MAX_LENGTH;
}
