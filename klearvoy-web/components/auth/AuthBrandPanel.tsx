'use client';

interface AuthBrandPanelProps {
  /** 品牌栏顶部的小字（注册页现为 "Trade Account"）。 */
  eyebrow: string;
  title: string;
  subtitle: string;
}

/**
 * 注册页右侧的深色品牌栏。
 *
 * 前台登录已改走浅色工作台分栏，不再使用这里。默认视觉必须零变化：外层尺寸/
 * `#18181b` 底色、那层 `opacity-30` 的 radial-gradient、以及 `h2` 的字号字重
 * `tracking-tight` 都原样保留，只把三处文案参数化。
 */
export default function AuthBrandPanel({ eyebrow, title, subtitle }: AuthBrandPanelProps) {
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
