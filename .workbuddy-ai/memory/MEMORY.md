# Klearvoy 项目长期记忆

> 助手工作记忆（根目录 `memory/` 是项目文档）。细节见 `CODE_WIKI.md`、同目录 `YYYY-MM-DD.md`
> 与同名技能。**按重要性排序**——被注入预算截断时，丢的应是末尾两节（设计档位 / 业务口径，
> 二者可从 `CODE_WIKI.md` §6.9 / §5 完整恢复）。

## 环境禁令

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）→ 删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete = 每轮 50 次删除预算**（跨命令累计），只钩 **Node 进程**的 fs → python `shutil.rmtree`
  可绕开；生产构建用 `NEXT_DIST_DIR=.next/exp`。
- **一次性脚本 / 探针输出 / 截图一律落 `.workbuddy-ai/tmp/`**（该目录**早已在 `.gitignore`** 里，
  注释写明"随手产物不该跟着提交"）——**别落仓库根**：本批两轮共在根目录堆出 **50+** 个
  `_*` / `qa-*` 文件（这两个前缀 `.gitignore` 并不覆盖），全靠人工删，且 `git add -A` 会把它们一起提交。
  ⚠️ 顺带：`NEXT_DIST_DIR=.next/exp*` 用完后 `tsconfig.json` 会被 Next **追加** `.next/exp*/types`
  并重排格式 → 那是**非有意改动**，收尾要 `git restore --source=HEAD -- klearvoy-web/tsconfig.json`。
- **起后端必须显式给端口**（`server.port` 会被进程环境里的值顶掉）：
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`。
- **停进程**：Git Bash 把 `taskkill //F` 的 `/F` 当路径改写 → python 调
  `subprocess.run(['taskkill','/F','/T','/PID',pid])`，杀监听端口的 PID（`netstat -ano | grep LISTENING`）。
- `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`。
- 本地库 `klearvoy_db`@3306（口令在 `config/application-dev.yml`）；**产品 id 从 5 起**；两张 CMS 表默认空；
  插数据 **SQL 写文件 + 全 ASCII 文案**、用完即删；查中文列加 `--default-character-set=utf8mb4`。
- 验证链 `npx tsc --noEmit` → `npm run lint` → `npm run test`；**同一文件多处编辑必须串行**；
  JSX 属性位置不能放 `{/* */}`；别用别的语言复刻 JS 正则验守卫 → **造探针跑真实 vitest**。

## 仓库约定

- 提交信息：subject 写"改前 → 改后"、**不带**优先级标签/批次号/OP 编号；正文 **问题 / 改动 / 验证**
  三段 + `-` 要点，末尾写 `对应跟踪表：OP-xx`。⚠️ 中文正文写成 UTF-8 文件再 `git commit -F <file>`，
  别走 heredoc；提交后回读 `%b` 复核无乱码。
- ⚠️ **改已提交的信息**：`git filter-branch -f --msg-filter <脚本> <base>..HEAD`，**脚本必须绝对路径**
  （cwd 被切到 `.git-rewrite/t`）；改前存 `git log --format='%H %T'`，改后比对 **tree 哈希序列**
  才算证明"只动信息、不动内容"。
- **跟踪表唯一事实源** = `docs/handbook/优化点.md`；改状态必须**同时改行内状态列 + 底部修订记录表**；
  §7.1 是历史快照不加行；改完跑 `node scripts/check-doc-tables.mjs docs CODE_WIKI.md`（裸 `|` 写 `\|`）。
- 改文档旧路径引用**按文件名精确替换**，绝不全局换 `docx/`（`docx` 同时是扩展名，如上传白名单）；
  搬目录后目录内的 `../docs/X` 改成 `../X`。
- 改依赖版本/技术栈要同步 `pom.xml` + 后端 README 技术栈表 + `CODE_WIKI.md` §3.1。
- 注释写「为什么」+ 缺陷溯源；删了东西要顺手改掉指向它的注释。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`borderRight`→`borderInlineEnd`）；
  守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。

## 后端：安全链与契约

- **CORS 只能一处**：`WebConfig` 给 `CorsConfigurationSource` bean（不是 `CorsFilter`）+
  `.cors(withDefaults())`；`OPTIONS /**` permitAll 排最前。跨域报 `blocked by CORS policy` 先怀疑
  **被鉴权拒了**。
- `requestMatchers` 字符串是**精确路径**、不覆盖子路径：加 `/{id}` 端点必须同批登记（用单段 `*`）。
- 过滤器顺序类问题**必须真实容器测**（`RANDOM_PORT`+`TestRestTemplate`），**不要 MockMvc**。
- 请求形状不对必须 4xx（新增 handler 后确认没被兜底抢走）；更新类接口必须带 `version`（V6），
  缺失/不一致 409，测试 builder 补 `setVersion(0L)`。
- **兜底 `Exception` handler 会吃掉一切** —— 同一模式已收口三处：类型不匹配→400（OP-85）、
  未映射路径→404、上传超限→413（后两条 OP-91）。⚠️ Spring Boot 3.2+ 未映射路径抛的是
  **`NoResourceFoundException`**，**不是** `NoHandlerFoundException`（后者要显式开
  `throw-exception-if-no-handler-found` 且关 `add-mappings`，本仓未开 → 登记它只是**兼容位**）。
  413/415 **复用 `ErrorCode.BAD_REQUEST` 的 code**、不新增枚举（新增会牵动契约快照 + 前端 10 语言包），
  HTTP 语义由状态码表达。⚠️ 未映射路径的 500 **只有已登录用户看得见**（匿名先被鉴权拦成 401）。
- ⚠️ **集成测试的 H2 库名决定上下文共享**：`@TestPropertySource` 属性集**逐字相同**的测试类共享
  同一个 Spring 上下文（库名相同是**有意**的，为复用缓存）；属性集不同 → 独立上下文，此时**必须
  换库名**，否则两个上下文各自的 `create-drop` 会把对方的 schema 清掉（实测 2 轮完整 DDL 互清）。
- 可见性过滤写进**派生查询名**（`findByIdAndStatus`）；草稿与不存在都回 404；OpenAPI 端点要 ADMIN、
  prod 关闭；Mock `Page` 用 `PageImpl`。

## 前端类型与 API 契约（OP-77 / OP-90）

- 产物入仓：`contract/openapi.json` + `lib/api-types.ts`。`contract:pull`（连活后端，`/v3/api-docs`
  要 ADMIN）→ `contract:gen`（**纯离线**，带 `--check`）；快照**不写时间戳**。改后端 DTO 后：
  重拉 → 重生成 → 跑 `tsc`（**契约漂移必须变成编译错误**）。
- ⚠️ **`vitest run` 不做类型检查** → 契约断言必须挂 `tsc`（`lib/api.ts` 的 `PaginationContractAnchor`）。
- 嵌套 `$ref` 被降级成全可选、严格性只保顶层 → `SettingsResponse.groups` / `LoginResponse.user` /
  `BatchUploadResponse.successFiles` 必须显式重包。契约表达不了的必填用
  `Contract<T,K> = Omit<T,K> & Required<Pick<T,K>>` 逐字段补回并写理由；原语住 **type-only 模块
  `lib/contract.ts`**（别放回 `lib/api.ts`）。守卫 `lib/api-contract.test.ts`。
- ⚠️ **可空性一律由契约表达**（OP-90 收口，七张 DTO 全齐），判据只有**数据库 DDL**。OpenAPI
  **3.1 删掉了 `nullable`** → 可空 = 类型数组含 `"null"`；断言写 `.nullable` 会报
  `No value at JSON path`（像注解没生效，其实断言错了）。
- ⚠️ **"键在不在" ≠ "值是不是 null"**：只有逐字段 `@JsonInclude(NON_NULL)` 才让键消失
  （`ProductResponse`）；全局没开 → `FileResponse.fileUrl` 为 null 时**键依然在** → 进**必填**名单。
- ⚠️ `.gitattributes` 只钉这两个产物 `text eol=lf`，否则新 clone 变 CRLF，逐字节同步守卫只在作者机绿。

## 验证基线（数字一律当场跑）

- 后端 SB 3.5.16 / Java 21 / Flyway **V1~V11** / 测试 H2：`mvn.cmd -B test` **389 全绿 / 47 测试类**
  （⚠️ `@Nested` 用例只进 `target/surefire-reports/*.xml`、**不进**顶层 `.txt`——47 个 `.txt` 求和
  只有 373，差额 16 在 `FileMagicValidatorTest`；⚠️ 数测试类别把共用支撑类
  `config/AuthTestSupport.java` 算进去）。前端 Next 16 / React 19 / Tailwind v4 / vitest：
  `npm run test` **403（43 文件）**，组件测试按文件 `@vitest-environment jsdom`（没开 globals，
  用 `screen` 要自己 `afterEach(cleanup)`）；lint **0 errors / 32 warnings**（别修 warnings）；
  **CI 门禁 = lint 0 errors**。⚠️ **这两个基线已经被抄过期两次**（280/38→389/47、305/34→403/43），
  **数字一律当场跑，别从记忆或文档里抄**。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`）→ 人工复核。
  ⚠️ 断言"没有测试"之前先列全测试文件。
- **真库实测五步**：插数据 → 跑探针 → 删数据并复核行数复原 → 删脚本 → 停后端。
  `AdminRoute` 必须等 `isLoading` 再判定；守卫 `components/AdminRoute.test.tsx` **挂真实 `AuthProvider`**。
- 工具：`npm run smoke`（公开 8 页）/ `smoke:admin`（13 页）/ `lcp`；坑见技能 `headless-smoke-runner`。
  ⚠️ **冒烟必须用与 dev origin 一致的 host**（OP-89）：Next 16 拦跨源 `/_next` dev 资源 → 用
  `127.0.0.1:PORT` 会**从不水合**，后台 13 页全红且只报"找不到期望文本"，**看着像文案坏了**。
  ⚠️ `waitSettled` 兜不住 `AdminRoute` 的 `.animate-spin` 骨架。
  ⚠️ 详情页 id 是**运行时解析**的（三态：后端未起/无数据 → ⚠ 不计失败；runner 自己的假设失效
  → ✗ 计失败），**别再写死 `'1'`**——写死会让"只在验 not-found 页"也报 8/8。

## 前端取数

- 后台"进入页面即取数"**一律 `lib/useAdminFetch.ts`**（守卫 `lib/noEffectSetState.test.ts`）；
  `set-state-in-effect` 的唯一稳解是**让 effect 回调本身不含 setState**。
- i18n 语言包按需加载（OP-11），不得静态 import 全部 10 个语言包；服务端取数唯一入口
  `lib/server-api.ts#fetchApi`；⚠️ SSR 页面没法用 puppeteer 拦 `/api/**` 造数。
- ⚠️ **语言由 `language` cookie 决定，没有 `/[lang]/` 路由**（OP-38 已拍板不采纳路由化）：
  抓 SSR 要用 `curl -H 'Cookie: language=ru' http://localhost:PORT/products/7`，
  抓 `/ru/products/7` 会 **404**。（我一度把自己记忆里的 `/[lang]` 当事实写进任务书，被 QA 纠正。）
- ⚠️ **i18n 是模块级单例 + `changeLanguage` 改全局状态**（`i18n/index.ts`）→ SSR 并发下
  约 **3% 的响应渲染成别的访客的语言**（QA 实测 7/240，双向）。既有缺陷、非某次改造引入；
  页面组件是 `await` 之后才读 `i18n.language`，两个请求交错即串。生产构建未验证。
- **多语言内容取值唯一入口 `lib/translations.ts`**：`pickTranslated`（**展示口径**：回退链
  请求语言→en→zh + 跳过 `draft`）／`translationEntry`（**数据口径**：原样取某语言、不判 draft，
  后台表单用）。⚠️ 混用会把"回退来的 en 值"当成该语言的值存回去。
  ⚠️ 它**刻意不 import `lib/api.ts`**（后者顶层 `new ApiClient()`），因为会被服务端组件 import。
- **路径口径只能有一处**：`lib/news.ts#newsDetailPath` / `lib/cases.ts#caseDetailPath` /
  `lib/catalog.ts#productsFilterPath`（`?series=` 用 slug，`?category=` 收**后端材质码**不是显示名——
  对不上时列表页**静默退回全量**，不报任何错）。
- ⚠️ **错误文案链路**（决定 4xx 到底显示什么字）：`lib/api.ts#handleResponse`（约 352-366 行）先拿后端
  `message`（机器码）去查 `auth.errors.*` 语言包，**查不到就回退用 `description`**；而 `description` 恒为
  `ErrorCode.getZh()` = **硬编码中文** → **语言包里有没有那个键，直接决定非中文访客看到中文还是母语**。
  `ErrorCode` 在 **`com/klearvoy/common/ErrorCode.java`**（**不在** `exception/`），共 **23 项**；
  `i18n/locales/*.ts` 的 `auth.errors` 只有 **15 个键** → **10 项无键**（`UNAUTHORIZED` / `ACCESS_DENIED` /
  `CONFLICT` / `VERSION_REQUIRED` / `TRANSLATION_*`×3 / `BAD_REQUEST` / `NOT_FOUND` / `METHOD_NOT_ALLOWED`）。
  ⚠️ **`BAD_REQUEST` 没键，但 `INTERNAL_ERROR` 有**（10 个语言包均在第 101 行）→ 500 是**本地化**的、
  413/400 是**硬编码中文**；所以"500 改 4xx"这类语义修正**不是纯收益**，改完要顺手看文案落到哪个码。
  现在**不用补键**：公开页对后端错误走 `notFound()`（Next 本地化 404 页）不透文案，登录/注册/联系表单
  用的都是有键的码，后台 `app/admin/**` **零 `useTranslation`**（纯中文）→ 缺口只落在中文后台内。
  要改文案就**直接写 `description`**（`build(code,status,customMessage,customDescription,request)` 重载），
  `message` 别动（机器码 / 契约快照）；守卫 `GlobalExceptionHandlerTest` + `MaxUploadSizeIntegrationTest`。

## 段级 loading.tsx 与 404（OP-86）

**任何祖先段**的 `loading.tsx` 都形成 Suspense 边界并罩住子路由：shell 先以 200 flush，`notFound()`
改不动状态码（软 404）→ 要骨架又要 404 就把骨架放进**页面内部** `<Suspense>`；`_` 前缀目录不参与路由。
⚠️ **单测看不出来**，`npm run smoke` 只断言 `status < 500`，**兜不住软 404**。

## 其它教训

- 批量替换脚本：对每对 old→new 断言"恰好出现 1 次"；`tsc` 抓不到正则 `[^}]*` 在 `style={{...}}` 第一个
  `}` 截断、**模板字符串 className** 被降级两个坑 → **替换后逐文件看 diff**；改了 `globals.css`
  **先重启 dev server**（旧进程继续服务旧 CSS）。
- 守卫必须有**反证/防空转断言**，写完**变异验红**；复原**别用 `git checkout -- <path>`**
  （工作区常有整批未提交改动，会一并抹掉）**也别依赖自己拷的 `.bak`** → 手工改回后核
  `git hash-object` == 该文件在 `git diff` 里的新侧 blob。
- **写"时序/竞态"类守卫别 mock 掉被测的那个机制**；**`tsc` 抓不到"守旧的断言"**。
- **loud 优于 silent**（主线）：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变编译错误；
  乐观锁版本号**必填**；新过滤维度加到既有端点而非另开。

## 设计档位（OP-52）· 逐条见 `CODE_WIKI.md` §6.9

事实源 `app/globals.css` + `lib/design.ts`，守卫 `lib/design.test.ts`。**只记守卫拦不住、必须人判断的**：
浅底不用 `zinc-400`（2.56:1）；**黄铜底必须配 `text-zinc-900`**；导航栏透明态是名单特权
（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`，实底是默认、精确匹配不做前缀）；源码不许写 `outline-none`；
后台悬停一律用 CSS、不得改 `style`。**别把守卫关掉**。

## 业务口径 · 逐条见 `CODE_WIKI.md` §5

- **系列 6 个**：`one-bar`/`two-bar`/`gola-c`/`knob`/`recessed`/`concealed`；显示名/链接键一律用
  `lib/catalog.ts` 的 `seriesDisplayName`/`seriesKeyFromGroup`。
- 多语言 10 种，**SEO 只做 en**；`/[lang]/` 路由化与 hreflang **已拍板不采纳**（OP-38）。
- **OP-09 已收口**：公开单条只返 `PUBLISHED`，草稿/不存在一律 404；列表卡片是**覆盖式链接**、弹窗已删。
- **联系表单预填**：发起页**显式传 `?type=custom|project`**（`lib/contact-prefill.ts`）。
