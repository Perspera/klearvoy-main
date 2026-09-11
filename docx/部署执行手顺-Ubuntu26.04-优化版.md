# Klearvoy 部署执行手顺（Ubuntu 26.04 VPS 优化版）

> **适用服务器**：95.179.251.153（法兰克福 · 1 vCPU / 1 GB RAM / 25 GB SSD · Ubuntu 26.04 LTS x64）
> **本文档定位**：由《部署执行手顺.md》（Alibaba Cloud Linux / dnf 版）迁移改写，命令全部适配 **Ubuntu（apt / ufw / systemd）**，并按 **1 GB 内存** 做过资源调优。
> **执行顺序**：0 准备 → 1 系统初始化 → 2 内存/Swap → 3 运行环境 → 4 MySQL → 5 建库导数据 → 6 后端 → 7 前端 → 8 Nginx → 9 防火墙 → 10 验收 → 11 更新/回滚 → 12 运维速查 → 13 故障排查
> **约定**：
> ①「服务器上执行」＝先 `ssh root@95.179.251.153` 登录后的 **Ubuntu bash** 命令；
> ②「本地执行」＝在你 Windows 开发机的 **PowerShell** 中执行；
> ③ 未标注执行位置的 `curl` / `systemctl` / `nginx` / `getent` 等命令默认**在服务器上执行**（访问 `127.0.0.1` 的命令只有服务器上有意义）；
> ④ **Windows PowerShell 陷阱**：PowerShell 里 `curl` 是 `Invoke-WebRequest` 的别名，不认 `-s / -o / -w` 等参数（会报“缺少参数 SessionVariable”）——本地发 HTTP 请求一律写 **`curl.exe`**（现成写法见 §9.2.3、§10.2、§14.5）。

> 🔒 **部署拓扑约束（已拍板 2026-09）**：当前全站按**单实例**设计与部署（1 台服务器承载 Nginx + 前端 + 后端 + 本机 MySQL）。登录限流、公开端点限流与字典缓存均为**进程内存态**——重启即清零、一旦拆成多实例会各计各的导致防护失效。**在未先引入 Redis（集中限流/缓存）之前，禁止拆分多实例/负载均衡**；确需扩容时，先按《架构评估与改进建议》S2-1 落地 Redis，再谈多实例。

---

## 0. 部署前决策与变量表

### 0.1 必须先定的两个决策

| 决策 | 选项 A（推荐） | 选项 B | 说明 |
|---|---|---|---|
| **文件存储（OSS）** | **继续用阿里云 OSS**（旧桶无需迁移，文件本来就在 OSS 上，数据库只存元数据/URL） | 不再用阿里云 → 需改 `AliOssUtil` 为本地磁盘存储（属于代码改造，见 §13.8） | 后端 `application-prod.yml` 强制读取 `OSS_*` 环境变量，**不配置会导致后端启动失败**；留空虽能启动但上传会写入假地址（mock URL），生产不可用 |
| **域名** | 本期先 **纯 IP + HTTP** 上线（`http://95.179.251.153`），域名/HTTPS 后补（§14） | 已有域名：先解析 A 记录到本 IP，Nginx 直接用域名 + certbot | 前端已全部走**相对路径 `/api`**（由 Nginx 反代），域名变更**不需要重新构建前端** |

> 若选项 A 成立，请先确认：阿里云 OSS 的 `AccessKey ID / Secret` 仍有效、Bucket `klearvoy`（广州）仍存在且文件可公开读。**现有商品/案例/新闻图片 URL 都是 OSS 绝对地址，只要 OSS 不删，换服务器后旧图自动可用。**

### 0.2 变量总表（全文统一使用）

| 变量 | 值 |
|---|---|
| 服务器 IP | `95.179.251.153` |
| SSH 用户 | `root` |
| 系统 | Ubuntu 26.04 LTS x64 |
| 数据库名 / 用户名 | `klearvoy_db` / `klearvoy` |
| 后端 | Spring Boot 3.2（Java 21），端口 **8080**，jar `klearvoy-backend-1.0.0.jar` |
| 前端 | Next.js 16.2.4（Node ≥ 20.9，建议 Node 24 LTS），端口 **3000**（仅绑 127.0.0.1） |
| Web 服务器 | Nginx，端口 80（后期 443） |
| 部署目录 | `/opt/klearvoy`（后端 jar / SQL / 备份）、`/opt/klearvoy/web`（前端）、`/etc/klearvoy/env`（后端环境变量） |
| 服务名 | systemd：`mysql` `nginx` `klearvoy-backend`；PM2：`klearvoy-web` |

### 0.3 本地机前置检查（开发机，一次性）

```powershell
# 1) 能 SSH / SCP（Windows 10+ 自带 OpenSSH；也可用 WinSCP 替代上传）
ssh root@95.179.251.153 "echo ok"

# 2) Java 21 + Maven（仅构建后端需要）
java -version        # 需 21.x
mvn -v               # 需 3.8+

# 3) Node + npm（仅构建前端需要）
node -v              # 需 >= 20.9，建议与服务器同为 24 LTS
npm -v
```

> 本项目 `klearvoy-backend/target/klearvoy-backend-1.0.0.jar`（约 55 MB）与 `klearvoy-web/next-build.tar.gz` 已存在。**注意**：本机跑过 `npm run dev` 后 `.next` 里会混入 dev 缓存，**上线前必须按 §7.1 重新构建打包**，不要直接传旧压缩包。

---

## 1. 系统初始化（服务器上，一次性）

```bash
# 1. 更新软件源与系统（约 2~5 分钟）
apt update && apt upgrade -y

# 2. 基础工具
apt install -y curl wget vim git rsync gnupg ca-certificates lsb-release

# 3. 时间区：保持 UTC（与 JDBC serverTimezone=UTC 及旧库存储一致，勿随意改）
#    查看：timedatectl
#    如确实要东八区：timedatectl set-timezone Asia/Shanghai（需连同数据语义一起评估，不建议本期改）

# 4. 主机名（可选）
hostnamectl set-hostname klearvoy
```

---

## 2. Swap 虚拟内存（1 GB 内存机器必做，否则编译/安装极易被杀）

```bash
# 创建 2 GB swap（25GB 磁盘剩余充足；fallocate 不行时用 dd）
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
fi

# 永久生效 + 降低 swap 触发倾向（优先用内存，swap 兜底）
grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo 'vm.swappiness=10' > /etc/sysctl.d/99-swap.conf
sysctl --system

free -h   # 期望看到 Swap: 2.0Gi
```

---

## 3. 运行环境安装（Java / Node / PM2 / Nginx）

### 3.1 Java 21（后端运行只需要 JRE）

```bash
# Ubuntu 26.04 官方源自带 OpenJDK 21（含 arm64/amd64）
apt install -y openjdk-21-jre-headless
java -version   # 期望 openjdk version "21.x"
```

### 3.2 Node.js 24 LTS + PM2

```bash
# 方式一（推荐）：NodeSource 官方源（与本地构建机 Node 24 同大版本）
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt install -y nodejs

# 方式二（NodeSource 暂未支持 26.04 时兜底）：Ubuntu 源自带 node（≥22 即可满足 Next16）
# apt install -y nodejs

node -v && npm -v

# PM2（全局）
npm install -g pm2
pm2 -v
```

### 3.3 Nginx

```bash
apt install -y nginx
systemctl enable nginx
nginx -v
```

---

## 4. MySQL 8.4 安装与低内存调优

> Ubuntu 26.04 源内默认即 **MySQL 8.4（LTS）**（见 [launchpad resolute mysql-server](https://launchpad.net/ubuntu/resolute/amd64/mysql-server)），无需加三方源。服务名是 **`mysql`**（不是 RHEL 的 `mysqld`）。

```bash
apt install -y mysql-server
systemctl enable --now mysql
systemctl status mysql --no-pager | head -10
```

### 4.1 低内存配置（1 GB 机器关键一步）

```bash
tee /etc/mysql/mysql.conf.d/99-klearvoy-lowmem.cnf << 'EOF'
[mysqld]
# 1GB 内存下的保守参数（MySQL 8.4）
performance_schema = OFF
innodb_buffer_pool_size = 96M
innodb_log_buffer_size = 4M
max_connections = 60
thread_cache_size = 8
table_open_cache = 400
key_buffer_size = 8M
EOF

systemctl restart mysql
mysql -e "SHOW VARIABLES LIKE 'innodb_buffer_pool_size';"   # 期望 100663296 (96M)
```

### 4.2 建库建用户（Ubuntu 特性：root 走 auth_socket，直接 `sudo mysql`，无密码）

```bash
sudo mysql << 'EOF'
CREATE DATABASE IF NOT EXISTS klearvoy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'klearvoy'@'localhost' IDENTIFIED BY '换成强密码Klearvoy#2026';
CREATE USER IF NOT EXISTS 'klearvoy'@'127.0.0.1' IDENTIFIED BY '换成强密码Klearvoy#2026';
GRANT ALL PRIVILEGES ON klearvoy_db.* TO 'klearvoy'@'localhost';
GRANT ALL PRIVILEGES ON klearvoy_db.* TO 'klearvoy'@'127.0.0.1';
FLUSH PRIVILEGES;
EOF

# 验证应用账号可登录
mysql -u klearvoy -p -h 127.0.0.1 -e "SELECT 1;"
```

> 注意：MySQL 8.4 默认**禁用** `mysql_native_password`，上面用默认的 `caching_sha2_password` 即可（JDBC URL 已带 `allowPublicKeyRetrieval=true`）。密码避免包含 `'`、`\`、`#`（heredoc/URL 转义麻烦）。

---

## 5. 目录规划、上传 SQL、导入数据

### 5.1 建目录（服务器）

```bash
mkdir -p /opt/klearvoy/web /opt/klearvoy/backup /opt/klearvoy/logs /etc/klearvoy
```

### 5.2 上传（本地 PowerShell 执行）

```powershell
# 建表脚本 + 基础数据（全新部署用）
scp D:\个人项目\klearvoy-main\klearvoy-backend\src\main\resources\schema.sql root@95.179.251.153:/opt/klearvoy/
scp D:\个人项目\klearvoy-main\klearvoy-backend\src\main\resources\data.sql    root@95.179.251.153:/opt/klearvoy/

# （若有真实业务数据要迁移，另外上传全量 dump，见 5.4）
scp D:\个人项目\klearvoy-main\klearvoy-backend\klearvoy_backup.sql root@95.179.251.153:/opt/klearvoy/backup/
```

### 5.3 路线一（全新部署）：导入 11 张表 + 基础数据

```bash
# 服务器上执行；务必带 --default-character-set=utf8mb4，否则中文变乱码
mysql --default-character-set=utf8mb4 -u klearvoy -p klearvoy_db < /opt/klearvoy/schema.sql
mysql --default-character-set=utf8mb4 -u klearvoy -p klearvoy_db < /opt/klearvoy/data.sql

# 验证 11 张表
mysql -u klearvoy -p klearvoy_db -e "SHOW TABLES;"
# 期望：case_projects contacts files installation_methods materials
#       news_articles operation_logs products series system_settings users
```

### 5.4 路线二（推荐，带真实数据）：从旧库全量迁移

**在旧服务器（或本地 MySQL）上导出：**

```bash
# 示例：旧服务器为阿里云 ECS（RHEL 系）时
mysqldump -u klearvoy -p \
  --default-character-set=utf8mb4 --single-transaction --quick \
  klearvoy_db > klearvoy_backup_$(date +%Y%m%d).sql
```

**上传 + 导入：**

```powershell
scp klearvoy_backup_20260701.sql root@95.179.251.153:/opt/klearvoy/backup/
```

```bash
# 服务器上：先重建空库（避免主键/外键冲突），再导入
sudo mysql << 'EOF'
DROP DATABASE IF EXISTS klearvoy_db;
CREATE DATABASE klearvoy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON klearvoy_db.* TO 'klearvoy'@'localhost';
GRANT ALL PRIVILEGES ON klearvoy_db.* TO 'klearvoy'@'127.0.0.1';
FLUSH PRIVILEGES;
EOF

mysql --default-character-set=utf8mb4 -u klearvoy -p klearvoy_db < /opt/klearvoy/backup/klearvoy_backup_20260701.sql

# 验证
mysql -u klearvoy -p klearvoy_db -e "SHOW TABLES;"
mysql -u klearvoy -p klearvoy_db -e "SELECT COUNT(*) AS products FROM products;"
```

> dump 文件若以 `SET NAMES utf8` 开头无妨，导入时用 `--default-character-set=utf8mb4` 覆盖即可。`files` 表只存元数据与 OSS URL，**OSS 上的文件本体无需传输**。若 dump 由 8.0 生成导入 8.4，完全兼容。

---

## 6. 后端部署

### 6.1 生成 JWT 密钥并写环境变量文件（服务器）

```bash
openssl rand -base64 48    # 复制输出，填到下面 JWT_SECRET

tee /etc/klearvoy/env << 'EOF'
# ===== 数据库 =====
DB_USERNAME=klearvoy
DB_PASSWORD=换成第4.2步的强密码
# ===== 阿里云 OSS（决策 A：继续用 OSS；见文件头 0.1 决策表）=====
OSS_ENDPOINT=oss-cn-guangzhou.aliyuncs.com
OSS_BUCKET_NAME=klearvoy
OSS_ACCESS_KEY_ID=你的阿里云AK
OSS_ACCESS_KEY_SECRET=你的阿里云SK
# ===== JWT =====
JWT_SECRET=上面openssl输出的随机串
EOF

chmod 600 /etc/klearvoy/env
```

> ⚠️ **绝不能删掉这 4 行 OSS 变量也不留空值**：`application-prod.yml` 里 `${OSS_ENDPOINT}` 等无默认值，缺失会直接启动失败（报 `Could not resolve placeholder`）。若走“决策 B 本地存储”，则本文件四行留空让应用进入 mock 模式，**同时必须完成 §13.8 代码改造**，否则后台上传会得到假 URL。

### 6.2 上传 jar（本地）

```powershell
# 若代码有改动先本地重新打包：
#   cd D:\个人项目\klearvoy-main\klearvoy-backend
#   mvn clean package -DskipTests

scp D:\个人项目\klearvoy-main\klearvoy-backend\target\klearvoy-backend-1.0.0.jar root@95.179.251.153:/opt/klearvoy/
```

### 6.3 创建 systemd 服务（服务器）

```bash
tee /etc/systemd/system/klearvoy-backend.service << 'EOF'
[Unit]
Description=Klearvoy Backend (Spring Boot)
After=network-online.target mysql.service
Wants=mysql.service

[Service]
Type=simple
User=root
WorkingDirectory=/opt/klearvoy
EnvironmentFile=/etc/klearvoy/env
# 1GB 内存：堆上限 384m；激活 prod 配置（强制读环境变量）
ExecStart=/usr/bin/java -Xmx384m -Xms96m -Dspring.profiles.active=prod -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar
Restart=always
RestartSec=10
SuccessExitStatus=143
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now klearvoy-backend
```

### 6.4 启动验证

```bash
# 看启动日志（Spring Boot 起来约 10~20 秒）
journalctl -u klearvoy-backend -f --no-pager
# 看到 "Started KlearvoyBackendApplication" 即成功，Ctrl+C 退出

# 冒烟测试（无需登录的公开接口）
curl -s 'http://127.0.0.1:8080/api/products?page=0&size=1' | head -c 300
curl -s http://127.0.0.1:8080/api/public/cases | head -c 300
curl -s http://127.0.0.1:8080/api/public/settings | head -c 300
```

> 日志里若出现 `OSS client initialized for bucket: klearvoy` = OSS 正常；若出现 `OSS not configured — running in development mode with mock URLs` = 四行 OSS 变量为空/缺失，请对照 6.1。
> 后端的 `logs/` 目录会写在 `/opt/klearvoy/logs`（`logging.file.path: logs`）。

---

## 7. 前端部署

### 7.1 本地重新构建 + 打包（PowerShell）

> 相对路径机制已内置：`.env.production` 与 `.env.production.local` 均为 `NEXT_PUBLIC_API_URL=`（空），生产构建后**浏览器**的所有请求走**相对 `/api`**，IP/域名随便换都不用重构建。
>
> **注意（2026-09 修正）**：留空只对**浏览器端**成立。服务端渲染的取数（`/products`、`/products/[id]`、`/cases`、`/news`）用的是绝对地址，由 `INTERNAL_API_BASE` 决定；未设置时回落到 `http://127.0.0.1:8080`（本文件里 Nginx 的 `proxy_pass` 目标）。若后端不在本机，**必须**显式设置 `INTERNAL_API_BASE`，否则这四个路由的服务端取数会失败（列表渲染错误态、详情页 404）。详见 `lib/server-api.ts` 的模块注释。

```powershell
cd D:\个人项目\klearvoy-main\klearvoy-web

# 1) 清掉旧构建与旧包（防混入 dev 缓存）
Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
Remove-Item -Force next-build.tar.gz -ErrorAction SilentlyContinue

# 2) 安装依赖 + 生产构建
npm ci
npm run build

# 3) 防线检查：构建产物中绝不允许出现 localhost:8080（出现即被 .env.local 污染）
$hits = Get-ChildItem .next\static -Recurse -File | Select-String -Pattern 'localhost:8080' -List
if ($hits) { Write-Host '❌ 检测到 localhost 残留，先删除 .env.local 再重新构建'; exit 1 } else { Write-Host '✅ 构建产物干净' }

# 4) 打包（排除 dev/cache：避免 .next/dev 几 GB 的 Turbopack 缓存被打进去）
tar -czf next-build.tar.gz --exclude='.next/dev' --exclude='.next/cache' .next

# 5) 确认体积（本项目约 3~40 MB 都正常）
Get-Item next-build.tar.gz | Select-Object Name, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}
```

### 7.2 上传（本地）

```powershell
$IP='95.179.251.153'
scp D:\个人项目\klearvoy-main\klearvoy-web\next-build.tar.gz  root@${IP}:/opt/klearvoy/web/
scp D:\个人项目\klearvoy-main\klearvoy-web\package.json       root@${IP}:/opt/klearvoy/web/
scp D:\个人项目\klearvoy-main\klearvoy-web\package-lock.json  root@${IP}:/opt/klearvoy/web/
scp D:\个人项目\klearvoy-main\klearvoy-web\next.config.ts     root@${IP}:/opt/klearvoy/web/
# 目录用 scp -r（i18n 字典、public 静态资源为运行时必需）
scp -r D:\个人项目\klearvoy-main\klearvoy-web\i18n    root@${IP}:/opt/klearvoy/web/
scp -r D:\个人项目\klearvoy-main\klearvoy-web\public  root@${IP}:/opt/klearvoy/web/
```

### 7.3 服务器解压 + 安装 + PM2 启动

```bash
cd /opt/klearvoy/web

# 解压（.next 是隐藏目录，必须 ls -la 确认）
tar -xzf next-build.tar.gz && rm -f next-build.tar.gz
ls -la | grep '^d.*\.next'    # 期望看到 .next

# 用 lockfile 精确安装生产依赖（含 Linux 平台二进制与 sharp 图片优化库）
rm -rf node_modules
npm ci --omit=dev --no-audit --no-fund

# 启动：绑定 127.0.0.1:3000，只允许本机 Nginx 访问（更安全）
pm2 delete klearvoy-web 2>/dev/null
pm2 start ./node_modules/next/dist/bin/next --name klearvoy-web -- start -H 127.0.0.1 -p 3000
pm2 save

# 开机自启（按输出的那行实际命令执行，root 用户一般即下面这句）
pm2 startup systemd -u root --hp /root

pm2 status
curl -s http://127.0.0.1:3000 | head -5   # 期望 HTML
```

> 若 `npm ci` 仍报 Killed（内存不足），确认 §2 swap 已生效（`free -h`）；也可以先 `NODE_OPTIONS=--max-old-space-size=256 npm ci` 收窄 Node 堆。
> 不要在服务器上跑 `npm run dev` / `next dev` —— 生产目录里跑 dev 会生成几 GB 缓存并把构建产物搞脏。

---

## 8. Nginx 配置（反向代理 + 静态缓存）

### 8.1 写入配置

```bash
tee /etc/nginx/conf.d/klearvoy.conf << 'EOF'
# Klearvoy - Ubuntu 26.04 VPS（纯 IP/HTTP 阶段；443 见 §14）
server {
    listen 80;
    server_name 95.179.251.153 _;

    # 上传/下载大小（后端与 OSS 直传都按 500MB 上限设计）
    client_max_body_size 500m;

    # Next.js 静态产物直出磁盘（_next/static 带内容哈希，可长缓存 1 年）
    location /_next/static/ {
        alias /opt/klearvoy/web/.next/static/;
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    # API 反向代理 → Spring Boot 8080（保留 /api 前缀，勿加末尾斜杠）
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Request-Id      $request_id;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 60s;
        proxy_read_timeout 120s;
        client_max_body_size 500m;
    }

    # 其余页面 → Next.js 3000（public/、i18n 字典等由 Next 负责）
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Request-Id      $request_id;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
EOF
```

> **限流/审计取真实 IP 说明**：后端登录限流与审计日志按 `X-Real-IP`（Nginx 以 `$remote_addr` 强制覆盖，见上）取客户端 IP；请勿移除 `/api/` 里的 `proxy_set_header X-Real-IP` 两行，否则直连 8080 时这些头可被客户端伪造、绕过限流。当前限流为**单实例内存实现**，多实例部署时需改用 Redis 等集中式计数（并把本文标记为待办）。另请保留/新增 `/api/` 的 `proxy_set_header X-Request-Id $request_id;`——后端日志会以该值打印 `[requestId]`（O6），出问题时可按单号串联 Nginx→后端整条链路。

### 8.2 禁用 Ubuntu 默认站点并生效

```bash
# Ubuntu 的 /etc/nginx/sites-enabled/default 占用了 80 端口默认站点，必须移除
rm -f /etc/nginx/sites-enabled/default

nginx -t && systemctl reload nginx
```

> 若 `nginx -t` 报 80 端口冲突，多半是 default 站点没删干净：`ls /etc/nginx/sites-enabled/` 确认只剩空。

---

## 9. 防火墙

### 9.1 ufw（服务器内）

```bash
# 顺序重要：先放行 SSH 再 enable，防止把自己锁在门外
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status verbose   # 期望 22/80/443 ALLOW
```

### 9.2 Vultr 控制台防火墙（组 `klearvoy` 完整配置）

> **当前状态判定（2026-09 实测面板）**：防火墙组 `klearvoy` 已创建（UUID `5112f041-…`），但
> ① 入站规则**只有系统默认的「丢弃 任意 0-65535」**，一条放行规则都没有；
> ② **未附加任何实例**（“Attached Instances: 无实例”）。
> 结论：该组目前**不起任何作用**——既没挡流量（没附加），也没有放行规则。必须按下面顺序完成「加规则 → 附加实例」两步，否则部署完成后从公网依然打不开（或反过来把自己锁死）。

#### 9.2.0 ⚠️ 先看两条红线

1. **绝不把一个「只有默认丢弃规则」的组附加到实例** —— 会立刻丢弃全部入站，包括 SSH，等于把服务器锁死。
2. 万一附加后 SSH 断开（救急）：Vultr 控制台 → 该实例 → Settings → Firewall → **移除该防火墙组**（或改附加其他组），几秒内恢复；也可用实例详情页的 **View Console**（VNC）直接进系统操作。

#### 9.2.1 添加放行规则（Inbound IPv4 → Add Rule）

在 `klearvoy` 防火墙组页 → **Inbound IPv4 Rules → 添加规则**，逐条添加（新规则会排到默认丢弃行上方）：

| 顺序 | Type | Port | Source | 说明 |
|---|---|---|---|---|
| 1 | TCP | 22 | 你的固定公网 IP/32（动态 IP 用 0.0.0.0/0） | SSH。来源越窄越安全；不知道自己的出口 IP 就先用 `0.0.0.0/0`，上线后再收紧 |
| 2 | TCP | 80 | 0.0.0.0/0 | HTTP 网站 |
| 3 | TCP | 443 | 0.0.0.0/0 | HTTPS（签证书后） |
| 4（可选） | ICMP | — | 0.0.0.0/0 | 允许 ping，便于排障 |

> **不要**添加 3000 / 8080：前端只绑 127.0.0.1、后端只给 Nginx 内网反代，公网无需直达。
> **IPv6**：本期域名与服务均为 IPv4（域名无 AAAA、Nginx `listen 80` 只绑 IPv4），Inbound IPv6 保持默认丢弃即可；以后要开 IPv6 再按同样三条规则加一份。

查询自己的出口 IP（本机 PowerShell，注意用 `curl.exe`）：`curl.exe -s ifconfig.me` 或 `curl.exe -s ip.sb`。

#### 9.2.2 附加到实例

`klearvoy` 防火墙组页 → **Attached Instances → 附加到实例** → 搜索框输入实例 IP `95.179.251.153`（或实例名）→ 勾选 → 确认附加。

Vultr 防火墙在**网络边缘生效**（不在系统内），附加后通常几秒到 1 分钟内开始拦截/放行。

#### 9.2.3 附加后立即验证（重要：先验证 SSH 再继续其他操作）

```powershell
# 在你本机 PowerShell 执行（curl 必须写 curl.exe，见文件头约定④）：
ssh root@95.179.251.153 "echo vultr-firewall-ok"                    # ① SSH 必须仍然通
curl.exe -s -o NUL -w "HTTP %{http_code}`n" http://95.179.251.153/  # ② 期望 200（nginx 已就绪时）

# 不想用 curl.exe 时，② 的等价 cmdlet 写法：
# (Invoke-WebRequest -Uri http://95.179.251.153/ -UseBasicParsing).StatusCode
```

若 ① 不通：立刻按 9.2.0 红线 2 移除该组检查规则。若 ② 不通但 ① 通：多半是 nginx/ufw 未就绪，按 §8、§9.1 排查，不是防火墙问题。

#### 9.2.4 双层防火墙说明（Vultr 组 × ufw）

| 层 | 位置 | 作用 |
|---|---|---|
| Vultr 防火墙组 | 网络边缘（先经过） | 白名单：只放行 22/80/443，其余全丢 |
| ufw（§9.1） | 主机内（后经过） | 纵深防御，同放 22/80/443 |

两处放行同一组端口即可，**互相不冲突**。Vultr 组开着时，即使 ufw 被误关，公网仍只能访问 22/80/443；今后改端口时记得**同步改两处**。另：**Let's Encrypt（certbot）与访问者浏览器都从公网访问 80/443**——§14 切域名前，Vultr 组必须已完成“附加实例 + 含 80/443”，否则站外打不开，会被误判成 DNS/部署问题。

---

## 10. 验收清单

### 10.1 服务与端口

```bash
systemctl status mysql --no-pager | head -5
systemctl status klearvoy-backend --no-pager | head -8
pm2 status
systemctl status nginx --no-pager | head -5
ss -tlnp | grep -E ':(80|3000|8080)\b'
```

### 10.2 API 冒烟（先 8080 直连、再经 Nginx 公网）

> 前 3 条访问 `127.0.0.1`，**必须在服务器 SSH 会话（bash）里执行**，本机 PowerShell 连不到这些端口。第 4~6 条是公网地址，服务器上跑或本机 PowerShell 跑均可（本机写法见代码块下方）。

```bash
# ↓↓↓ 以下在服务器 SSH 会话中执行 ↓↓↓
curl -s 'http://127.0.0.1:8080/api/products?page=0&size=1' | head -c 200 ; echo
curl -s http://127.0.0.1:8080/api/public/cases    | head -c 200 ; echo
curl -s http://127.0.0.1:8080/api/public/settings | head -c 200 ; echo

# 经 Nginx 走同一条路（公网地址，也可在本机验证）
curl -s 'http://95.179.251.153/api/products?page=0&size=1' | head -c 200 ; echo
curl -s -o /dev/null -w '%{http_code}\n' http://95.179.251.153/        # 期望 200
curl -s http://95.179.251.153/ | head -5                              # 期望 HTML
```

本机 PowerShell 做公网冒烟（替代上面第 4~6 条，curl 写 `curl.exe`）：

```powershell
curl.exe -s "http://95.179.251.153/api/products?page=0&size=1"       # 直接看 JSON
curl.exe -s -o NUL -w "HTTP %{http_code}`n" http://95.179.251.153/   # 期望 200
```

### 10.3 浏览器验证

| # | 页面 | 地址 | 通过标准 |
|---|---|---|---|
| 1 | 首页 | `http://95.179.251.153/` | 正常渲染 |
| 2 | 产品列表 | `http://95.179.251.153/products` | 有数据 |
| 3 | 案例 / 新闻 / 下载 | `/cases` `/news` `/download` | 有数据 |
| 4 | 联系 | `/contact` | 可提交 |
| 5 | 注册/登录 | `/register` `/login` | 可登录 ADMIN |
| 6 | 后台 | `/admin`（含 products/contacts/users/dict/settings/logs/cases/news/files） | 各页可用 |

**关键检查（每次上线必做）**：打开浏览器 DevTools → Network，刷新页面，确认所有 `/api/*` 请求都是**相对路径**（如 `/api/public/cases`）。**绝不出现** `http://localhost:8080` 或残留旧 IP。出现即说明构建被 `.env.local` 污染，按 §7.1 处理。

### 10.4 内存健康检查

```bash
free -h
# 期望：Mem 1Gi 级别内余量可用，Swap 有富余（not 满）
pm2 prettylist | grep -E 'name|memory' | head -20
```

---

## 11. 更新部署 / 回滚

### 11.1 后端更新

```powershell
cd D:\个人项目\klearvoy-main\klearvoy-backend
mvn clean package -DskipTests
scp target\klearvoy-backend-1.0.0.jar root@95.179.251.153:/opt/klearvoy/
ssh root@95.179.251.153 "systemctl restart klearvoy-backend && sleep 12 && curl -s http://127.0.0.1:8080/api/public/settings | head -c 200"
```

### 11.2 前端更新

```powershell
cd D:\个人项目\klearvoy-main\klearvoy-web
Remove-Item -Recurse -Force .next -ErrorAction SilentlyContinue
npm run build
tar -czf next-build.tar.gz --exclude='.next/dev' --exclude='.next/cache' .next
scp next-build.tar.gz root@95.179.251.153:/opt/klearvoy/web/
ssh root@95.179.251.153 "cd /opt/klearvoy/web && tar -xzf next-build.tar.gz && rm -f next-build.tar.gz && pm2 restart klearvoy-web"
```

> 前端更新**不需要**重跑 `npm ci`，除非 `package.json / package-lock.json` 有变化（有变化时把两个文件一并 scp，再在服务器 `npm ci --omit=dev`）。

### 11.3 回滚

```bash
# 后端：服务器上把旧 jar 换回
systemctl stop klearvoy-backend
cp /opt/klearvoy/klearvoy-backend-1.0.0.jar /opt/klearvoy/klearvoy-backend-1.0.0.jar.prev   # 每次更新前先留一份
# 从 .prev / backup 放回旧版本后：
systemctl start klearvoy-backend

# 前端：备份上一版 .next 再回滚
cd /opt/klearvoy/web
cp -r .next .next.bak                          # 每次更新前执行
pm2 stop klearvoy-web
rm -rf .next && cp -r .next.bak .next
pm2 start klearvoy-web

# 数据库：schema 变更前先备份
mysqldump -u klearvoy -p --default-character-set=utf8mb4 klearvoy_db > /opt/klearvoy/backup/pre_change_$(date +%Y%m%d_%H%M).sql
```

---

## 12. 运维速查

```bash
# 状态
systemctl status mysql nginx klearvoy-backend
pm2 status

# 日志
journalctl -u klearvoy-backend -f          # 后端实时
pm2 logs klearvoy-web                      # 前端实时
tail -f /var/log/nginx/access.log          # Nginx 访问
tail -f /var/log/nginx/error.log           # Nginx 错误
tail -f /opt/klearvoy/logs/spring.log      # Spring 文件日志（如有）

# 重启
systemctl restart klearvoy-backend
pm2 restart klearvoy-web
systemctl reload nginx

# 端口 / 资源
ss -tlnp | grep -E ':(80|3000|8080)\b'
free -h; df -h /; ps aux --sort=-%mem | head -8
```

---

## 13. 常见问题排查（Ubuntu 版新增）

### 13.1 后端启动失败：`Could not resolve placeholder 'OSS_ENDPOINT'`
环境变量文件缺 OSS 四行或没给值。→ 核对 `/etc/klearvoy/env` 是否存在、`chmod 600`、service 的 `EnvironmentFile` 指向正确，改完 `systemctl daemon-reload && systemctl restart klearvoy-backend`。

### 13.2 `mysql -u root -p` 无法登录 / `ERROR 1698 (28000)`
Ubuntu MySQL root 走 `auth_socket`，正确姿势是 `sudo mysql`。应用连接请用 `klearvoy` 账号（`mysql -u klearvoy -p -h 127.0.0.1`）。

### 13.3 页面能开但接口 502 / 数据不显示
按顺序排查（均在服务器 SSH 会话执行）：`curl http://127.0.0.1:3000`（前端活没活）→ `curl http://127.0.0.1:8080/api/products`（后端活没活）→ `nginx -t`（代理配置）→ 看 DevTools 请求 URL 是否相对路径。

### 13.4 首页打开是 Nginx 默认页
`/etc/nginx/sites-enabled/default` 没删（Ubuntu 默认站点抢了 80）。→ `rm -f /etc/nginx/sites-enabled/default && nginx -t && systemctl reload nginx`。

### 13.5 导入 SQL 后中文乱码
导入时漏了 `--default-character-set=utf8mb4`。库已是 utf8mb4 的话重导即可；若 dump 本身是旧 utf8 内容，先转码再导。

### 13.6 `npm ci` / 构建报 `Killed`（OOM）
1 GB 内存没加 swap 或 swap 已满。→ 执行 §2；再不行把 Node 堆收窄：`NODE_OPTIONS=--max-old-space-size=256 npm ci`。服务器上**永远不要**跑 `next build`（内存需求远超 1GB），构建只在本机做。

### 13.7 更新后浏览器仍显示旧页面 / 旧接口地址
- 静态资源走 `/_next/static` 长缓存：强刷（Ctrl+F5）或换无痕窗口。
- 若发现旧 `localhost:8080`：构建被 `.env.local` 污染，按 §7.1 重构建（必要时删除 `klearvoy-web\.env.local` 后重来）。

### 13.8 决策 B：完全去掉阿里云 OSS（需要代码改造，另立任务）
现状：上传走 `AliOssUtil`（OSS SDK 直传 + 预签名），`FileController` 提供 `/api/files/presigned-url`、`/api/files/upload`、`/api/files/confirm`。若想自托管：
1. 把 `AliOssUtil` 改为本地磁盘存储（`/opt/klearvoy/uploads`），生成可访问 URL；
2. Nginx 增加 `location /uploads/ { alias /opt/klearvoy/uploads/; }`（含防盗链/缓存策略）；
3. 将旧 OSS 对象按 `objectName` 拉回本地或保持 OSS 只读兼容；
4. `pom.xml` 移除 `aliyun-sdk-oss`，`application-prod.yml` 移除 `aliyun.oss.*`。
> 未完成改造前，请继续用决策 A（OSS），不要留空 OSS 变量上生产。

### 13.9 时间差 8 小时
旧库按 UTC 存（dump 头 `SET TIME_ZONE='+00:00'`，JDBC `serverTimezone=UTC`），本机 Ubuntu 默认 UTC，无需处理。若你确认业务显示要求东八区且历史数据本来就是东八区存的，再统一评估（数据库、JDBC、Nginx/系统时区三处一致改），不建议混合。

### 13.10 绑定域名后，直接用 IP 访问返回 404
**正常现象**。certbot 把 Nginx `server_name` 限定为 `klearvoy.com www.klearvoy.com` 后，携带 `Host: IP` 的请求不再命中任何站点，Nginx 返回默认 404；用域名访问（DNS 生效后）一切正常。IP 访问只用于部署期调试，正式访问一律走域名；若想 IP 也能打开，可给原 server 块加一行 `server_name _;`（不推荐，会影响域名站点匹配，无必要）。

---

## 14. 域名切换操作卡：klearvoy.com → 95.179.251.153（含 HTTPS）

> 本文档按 **Namecheap 当前真实记录** 编写（已实测解析）。切换目标是让 `klearvoy.com` / `www.klearvoy.com` 访问到本服务器；前端全部走相对 `/api`，**域名切换不需要重新构建或改任何前端代码**，只需改 DNS + Nginx `server_name` + 签证书。

### 14.1 当前 DNS 现状（切换前实测，2026-09）

| 记录 | 现在的值 | 指向 | 状态 |
|---|---|---|---|
| A `@` ×3 | 185.199.109/110/111.153 | GitHub Pages | 访问返回 404，无有效站点 |
| CNAME `www` | klearvoy-cdn.b-cdn.net | Bunny CDN | 访问失败（拉取源站不可达） |
| CNAME `cdn` | klearvoy-cdn.b-cdn.net | Bunny CDN | 代码中无引用，疑似历史残留 |
| MX `@` | SMTP.GOOGLE.COM | Google Workspace 邮件 | **保留，勿动**（info@klearvoy.com） |
| — | **95.179.251.153** | 本服务器（Vultr） | 记录中**尚无**，但服务器已实测就绪：HTTP 200 / SSH 22 通（2026-09） |

### 14.2 切换前置条件（顺序不可乱）

```text
□ 1) 服务器已部署并验收：http://95.179.251.153 返回 200 —— ✅ 已实测通过（2026-09）
□ 2) 公网 80/443 已放行：Vultr 组「已附加到实例且含 80/443」+ ufw 放行 —— 待你确认（§9.2）
□ 3) 本机可登录 Namecheap 面板（ap.www.namecheap.com）—— ✅
```

> certbot 签发证书时 Let's Encrypt 要从**公网访问你的 80 端口**。如果 Vultr 防火墙组还没附加（你现在就是“组已建但未附加”状态），站外 http 也打不开 —— **切域名前先按 §9.2 把组附加并放行 22/80/443**，否则会误判成域名/DNS 问题。

### 14.3 Namecheap 面板操作（ap.www.namecheap.com → Advanced DNS）

面板入口就是你现在打开的页面：**登录 `ap.www.namecheap.com` → Domains → Domain List → 找到 `klearvoy.com` → 右侧 Manage（或点进 Details）→ Advanced DNS 标签 → Host Records 区**。
每行字段为 `Type / Host / Value / TTL`，行尾 Actions 可删除，列表下方 **Add New Record** 添加；本域名用 Namecheap BasicDNS（NS = dns1/dns2.registrar-servers.com，已实测），**无需改域名服务器/NS**，只改 Host Records。

**步骤（按顺序执行，每行改完点 ✓ 保存）：**

1. **先降 TTL**：把现有各记录 TTL 从 `Automatic` 改成最低档（下拉 `5 min`，若有 `1 min` 更好）→ ✓。等约 10 分钟再做第 2~5 步，让旧值先被全球缓存刷新。
2. **删 GitHub Pages（3 条）**：`Type=A Record, Host=@, Value=185.199.109.153` / `185.199.110.153` / `185.199.111.153`，逐条 Actions → Remove。
3. **加主域 A**：Add New Record → `Type: A Record | Host: @ | Value: 95.179.251.153 | TTL: 5 min` → ✓。
4. **改 www**：Remove 掉 `CNAME www → klearvoy-cdn.b-cdn.net`；再 Add New Record → `Type: CNAME Record | Host: www | Value: klearvoy.com.`（**结尾带点**）→ ✓。（也可用 `Type: A Record | Host: www | Value: 95.179.251.153`，二选一，效果相同。）
5. **cdn 与 MX 不动**：`CNAME cdn → klearvoy-cdn.b-cdn.net` 本期保留（确认 Bunny 无用后再删）；`MX @ → SMTP.GOOGLE.COM` 是邮箱记录，永不改动。

**最终目标状态（Host Records 应只剩这几行）：**

| Type | Host | Value | TTL | 说明 |
|---|---|---|---|---|
| A Record | @ | 95.179.251.153 | 5 min | 主站（替换原 3 条 GitHub Pages A） |
| CNAME Record | www | klearvoy.com. | 5 min | 或 A www → 95.179.251.153 |
| CNAME Record | cdn | klearvoy-cdn.b-cdn.net | 保留 | 确认无用后再删 |
| MX Record | @ | SMTP.GOOGLE.COM | 保留 | 邮箱，勿动 |

改完等 TTL + 传播（通常 <30 分钟，最坏 2 小时），再进 §14.4。

### 14.4 服务器收尾：server_name + HTTPS

```bash
# 1) 安装 certbot（Ubuntu 自带 python3-certbot-nginx）
apt install -y certbot python3-certbot-nginx

# 2) 把 Nginx 配置里的 server_name 从 IP 改为域名
sed -i 's/server_name 95.179.251.153 _;/server_name klearvoy.com www.klearvoy.com;/' /etc/nginx/conf.d/klearvoy.conf
grep server_name /etc/nginx/conf.d/klearvoy.conf
nginx -t && systemctl reload nginx

# 3) 确认 DNS 已生效（期望两行都解析到 95.179.251.153；仍是旧 IP → 等传播或回 §14.3 核对记录，勿强行签证书）
getent hosts klearvoy.com www.klearvoy.com

# 4) 签发证书（certbot 自动改写 Nginx：加 443、80→443 跳转）
certbot --nginx -d klearvoy.com -d www.klearvoy.com

# 5) 验证自动续期（certbot 已内置 systemd timer）
certbot renew --dry-run
systemctl list-timers | grep certbot
```

### 14.5 切换后验证

> 以下在服务器 SSH 会话执行；域名解析是公网的，**本机 PowerShell 同样可测**——把 `curl` 换成 `curl.exe -sI`（`curl.exe -sI https://www.klearvoy.com`）。

```bash
# DNS
getent hosts klearvoy.com www.klearvoy.com     # 都应含 95.179.251.153
# HTTPS
curl -I https://www.klearvoy.com | head -5      # 200
curl -I https://klearvoy.com  | head -5         # 200（或 301 → www）
curl -I http://klearvoy.com  | head -3          # 301 跳 https
# API 走通（同域代理）
curl -s https://www.klearvoy.com/api/public/settings | head -c 200 ; echo
```

浏览器再验一遍：DevTools → Network 里所有 `/api/*` 为相对路径；`http://klearvoy.com` 自动跳 `https`；邮箱/后台登录正常。全球 DNS 传播一般几分钟到 2 小时（TTL 60 秒时通常很快）。

> 说明：代码中 `robots.ts` / `sitemap.ts` / `layout.tsx` 的兜底主域是 `https://www.klearvoy.com`，因此 **www 必须可达**。本期 apex 与 www 同时可访问即可；若以后想统一主域做 SEO，可再加 apex → www 的 301（另立小任务，不影响本期上线）。

### 14.6 失败回滚卡（切换后 30–60 分钟仍打不开时）

**按顺序排查（每步都有对应章节）：**

1. DNS 是否已生效：服务器 `getent hosts klearvoy.com www.klearvoy.com`；本机 PowerShell `Resolve-DnsName www.klearvoy.com`。仍是旧 IP → 等传播，或回 §14.3 核对记录（Host/Value 是否拼错、有没有点 ✓ 保存）。
2. Vultr 防火墙组是否**已附加到实例且含 80/443**（§9.2）——组没附加时公网 80/443 全丢，是最容易漏的一条。
3. 主机侧：`systemctl status nginx`、`nginx -t`、`ufw status`（§9.1）。
4. certbot 失败日志：`/var/log/letsencrypt/letsencrypt.log`——常见原因是“80 从公网不可达”或“域名还没解析到本机”。

**回滚动作（约 5 分钟恢复原状）**：Advanced DNS 里删除 §14.3 第 3、4 步新增的记录，恢复 3 条 GitHub Pages A（185.199.109/110/111.153）与 `CNAME www → klearvoy-cdn.b-cdn.net`；MX/cdn 保持不动，等 TTL 生效即回到切换前状态（域名恢复 404/原样，服务器不受影响）。

### 14.7 旧缓存残留的彻底处理与长期 DNS 维护

> 背景：切换前 `www` 长期指向 Bunny（CNAME → klearvoy-cdn.b-cdn.net），全球各 DNS 解析器都缓存了旧答案。改回后**服务器与公共 DNS 立即正确**，但“仍打不开 / 仍见 Bunny 错误页”是本地/中间缓存在过期前继续返回旧地址，属一次性迁移成本，按下面三层处理即可根除。

**① 自己的电脑 / 手机（立即生效）**

```powershell
ipconfig /flushdns                    # Windows 清 DNS 缓存
```

- 浏览器：无痕窗口访问 `https://www.klearvoy.com`；Chrome 可用 `chrome://net-internals/#dns` → Clear host cache。
- 路由器也缓存 DNS：重启路由器，或把电脑/路由器 DNS 改为 `8.8.8.8`（Google）或 `1.1.1.1`（Cloudflare）后长期使用。
- 验证解析最终落到服务器：`Resolve-DnsName www.klearvoy.com`（应见 95.179.251.153，不再出现 b-cdn/143.244.\*）。

**② 域名侧收尾（一次性，防止再犯）**

1. Namecheap → Advanced DNS：把 `A @` 与 `CNAME www` 的 TTL 设为**最低档**（1 min / 5 min）——今后任何改动 1~5 分钟全球生效，不再出现“改了半小时还访问旧地址”。
2. 确认目标状态只剩：`A @ → 95.179.251.153`、`CNAME www → klearvoy.com.`（+ MX 保留）。
3. **清理 Bunny 残留**：确认站点图片/文件没有任何 `cdn.klearvoy.com` 引用（代码已核对：图片 URL 全部是 OSS 绝对地址，无引用）后，删除 `CNAME cdn → klearvoy-cdn.b-cdn.net`，并到 BunnyCDN 后台删除/停用 `klearvoy-cdn` pull zone——彻底杜绝任何旧缓存/子域再打出 Bunny “Domain suspended” 错误页。

**③ 公共 DNS 缓存（无法强推，只能等，约 ≤48 小时归零）**

- 用全球多地点工具核查是否已一致：`https://dnschecker.org` 或 `https://www.whatsmydns.net` 查 `www.klearvoy.com`——绝大多数地区应已显示 95.179.251.153。
- 期间若有同事/客户反馈打不开或见 Bunny 页：让其刷新 DNS（手机切 4G/5G 最直接），或在 `whatsmydns` 确认该地区已生效后让 TA 强刷。
- 旧缓存的寿命由**改动前记录的 TTL** 决定；Namecheap 旧值若为 Automatic（可能数小时），最迟 48 小时内全部过期，之后不会再复发。

**长期规则（写入团队约定）**：任何 DNS 变更一律“**先降 TTL 到最低 → 等一个旧 TTL 周期 → 再改 → 验证 → 隔天复查**”。只要 TTL 长期保持低值，这类“切了还访问旧站”的问题就不会再出现。

---

*本手顺依据项目实际代码核对：`application-prod.yml` 强读 `OSS_*/DB_*/JWT_SECRET`、`AliOssUtil` 无 OSS 时降级 mock、前端 26 个页面全部 `'use client'` + 相对路径 API、schema 11 张表、jar 55MB、Next 16.2.4（Node ≥ 20.9）。如与某次代码变更冲突，以代码为准并回改本文件。*

*更新记录：2026-09 · 由阿里云/RHEL 版改写为 Ubuntu 26.04 Vultr 版；增补 Vultr 防火墙组完整配置（§9.2）、域名切换操作卡与回滚卡（§14，含 ap.www.namecheap.com 面板点击路径）、Windows PowerShell `curl.exe` 写法说明（文件头约定 ④、§9.2.3、§10.2、§14.5）。*
