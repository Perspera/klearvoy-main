/**
 * 导航栏主题（OP-10）。
 *
 * ## 问题
 *
 * 导航栏未滚动时是**透明**的，里面全是白字（logo、链接、语言切换、汉堡按钮）。
 * 这套写法只有在"背后是深色 hero"时成立——名单里的页面顶部是 `bg-zinc-950`
 * 或青砚 v4 的 `bg-ink`，白字压上去没问题。但 `/privacy` 与 `/products/[id]` 顶部是浅底
 * （`#f9fafb` / 白），白字落上去实测对比度只有 **1.03:1**，
 * 也就是整条导航栏（含汉堡按钮）**看不见**。
 *
 * ## 为什么反过来列"深色"而不是列"浅色"
 *
 * 直觉写法是"默认透明，给浅色页开例外"。那样的话，**下一个新页面忘了登记就会坏**
 * ——而且是"导航栏看不见"这种不报错、只在特定页面出现的坏法。反过来默认实底之后，
 * 忘了登记只会得到"导航栏不够飘逸"，属于审美问题而不是可用性问题。
 *
 * ## 为什么必须精确匹配
 *
 * `/products` 顶部有深色 hero，`/products/[id]` 没有（面包屑直接落在白底上）。
 * 用前缀匹配会把两者混为一谈，正是这个 bug 的成因。
 *
 * 这个常量由 `lib/navTheme.test.ts` 守：每个登记的路由，其页面源码里必须真的出现
 * `bg-zinc-950` 或 `bg-ink`；反过来，任何**别的**页面若顶部也有深色 hero，测试会提示登记。
 */

/**
 * 顶部有深色 hero、因而允许使用透明导航栏的路由。
 *
 * 匹配是**精确**的（不是前缀）——见文件头"为什么必须精确匹配"。
 */
export const DARK_HERO_ROUTES: readonly string[] = [
  '/',
  '/about',
  '/products',
  '/cases',
  '/news',
  '/contact',
  '/download',
];

const DARK_HERO_SET = new Set(DARK_HERO_ROUTES);

/**
 * 该路由顶部是否有深色 hero——即"透明导航栏"是否成立。
 *
 * 返回 false 的路由（`/privacy`、`/products/[id]`、以及将来任何新页面）用实底导航栏。
 */
export function hasDarkHero(pathname: string | null | undefined): boolean {
  return !!pathname && DARK_HERO_SET.has(pathname);
}

/**
 * 无深色 hero 的页面，`<main>` 需要给 `fixed` 导航栏让出的高度。
 *
 * 取值 = 实底导航栏高度 80px = `Navbar` 的 `py-3`×2 + 内层 `h-14`。
 * **改导航栏高度时必须同步这里**——`lib/navTheme.test.ts` 有一条耦合断言盯着
 * （Navbar 里不再出现 `py-3`/`h-14` 时会失败并提示改这里）。
 */
export const NAV_OFFSET_CLASS = 'pt-20';
