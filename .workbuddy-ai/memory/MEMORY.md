# Klearvoy 项目长期记忆

> 与根目录 `memory/` 的区别：根目录 `memory/` 是**项目文档**（服务器环境等参考资料，被 CODE_WIKI 引用）；
> 本目录 `.workbuddy-ai/memory/` 是**助手工作记忆**（日志 + 约定）。两者不要互相搬移。

## ⚠️ 环境禁令（最重要）

**禁止使用 `git rm`。** 本环境下 `git rm <path>` 会把「仓库根下、包含该路径的第一级目录」整个移入回收站
（例：`git rm klearvoy-web/components/JsonLd.tsx` 会同时搬走 `components/` 与 `klearvoy-web/`）。
已用最小复现确认；普通 `rm <单个文件>` 不级联。

删文件用：① `python -c "import os; os.remove(r'<abs>')"`；② `git rm --cached` 只动索引。
恢复流程见技能 `win-recycle-bin-recovery`。

**其它环境坑**：
- `npm run build` 跑不通（Next 清理 `.next` 时撞 safe-delete 批量删除配额，报 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`）。
  前端验证用 `npx tsc --noEmit` → `npm run lint` → `npm run test`。
- `backup/*` 分支引用会被环境清除（reflog 仍在，可 `git update-ref` 恢复）。
- Maven 不可直接用，用 java 直启 `org.codehaus.plexus.classworlds.launcher.Launcher`（命令见当日日志）。

## 仓库约定

- **提交信息禁止**带优先级标签（P0/P1/P2）、批次/版本号（"第三批"、v2.4）、条目编号（OP-nn）。
  正文用「为什么」而不是「改了什么」。
- 跟踪表是唯一事实源：`docx/优化点.md`（条目编号 OP-nn + 状态 + 证据）。
  `docx/未完成任务清单-2026-09-15.md` 是它的只读快照视图，**状态变更只改跟踪表**，快照同步跟进。
- 代码注释文化：几乎每个决策都写「为什么」+ 缺陷溯源（含已修缺陷编号）。改动时保持这个习惯。
- 前端设计语言：zinc 单色 + 黄铜（brass）刻线 eyebrow；刻意避开 AI 三栏卡片。**设计类改动（配色/圆角/字重/
  徽章配色）属于需用户拍板的范畴**（跟踪表 §10-9），不要自行决定审美。

## 技术栈与验证

- 后端：Spring Boot 3.5.16 / Java 21 / Flyway（`db/migration/V1~V4`，当前 4 个迁移）/ H2 用于测试。
- 前端：Next 16 App Router / React 19 / Tailwind v4 / vitest（`lib/` 层单测）。
- 后端测试：`java -classpath ... Launcher -B test`；改实体或派生查询名后**必须跑全量**（`@SpringBootTest`
  会校验派生查询能否解析）。
- 前端测试：`npm run test`（vitest）。组件测试用 jsdom 环境（按文件 `@vitest-environment jsdom`）。

## 业务口径

- 多语言：10 种语言，**SEO 只做 en**（爬虫不带 cookie 永远拿到 en）；`/[lang]/` 路由化与 hreflang 未拍板（OP-38）。
- 敏感文件口径：**含密钥/凭据的文档算敏感**，走私有存储 + 预签名下载（用户 2026-09-15 确认）。
- 新闻前台排序：`sortOrder asc → publishedAt desc → createdAt desc`（页面显示 publishedAt，不要退回 createdAt）。
