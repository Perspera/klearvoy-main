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
    @DisplayName("注册：密码为空 → PASSWORD_REQUIRED")
    void register_passwordBlank_rejected() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("test@example.invalid");
        req.setPassword("   ");
        req.setName("Test");

        assertTrue(violatedFields(req).contains("password"));
        assertEquals("PASSWORD_REQUIRED", violationMessage(req, "password"),
                "空白密码应被 @NotBlank 拦，而不是长度规则");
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
}
