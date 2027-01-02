# Klearvoy v2 正式切流与恢复演练 SOP

本文档覆盖 `www.klearvoy.com` 从旧栈（Spring Boot + Next.js + MySQL）平滑切换至 v2（PocketBase + Astro 十语种静态站）的标准操作流程、OSS 备份恢复演练与 10 秒紧急回滚手顺。

> 所有敏感连接串与密钥均以占位符表示，实际执行时请从受保护的 `/etc/klearvoy/env` 或运维密码库注入，严禁写入命令行历史或仓库文件。

## 一、切流前准入检查表

| 检查项 | 验收标准 | 负责人 |
| :--- | :--- | :--- |
| CI 门禁与单测 | `go vet` / `go test`、`web` `npm test`、文档与仓库卫生门禁全绿 | 研发 |
| 灰度站功能验收 | `v2.klearvoy.com` 前后台、十语种切换、`ar`/`he` RTL、上传与下载链路无阻断问题 | 业务 + 研发 |
| 灰度防索引 | `v2.klearvoy.com` 返回 `X-Robots-Tag: noindex, nofollow, noarchive` 与 `Disallow: /` | 运维 |
| 旧数字 ID 301 | `/en/products/<数字ID>`、`/products/<数字ID>` 返回 `301` 指向 `/<lang>/<kind>/<15位ID>/` | 研发 |
| CSRF 保护 | 跨站 `Origin` / `Sec-Fetch-Site: cross-site` 写操作返回 `403 CSRF_BLOCKED` | 研发 |
| 备份恢复演练 | 从私有 OSS 拉取最新 `.zip` 备份并跑通 `ops/verify-backup-restore.sh` | 运维 |
| 手动发版工作流 | GitHub Secrets（`VPS_HOST`、`VPS_USER`、`VPS_SSH_KEY`、`VPS_PORT`）已配置且演练过一次 `v2-grayscale` 部署与回滚 | 运维 |
| 外部健康探针 | 监控 `/api/klearvoy/public/health` 的探针已就绪（建议 Cloudflare Health Check 或 UptimeRobot） | 运维 |

## 二、OSS 备份下载与隔离恢复演练

PocketBase 默认每日凌晨 `02:00` 自动备份至私有 OSS Bucket 并保留 30 份（见 `server/bootstrap.go`）。建议切流前与此后每月各演练一次：

1. 从私有 OSS Bucket 下载最新备份归档到本地临时目录，例如 `/tmp/restore-check/pb_backup.zip`。
2. 执行隔离恢复演练脚本（脚本自动使用 `mktemp -d` 并在退出时销毁临时目录，绝不触碰线上 `/opt/klearvoy/pb_data`）：

```bash
chmod +x ./ops/verify-backup-restore.sh
DRILL_PORT=18090 ./ops/verify-backup-restore.sh /tmp/restore-check/pb_backup.zip /opt/klearvoy/klearvoy-server
```

3. 预期输出：
   - `SQLite integrity_check: ok`
   - `Isolated server healthy`
   - `products total` 大于 0，`cases total` 与 `news total` 与当前线上一致
   - `Restore drill PASSED`
4. 演练结束后清理 `/tmp/restore-check/pb_backup.zip`。

## 三、正式切流窗口操作（`www.klearvoy.com`）

建议选择业务低峰期，预计停写窗口 10–20 分钟。

### 1. 备份当前线上配置与老库
1. 备份 `/etc/nginx/conf.d/klearvoy.conf` 至 `/etc/nginx/conf.d/klearvoy.conf.v1-bak`（勿放在 `conf.d/*.conf` 避免被 Nginx 重复加载）。
2. 为老站 MySQL 做一份逻辑快照，并为当前 `/opt/klearvoy/pb_data` 创建一份本地快照。

### 2. 老站只读冻结与增量/全量数据同步
1. 在老站管理后台暂停编辑操作，并在必要时于旧 Nginx 层临时拦下询盘与注册写入，防止迁移窗口产生分叉数据。
2. 使用只读 MySQL 账号执行 `migration-tool` 同步并校对行数：

```bash
./migration-tool --mysql-dsn "<READONLY_MYSQL_DSN>" --pb-dir /opt/klearvoy/pb_data --verify
```

3. 确认输出 `Post-migration verification PASSED: 0 discrepancy.`，再继续下一步。若任一计数不一致，立即中止切流并保留老站服务。

### 3. 构建并发布生产静态站
1. 在 GitHub Actions 手动触发 `.github/workflows/deploy-web-v2.yml`：
   - `target`: `production`
   - `action`: `deploy`
2. 确认工作流完成原子软链切换 `/var/www/klearvoy/current -> /var/www/klearvoy/releases/<timestamp>`。
3. 核查 `/etc/klearvoy/env` 中 `PUBLIC_SITE_URL=https://www.klearvoy.com` 与 `KLEARVOY_COOKIE_SECURE=true`，确认 `klearvoy-server` 服务运行正常且健康检查返回 200。

### 4. 切换 Nginx 至 v2 配置
1. 将仓库内 `ops/nginx/klearvoy.conf` 部署至 `/etc/nginx/conf.d/klearvoy.conf`。
2. 校验语法并平滑重载：

```bash
nginx -t && systemctl reload nginx
```

### 5. 切流后抽检清单

| 抽检路径 | 预期结果 |
| :--- | :--- |
| `https://www.klearvoy.com/` | `302` 跳转至语种目录（爬虫固定 `/en/`） |
| `https://www.klearvoy.com/en/` 与 `/zh/` | `200`，静态页面秒开 |
| `https://www.klearvoy.com/ar/` | `200`，HTML 包含 `dir="rtl"` |
| `https://www.klearvoy.com/en/products/<旧数字ID>` | `301` 跳转至 `/en/products/<15位新ID>/` |
| `https://www.klearvoy.com/products/<旧数字ID>` | `301` 跳转至 `/en/products/<15位新ID>/` |
| `https://www.klearvoy.com/products` | `301` 跳转至 `/en/products/` |
| `https://www.klearvoy.com/robots.txt` | `200`，包含 `Disallow: /admin/` 与 `Sitemap:` |
| `https://www.klearvoy.com/_/` | `404`（公网封锁） |
| `https://www.klearvoy.com/admin/` | `200`，同源可正常登录与保存 |
| `https://www.klearvoy.com/api/klearvoy/public/health` | `200`，返回健康状态 |

## 四、48 小时冷备留存与 10 秒紧急回滚

切流后保持旧栈服务进程与 `/etc/nginx/conf.d/klearvoy.conf.v1-bak` 冷备留存至少 **48 小时**（不删除数据目录，仅可停止流量）。

| 回滚场景 | 执行命令 | 预计耗时 |
| :--- | :--- | :--- |
| 整站回切老栈 | 还原 `/etc/nginx/conf.d/klearvoy.conf.v1-bak` 并执行 `nginx -t && systemctl reload nginx` | `< 10 秒` |
| 仅回滚 v2 前端 | `./ops/deploy.sh rollback-web`（或在 Actions 手动触发 `rollback`） | `< 10 秒` |
| 仅回滚 v2 后端 | `SERVICE_NAME=klearvoy-server ./ops/deploy.sh rollback-server` | `< 15 秒` |

若回切期间 v2 已收到新询盘或新用户，需先从 `pb_data` 导出新增记录，避免业务线索丢失。

## 五、稳跑 2–4 周后旧栈归档清单

1. 确认 Google Search Console 无大量 404/5xx，旧数字 ID 301 重定向覆盖正常。
2. 停止并禁用老栈 Spring Boot / Next.js / MySQL systemd 服务，再观察 7 天确认无隐蔽调用。
3. 将最终版 MySQL dump 与旧环境配置离线加密归档至私有 OSS。
4. 清理服务器上的旧栈部署目录与旧栈定时任务，释放磁盘与内存余量。
5. 另开 PR 归档或移除仓库中的 `klearvoy-backend/`、`klearvoy-web/` 以及 `.github/dependabot.yml` 中的旧栈条目。
