import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

// 登录页是客户端组件（无法导出 metadata），但 metadata 是**按路由段解析**的：
// 同一段的 layout 导出 metadata，子段的 page 就会继承它。这里只做两件事：
//   1. 给一个像样的标签页标题；
//   2. 明确 robots noindex/nofollow —— 贸易买家登录页不该被搜索引擎抓取，
//      也不应出现在 sitemap 里（sitemap.ts 已同步移除）。
export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  return {
    title: dictFor(lang).auth.loginTitle,
    robots: { index: false, follow: false },
  };
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
