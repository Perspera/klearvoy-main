'use client';

import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from '@/components/icons';

/** 与 `bottom-8` / `end-8` / `w-12 h-12` 同一组数，用来判断会不会盖住页脚或主按钮。 */
const BUTTON = 48;
const MARGIN = 32;
const GAP = 8;

const OBSTACLE_SELECTOR = 'footer a, .btn-primary, .btn-secondary, .btn-accent, .btn-on-ink, [data-backtotop-avoid]';

interface Snap {
  visible: boolean;
  blocked: boolean;
}

const HIDDEN: Snap = { visible: false, blocked: false };
let shown: Snap = { visible: true, blocked: false };

function cornerHitsObstacle(): boolean {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const rtl = document.documentElement.dir === 'rtl';
  const left = rtl ? MARGIN : vw - MARGIN - BUTTON;
  const right = left + BUTTON;
  const top = vh - MARGIN - BUTTON;
  const bottom = vh - MARGIN;
  const nodes = document.querySelectorAll(OBSTACLE_SELECTOR);
  for (const node of nodes) {
    if (!(node instanceof Element)) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    const hit =
      rect.left < right + GAP &&
      rect.right > left - GAP &&
      rect.top < bottom + GAP &&
      rect.bottom > top - GAP;
    if (hit) return true;
  }
  return false;
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener('scroll', onStoreChange, { passive: true });
  window.addEventListener('resize', onStoreChange);
  return () => {
    window.removeEventListener('scroll', onStoreChange);
    window.removeEventListener('resize', onStoreChange);
  };
}

function snapshot(): Snap {
  const visible = window.scrollY > 400;
  const blocked = visible && cornerHitsObstacle();
  if (!visible && !blocked) return HIDDEN;
  if (shown.visible === visible && shown.blocked === blocked) return shown;
  shown = { visible, blocked };
  return shown;
}

export default function BackToTop() {
  const { t } = useTranslation();
  const { visible, blocked } = useSyncExternalStore(subscribe, snapshot, () => HIDDEN);
  const shownNow = visible && !blocked;

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <button
      onClick={scrollToTop}
      aria-label={t('a11y.backToTop')}
      className={`fixed bottom-8 end-8 z-40 flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-ink text-white shadow-lg transition-all duration-300 hover:bg-ink-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 ${
        // `invisible`（visibility:hidden）不只是视觉隐藏——它会把按钮移出 Tab 序列。
        // 此前只有 opacity-0 + pointer-events-none：鼠标点不到，但键盘 Tab 仍会停在这个
        // 看不见的按钮上，读屏也会念出它。visibility 在 transition-all 下是"端点可见则
        // 全程可见"的插值，所以淡出动画不会被截断。
        // 盖住页脚链接或主按钮时同样收起，而不是浮在「隐私政策」上。
        shownNow ? 'opacity-100 translate-y-0 visible' : 'opacity-0 translate-y-4 pointer-events-none invisible'
      }`}
      tabIndex={shownNow ? 0 : -1}
    >
      <ArrowUp size={20} />
    </button>
  );
}
