import { useEffect, useState } from 'preact/hooks';
import type { ProductSummary } from '../../lib/api';
import { FALLBACK_PRODUCT_IMAGE, resolveImageUrl } from '../../lib/media';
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
  material: string;
  finish: string;
  install: string;
  dimensions: string;
  customizeMessage: string;
  seriesInquiryMessage: string;
}

interface Props {
  lang: Lang;
  product: ProductSummary;
  labels: Labels;
}

export default function ProductDetailIsland({ lang, product, labels }: Props) {
  const images =
    product.images && product.images.length > 0
      ? product.images.map((img) => ({ url: resolveImageUrl(img), alt: img.alt || product.name }))
      : [{ url: FALLBACK_PRODUCT_IMAGE, alt: product.name }];

  const variants = product.variants ?? [];
  const defaultIdx = variants.findIndex((v) => v.is_default);

  const [activeImage, setActiveImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState(defaultIdx > 0 ? defaultIdx : 0);

  const currentImg = images[activeImage] ?? images[0]!;
  const currentVariant = variants[selectedVariant] ?? null;

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight') setActiveImage((i) => (i + 1) % images.length);
      if (e.key === 'ArrowLeft') setActiveImage((i) => (i === 0 ? images.length - 1 : i - 1));
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [lightboxOpen, images.length]);

  const variantLabel = (v: (typeof variants)[number]) =>
    (v.size_text || '').trim() || (v.install_method_code || '').trim() || labels.variantDefault;

  const customizeHref = `${localeHref(lang, '/contact')}?type=custom&subject=${encodeURIComponent(
    product.company_code,
  )}&message=${encodeURIComponent(
    labels.customizeMessage
      .replace('{{name}}', product.name)
      .replace('{{code}}', product.company_code),
  )}`;

  const seriesInquiryHref = product.series?.slug
    ? `${localeHref(lang, '/contact')}?type=project&subject=${encodeURIComponent(
        product.series.name,
      )}&message=${encodeURIComponent(
        labels.seriesInquiryMessage
          .replace('{{series}}', product.series.name)
          .replace('{{slug}}', product.series.slug),
      )}`
    : '';

  const specRows: { label: string; value: string }[] = [];
  if (product.company_code) specRows.push({ label: 'SKU', value: product.company_code });
  if (product.sht_model) specRows.push({ label: 'Model', value: product.sht_model });
  if (product.install_method?.name) specRows.push({ label: labels.install, value: product.install_method.name });
  if (product.materials?.length) {
    specRows.push({ label: labels.material, value: product.materials.map((m) => m.name).join(', ') });
  }
  if (product.finishes?.length) {
    specRows.push({ label: labels.finish, value: product.finishes.map((f) => f.name).join(', ') });
  }
  if (currentVariant?.size_text) {
    specRows.push({ label: labels.dimensions, value: currentVariant.size_text });
  }

  return (
    <div class="grid grid-cols-1 items-start gap-10 pb-16 lg:grid-cols-[1.1fr_0.9fr]">
      {/* Sticky gallery */}
      <div class="lg:sticky lg:top-24 lg:self-start">
        <div class="relative mb-4 aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-surface">
          <img
            src={currentImg.url}
            alt={currentImg.alt}
            class="h-full w-full object-contain p-4"
          />
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={labels.zoomIn}
            title={labels.zoomIn}
            class="absolute end-3 top-3 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-sm hover:bg-white hover:text-ink"
          >
            +
          </button>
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
          <ul class="grid grid-cols-4 gap-2.5">
            {images.map((img, idx) => (
              <li key={`${img.url}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  class={`block aspect-square w-full cursor-pointer overflow-hidden rounded-2xl border-2 bg-surface ${
                    idx === activeImage ? 'border-accent opacity-100' : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={img.url} alt="" class="h-full w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Product info */}
      <div class="flex flex-col">
        {(product.category?.name || product.style?.name || product.series?.name) && (
          <div class="mb-4 flex flex-wrap items-center gap-2">
            {product.category?.name && (
              <span class="inline-flex min-h-9 items-center rounded-full bg-[var(--surface-tint)] px-3 font-display text-[11px] font-medium text-accent-deep">
                {product.category.name}
              </span>
            )}
            {product.style?.name && (
              <span class="inline-flex min-h-9 items-center rounded-full bg-[var(--surface-tint)] px-3 font-display text-[11px] font-medium text-accent-deep">
                {product.style.name}
              </span>
            )}
            {product.series?.name && (
              <>
                <a
                  href={localeHref(lang, `/series/${encodeURIComponent(product.series.slug)}`)}
                  class="inline-flex min-h-9 items-center rounded-full bg-[var(--surface-tint)] px-3 font-display text-[11px] font-medium text-accent-deep hover:bg-accent-soft"
                >
                  {product.series.name}
                </a>
                <a
                  href={seriesInquiryHref}
                  class="inline-flex min-h-9 items-center gap-1 rounded-full border border-border px-3 font-display text-[11px] font-medium text-slate hover:border-accent hover:text-accent-deep"
                >
                  {labels.inquireSeries}
                </a>
              </>
            )}
          </div>
        )}

        <p class="mb-2 font-display text-caption font-semibold uppercase tracking-[0.1em] text-accent">
          {product.company_code}
        </p>
        <h1 class="mb-3 text-h2 text-ink md:text-h2-lg">{product.name}</h1>

        {product.description && (
          <p class="mb-8 text-sm leading-relaxed text-muted">{product.description}</p>
        )}

        {specRows.length > 0 && (
          <div class="mb-8">
            <h2 class="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">
              {labels.specsTitle}
            </h2>
            <dl>
              {specRows.map((row) => (
                <div key={row.label} class="grid grid-cols-[38%_1fr] gap-4 border-b border-[var(--border-soft)] py-2.5 last:border-b-0">
                  <dt class="text-sm font-medium text-muted">{row.label}</dt>
                  <dd class="text-sm tabular-nums text-ink">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {variants.length > 0 && (
          <div class="mb-8">
            <h2 class="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">
              {labels.variantsTitle}
            </h2>
            <div class="flex flex-wrap gap-2">
              {variants.map((v, i) => (
                <button
                  key={v.id || i}
                  type="button"
                  onClick={() => setSelectedVariant(i)}
                  aria-pressed={i === selectedVariant}
                  class={i === selectedVariant ? 'chip chip-on' : 'chip'}
                >
                  {variantLabel(v)}
                </button>
              ))}
            </div>
            {currentVariant && (
              <p class="mt-3 text-sm text-zinc-600">
                {[currentVariant.size_text, currentVariant.install_method_code].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        )}

        <div class="mb-8 rounded-2xl border border-amber-300/60 bg-[var(--warning-soft)] p-5">
          <p class="mb-1 text-sm font-semibold text-ink">{labels.customizationAvailable}</p>
          <p class="text-xs leading-relaxed text-zinc-700">{labels.customizationDescription}</p>
        </div>

        <div class="mt-auto flex flex-col gap-3 sm:flex-row">
          <a href={localeHref(lang, '/contact')} class="btn-primary flex-1">{labels.getQuote}</a>
          <a href={customizeHref} class="btn-secondary flex-1 bg-white">{labels.customize}</a>
          <a href={localeHref(lang, '/download')} class="btn-secondary flex-1">{labels.downloads}</a>
        </div>
      </div>

      {/* Fullscreen Zoom Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          class="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label={labels.close}
            class="absolute end-5 top-5 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white/15 text-xl text-white hover:bg-white/25"
          >
            ×
          </button>
          <img
            src={currentImg.url}
            alt={currentImg.alt}
            onClick={(e) => e.stopPropagation()}
            class="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
