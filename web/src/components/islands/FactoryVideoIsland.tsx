import { useEffect, useRef, useState } from 'preact/hooks';
import { FACTORY_VIDEOS, resolveVideoUrl } from '../../lib/media';

interface VideoLabels {
  watchVideo: string;
  pauseVideo: string;
  title: string;
  browserFallback: string;
  badge?: string;
  titles: Record<string, string>;
  descriptions?: Record<string, string>;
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
  const didMountRef = useRef(false);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(0);

  const item = FACTORY_VIDEOS[active] ?? FACTORY_VIDEOS[0]!;
  const captionLang = lang === 'zh' || lang === 'en' ? lang : null;
  const currentTitle = labels.titles[item.key] || item.key;
  const currentDesc = labels.descriptions?.[item.key] || '';

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    videoRef.current?.load();
  }, [active]);

  function switchVideo(idx: number) {
    setActive(idx);
    setPlaying(false);
    setVideoError(false);
    setCurrentTime(0);
    setDuration(0);
    setProgress(0);
  }

  function togglePlay() {
    const el = videoRef.current;
    if (!el || videoError) return;
    if (el.paused) {
      el.play().catch(() => setPlaying(false));
    } else {
      el.pause();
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
    <div class="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
      <div class="flex flex-col overflow-hidden rounded-[22px] border border-white/10 bg-[#161617] lg:col-span-8">
        <video
          ref={videoRef}
          src={resolveVideoUrl(item.src.split('/').pop() || `${item.captions}.mp4`)}
          aria-label={currentTitle || labels.title}
          class="block h-[300px] w-full bg-black object-contain md:h-[400px]"
          poster="/assets/images/company/production-equipment-reference.png"
          preload="metadata"
          playsInline
          onClick={togglePlay}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => {
            setVideoError(true);
            setPlaying(false);
          }}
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

        <div class="border-t border-white/10 bg-[#14171A] px-5 py-4 sm:px-6">
          <div class="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div class="min-w-0">
              <p class="truncate text-base font-semibold text-white">{currentTitle}</p>
              {currentDesc && <p class="truncate text-[13px] text-white/70">{currentDesc}</p>}
            </div>
            <button
              type="button"
              disabled={videoError}
              onClick={togglePlay}
              class="shrink-0 self-start cursor-pointer rounded-full bg-white px-4 py-2 text-[13px] font-medium text-ink transition-colors hover:bg-white/90 disabled:opacity-50 disabled:cursor-not-allowed sm:self-auto"
            >
              {playing ? labels.pauseVideo : labels.watchVideo}
            </button>
          </div>
          {videoError && (
            <p role="alert" class="mb-2 text-xs text-amber-300">
              {lang === 'zh' ? '视频暂时无法加载，请稍后重试。' : 'Video failed to load. Please try again later.'}
            </p>
          )}
          <div class="flex items-center gap-3" dir="ltr">
            <div
              role="slider"
              tabIndex={0}
              aria-label={labels.title}
              aria-valuemin={0}
              aria-valuemax={Math.round(Number.isFinite(duration) ? duration : 0)}
              aria-valuenow={Math.round(currentTime)}
              aria-valuetext={`${fmt(currentTime)} / ${fmt(duration)}`}
              class="h-1.5 flex-1 cursor-pointer overflow-hidden rounded-full bg-white/25"
              onClick={(e) => {
                const el = videoRef.current;
                if (!el) return;
                const target = e.currentTarget as HTMLDivElement;
                const rect = target.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / rect.width;
                seekTo(ratio * el.duration);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(currentTime + 5); }
                else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(currentTime - 5); }
                else if (e.key === 'Home') { e.preventDefault(); seekTo(0); }
                else if (e.key === 'End') { e.preventDefault(); seekTo(duration); }
              }}
            >
              <div class="h-full rounded-full bg-[#88BBAE] transition-all" style={{ width: `${progress}%` }} />
            </div>
            <span class="shrink-0 font-mono text-[11px] text-white/75">
              {duration > 0 ? `${fmt(currentTime)} / ${fmt(duration)}` : fmt(currentTime)}
            </span>
          </div>
        </div>
      </div>

      <div class="flex flex-col gap-3 lg:col-span-4">
        {FACTORY_VIDEOS.map((v, idx) => {
          const isCurrent = active === idx;
          const vTitle = labels.titles[v.key] || v.key;
          const vDesc = labels.descriptions?.[v.key] || '';
          return (
            <button
              key={v.key}
              type="button"
              aria-pressed={isCurrent}
              onClick={() => switchVideo(idx)}
              class={`flex-1 cursor-pointer rounded-[18px] border p-5 text-start transition-colors ${
                isCurrent
                  ? 'border-[#88BBAE] bg-[#1D2825] ring-1 ring-[#88BBAE]/50'
                  : 'border-white/10 bg-[#111113] hover:border-white/25'
              }`}
            >
              <div class="mb-1 flex items-center justify-between text-xs">
                <span class={isCurrent ? 'font-medium text-[#A8D5C8]' : 'text-white/50'}>
                  0{idx + 1} · {labels.badge || 'Video'}
                </span>
                {isCurrent && <span aria-hidden="true" class="h-2 w-2 rounded-full bg-[#88BBAE]" />}
              </div>
              <div class="text-[15px] font-semibold text-white">{vTitle}</div>
              {vDesc && <div class="mt-1 text-[13px] leading-snug text-[#A1A1A6]">{vDesc}</div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
