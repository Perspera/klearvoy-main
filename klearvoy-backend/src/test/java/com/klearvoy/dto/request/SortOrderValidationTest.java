package com.klearvoy.dto.request;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * KV-16：{@code sortOrder} 是裸 {@code Integer}，公开列表按它升序，负数会排到最前。
 * 后台输入框有 {@code min=0}，接口本身也要拒；0 与 null 保持可用。
 */
class SortOrderValidationTest {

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
    @DisplayName("新闻 / 案例：sortOrder 为负 → 命中 sortOrder；0 与 null 通过")
    void negativeSortOrderRejectedForNewsAndCases() {
        NewsRequest news = new NewsRequest();
        news.setSortOrder(-1);
        assertTrue(violatedFields(news).contains("sortOrder"), "新闻负数应被拒；实际：" + violatedFields(news));

        CaseRequest item = new CaseRequest();
        item.setSortOrder(-1);
        assertTrue(violatedFields(item).contains("sortOrder"), "案例负数应被拒；实际：" + violatedFields(item));

        news.setSortOrder(0);
        item.setSortOrder(0);
        assertFalse(violatedFields(news).contains("sortOrder"));
        assertFalse(violatedFields(item).contains("sortOrder"));
    }

    @Test
    @DisplayName("字典：sortOrder 为负 → 命中 sortOrder")
    void negativeSortOrderRejectedForTaxonomy() {
        TaxonomyDictRequest dict = new TaxonomyDictRequest();
        dict.setSortOrder(-1);
        assertTrue(violatedFields(dict).contains("sortOrder"), "字典负数应被拒；实际：" + violatedFields(dict));
    }

    @Test
    @DisplayName("产品变体：sortOrder 为负 → 命中 sortOrder")
    void negativeSortOrderRejectedForVariant() {
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setSortOrder(-1);
        assertTrue(violatedFields(variant).contains("sortOrder"), "变体负数应被拒；实际：" + violatedFields(variant));
    }
}
