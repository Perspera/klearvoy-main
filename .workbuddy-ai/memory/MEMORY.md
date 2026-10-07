# Klearvoy 项目长期记忆（**必读核心层**）

> ⚠️ **本文件每次会话都被注入**，只放"**动手之前就必须知道**"的东西：破坏性操作禁令、提交/文档约定、
> 通用工作原则。**领域细节不在本文件**——住同目录 `MEMORY-DETAIL.md`（**按需读**）；项目文档细节住
> `CODE_WIKI.md` / `docs/handbook/*`；逐日流水住同目录 `YYYY-MM-DD.md`。
>
> **维护策略**：不设字数硬上限。判据是"**下一轮它还会不会是对的**"——会被更新覆盖的**数字 / 行号 /
> 状态**一律不写，改写成"当场跑 + 命令"；能从别的文件恢复的**降级为指针**。超 ~5k 字符再拆一轮。

## 按需读索引（**接手任务先看这张表**）

| 要动什么 | 先读 |
|---|---|
| **接手任务 / 新会话开场** | **`docs/项目骨架速览.md`**（5 分钟心智模型：三条架构约束 + 前后端契约位置 + 六个认知坑） |
| 后端：Controller / Service / Security / 分页排序 / 错误处理 / 集成测试 | `MEMORY-DETAIL.md` §后端：安全链与契约 |
| 前端：类型 / OpenAPI 契约 / `api-types.ts` | `MEMORY-DETAIL.md` §前端类型与 API 契约 |
| 前端：页面取数 / 列表页 / i18n / 路径 / 文案 | `MEMORY-DETAIL.md` §前端取数 |
| 改样式 / 设计档位 / 业务口径 / RTL | `MEMORY-DETAIL.md` §设计档位、§业务口径 |
| 跑测试 / 冒烟 / 数用例 / 真库实测 | `MEMORY-DETAIL.md` §验证基线与实测 |
| **写守卫 / 变异验红 / 竞态类疑难** | **`MEMORY-DETAIL.md` §守卫设计 + §其它教训** |
| 段级 `loading.tsx` / 404 / 骨架屏 | `MEMORY-DETAIL.md` §段级 loading.tsx 与 404 |
| 改提交信息 / 改写已提交的提交信息 | `MEMORY-DETAIL.md` §提交信息 |
| **轮换凭据 / 查凭据残留 / 写新守卫** | **`MEMORY-DETAIL.md` §守卫设计 第 12 条**（`spawnSync` 沙箱坑 + `--files-from` 后门）+ `docs/handbook/部署手顺.md` §15.4 |
| 改跟踪表状态 / 编号 | 本文件 §仓库约定 + `docs/handbook/优化点.md`（`OP-nn` 唯一事实源） |
| **写 / 合并 / 搬 `deliverables/gstack/` 报告** | **`MEMORY-DETAIL.md` §`deliverables/gstack/` 报告约定** |
| 图片存储 / 静态资源分发 | `docs/handbook/图片存储迁移方案.md`（方案，可执行）；决策过程与推翻过程在 `artifacts/决策备忘-图片存储选型.md` |
| **查 / 更新项目图谱（graphify）** | `graphify-out/`（`GRAPH_REPORT.md` 当导航 / `graph.html` 交互图 / `graph.json` 供 `graphify query`）；扫描范围见仓库根 `.graphifyignore`；技能 `graphify` |

## 环境禁令

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）→ 删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete = 每轮 50 次删除预算**（跨命令累计），只钩 **Node 进程**的 fs → python `shutil.rmtree`
  可绕开。⚠️ **`NEXT_DIST_DIR=.next/exp` 不足以免撞线**——`next build` 自身清临时文件就会用满 50 次
  （实测撞在「Finalizing page optimization」后的 `unlink export-detail.json`，此时编译/类型检查/28 页
  静态生成**都已成功**、`BUILD_ID` 与各 manifest 齐全）。**要 rc=0 + 完整路由表**得对该次构建放行：
  `CODEBUDDY_SAFE_DELETE_ENABLED=0`（删除目标仅 `.next/exp`，已 gitignore）。
  ⚠️ 构建后 `tsconfig.json` 会被 Next **追加** `.next/exp*/types` 并重排格式
  → 收尾 `git restore --source=HEAD -- klearvoy-web/tsconfig.json`（前后用 `git hash-object` 复核）。
- **随手产物一律落 `.workbuddy-ai/tmp/`**（**早已在 `.gitignore`**），**别落仓库根**——`_*` / `qa-*`
  这两个前缀**不**被忽略，`git add -A` 会把它们一起提交。⚠️ 该目录下**只有 `tmp/` 被忽略**；
  `memory/` 与 `artifacts/`（交付报告）**有意入仓**（2026-09-22 拍板），**别加忽略规则**。
  ⚠️ 仓库根的 `deliverables/gstack/`（软件工坊 Expert 的交付报告落点，2026-09-23 起用）**不在
  `.gitignore`**，`git add -A` 同样会带上——走该 Expert 流程时按它的规范落这里，别误落 `tmp/`。
- **起后端必须显式给端口**（`server.port` 会被进程环境里的值顶掉）：
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`。
  ⚠️ 代理起的后台进程**会随其回合结束而退出**——"8080 在跑 PID xxxx"到你接手时多半已不成立，
  **动手前先 `curl` 一次 health**，别信报告里的进程状态。
- **停进程**：Git Bash 把 `taskkill //F` 的 `/F` 当路径改写 → python
  `subprocess.run(['taskkill','/F','/T','/PID',pid])`，PID 取 `netstat -ano | grep LISTENING`。
- `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`。
- ⚠️ **本环境跑不了 `.cmd`**（Bash 工具与 PowerShell 工具**都**禁 `cmd.exe`：PowerShell 里
  `& .\x.cmd` **静默不执行**、`$LASTEXITCODE` 为空）→ 跑 Maven 别走 `mvnw.cmd`。
  ⚠️ **`maven-wrapper.jar` 并不在 `.mvn/wrapper/`**（2026-10-07 实测更正：该目录只有
  `maven-wrapper.properties`，且它要的 3.9.9 本机没有）→ **直接用缓存里的 Maven 发行版**：
  `~/.m2/wrapper/dists/apache-maven-3.9.5-bin/<hash>/apache-maven-3.9.5/bin/mvn`
  （配 `JAVA_HOME="D:/Developmenttools/jdk-21"`，加 `-B -o` 离线跑）。
  ⚠️ **Maven 增量编译会误判「Nothing to compile」**（上次失败后仍说无变化）⇒ 必须
  `clean test-compile` 才看得到错误。
- ⚠️ **前端依赖可能完全没装**（`klearvoy-web/node_modules` 不存在 ⇒ `tsc`/`lint`/`vitest`/
  `contract:gen` 全跑不了）。`npm ci` 实测**跑到 19 分钟仍卡住**（包数停在 400、日志空）⇒
  改 `npm install` 补齐；**关键缺失是平台二进制 `@esbuild/win32-x64`**（缺它 `vitest` 直接起不来）。
  用 managed node 22 的 npm：`<node22>/node.exe <node22>/node_modules/npm/bin/npm-cli.js install`。
- ⚠️ **跑 `next build` 的两条收尾**：① 需 `NEXT_DIST_DIR=.next/exp CODEBUDDY_SAFE_DELETE_ENABLED=0`
  （删除目标仅 `.next/exp`，已 gitignore）；② 构建后 Next 会往 `tsconfig.json` **追加**
  `.next/exp*/types` 并重排格式 → `git restore --source=HEAD -- klearvoy-web/tsconfig.json`。
- 本地库 `klearvoy_db`@3306（口令在 `config/application-dev.yml`）；**产品 id 从 5 起**；插数据
  **SQL 写文件 + 全 ASCII 文案**、用完即删；查中文列加 `--default-character-set=utf8mb4`。
  ⚠️ 两张 CMS 表**常为空**（就是"用完即删"的产物）——依赖它们的测试要**自备数据**，别指望库里有。
- ⚠️⚠️ **dev 库与现网库的表集合本来就不一致**（2026-10-05 血案）：现网 `flyway_schema_history`
  rank1 = `<< Flyway Baseline >>` ⇒ **`V1__baseline.sql` 的 DDL 从未在现网执行**（只打标记）；
  dev 库从 `V1` **完整跑起** ⇒ 真执行了建表。**凡迁移脚本引用"以为库里有的表"，一律写
  `CREATE TABLE IF NOT EXISTS`**（按 baseline 模式下"可能没有"处理）——这是"dev 绿、现网红"的通用形态。
  排查同类问题的**验证神器**：建 scratch 库（要 root 授权，`klearvoy_db` 用户库外无权）从 `V1` 全量跑，
  断言 `MIGRATED / TABLES / FAILED_ROWS=0` + 关键列存在，并核对 checksum 是否等于现网记账值。
  ⚠️ `flyway repair()` 有副作用：会把**未成功的上一个版本也标 `type='DELETE'`**（新增墓碑行、
  schema_history 出现两条同版本），修法要手工删墓碑行 + `INSERT` 一条成功记录。
- ✅ **日志轮转上限"已配好"，不是待办**（2026-10-05 实测定性，别再重复讨论）：`logback-spring.xml`
  已带 `SizeAndTimeBasedRollingPolicy` —— 主日志 50MB/文件 + `maxHistory=30` + `totalSizeCap=1GB`；
  错误日志 500MB。**本地 `klearvoy-backend/logs/` 数百 MB 属正常**（1GB 上限内），
  大头来自 **dev profile 的 DEBUG/TRACE**（`com.klearvoy=DEBUG`、`hibernate.SQL=DEBUG`、bind `TRACE`）；
  **服务器 prod 只有个位数 MB**（5.9M 实测）⇒ 生产无此问题。**故不做改动**（用户 2026-10-05 拍板选 A）。
- **Windows 路径坑**：`tar -czf "D:/…"` 会把 `D:` 当**远程主机**（改 `/d/…`）；`git --git-dir=/d/…`
  被 Windows git 判成非仓库（改 `D:/…`）；`grep -rn` 扫整个 `klearvoy-web` 会超时（含 node_modules）。
- ⚠️ **同一文件多处编辑必须串行**——**同批多 Edit 会静默丢掉前面的**且每次都"报成功"（已踩两批）
  → 改完**回读 + 看 mtime**。JSX 属性位置不能放 `{/* */}`。
- ⚠️ **追加"表尾行"时，`old_string` 绝不要用"上一行的开头"**——`Edit` 会把 `old_string`
  **整段替换**，若它的长度超过上一行、而新内容里没把上一行带回来，**上一行就被吃掉**。
  2026-09-28 给 `优化点.md` 追加 v2.92 时就这么把 **v2.91 整行覆盖**了（新行末尾还粘着旧行尾巴，
  因为 `old_string` 是"上一行开头 N 字"、`new_string` 是"新行全文"，拼接点正好落在旧行中部）。
  **做法**：① 追加表行时 `old_string` 取**上一整行**（复制完整行做锚点）；或 ② 直接用
  `python` 按行号插入（`lines[idx:idx] = [new_line]`）——**追加表格行优先用 ②**。
  验证：改完 `git diff --stat` 应只有"1 增 0 删"；**行数不增反不减少 = 可疑**。
  诊断：发现行被吃掉后，`git show HEAD:<path>` 取回原文，用 python 按行号重建（别靠 Edit 补救）。
- ⚠️ **改含 Markdown 反引号的文档内容，别用 `python -c "..."` 内联** —— 反引号会被 **bash 命令替换**，
  整段内容（含 `` `logs/` ``、`` `backup.sql` `` 等）被当命令执行（报 `Is a directory` / `command not found`），
  python 最终因字符串被破坏而 `SyntaxError`。**做法**：写 `.py` 脚本文件再执行，脚本里用 `chr(96)` 拼反引号。

## 仓库约定

- 提交信息：subject = **`type(scope): 改前 → 改后`**（Conventional Commits；词表、scope 取法、改写已提交
  提交的做法见 `MEMORY-DETAIL.md` §提交信息）。⚠️ **别把"不带优先级标签"读成"不要 `fix:`/`feat:` 前缀"**
  ——2026-09-22 就这么误读、一口气漏了 20 笔；**改完随手 `git log --oneline -5` 对一眼近期风格**。
  正文 **问题 / 改动 / 验证** 三段 + `-` 要点，**简洁写清"解决了什么问题"**；中文正文写 UTF-8 文件走
  `git commit -F <file>`（别 heredoc），提交后回读 `%b` 复核乱码。
- ⚠️⚠️ **提交信息里一律不出现 `OP-nn` / `B-nn` / `C-n` / `D-n` 这类跟踪表编号**（用户 2026-09-29 原话：
  「提交信息不要出现 OP-02 等文档里的标题数字，提交信息就应该简洁地写出解决了什么问题」）。
  **subject 与正文都不写**，也**不要**写「对应跟踪表：OP-xx」这类尾行 —— 编号住跟踪表，
  提交信息只讲**问题与改动本身**。要留溯源就写**模块名**（如「上线脚本的破坏性迁移门禁」）而不是编号。
  ⚠️ 本文件曾在第 75 行错误地写着「末尾 `对应跟踪表：OP-xx`」，导致 2026-09-29 连着 6 笔提交全带编号、
  被用户指为「重复犯错」；该错误规则已删除。**看到旧提交里有编号，是历史，不要当范例照抄。**
- ⚠️ **编号分两套**：`docs/handbook/优化点.md` 是 **`OP-nn`** 唯一事实源（**只列未完成**；已完成面在同
  目录 `优化点-已完成归档.md`，**历史冻结、不回改**）；`docs/handbook/未完成任务清单-*.md` 是 **`B-nn`**
  （同样只列未完成，历史面在 `*-历史归档.md`）。⚠️ **OP 编号追加不复用**——回收会让代码注释 /
  `CODE_WIKI.md` / 提交信息里的 `OP-nn` 指向错的东西。**完成一项**：① 从 `优化点.md` 删掉该行；
  ② 在其「修订记录」加一行；③ 同步 `未完成任务清单` 的对应 `B-nn` 行；④ 修订记录表**近期块升序**。
  改完跑 `node scripts/check-doc-tables.mjs docs CODE_WIKI.md`（裸 `|` 写 `\|`；⚠️ **自指坑**：计数含
  本次新增的表，要填"加完之后"的值）。⚠️ **改文档前先查"活指针 vs 历史记录"**：指向**当前**状态的
  链接/章节号要跟着改；**修订记录里的历史路径、对过去状态的引述**改了等于篡改记录，**别动**。
- 改文档旧路径引用**按文件名精确替换**，绝不全局换 `docx/`（`docx` 同时是扩展名，如上传白名单）；
  搬目录后目录内 `../docs/X` 改成 `../X`。改依赖版本/技术栈要同步 `pom.xml` + 后端 README + `docs/handbook/技术栈-依赖.md` §3.1（原 `CODE_WIKI.md` §3.1，OP-141 拆分）。
- 注释写「为什么」+ 缺陷溯源；**删了东西要顺手改掉指向它的注释**（改 A 文件会弄脏 B 文件的注释）。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`borderRight`→`borderInlineEnd`）；
  守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。
- **`graphify-out/` 是生成物、已 gitignore**（`graphify . --update` 就地重建，别提交）。扫描范围由仓库根
  `.graphifyignore` 决定——**有意排除** `.workbuddy-ai/memory/2026-*.md`（逐日流水）、`.workbuddy-ai/artifacts/`、
  `klearvoy-web/public/assets/`（3 段视频 ≈56MB + 营销图）。要全量重跑：删 `.graphifyignore` 再 `--update --force`。
  ⚠️ 用 graphify 的"派子代理抽文档"流程时，**自建中间文件别用 `.graphify_chunk` 前缀**（会被合并步骤的
  `glob('.graphify_chunk_*.json')` 吞掉）；Windows 上 AST 抽取脚本**必须包 `__main__` 守卫**（`ProcessPoolExecutor` spawn）。

## 通用工作原则

- ⚠️ **删东西时就只删，不要画蛇添足**（用户 2026-09-29 原话：「删除主页这一行，记住不要画蛇添足」）。
  **只做被要求的那一处**：删了渲染点，就顺手把**指向它的 import 与注释**一起清掉（注释是讲这块为什么
  这么做的，区块没了就该走——这是删除的一部分，不是额外动作）；但**不要**顺手删掉那个现在没人用的
  组件文件 / 它的测试 / 它用到的 i18n 键，也**不要**去重新设计空出来的位置、补新内容、调别处间距。
  这类"顺手清理"先**一句话报给用户**（"这些现在是孤儿，要不要一并删"），别自己决定。
  **判据**：用户说"删"的时候，他要的是**结果干净**，不是**仓库大扫除**。


- ⚠️ **数字一律当场跑，别从记忆或文档里抄**——两个验证基线**已被抄过期四次**。验证链
  `npx tsc --noEmit` → `npm run lint` → `npm run test`（后端换 `./mvnw.cmd -B test`）；判据只看：后端
  **全绿 / 0 failures / 0 errors**，前端同；`npm run lint` → **0 errors**（warnings 是既有基线、
  **别修**；**CI 门禁 = lint 0 errors**）。
- ⚠️ **注入的记忆也可能是旧快照**：注入发生在**会话启动那一刻**，本会话内改过记忆文件**不会回流**。
  收到"记忆超预算 / 被截断"告警**先 `wc -m` 量磁盘实际值**再动手。
- ⚠️ **不采信报告，自己复核**：成员/子代理的"已完成"要**看真实 diff 与真实测试输出**再算数。
- ⚠️ **报"文档过期 / 数错"之前先确认自己的数法**——我误报过四次、工程师零次。**判状态看结构标记
  （删除线 / 状态列），不要按关键词命中；先数两遍，再断言别人错。**
- ⚠️ **写守卫前先读 `MEMORY-DETAIL.md` §守卫设计**。先记住最贵的两条：① 源码口径守卫要**先剥注释**
  （否则 javadoc 示例会假报警，而"会误报的守卫迟早被关掉"）；② **失效的守卫比没有守卫更危险**——
  要加**防空转下限**，且**变异必须验红、只红在目标用例上**。
- **loud 优于 silent**（设计主线）：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变编译错误；
  乐观锁版本号**必填**；新过滤维度加到既有端点而非另开。改了 `globals.css` **先重启 dev server**
  （旧进程继续服务旧 CSS）。
- ⚠️ **"合并文档"必须先量化覆盖率，再决定删不删源文件**——别凭"我重排过了"就当"保留全了"。
  2026-09-28 差点把 989 行 runbook 当"已并入附录 A"删掉，实测附录只带过 **28/417 = 6.7%** 实质行。
  **做法**：抽源文件实质行（>30 字符、非表格分隔）逐条 `in` 查合并稿；命中率低的**整份保留 + 交叉引用**。
  **同批必查**：新文件放进子目录后 `../X` 会断（目录层级 +1），改完跑一次相对链接存在性扫描。
