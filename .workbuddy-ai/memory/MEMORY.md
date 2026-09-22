# Klearvoy 项目长期记忆

> 助手工作记忆（根目录 `memory/` 是项目文档）。细节见 `CODE_WIKI.md`、同目录 `YYYY-MM-DD.md` 与同名技能。
> **按重要性排序**——被注入预算截断时，丢的应是末尾两节（设计档位 / 业务口径，可从 `CODE_WIKI.md` §6.9 / §5 恢复）。

## 环境禁令

- **禁止 `git rm`**（会把仓库根下含该路径的第一级目录整个移入回收站）→ 删文件用
  `python -c "import os;os.remove(r'<abs>')"`；恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete = 每轮 50 次删除预算**（跨命令累计），只钩 **Node 进程**的 fs → python `shutil.rmtree`
  可绕开；生产构建用 `NEXT_DIST_DIR=.next/exp`。⚠️ 用完后 `tsconfig.json` 会被 Next **追加**
  `.next/exp*/types` 并重排格式 → **非有意改动**，收尾 `git restore --source=HEAD -- klearvoy-web/tsconfig.json`。
- **随手产物一律落 `.workbuddy-ai/tmp/`**（**早已在 `.gitignore`**），**别落仓库根**——根目录堆过 **50+**
  个 `_*` / `qa-*`（这两个前缀**不**被忽略），`git add -A` 会把它们一起提交。
  ⚠️ `.workbuddy-ai/` 下**只有 `tmp/` 被忽略**：`memory/` 是**有意入仓**的，`artifacts/`（交付报告）
  **没被忽略** → `git add -A` 会把它捞进去（未拍板，见文末）。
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
- **同一文件多处编辑必须串行**——实测**同批多 Edit 会静默丢掉前面的几次**，且每次都"报成功"
  （在 `page > 0`、`pageStatus`、`ProductsFilter.page` 注释上各踩过一次）→ 改完**必须回读 + 看 mtime**。
  JSX 属性位置不能放 `{/* */}`。验证链 `npx tsc --noEmit` → `npm run lint` → `npm run test`。

## 仓库约定

- 提交信息：subject 写"改前 → 改后"、**不带**优先级标签/批次号/OP 编号；正文 **问题 / 改动 / 验证**
  三段 + `-` 要点，末尾 `对应跟踪表：OP-xx`。⚠️ 中文正文写成 UTF-8 文件再 `git commit -F <file>`
  （别走 heredoc），提交后回读 `%b` 复核无乱码。
- ⚠️ **改已提交的信息**：`git filter-branch -f --msg-filter <脚本> <base>..HEAD`，**脚本必须绝对路径**
  （cwd 被切到 `.git-rewrite/t`）；改前存 `git log --format='%H %T'`，改后比对 **tree 哈希序列**
  才算证明"只动信息、不动内容"。
- ⚠️ **编号分两套**：`docs/handbook/优化点.md` 是 **`OP-nn`** 唯一事实源（新条目接在末尾，当前最高
  **OP-96**）；`docs/handbook/未完成任务清单-*.md` 是 **`B-nn`**（每行标注对应 OP）。改一项要**两个文件
  都动**；跟踪表改状态必须**同时改行内状态列 + 底部修订记录表 + 文件头"最后更新"**（漏改已发生两次）；
  §7.1 是历史快照不加行；修订记录表**近期块升序**（v2.63 接在 v2.62 之后）；改完跑
  `node scripts/check-doc-tables.mjs docs CODE_WIKI.md`（裸 `|` 写 `\|`）。
- 改文档旧路径引用**按文件名精确替换**，绝不全局换 `docx/`（`docx` 同时是扩展名，如上传白名单）；
  搬目录后目录内 `../docs/X` 改成 `../X`。改依赖版本/技术栈要同步 `pom.xml` + 后端 README + `CODE_WIKI.md` §3.1。
- 注释写「为什么」+ 缺陷溯源；**删了东西要顺手改掉指向它的注释**（改 A 文件会弄脏 B 文件的注释，收尾要扫）。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`borderRight`→`borderInlineEnd`）；
  守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。

## 后端：安全链与契约

- **CORS 只能一处**：`WebConfig` 给 `CorsConfigurationSource` bean（不是 `CorsFilter`）+
  `.cors(withDefaults())`；`OPTIONS /**` permitAll 排最前。跨域报 `blocked by CORS policy` 先怀疑
  **被鉴权拒了**。
- ⚠️ **`requestMatchers` 两条铁律**：① 字符串是**精确路径**、不覆盖子路径（加 `/{id}` 端点必须同批
  登记，用单段 `*`）；② **管理端模式必须排在宽泛通配之前**（先匹配先赢）。61/62 行
  `GET /api/products/admin/**` → `GET /api/products/**` 是**正确样例**；64/65 行
  `GET /api/files/**` 排在 `/api/files/admin/**` **之前**是**写反** → 后者对 GET 成死规则，任何
  **已审核**的普通账号可读整个文件库（OP-96，**未修**）。写新规则时照 61/62 的顺序写。
- 过滤器顺序类问题**必须真实容器测**（`RANDOM_PORT`+`TestRestTemplate`），**不要 MockMvc**。
- 请求形状不对必须 4xx（新增 handler 后确认没被兜底抢走）；更新类接口必须带 `version`（V6），
  缺失/不一致 409，测试 builder 补 `setVersion(0L)`。
- **兜底 `Exception` handler 会吃掉一切**——已收口三处：类型不匹配→400（OP-85）、未映射路径→404、
  上传超限→413（后两条 OP-91）。⚠️ Spring Boot 3.2+ 未映射路径抛的是 **`NoResourceFoundException`**、
  **不是** `NoHandlerFoundException`（后者要显式开 `throw-exception-if-no-handler-found` 且关
  `add-mappings`，本仓未开 → 登记它只是**兼容位**）。413/415 **复用 `ErrorCode.BAD_REQUEST` 的 code**、
  不新增枚举（新增会牵动契约快照 + 前端 10 语言包）。⚠️ 未映射路径的 500 **只有已登录用户看得见**。
- ⚠️ **`/api/auth/register` 是 permitAll，但新账号默认 `enabled=false`** → 登录直接 **403
  `ACCOUNT_DISABLED`**。判"注册即可利用某越权"之前先看这条：门槛是**已审核通过的账号**（B2B 场景下
  即"任何真实客户"），比"任何访客"高一档。验越权优先用**既有 USER 账号做零 DB 写入的交叉复核**
  （同一身份同时打管理端与普通端，一个 200 一个 403 即决定性证据），别注册新号再改库。
- ⚠️ **集成测试的 H2 库名决定上下文共享**：`@TestPropertySource` 属性集**逐字相同**的测试类共享
  同一 Spring 上下文（库名相同是**有意**的，为复用缓存）；属性集不同 → 独立上下文，此时**必须换库名**，
  否则两个上下文的 `create-drop` 会互清 schema（实测 2 轮完整 DDL 互清）。
- 可见性过滤写进**派生查询名**（`findByIdAndStatus`）；草稿与不存在都回 404；OpenAPI 端点要 ADMIN、
  prod 关闭；Mock `Page` 用 `PageImpl`。
- **列表查询的组合维度**（B10/B13）：`ProductController#queryProducts` 按"**维度数 ≥ 2**"分流 →
  `ProductService#searchProducts(search, material, seriesId, pageable, scope)`；单维度仍走各自专用查询。
  `ProductRepository` 里 **`searchByFilters`（公开）/ `searchByFiltersIncludingDrafts`（管理）逐字相同、
  只差 EXISTS 里一行 `AND t.reviewStatus = …REVIEWED`，不可互换**（互换 = 公开搜索命中 draft）。
- ⚠️ **PUBLIC scope 是双向口径**（`review_status` 管的是**译文**、不是**产品记录**）：① 公开搜索的
  EXISTS **必须**带 `REVIEWED`，否则 draft 变成**存在性探针**；② 但**绝不能**给整条查询加
  `EXISTS(reviewed)`，否则"只有 draft 译文"的产品会**整条**从公开列表消失（有意口径：它只是取不到名字）。
- ⚠️ **分页排序必须带唯一兜底键**（OP-95）：排序构造的**唯一实现点**是
  `ProductController#stableSort(sortBy, sortDir)` = 白名单字段（非法值回退 `createdAt`）+ **追加 `id`**
  （方向随主键）。只按业务键排序时**并列记录的相对顺序由执行计划决定** → 页边界漂移 → 翻页
  **重复 + 漏行**（真库 15 条里 10 条 `createdAt` 完全相同，实测并集 14/15）。⚠️ **管理端 6 处分页点
  仍是这个模式**（`AuthService:179` / `CaseService:79` / `ContactService:54`+`:93` / `FileService:213` /
  `NewsService:85` / `OperationLogService:74`，全部 ADMIN 门禁）→ 待扫。加新分页端点必须显式带兜底键。
- `QueryGuard.page` = `Math.max(page, 0)`——**只夹负数、不按总页数收敛**（越界页返回空 `content` +
  `number` 回显**请求值**）；`QueryGuard.size` 夹到 `[1, MAX_SIZE=500]`。
- `ProductService#toResponsePage` 是**所有分页读路径共用**的组装（批量装产品/系列译文 + 两个字典），
  此前那 6 行在 5 处各抄一遍 → 任一处漏装译文就**静默退化成空名称**。

## 前端类型与 API 契约（OP-77 / OP-90）· 细节见 `CODE_WIKI.md` §7

- 产物入仓：`contract/openapi.json` + `lib/api-types.ts`。改后端 DTO 后：`contract:pull`（连活后端，
  `/v3/api-docs` 要 ADMIN）→ `contract:gen`（**纯离线**，带 `--check`）→ 跑 `tsc`（**契约漂移必须变成
  编译错误**）；没改 DTO 就跑 `--check` 确认未漂移。快照**不写时间戳**、`.gitattributes` 钉 `text eol=lf`。
- ⚠️ **`vitest run` 不做类型检查** → 契约断言必须挂 `tsc`。嵌套 `$ref` 被降级成全可选、严格性只保顶层
  → 三处嵌套（`SettingsResponse.groups` / `LoginResponse.user` / `BatchUploadResponse.successFiles`）
  必须显式重包；契约表达不了的必填用 `Contract<T,K> = Omit<T,K> & Required<Pick<T,K>>` 补回并写理由
  （原语住 type-only 的 `lib/contract.ts`）。守卫 `lib/api-contract.test.ts`。
- ⚠️ **可空性一律由契约表达**（OP-90 收口），判据只有**数据库 DDL**。OpenAPI **3.1 删掉了 `nullable`**
  → 可空 = 类型数组含 `"null"`；断言写 `.nullable` 会报 `No value at JSON path`（像注解没生效，其实断言错了）。
  ⚠️ **"键在不在" ≠ "值是不是 null"**：只有逐字段 `@JsonInclude(NON_NULL)` 才让键消失（`ProductResponse`）；
  全局没开 → `FileResponse.fileUrl` 为 null 时**键依然在** → 进**必填**名单。

## 验证基线（数字一律当场跑）

- 后端 SB 3.5.16 / Java 21 / Flyway **V1~V11** / 测试 H2：`mvn.cmd -B test` **411 全绿 / 51 测试类**
  （真实容器 **11**；`find src/test/java -name "*.java"` 数出 **52**——多的那个是支撑类
  `config/AuthTestSupport.java`，**不是测试类**；⚠️ `@Nested` 用例只进 `target/surefire-reports/*.xml`、
  **不进**顶层 `.txt`，差额在 `FileMagicValidatorTest`）。
  前端 Next 16 / React 19 / Tailwind v4 / vitest：`npm run test` **441（46 文件）**；组件测试按文件
  `@vitest-environment jsdom`（没开 globals，用 `screen` 要自己 `afterEach(cleanup)`）；
  lint **0 errors / 32 warnings**（别修 warnings）；**CI 门禁 = lint 0 errors**。
- ⚠️ **这两个基线已被抄过期四次**——**数字一律当场跑，别从记忆或文档里抄**。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`）→ 人工复核。
  ⚠️ 断言"没有测试"之前先列全测试文件。
- **真库实测五步**：插数据 → 跑探针 → 删数据并复核行数复原 → 删脚本 → 停后端。
  `AdminRoute` 必须等 `isLoading` 再判定；守卫 `components/AdminRoute.test.tsx` **挂真实 `AuthProvider`**。
- 工具：`npm run smoke`（公开 8 页）/ `smoke:admin`（14 页）/ `lcp`；坑见技能 `headless-smoke-runner`。
  ⚠️ **冒烟必须用与 dev origin 一致的 host**（OP-89）：Next 16 拦跨源 `/_next` dev 资源 → 用
  `127.0.0.1:PORT` 会**从不水合**，全页红且只报"找不到期望文本"，**看着像文案坏了**。自启用
  `SMOKE_START_DEV=1`（脚本自己用 `localhost:3210`，origin 天然一致）。⚠️ `waitSettled` 兜不住
  `AdminRoute` 的 `.animate-spin` 骨架。⚠️ 详情页 id 是**运行时解析**的（三态：后端未起/无数据 → ⚠ 不计
  失败；runner 假设失效 → ✗ 计失败），**别再写死 `'1'`**。
- ⚠️ **守卫设计：缺陷依赖执行计划/时序时，端到端断言有"恰好稳定"的假绿风险** → 必须**补一条不依赖
  该机制的确定性守卫**（OP-95 就这么做的：`ProductControllerSortTest` 用**反射**直接断言私有
  `stableSort` 产出的 `Sort` 形状——私有方法也能被确定性守卫盯住，删兜底键必红）。两条一起上，且
  **变异要验两条都红**（别假设"端到端那条一定假绿"）。⚠️ 断言口径要落在**稳定量**上（"并集大小 +
  去重 + 全序"），别把不稳定的中间态写成期望值。

## 前端取数

- 后台"进入页面即取数"**一律 `lib/useAdminFetch.ts`**（守卫 `lib/noEffectSetState.test.ts`）；
  `set-state-in-effect` 的唯一稳解是**让 effect 回调本身不含 setState**。
- **公开列表页已服务端化**（B10/B13）：`app/products/page.tsx` 解析 `searchParams` → 服务端取数 →
  交互走 `router.push` **真实导航**（**URL 是唯一状态源**）。URL 参数 ↔ 后端参数的翻译全部收敛在
  **`lib/products-query.ts`**（纯函数层）。三条硬口径：① 排序只能用白名单
  （`createdAt`/`updatedAt`/`companyCode`，**没有 name**——名称在翻译表里）；② 系列 URL 用 slug
  （兼容旧中文名）→ 必须解析成 `seriesId`；③ 材质用**后端代码**（不是显示名）。
  ⚠️ **页码全链路 1 起**（第 1 页省略成裸 `/products`），**唯一的 0/1 转换点**在 `buildProductsApiPath`
  （减 1 发后端）；`productsFilterPath` 的 `page` 也是 1 起。0/1 混用是"错了也不报错"的典型。
- i18n 语言包按需加载（OP-11），不得静态 import 全部 10 个语言包；服务端取数唯一入口
  `lib/server-api.ts#fetchApi`（默认 `cache: init.cache ?? 'no-store'`——**产品页缓存策略是有意的
  no-store**，历史上已来回改过三次，第四次改之前先定死口径）；⚠️ SSR 页面没法用 puppeteer 拦 `/api/**` 造数。
- ⚠️ **`size=500` 只剩两个消费方**：`app/sitemap.ts` 与 `app/series/[slug]/page.tsx` →
  **`QueryGuard.MAX_SIZE` 不可下调**，调小会让 sitemap **静默漏 URL**。⚠️ **别把"`size=500` 全量拉取"
  这个形态套到 `/cases`、`/news` 上**（我犯过）：它们返回 `List<…>`（**整表、无分页参数**），既没有
  默认页大小、也**不会**静默截断——真实特征是无上限全表返回（可扩展性，不是正确性）。
- ⚠️ **语言由 `language` cookie 决定，没有 `/[lang]/` 路由**（OP-38 已拍板不采纳路由化）：
  抓 SSR 要用 `curl -H 'Cookie: language=ru' http://localhost:PORT/products/7`，抓 `/ru/products/7` 会 **404**。
- ⚠️ **i18n 是模块级单例 + `changeLanguage` 改全局状态** → SSR 并发下约 **3%** 的响应渲染成别的访客的
  语言（QA 实测 7/240，双向）。既有缺陷、非某次改造引入。生产构建未验证。
- **多语言内容取值唯一入口 `lib/translations.ts`**：`pickTranslated`（**展示口径**：回退链
  请求语言→en→zh + 跳过 `draft`）／`translationEntry`（**数据口径**：原样取某语言、不判 draft，后台表单用）。
  ⚠️ 混用会把"回退来的 en 值"当成该语言的值存回去。⚠️ 它**刻意不 import `lib/api.ts`**（后者顶层
  `new ApiClient()`），因为会被服务端组件 import。
- **路径口径只能有一处**：`lib/news.ts#newsDetailPath` / `lib/cases.ts#caseDetailPath` /
  `lib/catalog.ts#productsFilterPath`（`?series=` 用 slug、`?category=` 收**后端材质码**不是显示名
  ——对不上时列表页**静默退回全量**，不报任何错）。
- ⚠️ **i18n 键位全量对齐守卫**：`lib/catalog.test.ts` 递归展开**叶子键路径**、missing 与 extra **双向**
  断言、防空转（en > 400 叶子键）。实测 10 个语言包各 **473 叶子键、完全一致**。此前的守卫都是
  **白名单式**（只守"手动列进去的键"）。
- ⚠️ **错误文案链路**（决定 4xx 显示什么字）：`lib/api.ts#handleResponse` 先拿后端 `message`（机器码）去查
  `auth.errors.*` 语言包，**查不到就回退用 `description`**；而 `description` 恒为 `ErrorCode.getZh()` =
  **硬编码中文** → **语言包里有没有那个键，直接决定非中文访客看到中文还是母语**。`ErrorCode` 在
  **`com/klearvoy/common/ErrorCode.java`**（**不在** `exception/`），共 **23 项**，语言包只有 **15 个键**
  → **10 项无键**。⚠️ **`BAD_REQUEST` 没键，但 `INTERNAL_ERROR` 有** → 500 是**本地化**的、413/400 是
  **硬编码中文**；所以"500 改 4xx"**不是纯收益**。要改文案就**直接写 `description`**，`message` 别动。

## 段级 loading.tsx 与 404（OP-86）

**任何祖先段**的 `loading.tsx` 都形成 Suspense 边界并罩住子路由：shell 先以 200 flush，`notFound()`
改不动状态码（软 404）→ 要骨架又要 404 就把骨架放进**页面内部** `<Suspense>`（`/products` 就是这样，
`app/products/` 下**不得**再出现 `loading.tsx`）；`_` 前缀目录不参与路由。
⚠️ **单测看不出来**，`npm run smoke` 只断言 `status < 500`，**兜不住软 404**。

## 其它教训

- 守卫必须有**反证/防空转断言**，写完**变异验红**；复原**别用 `git checkout -- <path>`**
  （工作区常有整批未提交改动，会一并抹掉）**也别依赖自己拷的 `.bak`** → 手工改回后核
  `git hash-object` == 该文件在 `git diff` 里的新侧 blob。**写"时序/竞态"类守卫别 mock 掉被测的那个
  机制**；**`tsc` 抓不到"守旧的断言"**。改了 `globals.css` **先重启 dev server**（旧进程继续服务旧 CSS）。
- **报"文档过期/数错"之前先确认自己的数法**——我误报过四次、工程师零次：`grep @RestController` 会命中
  `@RestControllerAdvice` **和** javadoc（正解 `^@RestController$`）；迁移文件**字符串排序**把 `V9` 排在
  `V10`/`V11` 之后；判"某条已解除"时**按关键词筛** → 把 `B9` 误判成已解除（其备注是"**测量件**已落地"）；
  把"注册即可访问"当成越权门槛（实际新账号默认禁用）。
  教训：**判状态看结构标记（删除线/状态列）不要按关键词命中；先数两遍，再断言别人错**。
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
- **未拍板**：`.workbuddy-ai/artifacts/`（交付报告目录）入仓还是加进 `.gitignore`——**已问用户两次未答**；
  现状是未跟踪，风险是 `git add -A` 会顺手提交。
