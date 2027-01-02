import { useEffect, useRef, useState } from 'preact/hooks';
import type { ProductSummary } from '../../lib/api';
import { cleanDictDisplayName, cleanDictList, resolveImageUrl } from '../../lib/media';
import { useDialogA11y } from '../../lib/useDialogA11y';
import {
  emitToast,
  formatMm,
  getCompareItems,
  getSpecBag,
  getUnit,
  productToWorkspaceItem,
  setUnit,
  subscribeWorkspace,
  toggleCompareItem,
  toggleSpecBag,
  type LengthUnit,
} from '../../lib/workspaceStore';
import { localeHref, type Lang } from '../../i18n';
import type { WorkspaceLabels } from '../../i18n/workspace';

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
  workspace: WorkspaceLabels;
  labels: Labels;
}

export default function ProductDetailIsland({
  lang,
  product: initialProduct,
  liveFallback = false,
  workspace,
  labels,
}: Props) {
  const [product, setProduct] = useState<ProductSummary | null>(initialProduct);
  const [loading, setLoading] = useState(liveFallback && !initialProduct);
  const [notFound, setNotFound] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState(0);
  const [selectedFinish, setSelectedFinish] = useState(0);
  const [bagIds, setBagIds] = useState<string[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [unit, setUnitState] = useState<LengthUnit>('mm');
  const [failedImgs, setFailedImgs] = useState<Record<number, boolean>>({});
  const zoomBtnRef = useRef<HTMLButtonElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const userSelectedVariantRef = useRef(false);
  const closeLightbox = () => setLightboxOpen(false);
  const rawImagesLen = product?.images?.length ?? 0;
  const lightboxVisible = Boolean(lightboxOpen && rawImagesLen > 0 && !failedImgs[activeImage]);
  useDialogA11y(lightboxVisible, lightboxRef, closeLightbox, 'button[data-close-lightbox]');

  useEffect(() => {
    document.documentElement.dataset.kvMobileCta = '1';
    const syncWs = () => {
      setBagIds(getSpecBag().map((x) => x.id));
      setCompareIds(getCompareItems().map((x) => x.id));
      setUnitState(getUnit());
    };
    syncWs();
    const unsub = subscribeWorkspace(syncWs);
    return () => {
      unsub();
      delete document.documentElement.dataset.kvMobileCta;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setSelectedFinish(0);
    setActiveImage(0);
    setFailedImgs({});
    userSelectedVariantRef.current = false;

    let targetId = initialProduct?.id || '';
    if (!targetId) {
      const m = window.location.pathname.match(/\/products\/([^/]+)/);
      if (m && m[1] && m[1] !== 'item') {
        try {
          targetId = decodeURIComponent(m[1]);
        } catch {
          targetId = '';
        }
      }
    }
    if (!targetId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    fetch(`/api/klearvoy/public/products/${encodeURIComponent(targetId)}?lang=${encodeURIComponent(lang)}`)
      .then(async (r) => {
        if (!active) return;
        if (r.status === 404) {
          setNotFound(true);
          return;
        }
        const json = await r.json().catch(() => null);
        if (!active) return;
        if (json?.success && json.data) {
          setProduct(json.data);
          document.title = `${json.data.name} | Klearvoy`;
          const nextLen = Array.isArray(json.data.images) ? json.data.images.length : 0;
          setActiveImage((prev) => Math.min(prev, Math.max(0, nextLen - 1)));
          if (!userSelectedVariantRef.current) {
            const defIdx = (json.data.variants || []).findIndex((v: any) => v.is_default);
            if (defIdx >= 0) setSelectedVariant(defIdx);
          }
        }
      })
      .catch(() => {
        if (active && !initialProduct) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lang, initialProduct?.id]);

  useEffect(() => {
    if (!initialProduct?.variants?.length) return;
    const defIdx = initialProduct.variants.findIndex((v) => v.is_default);
    if (defIdx >= 0) setSelectedVariant(defIdx);
  }, [initialProduct?.id]);

  const rawImages = product?.images ?? [];
  const sortedRawImages = [...rawImages].sort((a, b) => Number(Boolean(b?.is_cover)) - Number(Boolean(a?.is_cover)));
  const hasImages = sortedRawImages.length > 0;
  const images = hasImages
    ? sortedRawImages.map((img) => ({ url: resolveImageUrl(img), alt: img.alt || product?.name || '' }))
    : [];

  useEffect(() => {
    if (!lightboxOpen || images.length <= 1) return;
    const isRtlDir = document.documentElement.dir === 'rtl';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setActiveImage((i) => (isRtlDir ? (i === 0 ? images.length - 1 : i - 1) : (i + 1) % images.length));
      }
      if (e.key === 'ArrowLeft') {
        setActiveImage((i) => (isRtlDir ? (i + 1) % images.length : i === 0 ? images.length - 1 : i - 1));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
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
  const finishes = product.finishes ?? [];
  const currentImg = images[activeImage] ?? images[0];
  const currentVariant = variants[selectedVariant] ?? null;
  const currentFinish = finishes[selectedFinish] ?? null;
  const inBag = bagIds.includes(product.id);
  const inCmp = compareIds.includes(product.id);

  const variantLabel = (v: (typeof variants)[number]) =>
    (v.size_text || '').trim() || (v.install_method_code || '').trim() || labels.variantDefault;

  const variantInHint = (v: (typeof variants)[number]) => {
    if (unit !== 'in') return '';
    const parts = [
      v.length_mm ? `${(v.length_mm / 25.4).toFixed(2)}` : '',
      v.width_mm ? `${(v.width_mm / 25.4).toFixed(2)}` : '',
      v.height_mm ? `${(v.height_mm / 25.4).toFixed(2)}` : '',
    ].filter(Boolean);
    return parts.length ? `${parts.join(' × ')} in` : '';
  };

  const extraNote = [
    currentFinish ? `${workspace.selectedFinish}: ${cleanDictDisplayName(currentFinish.name)}` : '',
    currentVariant ? `${labels.variantsTitle}: ${variantLabel(currentVariant)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const baseCustomizeMsg = labels.customizeMessage
    .replace('{{name}}', product.name)
    .replace('{{code}}', product.company_code);
  const fullCustomizeMsg = extraNote ? `${baseCustomizeMsg}\n${extraNote}` : baseCustomizeMsg;

  const customizeHref = `${localeHref(lang, '/contact')}?type=custom&subject=${encodeURIComponent(
    labels.customSubject,
  )}&message=${encodeURIComponent(fullCustomizeMsg)}`;

  const seriesInquiryHref = product.series?.slug
    ? `${localeHref(lang, '/contact')}?type=project&subject=${encodeURIComponent(
        labels.inquirySubject,
      )}&message=${encodeURIComponent(
        labels.seriesInquiryMessage.replace('{{series}}', product.series.name).replace('{{slug}}', product.series.slug),
      )}`
    : '';

  const specRows: { label: string; value: string; mono?: boolean }[] = [];
  if (product.category?.name) specRows.push({ label: labels.category, value: cleanDictDisplayName(product.category.name) });
  if (product.series?.name) specRows.push({ label: labels.series, value: cleanDictDisplayName(product.series.name) });
  if (product.style?.name) specRows.push({ label: labels.style, value: cleanDictDisplayName(product.style.name) });
  if (product.materials?.length) specRows.push({ label: labels.material, value: cleanDictList(product.materials) });
  if (finishes.length) specRows.push({ label: labels.finish, value: cleanDictList(finishes) });
  if (product.install_method?.name) specRows.push({ label: labels.install, value: cleanDictDisplayName(product.install_method.name) });
  if (product.subtype) specRows.push({ label: labels.subtype, value: product.subtype });

  const dimText = currentVariant
    ? [
        currentVariant.length_mm ? `L ${formatMm(currentVariant.length_mm, unit)}` : '',
        currentVariant.width_mm ? `W ${formatMm(currentVariant.width_mm, unit)}` : '',
        currentVariant.height_mm ? `H ${formatMm(currentVariant.height_mm, unit)}` : '',
        currentVariant.thickness_mm ? `T ${formatMm(currentVariant.thickness_mm, unit)}` : '',
      ]
        .filter(Boolean)
        .join(' × ')
    : '';
  if (dimText) specRows.push({ label: workspace.specDimensions, value: dimText, mono: true });

  function onToggleBag() {
    if (!product) return;
    const item = productToWorkspaceItem(product);
    if (currentFinish) item.finish = cleanDictDisplayName(currentFinish.name);
    if (currentVariant) {
      item.size_text = currentVariant.size_text || item.size_text;
      item.dimsMm = {
        l: currentVariant.length_mm ?? null,
        w: currentVariant.width_mm ?? null,
        h: currentVariant.height_mm ?? null,
        t: currentVariant.thickness_mm ?? null,
      };
    }
    const res = toggleSpecBag(item);
    if (res.limit) emitToast(workspace.bagLimitToast);
    else emitToast(res.added ? workspace.bagToastAdded : workspace.bagToastRemoved);
  }

  function onToggleCompare() {
    if (!product) return;
    const res = toggleCompareItem(productToWorkspaceItem(product));
    if (res.status === 'limit') emitToast(workspace.compareLimitToast);
    else if (res.status === 'added') emitToast(workspace.compareToastAdded);
    else emitToast(workspace.compareToastRemoved);
  }

  return (
    <>
      <div class="grid grid-cols-1 items-start gap-12 pb-28 lg:pb-16 lg:grid-cols-12">
        {/* Sticky gallery */}
        <div class="lg:col-span-7 lg:sticky lg:top-20 lg:self-start">
          <div class="relative mb-4 aspect-[4/3] overflow-hidden rounded-[24px] border border-black/[0.06] bg-surface">
            {hasImages && currentImg && !failedImgs[activeImage] ? (
              <>
                <img
                  src={currentImg.url}
                  alt={currentImg.alt}
                  onError={() => setFailedImgs((prev) => ({ ...prev, [activeImage]: true }))}
                  class="h-full w-full object-contain p-5"
                />
                <button
                  ref={zoomBtnRef}
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={labels.zoomIn}
                  title={labels.zoomIn}
                  class="absolute end-3 top-3 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-sm hover:bg-white hover:text-ink"
                >
                  <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path stroke-linecap="round" d="M20 20l-3.5-3.5M11 8v6M8 11h6" />
                  </svg>
                </button>
              </>
            ) : (
              <div class="flex h-full w-full flex-col items-center justify-center px-8 text-center">
                <span dir="ltr" class="font-mono text-2xl font-bold text-accent-deep">{product.company_code}</span>
                <span class="mt-2 text-sm text-muted">{product.name}</span>
              </div>
            )}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveImage((i) => (i === 0 ? images.length - 1 : i - 1))}
                  aria-label={labels.prevImage}
                  class="absolute start-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-lg hover:bg-white hover:text-ink"
                >
                  <svg class="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImage((i) => (i + 1) % images.length)}
                  aria-label={labels.nextImage}
                  class="absolute end-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/90 text-slate shadow-lg hover:bg-white hover:text-ink"
                >
                  <svg class="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
                </button>
                <span dir="ltr" class="absolute bottom-4 end-4 rounded-full bg-black/60 px-2.5 py-1 text-xs tabular-nums text-white">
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
                  aria-label={`${product.name} ${idx + 1}`}
                  class={`h-20 w-20 shrink-0 cursor-pointer overflow-hidden rounded-2xl border-2 bg-surface p-1 transition-colors ${
                    idx === activeImage ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img.url}
                    alt=""
                    onError={() => setFailedImgs((prev) => ({ ...prev, [idx]: true }))}
                    class="h-full w-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details, Interactive Finish Chips, Variants & Unit Toggle */}
        <div class="min-w-0 lg:col-span-5">
          <div class="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate">
            <span class="font-mono">{product.company_code}</span>
            {product.sht_model && product.sht_model !== product.company_code && (
              <>
                <span>·</span>
                <span class="font-mono">{product.sht_model}</span>
              </>
            )}
            {product.series?.name && (
              <>
                <span>·</span>
                <a
                  href={localeHref(lang, `/series/${encodeURIComponent(product.series.slug)}`)}
                  class="font-medium text-accent-deep hover:underline"
                >
                  {product.series.name}
                </a>
              </>
            )}
          </div>

          <h1 class="text-[32px] font-semibold tracking-[-0.025em] text-ink">{product.name}</h1>

          {product.description && (
            <p class="mt-3 text-[15px] leading-relaxed text-slate">{product.description}</p>
          )}

          {/* Interactive Finish Selector */}
          {finishes.length > 0 && (
            <div class="mt-7">
              <div class="mb-2.5 text-[13px] font-medium text-ink">
                {workspace.selectedFinish}: <span class="text-slate">{cleanDictDisplayName(currentFinish?.name)}</span>
              </div>
              <div class="flex flex-wrap gap-2">
                {finishes.map((f, idx) => (
                  <button
                    key={f.id || f.code || idx}
                    type="button"
                    aria-pressed={idx === selectedFinish}
                    onClick={() => setSelectedFinish(idx)}
                    class={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      idx === selectedFinish
                        ? 'border-ink bg-ink text-white'
                        : 'border-black/15 bg-white text-ink hover:border-black/40'
                    }`}
                  >
                    {cleanDictDisplayName(f.name)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Variants + mm/in toggle */}
          {variants.length > 0 && (
            <div class="mt-6">
              <div class="mb-2.5 flex items-center justify-between gap-2">
                <span class="text-[13px] font-medium text-ink">{labels.variantsTitle}</span>
                <div class="kv-segment" role="group" aria-label={workspace.specDimensions}>
                  <button
                    type="button"
                    aria-pressed={unit === 'mm'}
                    class={`!px-2.5 !py-0.5 !text-[11px] ${unit === 'mm' ? 'active' : ''}`}
                    onClick={() => setUnit('mm')}
                  >
                    {workspace.unitMm}
                  </button>
                  <button
                    type="button"
                    aria-pressed={unit === 'in'}
                    class={`!px-2.5 !py-0.5 !text-[11px] ${unit === 'in' ? 'active' : ''}`}
                    onClick={() => setUnit('in')}
                  >
                    {workspace.unitIn}
                  </button>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                {variants.map((v, idx) => {
                  const inHint = variantInHint(v);
                  return (
                    <button
                      key={v.id || idx}
                      type="button"
                      onClick={() => { userSelectedVariantRef.current = true; setSelectedVariant(idx); }}
                      aria-pressed={idx === selectedVariant}
                      class={`cursor-pointer rounded-xl border px-3.5 py-2 text-start text-[13px] transition-colors ${
                        idx === selectedVariant
                          ? 'border-ink bg-ink text-white'
                          : 'border-black/15 text-ink hover:border-black/35'
                      }`}
                    >
                      <span class="block">{variantLabel(v)}</span>
                      {inHint && (
                        <span dir="ltr" class={`mt-0.5 block font-mono text-[10px] ${idx === selectedVariant ? 'text-white/75' : 'text-muted'}`}>
                          {inHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Specs Card */}
          {specRows.length > 0 && (
            <div class="mt-7 rounded-[18px] bg-surface p-5">
              <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-slate">{labels.specsTitle}</h2>
              <dl class="space-y-2.5 text-[13px]">
                {specRows.map((row) => (
                  <div key={row.label} class="flex items-start justify-between gap-4">
                    <dt class="shrink-0 text-slate">{row.label}</dt>
                    <dd class={`text-end font-medium text-ink ${row.mono ? 'font-mono text-xs' : ''}`}>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Primary Actions */}
          <div class="mt-7 flex flex-wrap gap-2.5">
            <a href={customizeHref} class="btn-primary flex-1">
              {labels.getQuote} / {labels.customize}
            </a>
            <button
              type="button"
              onClick={onToggleBag}
              class={inBag ? 'btn-accent' : 'btn-outline'}
            >
              {inBag ? workspace.inBag : workspace.addToBag}
            </button>
            <button
              type="button"
              onClick={onToggleCompare}
              class={`btn-outline ${inCmp ? '!border-accent !bg-accent-soft !text-accent-deep' : ''}`}
            >
              {inCmp ? workspace.compared : workspace.compare}
            </button>
          </div>

          {seriesInquiryHref && (
            <div class="mt-3">
              <a href={seriesInquiryHref} class="btn-link inline-flex items-center gap-1 text-xs">
                <span>{labels.inquireSeries}</span>
                <svg class="h-3.5 w-3.5 shrink-0 rtl:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
              </a>
            </div>
          )}

          <div class="mt-6 rounded-[18px] border border-accent/25 bg-accent-soft/50 p-5">
            <h3 class="text-sm font-semibold text-accent-deep">{labels.customizationAvailable}</h3>
            <p class="mt-1.5 text-xs leading-relaxed text-slate">{labels.customizationDescription}</p>
            <a href={localeHref(lang, '/download')} class="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent-deep hover:underline">
              <span>{labels.downloads}</span>
              <span aria-hidden="true" class="inline-block rtl:rotate-180">→</span>
            </a>
          </div>
        </div>
      </div>

      {/* Sticky mobile bottom CTA bar */}
      <div class="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-black/10 bg-white/95 px-4 py-3 shadow-lg backdrop-blur lg:hidden">
        <a href={customizeHref} class="btn-primary flex-1 min-h-10 text-xs">
          {labels.getQuote}
        </a>
        <button type="button" onClick={onToggleBag} class={inBag ? 'btn-accent min-h-10 text-xs' : 'btn-outline min-h-10 text-xs'}>
          {inBag ? workspace.inBag : workspace.addToBag}
        </button>
      </div>

      {/* Accessible Lightbox with Prev/Next & counter */}
      {lightboxOpen && hasImages && currentImg && !failedImgs[activeImage] && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label={product.name}
          class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
          onClick={closeLightbox}
        >
          <button
            data-close-lightbox
            type="button"
            onClick={closeLightbox}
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
                <svg class="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>
              </button>
              <span dir="ltr" class="text-sm tabular-nums text-white">{activeImage + 1} / {images.length}</span>
              <button
                type="button"
                aria-label={labels.nextImage}
                onClick={() => setActiveImage((i) => (i + 1) % images.length)}
                class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <svg class="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
