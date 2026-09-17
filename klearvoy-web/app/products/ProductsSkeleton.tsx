/**
 * /products 列表的加载骨架（列表页内 `<Suspense>` 的 fallback）。
 *
 * 此前它是**段级** `app/products/loading.tsx`：服务端要等后端全量拉取（`cache:'no-store'`）
 * 才吐出 HTML，期间不能白屏。但段级边界会被**所有子路由继承**——`/products/[id]` 也套在它下面，
 * shell 先以 200 flush，页面里的 `notFound()` 就改不动状态码，不存在的产品 URL 全部返回 200
 * （软 404，OP-86 实测）。所以把骨架**搬进列表页内部**：列表照样有骨架，详情页头上没有边界。
 *
 * 类名与尺寸刻意与 `ProductsClient` 的真实版式对齐（50vh Hero / 吸附筛选条 / lg 起两列卡片 /
 * 卡片是"图 208px + 文案"的横排），数据到达时不出现版式跳变。
 *
 * 纯服务端组件、无状态：不增加任何客户端 JS。
 * motion-reduce:animate-none —— globals.css 的 prefers-reduced-motion 只关了具名动画类，
 * animate-pulse 是 Tailwind 自带的，需要在这里显式处理。
 */
export default function ProductsSkeleton() {
  return (
    <div className="min-h-dvh bg-white" aria-busy="true">
      {/* Hero */}
      <div className="flex min-h-[50vh] items-center bg-zinc-950">
        <div className="mx-auto w-full max-w-7xl px-6 py-24 lg:px-8">
          <div className="h-10 w-64 animate-pulse rounded-2xl bg-zinc-800 motion-reduce:animate-none md:h-12" />
          <div className="mt-4 h-4 w-full max-w-2xl animate-pulse rounded-2xl bg-zinc-800 motion-reduce:animate-none" />
        </div>
      </div>

      {/* Filter bar */}
      <div className="border-b border-zinc-100 bg-white py-6">
        <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
          <div className="flex flex-wrap gap-2">
            {['w-24', 'w-28', 'w-24', 'w-32'].map((w, i) => (
              <div
                key={i}
                className={`h-11 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none ${w}`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Heading + count */}
      <div className="mx-auto max-w-7xl px-6 py-20 lg:px-8">
        <div className="mb-12">
          <div className="mb-3 h-3 w-24 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
          <div className="h-9 w-80 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
        </div>

        {/* Cards */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-5 rounded-2xl border border-zinc-100 bg-white p-4 sm:flex-row">
              <div className="h-52 w-full shrink-0 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none sm:w-52 lg:w-56" />
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-3 py-1">
                <div className="h-5 w-3/4 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
                <div className="h-4 w-24 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
                <div className="h-4 w-full animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
                <div className="h-11 w-full animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
