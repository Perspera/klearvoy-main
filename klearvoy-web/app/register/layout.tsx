import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

// 同 app/login/layout.tsx：注册页也是客户端组件，用同段 layout 承载 metadata 与 robots。
export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  return {
    title: dictFor(lang).auth.registerTitle,
    robots: { index: false, follow: false },
  };
}

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
