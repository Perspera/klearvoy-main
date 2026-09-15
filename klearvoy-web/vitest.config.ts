import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * 本仓此前没有 vitest 配置——lib 层测试全是相对导入，靠默认行为就能跑。
 * 引入组件测试后需要两件事：
 *
 * 1. `@/` 别名：源码里普遍用 `@/lib/...`，vitest 不会读 tsconfig 的 paths；
 * 2. jsdom 环境：但**只按文件开启**（测试文件头部 `@vitest-environment jsdom`），
 *    不设成全局默认——lib 层的纯函数测试没必要背上 jsdom 的启动成本。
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
  },
});
