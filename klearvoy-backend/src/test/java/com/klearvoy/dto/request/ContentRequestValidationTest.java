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

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * OP-15：新闻/案例的标题必填与长度上限。
 *
 * <p>缺口背景：后台表单强制中文标题，但 API 层零校验——直接调接口可落一条空标题记录，
 * 前台卡片/弹窗标题渲染为空（可访问名退化成 {@code Read article: }）。
 */
public class ContentRequestValidationTest {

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

    @Test
    @DisplayName("新闻：标题为 null 或纯空白 → 命中 title 校验")
    void news_blankTitle_rejected() {
        assertTrue(violatedFields(new NewsRequest()).contains("title"), "null 标题应被拒");

        NewsRequest blank = new NewsRequest();
        blank.setTitle("   ");
        assertTrue(violatedFields(blank).contains("title"), "纯空白标题应被拒");
    }

    @Test
    @DisplayName("新闻：标题超长（201 字）→ 命中 title 长度校验")
    void news_overlongTitle_rejected() {
        NewsRequest req = new NewsRequest();
        req.setTitle("x".repeat(201));
        assertTrue(violatedFields(req).contains("title"));
    }

    @Test
    @DisplayName("新闻：合法标题 → 无校验错误")
    void news_validTitle_passes() {
        NewsRequest req = new NewsRequest();
        req.setTitle("工厂通过 ISO 复审");
        assertTrue(violatedFields(req).isEmpty());
    }

    @Test
    @DisplayName("案例：标题为 null → 命中 title 校验；合法标题通过")
    void case_titleRules() {
        assertTrue(violatedFields(new CaseRequest()).contains("title"), "null 标题应被拒");

        CaseRequest ok = new CaseRequest();
        ok.setTitle("跨国集团总部大楼");
        assertTrue(violatedFields(ok).isEmpty());
    }
}
