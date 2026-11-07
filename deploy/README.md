# deploy/ — 部署配置模板与上线脚本

> 部署的完整操作手顺在 [docs/handbook/部署手顺.md](../docs/handbook/部署手顺.md)（唯一手顺）；本目录放
> **可执行配置模板 + 上线脚本**，两者通过本 README 互为索引。`<SERVER_IP>`/`<SSH_USER>` 等占位符
> 的实际值见本机运维记录，勿写回真实值（OP-28/OP-43）。
>
> **日常上线用脚本，不用手顺。** 手顺讲原理与排查，脚本负责把"照着做"变成"跑一次，且错了能退回去"。
> 两者的关系是「原理 ↔ 可执行」：脚本的每个步骤在手顺里都能找到对应的解释，脚本头部注释会指回章节。
>
> **发 main `4eba461`（2026-11-07）**：命令仍是 `release.ps1 plan` → `deploy` → `verify`。这一版的版本号、迁移（含 `V24` 可能要 `-AllowDestructive`、`V26` 只建 `email_outbox`）和现网 `MAIL_*` 写在[《部署手顺》§0.7](../docs/handbook/部署手顺.md)。邮件默认关闭；只把 `MAIL_ENABLED` 设成 `true` 而不给 `MAIL_HOST` / `MAIL_FROM`，后端起不来。

## 先看这张表：该跑哪个

同一件事（装 JDK/Node/Nginx/MySQL、建 swap、配 systemd、配 nginx、加固 SSH）有三份实现，
**谁权威按这张表**：

| 场景 | 跑什么 | 状态 |
|---|---|---|
| 日常上线（每次） | 本地 `./deploy/release.ps1 deploy`，服务器侧 `release.sh deploy` | 维护中 |
| 重建机器 / 首次部署 | 服务器上 `release.sh init` | 维护中。它与 `release.sh` 共享变量，`deploy/tests/release-lib.test.sh` 能单测 |
| 首次安全加固（A2） | `deploy/harden-server.sh` | **冻结（仅重建时照做；止血批例外）**。加固本身 2026-10-05 已完成、**不重跑**；但**判据逻辑**在 2026-10-27 的止血批里被改过（`check` 判定进返回码、目标态改 5 键派生、回滚由 `rm` 改 `mv`）⇒ 它既不是「维护中」也不是「不再维护」，是**第三种状态**。**只归档不删除**——删了会缺 SSH 加固那一步。⚠️ `check` 是**单向门禁**：只证明「不达标」，不证明「达标」（覆盖范围见文末「已知缺陷」） |
| 审计 SSH `Match` 块 / 认证面 | `deploy/audit/ssh-match-scan.sh` | **维护中**，由 `deploy/tests/ssh-match-scan.test.sh` 守着。**只读**，生产上直接跑 |
| 想看步骤与原理 | [部署手顺](../docs/handbook/部署手顺.md) §1~§4 | 系统初始化的**唯一人读版本** |

一句话：**跑用 `init`，读用手顺，`harden-server.sh` 只留作参考。** 重建类脚本都不新增功能（**审计类的 `deploy/audit/ssh-match-scan.sh` 不在此列**：只读、维护中、有单测与 CI）——
一年重建一次机器的操作序列，维护第二遍就是纯亏损（`cmd_init` 与 nginx 模板的关系已经要靠
`scripts/check-nginx-template.mjs` 来守，正是「同一份配置写两遍」的派生成本）。

## 上线脚本

两个脚本，职责**有意分离**，别合并：

| 脚本 | 跑在哪 | 职责 | 为什么必须分开 |
|---|---|---|---|
| `release.ps1` | 本地（Windows） | 门禁 → 构建 → 上传 → 编排 | `next build` 需要 >1GB 内存，服务器只有 1GB，**构建只能在本地做** |
| `release.sh` | 服务器（root） | 备份 → 换入 → 重启 → 核验 → 失败自动回滚 | 它可单独重跑 —— 线上出事时手边总有一个能跑的东西 |

### `release.ps1` 已冻结：不加功能，只修 bug

**新能力一律加到 `release.sh`，不要加到 `.ps1`。** 理由不是「bash 更好」，是**税**：
`release.ps1` 只能在 Windows + PowerShell 5.1 上跑，它周围那四条静态守卫
（`check-ps-native-output` / `check-ps-mandatory-params` / `check-script-encoding` / 构建前
`NEXT_PUBLIC_*` 优先级探针）**全部是为这门语言补的**，不是为业务正确性补的——每一条都对应
一次真实事故。守卫本身质量很高，但它们的存在本身就是账单：换台机器、换个人，就得重建整套约束。

冻结 = **不再付增量**：不加 `.ps1` 里的功能，也就不需要再写新的 PS 守卫。存量一行不动
（降级为周跑会让「动了 `release.ps1` 的那个 PR」失去必过信号，而四个零依赖脚本每跑不到 2 秒，
省不出时间）。

「构建只能在本地做」（服务器 1GB 内存跑不动 `next build`）这个前提没变，所以 `.ps1` 不删。
真要迁移到 bash，成本不在脚本本身，而在逐条搬 `Build-Backend` 的三道断言（`BOOT-INF/` 存在、
迁移脚本在 jar 内、`.env` 优先级）—— 漏一条就是净损失，别只搬「能构建成功」。

### 日常用法

```powershell
cp deploy/local.env.example deploy/local.env     # 填服务器地址与私钥（一次性）
cp deploy/env.prod.example  deploy/env.prod      # 填生产密钥（一次性，首次部署用）

./deploy/release.ps1 plan     # 只读预检：这次会上线哪些迁移、有没有破坏性
./deploy/release.ps1 deploy   # 一键上线
./deploy/release.ps1 verify   # 上线后核验
./deploy/release.ps1 rollback # 出问题回滚
```

服务器侧也可单独用（`release.ps1` 每次会把它上传，保证跑的是仓库里这一版）：

```bash
/opt/klearvoy/release.sh plan      # 只读预检
/opt/klearvoy/release.sh deploy    # 上线
/opt/klearvoy/release.sh status    # 状态速查
```

### 有意保留的保守行为（别为了"跑通"改掉）

1. **换 jar 前强制备份数据库。** V8~V11 是破坏性迁移（`DROP COLUMN`），而 MySQL 的 DDL 隐式提交、
   无法整体回滚 —— 没备份就换 jar 等于把回滚这条路自己堵死。
2. **破坏性迁移默认拒绝**，须显式 `-AllowDestructive` / `--allow-destructive`。
   判定分两种口径：**带数据的库**出现真 `DROP`/`TRUNCATE`/`DELETE` 即拦；**空库首装**只提示不拦
   （否则 V1 的 `DROP TABLE IF EXISTS` 幂等建表会把首装挡死）。判不出来一律拒绝（fail-closed）。
   判定前**先剥掉注释行** —— V2/V3/V5/V6 的 `DROP` 全写在回滚说明里，不剥就是假警报。
   `DELETE` 同样算破坏性——**数据删除与结构破坏一样不可回滚**（`V21` 清历史测试产品即属此类，
   此前只认 DDL 故不被拦）；外键子句里的 `ON DELETE CASCADE / SET NULL` **不算**（它不删任何数据）。
3. **原子换入**：jar 与 `.next` 都走"旧的 `mv` 走、新的 `mv` 进来"，不原地覆盖
   （原地覆盖正在运行的 jar 会让 scp 写坏文件）。
4. **健康门禁失败自动回滚** jar / `.next`；**数据库不自动回滚**（自动灌 dump 会覆盖线上新数据，
   比不回滚更危险），只打印回滚命令。
5. **不打印密钥**：库口令只经 `MYSQL_PWD` 环境变量传入，不落命令行、不进日志。

### 本地构建的两道防线（`release.ps1`）

前端 `NEXT_PUBLIC_*` 是**构建期**烘进客户端 bundle 的，配错不会报错、只会线上全挂。所以：

- **构建前**：按 Next.js 的**真实优先级**（`.env.production.local` > `.env.local` >
  `.env.production` > `.env`）算出 `NEXT_PUBLIC_API_URL` 的生效值。这个顺序反直觉 ——
  `.env.local` 会压过 `.env.production`，所以只把 `.env.production` 置空**不够**，
  必须让 `.env.production.local` 显式置空。
- **构建后**：扫一遍 `.next`，出现 `localhost:<port>` 就**构建失败**并点名文件。

### ⚠️ `release.ps1` 必须存为 UTF-8 with BOM

Windows PowerShell 5.1 在没有 BOM 时按 **ANSI（中文机器上是 GBK）** 读 `.ps1`。
中文注释被误码后会把**下一行代码吞进注释**，于是脚本报出一堆莫名其妙的语法错
（例如"函数参数列表中缺少 )"），而文件本身看起来完全正常。

改完这个文件请复核头三字节是 `EF BB BF`：

```powershell
$b = [System.IO.File]::ReadAllBytes('deploy/release.ps1'); "$($b[0].ToString('X2'))$($b[1].ToString('X2'))$($b[2].ToString('X2'))"
```


## nginx/klearvoy.conf

Nginx 站点配置的**唯一事实源**。含 **80 段**（ACME 校验 + 301 跳 HTTPS）与 **443 段**
（TLS + 安全响应头）。《部署手顺》§8 已改为**引用本文件**、不再内嵌副本——此前两处各一份，
改一处漏一处就会让"服务器上跑的"与"仓库里写的"长期不一致。

⚠️ **证书与配置有先后依赖**：443 段引用了证书文件，证书不存在时 `nginx -t` 会直接失败。
完整顺序与全新服务器的引导步骤见文件头部说明与《部署手顺》§8.1。
**签发用 `certbot certonly --webroot`，不要用 `certbot --nginx`**——后者会改写本文件、
与模板里已有的 443 段重复，且改写结果只活在服务器上（与 OP-43「部署真相入仓」相悖）。

**安全响应头（OP-98）**：HSTS / X-Content-Type-Options / X-Frame-Options / Referrer-Policy /
Permissions-Policy。**没有 CSP，是有意的**：原先那行 Report-Only 不阻断、无 report-uri、又放行
`'unsafe-inline'`，对 XSS 零防护力，却会让安全扫描记成「已配置」。补齐要连带做 report 端点 +
nonce（Next.js 的 `headers()` 可注入），单独做一半只会再造一次假信号。
⚠️ nginx 语义坑：location 里出现任何 `add_header` 就会清空继承来的头——`/_next/static/` 属这种情况，
模板内有说明，属有意为之。

红线：勿删 `/api/` 的 `X-Real-IP`（限流/审计取真实 IP）与 `X-Request-Id`（全链路串联）。

### 探活（OP-19）

| 路径 | 上游 | 判据 |
|---|---|---|
| `/healthz` | `/api/public/health` | liveness：进程活着即 200 |
| `/readyz` | `/api/public/health/readiness` | readiness：探 DB 连通，只回聚合 `status`；**DB 不可用返回 503**。依赖明细（db/oss）改走 ADMIN 端点 `/api/admin/health/readiness`（不在 Nginx 公开面，需鉴权） |

两个都是 `location =` 精确匹配。**不要改成前缀匹配**：`location /` 会把任何路径都代理到
Next.js，`/healthz` 会拿到 404 —— 那时探针就变成"永远失败"或（如果监控只判 `status < 500`）
"永远健康"，两种都是假的。

**为什么不引入 actuator**（OP-19 的决策）：现有两个端点已覆盖 liveness + readiness，
`pom.xml` 零新增依赖；actuator 的增量价值在指标面（metrics/threaddump/…），而它默认暴露的
端点面比这两个宽得多，需要额外的 ADMIN 门禁与 prod 收敛。**要做就单独一批做**，
和 `/api/v1` 前缀一起定（两者都会动暴露面，分开做等于把同一件事验证两遍）。
`/api/v1` 同理暂不做：现在所有调用方（前端、sitemap、外链、后台）都指向 `/api/…`，
加前缀是破坏性变更，收益（版本演进空间）目前用不上。

### 多实例前提（OP-20）

**本配置假设「一个后端实例 + 一个 Nginx」。** 后端限流状态在进程内存里
（`PublicRateLimitFilter` 的桶 + `IpRateLimiter` 的登录计数），扩到多实例前必须先：

1. 把限流状态搬到 Redis，或改用 Nginx 的 `limit_req` 做边缘限流；
2. 确认 `X-Real-IP` 仍由 Nginx **强制覆盖**（当前是 `$remote_addr`，正确）。
   一旦改成透传 `$http_x_real_ip`，客户端自带该头即可伪造来源 IP 绕过限流。

`X-Forwarded-For` 用的是 `$proxy_add_x_forwarded_for`（**追加**而非覆盖），后端只把它当
`X-Real-IP` 缺失时的兜底——它本身可被客户端伪造，不能单独当可信来源。

## systemd/klearvoy-backend.service

后端 systemd 单元。2026-09-14（OP-43）做了两处与现网的**偏差修正**，模板与现网不再一致：

| 项 | 模板（新） | 现网 | 说明 |
|---|---|---|---|
| `User=` | `klearvoy`（专用低权用户） | `root` | 下次部署时先 `useradd -r -s /usr/sbin/nologin klearvoy` + `chown -R klearvoy /opt/klearvoy`，再替换 unit 并 `systemctl daemon-reload` |
| `Restart=` | `on-failure` | `always` | 与 CODE_WIKI §9.2.7 的建议一致；`always` 会把人工 `stop` 也拉起来 |

若暂不迁移低权用户，把模板的 `User=klearvoy` 改回 `root` 即可，其余照用。

### 用 `harden-server.sh` 消除这两处偏差（A2）

上面偏差表里的"下次部署时手工做"，已脚本化为 `deploy/harden-server.sh`（**幂等**，可重复跑）：

```bash
# 在服务器上以 root 执行
deploy/harden-server.sh check   --dry-run     # 只读体检：谁在跑 / SSH 现状 / 防火墙
deploy/harden-server.sh harden  --dry-run     # 预览将要做的改动
deploy/harden-server.sh harden                # 真正执行（每步都要 y 确认）
```

它做四件事（可用 `--only user,systemd,ssh,firewall` 只做其中几项）：

| 项 | 做什么 | 幂等判据 |
|---|---|---|
| `user` | `useradd -r -s /usr/sbin/nologin klearvoy` + `chown -R klearvoy:klearvoy /opt/klearvoy` | `id -u klearvoy` 已存在则跳过 |
| `systemd` | 用仓库模板替换 `klearvoy-backend.service` + `daemon-reload` + `restart` + **核验 MainPID 属主确实是 klearvoy** + readiness | 现网单元与模板逐字节一致则跳过 |
| `ssh` | 写 `sshd_config.d/01-klearvoy-hardening.conf`（**2026-10-28 起为密码+密钥双开**：`PasswordAuthentication yes` / `KbdInteractiveAuthentication yes` / `PermitRootLogin yes` / `PubkeyAuthentication yes` / `PermitEmptyPasswords no`）→ `sshd -t` 校验 → **逐键判定生效值** → `reload`，并删掉历史 `99-` 前缀文件。判定键集由 `dropin_expect()` **从 drop-in 内容派生**（5 项），不手抄 | drop-in 内容一致则跳过 |
| `firewall` | **只核对 + 提示**（Vultr 组在云边缘，服务器内读不到）；加 `--public-ip <IP>` 时尽力探测 8080/3000 的对外可达性 | 只读 |

**安全设计（别为"跑通"删掉）**：

1. **SSH 项前先证明密钥能用** —— `/root/.ssh/authorized_keys` 里找不到可用公钥时**拒绝执行**
   （除非显式 `--allow-ssh-without-key`）。2026-10-28 起目标态是「密码 + 密钥双开」，所以缺钥匙
   **不再等于锁死**（口令还能进）；但钥匙是「口令被改错 / 遗忘」时唯一的兜底入口——2026-10-28
   那次忘掉口令就是靠它把口令换回来的，故仍要求必须有钥匙。
   ⚠️ **drop-in 前缀必须是 `01-`，不能用 `99-`**（2026-09-28 真机踩坑）：OpenSSH 的规则是
   「**第一个出现的值获胜**」，drop-in 之间按**文件名字典序**加载；Ubuntu 云镜像自带的
   `50-cloud-init.conf` 里设了 `PasswordAuthentication yes`，`99-*` 排在它**之后** → 静默失效
   （`sshd -T` 仍显示 `passwordauthentication yes`，而 `permitrootlogin` 因云镜像没设它而成功，
   这个"成功"极具迷惑性）。脚本现在写完会**判定**生效值并在不达标时返回非零，不再只打印。
2. **改 sshd 只 `reload`、不 `restart`**，脚本自身不做任何 `kill`；`sshd -t` 失败会自动删掉刚写的 drop-in。
3. **所有被改文件先备份**到 `/root/klearvoy-harden-backup/<时间戳>/`，末尾打印逐条回滚命令。
4. `--dry-run` 全程只打印不动手；替换 unit / 写 sshd 配置这类动作都要显式 `y` 确认。

⚠️ **真机依赖**：`useradd` / `chown` / `systemctl` / `sshd` / `ufw` / `nc` 这几行**只能在真机跑**，
CI 覆盖不到——CI 只跑 `bash -n` + `shellcheck -S warning` + `tests/harden-server-lib.test.sh` 的纯逻辑单测。

## 已知缺陷（**明确不在本批修，单开一项**）

`harden-server.sh` 已标「一次性、不再维护」，下列问题是**既有的**，2026-10-27 复核时确认存在但
**刻意不动**（本批只修了与「判据宽度」直接相关的那一处，理由见《部署手顺》修订记录 v2.13）：

| 位置 | 问题 | 为什么本批不修 |
|---|---|---|
| `check_ssh_key_present()` | 只认行首是 `ssh-`/`ecdsa-`/`sk-` 的行 ⇒ **带 options 的钥匙**（`from=`/`command=`）与 `cert-authority` 行一律漏算 ⇒ 真机误 `die` | 修它会改变「拒绝执行」的触发面，需单独验证 |
| `do_firewall()` | 恒 `return 0` 且无断言 ⇒ `harden --only firewall` 永远成功；Vultr 组在云边缘，服务器内**不可观测** | 它本质不可判定，做成门禁会变假绿；已在 `check` 的覆盖范围声明里写明「不覆盖」 |
| `cmd_check` 的 readiness | `systemd` 项的 readiness 检查 `curl` 失败也 `return 0` | 与 SSH 面无关 |
| `check_ssh_key_present` 的 `--allow-ssh-without-key` | 该逃生门把方向推向 **fail-open** | 改默认值属行为变更，需单独评估 |

🔴 **本表没有自动守卫**：复核需要逐条人工判定（例如「`do_firewall` 正文里没有任何命令能失败」这条写不成一行 grep）。**别把「已登记」读成「已守住」。**
（曾考虑给每行加「复核命令」列 —— 不做：命令写在表里没人跑，只是把「凭记忆判条目」换成「凭记忆写命令」，反而生产假验证。要做得对，得再加一条解析并执行该列的守卫，属下一批。）

**若下一批要做「复核命令」列，规格已定，下列各条缺一不可**（先记下来，免得重新推一遍）：

| # | 要求 | 为什么 |
|---|---|---|
| 1 | 命令以 `{file}` 为占位符，模板内**不得出现路径字面量**（`deploy/`、`.sh`、`/etc/`） | 否则无法对 fixture 跑，「变异验红」无从做起；且这条本身可机械断言 |
| 2 | 每行既跑真文件、也跑**注入了该缺陷的 fixture**，断言命令转红 | 本仓 12 个守卫都是 `--self-test &&` 双跑 |
| 3 | **防空转**：任何「计数相等」型断言必须配 `≥ 1` | 否则 `count(return) == count(return 0)` 在两者都为 0 时恒成立 |
| 4 | 值域**四值**：`机械：<模板>` / `人工：<理由>` / `未判` / 空白（违规） | 只判「空白=违规」时，「人工还没判」没有取值可用，会被迫填一个假的机械命令 |
| 5 | **行为断言优先**：能 `source` + 调函数断言返回码的，不许写语法判据 | `恒返回 0` / `吞掉错误` 这类是**执行**属性，语法判据只能判单向；本仓测试框架已支持 source + 清 trap |

**`do_firewall` 恒返回 0：用行为断言双向判，别用语法判据**（2026-10-27 两次修正后的定稿）：

```bash
# source 之后必须清掉 set -Eeuo pipefail 与 ERR/EXIT trap，否则"故意返回非零"会被 trap 打死
source deploy/harden-server.sh >/dev/null 2>&1
set +eu; set +o pipefail; trap - ERR; trap - EXIT
PUBLIC_IP=""
do_firewall >/dev/null 2>&1
# 期望 0；将来若给它加了真断言（ufw 未启 / 探测失败即返回非 0），本用例应随之转红。
```

⚠️ **这段目前没有任何守卫在跑它**：`grep -n do_firewall deploy/tests/harden-server-lib.test.sh`
零命中 ⇒ 它是「**写好了但没接线**」的示例，不是「已守住」。接线与「复核命令」列同批做。

另记一条实测边界（2026-10-27）：`do_firewall` **不清 trap 也返回 0** —— 因为它体内每条命令都
`|| true` 或在 `if` 里，`set -e` 打不到它。**别据此省掉清 trap**：这只说明*这一条*不触发。
任何体内出现裸命令 / 裸 `grep` / 裸 `test` 的被测函数，不清 trap 就会**假红**——
而假红会被下一个读日志的人当成「用例本身有缺陷」，去改用例。

**演进过程记在这里，因为它本身就是一条教训**：
- 第一版写「末语句必须是顶格 `return 0`」—— **误报源**。实测 `f1(){ if false; then return 0; fi; }`
  （末语句 `fi`）、`f4(){ if true; then return 0; fi; }`、`f5(){ case 1 in 1) return 0;; esac; }`
  （末语句 `esac`）都恒返回 0，会被判红。
- 第二版退成「单向」：命中 `return 非0` / `die` / `exit` ⇒ 确定不是恒返回 0；未命中 ⇒ 未判。
  这一版**没错但不该是终点** —— 它把「语法判据判不了」误当成了「性质本身判不了」。
- 定稿：`恒返回 0` 是**执行**属性，而本仓的测试框架本来就能 source 脚本并清 trap
  （`harden-server-lib.test.sh` 就是这么做的）⇒ **直接调它、断言返回码**，双向都成立。

🔴 **纪律：先问"能不能写行为断言"，再退到语法判据。** 真退到语法判据时，值里必须标
`单向：<命令>`（不许写成功路径）—— 否则「没命中」会被读成「已确认」。

⚠️ 本表每一条都在 2026-10-27 对着源码核过（`SystemMainPID` 这类**不存在**的缺陷曾被误登记、已删）。
转述别人的结论前先 `grep` 一遍 —— 一张混了假条目的缺陷表，会让真条目也失去可信度。

**这几项的共同点**：都不是「安全面开着」而是「命令报了不该报的结论」。修它们的正确方式是
**单开一批 + 各自配一条行为化用例**，而不是在止血批里顺手改——顺手改最容易把「已知会误报」
变成「已知会误报、且没人记得为什么」。
