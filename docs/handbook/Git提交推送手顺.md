# Klearvoy Git 提交与推送手顺（2026-10-05 更新）

> **适用环境**：Windows + PowerShell + GitHub HTTPS 远程
> **仓库**：`https://github.com/Perspera/klearvoy-main.git`
> **主分支**：`main`（日常开发直接在 main 上提交）
>
> 本文解决两类问题：① 不知道正确的提交/推送步骤；② 终端出现"红色报错"误以为推送失败。

---

## 〇、最重要的一条：红字 ≠ 失败

在 PowerShell / IDE 终端里，**git 的正常进度信息是走 stderr 输出的**，PowerShell 会把 stderr 渲染成红色文字（`NativeCommandError`）。例如推送成功时你会看到：

```
git : To https://github.com/Perspera/klearvoy-main.git
    + CategoryInfo : NotSpecified: (To https://gith...:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
       28141ce..7b6ab6f  main -> main
```

**这不是错误。** 判断成败只看两个标志：

1. 命令退出码为 0（命令最后一行没有真正的 `fatal:` / `error:`）
2. 输出中出现 `xxxxxxx..xxxxxxx  main -> main`
3. 推送后 `git status -sb` 显示 `## main...origin/main`（后面**没有** ahead / behind）

只有出现 `fatal:` 开头的行才是真失败，对照本文第五节处理。

---

## 一、环境前提（一次性确认，异常时复查）

在仓库根目录 `d:\个人项目\klearvoy-main` 打开 PowerShell：

```powershell
# 1. 远程地址必须是本仓库
git remote -v
# 期望输出：
# origin  https://github.com/Perspera/klearvoy-main.git (fetch)
# origin  https://github.com/Perspera/klearvoy-main.git (push)

# 2. 凭据助手（Windows 上应为 manager，首次推送会弹浏览器授权 GitHub）
git config --get credential.helper
# 期望输出：manager

# 3. 提交人信息（已配置；若为空需设置）
git config user.name    # Perspera
git config user.email   # <redacted>@qq.com

# 4. 网络连通性测试（能拉取说明网络+凭据全部正常）
git fetch origin
```

> ⚠️ **若上面第 4 步 `git fetch origin` 报 `Failed to connect to github.com port 443` 或 `Recv failure: Connection was reset`**：先别怀疑凭据。本机直连 GitHub 的 HTTPS 443 长期不通（2026-09-11、2026-10-05 两次实测均如此）。**2026-10-05 起首选方案是走本机 Clash Verge 代理**（端口 7897，见第五节「推送失败分层诊断流程」）；SSH 通道为备用（见第五节「HTTPS 不通时改用 SSH 推送」）。这两种情况反复重试裸 HTTPS 都不会恢复。

> ✅ **本地分支现状（2026-09-11 确认）**：当前在 `* main`；误建的本地分支 `maste` 已删除（它是 `main` 的祖先，删除无提交丢失）。
> 另有 3 个**本地备份分支**：`backup/pre-msg-rewrite`、`backup/pre-msg-rewrite-2`、`backup/pre-msg-rewrite-cases`——只是历史存档，**不要推送到远端、也不要在它们上面提交**（远端只有 `main`）。提交前仍建议用 `git branch` 确认 `*` 号在 `main` 上。

---

## 二、日常提交 + 推送标准流程（每次照做）

### 第 1 步：看状态

```powershell
git status
```

- `On branch main` —— 分支正确
- `nothing to commit, working tree clean` —— **没有改动，不需要提交**，直接跳到第 4 步推送已有提交
- 有红色/绿色文件列表 —— 有改动，继续第 2 步

### 第 2 步：暂存改动

```powershell
git add -A
```

> `.env.local`（含 `localhost:8080` 的本地开发配置）已被 `.gitignore` 忽略，不会被提交，无需担心。

### 第 3 步：提交（中文 conventional commit）

```powershell
git commit -m "fix(web): 产品页缓存不刷新 → 请求显式声明 no-store"
```

提交信息格式：`类型(范围): 中文描述`，类型对照：

| 类型 | 用途 | 示例 |
|---|---|---|
| `feat` | 新功能 | `feat(backend): 新增联系表单导出接口` |
| `fix` | 修 Bug | `fix(web): 修复导出按钮地址硬编码` |
| `refactor` | 重构（不改行为） | `refactor(web): 统一 API 请求入口` |
| `docs` | 文档 | `docs: 四份部署文档合并为唯一《部署手顺》` |
| `build` | 构建/依赖/配置 | `build(backend): 配置 maven 编译插件` |
| `config` | 配置调整 | `config(backend): 关闭 JPA SQL 打印` |
| `chore` | 杂项 | `chore: 移除无用文件` |

范围（括号内）常用：`web`（前端）、`backend`（后端）、`docs`、`config`，也可省略。

#### 本仓实际在用的写法（**照抄这套，上面是简化示例**）

> ⚠️ 2026-09-22 曾因为"只写了 `type(scope): 中文描述`、没写箭头句式与正文规范"，一口气重写 20 笔
> 提交信息。以下口径按**历史实况**补全——判据是"下一笔照着手顺写出来，能不能和历史对上"。

- **标题**：`type(scope): 改前 → 改后`。箭头句式是代码类提交（`fix` / `feat` / `refactor` / `style` /
  `test`）的默认形态——它逼你把"改前哪里不对"和"改后变成什么"都写清楚，别只写"修复了 X 问题"。
  `chore(memory)` / `docs(artifacts)` 这类用"简述：细节"的冒号句式即可。
- **标题里不出现**优先级标签、批次号、`OP-nn` 编号——编号写进正文末行。
- **判 `type` 看主改动落在哪类**：生产真缺陷 = `fix`（**即使同时补了守卫**）；纯加 / 改守卫 = `test`；
  散落实现收敛 = `refactor`；只改样式 = `style`；改文案含 i18n = `feat(i18n)`；改 `docs/` /
  `CODE_WIKI.md` / 跟踪表 = `docs:`（不带 scope）；改记忆 = `chore(memory)`；改交付报告 =
  `docs(artifacts)`。
- **正文**：代码类与 `docs`（维基 / 跟踪表）用三段 `问题` / `改动` / `验证`，每段用 `-` 要点展开；
  `chore(memory)` 与 `docs(artifacts)` 用 `-` 要点即可，末行写"无代码改动。"。`验证` 段写**当场跑
  出来的判据**（命令 + 结果），不写"已测试"。
- **末行**：`对应跟踪表：OP-nn`；没有对应条目写 `对应跟踪表：—`。
- ⚠️ **中文正文别走 `-m` / heredoc**（Windows 下易乱码）：写成 UTF-8 文件再 `git commit -F <文件>`，
  提交后 `git log -1 --format=%b` 回读复核无乱码。
- ⚠️ **代码修复与文档同步分开提交**：跟踪表 / `CODE_WIKI.md` 的同步走独立的 `docs:` 提交，
  别混进 `fix` / `feat` 里。

### 第 4 步：先同步远程，再推送

```powershell
# 拉取远程最新状态
git fetch origin

# 查看本地与远程的差距
git status -sb
```

- 显示 `[ahead N]`：本地领先 N 个提交，直接推送 ↓
- 显示 `[behind N]` 或 `[ahead N, behind M]`：远程有别人的新提交，**先 rebase 再推**：

```powershell
# 用 fetch + rebase 两步写法（已实测可靠）
git fetch origin
git rebase origin/main
```

> ⚠️ 本机 Git 2.40 上 `git pull --rebase origin main` 一条命令会报
> `fatal: Cannot rebase onto multiple branches`，请改用上面的两步写法。

若 rebase 报冲突：编辑器里解决冲突文件 → `git add -A` → `git rebase --continue`（放弃则 `git rebase --abort`）。

然后推送（若报 `Failed to connect ... port 443` 是 GitHub 网络抖动，**原样重试 1~2 次即可**）：

```powershell
git push origin main
```

### 第 5 步：验证成功

```powershell
git status -sb
```

看到下面这样就是成功（无 ahead / behind）：

```
## main...origin/main
```

---

## 三、一条龙速查（改动 → 推送）

确认在 `main` 分支后，日常可直接执行：

```powershell
git add -A
git commit -m "类型(范围): 中文描述"
git fetch origin          # ⚠️ 不要写 git pull --rebase origin main（见第 4 步与第五节）
git rebase origin/main
git push origin main
git status -sb
```

---

## 四、积压提交的处理（`ahead N`，没有新改动时）

`git status -sb` 里的 **`[ahead N]` 就是"本地已提交但还没推上去"的提交数**。本地攒了几个提交很常见（本仓库 2026-09 就积压过 7 个：系列 slug、首页重构、lint 债务等）。**一次 `push` 会把它们全部推上去**，不需要逐个处理。

推送前先**看清要推什么**，避免把不想公开的提交一起带出去：

```powershell
# 1. 列出所有「本地有、远端没有」的提交（从旧到新）
git log --oneline origin/main..main

# 2. 想细看某一个提交改了什么
git show --stat <提交号>

# 3. 确认工作区干净、且显示 ahead N
git status
```

确认无误后按标准流程推送（`fetch` → `rebase` → `push`）：

```powershell
git fetch origin
git rebase origin/main
git push origin main
git status -sb        # 期望 ## main...origin/main，无 ahead / behind
```

> 若某个积压提交其实不该推，用 `git reset --soft HEAD~N`（保留改动回到工作区）或 `git revert <提交号>`（追加一个反向提交）处理；**不要** `git push -f`。

---

## 五、常见报错对照表

| 报错关键词 | 原因 | 解决办法 |
|---|---|---|
| `fatal: Authentication failed` / `403` | GitHub 凭据过期 | 打开「控制面板 → 用户账户 → 凭据管理器 → Windows 凭据」，找到 `git:https://github.com` 删除；再次 `git push` 会弹浏览器重新授权 |
| `! [rejected] ... non-fast-forward` / `fetch first` | 远程有你没有的提交 | `git fetch origin` → `git rebase origin/main`，解决冲突后再 `git push origin main` |
| `Cannot rebase onto multiple branches` | 本机 Git 2.40 不支持 `git pull --rebase origin main` 一条命令写法 | 拆成两步：`git fetch origin` → `git rebase origin/main` |
| `src refspec main does not match any` | 分支名错或本地无提交 | `git branch` 确认在 main；`git rev-parse --verify HEAD` 确认有提交 |
| `Failed to connect to github.com port 443` / `Couldn't connect to server` | 本机直连 GitHub 的 HTTPS 443 长期不通（已实测确认，非偶发抖动） | **不要反复重试**。走 Clash 代理推送，完整诊断与命令见本节「推送失败分层诊断流程」；代理不可用时改用 SSH（见本节末） |
| `Recv failure: Connection was reset`（连续多次） | 同上，HTTPS 通道被重置 | 走 Clash 代理推送（见「推送失败分层诊断流程」）；代理不可用时先 `ssh -T git@github.com` 确认 SSH 认证，再用 SSH 地址推送 |
| `TLS connect error: ... unexpected eof while reading`（走代理时） | Clash 代理进程在，但**当前选中的出国节点已失效**（2026-09-28 实测：代理能上百度、Google/GitHub SSL 全失败） | Clash Verge → 代理 → 测试延迟 → 更新订阅/换节点，直到 `curl -x http://127.0.0.1:7897 https://github.com` 返回 200，再推送；改 Git 配置无效 |
| 本地改动会被覆盖 / `would be overwritten` | 有未提交改动挡道 | 先 `git stash` 暂存 → `git fetch origin` → `git rebase origin/main` → `git stash pop` 恢复 |
| IDE 点"提交/推送"按钮无反应 | IDE 面板缓存或选错仓库 | 以 IDE 内置终端里的命令行为准；命令行能成功就是 IDE 问题，重启 IDE 或检查其 Git 可执行文件路径 |
| 终端一片红字但有 `main -> main` | **不是错误**，见第〇节 | 看退出码和 `git status -sb` |

### 推送失败分层诊断流程（2026-10-05 实测，本机首选方案）

**本机网络现状**：直连 GitHub HTTPS 443 长期不通；Clash Verge（内核 verge-mihomo）常驻，混合端口 **7897**；Git 默认**不读系统代理**，所以裸 `git push` 必然失败——这不是 Git 的 bug，也与凭据无关。

**第 1 步：四命令分层诊断**（在仓库根目录 PowerShell 执行）

```powershell
# ① 直连通道：本机常态就是 False，出现 False 不算意外
Test-NetConnection github.com -Port 443 -InformationLevel Quiet

# ② 代理是否在线：无输出/报错 = Clash Verge 没启动，先去启动它
Get-NetTCPConnection -LocalPort 7897 -State Listen

# ③ 代理的出国通路（关键分流判据，三条都跑）
curl.exe -x http://127.0.0.1:7897 -s -o NUL -w "github:%{http_code}`n" --max-time 20 https://github.com
curl.exe -x http://127.0.0.1:7897 -s -o NUL -w "google:%{http_code}`n" --max-time 20 https://www.google.com
curl.exe -x http://127.0.0.1:7897 -s -o NUL -w "baidu:%{http_code}`n"  --max-time 20 https://www.baidu.com
```

**第 2 步：按结果分流**

| github | google | baidu | 结论 | 动作 |
|---|---|---|---|---|
| 200 | 200 | 200 | 代理通路正常 | 直接做第 3 步代理推送 |
| 000 | 000 | 200 | **代理节点失效**（Clash 进程活着，但出国节点挂了） | Clash Verge →「代理」→ 点「测试延迟」→ 更新订阅或换一个有延迟数值的节点，重测到 github 200 |
| 000 | 000 | 000 / 连接拒绝 | Clash 未启动，或混合端口不是 7897 | 启动 Clash Verge；在 Verge 设置中确认「混合端口」为 7897 |
| 403/401 | — | — | 是凭据问题而非网络问题 | 按本节报错表第 1 行处理凭据 |

**第 3 步：走代理推送（一次性参数，不改全局配置）**

```powershell
# 先 fetch 确认远端没有别人的新提交
git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 fetch origin
git status -sb
# 仅 ahead N、无 behind → 直接推；若有 behind，先 git rebase origin/main 再推

git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push origin main

git status -sb   # 期望 ## main...origin/main，后面无 ahead / behind
```

**实测记录**：2026-10-05，诊断结果为直连 False、代理三站均 200，走代理推送成功（`30ceaaf..b55169e`，4 个提交）。2026-09-28 曾出现「百度 200、Google/GitHub 000」，原因为节点失效，换节点后恢复。

**想一劳永逸（二选一）：**

1. **开启 Clash Verge 的 TUN 模式**（推荐）：设置 →「Tun 模式」打开。系统层接管全部流量，终端、IDE、Git 自动走代理，之后裸 `git push` 即可，无需任何 Git 配置。
2. 写入 Git 全局代理：`git config --global http.proxy http://127.0.0.1:7897` + `git config --global https.proxy http://127.0.0.1:7897`。缺点：Clash 没启动时 Git 会反而连不上，需用 `git config --global --unset http.proxy` 撤销。

> 注意：代理只对 GitHub HTTPS 地址生效；若已把 remote 切到 SSH，则不需要代理参数（SSH 走 22/443 独立通道）。

### HTTPS 不通时改用 SSH 推送（2026-09-11 实测全程可用）

**判断**（这一条区分「抖动」和「通道不通」，避免白重试）：

```powershell
# ① HTTPS 通道：不通时 curl 会在 20 秒后超时，HTTP 码为 000
curl.exe -s -o NUL -m 25 -w "github HTTPS: %{http_code}`n" https://github.com/

# ② SSH 通道：能认证成功会打印 Hi <你的用户名>! You've successfully authenticated
ssh -o BatchMode=yes -T git@github.com
# 注：GitHub 认证成功时 ssh 退出码是 1（它不提供 shell），这不算失败

# ③ 只读验证远端可达（不推送）
git ls-remote ssh://git@github.com/Perspera/klearvoy-main.git refs/heads/main
```

**推送（不改 `origin`，用显式 SSH 地址）**：

```powershell
# 1. 先确认本地领先的提交就是要推的（可选，见第四节）
git log --oneline origin/main..main

# 2. 用 SSH 地址快进推送（正常输出形如 7e823bf..23c0c6f  main -> main）
git push ssh://git@github.com/Perspera/klearvoy-main.git main

# 3. 校验：远端 ref 与本地 HEAD 完全一致才算成功
git ls-remote ssh://git@github.com/Perspera/klearvoy-main.git refs/heads/main
git rev-parse HEAD

# 4. 关键一步：SSH 推送不会更新 HTTPS 远程的跟踪引用，
#    不修的话 git status -sb 会一直显示 ahead N（假象）
git update-ref refs/remotes/origin/main (git rev-parse main)
git status -sb        # 期望 ## main...origin/main，无 ahead / behind
```

**想长期改走 SSH（可选，一次性）**——本机 `~/.ssh/config` 已配好 `github.com` 用 `id_ed25519`，直接切即可：

```powershell
git remote set-url origin git@github.com:Perspera/klearvoy-main.git
git remote -v                                     # 确认已变为 git@github.com:...
git fetch origin                                  # 验证 SSH 下 fetch 正常
# 想切回 HTTPS：
# git remote set-url origin https://github.com/Perspera/klearvoy-main.git
```

> **若 22 端口也被封**：在 `~/.ssh/config` 里把 Host 改为走 443（GitHub 官方支持）：
> ```text
> Host github.com
>   HostName ssh.github.com
>   Port 443
>   User git
>   IdentityFile ~/.ssh/id_ed25519
> ```
> 本机 2026-09-11 实测 `github.com:22` 与 `ssh.github.com:443` 均可达，未启用该回退。

---

## 六、红线（不要做）

1. **不要 `git push -f` / `--force`**：强推会覆盖远程历史，协作时会冲掉别人的提交。
2. **不要 `git reset --hard`**：会丢弃未保存的工作区改动。需要撤销已暂存内容用 `git restore`。
3. **不要在 `maste` 等误建分支上提交**：提交前必看 `git branch` 的 `*` 号位置。
4. **不要提交 `.env.local`**：它是本地开发配置（localhost:8080），已被 gitignore 忽略；生产构建前也要确保它不污染产物（见《部署手顺》§7.1）。

---

## 七、提交前检查钩子（当前**未安装**）

仓库已配好 `.pre-commit-config.yaml`（gitleaks 防凭据入仓 + 拦截 >2 MB 大文件 + 私钥/行尾钩子），但**本机尚未安装钩子**——`.git/hooks/pre-commit` 不存在，因此 `git commit` 不会触发这些检查，目前只靠 CI 的 secret-scan job 兜底。

**查看是否已装：**

```powershell
Test-Path .git\hooks\pre-commit   # True=已装，False=未装
```

**建议启用（一次性，需要 Python/pip）：**

```powershell
pip install pre-commit
pre-commit install                # 装到当前仓库
pre-commit run --all-files        # 先全量跑一遍看现状
```

装好后每次 `git commit` 会先跑 gitleaks 等钩子；**钩子拦截时提交根本没发生**（不是推送失败），按提示改完再 `git add -A && git commit` 即可。临时跳过用 `git commit --no-verify`（仅限确认安全时）。

> ⚠️ **别用 `**/*.sql` 这类大文件试探**：钩子会拦下 >2 MB 的文件，整库 dump 请放 `/opt/klearvoy/backup`（服务器）或走 gitignore，不要进仓库。

---

## 八、常用辅助命令

```powershell
git log --oneline -10        # 查看最近提交
git branch -vv               # 查看本地分支及与远程的跟踪关系
git diff                     # 查看未暂存的改动
git diff --staged            # 查看已暂存待提交的改动
git stash                    # 临时收起改动（pull 前救急用）
git stash pop                # 恢复 stash 的改动
git log --oneline origin/main..main   # 查看尚未推送的提交
git show --stat <提交号>      # 查看某个提交改了哪些文件
git branch -a                # 含远端分支（确认远端只有 origin/main）
```

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09-09 | 首版：stderr 红字≠失败、标准提交流程、常见报错对照、红线 |
| v1.1 | 2026-09-11 | ① 修正 §三 一条龙里的 `git pull --rebase origin main`——该写法在本机 Git 2.40 会报 `Cannot rebase onto multiple branches`，与 §四/§五 自相矛盾，统一改为 `fetch` + `rebase` 两步；② 新增 §四「积压提交（ahead N）」处理：如何先 `git log origin/main..main` 核对再一次性推送；③ 新增 §七「提交前检查钩子」：本机 `pre-commit` **未安装**、启用方式与拦截含义；④ §一 补本地 `backup/*` 备份分支现状；⑤ 文档类型示例改为本次实际的提交信息 |
| v1.2 | 2026-09-11 | ① 实测确认本机**连不上 GitHub HTTPS 443**（`Recv failure: Connection was reset` 重试 4 次全败、curl 取回 HTTP 000），但 **SSH 通道正常**——已在 §五 新增「HTTPS 不通时改用 SSH 推送」：判断命令、`git push ssh://…` 快进推送、`update-ref` 修正跟踪引用（否则 `git status -sb` 永远假报 ahead N）、可选长期切 SSH、22 端口被封时改走 `ssh.github.com:443`；② §一 与 §五 报错表补「连续 3 次以上失败＝通道不通，别再重试」的判据 |
| v1.3 | 2026-10-05 | ① §五 新增「推送失败分层诊断流程」：直连 443 → Clash 7897 端口 → 代理访问 github/google/baidu 三站分流的四命令诊断、结果分流表、一次性代理参数推送（不改全局配置），并记录 2026-10-05 实测推送 4 提交成功（`30ceaaf..b55169e`）；② 报错表新增 `TLS connect error: unexpected eof` 行（代理节点失效，2026-09-28 实测），并把 443/reset 两行的首选动作改为走代理、SSH 降为备用；③ §一 网络前提同步更新；④ 补 TUN 模式一劳永逸方案 |
