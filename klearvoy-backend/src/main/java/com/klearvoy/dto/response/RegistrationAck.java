package com.klearvoy.dto.response;

import jakarta.servlet.http.HttpServletRequest;

/**
 * 公开注册的统一受理体。
 *
 * <p>新建用户、邮箱已经存在、以及并发撞上 {@code users.email} 唯一键，对外都回这一份。
 * 不带用户主键、邮箱、姓名、联系方式和真实的 {@code enabled}：这些字段一旦随「是否新建」
 * 变化，调用方就能判断邮箱有没有注册。{@code enabled=false} 与 {@code role=USER} 是固定遮罩，
 * 不代表库里那一行真的未启用——审核关闭时新用户仍会 {@code enabled=true} 落库，响应里的
 * {@code enabled} 不说这件事。
 *
 * <p>{@code pendingReview} 只反映<b>当时的注册审核开关</b>，两种邮箱路径回同一个值。
 * 它不是某一行用户的启用状态：已存在且已被管理员启用的邮箱，在开关开启时仍然是
 * {@code pendingReview=true}。开关在请求处理中途被改掉时，以本请求一开始盖上的快照为准，
 * 避免服务层和漏网的唯一键处理器各读一次、拼出两份不一样的受理体。
 *
 * <p>放在 {@code dto.response} 而不是 {@code service}：全局异常处理器在唯一键漏网时也要
 * 拼出同一份响应，而 {@code exception} 不能依赖 {@code service}。
 */
public final class RegistrationAck {

    /** 与历史上「注册成功」文案保持一字不差，已存在邮箱也回这一句。 */
    public static final String MESSAGE = "注册成功";

    /**
     * 本请求已经决定的审核开关。服务层在查重之前写入，唯一键漏到异常处理器时读它，
     * 保证和正常返回的受理体是同一次读取。
     */
    public static final String PENDING_REVIEW_REQUEST_ATTR = "com.klearvoy.registration.pendingReview";

    private RegistrationAck() {
    }

    public static UserResponse user(boolean pendingReview) {
        UserResponse resp = new UserResponse();
        resp.setRole("USER");
        resp.setEnabled(false);
        resp.setPendingReview(pendingReview);
        return resp;
    }

    /**
     * 同一请求里服务层盖过的开关优先；没有快照时用调用方现查的值；再否则按需审核。
     */
    public static boolean pendingReview(HttpServletRequest request, Boolean lookedUp) {
        if (request != null) {
            Object stamped = request.getAttribute(PENDING_REVIEW_REQUEST_ATTR);
            if (stamped instanceof Boolean pending) {
                return pending;
            }
        }
        return lookedUp != null ? lookedUp : true;
    }
}
