import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import ContactClient from './ContactClient';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  const t = dictFor(lang).contact;
  return {
    title: t.title,
    description: t.metaDescription,
    alternates: { canonical: '/contact' },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/contact`,
      title: t.title,
      description: t.metaDescription,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: t.title,
      description: t.metaDescription,
    },
  };
}

export default function ContactPage() {
  return <ContactClient />;
}
