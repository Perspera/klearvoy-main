/**
 * JSON-LD 结构化数据组件
 * 用于在页面中注入 Schema.org 结构化数据，提升搜索引擎理解和展示效果。
 *
 * 脚本正文一律经 `serializeJsonLd`：页面不要自己 `JSON.stringify` 再塞进
 * `<script type="application/ld+json">`，否则正文里的 `</script>` 会把元素提前闭合。
 */

import { serializeJsonLd } from '@/lib/jsonld';

/** 唯一的 JSON-LD script 出口。新页面把数据传进来，不要再内联 script。 */
export function JsonLdScript({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
