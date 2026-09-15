# 项目长期记忆 — Klearvoy

## 项目性质

高端五金家具 B2B 官网。`klearvoy-web`（Next.js 16 / React 19 / Tailwind 4 / i18next 10 语言）+ `klearvoy-backend`（Spring Boot 3.2 / Java 21 / JPA / Spring Security / JJWT / 阿里云 OSS）+ MySQL 8（Flyway 管表结构）。单实例部署（Nginx + PM2 + systemd）。

## 约定

- **优化跟踪表唯一权威**：`docx/优化点.md`，编号 `OP-nn` 追加不复用，完成即在同一次提交里更新状态列。
- **部署真相唯一来源**：`docx/部署手顺.md`（Ubuntu 26.04 · Vultr 法兰克福）。`CODE_WIKI.md §9` 与 `memory/server-environment.md` 里「阿里云 ECS」的说法已过时。
- 提交规范 Conventional Commits；分支 `feature/` `fix/` `chore/` `docs/`。
- 文档内不放真实口令/密钥/公网 IP。

## 外部协作资产

- **飞书多维表格「Klearvoy项目流程功能验收」**：base_token `YkyfbAbF9adzxes4GYLcIISqnND`
  https://fcnbgxj5jczk.feishu.cn/base/YkyfbAbF9adzxes4GYLcIISqnND
  经精简后为 **2 张表**：「重点问题」（55 条 = OP-10~OP-60 全部 51 项优化点 + 源表 3 条 + 周例会并入 1 条；OP-01~OP-09 属已完成批次未录入。字段：标题/编号/问题程度/事项类型/所属模块/现状说明/实施方案/乙方事项状态/甲方验证确认/提问时间/跟进负责人/项目组回复）+「功能验收」（38 条）；另有仪表盘「问题进度看板」。选项字典/进度统计/常见问题/周例会已删除（数据备份见 `.workbuddy-ai/backup/feishu-base-backup-2026-09-15.json`）。
- 原始腾讯文档：`https://docs.qq.com/sheet/DQ1dJcHBnRHRDWnNa`（腾讯文档连接器未授权，需用户在连接器管理中启用后才能直连）。

## 环境备注

- 飞书 CLI 不在 PATH，实际路径：`C:\Users\Praspera\.workbuddy\binaries\node\cli-connector-packages\node_modules\@larksuite\cli\bin\lark-cli.exe`
- 表格子代理（sheet-agent）要求 Unix 风格路径 `/c/Users/...`，不接受 `C:\...`。
