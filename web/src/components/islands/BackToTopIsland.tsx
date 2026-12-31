import { useEffect, useState } from 'preact/hooks';

interface Props {
  label: string;
  isRtl?: boolean;
}

export default function BackToTopIsland({ label, isRtl = false }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      class={`fixed z-40 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-ink text-white shadow-lg ring-1 ring-white/15 transition-colors hover:bg-accent ${
        isRtl ? 'left-4 sm:left-5' : 'right-4 sm:right-5'
      }`}
      style="bottom: calc(4.75rem + var(--kv-bottom-offset, 0px))"
    >
      <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7" />
      </svg>
    </button>
  );
}
