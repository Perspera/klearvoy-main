/**
 * /products/[id] 的加载骨架。
 *
 * 此前的版本用的是上一套设计系统的类名（bg-gray-300 / bg-card-bg / rounded-full /
 * 4 个 pill 按钮 / 3 栏网格），与真实详情页（zinc 色阶、rounded-2xl、3 个按钮、
 * 5 栏栅格里 3:2 的图文分栏）完全不一致——数据到达时会明显跳版。
 * 这里按 ProductDetailClient 的真实结构重写，颜色统一为 zinc 色阶。
 * （`bg-gray-300` 是**历史类名**的引用，不是待办：全站灰阶已于 2026-09-16 收敛为 zinc 单色带，
 *   冷灰 gray-* 已删，lib/design.test.ts 会拦住重新引入。）
 *
 * 纯服务端组件、无状态：不增加客户端 JS。
 */
export default function ProductDetailLoading() {
  const block = 'animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none';

  return (
    <div className="min-h-dvh bg-white" aria-busy="true">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 py-6">
          <div className={`${block} h-4 w-12`} />
          <div className={`${block} h-4 w-16`} />
          <div className={`${block} h-4 w-32`} />
        </div>

        <div className="grid grid-cols-1 gap-12 pb-16 lg:grid-cols-5">
          {/* Gallery — 3/5 */}
          <div className="lg:col-span-3">
            <div className="mb-4 aspect-square animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
            <div className="flex gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-16 w-16 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
              ))}
            </div>
          </div>

          {/* Info — 2/5 */}
          <div className="flex flex-col lg:col-span-2">
            <div className={`${block} mb-4 h-7 w-24 rounded-2xl`} />
            <div className={`${block} mb-2 h-8 w-4/5`} />
            <div className={`${block} mb-8 h-4 w-32`} />

            {/* Specs — 标题 + 2×2 参数格 */}
            <div className={`${block} mb-3 h-3 w-20`} />
            <div className="mb-8 grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-2xl bg-zinc-50 p-4">
                  <div className={`${block} mb-2 h-3 w-14`} />
                  <div className={`${block} h-4 w-20`} />
                </div>
              ))}
            </div>

            {/* 定制提示条 */}
            <div className="mb-8 h-24 animate-pulse rounded-2xl bg-amber-50 motion-reduce:animate-none" />

            {/* 三个动作按钮 */}
            <div className="mt-auto flex flex-col gap-3 sm:flex-row">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-12 flex-1 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Related products — 与真实区块同为 3 列（xl） */}
      <div className="bg-zinc-50 py-24">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className={`${block} mb-12 h-8 w-56`} />
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-5 rounded-2xl border border-zinc-100 bg-white p-4 sm:flex-row">
                <div className="h-52 w-full shrink-0 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none sm:w-52 lg:w-56" />
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-3 py-1">
                  <div className={`${block} h-5 w-3/4`} />
                  <div className={`${block} h-4 w-24`} />
                  <div className={`${block} h-11 w-full rounded-2xl`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
