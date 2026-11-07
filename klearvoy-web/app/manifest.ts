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
    // 图标口径（C2 收口）：src 指向的每个文件都必须存在，且声明的 sizes 必须与文件**实际**
    // 尺寸一致——这条以前没人守，于是出现过"把 2512x1402 的横版图同时声明成 192x192 / 512x512"。
    // 守卫：lib/manifest-icons.test.ts。
    icons: [
      {
        src: '/favicon.ico',
        // 该 ico 是多尺寸容器（16/32/48/256），列全比只写一个 48x48 更贴合实际。
        // 内嵌 PNG 必须是 8-bit RGBA（color type 6）。RGB（color type 2）会被
        // Next 16 Turbopack 的 ICO 解码器拒掉：The PNG is not in RGBA format!
        // 换稿时保留像素、把 alpha 写成不透明即可。守卫：lib/manifest-icons.test.ts。
        sizes: '16x16 32x32 48x48 256x256',
        type: 'image/x-icon',
      },
      {
        src: '/assets/images/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/assets/images/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/assets/images/icons/maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/assets/images/icons/maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    categories: ['business', 'manufacturing'],
    // lang / dir 描述的是**本清单自身的文字**（name / short_name / description 都是英文），
    // 不是站点 UI 的语言与方向——按 Web App Manifest 规范这就是这两个字段的语义。
    // 因此它们**不该**跟着访客语言变：manifest 是静态路由，读不到 cookie，
    // 而"站点是 RTL"由根布局的 <html dir> 表达。这里写死 ltr 不是漏改。
    lang: 'en',
    dir: 'ltr',
    // C2 图标（2026-11-07）：代码侧可上线正式稿，不是设计师交稿。
    // 主标 public/assets/images/brand/logo.svg：#171717 底、青瓷 #4F7F72 圆、几何 K。
    // 同名 PNG / favicon / apple-icon 都从这套几何导出。maskable 内容在中心安全圆内。
    // 日后换成设计师稿：覆盖 logo.svg 与这四个 PNG（尺寸仍是 192/512）以及
    // app/favicon.ico、app/apple-icon.png。尺寸不变则本文件不用改；
    // 改 sizes 时 lib/manifest-icons.test.ts 会先红。
    orientation: 'any',
    prefer_related_applications: false,
  };
}
