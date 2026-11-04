# 系统设计：Klearvoy 产品表重规划（2026 数据表入库 + 多维筛选）

> 文档类型：系统设计（架构 + 任务分解）
> 作者：Bob（架构师）｜ 输入：`docs/design/PRD-产品表重规划.md` + 主理人已核实的技术事实
> 状态：**✅ 已实施并上线（2026-10）**——原「待评审 → 交给 Engineer 实现」已结束。本设计已落库为 Flyway
> **`V13`~`V21`**（V13 建 8 张产品字典/译文表 → V14 建 3 张关系表并复活 `product_images` → V15 灌字典种子
> → V16 导入 2026 产品数据 209 条 → V17~V20 回填与修正 → V21 清除 15 条历史测试产品），
> 已于 2026-10-05 随现网发版上线（`MAX(version)=21`、27 张业务表、products 209 行）。
> 执行记录见 [`Klearvoy-A5发版-现网V13V21与ddl-auto切换-2026-10-05.md`](../../deliverables/gstack/Klearvoy-A5发版-现网V13V21与ddl-auto切换-2026-10-05.md)；
> 数据导入结果见 [`import-report-2026.md`](./import-report-2026.md)。
> **⚠️ 本文件保留作设计过程存档**：下面「任务分解」「Anything UNCLEAR」等节写于实施之前，其中的
> 「待办/待确认」多已落地，**当前未完成项一律以 [`优化点.md`](../handbook/优化点.md) 为准**。
> **定位：增量改造已有生产系统（Spring Boot 3 + Flyway + Next.js），遵循最小变更原则，不推翻现有架构。**

---

## 0. 结论速览（TL;DR）

| 议题 | 结论 |
|---|---|
| **Excel 导入** | **一次性外部脚本生成 SQL 迁移**（Node `.mjs`），**不引入 Apache POI** |
| **变体建模** | **引入 `product_variants`（SKU）层**，但 SKU 维度 = **规格/尺寸 × 安装方式**；**材质/表面处理留 SPU 级多对多**（严格按 PRD R4/R5/R6/R7 的边界） |
| **复合材质** | 按 `+` 拆分 → 多对多 `product_materials`；**不同源词各建独立 code，不静默合并** |
| **多值表面处理** | 按 `/ ； 、 换行` 拆分 → 多对多 `product_finishes`；**`+` 不拆**（双色属同一种表面处理） |
| **规格** | 拆分后落到 `product_variants`，解析数值尺寸（length/width/height mm），解析不确定标 `needs_review` |
| **类目（8 类）** | 新建 `product_categories` + `product_category_translations`，产品挂 `category_id`（可空，不阻塞导入） |
| **风格系列（8 个）** | **新建 `product_styles` + `product_styles_translations`**（含 4 属性：风格关键词/目标客户/价格定位/设计特征） |
| **结构系列（现有 `series`）** | **保持不动**——现有 `series` 是**拉手结构分类**（1条形/2条形/Gola C型/旋钮/嵌入式/隐藏式，与 `products.subtype` 内容重复），只对拉手有意义；与风格系列**正交**。前端两个维度分别命名 **「结构系列」(series)** / **「风格系列」(style)** |
| **双型号** | `products` 加 `sht_model`（尚宏堂型号，可空，1:1）；`company_code` 仍是克莱恩路型号（唯一主键） |
| **导入范围** | **209 个产品**（主表 208 + 壁挂 sheet 仅新增的 `FI.0166`）；**208 张图**（`FI.0166` 无图，留空 + `needs_review`） |
| **图片落库** | 外部脚本抽取（xlsx=zip，`drawing1.xml` 行锚定）→ 经后端 `/api/files/upload` 传 OSS → 落 `product_images`（复活死表，加列）；产出**人工抽样校验对照表** |
| **迁移编号** | **V13**（taxonomy + 风格系列表）· **V14**（products 扩列 + 关系表 + product_images 复活）· **V15**（字典种子）· **V16**（209 行数据导入，脚本生成） |
| **与现有 15 行共存** | **追加导入（insert-only）**，`company_code` 格式不冲突；demo 行后续单独清理（可回滚窗口） |

---

# Part A：系统设计

## 1. 实现方案

### 1.1 核心难点分析

| 难点 | 说明 | 风险 |
|---|---|---|
| **H1 浮动图片抽取** | 208 张 JPEG 是 `xl/drawings/drawing1.xml` 里的 `<oneCellAnchor>`，**不在单元格值里**；需按行锚定 → `rId` → `xl/media/imageN.jpeg` | 高（映射错则图文不符） |
| **H2 多值/复合字段解析** | 规格/尺寸、表面处理/颜色、材质在单格内以 `/ ； 、 换行 +` 混合分隔；还有括注（`2.0M（适配1.6-2.0M门板）`）、双色（`黑+铬`） | 中（解析错则信息落入兜底文本） |
| **H3 变体粒度** | 源数据无 SKU 编码、无"有效组合"声明；若做笛卡尔展开即**编造数据** | 高（过度建模 vs 信息丢失） |
| **H4 多维筛选性能** | 列表页要按 类目/风格系列/材质/表面处理/安装方式/尺寸区间 组合筛选，且必须**走索引**、**分页不退化**（现有 `@EntityGraph + 分页` 对集合 fetch 会退化成内存分页） | 中 |
| **H5 多数据源 join** | 主表 208 行 + 对应表（`尚宏堂&克莱 目录型号对应 V2.xlsx`）按型号 join 补 类目/风格系列/尚宏堂型号/尺寸；壁挂 sheet（25 行）中 24 行主表已存在（仅补 `sht_model`），**仅 1 个新型号 `FI.0166`** | 中（19 行仅主表缺 category/style；`Q-139` 对应两行需按 company_code 精确匹配） |
| **H6 幂等与回滚** | 迁移必须过 `scripts/check-migration-idempotency.mjs`；MySQL DDL 隐式提交，无法自动回滚 | 中 |

### 1.2 选型与理由（逐项回答主理人指定问题）

#### ① Excel 导入：**一次性外部脚本生成 SQL**（否决 Apache POI 写 Java 导入器）

**结论：外部脚本（Node `.mjs`）→ 生成幂等 Flyway 迁移 V16。**

理由：
1. **项目无 POI，为一次性导入引入 ~10MB 依赖 + 需自建 CLI/事务/干跑设施，性价比低**（pom 实测只有 spring-boot-* / mysql / jjwt / springdoc / oss / flyway / h2 / devtools / lombok）。POI 会永久进入生产 jar，而导入只用一次。
2. **图片是浮动对象**，POI 读 anchor（`XSSFDrawing`/`XSSFClientAnchor`）与直接解 xlsx(zip) 的 `drawing1.xml` **工作量相当**，POI 无额外收益。
3. **PRD §4.3 要求"导入前 dry-run，产出异常报告"** —— 外部脚本天然支持"只产报告不写库"，且**不污染生产 jar**（不留下一次性死代码）。
4. **生成 SQL 交给 Flyway** → 复用现有的：版本历史、**幂等门禁** `check-migration-idempotency.mjs`、回滚窗口、"迁移即文档"的可评审性。loud：异常在生成期即报错/进清单，而非运行期静默。
5. **脚本用 Node**：仓库根 `scripts/*.mjs` 已是既有工具链（`check-migration-idempotency.mjs` 等），Node 20 可用；避免把 Python 引入工具链。
6. 未来若要做"运营在线上传 Excel 导入"，届时再评估 POI；**本轮不需要**。

> 脚本读取源文件、产出 ① `V16__import_2026_products.sql` ② `docs/design/import-report-2026.md`（异常清单）③ `docs/design/image-contact-sheet.html`（图文对照抽样页）。**图片上传复用后端既有 `POST /api/files/upload`（businessType=products）**，无需在脚本里引入 OSS SDK，凭据与 `FileRecord` 记账全部复用 `AliOssUtil`。

#### ② 变体/SKU 建模：**引入 `product_variants`（SKU）层，但边界严格按 PRD**

**结论：引入两层（SPU = `products`；SKU = `product_variants`），SKU 维度 = 规格/尺寸 × 安装方式；材质/表面处理**不**下沉到 SKU，保持 SPU 级多对多。**

理由：
- PRD R7 明确"倾向引入"，且给出**建模边界**："仅当某维度在产品上多值时才下沉为 SKU 维度；单值维度留在 SPU"。
- 但 PRD **R4（材质）与 R5（表面处理）明确要求"多对多字典"**（SPU 级），**R6（规格）才要求进 SKU 层**。故 SKU 维度实际 = **规格 × 安装方式**，颜色/材质是 SPU 共享维度。这既满足"同型号多款"，又**避免笛卡尔爆炸**。
- **不编造组合**（loud 优于 silent）：源数据没有"哪些规格×颜色是有效组合"的信息。若强行笛卡尔展开 = 造数据。因此：
  - 每个产品**至少 1 个 variant**（无规格分化时 = 1 个 `is_default` 默认变体）；
  - 多规格产品 → 每规格 1 个 variant；
  - 安装方式变体（`WA.0001–0008`、`LM.2001 表面安装/边拉手`）→ 按安装方式分 variant；
  - **颜色不参与 variant**（留 SPU 多值），除非后续业务明确"某色只配某规格"（P2，预留 `product_variants` 可扩列）。
- "WA.0001–0008 归一为 SPU + 变体"：主表本就 8 行（各一个 company_code），**各自仍是独立 SPU**（因为 company_code 唯一、对外型号不同）；PRD §4.1"19 个仅主表…保留"支持这一取舍。变体层用于承载"同 SPU 内的规格/安装分化"，而非合并不同 company_code。

> 争议点（明确标出）：PRD R7 标题写"必须引入 SPU→SKU"，并举例 `WA.0001–0008 归一为 SPU + 变体`。本设计**把 company_code 视为 SPU 身份**（对外唯一型号），因此 WA.0001–0008 保持 8 个 SPU；若业务坚持"WA 是一个 SPU、0001–0008 是它的变体"，则需改 `company_code` 唯一约束语义 —— 见 §5 UNCLEAR-1。

#### ③ 多值属性 & 复合材质的存储形态

| 字段 | 源形态（实测） | 拆分规则 | 落库形态 |
|---|---|---|---|
| **材质** | `铝合金+钢`、`锌合金+钢+塑料`、`压铸实心铝合金` | 按 `+ ＋` 拆；**不同词各建 code，不静默合并** | `product_materials` 多对多；`source_token` 记原词 |
| **表面处理/颜色** | `青铜色/白色/铁灰`、`罗马灰/黑+铬`、`黑+浅棕/英伦灰/英伦金` | 按 `/ ／ ； ; 、 换行` 拆；**`+` 不拆**（双色=一种表面处理） | `product_finishes` 多对多；`source_token` 记原词 |
| **规格/尺寸** | `2.0M（适配1.6-2.0M门板）；2.4M…`、`199*52*13MM`、`1.9M / 2.3M / 2.7M` | 按 `/ ； ; 、 换行` 拆；正则解析数值尺寸 | `product_variants`（每规格一行），解析出 `length_mm/width_mm/height_mm`；解析失败 → `size_text` 原样 + `needs_review=1` |

实测分隔符统计：规格列 `/` 出现 87 行、`；` 68 行、`、` 2 行；材质 `+` 命中 17 行复合；表面处理含 `+` 的双色若干。

材质源词（实测去重）：`铝合金(165) 锌合金(24) 钢(2) 锌(5) 镁(9) 塑料(1) 尼龙塑料(3) 压铸实心铝合金(7) —(10 空)`。→ 脚本产出一张**「源词 → 字典 code」映射表**（`docs/design/material-code-mapping.md`）供人工复核；默认 1:1 建 code，**不合并**（合并会掩盖源数据差异）。

#### ④ 类目（8 类）与风格系列（8 个）建模

- **类目**：**新建独立字典** `product_categories` + `product_category_translations`（多语言，复用仓库 V7 翻译表范式）。产品挂 `category_id` FK **可空**（对应表缺类的行不阻塞导入）。8 类 = 对应表 A 列去重（拉手/功能五金/衣柜收纳/衣钩/收纳五金/LED照明五金/客厅收纳/厨房收纳）。
- **风格系列**：**新建独立表** `product_styles` + `product_styles_translations`（DDL 完全复用 `product_categories` 范式），含 4 个营销属性（风格关键词/目标客户/价格定位/设计特征，多语言、可空）。产品挂 `style_id` FK **可空**（`ON DELETE SET NULL`）。
  - 对应表右侧 L–P 列即 8 个风格系列 + 4 属性：现代简约（极简、直线条、功能主义｜全屋定制、公寓项目｜中端｜无装饰，几何造型）、轻奢高端、工业风、北欧自然、古典复古、儿童/趣味、功能特殊、工程定制。
  - **对应表 E 列（c5，系列）实测值域只有 `1/2/4/空`**，与系列字典 c11 编号一一对应、无歧义：`1`→现代简约（67 行）、`2`→轻奢高端（41 行）、`4`→北欧自然（3 行）、空→缺失（62 行，置空 + `needs_review`）。
  - ⚠️ **V15 种子必须排除**系列字典旁挂表里两行非系列项：`9`→`预留/未来`、`字母代号`→`表面处理汇集`（后者是另一张旁挂表的表头混入）。
- **结构系列（现有 `series`）**：**保持不动、不加列**。理由（主理人实测）：现有 `series` 是**拉手结构分类**（`1条形 / 2条形 / Gola C型 / 旋钮 / 嵌入式 / 隐藏式`，slug 为 one-bar/two-bar/gola-c/knob/recessed/concealed），与 `products.subtype` 内容重复，且只对拉手有意义（对门板矫正器/酒架/挂衣杆等无意义）。它与风格系列**语义正交**，混入同表会让前端「系列」筛选同时出现「1条形」和「现代简约」。
  - **维度命名（前端 + 契约统一）**：现有 `series` = **「结构系列」(structure series)**；新建 `product_styles` = **「风格系列」(style)**。二者独立筛选、独立展示。
- 类目 / 结构系列 / 风格系列**三者正交**（PRD R2/R3）。

#### ⑤ 双型号建模

- `products.company_code` = **克莱恩路型号**（`FI.0111`，已存在的唯一键）= 对外主键。
- **新增可空列** `products.sht_model` = **尚宏堂型号**（`SHT-25067`/`HC-13118`/`Q-147`），建索引供内部检索（US3）。
- **来源**：主表无尚宏堂型号列 → 由**对应表 F 列**（按 company_code join）**+ 壁挂 sheet**（`壁挂五金件92-94页`）共同填充。壁挂 sheet 的 24 行不是新产品，而是 `sht_model` 映射来源，例如 `FI.0148←Q-147`、`FI.0159←Q-139`、`FI.0166←Q-139`、`FI.0172←Q-169`（完整 24 条见 `import-report`）。
- 1:1 为主 → **不建独立实体**（PRD R1）。
- 一格多型号（`WA.0001\nWA.0002`）视为**数据质量问题**：迁移时按换行拆分，**取首个匹配本行 company_code 的**，其余进 `import-report` 供人工核对；不建模为多值。
- ⚠️ **`Q-139` 在壁挂 sheet 对应两行**（`FI.0159` 踢脚线紧扣片、`FI.0166` 踢脚线调节）——按 company_code **精确匹配**，不假设尚宏堂型号唯一；重复/冲突进 `import-report`。

#### ⑥ 208 张图片：抽取 → 上传 → 落库

```
xlsx(zip)
 └─ xl/drawings/drawing1.xml        208 × <oneCellAnchor><from><col>1</col><row>N</row></from> r:embed=rIdX
 └─ xl/drawings/_rels/drawing1.xml.rels   rIdX → ../media/imageX.jpeg
 └─ xl/media/image*.jpeg            208 张
          │  (行锚定：row N(0-based) = 数据第 N 行，与 208 产品一一对应)
          ▼
   脚本抽取 → 临时目录 + 记录 (rowIndex, dataRow, company_code, localPath)
          ▼
   POST /api/files/upload (ADMIN token, businessType=products)  ← 复用 AliOssUtil / FileRecord
          ▼
   返回 FileResponse.fileUrl（OSS 地址）
          ▼
   生成 V16：INSERT INTO product_images (product_id, image_path, is_cover, sort_order, source_row)
             SELECT p.id, '<oss-url>', 1, 0, <row> FROM products p
             WHERE p.company_code='<code>' AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id=p.id AND pi.image_path='<oss-url>');
          ▼
   人工抽样：脚本产出 image-contact-sheet.html（行号 | company_code | 缩略图）供 R9 要求的人工校验
```

**映射确定性**：实测 `oneCellAnchor` 208 个、`r:embed` 208 处、数据行 208 → 1:1，首个 anchor `row=1` ↔ 数据第 1 行 `FI.0111`。脚本仍对"行数不符/缺图/多余图"**显式报错**（loud）。

**图片范围**：共 **208 张**（主表 208 行各 1 张）。**第 209 个产品 `FI.0166`（壁挂 sheet 新增）无图** → `product_images` 不写行，产品 `needs_review=1` 并进 `import-report`。

### 1.3 架构模式

- 后端：**分层架构**（Controller → Service → Repository），沿用现有约定；新增维度表用**独立小 Service + Repository**，产品聚合读在 `ProductService` 组装（沿用现有"批量装载避免 N+1"范式）。
- 前端：**URL 为唯一状态源**（现有 `productsFilterPath` 口径），新增筛选维度全部进 URL；类型来自 OpenAPI 契约生成（`contract:pull` → `contract:gen`）。
- 数据迁移：**Flyway 前向迁移 + 外部一次性生成器**，符合现有《迁移规范》。

---

## 2. 文件清单（相对路径）

> 标注：【新增】/【修改】。根目录以 `D:/个人项目/klearvoy-main/` 为基准。

### 2.1 后端 — Flyway 迁移

| 文件 | 动作 | 内容 |
|---|---|---|
| `klearvoy-backend/src/main/resources/db/migration/V13__create_product_taxonomy_tables.sql` | 【新增】 | 建 `product_categories` / `product_category_translations` / `product_styles` / `product_styles_translations` / `surface_finishes` / `surface_finish_translations` / `material_translations` / `installation_method_translations`（共 8 张） |
| `klearvoy-backend/src/main/resources/db/migration/V14__extend_products_and_relations.sql` | 【新增】 | `products` 加列（sht_model/category_id/**style_id**/needs_review）；建 `product_materials` / `product_finishes` / `product_variants`；`product_images` 复活加列（**不改 `series` / `series_translations`**） |
| `klearvoy-backend/src/main/resources/db/migration/V15__seed_product_taxonomy_dicts.sql` | 【新增】 | 种子：8 类目、8 风格系列 + 4 属性、表面处理字典、材质补 code、各字典 zh/en 译文（`INSERT IGNORE`；**排除 `预留/未来` 与 `表面处理汇集` 两行非系列项**） |
| `klearvoy-backend/src/main/resources/db/migration/V16__import_2026_products.sql` | 【新增·脚本生成】 | **209 行产品** + 译文 + M2M + variants + images（全部幂等守卫） |

### 2.2 后端 — 实体 / 仓库

| 文件 | 动作 |
|---|---|
| `.../entity/ProductCategory.java` · `ProductCategoryTranslation.java` · `ProductStyle.java` · `ProductStyleTranslation.java` · `SurfaceFinish.java` · `SurfaceFinishTranslation.java` · `MaterialTranslation.java` · `InstallationMethodTranslation.java` · `ProductMaterial.java` · `ProductFinish.java` · `ProductVariant.java` · `ProductImage.java` | 【新增】 |
| `.../entity/Product.java` | 【修改】加 `shtModel` / `category`(ManyToOne) / `style`(ManyToOne) / `needsReview` |
| `.../repository/ProductCategoryRepository.java` · `ProductCategoryTranslationRepository.java` · `ProductStyleRepository.java` · `ProductStyleTranslationRepository.java` · `SurfaceFinishRepository.java` · `SurfaceFinishTranslationRepository.java` · `MaterialTranslationRepository.java` · `InstallationMethodTranslationRepository.java` · `ProductMaterialRepository.java` · `ProductFinishRepository.java` · `ProductVariantRepository.java` · `ProductImageRepository.java` | 【新增】 |
| `.../repository/ProductRepository.java` | 【修改】加多维筛选 JPQL（EXISTS 子查询，保持分页在 DB） |

### 2.3 后端 — 服务 / 控制器 / DTO

| 文件 | 动作 |
|---|---|
| `.../service/ProductCategoryService.java` · `ProductStyleService.java` · `SurfaceFinishService.java` | 【新增】 |
| `.../service/ProductService.java` | 【修改】详情/列表组装 variants/finishes/materials/category；多维筛选编排 |
| `.../service/DictLookupService.java` | 【修改】材质/安装方式名映射改多语言 |
| `.../controller/ProductCategoryController.java` · `ProductStyleController.java` · `SurfaceFinishController.java` | 【新增】公开字典读 + ADMIN 写 |
| `.../controller/ProductController.java` | 【修改】`GET /api/products` 扩展多维筛选参数 |
| `.../controller/MaterialController.java` · `InstallationMethodController.java` | 【修改】返回多语言 |
| `.../dto/response/ProductCategoryResponse.java` · `ProductStyleResponse.java` · `SurfaceFinishResponse.java` · `ProductVariantResponse.java` · `ProductMaterialResponse.java` · `ProductFinishResponse.java` · `ProductImageResponse.java` | 【新增】 |
| `.../dto/response/ProductResponse.java` · `DictResponse.java` | 【修改】加字段/多语言 |
| `.../dto/request/ProductCreateRequest.java` · `ProductUpdateRequest.java` | 【修改】加 variants/materialIds/finishIds/categoryId/**styleId**/shtModel |
| `.../config/CacheNames.java` · `SecurityConfig.java` | 【修改】新缓存名；新公开端点放行 |

### 2.4 后端 — 测试

| 文件 | 动作 |
|---|---|
| `.../test/.../ProductVariantRelationIntegrationTest.java` · `ProductMultiFilterIntegrationTest.java` · `ProductCategoryDictIntegrationTest.java` | 【新增】 |
| `.../test/.../OpenApiContractTest.java` · `ProductQueryCombinationIntegrationTest.java` | 【修改】纳入新端点/新参数 |

### 2.5 前端

| 文件 | 动作 |
|---|---|
| `klearvoy-web/lib/api-types.ts` · `klearvoy-web/contract/openapi.json` | 【修改·生成】契约重生成 |
| `klearvoy-web/lib/api.ts` | 【修改】新类型 + 新端点封装（getProductCategories/getProductStyles/getSurfaceFinishes） |
| `klearvoy-web/lib/catalog.ts` | 【修改】`CatalogProduct` 加 variants/finishes/materials/category/**style**/shtModel；详情取值函数 |
| `klearvoy-web/lib/products-query.ts` | 【修改】多维筛选参数（category/**styleId**/seriesId/finish/install/sizeMin/sizeMax） |
| `klearvoy-web/app/products/page.tsx` · `app/products/ProductsClient.tsx` | 【修改】新筛选条 |
| `klearvoy-web/app/products/[id]/page.tsx` · `[id]/ProductDetailClient.tsx` | 【修改】变体选择器 + 结构化属性 |
| `klearvoy-web/components/products/ProductCard.tsx` | 【修改】展示材质/颜色标签 |
| `klearvoy-web/components/admin/ProductForm.tsx` · `app/admin/dict/page.tsx` | 【修改】变体/材质/表面处理/类目录入 |
| `klearvoy-web/i18n/locales/*.ts`（10 个） | 【修改】新标签文案 |
| `klearvoy-web/lib/products-query.test.ts` · `catalog.test.ts` · `api-contract.test.ts` | 【修改】回归 |

### 2.6 脚本 / 文档

| 文件 | 动作 |
|---|---|
| `package.json`（仓库根） | 【新增】导入脚本依赖声明（`fflate`/`fast-xml-parser`） |
| `scripts/import-2026-products.mjs` | 【新增】导入主脚本 |
| `scripts/lib/xlsx-extract.mjs` | 【新增】xlsx 解包 + 图片锚定抽取 |
| `scripts/lib/normalize.mjs` | 【新增】多值/复合/尺寸解析 |
| `docs/design/import-report-2026.md` · `docs/design/material-code-mapping.md` · `docs/design/image-contact-sheet.html` | 【新增·脚本生成】 |

---

## 3. 数据模型

### 3.1 类图（Mermaid classDiagram）

```mermaid
classDiagram
    class Product {
        +Long id
        +Long version
        +String companyCode  "克莱恩路型号(唯一)"
        +String shtModel     "尚宏堂型号(可空)"
        +String installationMethod  "默认安装方式(兼容)"
        +String material     "遗留(兼容,将被M2M取代)"
        +Series series
        +ProductCategory category  "可空"
        +ProductStyle style  "可空(风格系列)"
        +String subtype
        +String status
        +String creator
        +String remark
        +String imagePath
        +String imagePaths
        +boolean needsReview
        +LocalDateTime createdAt
        +LocalDateTime updatedAt
    }
    class ProductTranslation {
        +Long id
        +Product product
        +String lang
        +String name
        +String description
        +ReviewStatus reviewStatus
    }
    class Series {
        +Long id
        +Long version
        +String slug
    }
    class SeriesTranslation {
        +Long id
        +Series series
        +String lang
        +String name
        +String description
        +ReviewStatus reviewStatus
    }
    class ProductCategory {
        +Long id
        +String code
        +int sortOrder
        +Long version
    }
    class ProductCategoryTranslation {
        +Long id
        +ProductCategory category
        +String lang
        +String name
        +ReviewStatus reviewStatus
    }
    class ProductStyle {
        +Long id
        +String code
        +int sortOrder
        +Long version
    }
    class ProductStyleTranslation {
        +Long id
        +ProductStyle style
        +String lang
        +String name
        +String description
        +String styleKeywords    "风格关键词"
        +String targetCustomers  "目标客户"
        +String pricePositioning "价格定位"
        +String designFeatures   "设计特征"
        +ReviewStatus reviewStatus
    }
    class Material {
        +Long id
        +Long version
        +String code
        +String name  "遗留中文列(兼容)"
    }
    class MaterialTranslation {
        +Long id
        +Material material
        +String lang
        +String name
        +ReviewStatus reviewStatus
    }
    class InstallationMethod {
        +Long id
        +Long version
        +String code
        +String name
    }
    class InstallationMethodTranslation {
        +Long id
        +InstallationMethod method
        +String lang
        +String name
        +ReviewStatus reviewStatus
    }
    class SurfaceFinish {
        +Long id
        +String code
        +int sortOrder
        +Long version
    }
    class SurfaceFinishTranslation {
        +Long id
        +SurfaceFinish finish
        +String lang
        +String name
        +ReviewStatus reviewStatus
    }
    class ProductMaterial {
        +Long id
        +Product product
        +Material material
        +int sortOrder
        +String sourceToken
    }
    class ProductFinish {
        +Long id
        +Product product
        +SurfaceFinish finish
        +int sortOrder
        +String sourceToken
    }
    class ProductVariant {
        +Long id
        +Product product
        +String variantCode
        +String sizeText
        +BigDecimal lengthMm
        +BigDecimal widthMm
        +BigDecimal heightMm
        +BigDecimal thicknessMm
        +String installMethodCode
        +boolean isDefault
        +boolean needsReview
        +int sortOrder
        +Long version
    }
    class ProductImage {
        +Long id
        +Product product
        +ProductVariant variant
        +String imagePath
        +String altText
        +int sortOrder
        +boolean isCover
        +Integer sourceRow
        +LocalDateTime createdAt
    }

    Product "1" --> "*" ProductTranslation : translations
    Product "1" --> "*" ProductMaterial : materials
    Product "1" --> "*" ProductFinish : finishes
    Product "1" --> "*" ProductVariant : variants
    Product "1" --> "*" ProductImage : images
    Product "*" --> "1" Series : belongsTo
    Product "*" --> "0..1" ProductCategory : category
    Product "*" --> "0..1" ProductStyle : style
    Series "1" --> "*" SeriesTranslation : translations
    ProductCategory "1" --> "*" ProductCategoryTranslation : translations
    ProductStyle "1" --> "*" ProductStyleTranslation : translations
    Material "1" --> "*" MaterialTranslation : translations
    InstallationMethod "1" --> "*" InstallationMethodTranslation : translations
    SurfaceFinish "1" --> "*" SurfaceFinishTranslation : translations
    ProductMaterial "*" --> "1" Material
    ProductFinish "*" --> "1" SurfaceFinish
    ProductImage "*" --> "0..1" ProductVariant : variant
```

### 3.2 完整新表 DDL（V13 / V14）

```sql
-- ============================================================
-- V13__create_product_taxonomy_tables.sql
-- 目的：为"产品类目 + 风格系列 + 表面处理/颜色"新建多语言字典；为材质/安装方式补多语言表。
-- 影响：新增 8 张空表；不改动现有列（现有 series/series_translations 保持不动）。
-- 回滚：DROP TABLE 见文末。
-- ============================================================

CREATE TABLE IF NOT EXISTS `product_categories` (
  `id`         bigint(20)  NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`       varchar(50) NOT NULL COMMENT '类目代码（HANDLE/FUNCTIONAL/CLOSET_STORAGE/CLOTHES_HOOK/STORAGE/LED_LIGHTING/LIVING_STORAGE/KITCHEN_STORAGE）',
  `sort_order` int(11)     NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `version`    bigint(20)  NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_categories_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品类目字典表（8 类）';

CREATE TABLE IF NOT EXISTS `product_category_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `category_id`   bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL COMMENT '语言代码（en/zh/ru/es/pt/ar/he/pl/sr/uk）',
  `name`          varchar(100) NOT NULL COMMENT '类目名称（该语言）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft' COMMENT '校对状态：draft/reviewed',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_category_translations_category_lang` (`category_id`, `lang`),
  KEY `idx_product_category_translations_review` (`review_status`),
  CONSTRAINT `product_category_translations_ibfk_1` FOREIGN KEY (`category_id`)
    REFERENCES `product_categories` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品类目多语言内容表';

-- 风格系列（8 个；与现有 series 结构系列正交，独立表）
CREATE TABLE IF NOT EXISTS `product_styles` (
  `id`         bigint(20)  NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`       varchar(50) NOT NULL COMMENT '风格代码（MODERN_MINIMAL/LIGHT_LUXURY/INDUSTRIAL/NORDIC/CLASSIC_RETRO/KIDS/FUNCTIONAL_SPECIAL/ENGINEERING_CUSTOM）',
  `sort_order` int(11)     NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `version`    bigint(20)  NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_styles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品风格系列字典表（8 个，与结构系列 series 正交）';

CREATE TABLE IF NOT EXISTS `product_styles_translations` (
  `id`               bigint(20)   NOT NULL AUTO_INCREMENT,
  `style_id`         bigint(20)   NOT NULL,
  `lang`             varchar(10)  NOT NULL COMMENT '语言代码（10 种）',
  `name`             varchar(100) NOT NULL COMMENT '风格系列名称（该语言）',
  `description`      varchar(500) DEFAULT NULL COMMENT '风格描述（该语言）',
  `style_keywords`   varchar(255) DEFAULT NULL COMMENT '风格关键词（该语言）',
  `target_customers` varchar(255) DEFAULT NULL COMMENT '目标客户（该语言）',
  `price_positioning` varchar(100) DEFAULT NULL COMMENT '价格定位（该语言）',
  `design_features`  varchar(500) DEFAULT NULL COMMENT '设计特征（该语言）',
  `review_status`    varchar(20)  NOT NULL DEFAULT 'draft' COMMENT '校对状态：draft/reviewed',
  `created_at`       datetime     NOT NULL,
  `updated_at`       datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_styles_translations_style_lang` (`style_id`, `lang`),
  KEY `idx_product_styles_translations_review` (`review_status`),
  CONSTRAINT `product_styles_translations_ibfk_1` FOREIGN KEY (`style_id`)
    REFERENCES `product_styles` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品风格系列多语言内容表（含 4 个营销属性）';

CREATE TABLE IF NOT EXISTS `surface_finishes` (
  `id`         bigint(20)  NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`       varchar(50) NOT NULL COMMENT '表面处理/颜色代码（MATTE_BLACK/GOLD/BRUSHED_BRONZE…）',
  `sort_order` int(11)     NOT NULL DEFAULT 0,
  `version`    bigint(20)  NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_surface_finishes_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='表面处理/颜色字典表（与颜色合并为同一维度，PRD R5）';

CREATE TABLE IF NOT EXISTS `surface_finish_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `finish_id`     bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `name`          varchar(100) NOT NULL COMMENT '表面处理/颜色名称（该语言）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_surface_finish_translations_finish_lang` (`finish_id`, `lang`),
  KEY `idx_surface_finish_translations_review` (`review_status`),
  CONSTRAINT `surface_finish_translations_ibfk_1` FOREIGN KEY (`finish_id`)
    REFERENCES `surface_finishes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='表面处理/颜色多语言内容表';

CREATE TABLE IF NOT EXISTS `material_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `material_id`   bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `name`          varchar(100) NOT NULL COMMENT '材质名称（该语言）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_material_translations_material_lang` (`material_id`, `lang`),
  KEY `idx_material_translations_review` (`review_status`),
  CONSTRAINT `material_translations_ibfk_1` FOREIGN KEY (`material_id`)
    REFERENCES `materials` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='材质多语言内容表（PRD R4：materials 原只有单列中文）';

CREATE TABLE IF NOT EXISTS `installation_method_translations` (
  `id`                   bigint(20)   NOT NULL AUTO_INCREMENT,
  `installation_method_id` bigint(20) NOT NULL,
  `lang`                 varchar(10)  NOT NULL,
  `name`                 varchar(100) NOT NULL COMMENT '安装方式名称（该语言）',
  `review_status`        varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`           datetime     NOT NULL,
  `updated_at`           datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_installation_method_translations_method_lang` (`installation_method_id`, `lang`),
  KEY `idx_installation_method_translations_review` (`review_status`),
  CONSTRAINT `installation_method_translations_ibfk_1` FOREIGN KEY (`installation_method_id`)
    REFERENCES `installation_methods` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='安装方式多语言内容表';

-- 回滚：
--   DROP TABLE `installation_method_translations`, `material_translations`,
--     `surface_finish_translations`, `surface_finishes`,
--     `product_styles_translations`, `product_styles`,
--     `product_category_translations`, `product_categories`;
```

```sql
-- ============================================================
-- V14__extend_products_and_relations.sql
-- 目的：products 扩列（双型号/类目/风格系列/复核标记）；建 3 张关系表（材质M2M/表面处理M2M/变体）；
--       复活 product_images 并加列。
-- 影响：仅加列加表，旧列（material/image_path/image_paths）保留 —— 即回滚窗口；
--       现有 series / series_translations 保持不动。
-- 回滚：见文末（逐条）。
-- ============================================================

ALTER TABLE `products`
  ADD COLUMN `sht_model`   varchar(50) DEFAULT NULL COMMENT '尚宏堂型号（内部检索，可空）' AFTER `company_code`,
  ADD COLUMN `category_id` bigint(20)  DEFAULT NULL COMMENT '产品类目ID（可空，缺失不阻塞导入）' AFTER `series_id`,
  ADD COLUMN `style_id`    bigint(20)  DEFAULT NULL COMMENT '风格系列ID（可空，缺失不阻塞导入）' AFTER `category_id`,
  ADD COLUMN `needs_review` tinyint(1) NOT NULL DEFAULT 0 COMMENT '导入后待人工复核（系列缺失/规格解析不确定等）',
  ADD KEY `idx_products_sht_model` (`sht_model`),
  ADD KEY `idx_products_category_id` (`category_id`),
  ADD KEY `idx_products_style_id` (`style_id`),
  ADD CONSTRAINT `products_category_ibfk` FOREIGN KEY (`category_id`)
    REFERENCES `product_categories` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `products_style_ibfk` FOREIGN KEY (`style_id`)
    REFERENCES `product_styles` (`id`) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS `product_materials` (
  `id`           bigint(20)   NOT NULL AUTO_INCREMENT,
  `product_id`   bigint(20)   NOT NULL,
  `material_id`  bigint(20)   NOT NULL,
  `sort_order`   int(11)      NOT NULL DEFAULT 0,
  `source_token` varchar(100) DEFAULT NULL COMMENT '源数据原始词（如"压铸实心铝合金"），供人工复核',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_materials_product_material` (`product_id`, `material_id`),
  KEY `idx_product_materials_material` (`material_id`),
  CONSTRAINT `product_materials_product_ibfk`  FOREIGN KEY (`product_id`)  REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `product_materials_material_ibfk` FOREIGN KEY (`material_id`) REFERENCES `materials` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品↔材质 多对多（PRD R4：复合材质拆分）';

CREATE TABLE IF NOT EXISTS `product_finishes` (
  `id`           bigint(20)   NOT NULL AUTO_INCREMENT,
  `product_id`   bigint(20)   NOT NULL,
  `finish_id`    bigint(20)   NOT NULL,
  `sort_order`   int(11)      NOT NULL DEFAULT 0,
  `source_token` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_finishes_product_finish` (`product_id`, `finish_id`),
  KEY `idx_product_finishes_finish` (`finish_id`),
  CONSTRAINT `product_finishes_product_ibfk` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `product_finishes_finish_ibfk`  FOREIGN KEY (`finish_id`)  REFERENCES `surface_finishes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品↔表面处理/颜色 多对多（PRD R5：多值）';

CREATE TABLE IF NOT EXISTS `product_variants` (
  `id`                 bigint(20)    NOT NULL AUTO_INCREMENT,
  `product_id`         bigint(20)    NOT NULL,
  `variant_code`       varchar(80)   DEFAULT NULL COMMENT 'SKU 编码（源数据无 → 可空，待业务确认生成规则）',
  `size_text`          varchar(200)  DEFAULT NULL COMMENT '规格原文（如 2.4M / 199*52*13MM）',
  `length_mm`          decimal(10,2) DEFAULT NULL COMMENT '长度(mm，解析值)',
  `width_mm`           decimal(10,2) DEFAULT NULL COMMENT '宽度(mm，解析值)',
  `height_mm`          decimal(10,2) DEFAULT NULL COMMENT '高度(mm，解析值)',
  `thickness_mm`       decimal(10,2) DEFAULT NULL COMMENT '厚度(mm，解析值)',
  `install_method_code` varchar(50)  DEFAULT NULL COMMENT '安装方式代码（变体维度之一）',
  `is_default`         tinyint(1)    NOT NULL DEFAULT 0 COMMENT '是否默认变体（无规格分化时的唯一变体）',
  `needs_review`       tinyint(1)    NOT NULL DEFAULT 0 COMMENT '规格解析不确定/需人工复核',
  `sort_order`         int(11)       NOT NULL DEFAULT 0,
  `version`            bigint(20)    NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  `created_at`         datetime      NOT NULL,
  `updated_at`         datetime      DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_variants_product_size` (`product_id`, `size_text`),
  KEY `idx_product_variants_product` (`product_id`),
  KEY `idx_product_variants_length` (`length_mm`),
  CONSTRAINT `product_variants_product_ibfk` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品变体/SKU 表（维度=规格×安装方式；材质/颜色留 SPU）';

-- 复活死表 product_images：加 alt/variant/封面/溯源列
ALTER TABLE `product_images`
  ADD COLUMN `alt_text`   varchar(200) DEFAULT NULL COMMENT '图片替代文本（SEO/无障碍，可空）' AFTER `image_path`,
  ADD COLUMN `is_cover`   tinyint(1)   NOT NULL DEFAULT 0 COMMENT '是否封面图',
  ADD COLUMN `source_row` int(11)      DEFAULT NULL COMMENT '源 Excel 行号（导入溯源，便于人工抽样校验）',
  ADD COLUMN `variant_id` bigint(20)   DEFAULT NULL COMMENT '关联变体（可空；空=SPU 级图）',
  ADD KEY `idx_product_images_variant` (`variant_id`),
  ADD CONSTRAINT `product_images_variant_ibfk` FOREIGN KEY (`variant_id`)
    REFERENCES `product_variants` (`id`) ON DELETE SET NULL;

-- （不改动 series_translations：风格系列用独立的 product_styles_translations 承载 4 属性）

-- 回滚（逐条）：
--   ALTER TABLE `product_images` DROP FOREIGN KEY `product_images_variant_ibfk`;
--   ALTER TABLE `product_images` DROP KEY `idx_product_images_variant`, DROP COLUMN `variant_id`,`source_row`,`is_cover`,`alt_text`;
--   DROP TABLE `product_variants`,`product_finishes`,`product_materials`;
--   ALTER TABLE `products` DROP FOREIGN KEY `products_category_ibfk`;
--   ALTER TABLE `products` DROP FOREIGN KEY `products_style_ibfk`;
--   ALTER TABLE `products` DROP KEY `idx_products_category_id`,`idx_products_style_id`,`idx_products_sht_model`;
--   ALTER TABLE `products` DROP COLUMN `needs_review`,`style_id`,`category_id`,`sht_model`;
```

### 3.3 幂等写法要点（V15 / V16）

- 字典种子（V15）：`INSERT IGNORE INTO ...`（`code` 唯一键兜底）——**纯 VALUES 插入不受幂等门禁约束**，但 `INSERT IGNORE` 天然可重入。
- 关系/译文/图片链接（V16）：**必须带 `WHERE NOT EXISTS` 守卫**（目标表有 UNIQUE KEY，门禁会校验）。示例：

```sql
-- 产品↔材质（幂等）
INSERT INTO `product_materials` (`product_id`, `material_id`, `sort_order`, `source_token`)
SELECT p.id, m.id, 0, '铝合金+钢'
  FROM `products` p JOIN `materials` m ON m.code = 'AL'
 WHERE p.company_code = 'FI.0111'
   AND NOT EXISTS (SELECT 1 FROM `product_materials` pm
                    WHERE pm.product_id = p.id AND pm.material_id = m.id);

-- 图片落库（幂等；image_path 用 OSS URL）
INSERT INTO `product_images` (`product_id`, `image_path`, `is_cover`, `sort_order`, `source_row`, `created_at`)
SELECT p.id, 'https://<oss-bucket>.oss-cn-xxx.aliyuncs.com/products/2026/FI.0111/1.jpg', 1, 0, 1, NOW()
  FROM `products` p
 WHERE p.company_code = 'FI.0111'
   AND NOT EXISTS (SELECT 1 FROM `product_images` pi
                    WHERE pi.product_id = p.id
                      AND pi.image_path = 'https://<oss-bucket>.oss-cn-xxx.aliyuncs.com/products/2026/FI.0111/1.jpg');
```

> 门禁防空转下限：脚本新增后 `INSERT...SELECT` 条数远超 8、带 UNIQUE 表远超 4，`check-migration-idempotency.mjs` 仍通过；若新增带 UNIQUE 的表名，脚本仍能识别（按 `CREATE TABLE ... UNIQUE KEY` 正则）。

### 3.4 迁移编号规划

| 版本 | 文件 | 做什么 | 幂等性 |
|---|---|---|---|
| V13 | `V13__create_product_taxonomy_tables.sql` | 建 8 张字典/译文表（类目 + **风格系列** + 表面处理 + 材质/安装方式多语言） | `CREATE TABLE IF NOT EXISTS` |
| V14 | `V14__extend_products_and_relations.sql` | products 扩列（+style_id）+ 3 关系表 + product_images 复活（**不改 series/series_translations**） | DDL，Flyway 版本表保证只跑一次 |
| V15 | `V15__seed_product_taxonomy_dicts.sql` | 字典种子（8 类目 / **8 风格系列 + 4 属性** / 表面处理 / 材质 / 安装方式 + zh·en 译文；排除 2 行非系列项） | `INSERT IGNORE` |
| V16 | `V16__import_2026_products.sql` | **209 行产品** + 译文 + M2M + variants + images | `WHERE NOT EXISTS` 守卫 |

> **旧列不删**（`products.material` / `image_path` / `image_paths`、`product_images` 原列）：作为**回滚窗口**，核验通过后的**后续迁移（V17+）**再删，不与本轮同批（PRD §4.3/§4.4）。

---

## 4. 关键流程

### 4.1 数据导入（一次性脚本 → V16 → Flyway）

```mermaid
sequenceDiagram
    autonumber
    participant Dev as 运营/开发(本机)
    participant Script as import-2026-products.mjs
    participant XLSX as 两个 xlsx(主表+对应表)
    participant API as 后端 /api/files/upload
    participant OSS as 阿里云 OSS
    participant Repo as 仓库(V16.sql + 报告)
    participant FW as Flyway(后端启动)

    Dev->>Script: node scripts/import-2026-products.mjs --dry-run
    Script->>XLSX: 解包(zip)：sheet1.xml + drawing1.xml + rels + media
    Script->>Script: 解析 208 主表数据行 + 208 图片锚定(row→rId→media)
    Script->>XLSX: 读对应表：类目/风格系列(E列1/2/4)/尚宏堂型号/尺寸
    Script->>XLSX: 读壁挂 sheet：24 行 sht_model 映射 + 新增 FI.0166
    Script->>Script: 多值/复合拆分 + 尺寸数值解析 + join(company_code) → 209 产品
    Script-->>Dev: 产出 import-report-2026.md（无法 join / 解析失败 / 图缺 / Q-139 冲突）
    Note over Dev: 人工审阅报告 + material-code-mapping.md
    Dev->>Script: KLEARVOY_IMPORT_TOKEN=<ADMIN JWT> node scripts/import-2026-products.mjs --commit
    loop 208 张图
        Script->>API: POST /api/files/upload (businessType=products, file)
        API->>OSS: AliOssUtil.upload()
        OSS-->>API: 对象URL
        API-->>Script: FileResponse.fileUrl
    end
    Script->>Repo: 写 V16__import_2026_products.sql（幂等守卫）
    Script->>Repo: 写 image-contact-sheet.html（人工抽样对照）
    Dev->>FW: 启动后端（dev profile 自动执行迁移）
    FW->>FW: 执行 V13→V14→V15→V16
    FW-->>Dev: flyway_schema_history 出现 13/14/15/16 success
    Note over Dev: 核对计数：products +209、product_images 208、product_variants ≥209
```

### 4.2 列表多维筛选查询

```mermaid
sequenceDiagram
    autonumber
    participant U as 访客浏览器
    participant Page as app/products/page.tsx(SSR)
    participant PQ as lib/products-query.ts
    participant API as ProductController
    participant Svc as ProductService
    participant Repo as ProductRepository
    participant DB as MySQL

    U->>Page: GET /products?category=HANDLE&style=2&finish=MATTE_BLACK&material=AL&page=1
    Page->>PQ: parseProductQuery(searchParams)
    PQ-->>Page: ProductQuery{category[],styleId,seriesId,finish[],material[],sizeMin,sizeMax,page,sort}
    Page->>PQ: buildProductsApiPath(query)
    PQ-->>Page: /api/products?category=HANDLE&styleId=2&finish=MATTE_BLACK&material=AL&page=0&size=12&sortBy=createdAt&sortDir=desc
    Page->>API: GET /api/products?...
    API->>API: stableSort(白名单)+QueryGuard 收敛
    API->>Svc: searchProducts(filters, pageable, PUBLIC)
    Svc->>Repo: searchByFilters(...)  // EXISTS 子查询，分页在 DB
    Repo->>DB: SELECT DISTINCT p ... WHERE EXISTS(product_finishes...) AND ...
    DB-->>Repo: Page<Product>(仅本页)
    Repo-->>Svc: Page<Product>
    Svc->>Repo: 批量装载 translations / finishes / materials / variants（避免 N+1）
    Svc-->>API: Page<ProductResponse>
    API->>API: stripInternal + 只留 reviewed 译文
    API-->>Page: ApiResponse<Page<ProductResponse>>
    Page-->>U: 渲染产品网格 + 筛选条(回填当前选中)
```

### 4.3 详情页渲染（含变体）

```mermaid
sequenceDiagram
    autonumber
    participant U as 访客浏览器
    participant Detail as app/products/[id]/ProductDetailClient.tsx
    participant API as ProductController
    participant Svc as ProductService
    participant DB as MySQL

    U->>Detail: 打开 /products/{id}
    Detail->>API: GET /api/products/{id}
    API->>Svc: getProductById(id)
    Svc->>DB: findById(@EntityGraph series)
    Svc->>DB: findByProductIdIn([id]) → translations
    Svc->>DB: category / style + 各自 translations
    Svc->>DB: product_finishes + surface_finish_translations
    Svc->>DB: product_materials + material_translations
    Svc->>DB: product_variants (按 sort_order)
    Svc->>DB: product_images (按 is_cover, sort_order)
    Svc-->>API: ProductResponse{translations, category, style, materials[], finishes[], variants[], images[]}
    API->>API: 隐藏内部字段 + 过滤 draft 译文
    API-->>Detail: ApiResponse<ProductResponse>
    Detail->>Detail: productDisplayName / productSpecs / 变体选择器
    Detail-->>U: 渲染名称·材质·表面处理·规格(变体)·图片
    Note over Detail: 变体切换仅切换规格展示与（未来）变体图；颜色/材质为 SPU 级列表
```

---

## 5. Anything UNCLEAR（含已定的 Open Questions）

### 5.1 本设计已拍板（对应 PRD Open Questions）

| PRD OQ | 结论 |
|---|---|
| **OQ1 变体粒度** | SPU = company_code（型号）；SKU 维度 = 规格 × 安装方式；颜色/材质留 SPU 多对多。**允许"无变体"**：无规格分化的产品 = 1 个 `is_default` 变体。 |
| **OQ2 表面处理 vs 颜色** | **本轮合并为单一维度** `surface_finishes`（PRD R5 拍板）；拆两维留 P2（R15）。 |
| **OQ3 图片归属** | **本轮 SPU 级**（`product_images.variant_id` 留空）；已预留 `variant_id` 列，未来可挂变体。 |
| **OQ4 WA 拆分** | **用户已确认**：WA.0001–0008 各为独立 SPU（`company_code` 唯一约束不变）；对应表同格多型号仅补 `sht_model`，其余进报告人工核对。 |
| **OQ5 风格系列缺失** | 允许空 + `needs_review=1`，不阻塞导入；前端是否展示"未分类风格"由 PM 定（建议归入"其他"，不隐藏）。 |
| **OQ6 SKU 编码** | **本轮 `variant_code` 留空（NULL）**，不生成；待业务确认生成规则（见 UNCLEAR-3）。 |
| **OQ7 价格/库存** | 本轮不加（P2 R13）；`product_variants` 已预留扩展位。 |
| **OQ8 英文名质量** | 源英文名（`DOOR PANEL STRAIGHTENER` 等）直接入库标 `reviewed`；是否需专业复核由业务定。 |

### 5.2 已关闭（用户 / 主理人已拍板）

- ~~**UNCLEAR-1（SPU 身份）**~~ → **关闭**：`WA.0001–0008` 维持 **8 个独立 SPU**，`company_code` 唯一约束不变（用户确认）。
- ~~**UNCLEAR-2（系列索引映射）**~~ → **关闭**：对应表 E 列（c5）实测值域仅 `1/2/4/空`，与风格系列字典 c11 编号**一一对应、无歧义**：`1`→现代简约、`2`→轻奢高端、`4`→北欧自然、空→缺失。V15 种子**排除** `9`→`预留/未来`、`字母代号`→`表面处理汇集` 两行非系列项。
- ~~**UNCLEAR-7（对应表第二 sheet）**~~ → **关闭**：壁挂 sheet（`壁挂五金件92-94页`）**纳入本轮**——24 行主表已存在（作 `sht_model` 映射来源），**仅新增 1 个产品 `FI.0166`** → 导入范围 **209**。

### 5.3 仍需确认（阻塞/影响实现，需 PM 或业务拍板）

1. **UNCLEAR-1（变体编码规则）**：`variant_code` 由系统生成（如 `FI.0111-2.4M`）还是沿用供应商码？本轮留空，不阻塞。
2. **UNCLEAR-2（图片落点）**：OSS vs 提交到 `klearvoy-web/public/assets/images/products/`。本设计取 **OSS**（与现有 `image_path`/`OssCleanupService` 一致）。若走静态目录，V16 的 URL 前缀需改，且失去对账清理能力。
3. **UNCLEAR-3（demo 15 行）**：现有 15 行 demo 数据（`LM-ZA-1001` 等）是否随上线删除？本设计**保留**（追加导入，格式不冲突），删除留后续迁移。
4. **UNCLEAR-4（材质合并）**：`压铸实心铝合金`→`铝合金`？`尼龙塑料`→`塑料`？本设计**不合并**（loud），产出 `material-code-mapping.md` 供业务勾选后再定。
5. **UNCLEAR-5（`FI.0166` 补全）**：`FI.0166`（踢脚线调节，尚宏堂 `Q-139`）无规格/材质/表面处理/图片，本轮留空 + `needs_review=1`；由谁何时补全需运营确认。

---

# Part B：任务分解

## 6. 依赖包列表

### 后端（Maven）
**不新增任何 Maven 依赖**（关键：避免引入 Apache POI）。
- 复用既有：`spring-boot-starter-{web,data-jpa,security,validation}`、`mysql-connector-j`、`flyway-core`+`flyway-mysql`、`aliyun-sdk-oss`、`lombok`。

### 前端 / 脚本（npm）
| 包 | 版本 | 用途 | 备注 |
|---|---|---|---|
| `fflate` | `^0.8.2` | 解 xlsx(zip) 容器（纯 JS，无原生依赖） | 新增到**仓库根 `package.json`**（【新增】） |
| `fast-xml-parser` | `^4.5.0` | 解析 `sheet1.xml` / `drawing1.xml` / `.rels` | 同上 |

> 图片上传**不引入 OSS SDK**：脚本走后端 `POST /api/files/upload`（复用 `AliOssUtil` + 凭据 + `FileRecord`）。
> 前端 `package.json` **不新增依赖**（复用 `openapi-typescript` 等既有工具）。

## 7. 任务列表（≤5，按依赖排序）

### T01 — 数据库迁移与领域模型【P0】
- **Source Files**：
  - `db/migration/V13__create_product_taxonomy_tables.sql`（新增）
  - `db/migration/V14__extend_products_and_relations.sql`（新增）
  - `db/migration/V15__seed_product_taxonomy_dicts.sql`（新增；**排除 2 行非系列项**）
  - `entity/`：`ProductCategory` `ProductCategoryTranslation` `ProductStyle` `ProductStyleTranslation` `SurfaceFinish` `SurfaceFinishTranslation` `MaterialTranslation` `InstallationMethodTranslation` `ProductMaterial` `ProductFinish` `ProductVariant` `ProductImage`（新增）
  - `entity/Product.java`（修改：加 shtModel/category/style/needsReview）—— **`SeriesTranslation.java` 不改**
  - `repository/`：12 个新 Repository + `ProductRepository.java`（新增/修改）
  - `config/CacheNames.java`（修改：加类目/风格系列/表面处理缓存名）
- **Dependencies**：无
- **验收**：`mvn -B test` 通过（`ddl-auto=validate` 不报列/表缺失）；`node scripts/check-migration-idempotency.mjs` 通过；`series`/`series_translations` 无结构变化。

### T02 — 2026 数据导入流水线【P0】
- **Source Files**：
  - `package.json`（仓库根，新增）
  - `scripts/import-2026-products.mjs`（新增）
  - `scripts/lib/xlsx-extract.mjs` `scripts/lib/normalize.mjs`（新增）
  - `db/migration/V16__import_2026_products.sql`（脚本生成）
  - `docs/design/import-report-2026.md` `docs/design/material-code-mapping.md` `docs/design/image-contact-sheet.html`（脚本生成）
- **Dependencies**：T01
- **验收**：`--dry-run` 产出异常报告（含 `Q-139` 冲突、`FI.0166` 无图无规格）；`--commit` 后本地库 `products +209`、`product_images 208`、`product_variants ≥209`；抽样对照表图文一致；V16 过幂等门禁。

### T03 — 后端读写 API 扩展【P0】
- **Source Files**：
  - `service/ProductService.java` `service/DictLookupService.java` `service/ProductCategoryService.java` `service/ProductStyleService.java` `service/SurfaceFinishService.java`
  - `controller/ProductController.java` `MaterialController.java` `InstallationMethodController.java` `ProductCategoryController.java` `ProductStyleController.java` `SurfaceFinishController.java`
  - `dto/response/`：`ProductResponse` `DictResponse` + 7 个新 Response；`dto/request/`：`ProductCreateRequest` `ProductUpdateRequest`
  - `config/SecurityConfig.java`（新公开端点放行）
  - 测试：`ProductMultiFilterIntegrationTest` `ProductVariantRelationIntegrationTest` `ProductCategoryDictIntegrationTest` `ProductStyleDictIntegrationTest`（新增）；`OpenApiContractTest` `ProductQueryCombinationIntegrationTest`（修改）
- **Dependencies**：T01（T02 提供数据以便联调）
- **验收**：`GET /api/products` 支持 类目/**风格系列**/结构系列/材质/表面处理/安装方式/尺寸区间 组合筛选且分页稳定；详情返回 variants/finishes/materials/category/**style**/images；`/v3/api-docs` 更新。

### T04 — 前端筛选与详情展示 + 契约重生成【P0】
- **Source Files**：
  - `lib/api.ts` `lib/catalog.ts` `lib/products-query.ts`（修改）
  - `app/products/page.tsx` `app/products/ProductsClient.tsx`（修改）
  - `app/products/[id]/page.tsx` `app/products/[id]/ProductDetailClient.tsx`（修改）
  - `components/products/ProductCard.tsx`（修改）
  - `contract/openapi.json` `lib/api-types.ts`（生成：`contract:pull` → `contract:gen`）
  - `i18n/locales/*.ts`（10 个，修改）
  - 测试：`lib/products-query.test.ts` `lib/catalog.test.ts` `lib/api-contract.test.ts`（修改）
- **Dependencies**：T03
- **验收**：`npm run build` + `npx tsc --noEmit` 通过；`npm test` 绿；筛选条多维可用、URL 为唯一状态源；详情页变体选择器 + 结构化属性渲染。

### T05 — 管理端录入 + 全链路回归【P1】
- **Source Files**：
  - `components/admin/ProductForm.tsx`（变体/材质/表面处理/类目录入）
  - `app/admin/dict/page.tsx`（类目/**风格系列**/表面处理字典管理 + 材质·安装方式多语言）
  - `app/admin/products/*`（列表/新增/编辑适配新字段）
  - 后端：删旧列的草稿在 `deliverables/db-migration-V22-V25/V25__drop_legacy_product_columns.sql`（**未进入** `db/migration/`。仓库里的 `V17` 是变体回填，已入库的 `V25` 只给 contacts 加 version。`Product` 仍保留 `material` / `imagePath` / `imagePaths`。不要按这个文件名去执行或复制进迁移目录）
  - 测试：`src/test/.../ProductImportMigrationTest.java`；`lib/product-form-mapping.test.ts`（新增/修改）
- **Dependencies**：T03、T04
- **验收**：后台可维护变体与字典；`mvn -B test` + `npm test` 全绿；幂等/契约守卫测试通过。

### 任务与文件数核对
| 任务 | 文件数 | ≥3 |
|---|---|---|
| T01 | ≥22 | ✅ |
| T02 | 7 | ✅ |
| T03 | ≥20 | ✅ |
| T04 | ≥17 | ✅ |
| T05 | ≥6 | ✅ |

## 8. 共享知识（跨文件约定）

```
1. 响应信封：所有接口 {success, message, data, timestamp, path}（沿用 ApiResponse）；
   分页体沿用 Spring Page{content,totalElements,totalPages,size,number,first,last,empty}。
2. 多语言：语言码仅 10 个（en/zh/ru/es/pt/ar/he/pl/sr/uk，SupportedLangs）；
   翻译表统一 (fk_id, lang) 唯一键 + review_status(draft/reviewed)；
   公开读只回 reviewed，管理端回全部；新建=reviewed，机翻=draft。
3. 字典多语言：materials / installation_methods / product_categories / **product_styles** / surface_finishes
   一律「code 单列 + *_translations 多语言表」，不在主表加 name_en 之类固定双语列。
3b. 两个「系列」维度命名固定（前端 + 契约统一，勿混）：
   现有 `series` = **结构系列（structure series）**（拉手结构分类：1条形/2条形…，保持不动）；
   新建 `product_styles` = **风格系列（style）**（现代简约/轻奢高端…）。二者独立筛选、独立展示。
4. 产品多值维度：材质/表面处理 = product_<dim> 多对多（带 source_token）；
   规格 = product_variants（维度含 install_method_code）。
5. 筛选参数：GET /api/products 的 category/material/finish/install 支持多值（逗号分隔或重复参数），
   categoryId/styleId/seriesId 用 id，material/finish 用 code，size 用 sizeMin/sizeMax（mm）。
6. 排序：仅白名单字段 + StableSort 追加主键 id（分页必须稳定）；新增可排字段须同步前后端白名单。
7. 迁移：目录 db/migration，编号从 V13 起；命名 V{n}__snake_case.sql；INSERT...SELECT 必带 WHERE NOT EXISTS；
   旧列保留即回滚窗口，删除另起迁移。
8. ddl-auto 保持 validate/none：迁移脚本与实体必须严格对应（加列→加字段，类型/长度一致）。
9. 契约：改端点后必须 `npm run contract:pull`（连后端，ADMIN）→ `npm run contract:gen`，提交 openapi.json + api-types.ts。
10. 前端 URL 为唯一状态源：筛选/分页/排序全部进 URL，经 productsFilterPath 单一口径拼装；
    页码 URL 1 起、后端 0 起，转换只在 buildProductsApiPath。
11. loud 优于 silent：解析不确定 → needs_review + 报告；join 不上 → 报告；缺图/多图 → 报错，不静默跳过。
12. 缓存：字典列表缓存名集中在 CacheNames；新增类目/表面处理缓存与 @CacheEvict(allEntries) 同步。
```

## 9. 任务依赖图

```mermaid
graph TD
    T01["T01 数据库迁移与领域模型<br/>(V13-V15 + 实体 + Repository)"] --> T02["T02 2026 数据导入流水线<br/>(外部脚本 → V16 + OSS + 报告)"]
    T01 --> T03["T03 后端读写 API 扩展<br/>(多维筛选/详情/字典)"]
    T03 --> T04["T04 前端筛选与详情展示<br/>(+ 契约重生成)"]
    T02 --> T03
    T03 --> T05["T05 管理端录入 + 全链路回归"]
    T04 --> T05
```

---

## 附：与 PRD 目标的映射（可追溯性）

| PRD 目标 | 落地 |
|---|---|
| **G1 数据可入库**（不丢信息） | 材质→`product_materials`、表面处理→`product_finishes`、规格→`product_variants`；`source_token` 留原词；异常进 `import-report`（目标 <5%） |
| **G2 展示可驱动** | `ProductResponse` 带 translations/category/materials/finishes/variants/images；详情页变体选择器 + 结构化属性（`ProductDetailClient`） |
| **G3 筛选可支撑** | 类目/风格系列/结构系列/材质/表面处理/安装方式/尺寸区间走 `searchByFilters`（EXISTS + 索引列），非全文模糊 |
| US1–US5 | 类目/风格系列/颜色筛选（US1）、变体（US2）、`sht_model` 检索（US3）、一次性导入 209 条（US4）、名称与变体分离（US5） |
