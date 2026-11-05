package com.klearvoy.service;

import com.klearvoy.common.RegistrationReview;
import org.springframework.stereotype.Component;

/**
 * 读取 {@code registration_approval}。
 *
 * <p>只有去掉两端空白后、忽略大小写等于 {@code false} 才关闭审核。
 * {@code true}、空值，以及 {@code yes}/{@code 1}/{@code on} 等无法识别的取值都保持开启。
 * 不能用 {@link Boolean#parseBoolean(String)}：它把除 {@code true} 以外的一切都当成 false，
 * 脏数据会让新用户直接 {@code enabled=true}。
 *
 * <p>默认值 {@code "true"} 必须与设置表种子一致。行被删掉时 {@code getValue} 回落这里；
 * 若回落成 {@code false}，待审核用户会被静默放行。空串按同样的严口径处理：
 * {@code getValue} 只在行不存在时回落默认值，行存在但值为空白时会原样透出。
 */
@Component
public class RegistrationReviewPolicy implements RegistrationReview {

    public static final String KEY = "registration_approval";
    public static final String DEFAULT = "true";

    private final SystemSettingService systemSettingService;

    public RegistrationReviewPolicy(SystemSettingService systemSettingService) {
        this.systemSettingService = systemSettingService;
    }

    @Override
    public boolean pendingReview() {
        return isRequired(systemSettingService.getValue(KEY, DEFAULT));
    }

    /**
     * @param raw {@code getValue} 的返回值；{@code null} 与空白都按需审核
     */
    public static boolean isRequired(String raw) {
        if (raw == null || raw.isBlank()) {
            return Boolean.parseBoolean(DEFAULT);
        }
        return !"false".equalsIgnoreCase(raw.trim());
    }
}
