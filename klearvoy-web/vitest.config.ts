import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * 本仓此前没有 vitest 配置——lib 层测试全是相对导入，靠默认行为就能跑。
 * 引入组件测试后需要两件事：
 *
 * 1. `@/` 别名：源码里普遍用 `@/lib/...`，vitest 不会读 tsconfig 的 paths；
 * 2. jsdom 环境：但**只按文件开启**（测试文件头部 `@vitest-environment jsdom`），
 *    不设成全局默认——lib 层的纯函数测试没必要背上 jsdom 的启动成本。
 *
 * OP-137（压本地反馈闭环）：`pool: 'forks'` + 关闭文件并行（Vitest 5 起是 `fileParallelism: false`，原先是 `singleFork: true`）。
 * 实测本机（Ryzen 5 5600U / 12 逻辑核）全量 53 文件 613 用例：
 *   默认（多 fork 并行）≈ 105s → singleFork ≈ 44s（三次连测 43.6 / 44.6 / 43.3）。
 * 原因：本仓有 17 个 jsdom 文件，每个 jsdom 文件都要付一次"启动 jsdom + 装配
 * jsdom 全局"的固定成本；多 fork 并行时这些成本与 36 个 node 文件抢 CPU，
 * 总耗时被拖长。单 fork 顺序跑反而更快——**池子调度不是瓶颈，重复启动才是**。
 *
 * 为什么不是别的选项（都实测过，见 docs/handbook/优化点.md 的 OP-137 条目）：
 *   - `pool: 'threads'`：持平（106.8s），jsdom 在 worker_threads 里无优势；
 *   - `isolate: false`：**会红**（15~18 例失败，且每次数量不同——跨文件模块级状态
 *     泄漏，`useAdminFetch` / `AdminRoute` / `BackToTop` 都中招）。绝不可用；
 *   - `maxWorkers` 调大调小：4 → 124s、8 → 114s，都比默认差；
 *   - `--no-file-parallelism`：jsdom 单独跑要 300s，最差。
 * 只关文件并行、**不动 `isolate`（保持默认 true）**：隔离语义不变，
 * 纯粹是把"并行 fork"换成"单 fork 顺序"，所以 613 例结果与默认完全一致。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['**/*.test.{ts,tsx}'],
    pool: 'forks',
    // Vitest 4 移除了 poolOptions.forks.singleFork。fileParallelism: false 会把
    // maxWorkers 压成 1，意图与原来的 singleFork 相同：单进程顺序跑，避免每个
    // jsdom 文件重复付启动成本（OP-137）。
    fileParallelism: false,
  },
});
