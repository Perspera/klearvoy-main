import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { cleanDictDisplayName } from '../../lib/media';
import { useDialogA11y } from '../../lib/useDialogA11y';
import {
  clearCompareItems,
  clearSpecBag,
  emitToast,
  EVENT_TOAST,
  formatProductDimensions,
  getCompareItems,
  getSpecBag,
  getUnit,
  productToWorkspaceItem,
  replaceWorkspaceItem,
  setPendingQuoteDraft,
  setUnit,
  subscribeWorkspace,
  toggleCompareItem,
  toggleSpecBag,
  type LengthUnit,
  type WorkspaceProduct,
} from '../../lib/workspaceStore';
import { localeHref, type Lang } from '../../i18n';
import type { WorkspaceLabels } from '../../i18n/workspace';

interface FieldLabels {
  code: string;
  category: string;
  series: string;
  style: string;
  material: string;
  finish: string;
  install: string;
  subtype: string;
  orderSubject: string;
}

interface Props {
  lang: Lang;
  labels: WorkspaceLabels;
  fields: FieldLabels;
}

export default function FloatingWorkspaceIsland({ lang, labels, fields }: Props) {
  const [bag, setBag] = useState<WorkspaceProduct[]>([]);
  const [compare, setCompare] = useState<WorkspaceProduct[]>([]);
  const [unit, setUnitState] = useState<LengthUnit>('mm');
  const [bagOpen, setBagOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);
  const [brokenImgs, setBrokenImgs] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);
  const bagRef = useRef<HTMLDivElement>(null);
  const compareRef = useRef<HTMLDivElement>(null);
  const closeBag = useCallback(() => setBagOpen(false), []);
  const closeCompare = useCallback(() => setCompareOpen(false), []);

  useDialogA11y(bagOpen, bagRef, closeBag);
  useDialogA11y(compareOpen, compareRef, closeCompare);

  useEffect(() => {
    const sync = () => {
      setBag(getSpecBag());
      setCompare(getCompareItems());
      setUnitState(getUnit());
    };
    sync();
    const unsub = subscribeWorkspace(sync);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const onToast = (e: Event) => {
      const msg = (e as CustomEvent<string>).detail;
      if (!msg) return;
      delete (window as any).__kvPendingToast;
      setToast(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 2600);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBagOpen(false);
        setCompareOpen(false);
      }
    };
    if ((window as any).__kvPendingToast) {
      const msg = String((window as any).__kvPendingToast);
      delete (window as any).__kvPendingToast;
      setToast(msg);
      timer = setTimeout(() => setToast(null), 2600);
    }
    window.addEventListener(EVENT_TOAST, onToast);
    return () => {
      unsub();
      window.removeEventListener(EVENT_TOAST, onToast);
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!bagOpen && !compareOpen) return;
    // Refresh stale-language items saved under another locale
    const pool = [...bag, ...compare];
    const seen = new Set<string>();
    for (const item of pool) {
      if (seen.has(item.id) || item.lang === lang) continue;
      seen.add(item.id);
      fetch(`/api/klearvoy/public/products/${encodeURIComponent(item.id)}?lang=${encodeURIComponent(lang)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.success && j.data) {
            const refreshed = productToWorkspaceItem(j.data);
            replaceWorkspaceItem({
              ...refreshed,
              finish: item.finish || refreshed.finish,
              size_text: item.size_text || refreshed.size_text,
              dimsMm: item.dimsMm || refreshed.dimsMm,
            });
          }
        })
        .catch(() => {});
    }
  }, [bagOpen, compareOpen, lang]);

  function sendBagToQuote() {
    if (bag.length === 0) return;
    const lines = bag
      .map((p) => {
        const meta = [p.company_code, cleanDictDisplayName(p.material), cleanDictDisplayName(p.finish)].filter(Boolean).join(' · ');
        return `- ${p.name} (${meta})`;
      })
      .join('\n');
    const msg = `${labels.bagInquiryPrefix}\n${lines}\n\n${labels.bagInquiryFooter}`;
    setPendingQuoteDraft(msg);
    setBagOpen(false);
    window.location.href = `${localeHref(lang, '/contact')}?type=order&subject=${encodeURIComponent(
      fields.orderSubject,
    )}`;
  }

  const compareRows = [
    { label: fields.code, fn: (p: WorkspaceProduct) => p.company_code || '-' },
    { label: fields.category, fn: (p: WorkspaceProduct) => p.category || '-' },
    { label: fields.series, fn: (p: WorkspaceProduct) => p.series || '-' },
    { label: fields.style, fn: (p: WorkspaceProduct) => p.style || '-' },
    { label: fields.material, fn: (p: WorkspaceProduct) => p.material || '-' },
    { label: fields.finish, fn: (p: WorkspaceProduct) => p.finish || '-' },
    { label: fields.install, fn: (p: WorkspaceProduct) => p.install || '-' },
    { label: labels.specDimensions, fn: (p: WorkspaceProduct) => formatProductDimensions(p, unit) || '-' },
    { label: fields.subtype, fn: (p: WorkspaceProduct) => p.subtype || '-' },
  ].filter((row) => !(diffOnly && compare.length >= 2) || new Set(compare.map(row.fn)).size > 1);

  const showDock = bag.length > 0 || compare.length > 0;

  return (
    <>
      {/* Liquid Glass Floating Dock (only visible once buyer picks items) */}
      {showDock && (
        <div
          data-kv-floating-dock
          class="fixed end-4 sm:end-5 z-40 kv-liquid-glass flex max-w-[calc(100vw-2rem)] items-center gap-1 rounded-full bg-white/[0.94] p-1 sm:gap-1.5 sm:p-1.5"
          style="bottom: calc(1.25rem + var(--kv-bottom-offset, 0px))"
        >
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            class="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-2 text-[11px] font-medium text-ink transition-colors hover:bg-black/5 sm:px-3.5 sm:text-xs"
          >
            <span class="max-w-[96px] truncate sm:max-w-none">{labels.compareTitle}</span>
            <span class="shrink-0 rounded-full bg-black/10 px-1.5 py-0.5 font-mono text-[10px] leading-none">{compare.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setBagOpen(true)}
            class="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-full bg-ink px-2.5 py-2 text-[11px] font-medium text-white transition-colors hover:bg-ink-soft sm:px-3.5 sm:text-xs"
          >
            <span class="max-w-[96px] truncate sm:max-w-none">{labels.specBag}</span>
            <span class="shrink-0 rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[10px] leading-none">{bag.length}</span>
          </button>
        </div>
      )}

      {/* Spec Bag Drawer */}
      {bagOpen && (
        <div
          ref={bagRef}
          role="dialog"
          aria-modal="true"
          aria-label={labels.specBag}
          class="fixed inset-0 z-[70] flex justify-end bg-black/30 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBagOpen(false);
          }}
        >
          <div class="flex h-full w-full max-w-md flex-col bg-white p-6 shadow-2xl">
            <div class="flex items-center justify-between border-b border-black/10 pb-4">
              <h3 class="text-lg font-semibold text-ink">
                {labels.specBag} ({bag.length})
              </h3>
              <button
                type="button"
                onClick={() => setBagOpen(false)}
                class="cursor-pointer text-xs text-slate hover:text-ink"
              >
                {labels.close}
              </button>
            </div>

            <div class="flex-1 overflow-y-auto py-4 space-y-3">
              {bag.length === 0 ? (
                <p class="py-12 text-center text-sm text-slate">{labels.bagEmpty}</p>
              ) : (
                bag.map((item) => (
                  <div key={item.id} class="flex items-center gap-3 rounded-2xl bg-surface p-3">
                    <a
                      href={localeHref(lang, `/products/${encodeURIComponent(item.id)}`)}
                      class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white"
                    >
                      {item.image && !brokenImgs[item.id] ? (
                        <img src={item.image} alt={item.name} onError={() => setBrokenImgs((prev) => ({ ...prev, [item.id]: true }))} class="h-full w-full object-contain p-1" />
                      ) : (
                        <span class="font-mono text-[10px] font-semibold text-accent-deep">SKU</span>
                      )}
                    </a>
                    <div class="min-w-0 flex-1">
                      <a
                        href={localeHref(lang, `/products/${encodeURIComponent(item.id)}`)}
                        class="block truncate text-sm font-semibold text-ink hover:text-accent-deep"
                      >
                        {item.name}
                      </a>
                      <div class="truncate font-mono text-xs text-slate">{item.company_code}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        toggleSpecBag(item);
                        emitToast(labels.bagToastRemoved);
                      }}
                      class="cursor-pointer text-xs text-slate hover:text-red-600"
                    >
                      {labels.bagRemove}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div class="space-y-2 border-t border-black/10 pt-4">
              <button
                type="button"
                disabled={bag.length === 0}
                onClick={sendBagToQuote}
                class="btn-primary w-full"
              >
                {labels.bagToContact}
              </button>
              {bag.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearSpecBag();
                    emitToast(labels.bagToastRemoved);
                  }}
                  class="w-full cursor-pointer py-1.5 text-xs text-slate hover:text-ink"
                >
                  {labels.bagClear}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compare Modal */}
      {compareOpen && (
        <div
          ref={compareRef}
          role="dialog"
          aria-modal="true"
          aria-label={labels.compareTitle}
          class="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompareOpen(false);
          }}
        >
          <div class="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl">
            <div class="flex flex-wrap items-center justify-between gap-4 border-b border-black/10 pb-4">
              <h3 class="text-xl font-semibold text-ink">
                {labels.compareTitle} ({compare.length}/3)
              </h3>
              <div class="flex flex-wrap items-center gap-3">
                <div class="kv-segment" role="group" aria-label={labels.specDimensions}>
                  <button
                    type="button"
                    aria-pressed={unit === 'mm'}
                    class={unit === 'mm' ? 'active' : ''}
                    onClick={() => setUnit('mm')}
                  >
                    {labels.unitMm}
                  </button>
                  <button
                    type="button"
                    aria-pressed={unit === 'in'}
                    class={unit === 'in' ? 'active' : ''}
                    onClick={() => setUnit('in')}
                  >
                    {labels.unitIn}
                  </button>
                </div>
                <label class={`flex items-center gap-1.5 text-xs ${compare.length < 2 ? 'opacity-45 cursor-not-allowed text-muted' : 'cursor-pointer text-ink'}`}>
                  <input
                    type="checkbox"
                    disabled={compare.length < 2}
                    checked={diffOnly && compare.length >= 2}
                    onChange={(e) => setDiffOnly((e.target as HTMLInputElement).checked)}
                  />
                  <span>{labels.compareDiffOnly}</span>
                </label>
                {compare.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearCompareItems()}
                    class="cursor-pointer text-xs text-slate hover:text-red-600"
                  >
                    {labels.compareClear}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCompareOpen(false)}
                  class="cursor-pointer text-xs text-slate hover:text-ink"
                >
                  {labels.close}
                </button>
              </div>
            </div>

            {compare.length === 0 ? (
              <p class="py-12 text-center text-sm text-slate">{labels.compareEmpty}</p>
            ) : (
              <div class="mt-4 overflow-x-auto">
                <table class="w-full text-start text-xs sm:text-sm">
                  <thead>
                    <tr class="border-b border-black/[0.08]">
                      <th class="w-28 py-3 pe-4 text-start font-medium text-slate">{labels.compareParam}</th>
                      {compare.map((p) => {
                        const inBag = bag.some((x) => x.id === p.id);
                        return (
                          <th key={p.id} class="min-w-[180px] py-3 pe-4 text-start align-top">
                            <div class="flex flex-col gap-2">
                              <a
                                href={localeHref(lang, `/products/${encodeURIComponent(p.id)}`)}
                                class="flex h-20 w-full items-center justify-center overflow-hidden rounded-xl bg-surface"
                              >
                                {p.image && !brokenImgs[p.id] ? (
                                  <img src={p.image} alt={p.name} onError={() => setBrokenImgs((prev) => ({ ...prev, [p.id]: true }))} class="h-full w-full object-contain p-2" />
                                ) : (
                                  <span class="font-mono text-xs text-accent-deep">{p.company_code}</span>
                                )}
                              </a>
                              <a
                                href={localeHref(lang, `/products/${encodeURIComponent(p.id)}`)}
                                class="line-clamp-2 font-semibold text-ink hover:text-accent-deep"
                              >
                                {p.name}
                              </a>
                              <div class="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const res = toggleSpecBag(p);
                                    if (res.limit) emitToast(labels.bagLimitToast);
                                    else emitToast(res.added ? labels.bagToastAdded : labels.bagToastRemoved);
                                  }}
                                  class={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium ${
                                    inBag ? 'bg-accent text-white' : 'bg-ink text-white hover:bg-ink-soft'
                                  }`}
                                >
                                  {inBag ? labels.inBag : labels.addToBag}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    toggleCompareItem(p);
                                    emitToast(labels.compareToastRemoved);
                                  }}
                                  class="cursor-pointer text-[11px] text-slate hover:text-red-600"
                                >
                                  {labels.bagRemove}
                                </button>
                              </div>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-black/[0.06]">
                    {compareRows.length === 0 ? (
                      <tr>
                        <td colSpan={compare.length + 1} class="py-6 text-center text-xs text-slate">
                          {labels.noDifferences}
                        </td>
                      </tr>
                    ) : compareRows.map((row) => (
                      <tr key={row.label}>
                        <td class="py-2.5 pe-4 text-slate">{row.label}</td>
                        {compare.map((p) => (
                          <td key={p.id} class="py-2.5 pe-4 text-ink">
                            {row.fn(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Global Toast */}
      {toast && (
        <div role="status" aria-live="polite" class="kv-toast">
          {toast}
        </div>
      )}
    </>
  );
}
