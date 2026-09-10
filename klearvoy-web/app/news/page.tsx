import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import NewsClient from './NewsClient';
import { OPEN_GRAPH_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  const t = dictFor(lang).news;
  return {
    title: t.title,
    description: t.heroSubtitle,
    alternates: { canonical: '/news' },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/news`,
      title: t.title,
      description: t.heroSubtitle,
    },
  };
}

export default function NewsPage() {
  return <NewsClient />;
}
