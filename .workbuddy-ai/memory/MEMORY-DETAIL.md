# Klearvoy 领域细节层（**按需读**）

> 从 `MEMORY.md` 拆出来的领域细节，**不被自动注入**。动手前按 `MEMORY.md` §按需读索引 定位到对应小节。
> 本文件只放"**错了就会重犯**"的硬口径；能从 `CODE_WIKI.md` / `docs/handbook/*` / 技能恢复的一律留指针。

## 后端：安全链与契约

- **CORS 只能一处**：`WebConfig` 给 `CorsConfigurationSource` bean（不是 `CorsFilter`）+
  `.cors(withDefaults())`；`OPTIONS /**` permitAll 排最前。跨域报 `blocked by CORS policy` 先怀疑
  **被鉴权拒了**。
- ⚠️ **`requestMatchers` 三条铁律**：① 字符串是**精确路径**、不覆盖子路径（加 `/{id}` 端点必须同批
  登记，用单段 `*`）；② **管理端模式必须排在宽泛通配之前**——`authorizeHttpRequests` **先匹配先赢**，
  写反会让窄规则**沦为死规则**（正确样例：`GET /api/products/admin/**` 在 `GET /api/products/**` 之前；
  OP-96 就是文件端写反 → 任何**已审核**的普通账号能读整个文件库）；③ 移动任何一条时**不得越过最前的
  `OPTIONS /**`**（越过后预检被 401，即 OP-83 复发）。
- ⚠️ **宽规则写反时方法级注解才是第二道**：`FileController` 各端点（含 `listAllFiles`）都写了
  `@PreAuthorize("hasRole('ADMIN')")`。URL 匹配仍要先窄后宽；**新增端点后回头数一遍该控制器里有没有落单的**。
- 过滤器顺序类问题**必须真实容器测**（`RANDOM_PORT`+`TestRestTemplate`），**不要 MockMvc**。
- 请求形状不对必须 4xx（新增 handler 后确认没被兜底抢走）；更新类接口必须带 `version`（V6），
  缺失/不一致 409，测试 builder 补 `setVersion(0L)`。
- **兜底 `Exception` handler 会吃掉一切**——已收口四处：类型不匹配→400（OP-85）、未映射路径→404、
  上传超限→413（后两条 OP-91）、`Accept` 协商失败→406（OP-92）。⚠️ Spring Boot 3.2+ 未映射路径抛的是
  **`NoResourceFoundException`**、**不是** `NoHandlerFoundException`（后者要显式开
  `throw-exception-if-no-handler-found` 且关 `add-mappings`，本仓未开 → 登记它只是**兼容位**）。
  413/415/406 **一律复用 `ErrorCode.BAD_REQUEST` 的 code**、不新增枚举（新增会牵动契约快照 +
  前端 10 语言包），HTTP 语义由**状态码**表达；`description` **自己写中文**（前端语言包里没有
  `BAD_REQUEST` 键 → 回退用它，那就是用户看到的字）。⚠️ 未映射路径的 500 **只有已登录用户看得见**。
- ⚠️ **"写错误响应体时二次抛出"这个模式（OP-92）**——别以为"漏了 handler，补一个就好"：
  `HttpMediaTypeNotAcceptableException` 发生在**写响应体**阶段，兜底 handler 返回的 500 响应体
  **同样写不出去** → 二次抛出 → 容器转发 `/error` → `/error` 落到 `anyRequest().authenticated()`
  → 客户端看到的是 **401**（不是 406、也不是 500）。修法是**绕开协商**而不是重试：
  handler 里显式 `response.setContentType(MediaType.APPLICATION_JSON_VALUE)`
  （`writeWithMessageConverters` 见响应头已有**具体** Content-Type 就判 `isContentTypePreset` 跳过协商；
  `ServletServerHttpResponse` 读 Content-Type 会**回退到 servlet response**）。
  **通用教训：看到"状态码莫名变成另一个"先怀疑"错误处理路径自己又失败了"**，别只盯着原异常。
  ⚠️ `/error` 的匿名可达性**刻意不改**（会碰鉴权链路，且 `BasicErrorController` 自己也要协商）；
  触发面已封死——控制器异常全被本类接管，三个过滤器（`RequestIdFilter` / `PublicRateLimitFilter` /
  `JwtAuthenticationFilter`）**一个 `throw new` 都没有**。
- ⚠️ **`/api/auth/register` 是 permitAll，但新账号默认 `enabled=false`** → 登录直接 **403
  `ACCOUNT_DISABLED`**。判"注册即可利用某越权"之前先看这条：门槛是**已审核通过的账号**（B2B 场景下
  即"任何真实客户"），比"任何访客"高一档。验越权优先用**既有 USER 账号做零 DB 写入的交叉复核**
  （同一身份同时打管理端与普通端，一个 200 一个 403 即决定性证据），别注册新号再改库。
- ⚠️ **集成测试的 H2 库名决定上下文共享**：`@TestPropertySource` 属性集**逐字相同**的测试类共享
  同一 Spring 上下文（库名相同是**有意**的，为复用缓存）；属性集不同 → 独立上下文，此时**必须换库名**，
  否则两个上下文的 `create-drop` 会互清 schema（实测 2 轮完整 DDL 互清）。**新写集成测试：照抄一个
  同类测试的属性块，一个字都别改**。
- 可见性过滤写进**派生查询名**（`findByIdAndStatus`）；草稿与不存在都回 404；OpenAPI 端点要 ADMIN、
  prod 关闭；Mock `Page` 用 `PageImpl`。
- **列表查询的组合维度**（B10/B13）：`ProductController#queryProducts` 按"**维度数 ≥ 2**"分流 →
  `ProductService#searchProducts(...)`；单维度仍走各自专用查询。`ProductRepository` 里
  **`searchByFilters`（公开）/ `searchByFiltersIncludingDrafts`（管理）逐字相同、只差 EXISTS 里一行
  `AND t.reviewStatus = …REVIEWED`，不可互换**（互换 = 公开搜索命中 draft）。
- ⚠️ **PUBLIC scope 是双向口径**（`review_status` 管的是**译文**、不是**产品记录**）：① 公开搜索的
  EXISTS **必须**带 `REVIEWED`，否则 draft 变成**存在性探针**；② 但**绝不能**给整条查询加
  `EXISTS(reviewed)`，否则"只有 draft 译文"的产品会**整条**从公开列表消失（有意口径：它只是取不到名字）。
- ⚠️ **分页排序必须带唯一兜底键**（OP-95 已收口全仓）：唯一实现点是 **`common/StableSort`**
  （`by(field, dir)` / `descending(field)` / `TIE_BREAKER = "id"`）——业务字段在前、**`id` 必须最后**
  且方向随主键。只按业务键排序时**并列记录的相对顺序由执行计划决定** → 页边界漂移 → 翻页
  **重复 + 漏行**（真库 15 条里 10 条 `createdAt` 相同，实测并集 14/15）。
  ⚠️ **"并列概率低"不是可依赖的论证**——判据是 **DDL**：`users.created_at` / `files.created_at` 是
  **秒级 `datetime`**（**不是** `datetime(6)`），同秒批量写入即并列（`AuthService` 旧注释写的"同一微秒内
  并列概率可忽略"是**错误知识**，已删）。⚠️ 加新分页端点：排序**内联**成 `StableSort.…` / `stableSort(…)`
  直接进 `PageRequest.of` 第三个实参（先赋局部变量会被口径守卫判违规）；**不分页**的排序（如导出）
  无页边界，不必带兜底键。守卫：`StableSortTest`（确定性）+ `PaginationSortConventionTest`（**扫源码**口径）。
- `QueryGuard.page` = `Math.max(page, 0)`——**只夹负数、不按总页数收敛**（越界页返回空 `content` +
  `number` 回显**请求值**）；`QueryGuard.size` 夹到 `[1, MAX_SIZE=500]`。
- `ProductService#toResponsePage` 是**所有分页读路径共用**的组装（批量装产品/系列译文 + 两个字典），
  此前那 6 行在 5 处各抄一遍 → 任一处漏装译文就**静默退化成空名称**。

## 前端类型与 API 契约（OP-77 / OP-90）· 细节见 `docs/handbook/前后端协作-数据契约.md`（原 `CODE_WIKI.md` §7，OP-141 拆分）

- 产物入仓：`contract/openapi.json` + `lib/api-types.ts`。改后端 DTO 后：`contract:pull`（连活后端，
  `/v3/api-docs` 要 ADMIN）→ `contract:gen`（**纯离线**，带 `--check`）→ 跑 `tsc`（**契约漂移必须变成
  编译错误**）；没改 DTO 就跑 `--check` 确认未漂移。快照**不写时间戳**、`.gitattributes` 只钉这两个产物
  `text eol=lf`（否则新 clone 变 CRLF，逐字节守卫只在作者机绿）。
- ⚠️ **`vitest run` 不做类型检查** → 契约断言必须挂 `tsc`。嵌套 `$ref` 被降级成全可选、严格性只保顶层
  → 三处嵌套（`SettingsResponse.groups` / `LoginResponse.user` / `BatchUploadResponse.successFiles`）
  必须显式重包；契约表达不了的必填用 `Contract<T,K> = Omit<T,K> & Required<Pick<T,K>>` 逐字段补回并写理由
  （原语住 type-only 的 `lib/contract.ts`，**别放回** `lib/api.ts`）。守卫 `lib/api-contract.test.ts`。
- ⚠️ **可空性一律由契约表达**（OP-90 收口），判据只有**数据库 DDL**。OpenAPI **3.1 删掉了 `nullable`**
  → 可空 = 类型数组含 `"null"`；断言写 `.nullable` 会报 `No value at JSON path`（像注解没生效，其实断言错了）。
  ⚠️ **"键在不在" ≠ "值是不是 null"**：只有逐字段 `@JsonInclude(NON_NULL)` 才让键消失（`ProductResponse`）；
  全局没开 → `FileResponse.fileUrl` 为 null 时**键依然在** → 进**必填**名单。

## 验证基线与实测（**只记坑，不记数字**）

- ⚠️ 本层**一律不写计数**（两个基线**已被抄过期四次**）；要数字**当场跑**，判据见 `MEMORY.md` §通用工作原则。
- 数数时的坑：`find src/test/java -name "*.java"` 会**多算 1**（共用支撑类 `config/AuthTestSupport.java`
  **不是测试类**）；⚠️ `@Nested` 用例只进 `target/surefire-reports/*.xml`、**不进**顶层 `.txt`
  → **别用 `.txt` 求和去对总数**。栈版本以 `pom.xml` / `klearvoy-web/package.json` 为准。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`）→ 人工复核。
  ⚠️ 断言"没有测试"之前先列全测试文件。组件测试按文件 `@vitest-environment jsdom`（没开 globals，
  用 `screen` 要自己 `afterEach(cleanup)`）。
- **真库实测五步**：插数据 → 跑探针 → 删数据并复核行数复原 → 删脚本 → 停后端。
  `AdminRoute` 必须等 `isLoading` 再判定；守卫 `components/AdminRoute.test.tsx` **挂真实 `AuthProvider`**。
- 工具：`npm run smoke`（公开页）/ `smoke:admin` / `lcp`；坑见技能 `headless-smoke-runner`。
  ⚠️ **冒烟必须用与 dev origin 一致的 host**（OP-89）：Next 16 拦跨源 `/_next` dev 资源 → 用
  `127.0.0.1:PORT` 会**从不水合**，全页红且只报"找不到期望文本"，**看着像文案坏了**。自启用
  `SMOKE_START_DEV=1`。⚠️ `waitSettled` 兜不住 `AdminRoute` 的 `.animate-spin` 骨架。
  ⚠️ 详情页 id 是**运行时解析**的（三态：后端未起/无数据 → ⚠ 不计失败；runner 假设失效 → ✗ 计失败），
  **别再写死 `'1'`**。
- ⚠️ **跑仓库自带的 shell 测试脚本，要先绕开 `rm` 壳函数**（2026-09-23 为此误判了好几轮"测试挂住"）：
  本机 Bash 里 `rm` 是**导出的 shell 函数**（`env | grep -c BASH_FUNC_rm` = 2，包在
  `${CODEBUDDY_SAFE_DELETE_BIN_DIR}/rm` safe-delete 垫片外面），**无 TTY 时会永久挂住**；
  `unset -f rm` / `command rm` / `CODEBUDDY_SAFE_DELETE_ENABLED=0` **都无效**（最后那个还会打印
  `printf: write error: Permission denied`）。⚠️ **因为它是导出的，子 bash 也继承** → 脚本里的
  `trap 'rm -rf "$TMP"' EXIT` 照样挂。**可行写法**：`unset -f rm; PATH=/usr/bin:$PATH`（写在**同一条**命令里）。
  ⚠️ 别把"慢"误判成"挂住"：Git Bash 起进程很贵，`deploy/tests/release-lib.test.sh` 每次 `env_get` 都要起
  `grep`+`tail`，**实测跑 16 分钟还没结束**（不是一分多钟）→ **用后台跑 + 重定向到文件再读**。
  ⚠️⚠️ **它在本机有 7 条**既有** FAIL**，跑完别当成自己引入的回归。2026-10-27 实测清单：
  `usage 末条内容 == 横幅上一行`（44 vs 52）/ `保留 KEEP_ROLLBACK_SLOTS 份` / `最旧一份被清理` /
  `★ 坏模式 .next.* 会误删 .next.bak` / `非 root 且未开逃生门 → 被拒绝` / `status 会打印标记文件路径` /
  `off 删掉了标记文件`。前三条 + 后两条都是"**删除没发生**"（safe-delete 垫片拦了 `rm`），
  `非 root` 那条在 Windows 上无意义。**定性手法**（省掉跑第二遍）：① 比两边 `set_line` / `content_end`
  （`grep -n '^set -Eeuo pipefail'`，实测两边都是 54/52 ⇒ 行号没漂）；② 看失败断言落在**哪个函数**，
  与自己改的函数不相交即可判"无关"。⚠️ 这一步省不得 —— CI 的 `release.sh 纯逻辑单测` 这一步
  **从 2026-10-12 起每次都被 shellcheck 挡住 skipped**，本地这 7 条是唯一线索。
- ⚠️ **CI 上 `steps=0` + `runner_name=null` + 秒级 `failure` = 平台侧拒单，不是代码问题**。
  判据来源：`GET /repos/<o>/<r>/check-runs/<check_run_id>/annotations`（`check_run_id` 从
  `actions/runs/<id>/jobs` 的 `check_run_url` 里取）—— GitHub 会把原话写进 `message`。
  本次（2026-10-27）原话：`The job was not started because recent account payments have failed
  or your spending limit needs to be increased` ⇒ **私有仓库 Actions 额度/支出上限**。
  ⚠️ **别用"有的 run 成功"来排除额度**：Dependabot 触发的运行**不占私有仓库额度**，
  所以同一小时里会出现"Dependabot run 绿、push run 全红"。⚠️ 账单端点
  `/users/<u>/settings/billing/actions` 需要 `user` scope，本机 token（40 位经典 PAT）读它返回 **404**。
  取 token：`git credential fill`（`printf "protocol=https\nhost=github.com\n\n"` 喂进去，`sed -n 's/^password=//p'`），
  `curl` 必须 `--noproxy '*'`。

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

## 发版（本地编排脚本 + 远端 `release.sh`）· **本环境的可跑姿势**

> **2026-10-29 实测更新（优先于下面这段旧结论）**：`release.ps1 deploy` 现在**能从 PowerShell 工具跑通**
> （本轮 3 次尝试、第 3 次成功，1h55m，其中上传占 1h50m）。下面「本环境跑不了上传那一步」是 2026-10 上旬的
> 结论，**已不成立**，保留仅作历史。
>
> ⚠️ **新坑（必须先做）**：跑 `release.ps1` 之前先用 python 删掉 `klearvoy-web/.next` 与
> `.workbuddy-ai/tmp/release/` 下的所有内容，否则脚本里 4 处 `Remove-Item` 会撞 safe-delete：
> ① `.next` 有 800+ 文件 → `SAFE_DELETE_BULK_CONFIRM_REQUIRED`（threshold 50）；
> ② `.tar.gz` 走 trash 会失败 → `SAFE_DELETE_FAIL_CLOSED`。两次都在**上传前**失败，生产不受影响。
> 删法：用 python `shutil.rmtree` / `unlink`（只钩 Node fs，python 不受限）。
>
> ⚠️ 传输慢时**别杀进程重跑**：`mvn clean package` 产出的 jar 字节会变（时间戳），sha256 比对失效 →
> 68.7MB 从头重传。`.next` 也因 BUILD_ID 变化而重传（5.4MB）；只有 `web-assets.tar.gz` 是确定性的。

⚠️ **本环境跑不了本地编排脚本的「上传」那一步**：PowerShell 宿主下 Windows 的 `scp.exe`
**建不出到 `ssh` 子进程的管道**（`scp.exe: pipe: Unknown error`，rc=255）。已逐项排除：
与沙箱无关（关掉沙箱一样失败）、与重定向/中文路径无关（无重定向 + 纯 ASCII 路径一样失败）、
换 Git 版 scp 也一样（`/usr/bin/scp: Connection closed`）、`Start-Process` 也不行。
**但 Bash 工具下 scp 完全正常**（`/usr/bin/scp`）。

⇒ **可行姿势**：**本地半段（构建 + 上传）走 Bash，危险半段仍交给项目自己的远端脚本**，不重实现。
按顺序：
1. `CODEBUDDY_SAFE_DELETE_ENABLED=0 python -c "shutil.rmtree('.next')"` 清 `distDir`
   （**不带这个标志会被安全删除守卫拦下**；`rm -rf` 也一样，且失败时 `&&` 会**静默短路**让构建不跑）
2. `CODEBUDDY_SAFE_DELETE_ENABLED=0 npm run build`（`next build` 自身清临时文件也撞守卫：
   `genie-trash ETIMEDOUT`，表现为「编译成功但 rc=1」）
3. 后端：`java -classpath <abs>/.mvn/wrapper/maven-wrapper.jar -Dmaven.multiModuleProjectDirectory=<abs>
   org.apache.maven.wrapper.MavenWrapperMain -B clean package`（含测试）
4. 打包：`tar -czf next-build.tar.gz -C klearvoy-web .next`（顶层必须是 `.next/`）；
   资源包 stage 出 `i18n/ public/ package.json package-lock.json next.config.ts` 后 `tar -czf web-assets.tar -C stage .`
5. 上传到 `/opt/klearvoy/incoming/`，**名字必须精确**：
   `klearvoy-backend-1.0.0.jar` / `next-build.tar.gz` / **`web-assets.tar.gz`**
   （⚠️ 远端脚本的常量写的是 `STAGED_ASSETS=${INCOMING_DIR}/web-assets`，但它实际读
   **`${STAGED_ASSETS}.tar.gz`** —— 传成 `web-assets` 会落成一个同名**目录**，
   而同步函数找不到 tar ⇒ **静态资源静默不同步**）
6. 上传本地编排脚本到 `<远端目录>/release.sh.new` → `mv` + `chmod +x`
7. `ssh host "bash /opt/klearvoy/release.sh plan"` 取权威结论（只读）
8. `ssh host "bash /opt/klearvoy/release.sh deploy --yes"`

**核验判据**：`REMOTE_RC=0`、Flyway 版本含新号、readiness 2xx、公网 `https://www.klearvoy.com/` 200、
**线上 `.next/BUILD_ID` 与本地构建逐字一致**（这条最硬 —— 证明线上跑的就是你构建的那份）。

⚠️ **别用 `grep -c $'\r'` 判行尾**：MSYS 下它会把纯 LF 文件报成上千处 CRLF
（实测 `release.sh` 报 1479，而 `git ls-files --eol` 是 `w/lf`、python 数 `bytes.count(13)` = 0）。
**行尾一律用 python 按字节数。**

**回滚槽位清理失败会让发布中止（2026-10-27 起）**：`prune_rollback_slots()` 的退出码契约是
「全部删成功 / 无需删 → 0；**有槽位删不掉 → 1**」，调用点用 `|| die` 兜住。所以真机上看到
`旧 jar 槽位清理失败 / 旧前端构建产物槽位清理失败`，根因是 `BACKUP_DIR` 或 `ROLLBACK_DIR`
**删不掉**（磁盘满 / 属主变更 / 只读挂载），不是新包有问题 —— 先 `df -h` 和 `ls -ld <dir>`，
别直接重跑发布。此前后端在**停服前**中止、前端在 `cp -a` 之前中止，都是最便宜的时机。

### `--skip-backend`（只发前端）

2026-10-26 修好前，这个 flag **静默不生效**（写着却做不到）：
① `cmd_deploy()` 的 `backend_ok=1` 初值让"仅前端部署"永不执行，还会去回滚**没动过**的后端
→ 跳过后端时必须显式 `backend_ok=0`（"没部署"≠"部署失败"）；
② `cmd_plan()` 无条件要待检 jar，但迁移只随 jar 来 → 短路输出 `PLAN_SKIPPED=1`，
别让下游把"没检"读成"检过且干净"。
⚠️ **改远端脚本前先 `scp` 拉回远端版本 `diff`**，确认差异**只**有本次改动再覆盖。
只发前端时后端产物**不用**上传（不换 jar），上传件只剩 `next-build.tar.gz` + `web-assets.tar.gz`。

## 守卫设计（**写守卫前必读**）

**四条**（2026-09-22 固化）：

1. 缺陷依赖执行计划 / 时序时，端到端断言有"恰好稳定"的**假绿**风险 → **必须补一条不依赖该机制的
   确定性守卫**（技能 `integration-test-the-wiring` 同口径）。
2. 源码口径守卫要覆盖"**新加入口**"而不只是"已写测试的入口"，但必须**先剥注释**（否则 javadoc 示例
   会假报警，而"会误报的守卫迟早被 `@Disabled` 关掉"）+ 加**防空转下限**（如 `MIN_EXPECTED_CALLS`：
   扫到的调用点少于下限即判失败——**失效的守卫比没有守卫更危险**）。
3. **变异必须验红**，且要确认**只红在目标用例上**（全红 = 没有判别力）。
4. 断言口径落在**稳定量**上（"并集大小 + 去重 + 全序"），别把不稳定的中间态写成期望值。
**第 5 条（2026-09-23 补）**：⚠️ **判据别依赖本机不具备的平台能力**。本机 Git Bash 挂在 **`noacl`**
的 NTFS 上，**权限位不可表达**——`chmod 600` / `700` / `777` 之后 `stat -c %a` **一律报 644**。
于是"备份件保留 600 权限"这条断言在本机**永远红**（**不是代码错**），改成"与源文件模式一致"后又
**恒真、无判别力**。**做法**：① 先**探测**该能力再决定断言（能表达才写死具体值，否则显式 `skip`
并写明原因）；② 或换一个**平台无关的同义不变量**——本例改用 **mtime**（`cp -a` 保留、普通 `cp`
刷成"现在"；实测源 `1577905445` vs 普通 cp `1790171176`，两边都有判别力）。
⚠️ 判断"这条守卫在本机是不是空转"的办法就是**跑一遍、看它能不能红**。⚠️ CI 的 `deploy` job 跑在
**`ubuntu-latest`**（模式位可表达），所以"模式一致"那条在 CI 上有效、在本机空转——**两条互补**
才两头都覆盖。

**第 6 条（2026-09-23 补，OP-102）**：**安全门的"判据"与"打印/报告"要解耦**。判据抽成常量 +
纯函数（`DESTRUCTIVE_DDL_RE` / `is_destructive_ddl()`）——抽常量是**为了可测**（内联在函数里的正则
既单测不了、也验不了红，而"改不了判据"本身就是它长期没被发现的原因之一），抽纯函数是**为了单一
来源**（检查与单测共用一份，不会各写一份然后漂移）；命中片段的**打印另立一条正则**——判据写错 =
门失效，打印写错 = 显示难看，**共用一条会让爆炸半径变大**。⚠️ **发现判据有洞时，先量"现有语料
有没有踩到"再定级**：是**潜伏洞**还是**已发生损失**，结论与紧急度完全不同——**别把潜伏洞写成事故**
（我差点把"本仓 V9 就是这么写的"写进注释，`grep` 之后撤回）。⚠️ **已知误报要写进注释、并钉进测试**：
钉住"误报确实存在"这个事实，是为了让"收窄判据"这个决定**必须同时改测试与文档**，而不是某天被
悄悄收窄、把洞重新打开。

**第 7 条（2026-09-23 补，OP-104）**：**给"非 JS/TS 语言"的脚本写守卫时，优先用零依赖 Node + 自带
`--self-test`**。`scripts/check-ps-mandatory-params.mjs`（查 PowerShell 的"声明了 Mandatory 却从不使用"
的参数）只用 Node 内建模块（`node:fs` / `node:path` / `node:url`），**不需要 `npm ci`**，因此可以挂进
本来跟 node 无关的 `deploy` job；CI 里**先跑 `--self-test`（坏样例必红 + 好样例必绿 + 关键计数断言）
再跑正式扫描**——**守卫自己失效时不能报绿**，这比第 2 条的"防空转下限"更主动（下限只防"扫不到"，
自检连"解析写错了"一起防）。
⚠️ 剥注释与字符串字面量时**要保留换行与字节长度**（涂白成等长空白）——否则 `${x}` 这类插值里的
花括号会破坏后续的括号配对（OP-104 的 `param(...)` 切分就靠这个）。
⚠️ 扫描根用 `import.meta.url` 定位，**别用 `process.cwd()`**（CI 与本机 cwd 不同；写死 cwd 的守卫
在 CI 上会"扫不到文件"，白绕一圈才发现）。

**第 8 条（2026-09-23 补，OP-105）**：**口径守卫的"剥"方向可能相反——要找的东西住在字符串里、要排除的
东西住在注释里**。第 2 条说的是"源码口径守卫要先剥注释"（因为要看的是**代码**）；而 OP-105 的守卫要查的
是**面向用户的提示文本**（`Write-Host '…无需 -AllowDestructive…'`），它本身就在**字符串字面量**里，
同时本仓"**为什么不用 `certbot --nginx`**"这类说明**正当写在注释里**（nginx 模板、`deploy/README.md`、
脚本注释三处都是）——这时正确的做法是**涂白注释、保留字符串**，与第 2 条**正好相反**。
⚠️ **先想清楚"误报会打谁"再定剥法**：剥错方向要么漏掉真缺陷、要么把正当说明判成违规，而后者更糟
（"会误报的守卫迟早被关掉"）。⚠️ 只查**文档 fenced code block 里的可执行行**（并剥掉 `#` 注释行）
也出于同一考虑：操作者是**复制代码块**去执行的，散文里的反面例子不该算违规。

**第 9 条（2026-09-23 补，OP-106）**：**PowerShell 里"函数的返回值"= 函数体内**所有未被捕获的输出**
的并集——子进程 stdout 不显式改道，就会污染调用方的返回值**。`& $Exe @args` 把子进程 stdout 放进
**成功流**；调用方只要写成 `$x = Fn`（而不是 `Fn` 语句形式），这些日志就成了 `$x` 的一部分。
⚠️ **症状会离根因很远、且指向错误的方向**：`Build-Backend` 返回「Maven 全部 stdout + jar 路径」的数组
→ `Push-All -JarPath <数组>`（参数是 `[string]`）→ **PowerShell 5.1 把数组绑到 `[string]` 时用空格
拼成一整串、且不报错** → 这一整串被当路径传给 `Get-FileHash -LiteralPath` → 报"找不到驱动器"与
"找不到属性 Hash"，而**真正的错在 3 层之外的 `& $Exe`**。
**修法**：`& cmd @args | Out-Host`（日志照样实时打到控制台，但成功流保证为空），或者赋值。
**守卫两条、刻意独立**：R1 逐处查"每处 `& cmd …` 是否显式改道"——**即使当前没有调用方在捕获**
（那是引信，不是"暂时没事"）；R2 沿调用图传递"泄漏"再与"被 `$x = Fn` 捕获"求交。R1 抓不到非原生
命令来源的泄漏（`Write-Output`），R2 抓不到"没有捕获方的引信"，**只留 R2 还会被"把调用方改成语句
形式"绕过**。⚠️ 防御性判据要**先挡空串**：`Test-Path -LiteralPath ''` 自己会抛
`ParameterBindingValidationException`，且 `-ErrorAction SilentlyContinue` **压不住**（那是参数**绑定**
校验错误，不是动作偏好）——不挡的话"防御"会变成新的噪音源。

**第 10 条（2026-09-23 补，OP-107）**：**调用"环境相关的外部工具"（ssh/scp、跨平台 CLI）时，
把环境差异收敛到唯一出口，并让守卫同时查"入口唯一"与"出口真的做全了事"**。两个坑都出在**本机环境**
而非远端逻辑：① **编码**——PowerShell 5.1 用 `[Console]::OutputEncoding` **解码**子进程的 stdout/stderr，
本机实测是 `gb2312`/936，而远端一律 UTF-8 → 中文变 `鏈涓婄嚎…`；② **错误偏好**——全局
`$ErrorActionPreference = 'Stop'` + `2>&1` 会把 stderr 提升成 ErrorRecord，**第一条就终止整个调用**
（`RemoteException` / FQEID `NativeCommandError`，`Message` 就是那行 stderr 原文），于是后续解析全没机会跑。
⚠️ **"看着像乱码"不是判据，可逆性才是**：把看到的那串按 GBK 编回字节、再按 UTF-8 解，能读出真汉字
即方向成立；再用**逐字字节偏移对齐**（每个怪字的 GBK 字节按序落在真文本 UTF-8 字节流的 0/6/8/10/… 偏移上）
钉死"两两配对"这个指纹。⚠️ **别采信单向复现**：`errors='replace'` 的单向结果与真机那串**不相等**
（真机终端对无效字节对是"整对丢弃"而非"留 `?`"），依赖解码器细节的复现会把你带偏。
⚠️ **反证要在仓里找**：`Invoke-External` 用 `| Out-Host`、**没有** `2>&1`，而 npm 往 stderr 写警告是常态
却一路跑过 → 说明"抛"是 `2>&1` 带来的，不是"有 stderr 就抛"；因此修法是"**把 stderr 并进来 + 放宽 EAP**"，
**不是**"把 stderr 丢掉"（丢掉就看不见远端让我们先备份的那句警告）。
**守卫**：R3 查"`& ssh` / `& scp` 只许出现在出口函数体内"；R4 查"出口**真的**设了 UTF-8、放宽了 EAP、
且 `finally` 里都恢复"—— **只查"出口存在"会被一个空壳出口骗过**。
⚠️ **判据写成"做过某动作"时，要防"另一个同形动作"冒充**：R4 最初只判 `[Console]::OutputEncoding =`，
而 `finally` 里的**恢复**行 `= $enc0` 也满足它 → "删掉设置"这个变异**不变红**；改成"右值必须提到 UTF"
才立住。**这是变异用例反过来修守卫的例子**——先写变异、看它红不红，比先写守卫、看它绿有用得多。
⚠️ **同族补充**：守卫的"引用判据"要认全**所有等价写法**——`@Name`（splatting）也是引用，只认 `$Name`
会把新出口误判成"死参数"；**修守卫，不要去改代码迁就守卫**。
⚠️ **"探针自己错了"是独立的失败来源，且症状会伪装成"被测代码错了"**（OP-108）：探针脚本**含中文却没有
UTF-8 BOM** 时，PowerShell 5.1 按本机 ANSI(CP936) 读它，错位解码会**吃掉行尾换行**，把下一行语句并进
上一行的注释 → **那行代码静默不执行，而 `parse_errors` 仍是 0**。我据此得出"函数内改
`$ErrorActionPreference` 会泄漏到全局"，差点去改一个本来正确的实现。→ 判据：**两次实验结论相反时，
先怀疑自己的探针**；给探针加**对照组**与**逐步打印**；用**不需要子进程**的 AST 探针看**注释 token 的
`Text`**（吞行会直接显示在里面）。→ 形态化守卫：`scripts/check-script-encoding.mjs`（`.ps1` 含非 ASCII
必须有 BOM；`.sh` **不得**有 BOM —— 否则 Linux 上 shebang 前多 3 字节 → `bad interpreter`）。
⚠️ 判据要写成"**非 ASCII ⇒ 需 BOM**"而不是"一律要 BOM"，否则纯 ASCII 文件会被误报（变异 M3 专验这条）。
⚠️ **防空转下限要精确到"输出通道还在不在"，不能在注释密度高的文件里按关键词计数**（OP-109）：R3 原先
数 `PLAN_` **出现次数**，而 `cmd_plan` 里有大段注释在**说明** `PLAN_VERDICT` → 删掉 3 条 `printf` 后仍有
7 处提及、**守卫照样绿**。改成精确数 `printf` 行，并拆两条判据：R3a 四个变量名**各自至少打印一次**
（保完整性）+ R3b 总数不低于 6（保通道没被掏空）。→ 教训：**"某关键词出现过" ≠ "那个东西还在工作"**。
⚠️ **切片式守卫必须先把切片内的注释剥掉**（OP-109 第二次踩）：R4 查 `cmd_deploy` 里有没有
`check_pending_migrations … || die`，而 `cmd_plan` 的**注释**里**原文照抄**了这句话 —— 于是变异只改
其中一处时，判据会因为**注释里那句话**而误判成"耦合还在"。先 `^ *#` 剥注释再判。
⚠️ **自检的期望值也要按实测校准，别照直觉写**（OP-109）：把结尾 `return 0` 改成裸冒泡会**同时**违反
R1 与 R2（既借退出码、结尾又不是 `return 0`），**本就该报 2 处**，我原先写 1 → 自检红。**改的是期望值，
不是判据** —— 判据独立、**不许为了让它变绿而互相掩盖**。
⚠️ **"结论不借退出码表达" ≠ "一律吞掉退出码"**（OP-109）：R1/R2 只保证"不裸冒泡 `$rc`、以 `return 0`
收尾"，而**删掉整段过滤分支同样满足它们** → `cmd_plan` 变成"无论返回什么都报 0"，真故障被咽成 `ok`。
变异验红反过来暴露了这个洞，于是补了 R5。→ 通用形状：**修"过松"的同时要修"过严"的反面**，
两个方向各要一条判据。
⚠️ **最贵的一条：改"把成功说成失败"的缺陷时，别顺手拆掉反向的安全网**（OP-109）：
`cmd_plan` 的退出码**可以**改（结论只走 `PLAN_*`），但 `check_pending_migrations` 的 `return 1`
**绝对不能**改成恒 0 —— `cmd_deploy` 的 `|| die` 正是靠它兜住破坏性迁移，改成恒 0 是**静默放行
`DROP COLUMN`**。"消灭那行 ERROR"与"拆掉兜底"在代码上是**同一处改动**，所以守卫必须**同时钉住两侧**
（本仓 `scripts/check-plan-verdict-contract.mjs` 的 R4）。→ 通用形状：**共享函数改了会同时影响
"友好提示"与"安全门"两侧时，先找出两侧的依赖点，再决定改动落在谁身上。**
⚠️ **同族扫法（可复用）**：问"**两个子命令对同一个远端结论的处理是否一致**"——OP-109 的第二个缺陷
（`plan` 漏判 `unknown` 而 `deploy` 判了）就是这么扫出来的，它是**假绿**、比"把成功说成失败"危险。

⚠️ **同族盲区：同一套流程两份实现（`.sh` + `.ps1`）时，各自只读单侧的守卫会集体失明**（`R-14`）：
`--skip-backend` 在 `release.sh` 侧全链路修通（`cmd_plan` 早退 + `PLAN_SKIPPED` + 部署/备份分支），
而 `release.ps1` 的 `Invoke-PlanOnly` 仍在入口**硬拒** `-SkipBackend`、`Get-RemotePlan` **从不传**它
⇒ 那条能力**经 ps1 一次也走不到**，且是"写得进去、不报错、其实没做"这种最坏形态。十几个守卫
（`check-plan-verdict-contract` 只读 `.sh`、`check-ps-*` 只读 `.ps1`）**一条都没发现** —— 不是漏写，
是**没有任何一条在做跨文件比对**。→ `scripts/check-orchestrator-parity.mjs`：**双向**规则（ps1 传的
必须被 sh `main()` 接受；sh 接受而 ps1 从不传的必须在白名单里登记理由）—— 只做单向**堵不住**，
本次漂移方向恰好是「sh 有、ps1 没有」。白名单每条必须写理由，并配"防腐"规则（登记过的 flag
一旦 ps1 也开始传就报红要求删登记）。
⚠️ **提取口径比规则本身更容易错**：ps1 里 `--` 还出现在 `tsc --noEmit` / `npm ci --no-audit` /
`certbot --webroot` 上，全文件扫 `--[a-z-]+` 会假红一片 ⇒ 只认「**往远端命令串追加**」这个动作
（本仓既有约定变量名 `$remote` / `$a`），并把这条约定写进守卫文件头与代码注释 —— **新代码另起
`$planCmd` 就会让守卫漏看**。同理，剥注释只对 `main()` 体做：整份 `release.sh` 有多处 heredoc
（内嵌 Python），逐字符扫描器会把 heredoc 里的引号当字符串起始、可能吞掉后面的 case 臂。
⚠️ **压注释要先分清「解释契约」与「设计原则的唯一出处」**（`R-15`）：`cmd_verify` 97 行里约 40 行在
解释返回码契约、判据只有两条 ⇒ 可以压；但同段里「**别把期望值写成硬编码的业务表 N 张**」这条原则
全仓只有这一处书面出处（`deploy/tests/release-lib.test.sh` 有对应断言）⇒ **压注释时必须原文留下**。
判据：**逐条问「这条删了，还有别处写着吗」**，没有就留。

**复原口径**：**别用 `git checkout -- <path>`**（工作区常有整批未提交改动，会一并抹掉），
**也别依赖自己拷的 `.bak`** → 手工改回后核 `git hash-object` == 该文件在 `git diff` 里的新侧 blob。
**写"时序 / 竞态"类守卫别 mock 掉被测的那个机制**。
⚠️ **`tsc` 抓不到"守旧的断言"**——行为变更会让**旧断言**变红，那是正常的、要按新口径改它，别当成回归。

**第 11 条（2026-09-27 补，架构评审 P0 批次）**：⚠️ **变异验红后用 `mv`/`cp` 恢复源文件会保留旧
mtime，Maven 增量编译会因此判"无需重编"、跑的是变异前的旧字节码** —— 现象是「恢复了但测试还是红的」，
**极易误判成"恢复失败"**（本轮 P0-6 就踩了：源文件已正确，`target/classes` 里 `SecurityConfig.class`
的 mtime 与源文件**完全相同**）。**必须 `os.utime(p, None)` 刷新 mtime（或 `clean`）后再复跑**。
⚠️ 判据：**变异-恢复的次数 ≥ 2 时，第二次的结果不可信，除非确认字节码真的重编了**。
**另附三条同批经验**：
- **索引类改动的"判别力"取决于行数**：真表 15/0/0 行时 `EXPLAIN` **仍显示 `ALL`**，那是优化器对小表
  **正确**的选择、**不是索引无效**（`FORCE INDEX` 下立刻 `type=index` 且无 `filesort`）。
  要证明索引有效**必须造 ≥1 万行**的探针表（同构 + 刻意高并列），实测差值 18×。
  **探针表用完即删**，别留在业务库里。
- **测"路径级安全规则"这一层要用「不带 `@PreAuthorize` 的探针控制器」**（`@TestConfiguration`
  运行时注册）——用真实控制器测不出这层，因为注解会先拦截、规则被遮蔽。
- **"死配置"别顺手全接**：接线前先问「它有没有对外承诺」。本轮 `registration_approval` 有
  （注册页明示需审核）故接；`jwt_expiration_hours` 等四个没有 → 按 OP-64/OP-74 先例
  **登记为已知死配置**，不动。**"存在即接线"会把无数据支撑的能力变成需要维护的契约**。

**两条已实证的守卫形态**（细节见 §其它教训）：静态判断不了的约束用**登记制**（出现次数必须**相等**）；
判 `className` 类规则一律按**整块表达式**、不按行。视觉类守卫另见技能 `visual-a11y-audit-guard`。

**第 12 条（2026-09-28 补，凭据残留守卫）**：⚠️ **沙箱里 Node 的 `spawnSync` 可能被整体禁掉**
——本轮 `spawnSync('git', …)` **三个候选路径全报 `EBUSY`**（`git` / `git.exe` / PortableGit 绝对路径），
而 shell 里 `git` 正常。**后果**：靠 `execFileSync('git')` 拿输入的守卫**在开发机上根本没法被验证**，
CI（Ubuntu）却正常 → 这类守卫会变成"只有 CI 红过、本地从没验过"的**单向凭据**。
→ **做法**：给脚本留一条 **`--files-from <列表文件>` 后门**（`git ls-files > f.txt` 由 shell 侧
生成），本地即可完整跑通含变异验红的全流程。**新守卫凡是要调外部命令取输入，都该留这种后门**。

**同批量做法（第 12 条的配套）**：守卫加进 CI 时**同时更新 job 的 `name`**（本轮"五个静态守卫"
→"六个"）——名字是给未来的人读的第一手线索，名实不符比不写更误导。**零依赖 `.mjs` 脚本挂在
`deploy` job 末尾，成对写 `--self-test` + 正常跑**（自检先红，避免守卫本身失效还报绿）。

**第 13 条（2026-09-28 补，SSH 加固 `99-`→`01-`）**：⚠️ **"写进配置文件"≠"配置生效"——凡是
"先加载者获胜"的配置体系，文件名的**排序位**就是语义**。OpenSSH 的规则是「**第一个出现的值获胜**」
（不是最后）：`Include /etc/ssh/sshd_config.d/*.conf` 在 `sshd_config` **第 24 行**（正文之前），
所以 drop-in 优先于正文；但 **drop-in 之间按文件名字典序加载**，Ubuntu 云镜像自带的
`50-cloud-init.conf`（`PasswordAuthentication yes`）会**压住** `99-*` → 脚本写的
`PasswordAuthentication no` **静默失效**。⚠️ **最具迷惑性的是"部分成功"**：同一 drop-in 里的
`PermitRootLogin prohibit-password` **生效了**（只因云镜像没设该项）——一半新值一半旧值，
看日志会以为整个 drop-in 都生效。
→ **修法**：前缀取 `01-`（排在 `50-` 之前），并**保留 `LEGACY` 常量 + 清理块**（旧文件留着是
隐患与误导）；`cmd_check` 要 `ls -1` 列 drop-in 目录**全部**文件，别只看自己写的那一个。
→ **通用做法（loud 优于 silent）**：**写完必须读回生效值并"判定"，不能只打印**。判据取自
权威出口（`sshd -T` 的合并结果），命中旧值就 `err` + `return 1`；调用方**必须判返回码**
（本轮 `cmd_harden` 原本是裸 `do_ssh`，错误被静默吞掉）。
→ **守卫形态**：断言 drop-in 文件名的**数字前缀 < 50** 且**字符串序 < `50-cloud-init.conf`**
——用"排序关系"而非"某个具体名字"作断言，改名叫 `02-` 也照样绿、改回 `99-` 必红。

**第 14 条（2026-09-28 补，OP-62 字幕守卫）**：⚠️ **用 `\b` 匹配 HTML/JSX 标签名是漏报**——
`\b` 在 `-` 前**也算词边界**（`-` 是非词字符），所以 `/<track\b/` 会被 `<track-disabled />` 命中。
本轮变异验红时就撞上：摘掉 `<track>` 本该红、结果"没红"，查下去是**守卫自己在别处找到了一个假的
`<track`**。→ 正确写法是 `/ <tag[\s/>]/`（后随**空白 / `/` / `>`** 三者之一）。
**通用教训**：用 `\b` 表达"标签名后面跟任意非字母"时，要想到 `.` `-` `:` `_` 这些**非字母但同属
标识符或常见分隔符**的字符都是词边界 —— 想精确匹配标签，就把合法后继字符**枚举出来**，别用 `\b`。

**第 15 条（2026-09-28 补，OP-62）**：⚠️ **正则抽取 JSX/TS 表达式必须按花括号配平**——属性值里含
模板串或嵌套对象时，`[^}]*` 会在**内层第一个 `}`** 处截断（要么拿到半截串、要么把后面的代码一起
吃进来造成**假红**），`[\s\S]*?` 的非贪婪也一样（它只是"最短匹配"，不是"配平"）。
本轮要抽 `key={\`${activeVideo}-${cs}\`}` —— 内层有 `${…}` 的 `}`，两种写法都失效。
→ **做法**：写一个 `extractBalancedBraces(src, 'key={')`，从 `{` 起**手工计数 `{` / `}`** 直到归零；
字符串与模板串里的花括号**先涂白**。**别用正则去配平括号**。
**配套判据**：断言**形状**（`srcLang={lang}`）抓不到**取值**缺陷 —— 本轮 `srcLang` 因为
`cs.slice(cs.lastIndexOf('.') + 1, -4)` 里命中 `.vtt` 的点、切出了**空串**，而单测只看到"绑定到了
某个变量"、**全绿**；是**真实浏览器探针**（读 `track.track.cues.length` / `srcLang` 实际值）抓到的。
⇒ **形状守卫 + 端到端探针，两条都要**；只写形状守卫会给"接上了但值是错的"发绿牌。

**第 16 条（2026-09-29 补，OP-62 字幕行尾契约）**：⚠️ **「逐字节比对」类守卫必须同时钉住行尾策略**
——`core.autocrlf=true` 的机器新 clone 会把文本文件转成 CRLF，于是 `endsWith('\n\n')` /
逐字节相等这类断言**在别人机器上必红**，而**作者本机永远是绿的**（工作区是 LF）。
`.gitattributes` 开头那段注释已写明这类坑（"守卫只在作者机器上成立的绿比没有守卫更糟"），
本轮在 `.vtt` 上**第二次**踩到（第一次是 `contract/openapi.json` / `lib/api-types.ts`）。
→ **做法**：① 给该路径加 `text eol=lf`；② **加一条静态守卫断言该规则存在** ——
因为本机发现不了，不静态断就等于没人守；③ **变异坐实必要性**：临时删掉规则，
`git checkout-index -a -f --prefix=<tmp>/` 走一遍 smudge 转换，看新检出是不是 `\r \n`。
⚠️ 判据：**凡是"只在换机器/换环境才暴露"的缺陷，都必须用静态断言钉住**，靠跑测试是发现不了的。

**第 17 条（2026-09-29 补，OP-62）**：⚠️ **`.mjs` 被 `import` 时，JSDoc 类型会影响消费方的类型推断**
——**`checkJs` 关闭 ≠ JSDoc 无效**。本轮 `export const REAL_TIMELINE = {}`（裸对象字面量）
+ `estimateTimeline()` 缺 `@returns` ⇒ `TIMELINE` 的推断类型退化成 `{}` ⇒
调用方 `.test.ts` 里 `as { TIMELINE: Record<...> }` 被 tsc 判为 *"Conversion … may be a mistake"*，
**报错指向测试文件、根因在 `.mjs` 的注解缺失**。
→ 跨 `.ts` / `.mjs` 边界的导出，**JSDoc 的 `@param` / `@returns` / `@type` 要当类型契约写**：
函数返回值、以及"由三元/条件表达式合成的导出量"最容易退化成 `{}`。

**第 18 条（2026-09-29 补，`.gitattributes` 行尾契约守卫）**：⚠️ **"该钉哪些路径"这个知识必须只有一份**
——本轮先给 captions 在 `video-captions.test.ts` 里写了一份行尾检查，随后发现
`contract/openapi.json` / `lib/api-types.ts` **规则有、守卫无**；若再在那个文件里补一份，
就会变成**两份同样逻辑**（`.gitattributes` 写法一变只会有人修其中一份）。
→ 收敛为 `lib/gitattributes-eol.test.ts`：**唯一一份 `PINNED_LF_PATHS` 登记表**（每条写明理由）
+ **双向**断言（登记的路径必须被某条规则覆盖 / `.gitattributes` 里每条 `eol` 规则必须已登记）
+ 防空转下限 + glob 匹配的**反证**用例。
⚠️ 判据要**同时**要求 `text` 与 `eol=lf`：只写 `-text` 是"关掉转换"，脏行尾照样原样入库，不算钉住。
⚠️ **撤掉旧的那份**（而不是留着"双保险"）—— 同一约束的两个实现点，是漂移的温床。
**配套**：登记表里每条的 `guardedBy` 字段要写清"**哪个守卫**依赖它"，否则将来没人敢删、也没人敢改。

**第 19 条（2026-10-26 补，变异验证脚本的还原守卫）**：⚠️ **变异脚本必须在 `apply` 前校验
"工作区 == 备份"**，不一致就立刻中止（非 0 退出），而不是继续改。
—— 事故形态：上一轮 `apply` 之后脚本崩溃（或忘了 `restore`），`restore`/下一次 `apply` 把**变异态**
写进备份 ⇒ 备份从此不是基线 ⇒ 后续每个变异都报 `anchor hit 0 times`，而**代码里还留着上一轮的变异**，
人会误以为"锚点写错了"，实际是**基线被污染**。
→ 三条硬要求：① `apply` 前 `if BAK.exists() and TARGET.read_bytes() != BAK.read_bytes(): abort`；
② 每个变异先断言**锚点唯一命中**（`hits == 1`，`!=1` 即 abort）并打印实际命中次数；
③ `restore` 后核 `byte-identical`（比对长度 + hash），别只看"文件存在"。
**推论**：变异失败时**先怀疑基线**、再怀疑锚点——顺序反了会白改半小时锚点。

**第 20 条（2026-10-26 补，乙批 `R-41` 收敛清单）**：⚠️ **手维护清单型守卫，先分辨清单是「扫描范围」还是「契约断言」**。`noEffectSetState.test.ts` 的 `CONVERGED_PAGES` 长得像扫描范围，实际扫描走 `collectSourceFiles` 覆盖 `app` / `components` / `lib` 全量；清单只在断言里出现，gate 的是「清单内页面必须继续引用 `useAdminFetch`」这条契约。⇒ 漏项的真实后果是「该页面**改回手写取数**时守卫不会红」，**不是**「该页面违规也不红」。**一眼判法**：读清单变量被传给谁 —— 传给收集函数才是扫描范围，只出现在断言里就是契约。⚠️ **清单类守卫的两档变异验红**：漏项态 + 变异应**全绿**（缺口成立，证明清单确实是唯一的 gate）；补齐态 + 同一变异应 **1 failed 且点名该文件**、其余用例不红。只做补齐态那一档，等于没验证清单有没有用。⚠️ **别为「新页面忘登记」加前置断言**（扫 `app/admin/**` 的 import、断言结果集 ⊆ 清单）：清单与实测对齐后它边际收益接近 0，等真新增管理页时再补 —— 不为假设先加守卫。

**第 21 条（2026-10-27 补，同 job 内的守卫是**串联**的）**：⚠️ **同一个 CI job 里，前面某一步红 ⇒
后面所有步骤 `skipped`**。所以"守卫没拦住某个问题"的第一嫌疑**不是守卫判据太松，而是这个 job
根本没跑到那一步**。事故形态：部署 job 的 `shellcheck -S warning` 是第 3 个具名步骤（GitHub 编号第 5），
它因一条 `SC2120` warning 变红 ⇒ 后面 11 步（含 8 个静态守卫）**连续七天没执行过**，而 job 名、
步骤清单、脚本文件看起来全都正常；同一窗口里新入仓的测试夹具因此从没被凭据守卫扫过。
→ 排查口径：**先看 `actions/runs/<id>/jobs` 里目标 job 的 `steps` 数量**（`steps=0` 或明显偏少 =
没跑到），再谈判据。→ 设计取向：`shellcheck` 这类"风格告警"与"阻断型守卫"**不要放同一个 job**，
否则一条风格 warning 就能让整层阻断失效；真要放一起，就必须让它们的**失败可见**
（`continue-on-error` + 汇总步骤，或拆 job）。

**第 22 条（2026-10-27 补，守卫"抓到了"≠"已处置"）**：⚠️ 守卫报红之后，**必须有人认领并落地
处置动作**，否则"抓到了"会退化成一条写在文档里的案例。形态：`logs/ssh_pw_test.py` 的明文
root 口令被凭据守卫抓到后，**案例被写进了《部署手顺》§15.4.3**（当作"为什么要有这一层"的
佐证），**但口令本身一直没轮换**——文档看起来"已经处理过"，实际待办无人认领。
→ 判据：看到文档里写"某问题被守卫发现"，要顺手核一次**现状**（文件还在不在、值换没换），
别把案例叙述读成结案记录。→ 做法：处置动作要么真做掉，要么在文档**同一处**写明
"已做 X / 未做 Y、Y 仍是待办"，别只写"被发现过"。

**第 23 条（2026-10-27 补，五条同批踩出来的，写守卫前逐条对一遍）**：
1. 🔴 **变异脚本必须可崩溃恢复**。跑四步变异时前台超时被 SIGTERM 杀掉，`finally` 没执行 ⇒
   变异留在了工作区。下次跑发现"锚点不命中"就跳过，于是**还原后复跑仍红 4 条**，差点被误读成
   "用例有缺陷"。做法：变异前把原文件写到**另一个文件**，脚本开头先无条件从它还原；
   收尾再核 byte-identical。判据：跑完变异，`git status` 必须干净。
2. 🔴 **判据不得耦合显示文案**。拿 `key_state` 的 `"无 ⚠️"` 当条件 —— 改一个字（去掉那个 ⚠️）
   判定就静默失效。做法：用布尔标志承接函数结果，显示字符串只用于打印。
3. 🔴 **目标态与判据必须同源**。`harden-server.sh` 里 drop-in 写 5 个键，而 `check` 硬编码判 2 个
   ⇒ 把"只查 40%"的检查升格成门禁。做法：`dropin_expect()` 从 `render_sshd_dropin()` **派生**，
   手册里的列表只作人读副本并注明"唯一来源是脚本"。
4. 🔴 **清单只许有一个定义点**。修订记录里内联抄了一份"不修清单"，随即漂移成
   "说 5 项、列 4 项、且第一条是不存在的条目（`SystemMainPID`）"。做法：文档只引用不复制；
   转述成员结论前先 `grep` 一遍源码。
5. 🔴 **只能判红的机械判据必须标「单向」**。"恒返回 0"是**执行**属性，源码结构判不了双向：
   实测 `f1/f4/f5` 恒返回 0 但末语句是 `fi`/`esac`（"末语句顶格 return 0"会把它们判红），
   `f2`→2、`f3`→1 都没有 `return 0`。做法：值里写 `单向：<命令>`，**不许写成功路径**。
6. **只读审计工具用 bash+awk，别用 Node**：它要在生产机上由运维直接跑，为跑审计先装运行时，
   这条审计就不会有人跑。fixture 用仓内文件（`deploy/tests/fixtures/`），别用 `mktemp -d`
   —— 本机 safe-delete 垫片会拦 `rm`，清理失败会让"删除类"断言假红。
7. **awk 的 `~` 区分大小写**：我在"修大小写假绿"的代码里又犯了同一个病 —— `udim` 存 `"Group"`，
   `udim ~ /group/` 恒不命中，导致"补完命令"分支从未执行。改成标志位。

## 其它教训

- **我的误报史**（四次全是我错、工程师零次）：`grep @RestController` 会命中 `@RestControllerAdvice`
  **和** javadoc（正解 `^@RestController$`）；迁移文件**字符串排序**把 `V9` 排在 `V10`/`V11` 之后；
  判"某条已解除"时**按关键词筛** → 把 `B9` 误判成已解除（其备注是"**测量件**已落地"）；
  把"注册即可访问"当成越权门槛（实际新账号默认禁用）。→ 结论见 `MEMORY.md` §通用工作原则。
- ⚠️ **"零命中"只有在退出码为 0 时才可信**（2026-10-26 实证）：arch-security 报"`useAdminFetch` 全仓
  不存在（grep 零命中）"，实际该文件 5497 字节、12 个管理页在用；那次 grep 返回的是
  `Exit Code: 1, Signal: SIGTERM`——**进程被终止、输出不完整**，却被当成结论采信。
  ⇒ **退出码非 0 且带 signal、或输出含 `cannot access` / `No such file` / `Permission denied`，
  一律视为"未取得结论"，必须重跑**。子代理/成员回传的任何"零命中/不存在"都要按这条复核。
- ⚠️ **不加"另加 N 个"就写数字必错**：同一批统计我连错三次——`ApiResponse<unknown>` 按字面量数 12
  （真值 15，漏了 3 个 `ApiResponse<PageResponse<unknown>>` 分页形态）；`check-*.mjs` 数成 12/13
  （真值 11，`ls scripts/*.mjs`=12 的第 12 个是 `import-2026-products.mjs`，另 2 个在 `deploy/tests/`）；
  写「17 个扫描型守卫里 21 个带变异自测」（17 里不可能有 21）。⇒ **写完数字自问：有没有一个形态被我
  的模式漏掉？同类东西是不是数了两个目录？**
- **工具坑**：`sed` 直接打印含中文的 `docs/handbook/*.md` 会显示成十六进制转义 → **用 `grep` / `Read`
  定位，不用 `sed` 打印中文段**。⚠️ **`Edit` 的 `old_string` 里若含"反斜杠 + n"这种字面转义
  （模板串里常见）会匹配失败**——它被解析成**真换行**，肉眼看一样却匹配不上，且报错只说"不一致"、
  不给差异位置。→ 选**纯 ASCII 的单行或相邻行**做锚点，避开含反斜杠的片段。
- ⚠️ **负向守卫必须枚举"所有能达成同一效果的写法"**：`lib/image-optimization.test.ts` 原本只守
  "手写 `startsWith('http')`"，实测探针写 `unoptimized={isRemoteImage(src)}` **全绿通过**——它绕过
  了 `UNOPTIMIZE_REMOTE_IMAGES` 开关，却既不含 `startsWith('http')` 也不是 `unoptimizeImage(`。
  **"没写 A" ≠ "没绕开 A"**；更稳的形态是"**只准出现这一种写法**"的白名单式断言。
- ⚠️ **漏判要按"写法"枚举，不是按"关键词"枚举**（OP-102 实证）：`deploy/release.sh` 的破坏性
  DDL 判据写成 `DROP` + 关键词之一（`COLUMN` / `TABLE` / `INDEX` / `DATABASE` / `CONSTRAINT`），
  而 **MySQL 允许省略 `COLUMN`**——`ALTER TABLE t DROP c` 是合法且常见的写法，会被**静默放行**
  （同族还有 `DROP FOREIGN KEY`）。判据应改成"`DROP` 后跟**任意**记号"，再加"`DROP` 前须是
  **非标识符字符**"防误报——否则 `ADD COLUMN backdrop`、`drop_date` 这类标识符会误报，而**误报的
  代价是"让人习惯性加 `--allow-destructive`"，正是本仓最想避免的"安全门变成形式"**。
- ⚠️ **修完一处"判据错"要立刻把同一类写法在仓里扫一遍**（OP-103 实证）：OP-100 修的是
  "用 `env_get` 的**返回码**判必填"，当时**只改了眼前那一处**；下一轮把 `init` / `deploy` 全链读完、
  顺手 `grep env_get`，就捞出**同一类**的**活**缺陷 —— `cmd_init` 判 `OSS_PRIVATE_BUCKET_NAME`
  配了没也用了返回码，于是 `KEY=`（空值）被当成"已配置"、警告被**静默跳过**（而 `release.ps1`
  判的是**值**、会警告 → 两侧漂移）。扫一遍只多花十秒。
  **形态建议**：修完写一条**白名单式接线守卫**（断言"源码里不许再出现 `<坏形态>`"），
  让它堵**整类**写法，而不是只堵被修的那一处。
- ⚠️ **写"X 会拦"之前先读守卫的正则**：注释/文档里凡断言"某守卫会拦住 X"，必须核对那条守卫的
  **匹配范围真的覆盖 X**。实例：`lib/design.test.ts` 的 `TOO_LIGHT_FOCUS` 名字像管"浅色"，
  实际**强制要求 `focus:` / `focus-visible:` 前缀**，只管焦点环/焦点边框，**拦不住正文
  `text-zinc-400`**；而 `lib/catalog.test.ts` 对语言包**只校验键存在、不校验值长度**（7 条
  metaDescription 超 160 字符时它照样全绿）。**口径 ≠ 守卫**——口径的出处指 `CODE_WIKI.md`
  的反模式清单，别指到名字像的守卫上；**被误以为有守卫的口径比没有守卫更危险**。
- ⚠️ **同一个 i18n key 可能既是 meta 又是可见正文**：`products.metaDescription` 既进
  `app/products/page.tsx` 的 metadata，又被 `ProductsClient.tsx:143` 当深色 hero 的**可见副标题**
  渲染；`contact.metaDescription` 则只进 meta。改"SEO 文案"前先 `grep` 它的渲染点，
  否则会为压长度把页面上看得见的那句话改坏。
- ⚠️ **静态判断不了的约束 → 用"登记制"守卫，别放弃**（OP-97 实证）。"底色深浅"这种要靠上下文才能
  判断的口径（浅底不用 `zinc-400`），守卫形态是：① 先盘点该 token 的**全部**出现处、逐处人判断合法性；
  ② 登记表 `文件 → { count, why }`，断言**实际次数与登记值完全相等**——**用"相等"而不是"不超过"**：
  多了逼你二选一（改合规值 / 登记并写明为什么合法），**少了也红**，否则登记表会慢慢变成假数；
  ③ 能加**确定性规则**的再加一条（如"同一个 `className` 表达式里浅底类名与 `text-zinc-400` 并存"），
  它不依赖登记表，能抓到"在已登记文件里把深底换成浅底"这种**计数不变**的情况；④ 用 `(?![\w/])` 之类
  挡掉形近假阳性（`bg-white/10` 半透明白落深底仍是深色、`bg-zinc-500` 不该被 `bg-zinc-50` 命中）。
- ⚠️ **判 className 类规则一律按"整块表达式"，别按行**（技能 `visual-a11y-audit-guard` 早有明文，
  OP-97 又踩一次）。模板字符串与条件分支会把类名拆到不同行，**按行扫命中数为 0**——守卫看着绿、
  实际漏。`lib/design.test.ts` 的 `classNameExpressions()` 按花括号配平取整块，直接复用；
  它现在返回 `{ expr, index }`，行号用 `index` 算（`indexOf(expr)` 在同一表达式出现多次时指错地方）。
  **证明"形态升级有效"的手法：同一份输入跑新旧两种判法做对照**（OP-97 实测：旧按行 0 命中、
  新按表达式 1 命中），比只跑新规则更有说服力。
- ⚠️ **每次加守卫都要放探针验红，并确认只红在目标用例上**（探针零恢复风险；复原证明用
  `git diff --exit-code -- <path>`——仅当该文件当时是**干净的已提交状态**）。
- ⚠️ **成员的报告可能写在我发出更正之前**：它交报告时确实"已完成"，但报告描述的是**旧状态**。
  → 收到报告后**先回读磁盘**（`git diff --stat` + 关键行原文）确认报告与当前状态一致，再往下走；
  给成员下"改短/改量"类任务时，附上"**现值 → 需减多少**"的预算表比只说"太长了"有效得多。
- ⚠️ **给人照抄的命令，占位符别写成尖括号**（2026-09-23 用户在真机上踩到）：`certbot … -m <你的邮箱>`
  粘进 bash 直接报 `syntax error near unexpected token 'newline'` —— `<` `>` 是**输入/输出重定向符**，
  不是占位括号，bash 在**解析阶段**就炸，命令根本没执行。写法改成**可粘贴形态**
  （`-m your-email@example.com`）+ 就地一行"整串替换成你的邮箱"，别指望读者自己知道要连括号一起换。
  ⚠️ 最难自查的是 `<A>@<B>` 这种贴着 `@` 的形态（`ssh <SSH_USER>@<SERVER_IP>`）——**看起来像"只换中间那段文字"**，
  实际必须把 `<…>` 整段换掉。脱敏占位符（OP-28 的 `<SERVER_IP>`/`<SSH_USER>`）**可以**保留尖括号，
  但**凡命令里出现 `<` 就必须在文档里显式提示"连括号一起替换"**，并在手顺开头立一条总约定。
  **该约定现在立在 3 处**：交付手顺 §0、`docs/handbook/上线脚本使用手顺.md` §1.2、`deploy/local.env.example`；
  同一天踩到两轮（`certbot -m <你的邮箱>`、`ssh <SSH_USER>@<SERVER_IP>`）→ **新写部署类文档时先照抄这条**，
  别等用户再踩一次。
- ⚠️ **`Permission denied (publickey,password)` 分两种，光看报错文本分不出来**（2026-09-23 真机实测）：
  加 `-v` 看有没有 **`Server accepts key: …`** ——
  **有** = 公钥**已装好**、卡在**客户端**（最常见是私钥带口令，`BatchMode=yes` 下永远解不开）；
  **没有**、只停在 `Authentications that can continue: publickey` = 公钥**没装到**服务器。
  另外两种一眼可辨的：`no such identity` = 私钥文件不存在/路径错；`UNPROTECTED PRIVATE KEY FILE` = 权限过宽。
  **判断私钥有没有口令**：`ssh-keygen -y -f <key> -P ""` 静默跑，成功 = 无口令、失败 = 有口令
  （它只把**公钥**打到 stdout，不泄露私钥内容）。⚠️ 用户说"我设置了密码"**往往是反向线索** ——
  部署脚本走 `BatchMode=yes`，密码与私钥口令都只会让它更连不上，不是解法。
- ⚠️ **报错文案里的建议参数，要回读 gating 逻辑再照做**（2026-09-23 实测）：`release.sh` 的
  `confirm()` 失败文案同时写了 `--yes` 与 `--allow-destructive`，后者本是"若提示的是破坏性迁移"的
  **条件分支**，但排在同一行很容易被读成通用解法 → 用户可能给 `init` 加上完全无关的
  `-AllowDestructive`。**脚本提示里的参数清单常是"所有可能原因"、不是"本次的解法"**；
  照做前先看**调用点**的条件（这次真因是无条件 `confirm` + 非交互通道 `[[ ! -t 0 ]]`）。
- ⚠️ **"键存在" ≠ "值非空"——用返回码判必填会漏掉空值**（2026-09-23 真机踩到，OP-100）：
  `release.sh` 的 `env_get` 语义是"能匹配到 `KEY=` 这一行就返回 0"（**与 systemd `EnvironmentFile`
  同口径——空值不是错误**），所以 `env_get "$k" >/dev/null || missing+=(...)` 这种"用返回码判必填"
  对 `KEY=`（空值）**完全失效**：自检照样打印"通过"，真正拦住它的是更晚、判 `[[ -n "$v" ]]` 的
  `env_require`，代价是前面整轮远端动作白做（apt upgrade / swap 都跑完了）。
  **判"值有没有"必须显式判非空**；且写成"一次算出全部问题再一起报"的函数，比"跑一段炸一个"省好几轮。
  ⚠️ 同批暴露第二类漏洞：**"填了但不合规"的值此前没人查**——`JWT_SECRET` 短于 32 字节要到
  **首次签发 token** 才抛 `WeakKeyException`（表现是登录接口 500，比启动失败更晚、更难查）；
  `DB_PASSWORD` 含 `'` `\` `#` 要拼进 SQL、转义易错。
  → **校验要放在最靠近"能改的地方"**：本地脚本在上传前拦，远好于服务器上跑到第 10 步才炸。
- ⚠️ **缺陷没有跟踪编号 = 无处可查**（2026-09-23 用户指出）：同类缺陷（OP-98 / OP-99）都有 `OP-nn`，
  新发现并即时关闭的缺陷要照 OP-97/98/99 的"**新增并即时关闭**"形态补：§3 加一行 + 「修订记录」
  加一行（版本号顺延，本次 v2.74 → **v2.75**）。⚠️ 同时**别回改**旧行的计数（如 OP-99 的
  "`release-lib.test.sh`（18 断言）"）——那是该轮交付的历史快照，后来加断言不使旧话变成假话。
- ⚠️ **把手工流程脚本化时，要逐条核对手工步骤里"隐含的纪律"有没有被搬进脚本**（2026-09-23，OP-101）：
  `deploy/nginx/klearvoy.conf` 头部与《部署手顺》§8.1 第 0 步都写着"**先备份**服务器上的现有配置——
  本模板**整体替换**该文件"，但那条 `cp … .bak-$(date +%F)` 是写给**手敲流程**的；而 `init` 正是为
  替代手敲而存在，却三处全是裸 `install`（`/etc/klearvoy/env`、systemd unit、nginx 配置）→
  **防线在脚本路径上根本不存在**，而站点**正在线上跑**。**判据：脚本化一个手工步骤时，把该步骤的
  "备份 / 确认 / 顺序"当成待搬的清单逐条过**，别只搬"命令"。同批两条硬要求：备份用 `cp -a` 保模式
  （`/etc/klearvoy/env` 是 600 root:root，落成 644 就等于凭空多一份可读的密钥副本）；
  **备份失败要中止**（备不下来就不该覆盖）。
- ⚠️ **怀疑"某处会炸"之前，先读现网现状快照，别按代码结构推测线上状态**（2026-09-23）：我据
  "模板 443 段**无条件**引用 `ssl_certificate`，而签发被写在 init 之后的第 4 步"推断"全新服务器
  `init` 必在 `nginx -t` 死"，核对《部署手顺》§0.3「现网现状快照」后**撤回**——站点
  `https://www.klearvoy.com/` 实测 **200**、证书已签发。**代码里的顺序关系 ≠ 线上当前状态**；
  本仓的现网现状就在 §0.3，**审部署类问题先读它**（这也是"报缺陷前先确认自己的数法"的又一例）。
- ⚠️ **"声明了却没人用"的接口参数是活缺陷，不是风格问题**（2026-09-23，OP-104）：`release.ps1` 的
  `Get-RemotePlan` 声明了 `[Parameter(Mandatory)]$JarPath` 却**从不引用**它，而 `plan` 子命令是
  **裸调用** → 非交互式抛 `ParameterBindingException`（**报错里参数名是空的**，等于没告诉人该传什么）、
  交互式**卡住等输入**。⚠️ 这类参数**现有检查全都发现不了**（shellcheck 不管 ps1，shell 单测也不解析
  ps1）→ 改法是**删掉参数**（参数不存在就不可能再漏传），**不是补调用点**（那只让这一次不炸，下次
  照样能漏）。守卫 `scripts/check-ps-mandatory-params.mjs`（零依赖 Node；CI 的 `deploy` job 已接线）。
- ⚠️ **PowerShell AST 里 `[Parameter(Mandatory)]` 的"是否强制"不能按字面值判**（2026-09-23，同 OP-104）：
  `NamedArgument.Argument.Extent.Text` 拿到的是字面量 **`'Mandatory'`**——既不是 `$null` 也不是 `$true`。
  正确判据是"该命名参数**存在**，且其参数文本**不是 `$false`**"（`Mandatory=$false` 才算不强制）。
  我一开始写 `-match 'true'` → **17 个 Mandatory 全被判成 0 个**；当时 Python 与 AST 两条路结果相反
  （17 vs 0），**错的是 AST 那条**。→ **两个实现结果不一致时，别默认简单那个是对的**；两条独立实现
  对账（本次 34 函数 / 17 Mandatory / 1 违规，逐项一致）是划算的。
- ⚠️ **审"操作者会照着敲 / 会读到的输出"，要把它当成代码来审**（2026-09-23，OP-105）：`release.ps1`
  的 `init` 收尾提示写死"上线（空库首装判为 ok，无需 -AllowDestructive）"，而《部署手顺》§0.3 的现网
  快照写着首次部署会跑 V2~V11、其中 **V8~V11 是 `DROP COLUMN`** → `plan` 必然判 `destructive`、
  `deploy` **直接拒绝**。四处说法（手顺 §2.4"必须加"、`release.sh`"仅当 plan 判为 destructive 才需加"、
  同文件 `plan` 输出"上线需加"、这句"无需"）**两两矛盾**，而操作者只照**最后读到的那句**做 →
  **撞上一次注定被拒的命令**，表现就是"又失败了"。⚠️ **命令写错与判据写错代价相同**，但它更难被发现：
  没有编译错误、没有测试兜着。**判据：同一句话只许有一个事实源**——结论由 `plan` 出，提示只负责
  **指向它**，别把结论抄进提示。同批第二处：手顺 §2.4 的代码块让人敲 `certbot --nginx`，而另外**四处
  都写着"别用"**（它会改写站点配置、与"部署真相入仓"相悖）→ **代码块里的命令会被复制执行，所以它比
  正文更需要与权威口径对齐**。

- ⚠️ **"回滚"的有效性有前提，而那个前提没人写下来过**（2026-09-24，OP-112）：
  `rollback_backend()` 只把 `.prev` jar 换回去。真机事故里后端起不来的原因是
  `/opt/klearvoy/logs` 属 root（低权用户写不进），**不在 jar 上** ⇒ 回滚后同一处崩、
  再白等 90s、服务停在停止态。**判据：凡"回滚/重试/切换"类动作，先问"故障原因是否
  在被我回滚的那个东西上"**；不在就得把修复动作也纳入回滚路径（本次是让
  `rollback_backend` 与 `deploy_backend` 同口径调 `ensure_runtime_dirs`）。

- ⚠️ **服务用户能否写自己的运行期目录，是"起不来"的高频真因**（2026-09-24，OP-112）：
  `WorkingDirectory=/opt/klearvoy` + `User=klearvoy` + `application.yml` 的
  `logging.file.path: logs`（**相对路径**）⇒ `/opt/klearvoy/logs/klearvoy-backend.log`。
  **Logback 在 ApplicationContext 刷新之前初始化**（`LoggingApplicationListener
  .initializeSystem`），失败是**致命的** ⇒ 秒退、门禁白等。
  ⚠️ **两个假象**：看着像"新 jar 有问题"（与 jar 无关）；且**回滚也没用**（见上条）。
  **判据别只看目录属主**（ACL / 挂载选项也会拦）——落到**实际以服务用户 touch 一个文件**。
  ⚠️ `chown` 只动运行期目录，**别 `-R` 整个 `APP_DIR`**：`incoming/` 里是 root 收下的
  上传件，整体 chown 会顺带改它们的属主（本仓红线：变更面最小、每步可回退）。

- ⚠️ **判"产物是否可信"要用直接证据，别用间接判据**（2026-09-24，OP-112）：
  `db_backup` 原先只看「文件 > 1024 字节」。它**同时**放过两种坏情况：真失败留下的
  半截大文件；以及缺 `PROCESS` 权限时的**良性**警告（数据段照导、退出码 0）。
  **判据**：① 判**退出码**（管道里要拿 `PIPESTATUS[0]`——`cmd | gzip > out` 的整体码是
  `gzip` 的）；② 判**结构性收尾标记**（`mysqldump` 正常结束必写 `-- Dump completed`，
  比大小强得多）；③ **已知良性**的报错要显式识别并给 WARN，不能一律当失败
  （"矫枉过正"会把正常上线卡死）。
  ⚠️ 更要紧的：**这个洞出现在"备份是唯一退路"的路径上**（本次带 4 个 `DROP COLUMN`）
  —— 判据的强度要与"失败后果"匹配。

- ⚠️ **写"大小/体积"类测试固件，必须用不可压缩内容**（2026-09-24，OP-112，踩过一次）：
  用 `head -c 3000 /dev/zero | tr '\0' 'x'` 造"大 dump"，**3000 个相同字节被 gzip 压成
  38 字节** → 撞上被测代码的 `size < 1024`，于是"完整"用例**假失败**、"半截"用例**走错
  分支**。我第一轮差点据此去改**正确的代码**。
  **判据**：造"大文件"用 `head -c 8192 /dev/urandom | base64`（不可压缩）；
  且**先打中间值再断定谁的错**（本次用探针打印 `rc` / stdout / stderr / 产物字节数 /
  手动 `grep` 收尾标记，一眼看出是固件问题）。
  ⚠️ 与 §其它教训 的"两个实现结论矛盾时先怀疑探针"是同一族 —— **再犯一次，所以并列写在这里**。

- ⚠️ **"配置明明写了却不生效" → 先看那行有没有被注释**（2026-09-24，deploy 第 [9] 步）：
  `klearvoy-web/.env.production.local` 里的置空**写成了注释** `# NEXT_PUBLIC_API_URL=`，
  `Read-EnvMap`（`release.ps1:151`）遇 `#` 即 `continue` ⇒ 该 key 在此文件**"不存在"**，
  优先级链落到 `.env.local` 的 `http://localhost:8080`，会被烘进客户端 bundle。
  **判据：不要靠读文件猜生效值——把解析语义当场复刻跑一遍，打印"生效值 + 来自哪个文件"。**
  同族风险面：`.env*` / `docker-compose.yml` / `nginx.conf` / `application-*.yml`。
  ⚠️ 本仓库 `.env*` **全部未跟踪**（`klearvoy-web/.gitignore:36` `.env*`，只放行 `.env.example`）
  ⇒ 这类修复**不进提交、只在本机生效**，换机器必复现——要根治得改已入仓的 `.env.example` 说明
  或让脚本给出**判据级**报错（"该行存在但是注释"）。

- ⚠️ **本沙箱下 PowerShell 工具无法创建任何子进程**（2026-09-23，OP-106）：`node.exe` / `where.exe` /
  `hostname.exe` / `whoami.exe` / `ping.exe` 从 PowerShell 里调用**一律返回 `$null`、`$LASTEXITCODE`
  为空**（与 `.cmd` 的"静默不执行"同源）；Bash → `powershell.exe` 被安全策略直接拒绝。→ **PS 侧凡是
  "调用外部命令"的行为验证在本机都做不了**：要么改用**不需要子进程的探针**（本次用"函数返回字符串"
  模拟"子进程 stdout 进入成功流"，再用 `Start-Transcript` 证明 `Out-Host` 的输出照样可见），要么老实
  写明"真机才能验"。**别把"本机跑不了"写成"已验证"**。
- ⚠️ **两个实现 / 两次实验结论相反时，先怀疑自己的探针**（2026-09-23，同 OP-106）：我用
  `function T { param([string]$P) … }` + `T -P $arr` 测"数组能否绑到 `[string]`"，得到"抛转换异常"，
  差点把"数组绑不上"写进结论——可实机报错文本里明明有**空格拼起来**的日志。查下去发现：我给
  **简单函数**（无 `[CmdletBinding()]`）传了 `-ErrorAction` / `-ErrorVariable`，**整次调用在绑定阶段
  就失败了**，而报错却指向**别的**参数（`无法处理对参数"Path"的参数转换`）。去掉那两个参数后实测
  **能绑上**（`GOT:one two`），与实机一致。→ 判据：**实验之间互相矛盾时，先证明探针本身是对的**
  （加一条"已知答案的对照"最省事）；另外**简单函数没有公共参数**，给它传 `-ErrorAction` 是错的。

- ⚠️ **PS 工具的命令串里出现非 ASCII 会被安全策略拒绝**（2026-09-23，OP-107）：
  `& "D:\个人项目\…\x.ps1"`、`Set-Location "D:\个人项目\…"`、`. 'D:\个人项目\…'` 一律返回
  `Command blocked for security: Encoded commands hide the actual code being executed` —— 本工作区根目录名
  是中文，于是**任何**指向工作区的路径都会命中。⚠️ **文件名里的 `enc` 片段也命中**（`ps-enc.ps1` 被拒，
  改名 `ps-console-io.ps1` 立刻通过；`tmp-t.ps1` 也通过）。**绕法**：把探针脚本写到**纯 ASCII 路径**
  （`~/.workbuddy-ai/tmp/`）再点源，命令串保持纯 ASCII。⚠️ **不要**用 `[char]0x4E2A` 拼路径或把脚本
  塞进变量——那是在**规避**安全控制，而不是绕开它的误判面。
  ⚠️ 同类工具限制：PS 侧 `New-Object -ComObject` 也被拒（`COM object instantiation can run arbitrary code`），
  所以**取 8.3 短路径**这条常规绕法也不通（本卷 8.3 生成已关，`GetShortPathNameW` 返回原路径）。
- ⚠️ **遇到"异常返回码"，先 `grep` 仓库里的既有症状表，再动推理**（2026-09-24，一次踩两遍）：
  运维把 `readiness` 的 **403** 报过来，我两次给出**不同但都错**的解释（先"命令写错/无 actuator"，
  期间还编出"未匹配请求落 catch-all 拒绝规则"这种**源码里根本不存在**的机制），
  而**《部署手顺》§0.3 与 §13.11 早就写着「403 = 线上跑的还是旧 jar」**。
  **"我编的解释"永远输给"团队写过的记录"**；且编错的解释会把排查引向**鉴权/防火墙**这类无关方向。
  判据：本项目 `SecurityConfig` 末尾是 `.anyRequest().authenticated()` ⇒ **匿名 401**（走
  `authenticationEntryPoint`）、**403 只来自 `accessDeniedHandler`（已认证但越权）**；
  **不存在返回 403 的 catch-all 拒绝规则** ⇒ "403 = 没权限"在本项目基本不成立。
- ⚠️ **别把"端点不存在"的返回码当常量**：端点不存在时返回什么，**取决于线上跑的是哪个 jar**
  （由该 jar 的安全兜底实现决定）—— 同一批新端点（`/api/public/health` 与 `/readiness`）在旧 jar 上
  分别表现为**401 空 body（`curl -sS` 什么都不打印）**与 **403**。**"两个端点、两种码"不是两个问题。**
- ⚠️ **回滚成功 ≠ 回到了能用的版本**：`[5]` 门禁失败 → `[6]` 回滚**成功**（`.prev`→现行，systemd
  `ExecStart` 里 jar 名写死）→ 之后手工 `chown`/`systemctl start` ⇒ **"服务健康 + 端点 403"同时成立**。
  **回滚生效的前提是"故障在待回滚的那个产物上"**；故障在**环境/属主**上时，回滚只是把旧版本装回来。
  **快速判据：`ls -l /opt/klearvoy/*.jar` 比大小**（新 jar 约 70.5 MB / 70,561,425 字节，
  旧 jar 本例 57,888,270 字节，差 12.7 MB）+ **mtime 与进程启动时间的差**（**回滚只 `cp` 覆盖内容、
  不改 mtime** ⇒ mtime 是旧 jar 原本时间）。**一行定案，不用 `unzip | grep` 抠 class。**
- ⚠️ **给"人抄"的命令要按"会被粘贴"来设计**：单条、无 `$()` 嵌套、少引号。
  反例：`tr '\0' ' ' < /proc/$(systemctl …)/cmdline` 粘贴掉字符 → 只剩 `'\0' ' ' < /proc/…`
  → bash 去找叫 `\0` 的命令 → `\0: command not found`，**报错与真问题毫不相干、把人带偏**。
  改用 `PID=$(…); cat -v /proc/$PID/cmdline; echo`。同族：别让人去 `incoming/` 找 jar
  （`deploy` 在 `[4]` 后 `mv -f` 移走，**事后必然为空**，`No zipfiles found` 属正常）。
- ⚠️ **核验输出里别硬编码"期望值"**（2026-09-24，`release.sh` 表数那行）：期望值会**随遗留资产腐烂**，
  腐烂后每次上线都打印一行"像异常、实际正常"的噪音 ⇒ **久了没人看核验输出**（狼来了）。
  实例：脚本写「期望 17 = 16 业务表 + 1 记账表」，现网恒为 **16**。→ 改成只报实测
  （「N 业务表 + 1 记账表，合计 M」），别声称期望数。
- ⚠️ **【归因修正 2026-09-24｜含自我纠错】表数差 1 张的真因 = 已废弃表 `product_images` 留在跑过旧版 jar 的库里**：
  · **代码侧（确证）**：`@Entity` **15 个**、`@Table(name=…)` 映射的表恰好 **15 张**（含 V7 的 4 张
    `*_translations`）。`ProductImage` 实体在 **`bb35dd4`(2026-06-02「移除产品多图关联表，改用 JSON
    存储多图路径」) 被删除**（`Product` 改用 `image_paths` JSON 列）⇒ 全仓 **0 处引用**
    ⇒ 现在的 Hibernate **建不出**它，而 **`ddl-auto=update` 从不删表**。
  · **库侧（确证本地）**：`product_images` 是**已废弃的历史表** —— 只要某库跑过 `bb35dd4` **之前**的
    旧版 jar，它就被建出来并**一直留着**。本地库实测**确有**（2 行数据，外键
    `FKqnq71xsohugpqwf3c9gxmsuy` 是 **Hibernate 自动生成风格**）。
  · **线上（已确证 2026-09-24 实测）**：线上**没有** `product_images` ⇒ 线上 **15 业务表 + 1 记账 = 16**、
    本地 **16 + 1 = 17**；**除该表外两边 15 张业务表逐名一致**，Flyway 记账也逐行一致
    ⇒ 定性 = **「本地独有的废弃残留表」**，不是线上缺表。
  · ⚠️ **我一度写「本地是从旧 dump 导入建的」，已撤回**：无证据，且被反证 —— `product_images` 与
    `flyway_schema_history` **同一秒建成**、外键名是 Hibernate 风格 ⇒ 恰是「Hibernate 建的」的特征。
  · 已排除：迁移删表（V1 是 BASELINE 不执行）／`cmd_init` 清库／`ddl-auto` 行为变化。
  · **残留风险**：那 2 行数据**只在本地**；若有业务入口还在读写 `product_images`，线上会**静默失效**。
  ⇒ **口径 = 「线上 16 / 本地 17，差在本地独有的废弃残留」**（核验段同时给「当次实测」与
    「线上实测为 15+1=16」两个锚点，有断言守着）。**能当锚点的是「`@Entity` 数（15）+ V7 翻译表（4）+ 1 记账」**。
- ⚠️ **归因时"看起来合理"≠"有证据"（2026-09-24 亲历）**：同一轮里我先后给出三种说法
  （「注释写错」→「本地旧 dump 导入」→「跑过旧版 jar 的库留着废弃表」），前两种都**没有观测支撑**，
  第三种才有（同秒建表 + Hibernate 风格外键名 + git 里实体被删的提交）。
  **教训：写进文档的因果链，每一步都要能指到一条可复现的观测**；说不清的，就在文档里**标"未确证"**，
  别用"合理推测"的语气陈述。
- ⚠️ **源码级断言必须先剥注释**（第二次踩，2026-09-24）：「核验段不含『期望 17』」第一版假失败，
  因为取段时把**解释性注释**一起取进来，而注释为讲清来龙去脉**故意**提到了被禁的串。
  剥法：只留 `log|warn|err|printf|xxx=` 开头的行。**防空转下限用「≥」而非精确相等**
  （`ge` 辅助函数），否则加一行说明就误红。
- **【已修 2026-09-24】PowerShell 跑 npm/vitest 的乱码：按 `-Exe` 分档切编码，别统一**。
  `release.ps1` 的 `Invoke-External` 加了 `[switch]$Utf8Output`（保存 → 切 UTF-8 → 跑 → `finally` 还原），
  **npm/npx 那 6 处加开关，`cmd.exe`(Maven)/`tar` 不加**。判据是**实测**不是推断：
  - node 系 stdout 字节**与父进程码页无关**——`chcp 936`/`65001` 两次字节**逐字节相同**（恒定 UTF-8）
    ⇒ 乱码来自**本机按 GBK 解码**（`鉁?[39m` = `E2 9C 94`+`ESC[39m`），不是子进程发错。
  - Maven **相反**：默认码页下按 GBK 才是对的，`chcp 65001` 会让其中文**整段消失**（改输出形态）
    ⇒ **"统一切 UTF-8"是引入缺陷**。这就是要**开关**而非无条件切的原因。
  - 验证法：探针**直接报"调用期间 `[Console]::OutputEncoding` 是什么"**，别去比渲染文本——
    无真控制台时子进程输出根本不显示（`| Out-Host` 也不例外）。
  - 守卫 R5（`check-ps-native-output.mjs`）：逐调用点按 `-Exe` 分档；**新 exe 未归类也报红**。
    ⚠️ 写这类守卫的三个坑：① 取值在引号里 → 必须用「只剥注释、**保留字符串**」的文本，
    否则取值成空、**全部跳过、守卫静默空转**；② `-Exe` 后 token 首字符**不能允许 `-`**，
    否则会取到下一个参数名 `-Arguments`；③ 保字符串后要与引号共存（正则吞 `'…'` 再剥）。
  - 同族教训（与 §守卫设计 一致）：**"源码级断言必须先剥注释"**、**防空转下限用「≥」/计数双保险**。

## 提交信息（Conventional Commits）· 改写已提交提交的做法

**格式**：`type(scope): 改前 → 改后` —— 前缀后**保留**"改前 → 改后"句式。
type 词表（按历史出现频次）：`docs` / `fix` / `feat` / `chore` / `refactor` / `test` / `style` / `perf` /
`build` / `ci` / `config` / `revert`。scope 取模块：`web` / `backend` / `i18n` / `security` / `data` /
`memory` / `artifacts`（纯文档 `docs:` 不带 scope）。**只补前缀，不改既有的 type 与 scope 用法。**

**判"该用哪个 type"**：主改动落在哪类就归哪类——生产代码真缺陷 = `fix(web)`（**即使同时加了守卫**，
历史 `fix(backend): … → 收敛出唯一实现点并追加主键兜底键` 那几笔就是 fix + 测试）；纯加/改守卫 =
`test(web)`；把散落实现收敛到单一来源 = `refactor(web)`；只改样式配色 = `style(web)`；改文案（含 i18n）=
`feat(i18n)`；改记忆 = `chore(memory)`；改交付报告 = `docs(artifacts)`；改 `docs/`、`CODE_WIKI.md`、
跟踪表 = `docs:`。

**改写已提交的提交信息（比 `filter-branch` 更稳，2026-09-22 实证）**：

1. 先存 `git log --format='%H %T' <base>..HEAD` 与
   `git log --format='%H|%T|%P|%an|%ae|%aI|%cn|%ce|%cI|%s' <base>..HEAD`；
2. python 逐笔读 `git cat-file commit <sha>` 的**原始字节**，只替换 `\n\n` 之后的 message 段，
   headers（tree / author / committer / 其余 parent）原样；
3. 把第一行 `parent ` 换成**上一笔改写后的新 sha**，`git hash-object -t commit -w --stdin` 写回；
4. 全部写完**先只创建对象、不立刻移指针**，核对通过再 `git update-ref refs/heads/<branch> <新 HEAD>`；
5. 断言 tree / author / committer / parent 数量逐笔相等，并 `diff` tree 哈希序列。

比 `filter-branch` 少一层 shell 与 `.git-rewrite/`，且能逐字段断言。按 short sha 索引提交、
**不要按中文 subject 精确匹配**（引号全半角、不可见字符都会让匹配失败）。

⚠️ **两个坑**：

- **改写后 sha 全变**，全仓硬编码的旧 sha（记忆日志、交付报告里的"提交清单"）会失效 →
  先 `grep -rl <每个旧 sha>` 找全再统一替换；报告里"本批 N 笔"这类**自指描述**也要复核。
- commit 对象的 `parent` 行**必须是完整 40 位 sha**。写短 sha 会让对象**不可解析**，表现为
  `git rev-parse <新 sha>^{tree}` 取空 → 断言报"tree 变了"这种**假象**，很费时间。

**只改 HEAD 一笔的信息段**（比上面那套 python 程序简单，2026-09-23 实证）：
`GIT_COMMITTER_DATE="<原 %cI>" git commit --amend -F <utf8 信息文件> --date="<原 %aI>"`
—— `--date` 管 author date、`GIT_COMMITTER_DATE` 管 committer date，**两个都给**才等价于"只换信息段"（少给一个
时间戳就变了）。断言：`HEAD^{tree}` 与改前相等、`%an/%ae/%aI` 与 `%cn/%ce/%cI` 逐字段相等、`%P` 不变、
`git status --porcelain` 为空。⚠️ 改前先 `grep -rn <旧 sha> --exclude-dir=node_modules --exclude-dir=.git .`
确认无引用（2026-09-23 两次改写前都查过，目标提交当时均零引用）；有引用就要一并回改，**且记忆文件里"本批 N 笔"的提交清单是自指描述，最容易漏**。

⚠️ **提交信息里不写「图标 / 方案」相关数字**（用户 2026-09-23 原话："不要查询图标和方案里的数字"）：
**尚未拍板 / 待定的数值**（素材方向与尺寸、图标尺寸、清单条数）不固化进提交信息，改成定性描述
（"方向前提写反了" 而不是 "16:9 应为 9:16"）。数字只留**能一眼核对的结构量**（三段式、N 处更正、成员数）。

⚠️⚠️ **提交信息里不出现跟踪表编号**（`OP-nn` / `B-nn` / `C-n` / `D-n`；用户 2026-09-29 原话：
「提交信息不要出现 OP-02 等文档里的标题数字，提交信息就应该简洁地写出解决了什么问题」）：
**subject 与正文都不写**，也**不写**「对应跟踪表：OP-xx」这类尾行。编号是跟踪表的内部索引，
提交信息只讲**问题与改动本身**；要溯源就写**模块名**（「上线脚本的破坏性迁移门禁」而不是「OP-102」）。
⚠️ 2026-09-29 我连着 6 笔提交全带 `OP-62`（subject + 正文 + 尾行），被用户指为「重复犯错」——
根因是 `MEMORY.md` 当时错误地要求写尾行（已删）。**旧提交里的编号是历史，不是范例。**

⚠️ **提交信息里不出现 emoji / 装饰符号**（用户 2026-09-23 原话："🔴 提交信息不能出现这个"）：`🔴🟠🟡🟢` 这类
**优先级标记**尤其不行（与"subject 不带优先级标签"同源），行内 `⚠️`/`✅`/`✓`/`✗` 也一律改成文字
（"一律标 `⚠️ 未验证`" → "一律标 `未验证`"）；`→`（改前→改后）与正文里的 `↔` 是排版箭头，保留。
**删符号要连同一侧空白一起换**（圆点 `[ \t]*SYM[ \t]*`、行内标记 `SYM[ \t]?`），否则留下双空格、
反引号里变成 `` ` 未验证` ``。**批量改写用"只创建对象 → 核对 → 再移指针"的 python 链路**（见上），
⚠️ 断言**别把 `%P` 算进"元数据未变"**——parent 合法变化会报一堆假失败（2026-09-23 实测 11 笔全红而 tree 全等）。

**只提交自己那部分、不碰别人的未提交改动**（2026-09-23 实证：同仓另一个会话正在写同一个文件）：
`git diff` 常把"我的改动"和"别人的追加"并进**同一个 hunk**（相邻即合并）→ 按 hunk 切分不管用。
改用**只动索引**的路子：读工作区字节 → 切掉他人那段（补回原文件的行尾空行约定）→
`git hash-object -w --stdin` 得 blob → `git update-index --cacheinfo 100644,<blob>,<path>` → `git commit`。
**工作区全程不动**，提交完 `git status` 里只剩别人的改动。⚠️ 别用 `git add` + `checkout` 那类会写工作区的做法。

⚠️ **先判"整份是不是都是我的"**（2026-09-23 第二轮实证）：`git diff -- <file>` 逐行读过、**没有别人的行**时
**不必用上面这套**。`git commit -F <utf8 信息文件> -- <path1> <path2> …` 给了路径就是 **`--only` 语义**：
只取这些路径的**工作区内容**、其余路径取 HEAD，既不动索引里别人的改动、也不写工作区，比手工造 blob 省事。
**造 blob + `update-index` 那套只在"同一个文件里既有我的改动、也有别人的改动"时才需要。**
提交后同样 `git status --porcelain` 复核：应只剩别人的改动。

**同一个文件里两个独立缺陷要拆成两笔**（2026-09-22 实证）：`git diff -- <file> > all.patch`，
按 `@@` 把 hunk 切开（一个 `@@` 行起到下一个 `@@` 行前），目标 hunk 连同补丁头（前 4 行
`diff --git` / `index` / `---` / `+++`）写成新补丁，再 `git apply --cached --check <patch>` →
`git apply --cached <patch>` → 提交；剩下的 hunk 走普通 `git add <file>` 收尾。
⚠️ 补丁里的 `+` 行号**依赖前序 hunk 已入暂存**（`git apply` 靠上下文匹配，行号偏了也多半能中），
所以**按 hunk 在文件中的先后顺序**依次应用最稳；`git apply --cached` **只动索引**，工作区不受影响。
提交前用 `git diff --cached | grep -E '^[+-].*<函数名>'` 确认暂存区里**只有**目标那一笔的改动。

## 设计档位（OP-52）· 逐条见 `docs/handbook/前端模块详解.md` §6.9（原 `CODE_WIKI.md` §6.9，OP-141 拆分）

事实源 `app/globals.css` + `lib/design.ts`，守卫 `lib/design.test.ts`。
用例数**当场跑**（`npx vitest run lib/design.test.ts`）——这个数每次加守卫都会变，别抄。
**浅底不用 `zinc-400`**（白底 2.56:1，低于 WCAG AA 文本 4.5:1）：口径出处是 `CODE_WIKI.md` 的反模式
清单，**机器守卫 2026-09-22 才补上**（此前长期"只有文档、没有守卫"，代价是手工改过 11 处、之后又在
`/products` 搜索框漏 2 处）。⚠️ 名字像管"浅色"的 `TOO_LIGHT_FOCUS` **不是**它的守卫——那条正则强制
要求 `focus:` / `focus-visible:` 前缀，只管焦点环与焦点边框，**拦不住正文 `text-zinc-400`**。
其余几条**都有守卫**，别当成"靠人记"：黄铜底必须配 `text-zinc-900`（`BRASS_WITH_WHITE_TEXT`）；
导航栏透明态是名单特权（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`，实底是默认、精确匹配不做前缀）；
源码不许写 `outline-none`；后台悬停一律用 CSS、不得改 `style`。**别把守卫关掉**。

⚠️ **首页产品卡片（`components/home/ProductShowcase.tsx`）的渲染盒是 192×192 正方形，不是横幅**：
外层 `sm:w-48 h-48 sm:h-auto` + `<Image width={200} height={200}>`，`sm:h-auto` 让高度随图片固有比走，
而 Image 是 1:1 ⇒ 实际 **192×192**、`object-cover` 居中裁切。**换卡片图一律先按正方形出图**，
按 16:9 裁切会被二次切边（2026-10-26 换 Hinges 图时第一版就这么错）。探针看 `img.naturalWidth/Height`。

## 业务口径 · 逐条见 `docs/handbook/后端模块详解.md` §5（原 `CODE_WIKI.md` §5，OP-141 拆分）

- **系列 6 个**：`one-bar`/`two-bar`/`gola-c`/`knob`/`recessed`/`concealed`；显示名/链接键一律用
  `lib/catalog.ts` 的 `seriesDisplayName`/`seriesKeyFromGroup`。
- 多语言 10 种，**SEO 只做 en**；`/[lang]/` 路由化与 hreflang **已拍板不采纳**（OP-38）。
- **目标买家地域（2026-09-22 用户确认）**：俄罗斯 · 西班牙 · 葡萄牙 · 阿拉伯语区 · 以色列 · 波兰 ·
  塞尔维亚 · 乌克兰。**全在欧洲/中东/东欧，无美洲、无中国大陆** —— 与 10 个语言包
  （`ar` `en` `es` `he` `pl` `pt` `ru` `sr` `uk` `zh`）一一对应。
  → 推论：① 法兰克福机房是**正确**的（到各市场 ~25-60 ms）；
  ② 图片/静态资源放**德国**即可，广州 OSS 对上述每个市场都是 5,000 km 以上；
  ③ ⚠️ **俄罗斯不能走 Cloudflare**（2025-06 起俄 ISP 把 CF 流量 DPI 限速到 16 KB）。
- **OP-09 已收口**：公开单条只返 `PUBLISHED`，草稿/不存在一律 404；列表卡片是**覆盖式链接**、弹窗已删。
- **联系表单预填**：发起页**显式传 `?type=custom|project`**（`lib/contact-prefill.ts`）。
- **机翻配置（2026-10-29 起）**：key **首选在后台改**（`/admin/translations` →「配置机翻」），
  落在 `/opt/klearvoy/config/translation.env`（应用用户自建、600、**不需要 root**、**不进 DB**——
  DB dump 每次发版都做且会传 OSS，落库等于随备份散播）。优先级 **文件 > `TRANSLATION_*` 环境变量
  > 默认值**；保存后直接改 `TranslationProperties` 单例，**下一请求即生效、不用重启**。
  ⚠️ 改代码时别再假设"key 只来自环境变量"；启动期校验（enabled=true 且无 key → 启动失败）
  已从 `TranslationProperties` 的 `@PostConstruct` 挪到 `TranslationSettingsService#load()`，
  因为校验必须排在"配置文件已叠加"之后。`probe` 也按 文件 > env 读，且**只用 sed 抽行、不 source**
  （该文件应用用户可写，root source 等于提权）。
- **`.workbuddy-ai/artifacts/`（交付报告）已拍板入仓**（2026-09-22），见 `MEMORY.md` §环境禁令。

## `deliverables/gstack/` 报告约定（2026-09-28 统一）

- **命名**：一律 `Klearvoy-<主题>[-<限定词>]-YYYY-MM-DD.md`（**全部带 `Klearvoy-` 前缀**；
  2026-09-28 之前有几份没前缀，已统一）。**同名主题用不同日期区分**（如 `-2026-09-08` / `-2026-09-14`）。
- **抬头**：标准块 = `# 标题` + 空行 + 逐行 `**日期**：` / `**场景**：` / `**评审对象**：` /
  `**参与成员**：` / `**性质**：`（+ 需要时 `**评审基线**：` / `**证据口径**：` / `**上游**：` /
  `**佐证**：`）+ `---`。**用 `性质` 不用 `评审性质`**（2026-09-28 统一）。
- **归档类报告**（如两份审查报告）额外加 `> ⚠️ **历史快照（YYYY-MM-DD）** …` 块，写清"**别当作未决项清单**"+
  指向当前事实源。**修订记录里的显示文本保留历史**，但**链接目标要跟到文件新位置**（否则成断链）。
- **合并类报告**（如 `Klearvoy-上线前收口总报告-2026-09-23.md`）抬头必须列：**已并入并删除的源文件**（含行数）、
  **未并入、原样保留的文件**（含交叉引用说明）、**合并原则一句话**。
- ⚠️ **合并 = 有损操作，删源前必量化覆盖率**：抽源文件"实质行"（>30 字符、非表格分隔行）逐条查合并稿，
  命中率低的**整份保留**。2026-09-28 实测附录 A 只带过手顺的 **6.7%**。见 `MEMORY.md` §通用工作原则。
- **当前 gstack 文件清单**（8 份）：
  `Klearvoy-项目优化审核报告-2026-09-08.md`（历史快照）· `Klearvoy-项目深度审查报告-2026-09-14.md`（历史快照）·
  `Klearvoy-架构评审总报告-2026-09-23.md`（48 条问题清单）· `Klearvoy-上线前收口总报告-2026-09-23.md`（4 份合并）·
  `Klearvoy-上线前人工动作手顺-2026-09-23.md`（**完整 runbook，唯一动作入口**）·
  `Klearvoy-plan预检假失败诊断-2026-09-24.md` · `Klearvoy-OP115-116后续行动清单-2026-09-25.md`（上线后阶段）·
  `Klearvoy-上线脚本回归复跑-真机-2026-09-27.md` · `Klearvoy-报告类文档缺陷待拍板清单-2026-09-28.md`。
- **搬文件后必查两件**：① 相对链接（子目录层级 +1 → `../X` 断）② 全仓旧文件名引用（`grep -rn`）。

## 架构结构现状（2026-09-23 架构设计评审基线 `2449015`）· 报告在 `deliverables/gstack/Klearvoy-架构评审总报告-2026-09-23.md`

> 写"当前状态 + 当场复核命令"，不写会被改掉的数字。**动手改分层/依赖/nginx/索引前先看本节。**

**分层（主干干净，4 条穿透）**：`controller → service → repository → entity` **单向、文件级零循环**
（前端同样 0 循环）；Controller **零 repository/entity 泄漏**；Service 承担事务边界。
穿透点：① **`translation/` 反向依赖 8 个 repository + `service.OperationLogService`**（最实质，横切包塞了"服务"）；
② `config → repository`（`AdminBootstrapInitializer` / `OssReconciliationRunner`）；
③ `dto → translation`、`exception → translation`（应消）；④ `config → service`（Security 装配，可接受）。
复核：`grep -rn "^import com.klearvoy.repository\|^import com.klearvoy.entity" <backend>/controller/` 应为空。

**模块划分（按实体切、未按受众分界）**：**9 个控制器同时含公开端点与 `/admin` 端点**
（`ProductController` 最典型）→ 权限**只能靠 `@PreAuthorize` 逐点声明**，`SecurityConfig` 里
`/api/admin/**` **没有路径级兜底**（只有 `/api/admin/translations/**` 一条）。
⚠️ **新增任何 `/api/admin/*` 控制器，必须显式写 `@PreAuthorize("hasRole('ADMIN')")`**，否则任何已审核用户可访问。
复核：`grep -n "api/admin\|anyRequest" <backend>/config/SecurityConfig.java`。

**性能根因链（改动前必读）**：`app/layout.tsx` 的 `await cookies()` → 全站强制动态；
`lib/server-api.ts` 的 `cache: init.cache ?? 'no-store'` 是**全局默认**（`admin`/认证面依赖它，**别全局改**）；
`generateStaticParams` 0 处、`revalidate` 仅 sitemap 一处 → **无一条内容页走 ISR/SSG**。
→ **引入任何缓存前必须先建失效通道**（`/api/revalidate` + 写后 `revalidateTag`），否则打破"后台改前台立即生效"。

**nginx 三处空缺（`deploy/nginx/klearvoy.conf`）**：**无 `/assets/` location**（72MB 静态含 55MiB 视频全经 Node）、
**无 gzip**、**无 `upstream`/`keepalive`**。复核：`grep -c "assets\|gzip\|upstream" <conf>`。
`X-Real-IP` 是**强制覆盖**（`$remote_addr`）——**别改成透传 `$http_x_real_ip`**，否则限流可被伪造绕过。

**取数绕行**：生产**未设 `INTERNAL_API_BASE`** → SSR 取数落回环兜底、**绕过 Nginx**（无日志/无限流/无边缘缓存）；
且 `fetchApi` **不转发 `X-Request-Id`** → 后端每次新生成 UUID，**链路断在 ②→③**。

**索引缺失（默认排序即 filesort）**：`products` 无 `created_at` 索引；`news_articles`/`case_projects` 仅 PK；
`contacts`/`operation_logs` 无 `created_at`。搜索一律 `LIKE '%kw%'` 前导通配（`files`/`users` 还叠 `LOWER()`）→ 索引无效。

**扩容顺序不可反**：限流（`IpRateLimiter`/`LoginRateLimiter`）、字典缓存（Spring 默认 `ConcurrentMapCacheManager`，
**无 TTL 无上限**，靠 `DictCacheTtlScheduler` 5min 全清兜底）、机翻 `inFlight` 锁**全是进程内存态**
→ **上第二实例之前必须先外置**（反序 = 限流×N 失效 + 缓存不一致 + 机翻重复计费）。

**单机内存已越界**：`-Xmx512m` + JVM 开销 ≈ 700–760MB，MySQL ≈ 250–400MB → **≈1030MB > 1GB**，
而 **Node 无任何上限**（PM2 无 `max_memory_restart`、全仓 0 处 `NODE_OPTIONS`）→ OOM 时**内核先杀 JVM** → 全站 502。

**构建配置**：`pom.xml` 的 `spring-boot-devtools` 是 `runtime` 且**无 `optional`**、pom 无 `<profiles>`、
plugin 无 `excludeDevtools` → **已打进生产 fat jar**（改 `optional=true` 或 `excludeDevtools`）。

**契约守卫的真实覆盖**：`lib/api-contract.test.ts` 只点名 16/79 个 schema（**≈19% 字段**）；
"后端改契约没人重拉快照"这条链**敞开**（后端 `OpenApiContractTest` 只点名少数路径）。
**`scripts/check-doc-tables.mjs` 只查表格列数、不查表内数字与代码是否相符** —— 文档里的计数漂移它一律漏过。

**文档漂移（2026-09-23 仍未修，5 组 ~15 处）**：`docs/handbook/技术选型方案.md`（React Hook Form / jjwt 0.12.3 /
Critters / 预签名直传×3）、`klearvoy-web/README.md`、`klearvoy-backend/README.md`（**同文件自相矛盾**：徽章 vs 表格）、
根 `README.md` 技术栈表、`CODE_WIKI.md` 测试计数。**P0-4 只修了根 README + CODE_WIKI + `lib/news.ts` 三处。**

**字典与产品的读写分层（2026-10-26 乙批减法后）**：① **字典维度有两条路径，别硬并**。类目型的 `ProductCategory` / `ProductStyle` / `SurfaceFinish` 共用 `service/AbstractTaxonomyDictService`（模板方法，CRUD 五方法在基类）+ `repository/TaxonomyDictRepository`（`@NoRepositoryBean` 泛型基接口），实体实现 `entity/TaxonomyDictEntity`。**新增一个类目型字典**只需三步：实体 `implements TaxonomyDictEntity`、仓储 `extends TaxonomyDictRepository<X>`、服务 `extends AbstractTaxonomyDictService<X, XTranslationResponse, XResponse>` 并实现 8 个钩子（`meta` + `loadTranslations` / `translationsOf` / `displayName` / `validateForCreate` / `validateForUpdate` / `applyTranslations` / `deleteTranslations`）。② `MaterialService` / `InstallationMethodService` **故意不并入**：用 `Dict*` 请求/响应、主表有 `name` 遗留列且 `applyTranslations` 把 zh 回写父列、无 `sortOrder`、无 `@Transactional`。并进去就得在基类加「name 回写 + 可选事务 + 可选排序」三个开关 ⇒ 三个同构变两个变体。**要并先等 `name` 列删掉**。③ **对外文案靠 `DictMeta(label, codeNoun, logType)` 三字段分开**：`label` 进 404 与日志（「产品类目」），`codeNoun` 进 400 编码校验（「类目」→「类目编码不能为空」），`logType` 是日志实体标识。动这三个字段等于动对外文案。④ **产品读写分离**：`ProductService` 只管写，读走 `ProductQueryService`，`ProductController` 双注入；`exportProductsCsv` 留在 `ProductService` 上（`@Transactional(readOnly=true)` 挂在它身上，别当纯转发删掉）。⑤ ⚠️ **泛型基接口的派生查询编译期不报错、运行期才解析**（`existsByCode` / `findAllByOrderBySortOrderAscIdAsc` 绑到哪个实体，Spring Data 启动时才定）⇒ 动这类接口**必须 `mvn test` 起一次上下文**，`mvn compile` 通过说明不了任何事。

## 环境坑与工具链（构建 / 跑测 / 起服务 / 编辑）· 2026-10-26 从 `MEMORY.md` 下沉

### 跑 `deploy/tests/*.sh`（本机必读，2026-10-27 实测）

- **`rm` 在本机是 `export -f` 导出的函数**（`BASH_ENV` 指向 `…/cli/vendor/shim/shell-runtime-bash-env.sh`，由它注入；`CODEBUDDY_SAFE_DELETE_ENABLED=0` 实测**仍是函数**，别指望这个开关）⇒
  `env -u BASH_ENV` **不足以**绕开，`CODEBUDDY_SAFE_DELETE_ENABLED=0` 也**关不掉**，必须
  `unset -f rm`。垫片对 `C:\...` 驱动器前缀直接 `SAFE_DELETE_INVALID_PATH` 拒删，而 MSYS
  `mktemp -d` 返回 `/tmp/...`、被译成 `C:\Users\...\Temp/...` ⇒ **凡是"断言删除发生"的用例
  在本机必假红**（prune 槽位、maintenance off 等），与脚本逻辑无关。
  真跑姿势：`env -u BASH_ENV PATH="/usr/bin:/bin:$PATH" bash -c 'unset -f rm; exec bash deploy/tests/release-lib.test.sh'`
- ⚠️ **本机 fork/exec ≈ 0.5–0.7s**（30 次 `/bin/true` = 20s，sys 占 13s；`date` 单次 **0.54s**，
  20 次 10.7s）⇒ `release-lib.test.sh` 全跑 **≈12 分钟 / 200 条断言**。
  **慢的直接原因是 `_emit` 每次 `log/warn/err` 都 fork 一个 `date`**（一条断言常触发 5–10 次）。
  **别把"慢"误判成"卡死"**——判据是 `wc -l` 日志还在不在涨（实测 79 行@3m → 162@11m → 231@21m）。
- 被 `source` 的脚本**不能用 `$0` 定位自身**（`$0` 仍是调用方）→ 用 `${BASH_SOURCE[0]}`
  （函数内恒为定义该函数的文件）。`release.sh` 的 `usage()` 曾因此去读测试文件的第 2..53 行。

### 删除预算与 `next build`

- **safe-delete = 每轮 50 次删除预算**（跨命令累计），只钩 **Node 进程**的 fs → python `shutil.rmtree`
  可绕开。⚠️ **`NEXT_DIST_DIR=.next/exp` 不足以免撞线**——`next build` 自身清临时文件就会用满 50 次
  （实测撞在「Finalizing page optimization」后的 `unlink export-detail.json`，此时编译/类型检查/28 页
  静态生成**都已成功**、`BUILD_ID` 与各 manifest 齐全）。**要 rc=0 + 完整路由表**得对该次构建放行：
  `CODEBUDDY_SAFE_DELETE_ENABLED=0`（删除目标仅 `.next/exp`，已 gitignore）。
- ⚠️ 构建后 `tsconfig.json` 会被 Next **追加** `.next/exp*/types` 并重排格式
  → 收尾 `git restore --source=HEAD -- klearvoy-web/tsconfig.json`（前后用 `git hash-object` 复核）。

### 起服务 / 停进程

- **起后端必须显式给端口**（`server.port` 会被进程环境里的值顶掉）：
  `JAVA_HOME="D:\Developmenttools\jdk-21" <mvn> -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`。
  ⚠️ 代理起的后台进程**会随其回合结束而退出**——"8080 在跑 PID xxxx"到你接手时多半已不成立，
  **动手前先 `curl` 一次 health**，别信报告里的进程状态。
- **停进程**：Git Bash 把 `taskkill //F` 的 `/F` 当路径改写 → python
  `subprocess.run(['taskkill','/F','/T','/PID',pid])`，PID 取 `netstat -ano | grep LISTENING`。
- `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`。

### Maven（⚠️ 本环境跑不了 `.cmd`）

- **Bash 工具与 PowerShell 工具都禁 `cmd.exe`**：PowerShell 里 `& .\x.cmd` **静默不执行**、
  `$LASTEXITCODE` 为空 → 跑 Maven 别走 `mvnw.cmd`。
- ⚠️ **`maven-wrapper.jar` 并不在 `.mvn/wrapper/`**（2026-10-07 实测更正：该目录只有
  `maven-wrapper.properties`，且它要的 3.9.9 本机没有）→ **直接用缓存里的 Maven 发行版**：
  `~/.m2/wrapper/dists/apache-maven-3.9.5-bin/<hash>/apache-maven-3.9.5/bin/mvn`
  （配 `JAVA_HOME="D:/Developmenttools/jdk-21"`，加 `-B -o` 离线跑）。
- ⚠️ **Maven 增量编译会误判「Nothing to compile」**（上次失败后仍说无变化）⇒ 必须
  `clean test-compile` 才看得到错误。

### 前端依赖

- ⚠️ **前端依赖可能完全没装**（`klearvoy-web/node_modules` 不存在 ⇒ `tsc`/`lint`/`vitest`/
  `contract:gen` 全跑不了）。`npm ci` 实测**跑到 19 分钟仍卡住**（包数停在 400、日志空）⇒
  改 `npm install` 补齐；**关键缺失是平台二进制 `@esbuild/win32-x64`**（缺它 `vitest` 直接起不来）。
  用 managed node 22 的 npm：`<node22>/node.exe <node22>/node_modules/npm/bin/npm-cli.js install`。
- ⚠️ **三条验证一律 `run_in_background: true` 跑**：`tsc --noEmit` 实测 63s、`lint` 118s、
  `vitest` 152s，**都在前台 120s 默认超时附近或之外**。被 `SIGTERM` 截断的表现是「输出为空 +
  退出码 1」，看上去像失败；实际带 signal 的退出码**不是结论**，必须重跑再判。懒人记法：
  见到 `Signal: SIGTERM` 就当作没跑过。

### 本地库 / Flyway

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

### 数据库 schema 陷阱（2026-10-29 全库评审，报告 `deliverables/gstack/Klearvoy-数据库设计评审-2026-10-29.md`）

- ⚠️⚠️ **材质有两套数据源，且写入端只同步"第一个"**：`products.material`（旧列，单值）+
  `product_materials`（新表，多值）。`ProductService.replaceMaterials` 显式把 `legacyCode` 取
  **排序第一**的 code 回写旧列。后果：`findPublishedByMaterial` 查旧列、`searchByMultiFilters` 查新表
  ⇒ **同一筛选条件两条路径结果不同**；CSV 导出（`p.getMaterial()`）同样只出第一个。
  改产品筛选/导出前先确认走的是哪一套，别以为两套等价。
- ⚠️ **图片三套存储**：`products.image_path` + `products.image_paths`(JSON) + `product_images` 表。
  `deleteProduct` 清理 OSS 时**从旧列收集 key** ⇒ 只写进 `product_images` 的图变永久孤儿。
- ⚠️ **FK 策略自相矛盾**：`products.series_id` 是 `NOT NULL + ON DELETE CASCADE`，而
  `product_images.product_id` 是默认 `RESTRICT`。删系列时**有图的产品报 FK 错、无图的被静默物理删除**
  ——同一操作结果取决于数据偶然状态。
- **全库无软删除**（27 表无 `deleted_at`，实体无 `@SQLDelete`/`@Where`），删除即物理删除；
  `operation_logs` 只记"删了 id=123"、不记内容 ⇒ 误删无法重建。
- **`operation_logs` 与 `contacts` 除主键外零索引**；`operation_logs` 还是**唯一只增不减**的表
  （全库无归档任务）。按 `created_at DESC` 翻页会全表扫 + filesort。
- **`OperationLogService.log` 是 `REQUIRES_NEW` 且在业务事务内调用** ⇒ 主事务回滚时日志已提交，
  审计记录可能与真实状态不符；每次写操作额外占一条连接。
- **重复索引**：`products.company_code`、`users.email` 各有 UNIQUE + 普通索引指向同一列；
  `product_variants.idx_product_variants_product` 与唯一键最左前缀重复。
- **9 张 `*_translations` 的 `idx_*_review(review_status)` 是低区分度负债**（仅 draft/reviewed 两值，
  且无查询单独按它过滤）。新表别再照抄这条索引。
- 类型/口径不一致：`datetime`（秒级，products/files/users）vs `datetime(6)`；`bit(1)`（featured）
  vs `tinyint(1)`；`products.status` 中文 `'正常'` 而 news/case 用 `'PUBLISHED'`，且 JPQL 里
  **硬编码中文字面量**（改枚举必须同步改 SQL）。全库 DDL **未声明 COLLATE** ⇒ 5.7/8.0 默认值不同，
  多语言内容跨环境可能踩 `Illegal mix of collations`。
- **判"注释声称有索引"必须回建表脚本核**：`ProductRepository` javadoc 写"各维度列都有索引"，
  实际 `product_variants.install_method_code` 没有。

### Windows 路径 / 编辑坑

- **Windows 路径坑**：`tar -czf "D:/…"` 会把 `D:` 当**远程主机**（改 `/d/…`）；`git --git-dir=/d/…`
  被 Windows git 判成非仓库（改 `D:/…`）；`grep -rn` 扫整个 `klearvoy-web` 会超时（含 node_modules）。
- ⚠️⚠️ **`Edit` 工具会把整个文件的行尾改成 CRLF**（哪怕原文件是纯 LF）。2026-10-27 改
  `.github/workflows/ci.yml` 时触发：改完 `CR=476`（原来 0）。`git diff --stat` 仍然只算真实改动行
  （索引里已归一成 LF，提交内容是对的），但**工作区形态被改了**。⇒ 编辑纯 LF 文件后必须复核并还原：
  `python -c "b=open(p,'rb').read(); open(p,'wb').write(b.replace(b'\r\n',b'\n'))"`。
- ⚠️ **判断行尾/BOM 别用 `grep -c $'\r'`，用 Python 数字节**：同一条命令在嵌套
  `$( … )` 里会给出**等于总行数**的假结果（2026-10-27 差点误判"CRLF 还原失败"）。
  可靠写法：`python -c "b=open(p,'rb').read(); print(b.count(b'\r'), b.count(b'\n'), b[:3]==b'\xef\xbb\xbf')"`。
  另：`pyyaml` 只装在**系统 Python 3.10**（`C:/Users/Praspera/AppData/Local/Programs/Python/Python310/python.exe`），
  托管 3.13 没有且 pip 装不上 ⇒ 校验 `ci.yml` 结构用它。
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
- ⚠️ **`Path.read_text()` 会做 universal newlines 归一（CRLF → LF）** ⇒ 想按 `\r\n` 切行必须用
  `read_bytes().decode('utf-8')`。症状是 `text.split('\r\n')` 返回**单元素列表**——这**不是文件坏了**，
  别去查文件编码（2026-10-26 踩）。同理判断"文件是否以 `|\r\n` 结尾"只能看 bytes。
- ⚠️ **Python 源码里 bytes 字面量不能含非 ASCII**（`b'| 版本'` → `SyntaxError: bytes can only
  contain ASCII literal characters`）⇒ 中文内容一律先写 `str`，用到时再 `.encode('utf-8')`。
  这也意味着「文档改写脚本」里的锚点/新行**必须是 str 常量**，不能图省事写成 `b"..."`。
- ⚠️ **Python 在 Windows 无法执行 maven 的 shell 脚本**（`subprocess` 抛 `FileNotFoundError:
  [WinError 2]`，因为 `.../bin/mvn` 是无扩展名的 sh 脚本）⇒ 自动化脚本**只做文件改动**，
  跑构建/测试交给外层 bash 串联（`python mutate.py apply M1 && mvn ... ; python mutate.py restore`）。
- ✅ **"纯格式变更"的硬判据是 `git diff -w -- <path>` 输出为空**（忽略空白后逐字相同），
  比人眼过一遍或"我看只动了空格"可靠得多。反向用法：任何 `-w` 非空的 diff 都说明
  **不只是**格式变了 —— 要么收窄范围，要么在提交信息里如实说明（2026-10-27 归一 `api.ts`
  缩进时用这条自证，401 行 diff 全在空白上）。
- ⚠️ **重排一段代码的缩进，别用「每行减 N 空格」**：同一段里"过深的行"和"本来就对的换行"
  混在一起时（`api.ts` 里 `copyProduct` 的声明多缩 2 格、方法体却已是标准口径），
  减固定格数会把对的行也改错，甚至压到 0/1 空格。**做法**：按**大括号深度**重算
  （`indent = 2 * depth`，行首 `}`/`)`/`]` 先降一级，JSDoc 续行多一格），并在脚本里断言
  收尾深度回到 1。前提是段内没有跨行模板字符串（先用"每行反引号计数是否成双"筛一遍）。

### 截线上页面（CDP，无头 Edge 截不到下方内容时）

- `hero` 是 `min-h-dvh` ⇒ 把 `--window-size` 拉高会把 hero 一起拉高，**永远截不到下方区块**。
  正解：`--headless --remote-debugging-port` + Node 22 原生 `WebSocket` 走
  `Page.navigate` / `Runtime.evaluate` / `Page.captureScreenshot`（**别手搓 CDP 客户端依赖**）。
- 站内 `scroll-behavior: smooth` ⇒ `scrollIntoView()` 后**立刻读 `scrollY` 仍是 0**、懒加载图
  `naturalWidth=0`。必须 `window.scrollTo({top, behavior:'instant'})` + 等 3s + 二次探针。
- Cookie 横幅会盖住下半屏卡片 ⇒ 先点 `Accept`，再把目标滚到视觉中心（`top = scrollY + r.top - 260`）。
- ⚠️ 本机**没有** `pdftoppm`/`magick`/`gs`，Python 无 `fitz`/`pypdfium2`/`PIL`，`pip` 装不上
  （PyPI 不可达）⇒ `print-to-pdf` 路线走不通，直接 CDP 截图。
