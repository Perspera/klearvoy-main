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
    // C2 图标现状（2026-09-23 收口，原文是 TODO(等设计资源)，现已落地为**派生兜底**）：
    //
    // 之前 icons 把 public/assets/images/hero/office-logo.png 同时声明成 192x192 与 512x512，
    // 但那个文件其实是 2512x1402 的**横版场景照**（会议室 + 桌上 KLEARVOY 木质铭牌），
    // 既不是方形也不是 logo——声明与文件对不上，且没有 maskable 变体。
    //
    // 现在改用从该素材派生的兜底图（public/assets/images/icons/）：品牌色 #171717 底 +
    // 黄铜色 #C4A484 的 KLEARVOY 字标（Georgia Bold）。字标排两行（KLEAR / VOY）：
    // 单行时字标宽高比约 10.9:1，缩进方形画布后字高只有十几 px，小尺寸下认不出。
    // maskable 变体把内容收在**中心 80% 直径的安全圆**内（实测角点距 176px < 安全半径 205px），
    // 圆形/异形裁切不会切到字。派生步骤：横版源图 → 取字标字形 → 用品牌色重绘为方形 PNG。
    //
    // **它不是设计稿，只是"装得上、不被裁"的兜底。何时替换**：拿到真正的 logo 设计稿后，
    // 用同名文件覆盖 public/assets/images/icons/ 下这四个 PNG（尺寸保持 192/512）即可，
    // 本文件无需改动；若设计稿尺寸不同，改这里的 sizes 时 lib/manifest-icons.test.ts 会先红提醒。
    orientation: 'any',
    prefer_related_applications: false,
  };
}
