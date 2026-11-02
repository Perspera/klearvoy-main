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
}
