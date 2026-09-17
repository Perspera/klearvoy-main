import type { NextConfig } from "next";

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
