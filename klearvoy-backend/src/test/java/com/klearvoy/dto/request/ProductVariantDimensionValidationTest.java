package com.klearvoy.dto.request;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 变体长宽高厚对应 {@code decimal(10,2)}（V14）且不得为负（V22 的 CHECK）。
 *
 * <p>字段上没有 {@code @DecimalMin} / {@code @Digits} 时，超范围或负数会穿过控制器，
 * 写库失败后被 {@code GlobalExceptionHandler} 说成数据冲突。这里把边界钉在校验层：
 * 已入库的合法尺寸（0、两位小数、8 位整数）仍通过，不改它们的值。
 */
class ProductVariantDimensionValidationTest {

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

    private static Set<String> violatedFields(Object bean) {
        return validator.validate(bean).stream()
                .map(ConstraintViolation::getPropertyPath)
                .map(Object::toString)
                .collect(Collectors.toSet());
    }

    @Test
    @DisplayName("空尺寸、0、两位小数与 decimal(10,2) 上界都不是校验错误")
    void storedValidDimensions_pass() {
        ProductVariantRequest empty = new ProductVariantRequest();
        assertTrue(violatedFields(empty).isEmpty(), "可空尺寸不应被拒；实际：" + violatedFields(empty));

        ProductVariantRequest valid = dimensions(
                new BigDecimal("0"),
                new BigDecimal("12.50"),
                new BigDecimal("99999999.99"),
                new BigDecimal("0.01"));
        assertTrue(violatedFields(valid).isEmpty(),
                "已入库的合法尺寸必须原样通过，不能收紧；实际：" + violatedFields(valid));
    }

    @Test
    @DisplayName("负数、超过 8 位整数或超过 2 位小数 → 对应尺寸字段")
    void outOfRangeDimensions_rejected() {
        assertFieldRejected("lengthMm", ProductVariantRequest::setLengthMm, new BigDecimal("-0.01"));
        assertFieldRejected("widthMm", ProductVariantRequest::setWidthMm, new BigDecimal("-1"));
        assertFieldRejected("heightMm", ProductVariantRequest::setHeightMm, new BigDecimal("100000000"));
        assertFieldRejected("thicknessMm", ProductVariantRequest::setThicknessMm, new BigDecimal("1.234"));
    }

    @Test
    @DisplayName("产品创建：超范围尺寸经 @Valid 级联到 variants[0].lengthMm")
    void productCreate_negativeLength_cascades() {
        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode("VAL-1");
        req.setInstallationMethod("screw");
        req.setMaterial("zinc");
        req.setSeriesId(1L);
        req.setCreator("tester");
        req.setTranslations(java.util.Map.of(
                "zh", new ProductTranslationRequest("中文名", null),
                "en", new ProductTranslationRequest("English", null)));
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setLengthMm(new BigDecimal("-1"));
        req.setVariants(java.util.List.of(variant));

        assertTrue(violatedFields(req).contains("variants[0].lengthMm"),
                "variants 上的 @Valid 应级联到尺寸约束；实际：" + violatedFields(req));
    }

    private static void assertFieldRejected(
            String field,
            BiConsumer<ProductVariantRequest, BigDecimal> setter,
            BigDecimal value) {
        ProductVariantRequest variant = new ProductVariantRequest();
        setter.accept(variant, value);
        assertTrue(violatedFields(variant).contains(field),
                field + "=" + value + " 应被拒绝；实际：" + violatedFields(variant));
    }

    private static ProductVariantRequest dimensions(
            BigDecimal length, BigDecimal width, BigDecimal height, BigDecimal thickness) {
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setLengthMm(length);
        variant.setWidthMm(width);
        variant.setHeightMm(height);
        variant.setThicknessMm(thickness);
        return variant;
    }
}
