import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import PrivacyClient from './PrivacyClient';
import { OPEN_GRAPH_SHARED, TWITTER_SHARED } from '../shared-metadata';
import { resolveLang } from '@/lib/lang';
import { dictFor } from '@/lib/locale-dict';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export async function generateMetadata(): Promise<Metadata> {
  const lang = resolveLang((await cookies()).get('language')?.value);
  const t = dictFor(lang).privacy;
  return {
    title: t.title,
    description: t.intro,
    alternates: { canonical: '/privacy' },
    openGraph: {
      ...OPEN_GRAPH_SHARED,
      url: `${SITE_URL}/privacy`,
      title: t.title,
      description: t.intro,
    },
    // twitter 与 openGraph 一样是整体替换：不写这块，分享到 X 会沿用首页文案。
    twitter: {
      ...TWITTER_SHARED,
      title: t.title,
      description: t.intro,
    },
  };
}

export default function PrivacyPage() {
  return <PrivacyClient />;
}
