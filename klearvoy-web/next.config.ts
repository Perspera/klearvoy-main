import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// 仓库根还有一份 package-lock.json。不钉根目录时，Next 会把它当成 Turbopack 根，
// next/font 在那个根下解析失败（`queries have exactly one entry`），`next build` 起不来。
const appRoot = path.dirname(fileURLToPath(import.meta.url));

// next/image 允许代理的远程图片域名白名单（默认只放行官网与 OSS bucket 域名）。
// 部署如需扩展，用环境变量 NEXT_PUBLIC_IMAGE_HOSTS 提供逗号分隔清单覆盖默认值。
const DEFAULT_IMAGE_HOSTS = [
  "www.klearvoy.com",
  "klearvoy.oss-cn-guangzhou.aliyuncs.com",
];

function imageHosts(): { protocol: "https"; hostname: string }[] {
  const fromEnv = (process.env.NEXT_PUBLIC_IMAGE_HOSTS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const hosts = fromEnv.length > 0 ? fromEnv : DEFAULT_IMAGE_HOSTS;
  return hosts.map((hostname) => ({ protocol: "https", hostname }));
}

const nextConfig: NextConfig = {
  turbopack: {
    root: appRoot,
  },
  /**
   * 构建产物目录可经环境变量覆盖。
   *
   * 为什么需要这个开关：本仓的开发沙箱里，safe-delete 会给**每轮 50 次删除**设预算，
   * 而 `next build` 开头必先清空 `distDir` —— 清 `.next`（两千多个文件）直接撞预算、构建中止。
   * 指向一个**空目录**（如 `NEXT_DIST_DIR=.next/exp`）就没有东西可清，构建能正常跑完。
   * 不设该变量时行为完全不变（仍是 `.next`），所以对日常开发与 CI 零影响。
   */
  distDir: process.env.NEXT_DIST_DIR || '.next',
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || '',
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || '',
  },
  compress: true,
  poweredByHeader: false,

  /**
   * 允许 `127.0.0.1` 作为 dev origin（OP-89）。
   *
   * Next 16 默认只放行 dev server 自己的 origin，对其它来源的 `/_next/**` dev 资源
   * （含 HMR 的 WebSocket）一律拦截并打印 `Blocked cross-origin request to Next.js
   * dev resource`。dev server 打印的 origin 是 `localhost:PORT`，于是**用 `127.0.0.1:PORT`
   * 访问时客户端 bootstrap 直接中止 —— 页面停在 SSR 静态 HTML 上，永远不水合**。
   *
   * 实测代价（2026-09-19）：后台冒烟 13 页全红，每页只报"页面上找不到期望文本「概览」"，
   * 看起来像页面文案写错，真因却是 JS 压根没跑。冒烟 runner 的 `SMOKE_BASE_URL` /
   * `SMOKE_ADMIN_BASE_URL` 是手填的，`127.0.0.1` 是最顺手的写法 —— 与其在文档里
   * 提醒"别写 127.0.0.1"，不如让两种写法都对。
   *
   * 只登记回环字面量：dev 专属配置，生产构建忽略；放行的也仅限本机。
   * 另一层兜底是 `scripts/hydration.mjs` 的水合探针 —— 万一还有别的成因让页面不水合，
   * 它会把"找不到期望文本"换成"页面未完成客户端水合"，不再让人去查页面文案。
   */
  allowedDevOrigins: ['127.0.0.1'],

  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    // Next 16 起 qualities 默认值是 [75]，未列入的 quality 会被"就近取整"：
    // 站点里实际使用的 85/90 此前全部被静默降为 75。这里显式放行实际用到的档位。
    qualities: [75, 85, 90],
    // 白名单收敛：不再允许任意 https 域名被当作图片源代理
    remotePatterns: imageHosts(),
  },

  // OP-42：experimental.optimizeCss 依赖 critters——上游 2024-10 起停止维护（社区分叉 beasties），
  // 在 Next 16/Turbopack 主线上属废弃实验特性，随时可能踩雷。Next 内置 CSS 优化已足够，移除。

  compiler: {
    // 生产剥离 console，但保留 console.error——error boundary（app/error.tsx）的线上诊断
    // 依赖它，整棵剥离会让 500 页在生产完全失声（OP-54⑥ / OP-40 同批修正）。
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error'] } : false,
  },
};

export default nextConfig;
