'use client';

interface AuthBrandPanelProps {
  /** 品牌栏顶部的小字（例如 "Admin Console" / "Trade Account"）。 */
  eyebrow: string;
  title: string;
  subtitle: string;
}

/**
 * 登录 / 注册页右侧的深色品牌栏（此前两份逐字相同，只有 eyebrow 与副标题不同）。
 *
 * 视觉必须零变化：外层尺寸/`#18181b` 底色、那层 `opacity-30` 的 radial-gradient、
 * 以及 `h2` 的字号字重 `tracking-tight` 都原样搬过来，只把三处文案参数化。
 * 背景用内联 `style` 而不是工具类，是因为径向渐变的多重 `radial-gradient(...)` 无法用类名表达。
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
