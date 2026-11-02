/**
 * 把结构化数据序列化成可以放进
 * `<script type="application/ld+json">` 的正文。
 *
 * `JSON.stringify` 会转义引号、反斜杠和控制字符，这只够当一份 JSON，
 * 不够当一段 HTML 脚本。脚本数据态里，解析器看到大小写不敏感的 `</script`
 * 就结束元素，不管这段字符是不是包在 JSON 字符串里。产品名、新闻标题、
 * 案例正文都是运营可写的，不能假设里面没有 `<`。
 *
 * 本仓用 `dangerouslySetInnerHTML` 写入，React 对这条路径原样输出。
 * 它只对 `<script>` 的字符串子节点做替换，而且只把单词 script 里的 `s`
 * 换成 `\u0073`——`<` 还在，`</SCRIPT>` 一类写法只要没走到那条路径就完全不处理。
 * 只替换字面量 `</script>` 同样会漏（大小写、`</script ` 后的空白、`<!--`）。
 *
 * 这里把每一个 `<` 写成 `\u003c`（仍是合法 JSON，解析后还是 `<`）。
 * `&`、`>`、U+2028、U+2029 一起转：与 Next 写入内联 JSON 时用的集合相同，
 * 避免 `&` 被当成字符引用、`>` 提前结束注释，以及两个行分隔符在
 * 旧解析器里把脚本切成两行。
 */

const ESCAPE_LOOKUP: Record<string, string> = {
  '&': '\\u0026',
  '>': '\\u003e',
  '<': '\\u003c',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

const ESCAPE_REGEX = /[&><\u2028\u2029]/g;

export function serializeJsonLd(data: unknown): string {
  const json = JSON.stringify(data);
  if (json === undefined) {
    throw new TypeError('serializeJsonLd: value cannot be serialized to JSON');
  }
  return json.replace(ESCAPE_REGEX, (ch) => ESCAPE_LOOKUP[ch] ?? ch);
}
