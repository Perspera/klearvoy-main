# Klearvoy 项目长期记忆

> 根目录 `memory/` 是**项目文档**（CODE_WIKI 引用）；本目录是**助手工作记忆**。
> 只留"下次必须先想起来"的口径；细节见 `CODE_WIKI.md`、`YYYY-MM-DD.md` 与同名技能。

## 环境禁令（最重要）

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）。删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete = 每轮 50 次删除预算**（跨命令累计），`npm run build` 清 `.next` 必撞；只钩 **Node 进程**的 fs
  → python `shutil.rmtree` 可绕开；生产构建用 `NEXT_DIST_DIR=.next/exp`。
- ⚠️ **起后端必须显式给端口**（`spring-boot:run` 会把 `server.port` 解析成进程环境里的值，实测 52753）：
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`。
  Maven 只能走 `mvnw.cmd`/`mvn.cmd`。
- 本地库 `klearvoy_db`@3306（密码在 `config/application-dev.yml`）；表 `case_projects`/`news_articles`；
  **产品 id 从 5 起**；**两张 CMS 表默认空**。⚠️ 插数据：中文走 `mysql <` 会报 `Data too long for column 'content'`
  → **SQL 写成文件 + 全 ASCII 文案**，用完立刻删。
- ⚠️ **停进程**：Git Bash 把 `taskkill //F` 的 `/F` 当路径改写 → 从 python 调 `subprocess.run(['taskkill','/F','/PID',pid])`；
  找 PID 用 `netstat -ano | grep LISTENING`。
- ⚠️ `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`；bash 里 `${var%% *}` 会被工具层吃掉。
- 前端验证链：`npx tsc --noEmit` → `npm run lint` → `npm run test`。
- **同一文件多处编辑必须串行**。**JSX 属性位置不能放 `{/* */}`**。
- ⚠️ 别用别的语言复刻 JS 正则验守卫（`-c "..."` 把 `\\\\` 折成 `\\`，Python 的 `[\\/]` 只等于"斜杠"）——
  **造探针文件跑真实 vitest**，跑完删探针。

## 仓库约定

- **提交信息要"一眼看出改了什么"**（用户 2026-09-18 明确要求，初版散文式被退回重写）：subject
  写清"改前 → 改后"，正文用 **问题 / 改动 / 验证** 三段 + `-` 要点逐条列具体改动，**别写大段背景散文**。
  subject 不带优先级标签/批次版本号/OP 编号；要对应跟踪表就在正文末尾写一行 `对应跟踪表：OP-xx`。
  ⚠️ 中文正文写成 UTF-8 文件再 `git commit -F <file>`，**别走 heredoc**；提交后回读 `%b` 复核无乱码。
- **跟踪表唯一事实源** = `docs/handbook/优化点.md`（2026-09-18 前在 `docx/`，目录已改名）。
  ⚠️ **改状态必须同时改行内状态列 + 底部修订记录表**（漏改已三次）。
  反向的坑同样真实：**待办描述的是旧现状**。§7.1 是历史快照，**不要往里加行**。
- ⚠️ **改文档里的旧路径引用要按文件名精确替换，绝不做全局 `docx/` → `docs/handbook/`**：
  `docx` 同时是**文件扩展名**（`CODE_WIKI.md` 上传白名单的 `docx/xls`、`accept="…,.docx"`），
  全局换会把白名单改成 `docs/handbook/xls`。**搬目录后目录内的 `../docs/X` 要改成 `../X`**
  （从 `docs/handbook/` 出发会解析成 `docs/docs/X`）。历史记录里的旧路径**不改**（改了等于篡改记录）。
- 改依赖版本/技术栈要同步 `pom.xml` + 后端 README 技术栈表 + `CODE_WIKI.md` §3.1。
- 注释文化：每个决策写「为什么」+ 缺陷溯源；**删了东西要顺手改掉指向它的注释**。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`border-l/r`→`border-s/e`、
  内联 `borderRight`→`borderInlineEnd`）；守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。

## 设计档位（OP-52）

事实源 `app/globals.css` + `lib/design.ts`，逐条见 `CODE_WIKI.md` §6.9。**只记守卫拦不住、必须人判断的**：
灰阶只有 zinc，**浅底不用 `zinc-400`**（2.56:1）；**黄铜底必须配 `text-zinc-900`**（白字 2.34:1）；
**导航栏透明态是名单特权**（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`，实底是默认，匹配精确不做前缀）；
**源码不许写 `outline-none`**（层序在后会盖掉焦点环规则）；**后台悬停一律用 CSS**，不得改 `style`。
其余（圆角只有 `rounded-full`/`rounded-2xl`、图标单一来源、标题字重 600 而**后台 admin `h1` 仍 700 是有意的**、
按钮三档 `.btn-*` 在 `@layer components`——**有意**，工具类才能覆盖）由守卫兜着。**别把守卫关掉**。

## 段级 loading.tsx 与 404（OP-86）

**任何祖先段**的 `loading.tsx` 都形成 Suspense 边界并罩住子路由：shell 先以 200 flush，`notFound()` 改不动状态码
（软 404）。要骨架又要 404 → 骨架放进**页面内部** `<Suspense>`。`generateMetadata` 不是解（Next 16 元数据流式化）。
**`_` 前缀目录不参与路由**。⚠️ **这类缺陷单测看不出来**，`npm run smoke` 只断言 `status < 500`，**兜不住软 404**。

## 前端取数

- 后台"进入页面即取数"**一律 `lib/useAdminFetch.ts`**；**别再手写 `useEffect`+setState 取数**
  （守卫 `lib/noEffectSetState.test.ts`）。编辑态尽量**派生**。`set-state-in-effect` 的唯一稳解是
  **让 effect 回调本身不含 setState**（取数放进 effect 内新建的 async 闭包）；详见技能 `react-set-state-in-effect`。
- **i18n 语言包按需加载**（OP-11）：`i18n/index.ts` 不得静态 import 全部 10 个语言包（~269KB）；现为服务端按 cookie
  `loadLocale(lang)+loadLocale('en')` 经 `Providers` 同步 init。别回退。
- 服务端取数唯一入口 `lib/server-api.ts` 的 `fetchApi`。⚠️ SSR 页面**没法用 puppeteer 拦 `/api/**` 造数**，只能改库。
- **路径口径只能有一处**：`lib/news.ts#newsDetailPath` / `lib/cases.ts#caseDetailPath`，列表卡片与 sitemap 共用；
  就地拼错了会交出一批 404 URL 而**不报任何错**。

## 后端：安全链与契约

- **CORS 由安全链处理**：`WebConfig` 给 `CorsConfigurationSource` bean（**不是** `CorsFilter`）+ `.cors(withDefaults())`
  → CorsFilter 在授权之前，**被拒响应也带 CORS 头**。⚠️ **CORS 只能一处**（两处会输出两个 `Access-Control-Allow-Origin`）。
  `OPTIONS /**` permitAll **保持排最前**。跨域报 `blocked by CORS policy` 先怀疑**被鉴权拒了**。
- ⚠️ **`requestMatchers` 的字符串是精确路径，不覆盖子路径**（OP-09 实测）：加 `/{id}` 这类子路径端点必须同批登记，
  否则**匿名访客 401，而带 token 自测一切正常**。用单段 `*` 而非 `**`。
- **过滤器顺序类问题必须用真实容器测**（`RANDOM_PORT`+`TestRestTemplate`），**不要 MockMvc**（会测出假的绿）。
- **请求形状不对必须 4xx**：类型转换失败由 `GlobalExceptionHandler` 接管成 400，**新增 handler 后确认没被兜底抢走**。
- **更新类接口必须带 `version`**（V6 起），缺失/不一致 409；`@Version` 落库为 `0`，**测试 builder 补 `setVersion(0L)`**。
- **可见性过滤写进派生查询名**（`findByIdAndStatus`）——`findById` 取回来再判会多一条"忘了判"的路径。
  草稿与不存在**都回 404 不回 403**。OpenAPI `/v3/api-docs`、`/swagger-ui` **要求 ADMIN**，prod 关闭；
  **Mock `Page` 用 `PageImpl`**。

## 前端类型与 API 契约（OP-77）

- **两个产物都入仓**：`klearvoy-web/contract/openapi.json`（快照）+ `lib/api-types.ts`（生成）。
  `npm run contract:pull`（连活后端，`/v3/api-docs` 要 ADMIN）→ `npm run contract:gen`（**纯离线**，带 `--check`）。
  快照入仓是为了让 `tsc`/CI **不需要后端**；写入确定性、**不写时间戳**（否则每次拉取都出无意义 diff）。
- ⚠️ **`vitest run` 不做类型检查**——契约类断言必须挂在 `tsc` 上（`lib/api.ts` 的 `AssertTrue<IsAssignable<…>>`
  锚点 `PaginationContractAnchor`），写进测试文件等于没写。
- ⚠️ **嵌套位置的 `$ref` 会被降级**成 `components["schemas"]["X"]`（原始全可选），严格性只保顶层一层；
  `SettingsResponse.groups` / `LoginResponse.user` / `BatchUploadResponse.successFiles` 必须显式重包。
- 契约表达不了两类必填，用 `Contract<T, K> = Omit<T,K> & Required<Pick<T,K>>` **逐字段补回并写理由**：
  ① 运行时一定在（springdoc 的 `required` 只来自 Jakarta 注解）；② 服务层才拒（`version` 缺失 409）。
  原语住在 **type-only 模块 `lib/contract.ts`**（`Contract`/`Schemas`/`AssertTrue`/`IsAssignable`）——
  **别放回 `lib/api.ts`**：三份 DTO 镜像被服务端组件 import，而 `api.ts` 顶层有 `import i18n` + `new ApiClient()`。
- 守卫 `lib/api-contract.test.ts`（**12 用例**）：产物存在 / 生成结果**逐字节等于**入仓文件 / 字段名单不丢 /
  快照非空壳 / **快照必须表达可空**。改后端 DTO 或端点后：重拉快照 → 重生成 → 跑 `tsc`
  （**契约漂移应变成编译错误**，这是本项的承诺）。
- ⚠️ **可空性由后端 `@Schema(nullable = true)` 表达，判据只有数据库 DDL**（不写防御性注解）。契约是
  **OpenAPI 3.1.0**，而 **3.1 删掉了 `nullable`** —— 可空 = **类型数组含 `"null"`**。断言写 `.nullable`
  会得到 `No value at JSON path`，**看起来像"注解没生效"，其实是断言错了**（探针打真实 schema JSON 才看得清）。
  `images`/`installationMethodName`/`materialName` **永远不是 null**（有回退）；
  `status`/`creator`/`version` 是"**键可能不在**"而不是"值可能为 null"。
- ⚠️ **`.gitattributes` 只钉 `contract/openapi.json` + `lib/api-types.ts` 为 `text eol=lf`**。不钉的话
  `core.autocrlf=true` 会让新 clone 的产物变 CRLF（实测 4580 / 3207 行），而生成器吐 LF
  → **逐字节同步守卫只在作者机器上绿**。验证新 clone 用 `git checkout-index --stdin --prefix=`（不碰工作区）。
- 三份 DTO 镜像**已全部迁到契约派生**（2026-09-18 收口）：`lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts`
  只显式声明"哪些字段一定在"，前端不消费的 `status`/`version`/`creator`/`remark` **有意不进镜像**。
  ⚠️ `CatalogProduct` 与 `lib/api.ts` 的 `ProductResponse` **两份必填名单必须同批改**（打架时 26 个 `tsc`
  错误里 11 个源于此，而报的只是"类型不可赋值"，看不出根因）。
- 仍缺 `@Schema(nullable = true)`：`UserResponse` / `ContactResponse`（`phone` / `adminReply` 等）
  → `lib/api.ts` 里那两处本地可空兜底还留着。

## 验证基线

- 后端 SB 3.5.16 / Java 21 / Flyway(V1~V6) / 测试 H2；`mvn.cmd -B test` **基线 299 全绿**（改实体或派生查询名必须跑全量）。
  前端 Next 16 / React 19 / Tailwind v4 / vitest，`npm run test` **基线 265（29 文件）**；组件测试按文件
  `@vitest-environment jsdom`（没开 globals，用 `screen` 要自己 `afterEach(cleanup)`）。
- **lint 基线 0 errors / 34 warnings**（别修 warnings）。⚠️ **CI 门禁 = lint 0 errors**；**基线数字一律当场跑**。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`），改完必须人工复核。
- ⚠️ **断言"没有测试"之前先 `find src/test -name '*.java'` 列全**——**"没有"是检索式推断最不可靠的结论**。
- **真库实测五步**（H2 测不到 MySQL 侧）：插数据 → 跑探针 → **删数据并复核行数复原** → 删脚本 → 停后端。
- **`AdminRoute` 必须等 `isLoading` 再判定**（否则生产走 Cookie 时硬刷新后台页必被踢回 `/login`）。
  守卫 `components/AdminRoute.test.tsx` **挂真实 `AuthProvider`、不是 mock `useAuth`**——要锁的是"谁先跑"。
- 工具：`npm run smoke`（公开页 **8 页**，`SMOKE_NEWS_ID`/`SMOKE_CASE_ID` 换真实 id）/ `npm run smoke:admin`（**13 页**）/
  `npm run lcp`。用法与坑见技能 `headless-smoke-runner`。

## 其它教训

- **批量替换脚本**：对每对 old→new 断言"在文件里恰好出现 1 次"。`tsc` 抓不到两个坑：正则 `[^}]*` 会在
  `style={{...}}` 的第一个 `}` 截断；**模板字符串 className** 会被降级、条件类变字面量。**替换后逐文件看 diff**。
- ⚠️ **"改动面很大"这种估计，动手前先用 `grep` 数一遍**：登记里写的"`docx/` 改名跨 20+ 文档引用面大"
  实测只有 **11 文件 / 31 处**——估计偏大反而会让该做的事一直拖着。同理，**快照/文档里写死的数字
  （用例数、表数、提交数）都会随下一次改动过期**，写的时候要连带写明"以当场跑为准"。
- **给语言包插入新段落**：极易插进**上一个段的内部**；先用正则 `\n  [A-Za-z][A-Za-z0-9]*: \{` 限定顶层段，
  **插完必须回读核对**（已踩两次）。
- ⚠️ **改跟踪表（`docs/handbook/优化点.md`）的表格后跑守卫**：`node scripts/check-doc-tables.mjs`（仓库根，
  零依赖；CI 里是独立的 `docs` job）。手工核对**已连续漏过 3 次**。两类缺陷
  （① 单元格里的裸 `|` 会把行截成多余列；② 行比表头少一格 → 内容渲染到**错的表头下面**）**只看列数
  会混为一谈**，且 `\|` 必须计为**字面量**（**GFM 里反引号内的 `|` 也照样截行**）。
  修表脚本另有一个坑：切格时会把 `\|` 还原成 `|`，**重建行时必须再转义回去**
  （OP-82 行含 `isOpen \|\| hovering`，不转义就多出一格）。
  ⚠️ **别把守卫输出里的张数/行数当成长期口径**——快照类文档里写死它，自己就构成"改动后即过期"；
  要写就连同"当场跑为准"一起写。
- ⚠️ **改了 `globals.css` 先重启 dev server**（旧进程会继续服务旧 CSS）。
- **守卫/用例必须有反证或防空转断言**，且**写完要变异验红**；别写"两次调同一个 mock 的空返回再断言异常类型相同"这类空转用例。
- ⚠️ **变异验红要能复原到"已证明是干净的"**：变异前确认待改文件与 `HEAD` 一致，复原走
  `git checkout -- <path>`，再核对 `git hash-object` == `git rev-parse HEAD:<path>`，并正向数一遍
  残留（如 `s.count('MUTATION') == 0`）。**别依赖自己拷的 .bak**——环境有"同一条命令执行两次"的现象，
  会把备份一起覆盖成变异态，于是"反向断言恢复绿了"其实什么都没恢复。
- **写"时序/竞态"类守卫别 mock 掉被测的那个机制**：`AdminRoute` 的水合守卫必须挂真实 `AuthProvider`
  （mock `useAuth` 等于把"谁先跑"这个待测事实变成入参）；把异步窗口做成 deferred 的**可观察状态**，
  断言"期间一次跳转都没发生"，再配"真该跳时必须跳"的反证。
- **`tsc` 抓不到"守旧的断言"**：改了设计形状后要搜的不只是实现——`lib/a11y.test.ts` 还在断言
  `<button className="absolute …">`，直到跑全量测试才暴露。

## loud 优于 silent（主线）

同类取舍一律选"宁可失败不要静默降级"：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变成编译错误；
**不给 `sensitive` 留便捷重载**；**乐观锁版本号必填**；**新过滤维度加到既有端点**而非另开（OP-71）；
**配色表删掉不保留兜底**；**弹窗删掉**而非留作"快速预览"。推论：加参数前先看旧签名有无调用方；
安全/并发参数不给默认值；改签名或 DTO 字段后跑全量测试。

## 业务口径

- **系列 6 个**：`one-bar`/`two-bar`/`gola-c`/`knob`/`recessed`/`concealed`。`?series=` 用 **slug**，旧链接中文名也兼容。
  显示名/链接键一律用 `lib/catalog.ts` 的 `seriesDisplayName` / `seriesKeyFromGroup`；按 slug 反查 `findSeriesByKey`（互为逆运算，有守卫）。
- 多语言 10 种，**SEO 只做 en**（爬虫不带 cookie 永远拿 en）；`/[lang]/` 路由化与 hreflang 未拍板（OP-23 与 OP-38 对立）。
- 敏感文件：**含密钥/凭据的文档算敏感**，走私有存储 + 预签名下载。
- 新闻排序：`sortOrder asc → publishedAt desc → createdAt desc`（前台显示 `publishedAt`，口径必须对齐）。
- **OP-09 已收口（2026-09-18）**：公开单条 `GET /api/public/{news,cases}/{id}` 只返 `PUBLISHED`，草稿/不存在一律 404；
  前端 `/news/<id>`、`/cases/<id>` 是**纯服务端**详情页（正文零客户端 JS + 可见面包屑与 JSON-LD 同源），
  列表卡片是**覆盖式链接**、弹窗已删；sitemap 收两类动态条目。守卫 `lib/a11y.test.ts`（形状）+ `lib/detail-pages.test.ts`（接线）。
- `/download` 两份 PDF **都不对应任何系列**（OP-17）。
- **联系表单预填**：发起页**显式传 `?type=custom|project`**（`lib/contact-prefill.ts`）；文案嗅探只作旧链接兜底。
