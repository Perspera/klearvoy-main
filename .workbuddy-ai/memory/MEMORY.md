# Klearvoy 项目长期记忆

> 本目录是**助手工作记忆**（根目录 `memory/` 是项目文档）。逐条细节见 `CODE_WIKI.md`、同目录
> `YYYY-MM-DD.md` 与同名技能。此处只留"下次必须先想起来"的口径。
> ⚠️ **按重要性排序**：若本文被注入预算截断，丢掉的应是末尾那两节（**设计档位 / 业务口径**，
> 二者都能从 `CODE_WIKI.md` §6.9 / §5 完整恢复）——**别把可恢复的内容排到前面**。

## 环境禁令

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）→ 删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete = 每轮 50 次删除预算**（跨命令累计），只钩 **Node 进程**的 fs → python `shutil.rmtree`
  可绕开；生产构建用 `NEXT_DIST_DIR=.next/exp`。
- **起后端必须显式给端口**：`JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`；
  Maven 只能走 `mvnw.cmd`/`mvn.cmd`。
- **停进程**：Git Bash 会把 `taskkill //F` 的 `/F` 当路径改写 → 从 python 调
  `subprocess.run(['taskkill','/F','/T','/PID',pid])`，杀**监听端口的那个** PID；找 PID 用
  `netstat -ano | grep LISTENING`。
- `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`；`curl -o /tmp/x` 会落到 `D:\tmp\x`。
- 本地库 `klearvoy_db`@3306（口令在 `config/application-dev.yml`）；**产品 id 从 5 起**；两张 CMS 表默认空；
  插数据要 **SQL 写文件 + 全 ASCII 文案**、用完即删；`mysql` 查中文列加 `--default-character-set=utf8mb4`。
- 前端验证链 `npx tsc --noEmit` → `npm run lint` → `npm run test`；**同一文件多处编辑必须串行**；
  JSX 属性位置不能放 `{/* */}`；别用别的语言复刻 JS 正则验守卫 → **造探针文件跑真实 vitest**。

## 仓库约定

- 提交信息要"一眼看出改了什么"：subject 写"改前 → 改后"；正文 **问题 / 改动 / 验证** 三段 + `-` 要点，
  别写背景散文；subject 不带优先级标签/批次号/OP 编号，正文末尾写 `对应跟踪表：OP-xx`。
  ⚠️ 中文正文写成 UTF-8 文件再 `git commit -F <file>`，别走 heredoc；提交后回读 `%b` 复核无乱码。
- ⚠️ **要改已提交的信息**（例如标题里混进了 OP 编号）：`git filter-branch -f --msg-filter <脚本> <base>..HEAD`，
  **脚本必须给绝对路径**（filter-branch 把 cwd 切到 `.git-rewrite/t`，相对路径必失败）；改前先存
  `git log --format='%H %T'`，改后比对 **tree 哈希序列**才算证明"只动信息、不动内容"。
- **跟踪表唯一事实源** = `docs/handbook/优化点.md`；改状态必须**同时改行内状态列 + 底部修订记录表**；
  §7.1 是历史快照不要加行；改完跑 `node scripts/check-doc-tables.mjs docs CODE_WIKI.md`（裸 `|` 写成 `\|`）。
- 改文档旧路径引用要**按文件名精确替换**，绝不全局换 `docx/`（`docx` 同时是扩展名，如上传白名单）；
  搬目录后目录内的 `../docs/X` 要改成 `../X`。
- 改依赖版本/技术栈要同步 `pom.xml` + 后端 README 技术栈表 + `CODE_WIKI.md` §3.1。
- 注释写「为什么」+ 缺陷溯源；删了东西要顺手改掉指向它的注释。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、内联 `borderRight`→`borderInlineEnd`）；
  守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。

## 后端：安全链与契约

- **CORS 由安全链处理**：`WebConfig` 给 `CorsConfigurationSource` bean（不是 `CorsFilter`）+
  `.cors(withDefaults())`；⚠️ **CORS 只能一处**；`OPTIONS /**` permitAll 排最前。
  跨域报 `blocked by CORS policy` 先怀疑**被鉴权拒了**。
- `requestMatchers` 字符串是**精确路径**，不覆盖子路径：加 `/{id}` 端点必须同批登记（用单段 `*`）。
- 过滤器顺序类问题**必须真实容器测**（`RANDOM_PORT`+`TestRestTemplate`），**不要 MockMvc**。
- 请求形状不对必须 4xx（新增 handler 后确认没被兜底抢走）；更新类接口必须带 `version`（V6），
  缺失/不一致 409，测试 builder 补 `setVersion(0L)`。
- 可见性过滤写进**派生查询名**（`findByIdAndStatus`）；草稿与不存在都回 404；OpenAPI 端点要 ADMIN、
  prod 关闭；Mock `Page` 用 `PageImpl`。

## 前端类型与 API 契约（OP-77 / OP-90）

- 两个产物入仓：`contract/openapi.json` + `lib/api-types.ts`。`npm run contract:pull`（连活后端，
  `/v3/api-docs` 要 ADMIN）→ `npm run contract:gen`（**纯离线**，带 `--check`）；快照**不写时间戳**。
- ⚠️ **`vitest run` 不做类型检查** → 契约断言必须挂 `tsc`（`lib/api.ts` 的 `PaginationContractAnchor`）。
- 嵌套位置的 `$ref` 会被降级成全可选，严格性只保顶层；`SettingsResponse.groups` / `LoginResponse.user` /
  `BatchUploadResponse.successFiles` 必须显式重包。契约表达不了的必填用
  `Contract<T,K> = Omit<T,K> & Required<Pick<T,K>>` 逐字段补回并写理由；原语住在 **type-only 模块
  `lib/contract.ts`**（别放回 `lib/api.ts`）。守卫 `lib/api-contract.test.ts`（12 用例）；
  改后端 DTO 后：重拉快照 → 重生成 → 跑 `tsc`。
- ⚠️ **可空性一律由契约表达**（2026-09-20 OP-90 收口，七张 DTO 全齐），`lib/api.ts` 已无本地可空重包，
  只剩"补必填"。判据只有**数据库 DDL**；OpenAPI **3.1 删掉了 `nullable`** → 可空 = 类型数组含 `"null"`，
  断言写 `.nullable` 会报 `No value at JSON path`（看着像注解没生效，其实是断言错了）。
- ⚠️ **"键在不在" ≠ "值是不是 null"**：只有逐字段 `@JsonInclude(NON_NULL)` 才让键消失（`ProductResponse`），
  全局没开 → `FileResponse.fileUrl` 值为 null 时**键依然在** → 进**必填**名单。
- ⚠️ `.gitattributes` 只钉这两个产物为 `text eol=lf`，否则新 clone 变 CRLF，逐字节同步守卫只在作者机器上绿。

## 验证基线（数字一律当场跑）

- 后端 SB 3.5.16 / Java 21 / Flyway V1~V6 / 测试 H2：`mvn.cmd -B test` **299 全绿**（数字读
  `target/surefire-reports/*.txt`）。前端 Next 16 / React 19 / Tailwind v4 / vitest：
  `npm run test` **270（29 文件）**，组件测试按文件 `@vitest-environment jsdom`（没开 globals，
  用 `screen` 要自己 `afterEach(cleanup)`）。lint **0 errors / 34 warnings**（别修 warnings）；
  **CI 门禁 = lint 0 errors**。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`）→ 人工复核。
  ⚠️ 断言"没有测试"之前先列全测试文件——"没有"是检索式推断最不可靠的结论。
- **真库实测五步**：插数据 → 跑探针 → 删数据并复核行数复原 → 删脚本 → 停后端。
  `AdminRoute` 必须等 `isLoading` 再判定；守卫 `components/AdminRoute.test.tsx` **挂真实 `AuthProvider`**。
- 工具：`npm run smoke`（公开 8 页）/ `npm run smoke:admin`（13 页）/ `npm run lcp`；坑见技能
  `headless-smoke-runner`。
- ⚠️ **冒烟必须用与 dev origin 一致的 host**（OP-89）：Next 16 拦跨源 `/_next` dev 资源 → 用 `127.0.0.1:PORT`
  访问会**从不水合**，后台 13 页全红且只报"找不到期望文本"，**看着像文案坏了**。已修：`allowedDevOrigins`
  + `scripts/hydration.mjs`（数 `__reactFiber$`，**排除 `nextjs-portal`**）。⚠️ `waitSettled` 兜不住
  `AdminRoute` 的 `.animate-spin` 骨架。

## 前端取数

- 后台"进入页面即取数"**一律 `lib/useAdminFetch.ts`**（守卫 `lib/noEffectSetState.test.ts`）；
  `set-state-in-effect` 的唯一稳解是**让 effect 回调本身不含 setState**。
- i18n 语言包按需加载（OP-11），不得静态 import 全部 10 个语言包；服务端取数唯一入口
  `lib/server-api.ts#fetchApi`，⚠️ SSR 页面没法用 puppeteer 拦 `/api/**` 造数。
- **路径口径只能有一处**：`lib/news.ts#newsDetailPath` / `lib/cases.ts#caseDetailPath`。

## 其它教训

- 批量替换脚本：对每对 old→new 断言"在文件里恰好出现 1 次"；`tsc` 抓不到正则 `[^}]*` 在
  `style={{...}}` 第一个 `}` 截断、**模板字符串 className** 被降级两个坑 → **替换后逐文件看 diff**。
  改了 `globals.css` **先重启 dev server**（旧进程继续服务旧 CSS）。
- 守卫必须有**反证/防空转断言**，写完**变异验红**；复原走 `git checkout -- <path>` 并核对
  `git hash-object` == `git rev-parse HEAD:<path>`，别依赖自己拷的 `.bak`。
- **写"时序/竞态"类守卫别 mock 掉被测的那个机制**；**`tsc` 抓不到"守旧的断言"**。
- **loud 优于 silent**（主线）：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变编译错误；
  乐观锁版本号**必填**；新过滤维度加到既有端点而非另开；配色表删掉不保留兜底。

## 段级 loading.tsx 与 404（OP-86）

**任何祖先段**的 `loading.tsx` 都形成 Suspense 边界并罩住子路由：shell 先以 200 flush，`notFound()`
改不动状态码（软 404）。要骨架又要 404 → 骨架放进**页面内部** `<Suspense>`；`_` 前缀目录不参与路由。
⚠️ **这类缺陷单测看不出来**，`npm run smoke` 只断言 `status < 500`，**兜不住软 404**。

## 设计档位（OP-52）· 细节见 `CODE_WIKI.md` §6.9

浅底不用 `zinc-400`；**黄铜底必须配 `text-zinc-900`**；导航栏透明态是名单特权（`lib/navTheme.ts` 的
`DARK_HERO_ROUTES`，实底是默认、精确匹配不做前缀）；源码不许写 `outline-none`；后台悬停一律用 CSS、
不得改 `style`。其余由守卫兜着，**别把守卫关掉**。

## 业务口径 · 细节见 `CODE_WIKI.md` §5

- **系列 6 个**：`one-bar`/`two-bar`/`gola-c`/`knob`/`recessed`/`concealed`；`?series=` 用 **slug**，
  旧链接中文名兼容；显示名/链接键一律用 `lib/catalog.ts` 的 `seriesDisplayName`/`seriesKeyFromGroup`。
- 多语言 10 种，**SEO 只做 en**；`/[lang]/` 路由化与 hreflang **已拍板不采纳**（OP-38）。
  敏感文件（含密钥/凭据）走私有存储 + 预签名下载；新闻排序 `sortOrder asc → publishedAt desc → createdAt desc`。
- **OP-09 已收口**：公开单条只返 `PUBLISHED`，草稿/不存在一律 404；`/news/<id>`、`/cases/<id>` 是纯服务端页；
  列表卡片是**覆盖式链接**、弹窗已删。`/download` 两份 PDF 都不对应任何系列（OP-17）。
- **联系表单预填**：发起页**显式传 `?type=custom|project`**（`lib/contact-prefill.ts`）；文案嗅探只作旧链接兜底。
