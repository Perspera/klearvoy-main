import type { MetadataRoute } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // 只列真实存在的路径：此前还 disallow 了 '/demo/'，但本仓没有该路由
        // （无害，但会让后来者以为存在一个叫 demo 的目录）
        disallow: ['/admin/', '/api/', '/preview/'],
      },
      {
        userAgent: 'GPTBot',
        disallow: '/',
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
