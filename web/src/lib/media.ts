export interface ImageEntry {
  url?: string;
  alt?: string;
  is_cover?: boolean;
  sort_order?: number;
}

export const FALLBACK_PRODUCT_IMAGE = '/assets/images/products/wardrobe-handle-butterfly.png';

/**
 * Resolves either a legacy absolute OSS URL, a relative asset path,
 * or a PocketBase file path into a usable image URL.
 */
export function resolveImageUrl(
  item: string | ImageEntry | null | undefined,
  apiBase = '',
): string {
  if (!item) return FALLBACK_PRODUCT_IMAGE;
  const raw = typeof item === 'string' ? item.trim() : (item.url || '').trim();
  if (!raw) return FALLBACK_PRODUCT_IMAGE;
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  if (raw.startsWith('/api/')) {
    return apiBase ? `${apiBase.replace(/\/$/, '')}${raw}` : raw;
  }
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export function pickCoverImage(
  images: ImageEntry[] | undefined | null,
  apiBase = '',
): string {
  if (!images || images.length === 0) return FALLBACK_PRODUCT_IMAGE;
  const cover = images.find((img) => img.is_cover && img.url) ?? images.find((img) => img.url);
  return resolveImageUrl(cover, apiBase);
}

export const FACTORY_VIDEOS = [
  {
    key: 'factoryOverview',
    src: '/assets/videos/factory-overview.mp4',
    captions: 'factory-overview',
  },
  {
    key: 'productionLine',
    src: '/assets/videos/factory-production-line.mp4',
    captions: 'factory-production-line',
  },
  {
    key: 'factoryShowcase',
    src: '/assets/videos/factory-showcase-20260422.mp4',
    captions: 'factory-showcase',
  },
] as const;

export const MEDIA_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.PUBLIC_MEDIA_BASE) || '/assets';

export function resolveVideoUrl(fileName: string): string {
  return `${MEDIA_BASE.replace(/\/$/, '')}/videos/${fileName}`;
}

export function resolveCatalogUrl(fileName: string): string {
  return `${MEDIA_BASE.replace(/\/$/, '')}/catalogs/${fileName}`;
}
