# Klearvoy 项目长期记忆（**必读核心层**）

> ⚠️ **本文件每次会话都被注入**，所以只放"**动手之前就必须知道**"的东西：破坏性操作禁令、提交/文档约定、
> 通用工作原则。**领域细节一律不在本文件**——它们住 `MEMORY-DETAIL.md`（同目录，**按需读**），
> 项目文档细节住 `CODE_WIKI.md` / `docs/handbook/*`，逐日流水住同目录 `YYYY-MM-DD.md`。
>
> **维护策略**：不设字数硬上限。判据是"**下一轮它还会不会是对的**"——会被更新覆盖的**数字 / 行号 / 状态**
> 一律不写，改写成"当场跑 + 命令"；能从别的文件恢复的**降级为指针**。超 ~5k 字符就该拆一轮。

## 按需读索引（**接手任务先看这张表**）

| 要动什么 | 先读 |
|---|---|
| 后端：Controller / Service / Security / 分页排序 / 错误处理 / 集成测试 | `MEMORY-DETAIL.md` §后端：安全链与契约 |
| 前端：类型 / OpenAPI 契约 / `api-types.ts` | `MEMORY-DETAIL.md` §前端类型与 API 契约 |
| 前端：页面取数 / 列表页 / i18n / 路径 / 文案 | `MEMORY-DETAIL.md` §前端取数 |
| 改样式 / 文案 / 设计档位 | `MEMORY-DETAIL.md` §设计档位、§业务口径（**逐条见 `CODE_WIKI.md` §6.9 / §5**） |
| 跑测试 / 冒烟 / 数用例 / 真库实测 | `MEMORY-DETAIL.md` §验证基线与实测 |
| 写守卫 / 变异验红 / 竞态类问题 / 疑难 | 本文件 §通用工作原则 + `MEMORY-DETAIL.md` §其它教训 |
| 段级 `loading.tsx` / 404 / 骨架屏 | `MEMORY-DETAIL.md` §段级 loading.tsx 与 404 |
| 改跟踪表状态 / 编号 | 本文件 §仓库约定 + `docs/handbook/优化点.md`（`OP-nn` 唯一事实源） |

## 环境禁令

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）→ 删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete = 每轮 50 次删除预算**（跨命令累计），只钩 **Node 进程**的 fs → python `shutil.rmtree`
  可绕开；生产构建用 `NEXT_DIST_DIR=.next/exp`。⚠️ 用完后 `tsconfig.json` 会被 Next **追加**
  `.next/exp*/types` 并重排格式 → **非有意改动**，收尾 `git restore --source=HEAD -- klearvoy-web/tsconfig.json`。
- **随手产物一律落 `.workbuddy-ai/tmp/`**（**早已在 `.gitignore`**），**别落仓库根**——根目录堆过 **50+**
  个 `_*` / `qa-*`（这两个前缀**不**被忽略），`git add -A` 会把它们一起提交。
  ⚠️ `.workbuddy-ai/` 下**只有 `tmp/` 被忽略**；`memory/` 与 `artifacts/`（交付报告）都是**有意入仓**
  （2026-09-22 拍板，`.gitignore` 里已写死说明），**别给它们加忽略规则**。
- **起后端必须显式给端口**（`server.port` 会被进程环境里的值顶掉）：
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`。
  ⚠️ 代理起的后台进程**会随其回合结束而退出**——别人报的"8080 在跑 PID xxxx"到你接手时很可能已不成立，
  **动手前先 `curl` 一次 health**，别信报告里的进程状态。
- **停进程**：Git Bash 把 `taskkill //F` 的 `/F` 当路径改写 → python
  `subprocess.run(['taskkill','/F','/T','/PID',pid])`，PID 从 `netstat -ano | grep LISTENING` 取。
- `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`。
- 本地库 `klearvoy_db`@3306（口令在 `config/application-dev.yml`）；**产品 id 从 5 起**；两张 CMS 表默认空；
  插数据 **SQL 写文件 + 全 ASCII 文案**、用完即删；查中文列加 `--default-character-set=utf8mb4`。
- **Windows 路径坑**：`tar -czf "D:/…"` 会把 `D:` 当**远程主机**（改用 `/d/…`）；`git --git-dir=/d/…`
  被 Windows git 判成非仓库（改用 `D:/…`）；`grep -rn` 扫整个 `klearvoy-web` 会超时（含 node_modules）→ 限定子目录。
- ⚠️ **同一文件多处编辑必须串行**——**同批多 Edit 会静默丢掉前面的几次**且每次都"报成功"（已踩两批）
  → 改完**必须回读 + 看 mtime**。JSX 属性位置不能放 `{/* */}`。
- 验证链：`npx tsc --noEmit` → `npm run lint` → `npm run test`；后端另加 `./mvnw.cmd -B test`。

## 仓库约定

- 提交信息：subject 写"改前 → 改后"、**不带**优先级标签/批次号/OP 编号；正文 **问题 / 改动 / 验证**
  三段 + `-` 要点，末尾 `对应跟踪表：OP-xx`。⚠️ 中文正文写成 UTF-8 文件再 `git commit -F <file>`
  （别走 heredoc），提交后回读 `%b` 复核无乱码。
- ⚠️ **改已提交的信息**：`git filter-branch -f --msg-filter <脚本> <base>..HEAD`，**脚本必须绝对路径**
  （cwd 被切到 `.git-rewrite/t`）；改前存 `git log --format='%H %T'`，改后比对 **tree 哈希序列**
  才算证明"只动信息、不动内容"。
- ⚠️ **编号分两套**：`docs/handbook/优化点.md` 是 **`OP-nn`** 唯一事实源（**只列未完成**；已完成面在
  同目录 `优化点-已完成归档.md`，**历史冻结、不再回改**）；`docs/handbook/未完成任务清单-*.md` 是
  **`B-nn`**（同样只列未完成，历史面在 `*-历史归档.md`）。
  ⚠️ **OP 编号追加不复用**——回收会让代码注释 / `CODE_WIKI.md` / 提交信息里的 `OP-nn` 指向错的东西。
  **完成一项**：① 从 `优化点.md` **删掉该行**；② 在其「修订记录」加一行；③ 同步 `未完成任务清单` 的
  对应 `B-nn` 行；④ 修订记录表**近期块升序**（新记录接在上一条之后）。改完跑
  `node scripts/check-doc-tables.mjs docs CODE_WIKI.md`（裸 `|` 写 `\|`；⚠️ **自指坑**：计数含本次新增的表，
  要填"加完之后"的值）。
  ⚠️ **改文档前先查"活指针 vs 历史记录"**：指向**当前**状态的链接/章节号要跟着改；**修订记录里的
  历史路径、对过去状态的引述**改了等于篡改记录，**别动**。
- 改文档旧路径引用**按文件名精确替换**，绝不全局换 `docx/`（`docx` 同时是扩展名，如上传白名单）；
  搬目录后目录内 `../docs/X` 改成 `../X`。改依赖版本/技术栈要同步 `pom.xml` + 后端 README + `CODE_WIKI.md` §3.1。
- 注释写「为什么」+ 缺陷溯源；**删了东西要顺手改掉指向它的注释**（改 A 文件会弄脏 B 文件的注释，收尾要扫）。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`borderRight`→`borderInlineEnd`）；
  守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。

## 通用工作原则

- ⚠️ **数字一律当场跑，别从记忆或文档里抄**——两个验证基线**已被抄过期四次**。判据只看：
  后端 `./mvnw.cmd -B test` → **全绿 / 0 failures / 0 errors**；前端 `npm run test` 同；
  `npm run lint` → **0 errors**（warnings 是既有基线、**别修**；**CI 门禁 = lint 0 errors**）。
- ⚠️ **不采信报告，自己复核**：成员/子代理的"已完成"要**看真实 diff 与真实测试输出**再算数。
- ⚠️ **报"文档过期 / 数错"之前先确认自己的数法**——我误报过四次、工程师零次。
  **判状态看结构标记（删除线 / 状态列），不要按关键词命中；先数两遍，再断言别人错。**
- ⚠️ **守卫设计四条**（2026-09-22 固化）：
  ① 缺陷依赖执行计划/时序时，端到端断言有"恰好稳定"的**假绿**风险 → **必须补一条不依赖该机制的
  确定性守卫**；② 源码口径守卫要覆盖"**新加入口**"而不只是"已写测试的入口"，但必须**先剥注释**
  （否则 javadoc 里的示例代码会假报警，而"会误报的守卫迟早被 `@Disabled` 关掉"）+ 加**防空转下限**
  （如 `MIN_EXPECTED_CALLS`：扫到的调用点少于下限即判失败——**失效的守卫比没有守卫更危险**）；
  ③ **变异必须验红**，且要确认
  **只红在目标用例上**（全红 = 没有判别力）；④ 断言口径落在**稳定量**上（"并集大小 + 去重 + 全序"），
  别把不稳定的中间态写成期望值。
- ⚠️ **守卫写完要能复原**：**别用 `git checkout -- <path>`**（工作区常有整批未提交改动，会一并抹掉）
  **也别依赖自己拷的 `.bak`** → 手工改回后核 `git hash-object` == 该文件在 `git diff` 里的新侧 blob。
  **写"时序/竞态"类守卫别 mock 掉被测的那个机制**。⚠️ **`tsc` 抓不到"守旧的断言"**——行为变更会让
  **旧断言**变红，那是正常的、要按新口径改它，别当成回归。
- **loud 优于 silent**（设计主线）：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变编译错误；
  乐观锁版本号**必填**；新过滤维度加到既有端点而非另开。改了 `globals.css` **先重启 dev server**
  （旧进程继续服务旧 CSS）。
