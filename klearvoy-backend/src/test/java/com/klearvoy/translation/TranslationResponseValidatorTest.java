package com.klearvoy.translation;

import com.klearvoy.exception.TranslationProviderException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * {@link TranslationResponseValidator} 逐条覆盖设计文档 §7 的校验表。
 *
 * <p>每条规则对应表里的一行：语言缺失 / 语言多余 / 字段类型非法 / 必填为空 / 超长 /
 * 描述为空合法 / 0 个有效语言抛错。超长上限按实体字段集各不相同（product 200 / series 100 /
 * news·case 200），故分别断言。
 *
 * <p><b>为什么"失败类"用例都配一个有效语言</b>：校验器规定"0 个有效语言 → 整批抛错（502，不落库）"。
 * 若某用例只测一个失败语言，它会触发整批抛错、拿不到 {@code failed} 明细。因此这些用例都用
 * {@code [ru(有效), es(待测)]} 两个目标语言——ru 保证 valid 非空，从而能断言 es 的具体失败原因。
 */
class TranslationResponseValidatorTest {

    private final TranslationResponseValidator validator = new TranslationResponseValidator();

    /** 单语言单字段的原始译文（值为 Object，以便注入非字符串类型）。 */
    private static Map<String, Map<String, Object>> raw(String lang, Map<String, Object> fields) {
        Map<String, Map<String, Object>> map = new LinkedHashMap<>();
        map.put(lang, fields);
        return map;
    }

    /**
     * 目标 {@code [ru(有效), es(待测)]}：ru 用**该实体的必填字段**填一个合法值，
     * 保证"有效语言 ≥ 1"（否则整批抛错），es 用来验证某条失败规则。
     */
    private static Map<String, Map<String, Object>> rawWithValidCompanion(TranslationEntityType type,
                                                                          Map<String, Object> testedFields) {
        Map<String, Map<String, Object>> map = new LinkedHashMap<>();
        map.put("ru", fields(type.requiredField(), "VALID"));
        map.put("es", testedFields);
        return map;
    }

    private static Map<String, Object> fields(Object... kv) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            map.put((String) kv[i], kv[i + 1]);
        }
        return map;
    }

    private static String repeat(String s, int n) {
        return s.repeat(n);
    }

    // ==================== 正常路径 ====================

    @Test
    @DisplayName("合法译文：通过并原样保留 name/description")
    void validProductTranslationPassesThrough() {
        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru"),
                raw("ru", fields("name", "Ручка", "description", "Описание")));

        assertEquals(1, result.valid().size());
        assertEquals("Ручка", result.valid().get("ru").get("name"));
        assertEquals("Описание", result.valid().get("ru").get("description"));
        assertTrue(result.failed().isEmpty());
    }

    @Test
    @DisplayName("news 三字段（title/summary/content）各自校验")
    void newsThreeFieldsValidated() {
        var result = validator.validate(TranslationEntityType.NEWS, List.of("es"),
                raw("es", fields("title", "Título", "summary", "Resumen", "content", "Cuerpo")));

        Map<String, String> es = result.valid().get("es");
        assertEquals("Título", es.get("title"));
        assertEquals("Resumen", es.get("summary"));
        assertEquals("Cuerpo", es.get("content"));
    }

    // ==================== 语言缺失 / 多余 ====================

    @Test
    @DisplayName("语言缺失（目标里有、JSON 里没有）→ failed='模型未返回该语言'，其余语言仍有效")
    void missingLanguageIsReported() {
        Map<String, Map<String, Object>> raw = new LinkedHashMap<>();
        raw.put("ru", fields("name", "Ручка"));

        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"), raw);

        assertTrue(result.valid().containsKey("ru"));
        assertFalse(result.valid().containsKey("es"));
        assertEquals("模型未返回该语言", result.failed().get("es"));
    }

    @Test
    @DisplayName("语言多余（JSON 里有、目标里没有，含源语言/未知码）→ 忽略，不落库也不算失败")
    void extraLanguageIsIgnored() {
        Map<String, Map<String, Object>> raw = new LinkedHashMap<>();
        raw.put("ru", fields("name", "Ручка"));
        raw.put("zh", fields("name", "中文（源语言，多余）"));
        raw.put("xx", fields("name", "未知码"));

        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru"), raw);

        assertEquals(1, result.valid().size());
        assertTrue(result.valid().containsKey("ru"));
        assertFalse(result.valid().containsKey("zh"));
        assertFalse(result.valid().containsKey("xx"));
        assertTrue(result.failed().isEmpty(), "多余语言只记 warning，不进 failed");
    }

    // ==================== 类型 / 必填 / 超长 ====================

    @Test
    @DisplayName("字段类型不对（非字符串）→ failed='字段类型非法'")
    void nonStringFieldIsRejected() {
        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.PRODUCT, fields("name", 12345)));

        assertEquals("字段类型非法", result.failed().get("es"));
        assertTrue(result.valid().containsKey("ru"), "有效语言应仍在 valid 里");
    }

    @Test
    @DisplayName("必填字段空/空白 → failed='译文为空'")
    void blankRequiredFieldIsRejected() {
        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.PRODUCT, fields("name", "   ")));

        assertEquals("译文为空", result.failed().get("es"));
    }

    @Test
    @DisplayName("必填字段缺失 → failed='译文为空'")
    void missingRequiredFieldIsRejected() {
        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.PRODUCT, fields("description", "只有描述没有名称")));

        assertEquals("译文为空", result.failed().get("es"));
    }

    @Test
    @DisplayName("超长：product name 上限 200（200 合法、201 拒绝）")
    void productNameLengthCapIs200() {
        var ok = validator.validate(TranslationEntityType.PRODUCT, List.of("ru"),
                raw("ru", fields("name", repeat("a", 200))));
        assertTrue(ok.valid().containsKey("ru"), "200 应合法");

        var tooLong = validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.PRODUCT, fields("name", repeat("a", 201))));
        assertEquals("超出长度上限", tooLong.failed().get("es"));
    }

    @Test
    @DisplayName("超长：series name 上限 100（100 合法、101 拒绝）——与 product 的 200 不同")
    void seriesNameLengthCapIs100() {
        var ok = validator.validate(TranslationEntityType.SERIES, List.of("ru"),
                raw("ru", fields("name", repeat("a", 100))));
        assertTrue(ok.valid().containsKey("ru"), "100 应合法");

        var tooLong = validator.validate(TranslationEntityType.SERIES, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.SERIES, fields("name", repeat("a", 101))));
        assertEquals("超出长度上限", tooLong.failed().get("es"));
    }

    @Test
    @DisplayName("超长：news / case title 上限 200")
    void newsAndCaseTitleLengthCapIs200() {
        var news = validator.validate(TranslationEntityType.NEWS, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.NEWS, fields("title", repeat("a", 201))));
        assertEquals("超出长度上限", news.failed().get("es"));

        var kase = validator.validate(TranslationEntityType.CASE, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.CASE, fields("title", repeat("a", 201))));
        assertEquals("超出长度上限", kase.failed().get("es"));
    }

    @Test
    @DisplayName("可选字段超长：series description 499/500 合法、501 拒绝（错误含语言/字段/上限）")
    void seriesDescriptionLengthCapIs500() {
        var at499 = validator.validate(TranslationEntityType.SERIES, List.of("ru"),
                raw("ru", fields("name", "Series", "description", repeat("a", 499))));
        assertEquals(499, at499.valid().get("ru").get("description").length());
        assertTrue(at499.failed().isEmpty(), "499 < 500 应合法");

        var at500 = validator.validate(TranslationEntityType.SERIES, List.of("ru"),
                raw("ru", fields("name", "Series", "description", repeat("a", 500))));
        assertEquals(500, at500.valid().get("ru").get("description").length());
        assertTrue(at500.failed().isEmpty(), "恰好 500 应合法（边界含等号）");

        var tooLong = validator.validate(TranslationEntityType.SERIES, List.of("ru", "es"),
                rawWithValidCompanion(TranslationEntityType.SERIES,
                        fields("name", "Serie", "description", repeat("a", 501))));
        String reason = tooLong.failed().get("es");
        assertTrue(reason.contains("es"), "错误信息必须指出语言，实际：" + reason);
        assertTrue(reason.contains("description"), "错误信息必须指出字段，实际：" + reason);
        assertTrue(reason.contains("500"), "错误信息必须指出上限，实际：" + reason);
        assertFalse(tooLong.valid().containsKey("es"), "超长的语言不得进 valid（否则会照旧落库撞列）");
    }

    @Test
    @DisplayName("可选字段无上限：product description(TEXT) 600 字符仍合法，不能误用 series 的 500")
    void productDescriptionHasNoLengthCap() {
        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru"),
                raw("ru", fields("name", "Ручка", "description", repeat("a", 600))));

        assertEquals(600, result.valid().get("ru").get("description").length());
        assertTrue(result.failed().isEmpty(), "product.description 是 TEXT，不设上限");
    }

    @Test
    @DisplayName("可选字段无上限：news summary/content(TEXT) 长文本仍合法")
    void newsOptionalFieldsHaveNoLengthCap() {
        var result = validator.validate(TranslationEntityType.NEWS, List.of("ru"),
                raw("ru", fields("title", "Título",
                        "summary", repeat("a", 600),
                        "content", repeat("b", 800))));

        assertEquals(600, result.valid().get("ru").get("summary").length());
        assertEquals(800, result.valid().get("ru").get("content").length());
        assertTrue(result.failed().isEmpty());
    }

    // ==================== 描述为空合法 ====================

    @Test
    @DisplayName("描述类字段为空 → 合法（允许空描述），值置 null")
    void emptyDescriptionIsLegal() {
        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru"),
                raw("ru", fields("name", "Ручка", "description", null)));

        assertTrue(result.valid().containsKey("ru"));
        assertNull(result.valid().get("ru").get("description"));
        assertTrue(result.failed().isEmpty());
    }

    // ==================== 整次调用失败 / 0 有效语言 ====================

    @Test
    @DisplayName("0 个有效语言 → 抛 TranslationProviderException（→ 502，不落库）")
    void zeroValidLanguagesThrows() {
        assertThrows(TranslationProviderException.class,
                () -> validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"),
                        new LinkedHashMap<>()));
    }

    @Test
    @DisplayName("全部语言都失败（如都是空白必填）→ 同样抛错，不落库")
    void allLanguagesFailedThrows() {
        Map<String, Map<String, Object>> raw = new LinkedHashMap<>();
        raw.put("ru", fields("name", ""));
        raw.put("es", fields("name", " "));

        assertThrows(TranslationProviderException.class,
                () -> validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"), raw));
    }

    @Test
    @DisplayName("raw 为 null → 抛 TranslationProviderException（整次调用失败）")
    void nullRawThrows() {
        assertThrows(TranslationProviderException.class,
                () -> validator.validate(TranslationEntityType.PRODUCT, List.of("ru"), null));
    }

    @Test
    @DisplayName("部分成功：1 个有效 + 1 个失败 → 不抛错，两份清单都返回")
    void partialSuccessReturnsBothLists() {
        Map<String, Map<String, Object>> raw = new LinkedHashMap<>();
        raw.put("ru", fields("name", "Ручка"));
        // es 缺失 → 应记 failed，但 ru 有效 → 不抛错

        var result = validator.validate(TranslationEntityType.PRODUCT, List.of("ru", "es"), raw);

        assertEquals(1, result.valid().size());
        assertTrue(result.valid().containsKey("ru"));
        assertEquals("模型未返回该语言", result.failed().get("es"));
    }
}
