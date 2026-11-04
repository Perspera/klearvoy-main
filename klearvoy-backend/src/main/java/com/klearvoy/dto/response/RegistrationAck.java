package com.klearvoy.dto.response;

/**
 * 公开注册的统一受理体。
 *
 * <p>新建用户、邮箱已经存在、以及并发撞上 {@code users.email} 唯一键，对外都回这一份。
 * 不带用户主键、邮箱、姓名、联系方式和真实的 {@code enabled}：这些字段一旦随「是否新建」
 * 变化，调用方就能判断邮箱有没有注册。{@code enabled=false} 与 {@code role=USER} 是
 * 「待审核成功」的固定遮罩，不代表库里那一行真的未启用——审核关闭时新用户仍会
 * {@code enabled=true} 落库，只是响应里不说。
 *
 * <p>放在 {@code dto.response} 而不是 {@code service}：全局异常处理器在唯一键漏网时也要
 * 拼出同一份响应，而 {@code exception} 不能依赖 {@code service}。
 */
public final class RegistrationAck {

    /** 与历史上「注册成功」文案保持一字不差，已存在邮箱也回这一句。 */
    public static final String MESSAGE = "注册成功";

    private RegistrationAck() {
    }

    public static UserResponse user() {
        UserResponse resp = new UserResponse();
        resp.setRole("USER");
        resp.setEnabled(false);
        return resp;
    }
}
