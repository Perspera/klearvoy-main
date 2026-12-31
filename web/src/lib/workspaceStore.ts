import type { ProductSummary } from './api';
import { resolveImageUrl } from './media';

export type LengthUnit = 'mm' | 'in';

export interface WorkspaceProduct {
  id: string;
  company_code: string;
  name: string;
  image: string;
  category: string;
  series: string;
  style: string;
  material: string;
  finish: string;
  install: string;
  subtype: string;
  lang?: string;
  dimsMm?: {
    l?: number | null;
    w?: number | null;
    h?: number | null;
    t?: number | null;
  };
  size_text?: string;
}

const BAG_KEY = 'kv_spec_bag_v2';
const COMPARE_KEY = 'kv_compare_v2';
const UNIT_KEY = 'kv_unit_v2';
const QUOTE_DRAFT_KEY = 'kv_quote_draft_v2';
const MAX_BAG_ITEMS = 30;

const EVENT_CHANGE = 'kv:workspace-change';
const EVENT_TOAST = 'kv:toast';
const EVENT_OPEN_SEARCH = 'kv:open-search';

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readJsonArray(key: string): WorkspaceProduct[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === 'string') : [];
  } catch {
    return [];
  }
}

function writeJsonArray(key: string, items: WorkspaceProduct[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(EVENT_CHANGE));
}

export function productToWorkspaceItem(p: ProductSummary): WorkspaceProduct {
  const hasImages = Array.isArray(p.images) && p.images.length > 0;
  const cover = hasImages
    ? p.images.find((img) => img.is_cover && img.url) ?? p.images.find((img) => img.url)
    : null;
  const variants = p.variants ?? [];
  const defVariant = variants.find((v) => v.is_default) ?? variants[0];
  return {
    id: p.id,
    company_code: p.company_code || p.id,
    name: p.name || p.company_code || p.id,
    image: cover ? resolveImageUrl(cover) : '',
    category: p.category?.name || '',
    series: p.series?.name || '',
    style: p.style?.name || '',
    material: p.materials?.map((m) => m.name).filter(Boolean).join(', ') || '',
    finish: p.finishes?.map((f) => f.name).filter(Boolean).join(', ') || '',
    install: p.install_method?.name || '',
    subtype: p.subtype || '',
    lang: p.lang || undefined,
    dimsMm: defVariant
      ? {
          l: defVariant.length_mm ?? null,
          w: defVariant.width_mm ?? null,
          h: defVariant.height_mm ?? null,
          t: defVariant.thickness_mm ?? null,
        }
      : undefined,
    size_text: defVariant?.size_text || '',
  };
}

export function formatMm(mm: number, unit: LengthUnit): string {
  if (!Number.isFinite(mm)) return '';
  if (unit === 'in') return `${(mm / 25.4).toFixed(2)} in`;
  const rounded = Number.isInteger(mm) ? String(mm) : String(Number(mm.toFixed(1)));
  return `${rounded} mm`;
}

export function formatProductDimensions(
  item: Pick<WorkspaceProduct, 'dimsMm' | 'size_text'>,
  unit: LengthUnit,
): string {
  const d = item.dimsMm;
  if (d) {
    const parts: string[] = [];
    if (d.l != null && d.l > 0) parts.push(`L ${formatMm(d.l, unit)}`);
    if (d.w != null && d.w > 0) parts.push(`W ${formatMm(d.w, unit)}`);
    if (d.h != null && d.h > 0) parts.push(`H ${formatMm(d.h, unit)}`);
    if (d.t != null && d.t > 0) parts.push(`T ${formatMm(d.t, unit)}`);
    if (parts.length > 0) return parts.join(' × ');
  }
  return (item.size_text || '').trim();
}

export function getSpecBag(): WorkspaceProduct[] {
  return readJsonArray(BAG_KEY);
}

export function toggleSpecBag(item: WorkspaceProduct): { added: boolean; items: WorkspaceProduct[]; limit?: boolean } {
  const current = readJsonArray(BAG_KEY);
  const idx = current.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    current.splice(idx, 1);
    writeJsonArray(BAG_KEY, current);
    return { added: false, items: current };
  }
  if (current.length >= MAX_BAG_ITEMS) {
    return { added: false, items: current, limit: true };
  }
  const next = [...current, item];
  writeJsonArray(BAG_KEY, next);
  return { added: true, items: next };
}

export function replaceWorkspaceItem(item: WorkspaceProduct): void {
  if (!isBrowser()) return;
  for (const key of [BAG_KEY, COMPARE_KEY]) {
    const arr = readJsonArray(key);
    const idx = arr.findIndex((x) => x.id === item.id);
    if (idx >= 0) {
      arr[idx] = item;
      writeJsonArray(key, arr);
    }
  }
}

export function setPendingQuoteDraft(message: string): void {
  if (!isBrowser()) return;
  try {
    window.sessionStorage.setItem(QUOTE_DRAFT_KEY, message);
  } catch {
    // ignore storage errors
  }
}

export function consumePendingQuoteDraft(): string {
  if (!isBrowser()) return '';
  try {
    const val = window.sessionStorage.getItem(QUOTE_DRAFT_KEY) || '';
    if (val) window.sessionStorage.removeItem(QUOTE_DRAFT_KEY);
    return val;
  } catch {
    return '';
  }
}

let scrollLockCount = 0;

export function acquireScrollLock(): void {
  if (!isBrowser()) return;
  scrollLockCount += 1;
  if (scrollLockCount === 1) {
    document.body.style.overflow = 'hidden';
  }
}

export function releaseScrollLock(): void {
  if (!isBrowser()) return;
  if (scrollLockCount > 0) scrollLockCount -= 1;
  if (scrollLockCount === 0) {
    document.body.style.overflow = '';
  }
}

export function clearSpecBag(): void {
  writeJsonArray(BAG_KEY, []);
}

export function getCompareItems(): WorkspaceProduct[] {
  return readJsonArray(COMPARE_KEY);
}

export function toggleCompareItem(
  item: WorkspaceProduct,
): { status: 'added' | 'removed' | 'limit'; items: WorkspaceProduct[] } {
  const current = readJsonArray(COMPARE_KEY);
  const idx = current.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    current.splice(idx, 1);
    writeJsonArray(COMPARE_KEY, current);
    return { status: 'removed', items: current };
  }
  if (current.length >= 3) {
    return { status: 'limit', items: current };
  }
  const next = [...current, item];
  writeJsonArray(COMPARE_KEY, next);
  return { status: 'added', items: next };
}

export function clearCompareItems(): void {
  writeJsonArray(COMPARE_KEY, []);
}

export function getUnit(): LengthUnit {
  if (!isBrowser()) return 'mm';
  const raw = window.localStorage.getItem(UNIT_KEY);
  return raw === 'in' ? 'in' : 'mm';
}

export function setUnit(unit: LengthUnit): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(UNIT_KEY, unit);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(EVENT_CHANGE));
}

export function emitToast(message: string): void {
  if (!isBrowser()) return;
  (window as any).__kvPendingToast = message;
  window.dispatchEvent(new CustomEvent(EVENT_TOAST, { detail: message }));
}

export function openSpotlightSearch(): void {
  if (!isBrowser()) return;
  (window as any).__kvPendingSearch = true;
  window.dispatchEvent(new CustomEvent(EVENT_OPEN_SEARCH));
}

export function subscribeWorkspace(cb: () => void): () => void {
  if (!isBrowser()) return () => {};
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key === BAG_KEY || e.key === COMPARE_KEY || e.key === UNIT_KEY) {
      cb();
    }
  };
  window.addEventListener(EVENT_CHANGE, cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT_CHANGE, cb);
    window.removeEventListener('storage', onStorage);
  };
}

export { EVENT_TOAST, EVENT_OPEN_SEARCH };
