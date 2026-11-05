package com.klearvoy.dto.request;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 译文 map / 变体列表 / slug 上的约束必须能被 {@code Validator} 级联到。
 *
 * <p>控制器上的 {@code @Valid} 只校验当前对象。Map 或 List 里的值对象（译文、变体）
 * 如果字段本身没有再标 {@code @Valid}，子对象上已有的 {@code @Size} 不会执行——
 * 超长名称会穿过校验，落到 varchar 列上变成 500 或被静默截断。
 * slug 的长度注解同理：格式不在注解里时，非法字符不会出现在违反字段里。
 */
class TranslationSlugValidationTest {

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

    private static ProductCreateRequest productShell() {
        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode("VAL-1");
        req.setInstallationMethod("screw");
        req.setMaterial("zinc");
        req.setSeriesId(1L);
        req.setCreator("tester");
        return req;
    }

    @Test
    @DisplayName("产品创建：译文名称超长 → 级联命中 translations[zh].name")
    void productCreate_overlongTranslationName_rejected() {
        ProductCreateRequest req = productShell();
        Map<String, ProductTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", new ProductTranslationRequest("名".repeat(201), null));
        translations.put("en", new ProductTranslationRequest("en", null));
        req.setTranslations(translations);

        assertTrue(violatedFields(req).contains("translations[zh].name"),
                "translations 上的 @Valid 应级联到值对象；实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("产品更新：译文名称超长 → 级联命中 translations[en].name")
    void productUpdate_overlongTranslationName_rejected() {
        ProductUpdateRequest req = new ProductUpdateRequest();
        Map<String, ProductTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("en", new ProductTranslationRequest("n".repeat(201), "ok"));
        req.setTranslations(translations);

        assertTrue(violatedFields(req).contains("translations[en].name"),
                "实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("产品创建：变体编码超长 → 级联命中 variants[0].variantCode")
    void productCreate_overlongVariantCode_rejected() {
        ProductCreateRequest req = productShell();
        req.setTranslations(Map.of(
                "zh", new ProductTranslationRequest("中文名", null),
                "en", new ProductTranslationRequest("English", null)));
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setVariantCode("v".repeat(81));
        req.setVariants(List.of(variant));

        assertTrue(violatedFields(req).contains("variants[0].variantCode"),
                "variants 上的 @Valid 应级联到元素；实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("产品：恰好 200 字的译文名称与 80 字变体编码不是校验错误")
    void product_boundaryLengths_pass() {
        ProductCreateRequest req = productShell();
        req.setTranslations(Map.of(
                "zh", new ProductTranslationRequest("名".repeat(200), null),
                "en", new ProductTranslationRequest("en", null)));
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setVariantCode("v".repeat(80));
        req.setVariants(List.of(variant));

        assertTrue(violatedFields(req).isEmpty(), "实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("系列：非法 slug（中文 / 下划线）→ slug 字段")
    void series_illegalSlugCharacters_rejected() {
        SeriesCreateRequest chinese = new SeriesCreateRequest("1条形",
                Map.of("zh", new SeriesTranslationRequest("名", null)));
        SeriesCreateRequest underscore = new SeriesCreateRequest("knob_handle",
                Map.of("zh", new SeriesTranslationRequest("名", null)));

        assertTrue(violatedFields(chinese).contains("slug"), "实际：" + violatedFields(chinese));
        assertTrue(violatedFields(underscore).contains("slug"), "实际：" + violatedFields(underscore));
    }

    @Test
    @DisplayName("系列：超长 slug 与超长译文名称分别命中")
    void series_overlongSlugAndTranslation_rejected() {
        SeriesCreateRequest slug = new SeriesCreateRequest("a".repeat(101),
                Map.of("zh", new SeriesTranslationRequest("名", null)));
        SeriesUpdateRequest name = new SeriesUpdateRequest();
        name.setTranslations(Map.of("zh", new SeriesTranslationRequest("名".repeat(101), null)));

        assertTrue(violatedFields(slug).contains("slug"), "实际：" + violatedFields(slug));
        assertTrue(violatedFields(name).contains("translations[zh].name"),
                "实际：" + violatedFields(name));
    }

    @Test
    @DisplayName("系列：服务端会归一化的 slug（首尾空白 + 大写）仍合法")
    void series_slugThatServiceNormalizes_passes() {
        SeriesCreateRequest req = new SeriesCreateRequest("  Knob-Handle  ",
                Map.of("zh", new SeriesTranslationRequest("旋钮", null)));

        assertTrue(violatedFields(req).isEmpty(),
                "normalizeSlug 接受的输入不应被格式注解提前拒绝；实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("系列更新：null slug 表示不改，不是校验错误")
    void seriesUpdate_nullSlug_passes() {
        SeriesUpdateRequest req = new SeriesUpdateRequest();
        req.setTranslations(Map.of("zh", new SeriesTranslationRequest("名", "描述")));

        assertFalse(violatedFields(req).contains("slug"));
        assertTrue(violatedFields(req).isEmpty(), "实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("材质/安装方式：名称上限 100、编码上限 20（不是类目的 50）")
    void dict_nameAndCodeUseColumnWidthNotCategoryLimit() {
        DictCreateRequest overName = new DictCreateRequest();
        overName.setName("名".repeat(101));
        overName.setCode("AL");

        DictCreateRequest overCode = new DictCreateRequest();
        overCode.setName("铝合金");
        overCode.setCode("c".repeat(21));

        DictCreateRequest boundary = new DictCreateRequest();
        boundary.setName("名".repeat(100));
        boundary.setCode("c".repeat(20));

        DictUpdateRequest update = new DictUpdateRequest();
        update.setName("名".repeat(101));
        update.setCode("c".repeat(50));

        DictUpdateRequest untouched = new DictUpdateRequest();

        assertTrue(violatedFields(overName).contains("name"), "实际：" + violatedFields(overName));
        assertTrue(violatedFields(overCode).contains("code"), "实际：" + violatedFields(overCode));
        assertFalse(violatedFields(overCode).contains("name"));
        assertTrue(violatedFields(boundary).isEmpty(), "恰好 100/20 不是错误；实际：" + violatedFields(boundary));
        assertTrue(violatedFields(update).contains("name"), "实际：" + violatedFields(update));
        assertTrue(violatedFields(update).contains("code"),
                "50 字是类目编码上限，材质/安装方式编码仍应拒绝；实际：" + violatedFields(update));
        assertTrue(violatedFields(untouched).isEmpty(),
                "更新时 name/code 为 null 表示不改；实际：" + violatedFields(untouched));
    }

    @Test
    @DisplayName("材质更新：译文名称超长 → 级联命中 translations[zh].name")
    void dictUpdate_overlongTranslationName_rejected() {
        DictUpdateRequest req = new DictUpdateRequest();
        req.setTranslations(Map.of("zh", new DictTranslationRequest("名".repeat(101))));

        assertTrue(violatedFields(req).contains("translations[zh].name"),
                "实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("类目：译文名称超长 → 级联命中 translations[zh].name；恰好 100 字通过")
    void taxonomy_translationNameLimit() {
        TaxonomyDictRequest over = new TaxonomyDictRequest();
        over.setCode("cat");
        over.setTranslations(Map.of("zh", new TaxonomyTranslationRequest(
                "名".repeat(101), null, null, null, null, null)));

        TaxonomyDictRequest ok = new TaxonomyDictRequest();
        ok.setCode("cat");
        ok.setTranslations(Map.of("zh", new TaxonomyTranslationRequest(
                "名".repeat(100), null, null, null, null, null)));

        assertTrue(violatedFields(over).contains("translations[zh].name"),
                "实际：" + violatedFields(over));
        assertTrue(violatedFields(ok).isEmpty(), "实际：" + violatedFields(ok));
    }
}
