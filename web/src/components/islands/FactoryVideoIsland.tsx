import { useEffect, useRef, useState } from 'preact/hooks';
import { FACTORY_VIDEOS, resolveVideoUrl } from '../../lib/media';

interface VideoLabels {
  watchVideo: string;
  pauseVideo: string;
  title: string;
  browserFallback: string;
  titles: Record<string, string>;
}

interface Props {
  lang: string;
  labels: VideoLabels;
}

function fmt(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export default function FactoryVideoIsland({ lang, labels }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);
  const [frame, setFrame] = useState({ w: 9, h: 16 });

  const item = FACTORY_VIDEOS[active] ?? FACTORY_VIDEOS[0]!;
  const captionLang = lang === 'zh' || lang === 'en' ? lang : null;

  useEffect(() => {
    videoRef.current?.load();
  }, [active]);

  function switchVideo(idx: number) {
    setActive(idx);
    setPlaying(false);
    setCurrentTime(0);
    setProgress(0);
    setFrame({ w: 9, h: 16 });
  }

  function togglePlay() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  function seekTo(time: number) {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const clamped = Math.min(Math.max(time, 0), el.duration);
    el.currentTime = clamped;
    setCurrentTime(clamped);
    setProgress((clamped / el.duration) * 100);
  }

  return (
    <div>
      <div
        class="mx-auto"
        style={{ width: `min(100%, calc(min(70svh, 34rem) * ${frame.w} / ${frame.h}))` }}
      >
        <div
          class="relative overflow-hidden rounded-2xl bg-zinc-950"
          style={{ aspectRatio: `${frame.w} / ${frame.h}` }}
        >
          <video
            ref={videoRef}
            src={resolveVideoUrl(item.src.split('/').pop() || `${item.captions}.mp4`)}
            aria-label={labels.title}
            class="h-full w-full object-contain"
            poster="/assets/images/company/production-equipment-reference.png"
            preload="metadata"
            playsInline
            onTimeUpdate={() => {
              const el = videoRef.current;
              if (!el) return;
              setCurrentTime(el.currentTime);
              setProgress((el.currentTime / (el.duration || 1)) * 100);
            }}
            onLoadedMetadata={() => {
              const el = videoRef.current;
              if (!el) return;
              setDuration(el.duration);
              if (el.videoWidth > 0 && el.videoHeight > 0) {
                setFrame({ w: el.videoWidth, h: el.videoHeight });
              }
            }}
            onEnded={() => setPlaying(false)}
          >
            {captionLang && (
              <track
                key={`${active}-${captionLang}`}
                kind="captions"
                src={`/assets/videos/captions/${item.captions}.${captionLang}.vtt`}
                srclang={captionLang}
                label={captionLang === 'zh' ? '中文' : 'English'}
                default
              />
            )}
            {labels.browserFallback}
          </video>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? labels.pauseVideo : labels.watchVideo}
            class="absolute inset-0 flex cursor-pointer items-center justify-center bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70"
          >
            {!playing && (
              <span class="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-ink shadow-xl">
                <svg class="h-6 w-6 ms-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd" />
                </svg>
              </span>
            )}
          </button>
        </div>

        <div class="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? labels.pauseVideo : labels.watchVideo}
            class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <svg class="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
              {playing ? (
                <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd" />
              ) : (
                <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd" />
              )}
            </svg>
          </button>
          <span class="w-10 shrink-0 text-end font-mono text-xs text-white/60">{fmt(currentTime)}</span>
          <div
            role="slider"
            tabIndex={0}
            aria-label={labels.title}
            aria-valuemin={0}
            aria-valuemax={Math.round(Number.isFinite(duration) ? duration : 0)}
            aria-valuenow={Math.round(currentTime)}
            aria-valuetext={`${fmt(currentTime)} / ${fmt(duration)}`}
            class="h-1.5 flex-1 cursor-pointer rounded-full bg-white/10"
            onClick={(e) => {
              const el = videoRef.current;
              if (!el) return;
              const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
              seekTo(((e.clientX - rect.left) / rect.width) * el.duration);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(currentTime + 5); }
              else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(currentTime - 5); }
              else if (e.key === 'Home') { e.preventDefault(); seekTo(0); }
              else if (e.key === 'End') { e.preventDefault(); seekTo(duration); }
            }}
          >
            <div class="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
          </div>
          <span class="w-10 shrink-0 font-mono text-xs text-white/60">{fmt(duration)}</span>
        </div>
      </div>

      <div class="mt-6 flex flex-wrap justify-center gap-3">
        {FACTORY_VIDEOS.map((v, i) => (
          <button
            key={v.key}
            type="button"
            onClick={() => switchVideo(i)}
            class={`flex cursor-pointer items-center gap-2 rounded-2xl px-4 py-2.5 text-sm transition-colors ${
              active === i
                ? 'border border-white/25 bg-white/10 text-white'
                : 'border border-transparent text-white/70 hover:bg-white/5'
            }`}
          >
            <span
              class={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                active === i ? 'bg-white text-zinc-900' : 'bg-white/10 text-white/70'
              }`}
            >
              <svg class="h-3 w-3 ms-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd" />
              </svg>
            </span>
            <span class="font-medium">{labels.titles[v.key] || v.key}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
