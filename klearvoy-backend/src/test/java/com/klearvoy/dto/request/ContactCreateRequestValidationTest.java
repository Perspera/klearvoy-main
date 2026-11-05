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
 * 下载留资走到公开联系人接口。邮箱本地部分可以长过姓名上限，也可以长过
 * Hibernate {@code @Email} 的 64 字本地部分上限。这里锁的是：截断后的姓名
 * 加上完整邮箱必须能通过校验，否则接口 400，销售收不到线索。
 */
public class ContactCreateRequestValidationTest {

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

    private static Set<String> violatedFields(ContactCreateRequest req) {
        return validator.validate(req).stream()
                .map(ConstraintViolation::getPropertyPath)
                .map(Object::toString)
                .collect(Collectors.toSet());
    }

    private static ContactCreateRequest lead(String name, String email) {
        ContactCreateRequest req = new ContactCreateRequest();
        req.setName(name);
        req.setEmail(email);
        req.setMessage("用户下载了 catalog.pdf，邮箱：" + email);
        return req;
    }

    @Test
    @DisplayName("本地部分 101 字、姓名已截到 100：完整邮箱可通过，不再 400")
    void longLocalPartWithTruncatedName_passes() {
        String local = "a".repeat(101);
        String email = local + "@b.co";
        ContactCreateRequest req = lead("a".repeat(100), email);

        assertTrue(violatedFields(req).isEmpty(),
                "截断后的姓名和完整邮箱应能落库：" + violatedFields(req));
        assertEquals(email, req.getEmail());
        assertEquals(100, req.getName().length());
    }

    @Test
    @DisplayName("本地部分 65 字（未超过姓名上限，但超过 @Email 的 64）：完整邮箱可通过")
    void localPartPastSmtpLimitButWithinNameLimit_passes() {
        String local = "b".repeat(65);
        String email = local + "@b.co";
        ContactCreateRequest req = lead(local, email);

        assertTrue(violatedFields(req).isEmpty(),
                "65 字本地部分的邮箱应能作为线索保存：" + violatedFields(req));
    }

    @Test
    @DisplayName("普通短邮箱仍通过")
    void ordinaryEmail_passes() {
        ContactCreateRequest req = lead("ada", "ada@b.co");

        assertTrue(violatedFields(req).isEmpty(), violatedFields(req).toString());
    }

    @Test
    @DisplayName("姓名 101 字仍拒绝，上限没有放宽")
    void nameOver100_rejected() {
        ContactCreateRequest req = lead("n".repeat(101), "ada@b.co");

        assertEquals(Set.of("name"), violatedFields(req));
    }

    @Test
    @DisplayName("不像邮箱的地址仍拒绝")
    void malformedEmail_rejected() {
        ContactCreateRequest req = lead("ada", "not-an-email");

        assertTrue(violatedFields(req).contains("email"), violatedFields(req).toString());
    }

    @Test
    @DisplayName("邮箱超过 200 字仍拒绝")
    void emailOver200_rejected() {
        String email = "a".repeat(190) + "@example.com";
        assertTrue(email.length() > 200);
        ContactCreateRequest req = lead("a".repeat(100), email);

        assertTrue(violatedFields(req).contains("email"), violatedFields(req).toString());
    }
}
