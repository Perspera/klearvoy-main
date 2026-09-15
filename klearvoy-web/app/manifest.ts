import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Klearvoy Hardware Furniture',
    short_name: 'Klearvoy',
    description:
      'Premium hardware furniture manufacturer - durable hinges, handles, slides and wardrobe hardware',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#171717',
    icons: [
      {
        src: '/favicon.ico',
        sizes: '48x48',
        type: 'image/x-icon',
      },
      {
        src: '/assets/images/hero/office-logo.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/assets/images/hero/office-logo.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
    categories: ['business', 'manufacturing'],
    // lang / dir 描述的是**本清单自身的文字**（name / short_name / description 都是英文），
    // 不是站点 UI 的语言与方向——按 Web App Manifest 规范这就是这两个字段的语义。
    // 因此它们**不该**跟着访客语言变：manifest 是静态路由，读不到 cookie，
    // 而"站点是 RTL"由根布局的 <html dir> 表达。这里写死 ltr 不是漏改。
    lang: 'en',
    dir: 'ltr',
    // TODO(等设计资源)：图标缺 maskable 变体——maskable 需要 40% 安全区留白，
    // 直接复用现有 logo 会在圆形/异形裁切下被切掉边缘，故等专门的留白版图。
    orientation: 'any',
    prefer_related_applications: false,
  };
}
