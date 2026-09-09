# Klearvoy Git 提交与推送手顺（2026-09-09）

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

> ⚠️ **注意本地分支**：仓库里存在一个误建的本地分支 `maste`（疑似 master 拼错）。
> 提交前用 `git branch` 确认当前在 `* main` 上，不要在 IDE 分支列表里误选 `maste`。
> 确认无用后可删除：`git branch -D maste`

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
git commit -m "fix(web): 修复产品页缓存不刷新的问题"
```

提交信息格式：`类型(范围): 中文描述`，类型对照：

| 类型 | 用途 | 示例 |
|---|---|---|
| `feat` | 新功能 | `feat(backend): 新增联系表单导出接口` |
| `fix` | 修 Bug | `fix(web): 修复导出按钮地址硬编码` |
| `refactor` | 重构（不改行为） | `refactor(web): 统一 API 请求入口` |
| `docs` | 文档 | `docs: 更新部署手顺` |
| `build` | 构建/依赖/配置 | `build(backend): 配置 maven 编译插件` |
| `config` | 配置调整 | `config(backend): 关闭 JPA SQL 打印` |
| `chore` | 杂项 | `chore: 移除无用文件` |

范围（括号内）常用：`web`（前端）、`backend`（后端）、`docs`、`config`，也可省略。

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
git pull --rebase origin main
git push origin main
git status -sb
```

---

## 四、只想推送已有提交（没有新改动时）

```powershell
git status            # 显示 working tree clean + ahead N
git fetch origin
git rebase origin/main
git push origin main
```

---

## 五、常见报错对照表

| 报错关键词 | 原因 | 解决办法 |
|---|---|---|
| `fatal: Authentication failed` / `403` | GitHub 凭据过期 | 打开「控制面板 → 用户账户 → 凭据管理器 → Windows 凭据」，找到 `git:https://github.com` 删除；再次 `git push` 会弹浏览器重新授权 |
| `! [rejected] ... non-fast-forward` / `fetch first` | 远程有你没有的提交 | `git fetch origin` → `git rebase origin/main`，解决冲突后再 `git push origin main` |
| `Cannot rebase onto multiple branches` | 本机 Git 2.40 不支持 `git pull --rebase origin main` 一条命令写法 | 拆成两步：`git fetch origin` → `git rebase origin/main` |
| `src refspec main does not match any` | 分支名错或本地无提交 | `git branch` 确认在 main；`git rev-parse --verify HEAD` 确认有提交 |
| `Failed to connect to github.com port 443` / `Couldn't connect to server` | 国内访问 GitHub 网络抖动（fetch 正常但 push 超时也常见） | **直接原样重试 1~2 次**，通常即恢复；公司/代理网络下设置：`git config --global http.proxy http://127.0.0.1:端口号`（不用时代理 `git config --global --unset http.proxy`） |
| 本地改动会被覆盖 / `would be overwritten` | 有未提交改动挡道 | 先 `git stash` 暂存 → `git fetch origin` → `git rebase origin/main` → `git stash pop` 恢复 |
| IDE 点"提交/推送"按钮无反应 | IDE 面板缓存或选错仓库 | 以 IDE 内置终端里的命令行为准；命令行能成功就是 IDE 问题，重启 IDE 或检查其 Git 可执行文件路径 |
| 终端一片红字但有 `main -> main` | **不是错误**，见第〇节 | 看退出码和 `git status -sb` |

---

## 六、红线（不要做）

1. **不要 `git push -f` / `--force`**：强推会覆盖远程历史，协作时会冲掉别人的提交。
2. **不要 `git reset --hard`**：会丢弃未保存的工作区改动。需要撤销已暂存内容用 `git restore`。
3. **不要在 `maste` 等误建分支上提交**：提交前必看 `git branch` 的 `*` 号位置。
4. **不要提交 `.env.local`**：它是本地开发配置（localhost:8080），已被 gitignore 忽略；生产构建前也要确保它不污染产物（见《上线发布手顺》）。

---

## 七、常用辅助命令

```powershell
git log --oneline -10        # 查看最近提交
git branch -vv               # 查看本地分支及与远程的跟踪关系
git diff                     # 查看未暂存的改动
git diff --staged            # 查看已暂存待提交的改动
git stash                    # 临时收起改动（pull 前救急用）
git stash pop                # 恢复 stash 的改动
```
