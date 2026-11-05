package com.klearvoy.validation;

import com.klearvoy.util.PublicProductImageRef;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import org.springframework.beans.factory.annotation.Value;

/**
 * 桶名和 endpoint 来自运行配置，不能写成静态正则：占位符桶名认不出本桶，
 * 这时绝对 URL 必须拒绝，相对的产品键仍然可以过。
 */
public class PublicProductImageValidator implements ConstraintValidator<PublicProductImage, String> {

    @Value("${aliyun.oss.bucket-name:}")
    private String bucketName;

    @Value("${aliyun.oss.endpoint:}")
    private String endpoint;

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return PublicProductImageRef.isAcceptedReference(value, bucketName, endpoint);
    }
}
