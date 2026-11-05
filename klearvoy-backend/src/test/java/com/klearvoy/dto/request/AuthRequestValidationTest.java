package com.klearvoy.dto.request;

import com.fasterxml.jackson.databind.ObjectMapper;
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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 认证请求 DTO 级校验：密码长度策略、邮箱格式等。
 *
 * <p>OP-134 把密码最小长度从 6 提到 12；这里用 Jakarta Validator 直接测 DTO，
 * 不依赖 Spring 上下文，速度快且能精确断言是哪条校验规则命中。
 */
public class AuthRequestValidationTest {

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

    private String violationMessage(Object bean, String field) {
        return validator.validate(bean).stream()
                .filter(v -> v.getPropertyPath().toString().equals(field))
                .map(ConstraintViolation::getMessage)
                .findFirst()
                .orElse(null);
    }

    @Test
    @DisplayName("注册：密码 11 位 → PASSWORD_TOO_SHORT（变异验红：改回 6 位门槛时本例会假绿）")
    void register_password11Chars_rejected() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("test@example.invalid");
        req.setPassword("x".repeat(11));
        req.setName("Test");

        assertTrue(violatedFields(req).contains("password"),
                "11 位密码必须被拦：" + violatedFields(req));
        assertEquals("PASSWORD_TOO_SHORT", violationMessage(req, "password"),
                "必须是长度不足，而不是别的规则");
    }

    @Test
    @DisplayName("注册：密码恰好 12 位 → 通过")
    void register_password12Chars_ok() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("test@example.invalid");
        req.setPassword("x".repeat(12));
        req.setName("Test");

        assertTrue(violatedFields(req).isEmpty(),
                "12 位密码应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：密码为空白 → 被 @NotBlank 拦（不断言具体消息，见下方注释）")
    void register_passwordBlank_rejected() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("test@example.invalid");
        req.setPassword("   ");
        req.setName("Test");

        assertTrue(violatedFields(req).contains("password"),
                "空白密码必须被拦：" + violatedFields(req));
        /* 这里**刻意不以某一句话为准**。
           三个空格同时违反 @NotBlank 与 @Size(min=12)，Hibernate Validator 会产出**两条**
           violation，而 `violationMessage` 用的是 `findFirst()`——它取的是 Set 迭代序里的
           任意一条，不是"最该生效"的那条。原断言写死 `PASSWORD_REQUIRED` 就是这么红的
           （2026-10-08 实测拿到 PASSWORD_TOO_SHORT）：**它测的是校验器的迭代顺序，不是策略**。

           真正的文案由 `GlobalExceptionHandler#handleValidation` 决定：它对
           `getAllErrors()` 逐条做 `errors.put(field, error.getDefaultMessage())`
           （`GlobalExceptionHandler.java:234`）——同一字段的多条 violation 是**后写覆盖前写**，
           配的是同一个 message key 路径，故用户看到的文案与此处集合顺序无关。
           本用例只断言"被拦住了"；"文案是什么"交给 11 位那条（它只有一条 violation，断言无歧义）。 */
    }

    @Test
    @DisplayName("管理员重置密码：11 位 → 被拦")
    void adminReset_password11Chars_rejected() {
        AdminResetPasswordRequest req = new AdminResetPasswordRequest();
        req.setNewPassword("y".repeat(11));

        assertTrue(violatedFields(req).contains("newPassword"),
                "11 位新密码必须被拦：" + violatedFields(req));
    }

    @Test
    @DisplayName("管理员重置密码：恰好 12 位 → 通过")
    void adminReset_password12Chars_ok() {
        AdminResetPasswordRequest req = new AdminResetPasswordRequest();
        req.setNewPassword("y".repeat(12));

        assertTrue(violatedFields(req).isEmpty(),
                "12 位新密码应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("管理员重置密码：恰好 72 位 → 通过（与 BCrypt 72 字节上限对齐的字符上限）")
    void adminReset_password72Chars_ok() {
        AdminResetPasswordRequest req = new AdminResetPasswordRequest();
        req.setNewPassword("y".repeat(72));

        assertTrue(violatedFields(req).isEmpty(),
                "72 位新密码应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("管理员重置密码：73 位 → 被字符上限拦住")
    void adminReset_password73Chars_rejected() {
        AdminResetPasswordRequest req = new AdminResetPasswordRequest();
        req.setNewPassword("y".repeat(73));

        assertTrue(violatedFields(req).contains("newPassword"),
                "73 位新密码必须被拦：" + violatedFields(req));
        assertEquals("新密码长度需在 12-72 位之间", violationMessage(req, "newPassword"));
    }

    @Test
    @DisplayName("管理员重置密码：100 位 → 不再放行（旧上限）")
    void adminReset_password100Chars_rejected() {
        AdminResetPasswordRequest req = new AdminResetPasswordRequest();
        req.setNewPassword("y".repeat(100));

        assertTrue(violatedFields(req).contains("newPassword"),
                "100 位新密码是旧上限，必须被拦：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：邮箱 256 位（仍是合法格式）→ EMAIL_TOO_LONG")
    void register_email256Chars_rejected() {
        RegisterRequest req = validRegister();
        req.setEmail(emailOfLength(256));

        assertEquals("EMAIL_TOO_LONG", violationMessage(req, "email"),
                "超长邮箱必须在进库前被长度规则拦住：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：邮箱恰好 255 位 → 通过（与 users.email varchar(255) 对齐）")
    void register_email255Chars_ok() {
        RegisterRequest req = validRegister();
        req.setEmail(emailOfLength(255));

        assertTrue(violatedFields(req).isEmpty(),
                "255 位邮箱应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：密码 73 位 → PASSWORD_TOO_LONG（字符上限，不代替 72 字节检查）")
    void register_password73Chars_rejected() {
        RegisterRequest req = validRegister();
        req.setPassword("p".repeat(73));

        assertEquals("PASSWORD_TOO_LONG", violationMessage(req, "password"),
                "73 位密码必须被字符上限拦住：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：密码恰好 72 位 → Bean Validation 通过")
    void register_password72Chars_ok() {
        RegisterRequest req = validRegister();
        req.setPassword("p".repeat(72));

        assertTrue(violatedFields(req).isEmpty(),
                "72 位密码应通过字符校验：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：25 个汉字（75 字节）仍通过字符校验，留给 72 字节检查")
    void register_password25Cjk_passesCharacterValidation() {
        RegisterRequest req = validRegister();
        req.setPassword("密".repeat(25));

        assertTrue(!violatedFields(req).contains("password"),
                "25 个汉字只有 25 个字符，@Size(max=72) 不得拦住它：" + violatedFields(req));
    }

    @Test
    @DisplayName("注册：姓名 101 位 → NAME_TOO_LONG")
    void register_name101Chars_rejected() {
        RegisterRequest req = validRegister();
        req.setName("名".repeat(101));

        assertEquals("NAME_TOO_LONG", violationMessage(req, "name"));
    }

    @Test
    @DisplayName("注册：电话 21 / 公司 256 / 国家、职位、渠道 101 → 各字段长度码")
    void register_optionalStringsOverColumnLength_rejected() {
        assertFieldTooLong("phone", "1".repeat(21), "PHONE_TOO_LONG");
        assertFieldTooLong("company", "c".repeat(256), "COMPANY_TOO_LONG");
        assertFieldTooLong("country", "国".repeat(101), "COUNTRY_TOO_LONG");
        assertFieldTooLong("position", "p".repeat(101), "POSITION_TOO_LONG");
        assertFieldTooLong("source", "s".repeat(101), "SOURCE_TOO_LONG");
    }

    @Test
    @DisplayName("注册：可选字段恰好等于列长，或留空 → 通过")
    void register_optionalStringsAtColumnLength_ok() {
        RegisterRequest req = validRegister();
        req.setPhone("1".repeat(20));
        req.setCompany("c".repeat(255));
        req.setCountry("国".repeat(100));
        req.setPosition("p".repeat(100));
        req.setSource("s".repeat(100));

        assertTrue(violatedFields(req).isEmpty(),
                "列长边界应通过：" + violatedFields(req));

        RegisterRequest blankOptional = validRegister();
        blankOptional.setPhone("");
        blankOptional.setCompany("");
        blankOptional.setCountry("");
        blankOptional.setPosition("");
        blankOptional.setSource("");
        assertTrue(violatedFields(blankOptional).isEmpty(),
                "可选字段空串不是超长：" + violatedFields(blankOptional));
    }

    private void assertFieldTooLong(String field, String value, String code) {
        RegisterRequest req = validRegister();
        switch (field) {
            case "phone" -> req.setPhone(value);
            case "company" -> req.setCompany(value);
            case "country" -> req.setCountry(value);
            case "position" -> req.setPosition(value);
            case "source" -> req.setSource(value);
            default -> throw new IllegalArgumentException(field);
        }
        assertEquals(code, violationMessage(req, field),
                field + " 超长必须被拦住：" + violatedFields(req));
    }

    @Test
    @DisplayName("登录：邮箱 256 位（仍是合法格式）→ EMAIL_TOO_LONG")
    void login_email256Chars_rejected() {
        LoginRequest req = new LoginRequest();
        req.setEmail(emailOfLength(256));
        req.setPassword("correct-password");

        assertEquals("EMAIL_TOO_LONG", violationMessage(req, "email"),
                "超长邮箱必须在进认证前被长度规则拦住：" + violatedFields(req));
    }

    @Test
    @DisplayName("登录：邮箱恰好 255 位 → 通过（与 users.email varchar(255) 对齐）")
    void login_email255Chars_ok() {
        LoginRequest req = new LoginRequest();
        req.setEmail(emailOfLength(255));
        req.setPassword("correct-password");

        assertTrue(violatedFields(req).isEmpty(),
                "255 位邮箱应通过：" + violatedFields(req));
    }

    @Test
    @DisplayName("登录 JSON 先去掉邮箱两端空白再校验：@Email 不接受空白，粘贴进来的空格不能在进服务前被 400 挡掉")
    void login_jsonTrimsSurroundingWhitespaceBeforeEmailCheck() throws Exception {
        LoginRequest raw = new LoginRequest();
        raw.setEmail("  A@Example.com ");
        raw.setPassword("correct-password");
        assertEquals("EMAIL_INVALID", violationMessage(raw, "email"),
                "直接 setEmail 不 trim，@Email 仍拒绝两端空白");

        LoginRequest parsed = new ObjectMapper().readValue(
                "{\"email\":\"  A@Example.com \",\"password\":\"correct-password\"}",
                LoginRequest.class);
        assertEquals("A@Example.com", parsed.getEmail(),
                "Jackson 只去掉两端空白，大小写留给 AuthService.normalizeEmail");
        assertTrue(violatedFields(parsed).isEmpty(),
                "去掉空白后应能通过格式校验：" + violatedFields(parsed));

        LoginRequest blank = new ObjectMapper().readValue(
                "{\"email\":\"   \",\"password\":\"correct-password\"}",
                LoginRequest.class);
        assertEquals("   ", blank.getEmail(),
                "全空白不改写成空串，校验结果与今天的 400 保持一致");
        assertTrue(violatedFields(blank).contains("email"), violatedFields(blank).toString());
    }

    @Test
    @DisplayName("注册 JSON 复用登录的两端空白转换：@Email 看到去掉空白后的地址，全空白仍按必填拒绝")
    void register_jsonReusesLoginTrimConverter() throws Exception {
        RegisterRequest raw = validRegister();
        raw.setEmail("  A@Example.com ");
        assertEquals("EMAIL_INVALID", violationMessage(raw, "email"),
                "直接 setEmail 不 trim，@Email 仍拒绝两端空白");

        String password = "p".repeat(12);
        RegisterRequest parsed = new ObjectMapper().readValue(
                "{\"email\":\"  A@Example.com \",\"password\":\"" + password + "\",\"name\":\"Buyer\"}",
                RegisterRequest.class);
        assertEquals("A@Example.com", parsed.getEmail(),
                "Jackson 复用 LoginRequest.TrimSurroundingWhitespace，大小写留给 AuthService");
        assertTrue(violatedFields(parsed).isEmpty(),
                "去掉空白后应能通过格式校验：" + violatedFields(parsed));

        RegisterRequest blank = new ObjectMapper().readValue(
                "{\"email\":\"   \",\"password\":\"" + password + "\",\"name\":\"Buyer\"}",
                RegisterRequest.class);
        assertEquals("   ", blank.getEmail(),
                "全空白不改写成空串，@NotBlank 的 400 与今天一致");
        assertTrue(violatedFields(blank).contains("email"), violatedFields(blank).toString());
    }

    private static RegisterRequest validRegister() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("buyer@example.com");
        req.setPassword("p".repeat(12));
        req.setName("Buyer");
        return req;
    }

    /**
     * 构造指定字符数、且能通过 Hibernate {@code @Email} 的地址。
     * 本地部分最多 64，单个域名标签最多 63，整段域名最多 255；
     * 因此合法地址最长可以到 320，仍长过 {@code users.email} 的 255。
     */
    private static String emailOfLength(int length) {
        String local = "a".repeat(64);
        int domainLen = length - local.length() - 1;
        if (domainLen < 1 || domainLen > 255) {
            throw new IllegalArgumentException("cannot build @Email-valid address of length " + length);
        }
        return local + "@" + domainOfLength(domainLen);
    }

    /** 用最多 10 个字符的标签拼出指定长度的域名，避免单标签超过 63。 */
    private static String domainOfLength(int length) {
        StringBuilder sb = new StringBuilder();
        while (sb.length() < length) {
            int room = length - sb.length();
            if (!sb.isEmpty()) {
                sb.append('.');
                room--;
            }
            int take = Math.min(10, room);
            if (take < 1) {
                throw new IllegalArgumentException("cannot build domain of length " + length);
            }
            sb.append("b".repeat(take));
        }
        return sb.toString();
    }
}
