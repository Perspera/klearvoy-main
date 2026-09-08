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
    // 白名单收敛：不再允许任意 https 域名被当作图片源代理
    remotePatterns: imageHosts(),
  },

  experimental: {
    optimizeCss: true,
  },

  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
};

export default nextConfig;
