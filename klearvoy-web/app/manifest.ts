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
    lang: 'en',
    dir: 'ltr',
    orientation: 'any',
    prefer_related_applications: false,
  };
}
