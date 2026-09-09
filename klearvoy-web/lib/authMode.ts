/**
 * 认证通道判定（纯函数，O2 抽取以便 Vitest 单测）。
 *
 * 是否走 "localStorage Bearer 模式"：仅当 API 为绝对地址
 * （本地跨端口开发，localhost:3000 → :8080）时为 true；
 * 生产同域（相对路径）以 httpOnly Cookie 认证，不在 localStorage
 * 存放/读取 token，缩小 XSS 窃取面。
 *
 * @param apiBaseUrl 前端 API 基地址（process.env.NEXT_PUBLIC_API_URL 或 ''）
 * @param hasWindow  是否运行在浏览器环境（服务端渲染时为 false）
 */
export function resolveLocalAuthMode(apiBaseUrl: string, hasWindow: boolean): boolean {
  if (!hasWindow) return false;
  return /^https?:\/\//i.test(apiBaseUrl);
}
