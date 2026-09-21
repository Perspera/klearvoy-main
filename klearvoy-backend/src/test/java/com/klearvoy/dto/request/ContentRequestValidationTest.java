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
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 新闻/案例请求的 DTO 级校验（多语言改造后）。
 *
 * <p>OP-15 原守的是"中文标题必填 + 长度上限"。改造后可译内容进入 {@code translations} map：
 * <ul>
 *   <li>**长度上限**仍留在 DTO（{@link NewsTranslationRequest} / {@link CaseTranslationRequest} 的
 *       {@code @Size}），并通过 {@code translations} 字段上的 {@code @Valid} 级联生效——这里断言
 *       级联确实工作（否则超长标题会一路到 DB 触发 varchar(200) 截断 → 500）；</li>
 *   <li>**"中文标题必填"**这条不变量无法用 Jakarta 注解表达"某几个键必填、其余可空"（空标题=删行的
 *       合法表达），故下沉到服务层按语言判定——由
 *       {@code NewsServiceTest#createRequiresZhTitle} / {@code CaseServiceTest#createRequiresZhTitle}
 *       覆盖。</li>
 * </ul>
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

    private static Map<String, NewsTranslationRequest> newsTr(String zhTitle) {
        Map<String, NewsTranslationRequest> m = new LinkedHashMap<>();
        m.put("zh", new NewsTranslationRequest(zhTitle, null, null));
        return m;
    }

    private static Map<String, CaseTranslationRequest> caseTr(String zhTitle) {
        Map<String, CaseTranslationRequest> m = new LinkedHashMap<>();
        m.put("zh", new CaseTranslationRequest(zhTitle, null));
        return m;
    }

    @Test
    @DisplayName("新闻：译文标题超长（201 字）→ 级联命中 translations[zh].title")
    void news_overlongTranslationTitle_rejected() {
        NewsRequest req = new NewsRequest();
        req.setTranslations(newsTr("x".repeat(201)));

        assertTrue(violatedFields(req).contains("translations[zh].title"),
                "translations 上的 @Valid 应级联到值对象；实际：" + violatedFields(req));
    }

    @Test
    @DisplayName("新闻：译文摘要超长（501 字）→ 级联命中 translations[zh].summary")
    void news_overlongSummary_rejected() {
        NewsRequest req = new NewsRequest();
        Map<String, NewsTranslationRequest> m = new LinkedHashMap<>();
        m.put("zh", new NewsTranslationRequest("标题", "y".repeat(501), null));
        req.setTranslations(m);

        assertTrue(violatedFields(req).contains("translations[zh].summary"));
    }

    @Test
    @DisplayName("新闻：合法译文 → 无校验错误")
    void news_validTranslations_pass() {
        NewsRequest req = new NewsRequest();
        req.setTranslations(newsTr("工厂通过 ISO 复审"));

        assertTrue(violatedFields(req).isEmpty());
    }

    @Test
    @DisplayName("新闻：非译字段长度上限仍在 DTO 上生效（category / status）")
    void news_nonTranslatableFieldLimits() {
        NewsRequest req = new NewsRequest();
        req.setTranslations(newsTr("标题"));
        req.setCategory("c".repeat(51));

        assertTrue(violatedFields(req).contains("category"));
    }

    @Test
    @DisplayName("案例：译文标题超长（201 字）→ 级联命中 translations[zh].title")
    void case_overlongTranslationTitle_rejected() {
        CaseRequest req = new CaseRequest();
        req.setTranslations(caseTr("x".repeat(201)));

        assertTrue(violatedFields(req).contains("translations[zh].title"));
    }

    @Test
    @DisplayName("案例：合法译文 → 无校验错误")
    void case_validTranslations_pass() {
        CaseRequest ok = new CaseRequest();
        ok.setTranslations(caseTr("跨国集团总部大楼"));

        assertTrue(violatedFields(ok).isEmpty());
    }
}
