import type { Metadata } from 'next';
import PrivacyClient from './PrivacyClient';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Klearvoy collects, uses and protects personal data submitted through this website.',
  alternates: {
    canonical: `${SITE_URL}/privacy`,
  },
};

export default function PrivacyPage() {
  return <PrivacyClient />;
}
