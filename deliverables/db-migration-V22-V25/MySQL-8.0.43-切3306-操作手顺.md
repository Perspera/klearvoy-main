# MySQL dev 升级：8.0.1-dmr → 8.0.43（切 3306）

> 目的：把**本地 dev** 的 MySQL 从 8.0.1-dmr（不支持 CHECK）对齐到 8.0.43（8.0.16+，CHECK 生效）。
> **不涉及生产**（prod 本来就是 8.0.16+）。老库数据目录不动，可随时回滚。

## 现状

| | 路径 | 端口 | 状态 |
|---|---|---|---|
| 老库 8.0.1-dmr | `D:\MySQL\mysql\`（数据 `...\Data`） | `127.0.0.1:3306` | Windows 服务 **`MySQL80`**，运行中 |
| 新库 8.0.43 | `D:\MySQL\mysql-8.0.43-winx64\`（数据 `...\Data`） | 临时跑 3307，**已停止** | 未注册服务 |
| 全库备份 | `.workbuddy-ai/tmp/backup-klearvoy-8.0.1-*.sql` | — | 295K，`Dump completed` |

新库已就绪：导入 209 产品 / 208 图片 / 216 材质、补建 7 个 CHECK、`my.ini` 已按老库配置生成
（`sql_mode=STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION`、`lower_case_table_names=1` 与老库一致，已实测启动通过）。

## ✅ 已完成（2026-10-30 14:31）

本次已在**管理员 PowerShell** 执行完成，结果：

| 项 | 结果 |
|---|---|
| `MySQL8043` 服务 | **Running / Automatic**，监听 `3306`（PID 22188） |
| `SELECT VERSION()` | **8.0.43**，`port=3306`，`lower_case_table_names=1` |
| `MySQL80`（老） | **Stopped / Manual**（保留回滚） |
| 数据 | 209 产品 / 208 图片 / 216 材质 / 23 条 flyway 记录 |
| CHECK 约束 | **7 个全部生效**（8.0.16+ 才建） |
| 中文 status | 字节正常（0 行损坏） |
| dev 后端冒烟 | 连 3306 启动成功，`ddl-auto=validate` 通过（Flyway 校验 24 迁移、EMF 初始化、应用起于 18082） |

> 实际执行顺序：`Stop-Service MySQL80` → `Set-Service MySQL80 -StartupType Manual`
> → `mysqld --install MySQL8043 --defaults-file=...`（`Service successfully installed.`）→ `Start-Service MySQL8043`。

## 为什么需要管理员

停/装 Windows 服务需要管理员权限；当前 AI 会话 `IsAdmin=False`，无法代劳。以下命令请在**管理员 PowerShell** 执行。

## 一、切库（推荐：装新服务 + 停老服务）

```powershell
# 1. 停老库，并改为手动启动（避免开机和 8.0.43 抢 3306）
Stop-Service MySQL80
Set-Service MySQL80 -StartupType Manual

# 2. 把 8.0.43 装成服务 MySQL8043（自动读 basedir\my.ini）
& "D:\MySQL\mysql-8.0.43-winx64\bin\mysqld.exe" --install MySQL8043

# 3. 启动新服务
Start-Service MySQL8043
```

> 若 `--install` 想显式指定配置：`& "...\mysqld.exe" --defaults-file="D:\MySQL\mysql-8.0.43-winx64\my.ini" --install MySQL8043`
> （`--defaults-file` 放在最前）。装好后服务默认随开机启动；不想自启可 `Set-Service MySQL8043 -StartupType Manual`。

## 二、验证

```powershell
Get-Service MySQL8043, MySQL80 | Format-Table Name,Status,StartType -AutoSize

# 版本 / 端口 / 关键设置
& "D:\MySQL\mysql-8.0.43-winx64\bin\mysql.exe" -uroot -p -e `
  "SELECT VERSION() v, @@port p, @@lower_case_table_names lctn, @@sql_mode;"

# 数据与 CHECK
& "D:\MySQL\mysql-8.0.43-winx64\bin\mysql.exe" -uroot -p -e `
  "USE klearvoy_db; SELECT COUNT(*) products FROM products; SELECT COUNT(*) chk FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='klearvoy_db' AND CONSTRAINT_TYPE='CHECK';"
```

预期：`8.0.43` / `3306` / `lctn=1` / 产品 209 / CHECK 7。

## 三、回滚（老库数据目录未动，随时可退）

```powershell
Stop-Service MySQL8043
& "D:\MySQL\mysql-8.0.43-winx64\bin\mysqld.exe" --remove MySQL8043
Set-Service MySQL80 -StartupType Automatic
Start-Service MySQL80
```

回滚后 `SELECT VERSION()` 应回到 `8.0.1-dmr-log`，数据完好。

## 注意

- 应用连的是 `localhost:3306`，切库后**无需改任何配置**。
- 老库 `D:\MySQL\mysql\Data` 全程未动；备份另有 295K SQL 一份。
- 切完后重启 dev 后端，让连接池连到 8.0.43。
