package com.klearvoy.common;

import java.util.Locale;

/**
 * 管理端用户列表的审核状态。
 *
 * <p>用户表没有单独的 status 枚举：待审核就是 {@code enabled} 为 false（以及来路不清的 NULL），
 * 已启用就是 {@code enabled = true}。查询参数只允许落到这三档，未知值由调用方拒绝，
 * 不能当成「没传」把全表交出去。
 */
public enum UserListStatus {
    ALL,
    PENDING,
    ENABLED;

    /**
     * @return 空白（没传）视为 {@link #ALL}；无法识别时返回 {@code null}，由调用方改成 400
     */
    public static UserListStatus fromQuery(String raw) {
        if (raw == null || raw.isBlank()) {
            return ALL;
        }
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "all" -> ALL;
            case "pending" -> PENDING;
            case "enabled" -> ENABLED;
            default -> null;
        };
    }

    /** 传给仓储 JPQL 的字面量，与 {@link #fromQuery} 的归一结果一致。 */
    public String queryValue() {
        return name().toLowerCase(Locale.ROOT);
    }
}
