# Klearvoy 项目长期记忆（**必读核心层**）

> ⚠️ **本文件每次会话都被注入**，只放"**动手之前就必须知道**"的：破坏性操作禁令、提交/文档约定、
> 通用工作原则。**领域细节不在本文件**——住同目录 `MEMORY-DETAIL.md`（**按需读**）；项目文档细节住
> `CODE_WIKI.md` / `docs/handbook/*`；逐日流水 `YYYY-MM-DD.md` **仅本地**（见 `memory/README.md`）。
>
> **维护策略**：判据是"**下一轮它还会不会是对的**"——会被更新覆盖的**数字 / 行号 / 状态**一律不写，
> 改写成"当场跑 + 命令"；能从别的文件恢复的**降级为指针**。**本文件上限 ~5k 字符**，超了往下沉
> （2026-10-26 已下沉一轮：环境坑全量在 `MEMORY-DETAIL.md` §环境坑与工具链）。

## 按需读索引（**接手任务先看这张表**）

| 要动什么 | 先读 |
|---|---|
| **接手任务 / 新会话开场** | `docs/项目骨架速览.md`（5 分钟心智模型：三条架构约束 + 前后端契约位置 + 六个认知坑） |
| **环境坑：构建 / 跑测 / 起服务 / Maven / 编辑** | `MEMORY-DETAIL.md` §环境坑与工具链 |
| 后端：Controller / Service / Security / 分页排序 / 错误处理 / 集成测试 | `MEMORY-DETAIL.md` §后端：安全链与契约 |
| 前端：类型 / OpenAPI 契约 / `api-types.ts` / 页面取数 / i18n / 路径 | `MEMORY-DETAIL.md` §前端类型与 API 契约、§前端取数 |
| 改样式 / 设计档位 / 业务口径 / RTL | `MEMORY-DETAIL.md` §设计档位、§业务口径 |
| 跑测试 / 冒烟 / 数用例 / 真库实测 | `MEMORY-DETAIL.md` §验证基线与实测（**只记坑，不记数字**） |
| **写守卫 / 变异验红 / 竞态类疑难 / 轮换凭据** | `MEMORY-DETAIL.md` §守卫设计（第 12 条：`spawnSync` 沙箱坑）+ §其它教训 |
| 段级 `loading.tsx` / 404 / 骨架屏 | `MEMORY-DETAIL.md` §段级 loading.tsx 与 404 |
| 改提交信息 / 改写已提交的提交信息 | `MEMORY-DETAIL.md` §提交信息 |
| 改跟踪表状态 / 编号 | 本文件 §仓库约定 + `docs/handbook/优化点.md`（`OP-nn` 唯一事实源） |
| **写 / 合并 / 搬 `deliverables/gstack/` 报告** | `MEMORY-DETAIL.md` §`deliverables/gstack/` 报告约定 |
| 发版 / 部署 / 迁移 | `docs/handbook/部署手顺.md`（唯一部署手册）+ `MEMORY-DETAIL.md` §发版 |
| 图片存储 / 静态资源分发 | `docs/handbook/图片存储迁移方案.md`；决策过程在 `artifacts/决策备忘-图片存储选型.md` |
| **查 / 更新项目图谱（graphify）** | `graphify-out/`（`GRAPH_REPORT.md` 导航 / `graph.html` / `graph.json`）；范围见根 `.graphifyignore`；技能 `graphify` |

## 环境禁令（细节全在 `MEMORY-DETAIL.md` §环境坑与工具链）

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）→ 删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **删除预算**：safe-delete **每轮 50 次**、只钩 Node fs（python `shutil.rmtree` 可绕）；
  `CODEBUDDY_SAFE_DELETE_ENABLED=0` 即关钩子。⚠️ **发版产物必须构建到真 `.next`**——
  `NEXT_DIST_DIR` 只给"门禁核验"省删除用：`distDir` 会烘进 `required-server-files.json`，
  线上 `next start` 按它找目录。
- **随手产物一律落 `.workbuddy-ai/tmp/`**，别落仓库根（`_*` / `qa-*` **不**被忽略）。入仓规则见
  §仓库约定末条「`.workbuddy-ai/` 的入仓分两层」——逐日流水不入索引，长期层入索引。
- **本环境跑不了 `.cmd`**（Bash 与 PowerShell 都禁 `cmd.exe`）→ 别走 `mvnw.cmd`，用 `~/.m2` 缓存里的
  Maven 发行版（路径与参数见 DETAIL）。起后端**必须显式 `--server.port`**，且**先 `curl --noproxy '*'` 验活**
  ——代理起的后台进程会随回合结束退出。
- **停进程**用 python `subprocess.run(['taskkill','/F','/T','/PID',pid])`；Git Bash 会把 `//F` 当路径改写。
- **前端 `node_modules` 可能没装**；`npm ci` 会卡死（19 分钟无进展）→ 用 `npm install`，
  关键是平台二进制 `@esbuild/win32-x64`。
- **本地库 `klearvoy_db`@3306**；产品 id 从 5 起；插数据「SQL 写文件 + 全 ASCII」、用完即删。
  ⚠️ **dev 库与现网表集合本来就不一致**（现网是 Flyway baseline，`V1` 的 DDL 从未执行）⇒
  **迁移脚本引用"以为有的表"一律 `CREATE TABLE IF NOT EXISTS`**；`flyway repair()` 有墓碑行副作用。
- ✅ **日志轮转"已配好"，不是待办**（本地数百 MB 正常，prod 只有个位数 MB）——别再重复讨论。
- **Windows 路径坑**：`tar -czf "D:/…"` 当远程主机（改 `/d/…`）；`git --git-dir=/d/…` 判非仓库（改 `D:/…`）；
  `grep -rn` 扫整个 `klearvoy-web` 会超时。
- ⚠️ **同一文件多处编辑必须串行**（同批多 Edit 会静默丢弃前面的）；**追加表行按行号插**
  （`Edit` 用"上一行开头"当锚点会吃掉整行）；含反引号的文档改写**写 `.py` 脚本**、别 `python -c` 内联。

## 仓库约定

- 提交信息：subject = **`type(scope): 改前 → 改后`**（Conventional Commits；词表与改写做法见 DETAIL
  §提交信息）。⚠️ **别把"不带优先级标签"读成"不要 `fix:`/`feat:` 前缀"**（2026-09-22 因此漏了 20 笔）；
  改完随手 `git log --oneline -5` 对一眼风格。正文 **问题 / 改动 / 验证** 三段 + `-` 要点，
  **简洁写清"解决了什么问题"**；中文正文写 UTF-8 文件走 `git commit -F <file>`，提交后回读 `%b` 核乱码。
- ⚠️⚠️ **提交信息里一律不出现 `OP-nn` / `B-nn` / `C-n` / `D-n` 编号**（用户 2026-09-29 原话），
  **也不要**写「对应跟踪表：OP-xx」这类尾行；要溯源就写**模块名**。旧提交里带编号是历史，别照抄。
- **编号分两套**：`docs/handbook/优化点.md` = **`OP-nn`** 唯一事实源（**判未完成数看 §0，别数 `| OP-` 行**
  ——§2/§3 也含已决与已完成导航；已完成面在 `优化点-已完成归档.md`，历史冻结）；
  `未完成任务清单-*.md` = **`B-nn`**（已过时，状态以 `优化点.md` 为准）。**OP 编号不复用**。
  完成一项：① 删该行 ② 修订记录加一行 ③ 同步 `B-nn` 行 ④ 修订记录表近期块升序；
  改完跑 `node scripts/check-doc-tables.mjs docs CODE_WIKI.md`（裸 `|` 写 `\|`；⚠️ 自指坑：填"加完之后"的值）。
  ⚠️ **先分"活指针 vs 历史记录"**：指向当前状态的链接要跟着改，修订记录里的历史路径**别动**。
- 改旧路径**按文件名精确替换**，绝不全局换 `docx/`（`docx` 也是扩展名）；搬目录后 `../docs/X` → `../X`。
  改依赖/技术栈同步 `pom.xml` + 后端 README + `docs/handbook/技术栈-依赖.md` §3.1。
- 注释写「为什么」+ 缺陷溯源；**删了东西要顺手改掉指向它的注释**。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`borderRight`→`borderInlineEnd`）；
  守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。
- **`graphify-out/` 是生成物、已 gitignore**（`graphify . --update` 重建，别提交）；扫描范围由根
  `.graphifyignore` 决定（有意排除逐日流水、`artifacts/`、`public/assets/`）。
- **`.workbuddy-ai/` 入仓分两层**：`MEMORY.md` / `MEMORY-DETAIL.md` / `README.md` / `artifacts/`
  **入索引**；**逐日流水 `20??-*.md` 只留本地**（`.gitignore` 那条规则，别扩大成整个 `memory/`）⇒
  **结论要落 `MEMORY.md` / `MEMORY-DETAIL.md`**，写进流水的不进仓库；查历史见 `memory/README.md`。

## 通用工作原则

- ⚠️ **删东西时就只删，不要画蛇添足**（用户 2026-09-29 原话）。只做被要求的那一处：删渲染点就顺手清
  指向它的 import 与注释（那是删除的一部分）；但**不要**顺手删掉没人用的组件文件 / 测试 / i18n 键，
  也**不要**重新设计空出来的位置。这类"顺手清理"先**一句话报给用户**，别自己决定。
- ⚠️ **数字一律当场跑，别从记忆或文档里抄**（验证基线已被抄过期四次）。验证链
  `npx tsc --noEmit` → `npm run lint` → `npm run test`（后端 `mvn test`）；判据：**全绿 / 0 failures /
  0 errors**，lint **0 errors**（warnings 是既有基线、**别修**；CI 门禁 = lint 0 errors）。
- ⚠️ **注入的记忆可能是旧快照**（注入发生在会话启动那一刻）→ 收到"超预算 / 被截断"告警**先 `wc -m`**。
- ⚠️ **不采信报告，自己复核**：成员/子代理的"已完成"要**看真实 diff 与真实测试输出**再算数。
- ⚠️ **报"文档过期 / 数错"之前先确认自己的数法**——我误报过四次、工程师零次。**判状态看结构标记
  （删除线 / 状态列），不要按关键词命中；先数两遍，再断言别人错。**
- ⚠️ **写守卫前先读 `MEMORY-DETAIL.md` §守卫设计**。最贵的两条：① 源码口径守卫要**先剥注释**
  （会误报的守卫迟早被关掉）；② **失效的守卫比没有守卫更危险**——要**防空转下限**，且**变异必须验红、
  只红在目标用例上**。
- **loud 优于 silent**（设计主线）：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变编译错误；
  乐观锁版本号**必填**；新过滤维度加到既有端点而非另开。改了 `globals.css` **先重启 dev server**。
- ⚠️ **"合并文档"必须先量化覆盖率，再决定删不删源文件**（2026-09-28 差点删掉命中率 6.7% 的 runbook）。
  做法：抽源文件实质行（>30 字符、非表格分隔）逐条 `in` 查合并稿；命中率低就**整份保留 + 交叉引用**。
  同批必查：新文件进子目录后 `../X` 会断，改完跑一次相对链接存在性扫描。
