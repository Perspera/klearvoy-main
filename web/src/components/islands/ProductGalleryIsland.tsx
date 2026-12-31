import { useState } from 'preact/hooks';
import { FALLBACK_PRODUCT_IMAGE, resolveImageUrl, type ImageEntry } from '../../lib/media';

interface Props {
  images: ImageEntry[];
  alt: string;
}

export default function ProductGalleryIsland({ images, alt }: Props) {
  const normalized =
    images && images.length > 0
      ? images.map((img) => ({
          url: resolveImageUrl(img),
          alt: img.alt || alt,
        }))
      : [{ url: FALLBACK_PRODUCT_IMAGE, alt }];

  const [active, setActive] = useState(0);
  const current = normalized[active] ?? normalized[0]!;

  return (
    <div class="space-y-4">
      <div class="aspect-square overflow-hidden rounded-2xl border border-border bg-white">
        <img src={current.url} alt={current.alt} class="h-full w-full object-cover" />
      </div>
      {normalized.length > 1 && (
        <div class="grid grid-cols-5 gap-2">
          {normalized.map((img, idx) => (
            <button
              key={`${img.url}-${idx}`}
              type="button"
              onClick={() => setActive(idx)}
              class={`aspect-square overflow-hidden rounded-xl border-2 cursor-pointer transition-colors ${
                idx === active ? 'border-accent' : 'border-transparent hover:border-border'
              }`}
            >
              <img src={img.url} alt={img.alt} class="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
