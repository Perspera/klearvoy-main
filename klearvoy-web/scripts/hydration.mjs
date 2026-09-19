/**
 * 客户端水合探针（OP-89 固化）
 *
 * 为什么需要它：两个冒烟 runner 的失败模式都建立在"页面是活的"这个前提上 ——
 * `admin-smoke` 断言"取数有终态 + 数据渲染出来"，`smoke` 断言"渲染不崩"。
 * 但**页面完全没水合**时，两者都测不出真相：
 * - SSR 出来的静态 HTML 里骨架、标题、导航全都在，`waitSettled`（等 `.animate-pulse`
 *   与"加载中"消失）会立刻返回，因为它等的两个标志一个都没出现；
 * - 于是失败信息变成"页面上找不到期望文本「概览」"，看起来像**页面的文案写错了**，
 *   而真因在客户端 JS 压根没跑。
 *
 * 实测案例（2026-09-19）：用 `SMOKE_ADMIN_BASE_URL=http://127.0.0.1:3211` 访问
 * dev server（其 dev origin 是 `localhost:3211`）→ Next 16 把跨源 `/_next` dev 资源
 * 拦掉（dev server 日志里是 `Blocked cross-origin request to Next.js dev resource`）
 * → 客户端 bootstrap 中止 → 后台 13 页全红，每页都只报"找不到期望文本"。
 * 换成 `http://localhost:3211` 立刻 13/13。**同样的失败会长在别的成因上**
 * （代理吞掉 WebSocket 升级、客户端 chunk 404、hydration mismatch 后整棵树被丢弃），
 * 所以判据不能只写成"origin 写错了"，得直接问"React 到底接管了几个 DOM"。
 *
 * 判据：React 会给它渲染/水合过的每个宿主节点挂 `__reactFiber$<random>` 内部属性。
 * 数一遍**除 dev overlay 之外**的元素里有多少个带这个属性：
 * - `> 0` → 水合正常；
 * - `= 0` → 整棵树都没被接管，页面只是静态 HTML。
 *
 * 为什么排除 `nextjs-portal`：那是 Next dev overlay 自己的 React root，**永远存在**
 * 且总是带着 `__reactContainer$`。不排除它的话，页面完全没水合时也会数出 1，探针恒绿。
 *
 * ⚠️ 本探针依赖 React 的内部属性名（不是公开 API）。若哪天它在**肉眼看着完全正常**的
 * 页面上报红，第一件要查的事就是 React 是否改了内部 key 前缀 —— 而不是去查页面代码。
 */

/** React 挂在宿主 DOM 节点上的 fiber 引用前缀（react-dom 内部常量，dev/prod 同名）。 */
const FIBER_PREFIX = '__reactFiber$';

/** dev overlay 的 React root：必须排除，否则"没水合"会被它数成 1 个而漏判。 */
const OVERLAY_SELECTOR = 'nextjs-portal';

/**
 * 等页面完成客户端水合。
 *
 * @returns {Promise<boolean>} true = 至少有一个宿主节点被 React 接管
 */
export async function waitForHydration(page, timeout = 5000) {
  try {
    await page.waitForFunction(
      (prefix, overlay) => {
        const all = document.querySelectorAll('*');
        for (const el of all) {
          if (el.closest(overlay)) continue;
          if (Object.keys(el).some((k) => k.startsWith(prefix))) return true;
        }
        return false;
      },
      { timeout, polling: 150 },
      FIBER_PREFIX,
      OVERLAY_SELECTOR,
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * 失败文案。写全"是什么 / 为什么 / 怎么办"，因为这条失败一旦出现，
 * 页面上的表象（找不到某段文案）与真因（JS 没跑）之间没有任何提示关系。
 * 单行输出：runner 是 `✗ <msg>` 逐条打印的，多行会把缩进弄乱。
 *
 * @param {string} baseUrl 本次访问用的 base（用于在文案里点出 origin）
 */
export function noHydrationMessage(baseUrl) {
  return (
    `页面未完成客户端水合：除 dev overlay 外没有任何 DOM 节点被 React 接管（base=${baseUrl}）。` +
    '此时页面只是 SSR 静态 HTML，交互与取数都不会发生 —— 后续"找不到期望文本"是它的后果，不要去改页面文案。' +
    '最常见成因：访问 origin 与 dev server 的 dev origin 不一致（如用 127.0.0.1 访问 localhost:PORT），' +
    'Next 16 会拦截跨源 /_next dev 资源（dev server 日志："Blocked cross-origin request to Next.js dev resource"）→ 客户端 bootstrap 中止。' +
    '改用 http://localhost:<port>，或把该 host 加进 next.config.ts 的 allowedDevOrigins。' +
    '其它可能：代理吞掉 WebSocket 升级、客户端 chunk 404、hydration mismatch 后整棵树被丢弃。'
  );
}
