# `deliverables/` 交付物目录

> **2026-12-31 清理说明**：本目录原有的带日期评审报告、上线记录，以及 `.workbuddy-ai/artifacts/` 的交付报告已按用户要求清理；历史内容见 git 历史。
>
> **当前未完成项**一律以 [`docs/handbook/优化点.md`](../docs/handbook/优化点.md) 为准（`OP-nn` 唯一事实源）。

## 现存内容

| 路径 | 是什么 | 保留原因 |
|---|---|---|
| [`db-migration-V22-V25/`](./db-migration-V22-V25/) | 产品表迁移（V22~V25）的操作手顺、核对清单与迁移草稿 | 后端源码注释、`application.yml`、CI 与 `scripts/verify-migrations.sh` 仍引用该目录 |

> ⚠️ `V25__drop_legacy_product_columns.sql` 是删列草稿，**未进 `db/migration/`，不要执行、不要复制进去**（文件名里的 V25 已与已入库脚本撞号）。
