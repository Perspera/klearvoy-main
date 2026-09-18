# DBX 连接 Klearvoy 线上数据库手顺
> **脱敏说明（2026-09-14，OP-28）**：本文档中 `<SERVER_IP>`/`<SSH_USER>` 为占位符，实际值见本机运维记录，勿外发、勿写回真实值。`ssh <SSH_USER>@<SERVER_IP>` 需密钥登录。

> **工具**：DBX v0.5.96（`D:\app\DBX_0.5.96\DBX\dbx.exe`）—— 开源多数据库桌面客户端（等同 Navicat / DBeaver 定位）
> **目标**：在本机 DBX 中连接 **Klearvoy 生产服务器（`<SERVER_IP>`）上的 MySQL 8.4 线上库**
> **来源**：本文依据仓库 [部署手顺.md](./部署手顺.md) 及 `klearvoy-backend/src/main/resources/application-prod.yml` 整理
> **⚠️ 安全提示**：连接所需**真实密码不在本文档中**，一律按第 0 步现场从服务器读取；请勿外泄。

---

## 0. 为什么必须走 SSH 隧道（先读这一段）

按仓库部署设计，线上 MySQL 有以下约束（都是**有意的安全边界**）：

| 约束 | 现状 | 出处 |
|---|---|---|
| 数据库监听 | MySQL 8.4 只绑定服务器本机（`127.0.0.1:3306`） | `application-prod.yml`：`jdbc:mysql://localhost:3306/klearvoy_db` |
| 公网防火墙 | 仅放行 **22 / 80 / 443**，3306 故意不开 | `部署手顺.md` §9 |
| 数据库账号 | `klearvoy@localhost`（本机账号，非 `%`） | 部署手顺 §4.2 |

结论：**DBX 不能直连公网 3306**，正确姿势是在 DBX 里走 **SSH 隧道**——先 SSH 登录服务器，再在隧道内访问服务器本机的 MySQL。不需要（也不应该）为线上库开放任何公网端口。

### 连接参数总表

| 项 | 值 | 说明 |
|---|---|---|
| 线上服务器（SSH 跳板） | `<SERVER_IP>:22`，用户 `<SSH_USER>` | 法兰克福 Vultr / Ubuntu 26.04 |
| 数据库主机 | `127.0.0.1` | ⚠️ 隧道模式下填服务器本机地址，**不是公网 IP** |
| 数据库端口 | `3306` | MySQL 默认端口 |
| 用户名 | `klearvoy` | `/etc/klearvoy/env` 中 `DB_USERNAME` |
| 密码 | （第 0 步读取） | `/etc/klearvoy/env` 中 `DB_PASSWORD` |
| 默认数据库 | `klearvoy_db` | 建库名见部署手顺 §4.2 |

---

## 1. 第 0 步：准备（前置检查，约 2 分钟）

### ① 验证本机到服务器的 SSH 通

在 **Windows PowerShell** 执行（`ssh` 是 Windows 10+ 自带 OpenSSH）：

```powershell
ssh <SSH_USER>@<SERVER_IP> "echo ok"
```

> 需要 root 的 SSH 密码（或已配置密钥）。**这一步不通，后续全部无法进行**——先排查 Vultr 防火墙 22 端口、密码是否正确。

### ② 从服务器读取真实数据库密码

仓库文档里只有占位符，**真实值在服务器环境变量文件**中：

```powershell
ssh <SSH_USER>@<SERVER_IP> "sudo cat /etc/klearvoy/env"
```

记下其中两行（**不要粘贴到聊天、文档或提交到 git**）：

```
DB_USERNAME=klearvoy
DB_PASSWORD=xxxxxxxx      ← 这就是要填进 DBX 的密码
```

> 若该文件不存在或为空，说明部署未按手顺执行，需先回部署文档完成 §4.2 建库建用户与 §6.1 环境变量文件。

---

## 2. 第 1 步：DBX 新建连接

1. 双击 `D:\app\DBX_0.5.96\DBX\dbx.exe` 启动 DBX。
2. 在左侧连接树区域点 **「新建连接 / ＋」**，数据库类型选择 **MySQL**。
3. 填写常规连接项：

| 界面字段 | 填写值 |
|---|---|
| 连接名称 | `klearvoy-生产`（可自定义） |
| 主机 Host | `127.0.0.1` |
| 端口 Port | `3306` |
| 用户名 User | `klearvoy` |
| 密码 Password | 第 0 步读到的 `DB_PASSWORD` |
| 数据库 Database | `klearvoy_db` |

---

## 3. 第 2 步：开启 SSH 隧道（本场景的关键）

在**同一个连接**的「SSH / 隧道 / 代理」设置区（部分版本在「高级选项」标签，官方文档称“隧道/代理”）启用隧道并填写：

| SSH 隧道字段 | 填写值 |
|---|---|
| 启用隧道 | ✅ 打开 |
| SSH 主机 | `<SERVER_IP>` |
| SSH 端口 | `22` |
| SSH 用户名 | `root` |
| 认证方式 | 服务器 root 的**密码**或**私钥**（以你平时 ssh 登录方式为准） |
| 本地转发端口 | 默认自动分配即可 |

原理：DBX 先建立 SSH 连接，再把 3306 的数据库流量封装进隧道，访问服务器本机的 MySQL。全程**不修改线上任何配置**。

---

## 4. 第 3 步：测试连接并使用

1. 点 **「测试连接」**：成功会返回数据库版本等信息。
2. 点 **保存**，然后**双击连接**展开。
3. 左侧展开 `klearvoy_db → tables`，即可：
   - 双击表查看数据；
   - 右键表查看结构 / 导出；
   - 打开 SQL 编辑器执行查询。
4. 习惯性验证（确认不是连错库）：

```sql
SELECT COUNT(*) FROM products;
```

有数据返回即大功告成。

---

## 5. 常见失败排查

| 报错现象 | 可能原因 | 处理 |
|---|---|---|
| `ERROR 1698 (28000): Access denied for user 'root'@'localhost'` | **数据库用户名误填为 `root`**：Ubuntu 上 MySQL root 走 auth_socket，只允许 `sudo mysql` 本地登录，任何密码/TCP 登录一律拒绝（此错误同时说明 SSH 隧道已通，只差认证） | 数据库用户名改为 **`klearvoy`**，密码填 `/etc/klearvoy/env` 中真实 `DB_PASSWORD`；SSH 隧道里的 `root` 仅用于登录服务器，保持不变 |
| `Access denied for user 'klearvoy'@'localhost'` | 密码错误 | 重跑第 0 步 ② 核对 `DB_PASSWORD`；注意复制时别带多余空格/换行 |
| SSH 连接超时 / 连不上 | 22 端口不通或密码错 | 先验证 `ssh <SSH_USER>@<SERVER_IP> "echo ok"`；检查 Vultr 防火墙组是否放行 22 |
| `Connection refused` | 数据库主机填成了公网 IP | 隧道模式下**必须填 `127.0.0.1`** |
| `Host '…' is not allowed to connect` | 误走直连 3306 | 改回第 2 步的 SSH 隧道方案，不要直连 |
| 连上但看不到 `klearvoy_db` | 默认库未填或权限不足 | 在连接里补填 `klearvoy_db` 后重连 |
| 密码含 `#`、`'`、`\` 等特殊字符导致反复失败 | 粘贴/转义问题 | 建议在服务器上为 `klearvoy` 重设不含上述字符的强密码，同步更新 `/etc/klearvoy/env` 并 `systemctl restart klearvoy-backend`（影响线上连接，操作前先确认） |

---

## 6. 安全红线（务必遵守）

- ❌ **禁止**为图省事把线上 3306 开放公网（改 `bind-address`、云防火墙放行 3306、授权 `klearvoy@'%'`）——仓库部署明确只放行 22/80/443，这是有意的安全边界。
- ❌ 不要把线上数据库密码写进本文档、聊天记录或任何 git 文件。
- ✅ 生产库操作**优先只读**；确需改数据，先备份：服务器上 `/opt/klearvoy` 下执行 `mysqldump`（见 `部署手顺.md` §11.4）。
- ✅ DBX 的连接配置仅保存在本机，注意本机账户安全。

---

## 7. 参考资料

- 本仓库：[部署手顺.md](./部署手顺.md)（§0 变量表 / §4 MySQL / §9 防火墙 / §11 更新与回滚）
- 本仓库：[Flyway 现网核验与 ddl-auto 切换手顺](./Flyway现网核验与ddl-auto切换手顺.md)（表结构演进、现网基线核验）
- 本仓库：`klearvoy-backend/src/main/resources/application-prod.yml`（生产 JDBC 配置）
- DBX 官方：快速开始 https://dbxio.com/cn/docs/getting-started
- DBX 官方：隧道/代理 https://dbxio.com/cn/docs/ssh-tunnel
- DBX 官方：数据库支持 https://dbxio.com/cn/docs/databases
- DBX GitHub Release v0.5.96：https://github.com/t8y2/dbx/releases/tag/v0.5.96

---

*本文档整理于连接操作时；服务器 IP、账号等均为仓库部署文档既有事实，真实密码请始终现场从服务器 `/etc/klearvoy/env` 读取。*
