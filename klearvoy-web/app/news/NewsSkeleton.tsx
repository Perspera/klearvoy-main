/**
 * /news 列表的加载骨架（列表页内 `<Suspense>` 的 fallback）。
 *
 * 与 `ProductsSkeleton` / `CasesSkeleton` 同一理由与同一形态：服务端要等后端取数才吐 HTML，
 * 期间不能白屏；而骨架放在**段级** `loading.tsx` 会被子路由继承，导致详情页的 `notFound()`
 * 改不动状态码（软 404，OP-86）。所以放进列表页内部。
 *
 * 类名与尺寸刻意与 `NewsClient` 的真实版式对齐（340px Hero / 精选大卡 / 吸附筛选条 /
 * lg 起两列"图 + 文案"横排），数据到达时不出现版式跳变。
 *
 * 纯服务端组件、无状态：不增加任何客户端 JS。
 */
export default function NewsSkeleton() {
  return (
    <div className="min-h-dvh bg-white" aria-busy="true">
      {/* Hero */}
      <div className="flex min-h-[min(340px,62svh)] items-center bg-ink">
        <div className="mx-auto w-full max-w-7xl px-6 py-16 lg:px-8 lg:py-hero">
          <div className="mb-5 h-[3px] w-9 rounded-full bg-accent" />
          <div className="h-10 w-56 animate-pulse rounded-2xl bg-white/15 motion-reduce:animate-none md:h-12" />
          <div className="mt-4 h-4 w-full max-w-2xl animate-pulse rounded-2xl bg-white/15 motion-reduce:animate-none" />
        </div>
      </div>

      {/* Featured */}
      <div className="bg-white py-block">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white lg:grid-cols-2">
            <div className="h-72 animate-pulse bg-zinc-100 motion-reduce:animate-none lg:h-96" />
            <div className="flex flex-col justify-center gap-4 bg-[var(--surface)] p-8 lg:p-12">
              <div className="h-4 w-24 animate-pulse rounded-2xl bg-zinc-200 motion-reduce:animate-none" />
              <div className="h-7 w-3/4 animate-pulse rounded-2xl bg-zinc-200 motion-reduce:animate-none" />
              <div className="h-4 w-full animate-pulse rounded-2xl bg-zinc-200 motion-reduce:animate-none" />
              <div className="h-4 w-2/3 animate-pulse rounded-2xl bg-zinc-200 motion-reduce:animate-none" />
            </div>
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="border-b border-[var(--border-soft)] bg-[var(--surface)] py-4">
        <div className="mx-auto max-w-7xl space-y-4 px-6 lg:px-8">
          <div className="flex flex-wrap gap-2">
            {['w-16', 'w-24', 'w-20', 'w-24', 'w-24'].map((w, i) => (
              <div
                key={i}
                className={`h-11 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none ${w}`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* List */}
      <div className="mx-auto max-w-7xl px-6 py-section-list lg:px-8">
        <div className="mb-12">
          <div className="mb-3 h-3 w-20 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
          <div className="h-9 w-64 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white sm:flex-row">
              <div className="h-48 w-full shrink-0 animate-pulse bg-zinc-100 motion-reduce:animate-none sm:h-auto sm:w-52" />
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-3 p-6">
                <div className="h-4 w-28 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
                <div className="h-5 w-4/5 animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
                <div className="h-4 w-full animate-pulse rounded-2xl bg-zinc-100 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
