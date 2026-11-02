package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.type.classreading.CachingMetadataReaderFactory;

/**
 * OpenAPI 契约（OP-59）的**上下文级**回归测试。
 *
 * <p>背景：契约一旦只在开发机上"能打开"，它就随时可能因为一次 pom/配置改动而静默消失，
 * 而没人会发现——直到有人真的去生成前端类型时才报错。这里把三件事钉住：
 * <ol>
 *   <li><b>契约面不公开</b>：未认证访问 {@code /v3/api-docs} 必须是 401，不能是 200；</li>
 *   <li><b>契约确实生成</b>：ADMIN 能拿到文档，且文档里真的有端点和 schema；</li>
 *   <li><b>契约能反映字段级改动</b>：OP-49 新增的 {@code version} 字段必须出现在
 *       {@code ProductUpdateRequest} 的 schema 里——这正是"前端类型靠手工同步"要消灭的漂移，
 *       如果它没进契约，这条链路就是假的安全感。</li>
 *   <li><b>schema 属性名与实例字段双向一致</b>：派生 getter（例如
 *       {@code ContactCreateRequest#isHoneypotTriggered()}）会被 Jackson 当成属性写进契约，
 *       路径集合却完全不变。属性名必须等于实例字段名；{@code @JsonIgnore} 与 {@code static} 跳过。</li>
 * </ol>
 *
 * <p>数据源与 {@link PublicRateLimitIntegrationTest} 用同一组属性，以便复用同一个
 * Spring 上下文缓存（属性不同会各起一套上下文，白白拉长测试时间）。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_ratelimit;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class OpenApiContractTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    @DisplayName("未认证访问 /v3/api-docs 返回 401——契约面不是公开文档站")
    void apiDocsRequireAuthentication() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("普通 USER 访问 /v3/api-docs 返回 403——契约面会列出管理端接口，不能给登录用户")
    void apiDocsRejectNonAdmin() throws Exception {
        mockMvc.perform(get("/v3/api-docs").with(user("user@example.invalid").roles("USER")))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("ADMIN 可读取契约：文档版本正确，且关键端点已登记")
    void apiDocsAvailableToAdmin() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("Klearvoy Backend API"))
                .andExpect(jsonPath("$.paths['/api/auth/login']").exists())
                .andExpect(jsonPath("$.paths['/api/products']").exists())
                // 公开端点不得被登记为需要认证：契约必须描述真实行为，否则读文档的人会以为
                // 产品列表要登录（SecurityConfig 里它是 permitAll）。
                .andExpect(jsonPath("$.paths['/api/products'].get.security").doesNotExist());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("契约能反映字段级改动：OP-49 的 version 出现在 ProductUpdateRequest schema 中")
    void contractExposesVersionField() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.components.schemas.ProductUpdateRequest.properties.version").exists())
                // 前端契约里必须也下发了版本号，否则"回传版本号"这条链路无从实现。
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.version").exists());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("契约能表达可空（OP-77 遗留）：DB 允许 NULL 的列必须含 null 类型，NOT NULL 的必须不标")
    void contractExpressesNullability() throws Exception {
        // ⚠️ 本契约是 **OpenAPI 3.1.0**（springdoc 2.8 的默认），而 3.1 **删掉了 `nullable` 关键字**——
        // 可空改用"类型数组里带 "null""表达。所以断言的是 type 里有没有 "null"，
        // 而不是 `nullable: true`（写成后者会永远找不到路径，而失败信息只报 PathNotFound，
        // 看起来像"注解没生效"，其实注解一直是生效的）。
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                // ① 该标的：列允许 NULL。漏标会让前端类型生成出一个"这里不会是 null"的假保证，
                //    而前端恰恰是靠它决定要不要写空值分支的（三份手写 DTO 镜像就是被这个卡住的）。
                // 多语言改造（V10/V11）：标题/摘要/正文/描述已从 NewsResponse/CaseResponse 的扁平字段
                // 迁到 translations[lang] 值对象；这里只留仍是可空的**非译**字段。
                .andExpect(jsonPath("$.components.schemas.NewsResponse.properties.image.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.NewsResponse.properties.publishedAt.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.CaseResponse.properties.image.type", hasItem("null")))
                // 译文值对象：summary/content（news）、description（case）对应 TEXT DEFAULT NULL → 可空。
                .andExpect(jsonPath("$.components.schemas.NewsTranslationResponse.properties.summary.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.NewsTranslationResponse.properties.content.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.CaseTranslationResponse.properties.description.type", hasItem("null")))
                // 多语言改造（V9）：series 已从共用 DictResponse 拆出（DictResponse 只剩材质/安装方式，
                // 其 code/name 都是 NOT NULL），且 seriesSlug 由 V9 改为 NOT NULL——
                // 三者均**不再可空**，故不在此标注（见下方"不该标的"）。
                // 反规范化到 ProductResponse 的系列译文值对象：description 列 varchar(500) DEFAULT NULL → 可空。
                .andExpect(jsonPath("$.components.schemas.SeriesTranslationResponse.properties.description.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.imagePath.type", hasItem("null")))
                // 多语言改造：名称/描述已从 ProductResponse 的扁平字段迁到 translations[lang] 值对象。
                // 判据不变（只看 DDL）：product_translations.description 是 `text DEFAULT NULL` → 类型数组带 "null"。
                .andExpect(jsonPath("$.components.schemas.ProductTranslationResponse.properties.description.type", hasItem("null")))
                // UserResponse / ContactResponse（D1）：判据同上——只看 `V1__baseline.sql` 的列约束。
                // 其中 role / status / created_at / updated_at 是"DDL 允许 NULL、但应用层总会填"
                // 的边界（实体有 Java 初值 / @CreationTimestamp），**照样标**：判据只有 DDL 一条，
                // "应用层总会填"是没有任何测试保证的运行时不变量（一次原生 SQL 导入就能造出 NULL 行）。
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.phone.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.company.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.country.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.position.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.sourceChannel.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.role.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.phone.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.company.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.subject.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.status.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.adminReply.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.createdAt.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.updatedAt.type", hasItem("null")))
                // FileResponse：判据同上（`V1__baseline.sql` 的 files 建表语句，叠加 V5 对 file_url 的
                // MODIFY COLUMN ... NULL）。fileUrl 此前一直是**前端手写 | null 兜底**的那一处——
                // 它不是"契约表达不了"，是漏标：V5 既然把它放开了，契约就该如实说。
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.fileUrl.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.businessId.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.suffix.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.uploaderId.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.uploaderName.type", hasItem("null")))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.updatedAt.type", hasItem("null")))
                // 可空字段同时必须保住 format，否则日期/长整型的语义会丢（前端只拿到 string）
                .andExpect(jsonPath("$.components.schemas.NewsResponse.properties.publishedAt.format").value("date-time"))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.createdAt.format").value("date-time"))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.updatedAt.format").value("date-time"))
                // ② 不该标的：列是 NOT NULL，type 必须是**单个字符串**（不是数组）。
                //    多标会同时坏两件事——调用方被迫写永远走不到的空值分支，
                //    以及"这个字段一定在"这件事在契约里被抹掉。
                // 多语言改造：标题/描述已迁到 translations[lang] 值对象；translations 恒为对象；
                //   值对象里 title / reviewStatus 是 NOT NULL → 单字符串（不是数组）。
                .andExpect(jsonPath("$.components.schemas.NewsResponse.properties.translations.type").value("object"))
                .andExpect(jsonPath("$.components.schemas.NewsTranslationResponse.properties.title.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.NewsTranslationResponse.properties.reviewStatus.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.CaseResponse.properties.translations.type").value("object"))
                .andExpect(jsonPath("$.components.schemas.CaseTranslationResponse.properties.title.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.CaseTranslationResponse.properties.reviewStatus.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.NewsResponse.properties.category.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.CaseResponse.properties.sector.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.DictResponse.properties.name.type").value("string"))
                // 瘦身后的 DictResponse 只剩 code/name/version，code 是 NOT NULL → 单字符串。
                .andExpect(jsonPath("$.components.schemas.DictResponse.properties.code.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.companyCode.type").value("string"))
                // V9 起 seriesSlug 是 series 的 NOT NULL 唯一键 → 单字符串（不再是可空数组）。
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.seriesSlug.type").value("string"))
                // 系列名已从 ProductResponse 的扁平 seriesName 迁到 seriesTranslations[lang] 值对象；
                // 恒为对象（无译文时 {}）→ 不标可空。
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.seriesTranslations.type").value("object"))
                // 拆出的 SeriesResponse：slug NOT NULL → 单字符串；translations 恒为对象。
                .andExpect(jsonPath("$.components.schemas.SeriesResponse.properties.slug.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.SeriesResponse.properties.translations.type").value("object"))
                .andExpect(jsonPath("$.components.schemas.SeriesTranslationResponse.properties.name.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.SeriesTranslationResponse.properties.reviewStatus.type").value("string"))
                // 多语言改造：translations 恒为对象（无翻译时是 {}，不是 null）→ 不标可空；
                //   值对象里 name / review_status 是 NOT NULL → 单字符串（不是数组）。
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.translations.type").value("object"))
                .andExpect(jsonPath("$.components.schemas.ProductTranslationResponse.properties.name.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.ProductTranslationResponse.properties.reviewStatus.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.email.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.UserResponse.properties.enabled.type").value("boolean"))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.message.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.ContactResponse.properties.name.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.originalName.type").value("string"))
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.fileSize.type").value("integer"))
                // V5 新增的列是 NOT NULL DEFAULT 0：标成可空会让前端去防一个不存在的 null
                .andExpect(jsonPath("$.components.schemas.FileResponse.properties.sensitive.type").value("boolean"))
                // ③ 特别容易标错的一个：images 恒为数组——parseImagePaths 把 null/空串折成空数组，
                //    "空数组"与"null"是两件事，标成可空会让前端去防一个不存在的 null。
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.images.type").value("array"));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("swagger-ui 变体确实启用（选 -ui 而非 -api 是为了本地可交互浏览）")
    void swaggerUiIsEnabled() throws Exception {
        mockMvc.perform(get("/v3/api-docs/swagger-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").exists());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("OP-71：契约暴露 /api/products 的 seriesId 查询参数——前端类型生成会据此产出 seriesId?: number | null")
    void contractExposesSeriesIdQueryParam() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                // 参数名必须叫 seriesId（前端 getRelatedProducts 直接拼这个 query key）
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='seriesId')].name")
                        .value("seriesId"))
                // 必须是 query 参数，不能被登记为 path/body——否则前端类型生成会发错位置
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='seriesId')].in")
                        .value("query"))
                // 类型必须是 integer（Long），不能退化成 string——否则前端拿到的是数字字符串易混
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='seriesId')].schema.type")
                        .value("integer"))
                // 必须是可选（required=false），否则所有现存调用方都得补这个参数
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='seriesId')].required")
                        .value(false));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("T03 契约：新增字典端点、多维筛选参数、聚合 schema 均已登记")
    void contractExposesT03TaxonomyAndFilters() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                // ① 新增字典端点（公开读）已登记
                .andExpect(jsonPath("$.paths['/api/product-categories']").exists())
                .andExpect(jsonPath("$.paths['/api/product-styles']").exists())
                .andExpect(jsonPath("$.paths['/api/surface-finishes']").exists())
                // ② 多维筛选参数全部是 query（前端按 query key 拼装；被登记成 path/body 会发错位置）
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='categoryId')].in").value("query"))
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='styleId')].in").value("query"))
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='materialCodes')].in").value("query"))
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='finishCodes')].in").value("query"))
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='installCodes')].in").value("query"))
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='sizeMin')].in").value("query"))
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='sizeMax')].in").value("query"))
                // 多值参数（List<String>）必须登记为数组，否则前端类型生成会当单值处理
                .andExpect(jsonPath("$.paths['/api/products'].get.parameters[?(@.name=='materialCodes')].schema.type")
                        .value("array"))
                // ③ 聚合值对象 schema 已生成
                .andExpect(jsonPath("$.components.schemas.ProductCategoryResponse").exists())
                .andExpect(jsonPath("$.components.schemas.ProductStyleResponse").exists())
                .andExpect(jsonPath("$.components.schemas.SurfaceFinishResponse").exists())
                .andExpect(jsonPath("$.components.schemas.ProductVariantResponse").exists())
                .andExpect(jsonPath("$.components.schemas.ProductMaterialResponse").exists())
                .andExpect(jsonPath("$.components.schemas.ProductFinishResponse").exists())
                .andExpect(jsonPath("$.components.schemas.ProductImageResponse").exists())
                // ④ ProductResponse 新增聚合字段：category/style 为对象（可空 → type 数组带 null），
                //    其余恒为数组（不标可空）。
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.category").exists())
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.style").exists())
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.materials.type").value("array"))
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.finishes.type").value("array"))
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.variants.type").value("array"))
                .andExpect(jsonPath("$.components.schemas.ProductResponse.properties.productImages.type").value("array"))
                // ⑤ 变体里 installMethodCode 可空（DDL DEFAULT NULL）→ 类型数组带 null
                .andExpect(jsonPath("$.components.schemas.ProductVariantResponse.properties.installMethodCode.type",
                        hasItem("null")));
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("OP-131：后端实际暴露的全量 /api 路径 与 提交的契约快照 双向一致（漏加端点/漏重拉快照 → 红）")
    void contractPathsMatchCommittedSnapshotBidirectional() throws Exception {
        // ① 取 live 后端契约（真实 Spring 上下文，springdoc 扫全部 @RestController）。
        //   这是「后端当前到底暴露了哪些路径」的权威来源，前端快照必须与之严格同步。
        String liveDoc = mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        Set<String> livePaths = apiPathKeys(liveDoc);
        // ② 读提交的快照（前端模块 contract/openapi.json，是前端类型生成的唯一来源）。
        //   前端 api-contract.test.ts 只守「前端打出去的端点 ⊆ 快照 paths」（单向），
        //   这条补上反向 + 全量：快照既不能漏 live 的路径，也不能多 live 没有的路径。
        Set<String> snapshotPaths = apiPathKeys(readCommittedSnapshot());
        Set<String> missingInSnapshot = new TreeSet<>(livePaths);
        missingInSnapshot.removeAll(snapshotPaths);
        Set<String> extraInSnapshot = new TreeSet<>(snapshotPaths);
        extraInSnapshot.removeAll(livePaths);
        assertTrue(missingInSnapshot.isEmpty(),
                "后端已暴露、但契约快照漏登记的路径（重拉 openapi.json）：" + missingInSnapshot);
        assertTrue(extraInSnapshot.isEmpty(),
                "契约快照残留、后端已不存在的路径（快照过期）：" + extraInSnapshot);
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    @DisplayName("schema 属性名与实例字段双向一致：多出的是派生 getter，少掉的是字段没进契约")
    void contractSchemaPropertiesMatchInstanceFieldsBidirectional() throws Exception {
        // 路径比对守不住这件事：isHoneypotTriggered() 不是字段，但 Jackson 会把它收成
        // honeypotTriggered 写进 ContactCreateRequest。端点一个没变，前端类型却多出一个
        // 客户端不该传、服务端也不该当入参的布尔值。
        // 两侧都比：live 是 springdoc 此刻的产出，快照是 contract:gen 的唯一输入。
        // 只改注解却忘了重拉快照时，live 已经绿、快照仍红。
        String liveDoc = mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<String> mismatches = new ArrayList<>();
        mismatches.addAll(schemaFieldMismatches("live", liveDoc));
        mismatches.addAll(schemaFieldMismatches("snapshot", readCommittedSnapshot()));
        assertTrue(mismatches.isEmpty(),
                "schema 属性名应与实例字段双向一致（已跳过 @JsonIgnore 与 static）。"
                        + "契约多出=派生 getter 被当成了字段；字段未进契约=schema 漏了属性：\n"
                        + String.join("\n", mismatches));
    }

    /**
     * 一个 schema 的属性名集合必须等于对应 dto 的实例字段名。
     * {@code static} 与标了 {@link JsonIgnore} 的字段（含其 getter）不参与——它们本来就不会进契约。
     * Spring Data 的 {@code Page*} / {@code PageableObject} / {@code SortObject} 属性来自框架接口的
     * getter，不是本仓库的 dto 字段，不在这次比对里；对不上号、又不是这三类的 schema 直接算失败，
     * 避免新类型被静默跳过。
     */
    private List<String> schemaFieldMismatches(String source, String docJson) throws Exception {
        Map<String, Class<?>> classes = dtoClassesBySimpleName();
        Map<String, Set<String>> schemas = schemaPropertyNames(docJson);
        List<String> mismatches = new ArrayList<>();
        Set<String> compared = new TreeSet<>();
        for (String schemaName : new TreeSet<>(schemas.keySet())) {
            Class<?> type = resolveDtoClass(schemaName, classes);
            if (type == null) {
                if (!isSpringDataSchema(schemaName)) {
                    mismatches.add(source + " 无法对应到 dto 类的 schema：" + schemaName);
                }
                continue;
            }
            compared.add(schemaName);
            Set<String> fields = instanceFieldNames(type);
            Set<String> props = schemas.get(schemaName);
            Set<String> extra = new TreeSet<>(props);
            extra.removeAll(fields);
            Set<String> missing = new TreeSet<>(fields);
            missing.removeAll(props);
            if (!extra.isEmpty() || !missing.isEmpty()) {
                mismatches.add(source + " " + schemaName + "（" + type.getName() + "）"
                        + (extra.isEmpty() ? "" : " 契约多出=" + extra)
                        + (missing.isEmpty() ? "" : " 字段未进契约=" + missing));
            }
        }
        if (!compared.contains("ContactCreateRequest")) {
            mismatches.add(source + " ContactCreateRequest 没有参与属性比对（扫描或命名对不上）");
        }
        if (compared.size() < classes.size()) {
            mismatches.add(source + " 比对到的 schema 少于 dto 类数量："
                    + compared.size() + " < " + classes.size());
        }
        return mismatches;
    }

    /** schema 名 → 属性名。没有 properties 的当成空集，这样“类有字段、契约一个属性都没写”也会红。 */
    private static Map<String, Set<String>> schemaPropertyNames(String docJson) throws Exception {
        JsonNode schemas = new ObjectMapper().readTree(docJson).path("components").path("schemas");
        Map<String, Set<String>> out = new LinkedHashMap<>();
        if (!schemas.isObject()) {
            return out;
        }
        var it = schemas.fields();
        while (it.hasNext()) {
            var entry = it.next();
            Set<String> names = new TreeSet<>();
            JsonNode props = entry.getValue().path("properties");
            if (props.isObject()) {
                props.fieldNames().forEachRemaining(names::add);
            }
            out.put(entry.getKey(), names);
        }
        return out;
    }

    /**
     * 简单名精确命中优先；否则取最长前缀（{@code ApiResponseProductResponse} → {@code ApiResponse}）。
     * 前缀后面必须是大写，避免 {@code User} 误吞 {@code UserResponse} 这类尚未发生、但写短了就会发生的匹配。
     */
    private static Class<?> resolveDtoClass(String schemaName, Map<String, Class<?>> classes) {
        Class<?> exact = classes.get(schemaName);
        if (exact != null) {
            return exact;
        }
        Class<?> best = null;
        int bestLen = -1;
        for (Map.Entry<String, Class<?>> entry : classes.entrySet()) {
            String simple = entry.getKey();
            if (schemaName.length() > simple.length()
                    && schemaName.startsWith(simple)
                    && Character.isUpperCase(schemaName.charAt(simple.length()))
                    && simple.length() > bestLen) {
                best = entry.getValue();
                bestLen = simple.length();
            }
        }
        return best;
    }

    /** springdoc 为 Spring Data 分页类型生成的 schema，属性不是本仓库 dto 的实例字段。 */
    private static boolean isSpringDataSchema(String name) {
        return "PageableObject".equals(name)
                || "SortObject".equals(name)
                || (name.startsWith("Page") && name.endsWith("Response"));
    }

    private static Set<String> instanceFieldNames(Class<?> type) {
        Set<String> names = new TreeSet<>();
        for (Class<?> current = type; current != null && current != Object.class; current = current.getSuperclass()) {
            for (Field field : current.getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers()) || isJsonIgnored(current, field)) {
                    continue;
                }
                names.add(field.getName());
            }
        }
        return names;
    }

    /** 字段自身，或它的无参 get/is 访问器上标了 {@link JsonIgnore}，就不要求契约里出现这个名字。 */
    private static boolean isJsonIgnored(Class<?> owner, Field field) {
        if (field.getAnnotation(JsonIgnore.class) != null) {
            return true;
        }
        String name = field.getName();
        String suffix = name.isEmpty()
                ? name
                : Character.toUpperCase(name.charAt(0)) + name.substring(1);
        for (String methodName : List.of("get" + suffix, "is" + suffix)) {
            Method method = findNoArgMethod(owner, methodName);
            if (method != null && method.getAnnotation(JsonIgnore.class) != null) {
                return true;
            }
        }
        return false;
    }

    private static Method findNoArgMethod(Class<?> type, String name) {
        for (Class<?> current = type; current != null && current != Object.class; current = current.getSuperclass()) {
            for (Method method : current.getDeclaredMethods()) {
                if (method.getName().equals(name) && method.getParameterCount() == 0) {
                    return method;
                }
            }
        }
        return null;
    }

    /** {@code com.klearvoy.dto} 下的具体类，按简单名索引（含 {@code SettingsResponse.SettingItem}）。 */
    private static Map<String, Class<?>> dtoClassesBySimpleName() throws Exception {
        PathMatchingResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();
        CachingMetadataReaderFactory factory = new CachingMetadataReaderFactory(resolver);
        Map<String, Class<?>> classes = new LinkedHashMap<>();
        for (Resource resource : resolver.getResources("classpath*:com/klearvoy/dto/**/*.class")) {
            String className = factory.getMetadataReader(resource).getClassMetadata().getClassName();
            if (className.endsWith(".package-info")) {
                continue;
            }
            Class<?> type = Class.forName(className, false, OpenApiContractTest.class.getClassLoader());
            if (type.isAnonymousClass() || type.isSynthetic() || type.getSimpleName().isEmpty()) {
                continue;
            }
            Class<?> previous = classes.putIfAbsent(type.getSimpleName(), type);
            if (previous != null && previous != type) {
                throw new IllegalStateException("dto 简单名冲突，无法按 schema 名对应："
                        + type.getName() + " vs " + previous.getName());
            }
        }
        if (classes.isEmpty()) {
            throw new IllegalStateException("没有扫到 com.klearvoy.dto 下的类");
        }
        return classes;
    }

    /** 从 OpenAPI 文档里取所有 `/api/` 开头的路径 key（排除 `/error` 等框架路径）。 */
    private Set<String> apiPathKeys(String docJson) throws Exception {
        JsonNode paths = new ObjectMapper().readTree(docJson).path("paths");
        Set<String> keys = new TreeSet<>();
        if (paths.isObject()) {
            var it = paths.fieldNames();
            while (it.hasNext()) {
                String p = it.next();
                if (p.startsWith("/api/")) keys.add(p);
            }
        }
        return keys;
    }

    /** 读前端模块提交的契约快照；优先用 Maven 多模块根，回退到模块目录上溯。 */
    private String readCommittedSnapshot() throws Exception {
        String root = System.getProperty("maven.multiModuleProjectDirectory");
        Path file = (root != null)
                ? Paths.get(root, "klearvoy-web", "contract", "openapi.json")
                : Paths.get(System.getProperty("user.dir", "."), "..", "klearvoy-web", "contract", "openapi.json");
        assertTrue(Files.exists(file), "契约快照文件应存在：" + file);
        return Files.readString(file);
    }
}
