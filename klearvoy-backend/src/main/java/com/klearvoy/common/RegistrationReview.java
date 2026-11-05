package com.klearvoy.common;

/**
 * 当前「注册需审核」开关。
 *
 * <p>公开注册的新建与撞邮箱必须回同一个值，调用方不能靠它判断邮箱是否已存在。
 * 放在 {@code common}：服务层和全局异常处理器都要读，而 {@code exception} 不依赖 {@code service}。
 */
@FunctionalInterface
public interface RegistrationReview {

    /** {@code true} 表示此刻新用户要等管理员启用。 */
    boolean pendingReview();
}
