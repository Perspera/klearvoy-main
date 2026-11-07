package com.klearvoy.service.mail;

import com.klearvoy.entity.User;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;

/**
 * 审核信的主题、正文和幂等键。纯函数，方便单测钉住「口令不得出现在信里」。
 *
 * <p>给用户的两封信中英并列：站点默认语言是英文，后台和审计是中文。
 * 给管理员的待审信只写中文，收件人是后台管理员。
 *
 * <p>驳回没有单独的动作，也没有拒绝原因字段（评审方案：驳回 == 禁用）。
 * 因此「拒绝」就是一次真实的启用 → 停用，信里只说账号已停用。
 */
final class ReviewMailMessages {

    private ReviewMailMessages() {
    }

    static String dedupeHash(String logicalKey) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(logicalKey.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 不可用", e);
        }
    }

    static String pendingReviewKey(long userId, String recipient) {
        return dedupeHash("pending-review|" + userId + "|" + normalize(recipient));
    }

    static String statusKey(long userId, boolean enabled, String transitionId) {
        return dedupeHash((enabled ? "account-enabled|" : "account-disabled|") + userId + "|" + transitionId);
    }

    static String pendingReviewSubject(User user) {
        return clip("[Klearvoy] 新用户待审核：" + blank(user.getName(), "（未填姓名）"));
    }

    static String pendingReviewBody(User user) {
        return """
                有新用户注册，正在等待审核。

                姓名：%s
                邮箱：%s
                公司：%s
                国家/地区：%s

                请到后台「用户管理」处理。启用后对方会收到一封确认信；保持停用则对方无法登录。
                本邮件由系统发出，请勿直接回复。
                """.formatted(
                blank(user.getName(), "（未填）"),
                blank(user.getEmail(), "（未填）"),
                blank(user.getCompany(), "（未填）"),
                blank(user.getCountry(), "（未填）"));
    }

    static String enabledSubject() {
        return "[Klearvoy] Your account is approved / 账号已通过审核";
    }

    static String enabledBody(User user) {
        String name = blank(user.getName(), "there");
        return """
                %s，您好：

                您的 Klearvoy 账号已通过审核，现在可以使用注册邮箱登录。

                Hello %s,

                Your Klearvoy account has been approved. You can sign in with the email address you registered.

                — Klearvoy
                """.formatted(name, name);
    }

    static String disabledSubject() {
        return "[Klearvoy] Your account is disabled / 账号已停用";
    }

    static String disabledBody(User user) {
        String name = blank(user.getName(), "there");
        return """
                %s，您好：

                您的 Klearvoy 账号当前已停用，暂时无法登录。如有疑问请联系为您开通账号的对接人。

                Hello %s,

                Your Klearvoy account is now disabled and cannot be used to sign in. If you have questions, contact the person who invited you.

                — Klearvoy
                """.formatted(name, name);
    }

    private static String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    private static String blank(String value, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return value.trim();
    }

    private static String clip(String subject) {
        if (subject.length() <= 255) {
            return subject;
        }
        return subject.substring(0, 255);
    }
}
