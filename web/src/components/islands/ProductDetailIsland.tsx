import { useEffect, useRef, useState } from 'preact/hooks';
import type { ProductSummary } from '../../lib/api';
import { resolveImageUrl } from '../../lib/media';
import { localeHref, type Lang } from '../../i18n';

interface Labels {
  zoomIn: string;
  prevImage: string;
  nextImage: string;
  close: string;
  inquireSeries: string;
  specsTitle: string;
  variantsTitle: string;
  variantDefault: string;
  customizationAvailable: string;
  customizationDescription: string;
  getQuote: string;
  customize: string;
  downloads: string;
  category: string;
  series: string;
  style: string;
  material: string;
  finish: string;
  install: string;
  subtype: string;
  code: string;
  customSubject: string;
  inquirySubject: string;
  customizeMessage: string;
  seriesInquiryMessage: string;
  notFound: string;
  backToProducts: string;
}

interface Props {
  lang: Lang;
  product: ProductSummary | null;
  liveFallback?: boolean;
  labels: Labels;
}

export default function ProductDetailIsland({ lang, product: initialProduct, liveFallback = false, labels }: Props) {
  const [product, setProduct] = useState<ProductSummary | null>(initialProduct);
  const [loading, setLoading] = useState(liveFallback && !initialProduct);
  const [notFound, setNotFound] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState(0);
  const zoomBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let targetId = initialProduct?.id || '';
    if (!targetId) {
      const m = window.location.pathname.match(/\/products\/([^/]+)/);
      if (m && m[1] && m[1] !== 'item') targetId = decodeURIComponent(m[1]);
    }
    if (!targetId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    // Always fetch latest product data so /admin/ edits reflect immediately without rebuild
    fetch(`/api/klearvoy/public/products/${encodeURIComponent(targetId)}?lang=${encodeURIComponent(lang)}`)
      .then(async (r) => {
        if (r.status === 404) {
          setNotFound(true);
          return;
        }
        const json = await r.json().catch(() => null);
        if (json?.success && json.data) {
          setProduct(json.data);
          document.title = `${json.data.name} | Klearvoy`;
          const defIdx = (json.data.variants || []).findIndex((v: any) => v.is_default);
          if (defIdx >= 0) setSelectedVariant(defIdx);
        }
      })
      .catch(() => {
        if (!initialProduct) setNotFound(true);
      })
      .finally(() => setLoading(false));
  }, [lang, initialProduct?.id]);

  useEffect(() => {
    if (!initialProduct?.variants?.length) return;
    const defIdx = initialProduct.variants.findIndex((v) => v.is_default);
    if (defIdx >= 0) setSelectedVariant(defIdx);
  }, [initialProduct?.id]);

  const rawImages = product?.images ?? [];
  const hasImages = rawImages.length > 0;
  const images = hasImages
    ? rawImages.map((img) => ({ url: resolveImageUrl(img), alt: img.alt || product?.name || '' }))
    : [];

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
        zoomBtnRef.current?.focus();
      }
      if (e.key === 'ArrowRight' && images.length > 1) setActiveImage((i) => (i + 1) % images.length);
      if (e.key === 'ArrowLeft' && images.length > 1) setActiveImage((i) => (i === 0 ? images.length - 1 : i - 1));
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [lightboxOpen, images.length]);

  if (loading) {
    return <div class="py-20 text-center text-sm text-muted">...</div>;
  }

  if (notFound || !product) {
    return (
      <div class="py-20 text-center">
        <h1 class="text-h2 text-ink">{labels.notFound}</h1>
        <a href={localeHref(lang, '/products')} class="btn-primary mt-6 inline-flex">
          {labels.backToProducts}
        </a>
      </div>
    );
  }

  const variants = product.variants ?? [];
  const currentImg = images[activeImage] ?? images[0];
  const currentVariant = variants[selectedVariant] ?? null;

  const variantLabel = (v: (typeof variants)[number]) =>
    (v.size_text || '').trim() || (v.install_method_code || '').trim() || labels.variantDefault;

  const customizeHref = `${localeHref(lang, '/contact')}?type=custom&subject=${encodeURIComponent(
    labels.customSubject,
  )}&message=${encodeURIComponent(
    labels.customizeMessage.replace('{{name}}', product.name).replace('{{code}}', product.company_code),
  )}`;

  const seriesInquiryHref = product.series?.slug
    ? `${localeHref(lang, '/contact')}?type=project&subject=${encodeURIComponent(
        labels.inquirySubject,
      )}&message=${encodeURIComponent(
        labels.seriesInquiryMessage.replace('{{series}}', product.series.name).replace('{{slug}}', product.series.slug),
      )}`
    : '';

  const specRows: { label: string; value: string }[] = [];
  if (product.category?.name) specRows.push({ label: labels.category, value: product.category.name });
  if (product.series?.name) specRows.push({ label: labels.series, value: product.series.name });
  if (product.style?.name) specRows.push({ label: labels.style, value: product.style.name });
  if (product.materials?.length) specRows.push({ label: labels.material, value: product.materials.map((m) => m.name).join(', ') });
  if (product.finishes?.length) specRows.push({ label: labels.finish, value: product.finishes.map((f) => f.name).join(', ') });
  if (product.install_method?.name) specRows.push({ label: labels.install, value: product.install_method.name });
  if (product.subtype) specRows.push({ label: labels.subtype, value: product.subtype });

  return (
    <>
      <div class="grid grid-cols-1 items-start gap-10 pb-24 lg:pb-16 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Sticky gallery */}
        <div class="lg:sticky lg:top-24 lg:self-start">
          <div class="relative mb-4 aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-surface">
            {hasImages && currentImg ? (
              <>
                <img src={currentImg.url} alt={currentImg.alt} class="h-full w-full object-contain p-4" />
                <button
                  ref={zoomBtnRef}
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={labels.zoomIn}
                  title={labels.zoomIn}
                  class="absolute end-3 top-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-sm hover:bg-white hover:text-ink"
                >
                  <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path stroke-linecap="round" d="M20 20l-3.5-3.5M11 8v6M8 11h6" />
                  </svg>
                </button>
              </>
            ) : (
              <div class="flex h-full w-full flex-col items-center justify-center px-8 text-center">
                <span class="font-mono text-2xl font-bold text-accent-deep">{product.company_code}</span>
                <span class="mt-2 text-sm text-muted">{product.name}</span>
              </div>
            )}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveImage((i) => (i === 0 ? images.length - 1 : i - 1))}
                  aria-label={labels.prevImage}
                  class="absolute start-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-lg hover:bg-white hover:text-ink"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImage((i) => (i + 1) % images.length)}
                  aria-label={labels.nextImage}
                  class="absolute end-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-lg hover:bg-white hover:text-ink"
                >
                  ›
                </button>
                <span class="absolute bottom-4 end-4 rounded-full bg-black/60 px-2.5 py-1 text-xs tabular-nums text-white">
                  {activeImage + 1} / {images.length}
                </span>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div class="flex gap-2 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <button
                  key={`${img.url}-${idx}`}
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  aria-label={`${labels.prevImage} ${idx + 1}`}
                  class={`h-20 w-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-surface p-1 transition-colors ${
                    idx === activeImage ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={img.url} alt="" class="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details & Variants */}
        <div class="min-w-0">
          {product.series?.name && (
            <a
              href={localeHref(lang, `/series/${encodeURIComponent(product.series.slug)}`)}
              class="mb-2 inline-block rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-deep hover:bg-accent hover:text-white"
            >
              {product.series.name}
            </a>
          )}
          <h1 class="text-h2 font-bold text-ink md:text-h2-lg">{product.name}</h1>
          <p class="mt-2 font-mono text-sm text-muted">
            {labels.code}: {product.company_code}
            {product.sht_model && product.sht_model !== product.company_code ? ` · ${product.sht_model}` : ''}
          </p>

          {product.description && (
            <p class="mt-5 text-body-sm leading-relaxed text-slate md:text-body">{product.description}</p>
          )}

          {variants.length > 0 && (
            <div class="mt-6 rounded-2xl border border-[var(--border-soft)] bg-surface p-4">
              <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-ink">{labels.variantsTitle}</h2>
              <div class="flex flex-wrap gap-2">
                {variants.map((v, idx) => (
                  <button
                    key={v.id || idx}
                    type="button"
                    onClick={() => setSelectedVariant(idx)}
                    aria-pressed={idx === selectedVariant}
                    class={`min-h-9 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      idx === selectedVariant
                        ? 'border-accent bg-accent text-white'
                        : 'border-border bg-white text-ink hover:border-accent'
                    }`}
                  >
                    {variantLabel(v)}
                  </button>
                ))}
              </div>
              {currentVariant && (currentVariant.length_mm || currentVariant.width_mm || currentVariant.height_mm || currentVariant.thickness_mm) && (
                <p class="mt-3 font-mono text-xs text-muted">
                  {[
                    currentVariant.length_mm ? `L ${currentVariant.length_mm}mm` : '',
                    currentVariant.width_mm ? `W ${currentVariant.width_mm}mm` : '',
                    currentVariant.height_mm ? `H ${currentVariant.height_mm}mm` : '',
                    currentVariant.thickness_mm ? `T ${currentVariant.thickness_mm}mm` : '',
                  ].filter(Boolean).join(' × ')}
                </p>
              )}
            </div>
          )}

          <div class="mt-6 flex flex-wrap gap-3">
            <a href={localeHref(lang, '/contact')} class="btn-primary rounded-full px-6">
              {labels.getQuote}
            </a>
            <a href={customizeHref} class="btn-secondary rounded-full px-6">
              {labels.customize}
            </a>
            {seriesInquiryHref && (
              <a href={seriesInquiryHref} class="btn-secondary rounded-full px-6">
                {labels.inquireSeries}
              </a>
            )}
          </div>

          {specRows.length > 0 && (
            <div class="mt-8 overflow-hidden rounded-2xl border border-[var(--border-soft)]">
              <div class="border-b border-[var(--border-soft)] bg-surface px-5 py-3 text-xs font-semibold uppercase tracking-wider text-ink">
                {labels.specsTitle}
              </div>
              <dl class="divide-y divide-[var(--border-soft)]">
                {specRows.map((row) => (
                  <div key={row.label} class="grid grid-cols-[130px_1fr] gap-4 px-5 py-3 text-sm">
                    <dt class="font-medium text-muted">{row.label}</dt>
                    <dd class="text-ink">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div class="mt-6 rounded-2xl border border-accent/25 bg-accent-soft/40 p-5">
            <h3 class="text-sm font-semibold text-accent-deep">{labels.customizationAvailable}</h3>
            <p class="mt-1.5 text-xs leading-relaxed text-slate">{labels.customizationDescription}</p>
            <a href={localeHref(lang, '/download')} class="mt-3 inline-block text-xs font-semibold text-accent-deep hover:underline">
              {labels.downloads} →
            </a>
          </div>
        </div>
      </div>

      {/* Sticky mobile bottom CTA bar */}
      <div class="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-border bg-white/95 px-4 py-3 shadow-lg backdrop-blur lg:hidden">
        <a href={localeHref(lang, '/contact')} class="btn-primary flex-1 min-h-11 rounded-full text-xs">
          {labels.getQuote}
        </a>
        <a href={customizeHref} class="btn-secondary flex-1 min-h-11 rounded-full text-xs">
          {labels.customize}
        </a>
      </div>

      {/* Accessible Lightbox with Prev/Next & counter */}
      {lightboxOpen && hasImages && currentImg && (
        <div
          role="dialog"
          aria-modal="true"
          class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
          onClick={() => { setLightboxOpen(false); zoomBtnRef.current?.focus(); }}
        >
          <button
            type="button"
            onClick={() => { setLightboxOpen(false); zoomBtnRef.current?.focus(); }}
            aria-label={labels.close}
            class="absolute end-4 top-4 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/15 text-lg text-white hover:bg-white/25"
          >
            ×
          </button>
          <img
            src={currentImg.url}
            alt={currentImg.alt}
            onClick={(e) => e.stopPropagation()}
            class="max-h-[80vh] max-w-[92vw] object-contain"
          />
          {images.length > 1 && (
            <div class="mt-4 flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-label={labels.prevImage}
                onClick={() => setActiveImage((i) => (i === 0 ? images.length - 1 : i - 1))}
                class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                ‹
              </button>
              <span class="text-sm tabular-nums text-white">{activeImage + 1} / {images.length}</span>
              <button
                type="button"
                aria-label={labels.nextImage}
                onClick={() => setActiveImage((i) => (i + 1) % images.length)}
                class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                ›
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
