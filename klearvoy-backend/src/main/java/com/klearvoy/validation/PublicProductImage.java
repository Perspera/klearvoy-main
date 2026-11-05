package com.klearvoy.validation;

import com.klearvoy.util.PublicProductImageRef;
import jakarta.validation.Constraint;
import jakarta.validation.Payload;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 图片地址只允许本桶产品前缀。用在产品 {@code imagePath}/{@code imagePaths}、
 * 新闻封面、案例封面。空白与 null 表示没图，通过。
 */
@Documented
@Constraint(validatedBy = PublicProductImageValidator.class)
@Target({ElementType.FIELD, ElementType.TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface PublicProductImage {

    String message() default PublicProductImageRef.REJECT_MESSAGE;

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
