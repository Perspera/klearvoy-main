export interface ImageEntry {
  url?: string;
  alt?: string;
  is_cover?: boolean;
  sort_order?: number;
}

export const FALLBACK_PRODUCT_IMAGE = '/assets/images/products/wardrobe-handle-butterfly.png';
const LEGACY_OSS_PREFIX_RE = /^https?:\/\/klearvoy\.oss-cn-guangzhou\.aliyuncs\.com\//i;

/**
 * Cleans dictionary display labels where legacy color/finish records store
 * long slash-delimited search synonym dumps (e.g. "灰色/哑灰/喷粉灰/...").
 * Returns the concise primary label when 3+ slash-separated synonyms exist.
 */
export function cleanDictDisplayName(raw: string | undefined | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (!s.includes('/')) return s;
  const parts = s.split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return s;
  // Preserve short numeric/grade specs like "304/316/430" or "M4/M5/M6".
  const allShortCodes = parts.every((p) => /^[A-Za-z0-9._-]{1,6}$/.test(p));
  if (allShortCodes && s.length < 24) return s;
  return parts[0];
}

export function cleanDictList(items: { name?: string }[] | undefined | null): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .map((it) => cleanDictDisplayName(it?.name))
    .filter(Boolean)
    .join(', ');
}

/**
 * Resolves either a legacy absolute OSS URL (proxied same-origin via /oss-media/
 * to avoid Chrome ERR_BLOCKED_BY_ORB), a relative asset path, or a PocketBase
 * file path into a usable image URL.
 */
export function resolveImageUrl(
  item: string | ImageEntry | null | undefined,
  apiBase = '',
): string {
  if (!item) return FALLBACK_PRODUCT_IMAGE;
  const raw = typeof item === 'string' ? item.trim() : (item.url || '').trim();
  if (!raw) return FALLBACK_PRODUCT_IMAGE;
  if (LEGACY_OSS_PREFIX_RE.test(raw)) {
    return `/oss-media/${raw.replace(LEGACY_OSS_PREFIX_RE, '')}`;
  }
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

export const MEDIA_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.PUBLIC_MEDIA_BASE) || '/assets';

export function resolveVideoUrl(fileName: string): string {
  return `${MEDIA_BASE.replace(/\/$/, '')}/videos/${fileName}`;
}

export function resolveCatalogUrl(fileName: string): string {
  return `${MEDIA_BASE.replace(/\/$/, '')}/catalogs/${fileName}`;
}

export const FACTORY_VIDEOS = [
  {
    key: 'factoryOverview',
    src: resolveVideoUrl('factory-overview.mp4'),
    captions: 'factory-overview',
  },
  {
    key: 'productionLine',
    src: resolveVideoUrl('factory-production-line.mp4'),
    captions: 'factory-production-line',
  },
  {
    key: 'factoryShowcase',
    src: resolveVideoUrl('factory-showcase-20260422.mp4'),
    captions: 'factory-showcase',
  },
] as const;
