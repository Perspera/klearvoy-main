import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProductSummary } from './api';
import {
  acquireScrollLock,
  clearCompareItems,
  clearSpecBag,
  consumePendingQuoteDraft,
  getCompareItems,
  getSpecBag,
  productToWorkspaceItem,
  releaseScrollLock,
  replaceWorkspaceItem,
  setPendingQuoteDraft,
  toggleCompareItem,
  toggleSpecBag,
  type WorkspaceProduct,
} from './workspaceStore';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

function makeItem(id: string): WorkspaceProduct {
  return {
    id,
    company_code: `KV-${id}`,
    name: `Handle ${id}`,
    image: '',
    category: 'Handle',
    series: 'Nova',
    style: 'Modern',
    material: 'Aluminum',
    finish: 'Matte Black',
    install: 'Surface',
    subtype: '',
  };
}

describe('workspaceStore browser state', () => {
  let bodyOverflow = '';

  beforeEach(() => {
    bodyOverflow = '';
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    const fakeWindow = {
      localStorage: ls,
      sessionStorage: ss,
      dispatchEvent: vi.fn(),
    };
    const fakeDocument = {
      body: {
        style: {
          get overflow() {
            return bodyOverflow;
          },
          set overflow(v: string) {
            bodyOverflow = v;
          },
        },
      },
    };
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);
    if (typeof globalThis.CustomEvent === 'undefined') {
      vi.stubGlobal(
        'CustomEvent',
        class {
          type: string;
          constructor(type: string) {
            this.type = type;
          }
        },
      );
    }
    clearSpecBag();
    clearCompareItems();
  });

  afterEach(() => {
    // Drain any lock left by a test before clearing globals
    for (let i = 0; i < 5; i += 1) releaseScrollLock();
    vi.unstubAllGlobals();
  });

  it('toggles spec bag items and enforces 30-item limit', () => {
    for (let i = 1; i <= 30; i += 1) {
      const res = toggleSpecBag(makeItem(String(i)));
      expect(res.added).toBe(true);
      expect(res.limit).toBeUndefined();
    }
    expect(getSpecBag()).toHaveLength(30);

    const overflow = toggleSpecBag(makeItem('31'));
    expect(overflow.added).toBe(false);
    expect(overflow.limit).toBe(true);
    expect(getSpecBag()).toHaveLength(30);

    const removed = toggleSpecBag(makeItem('1'));
    expect(removed.added).toBe(false);
    expect(getSpecBag()).toHaveLength(29);
  });

  it('enforces 3-item compare limit', () => {
    expect(toggleCompareItem(makeItem('a')).status).toBe('added');
    expect(toggleCompareItem(makeItem('b')).status).toBe('added');
    expect(toggleCompareItem(makeItem('c')).status).toBe('added');
    expect(toggleCompareItem(makeItem('d')).status).toBe('limit');
    expect(getCompareItems()).toHaveLength(3);
    expect(toggleCompareItem(makeItem('b')).status).toBe('removed');
    expect(getCompareItems()).toHaveLength(2);
  });

  it('replaces existing item in both bag and compare stores', () => {
    const original = makeItem('x');
    toggleSpecBag(original);
    toggleCompareItem(original);
    replaceWorkspaceItem({ ...original, finish: 'Brushed Brass' });
    expect(getSpecBag()[0]?.finish).toBe('Brushed Brass');
    expect(getCompareItems()[0]?.finish).toBe('Brushed Brass');
  });

  it('cleans slash-delimited synonym dumps when mapping product summaries', () => {
    const p: ProductSummary = {
      id: 'p1',
      company_code: 'KV-01',
      name: 'Slim Handle',
      description: '',
      lang: 'zh',
      images: [{ url: 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/p1.jpg', is_cover: true }],
      materials: [{ id: 'm1', code: 'ALU', name: '铝合金/铝材/航空铝' }],
      finishes: [{ id: 'f1', code: 'GREY', name: '灰色/哑灰/喷粉灰/太空灰' }],
      variants: [
        {
          id: 'v1',
          variant_code: 'V1',
          size_text: '160mm',
          length_mm: 160,
          width_mm: null,
          height_mm: null,
          thickness_mm: null,
          install_method_code: '',
          is_default: true,
          sort_order: 0,
        },
      ],
    };
    const item = productToWorkspaceItem(p);
    expect(item.image).toBe('/oss-media/p1.jpg');
    expect(item.material).toBe('铝合金');
    expect(item.finish).toBe('灰色');
    expect(item.dimsMm?.l).toBe(160);
  });

  it('ref-counts body scroll locks and does not go negative', () => {
    releaseScrollLock();
    expect(bodyOverflow).toBe('');
    acquireScrollLock();
    expect(bodyOverflow).toBe('hidden');
    acquireScrollLock();
    releaseScrollLock();
    expect(bodyOverflow).toBe('hidden');
    releaseScrollLock();
    expect(bodyOverflow).toBe('');
  });

  it('consumes pending quote draft once', () => {
    setPendingQuoteDraft('Quote request body');
    expect(consumePendingQuoteDraft()).toBe('Quote request body');
    expect(consumePendingQuoteDraft()).toBe('');
  });
});
