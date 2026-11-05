package com.klearvoy.dto.request;

import com.klearvoy.util.AliOssUtil;
import com.klearvoy.util.PublicProductImageRef;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 正文 / 备注 / 图片列表 / 发布状态此前只有「有的话就落库」。
 *
 * <p>TEXT 列没有 {@code @Size} 时，超长内容要到写库才失败（500），或者直接灌进库。
 * {@code imagePaths} 的元素没有单张 {@code imagePath} 那条 varchar(500) 上限，张数也没有上限。
 * 状态只卡了 20 字，于是 {@code 停用}、{@code HIDDEN} 这种不在公开列表谓词里的值能保存成功，
 * 记录从公开面消失，调用方却拿到 200。
 */
public class ContentFieldValidationTest {

    /** MySQL TEXT 在 utf8mb4 下按「每字符最多 4 字节」能稳定放下的字符数：65535 / 4。 */
    private static final int TEXT_MAX = 16_383;

    /** {@code product_images.image_path} 与单字段 {@code imagePath} 同为 varchar(500)。 */
    private static final int IMAGE_PATH_MAX = 500;

    /** 与产品表单 {@code maxFiles}、设置项 {@code product_max_images} 的当前值一致。 */
    private static final int IMAGE_COUNT_MAX = 10;

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    private Set<String> violatedFields(Object bean) {
        return validator.validate(bean).stream()
                .map(ConstraintViolation::getPropertyPath)
                .map(Object::toString)
                .collect(Collectors.toSet());
    }

    private static ProductCreateRequest product() {
        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode("VAL-1");
        req.setInstallationMethod("screw");
        req.setMaterial("zinc");
        req.setSeriesId(1L);
        req.setCreator("tester");
        return req;
    }

    private static Map<String, ProductTranslationRequest> productTr(String description) {
        Map<String, ProductTranslationRequest> m = new LinkedHashMap<>();
        m.put("zh", new ProductTranslationRequest("拉手", description));
        m.put("en", new ProductTranslationRequest("Handle", null));
        return m;
    }

    @Test
    @DisplayName("产品描述超过 TEXT 安全上限 → translations[zh].description")
    void productDescription_oneOverTextLimit_rejected() {
        ProductCreateRequest req = product();
        req.setTranslations(productTr("描".repeat(TEXT_MAX + 1)));

        assertTrue(violatedFields(req).contains("translations[zh].description"),
                "超长描述必须被拦，实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("产品描述恰好在 TEXT 安全上限 → 通过")
    void productDescription_atTextLimit_passes() {
        ProductCreateRequest req = product();
        req.setTranslations(productTr("描".repeat(TEXT_MAX)));

        assertTrue(violatedFields(req).isEmpty(),
                "上限内的描述应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("新闻正文超过 TEXT 安全上限 → translations[zh].content")
    void newsContent_oneOverTextLimit_rejected() {
        NewsRequest req = new NewsRequest();
        Map<String, NewsTranslationRequest> m = new LinkedHashMap<>();
        m.put("zh", new NewsTranslationRequest("标题", null, "正".repeat(TEXT_MAX + 1)));
        req.setTranslations(m);

        assertTrue(violatedFields(req).contains("translations[zh].content"),
                "超长正文必须被拦，实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("新闻正文恰好在 TEXT 安全上限、状态为 DRAFT → 通过")
    void newsContent_atTextLimit_andDraftStatus_passes() {
        NewsRequest req = new NewsRequest();
        Map<String, NewsTranslationRequest> m = new LinkedHashMap<>();
        m.put("zh", new NewsTranslationRequest("标题", "摘要", "正".repeat(TEXT_MAX)));
        req.setTranslations(m);
        req.setStatus("DRAFT");

        assertTrue(violatedFields(req).isEmpty(),
                "上限内正文与已有状态应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("创建备注超过 TEXT 安全上限 → remark")
    void productCreateRemark_oneOverTextLimit_rejected() {
        ProductCreateRequest req = product();
        req.setRemark("备".repeat(TEXT_MAX + 1));

        assertTrue(violatedFields(req).contains("remark"),
                "超长备注必须被拦，实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("更新备注超过 TEXT 安全上限 → remark；恰好上限通过")
    void productUpdateRemark_bounds() {
        ProductUpdateRequest over = new ProductUpdateRequest();
        over.setRemark("备".repeat(TEXT_MAX + 1));
        assertTrue(violatedFields(over).contains("remark"),
                "更新超长备注必须被拦，实际：" + violatedFields(over));

        ProductUpdateRequest ok = new ProductUpdateRequest();
        ok.setRemark("备".repeat(TEXT_MAX));
        assertFalse(violatedFields(ok).contains("remark"),
                "上限内备注不应命中 remark：" + violatedFields(ok));
    }

    /** 长度恰好 {@code length}、且落在产品前缀下的相对键。前缀本身不够长时测试会先失败。 */
    private static String productImageKey(int length) {
        String prefix = AliOssUtil.PRODUCT_OBJECT_PREFIX;
        if (length <= prefix.length()) {
            throw new IllegalArgumentException("length must exceed product prefix");
        }
        return prefix + "a".repeat(length - prefix.length());
    }

    @Test
    @DisplayName("imagePaths 单条超过 500 → 拒绝；恰好 500 且不超过 10 张 → 通过")
    void imagePaths_elementLength() {
        ProductCreateRequest over = product();
        over.setImagePaths(List.of(productImageKey(IMAGE_PATH_MAX + 1)));
        assertTrue(violatedFields(over).stream().anyMatch(f -> f.startsWith("imagePaths")),
                "超长图片路径必须被拦，实际：" + violatedFields(over));

        ProductUpdateRequest atLimit = new ProductUpdateRequest();
        atLimit.setImagePaths(List.of(productImageKey(IMAGE_PATH_MAX)));
        assertFalse(violatedFields(atLimit).stream().anyMatch(f -> f.startsWith("imagePaths")),
                "500 字产品图片路径应通过：" + violatedFields(atLimit));
    }

    @Test
    @DisplayName("imagePaths 超过 10 张 → 拒绝；恰好 10 张 → 通过")
    void imagePaths_count() {
        List<String> tooMany = new ArrayList<>();
        for (int i = 0; i < IMAGE_COUNT_MAX + 1; i++) {
            tooMany.add(AliOssUtil.PRODUCT_OBJECT_PREFIX + i + ".jpg");
        }
        ProductCreateRequest over = product();
        over.setImagePaths(tooMany);
        assertTrue(violatedFields(over).contains("imagePaths"),
                "第 11 张必须被拦，实际：" + violatedFields(over));

        ProductUpdateRequest ok = new ProductUpdateRequest();
        ok.setImagePaths(tooMany.subList(0, IMAGE_COUNT_MAX));
        assertFalse(violatedFields(ok).stream().anyMatch(f -> f.startsWith("imagePaths")),
                "10 张产品前缀路径应通过：" + violatedFields(ok));
    }

    @Test
    @DisplayName("产品图、新闻封面、案例封面：相对产品键通过；其它前缀与外链拒绝；空白通过")
    void imageReference_productPrefixOnly() {
        ProductCreateRequest relative = product();
        relative.setImagePath(AliOssUtil.PRODUCT_OBJECT_PREFIX + "a.jpg");
        relative.setImagePaths(List.of(AliOssUtil.PRODUCT_OBJECT_PREFIX + "b.jpg"));
        assertFalse(violatedFields(relative).stream().anyMatch(f -> f.startsWith("image")),
                "相对产品键应通过：" + violatedFields(relative));

        ProductUpdateRequest blank = new ProductUpdateRequest();
        blank.setImagePath("  ");
        blank.setImagePaths(List.of(""));
        assertFalse(violatedFields(blank).stream().anyMatch(f -> f.startsWith("image")),
                "空白表示没图：" + violatedFields(blank));

        for (String bad : List.of(
                "videos/products/a.mp4",
                "files/document/a.pdf",
                "images/avatar/a.jpg",
                "images/products/../videos/a.mp4",
                "/images/products/a.jpg",
                "https://evil.example/images/products/a.jpg")) {
            ProductUpdateRequest req = new ProductUpdateRequest();
            req.setImagePaths(List.of(bad));
            assertTrue(violatedFields(req).stream().anyMatch(f -> f.startsWith("imagePaths")),
                    bad + " 必须被拒：" + violatedFields(req));

            NewsRequest news = new NewsRequest();
            news.setImage(bad);
            assertTrue(violatedFields(news).contains("image"),
                    "新闻封面 " + bad + " 必须被拒：" + violatedFields(news));

            CaseRequest caseReq = new CaseRequest();
            caseReq.setImage(bad);
            assertTrue(violatedFields(caseReq).contains("image"),
                    "案例封面 " + bad + " 必须被拒：" + violatedFields(caseReq));
        }

        NewsRequest newsOk = new NewsRequest();
        newsOk.setImage(AliOssUtil.PRODUCT_OBJECT_PREFIX + "cover.jpg");
        assertFalse(violatedFields(newsOk).contains("image"),
                "新闻相对产品键应通过：" + violatedFields(newsOk));
        NewsRequest newsBlank = new NewsRequest();
        newsBlank.setImage("");
        assertFalse(violatedFields(newsBlank).contains("image"));

        // 这套 Validator 没有注入桶配置，本桶绝对 URL 在这里认不出来。
        // host 是否放行见 PublicProductImageRefTest 与 ContentFieldValidationIntegrationTest。
        ProductUpdateRequest absolute = new ProductUpdateRequest();
        absolute.setImagePath("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a.jpg");
        assertTrue(violatedFields(absolute).contains("imagePath"),
                "未配置桶时绝对 URL 必须拒绝：" + violatedFields(absolute));
        assertEquals(PublicProductImageRef.REJECT_MESSAGE,
                validator.validate(absolute).stream()
                        .filter(v -> "imagePath".equals(v.getPropertyPath().toString()))
                        .map(ConstraintViolation::getMessage)
                        .findFirst()
                        .orElse(""));
    }

    @Test
    @DisplayName("产品状态只允许 正常/测试中/停产；停用与空串拒绝，null 表示不改")
    void productStatus_allowlist() {
        for (String legal : List.of("正常", "测试中", "停产")) {
            ProductCreateRequest ok = product();
            ok.setStatus(legal);
            assertFalse(violatedFields(ok).contains("status"),
                    legal + " 是既有合法状态：" + violatedFields(ok));
        }

        ProductCreateRequest illegal = product();
        illegal.setStatus("停用");
        assertTrue(violatedFields(illegal).contains("status"),
                "停用 不在取值域里，必须被拒：" + violatedFields(illegal));

        ProductUpdateRequest blank = new ProductUpdateRequest();
        blank.setStatus("");
        assertTrue(violatedFields(blank).contains("status"),
                "空串状态必须被拒：" + violatedFields(blank));

        ProductUpdateRequest absent = new ProductUpdateRequest();
        assertFalse(violatedFields(absent).contains("status"),
                "不传 status（null）是部分更新的「不动」：" + violatedFields(absent));
    }

    @Test
    @DisplayName("新闻/案例状态只允许 PUBLISHED/DRAFT")
    void contentStatus_allowlist() {
        NewsRequest newsOk = new NewsRequest();
        newsOk.setStatus("PUBLISHED");
        assertFalse(violatedFields(newsOk).contains("status"));

        NewsRequest newsBad = new NewsRequest();
        newsBad.setStatus("HIDDEN");
        assertTrue(violatedFields(newsBad).contains("status"),
                "新闻非法状态必须被拒：" + violatedFields(newsBad));

        CaseRequest caseOk = new CaseRequest();
        caseOk.setStatus("DRAFT");
        assertFalse(violatedFields(caseOk).contains("status"));

        CaseRequest caseBad = new CaseRequest();
        caseBad.setStatus("ARCHIVED");
        assertTrue(violatedFields(caseBad).contains("status"),
                "案例非法状态必须被拒：" + violatedFields(caseBad));
    }
}
