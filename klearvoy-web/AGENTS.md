<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 改样式 / 组件结构前先读 `GUARDS.md`

本仓前端有一批**源码口径守卫**（`lib/rtl.test.ts` / `design.test.ts` / `a11y.test.ts` / `icon.test.ts` /
`seo.test.ts` 等）。它们读源码文本而不是渲染结果，改类名或 JSX 结构时容易误报。
清单、各守卫守什么、例外怎么登记，见 [`GUARDS.md`](./GUARDS.md)。

（本节写在 `nextjs-agent-rules` 块**之外**：块内是 Next.js 自动维护的内容，升级时会被覆盖。）
