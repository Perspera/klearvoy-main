'use client';

interface AuthBrandPanelProps {
  /** 品牌栏顶部的小字（例如 "Admin Console" / "Trade Account"）。 */
  eyebrow: string;
  title: string;
  subtitle: string;
  /** celadon：登录页样卡 v4 的分栏品牌墙；默认保持注册页原有深色栏。 */
  variant?: 'default' | 'celadon';
}

/**
 * 登录 / 注册页右侧的深色品牌栏（此前两份逐字相同，只有 eyebrow 与副标题不同）。
 *
 * 默认视觉必须零变化：外层尺寸/`#18181b` 底色、那层 `opacity-30` 的 radial-gradient、
 * 以及 `h2` 的字号字重 `tracking-tight` 都原样保留，只把三处文案参数化。
 * `variant="celadon"` 只给登录页：用现有首页 hero 图 + 青砚渐变与左侧刻线，
 * 不引入样卡里的外部图。
 */
export default function AuthBrandPanel({ eyebrow, title, subtitle, variant = 'default' }: AuthBrandPanelProps) {
  if (variant === 'celadon') {
    return (
      <div
        className="relative flex min-h-[200px] items-center justify-center overflow-hidden px-8 py-12 text-white lg:min-h-0 lg:w-1/2 lg:px-12"
        style={{
          backgroundImage:
            'linear-gradient(160deg, rgba(18, 22, 26, 0.92), rgba(47, 82, 73, 0.85)), url(/assets/images/hero/home-banner-bg.png)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div aria-hidden="true" className="absolute start-0 top-[20%] bottom-[20%] w-[3px] bg-accent" />
        <div className="relative max-w-xs text-center">
          <p className="mb-4 font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-soft">{eyebrow}</p>
          <h2 className="mb-3 font-display text-4xl font-bold uppercase tracking-[0.08em] leading-tight">{title}</h2>
          <p className="text-sm leading-relaxed text-white/70">{subtitle}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="hidden lg:flex lg:w-5/12 relative overflow-hidden" style={{ background: '#18181b' }}>
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'radial-gradient(circle at 30% 40%, rgba(255,255,255,0.08) 0%, transparent 60%), radial-gradient(circle at 70% 60%, rgba(255,255,255,0.05) 0%, transparent 50%)',
        }}
      />
      <div className="relative flex flex-col justify-center p-16 text-white">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-zinc-400 mb-8">{eyebrow}</p>
        <h2 className="text-4xl font-semibold tracking-tight leading-tight mb-4">{title}</h2>
        <p className="text-zinc-400 text-sm leading-relaxed max-w-xs">{subtitle}</p>
      </div>
    </div>
  );
}
