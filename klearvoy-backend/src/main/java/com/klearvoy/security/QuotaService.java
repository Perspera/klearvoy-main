package com.klearvoy.security;

import com.klearvoy.exception.RateLimitException;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

/**
 * 昂贵端点的按用户配额（R-05）。
 *
 * <p><b>为什么要有这个类</b>：仓里原有的三套限流器（{@link LoginRateLimiter} /
 * {@link IpRateLimiter} / {@code PublicRateLimitFilter}）全部压在**最便宜**的端点上——登录、注册、
 * 联系表单。而真正有成本的三类操作一个配额都没有：机翻（一次 = 一次外部 LLM 调用，按 token 计费）、
 * CSV 导出（全表扫 + 多次 COUNT）、文件上传（OSS 写入）。任何 ADMIN 账号被盗、或前端出一个循环调用
 * 的 bug，损失都是真金白银且**不会自己停**。配额要跟着成本走，不跟着「匿名/登录」走。
 *
 * <p><b>为什么复用 {@link IpRateLimiter}</b>：它的实现是「任意 key → 固定窗口原子计数」，
 * 与 IP 毫无关系（{@code PublicRateLimitFilter} 只是恰好拿 URI|IP 当 key）。R-05 需要的就是这个
 * 计数本身，再写一套只会让「限流状态在进程内存里」这个既有前提（OP-138 / A-07）多一个副本。
 * 类名里的 Ip 是历史包袱，不代表 key 的形状。
 *
 * <p><b>为什么默认值是这个量级</b>：按「人工操作上限」而不是「机器能力」设。运营真的点不了
 * 20 次机翻/分钟，也不可能 1 分钟导出 4 次 CSV；上传 60 次/分留了批量传图的余量。设紧的风险是
 * 误伤（运营批量操作时被 429），设松则等于没限——这三个数字是这一对矛盾上的取值，调之前先想清楚
 * 哪一边更不能接受。
 *
 * <p><b>与单实例前提的关系</b>：计数仍在进程内存（见 OP-138 的决定）。当前单实例，限额即全局限额；
 * 一旦扩到多实例，每个实例各放行一份，实际配额会变成 N 倍。这条限制与既有三套限流器完全相同，
 * 届时一起换成共享计数即可，不需要为配额单独做一套机制。
 */
@Component
public class QuotaService {

    /** 配额窗口：一分钟。与「N 次/分钟」的对外口径一致。 */
    private static final long WINDOW_MS = TimeUnit.MINUTES.toMillis(1);

    /** 机翻：一次调用 = 一次外部 LLM 请求，按 token 计费。 */
    private static final int TRANSLATION_PER_MINUTE = 20;

    /** 导出：一次调用 = 全表扫 + 最多 10 次 COUNT（见 {@code ProductQueryService#CSV_EXPORT_MAX_ROWS}）。 */
    private static final int EXPORT_PER_MINUTE = 3;

    /** 上传：一次调用 = 一次 OSS 写入。留足批量传图的余量。 */
    private static final int UPLOAD_PER_MINUTE = 60;

    private final IpRateLimiter rateLimiter;

    public QuotaService(IpRateLimiter rateLimiter) {
        this.rateLimiter = rateLimiter;
    }

    /**
     * 机翻配额：20 次/分钟/人。超限抛 {@link RateLimitException} → 429 + {@code Retry-After}。
     *
     * <p>配额记在**用户**上而不是账号 IP 上：机翻只有 ADMIN 能触发（{@code SecurityConfig} +
     * {@code @PreAuthorize} 两层），用 IP 记会让同一个办公室的两个 ADMIN 互相拖累，
     * 而真正的风险场景是「某个账号被盗」或「某个浏览器标签在循环调用」，两者都以用户为单位。
     */
    public void checkTranslationQuota(Long userId) {
        check("translation", TRANSLATION_PER_MINUTE, userId);
    }

    /** 导出配额：3 次/分钟/人。 */
    public void checkExportQuota(Long userId) {
        check("export", EXPORT_PER_MINUTE, userId);
    }

    /**
     * 上传配额：60 次/分钟/人。
     *
     * <p>单文件上传记 1；批量上传按**实际文件数**计入（{@code fileCount}），
     * 否则一次批量请求只消耗 1 个额度，批量端点就成了绕过配额的后门。
     */
    public void checkUploadQuota(Long userId) {
        checkUploadQuota(userId, 1);
    }

    /** 批量上传配额：按本批文件个数计入。 */
    public void checkUploadQuota(Long userId, int fileCount) {
        check("upload", UPLOAD_PER_MINUTE, userId, fileCount);
    }

    /**
     * 计数并判定。三个公开方法各自把「配额名 + 限值」这一对常量固定在同一个类里——
     * 如果让调用方自己传 {@code ("export", 3)}，三个控制器各写一遍，改限值时漏改一处就会
     * 出现「同一个配额两个阈值」，而单看任一处都像是对的。
     *
     * @param quota           配额名，进计数器 key 与异常 message（后者只进日志）
     * @param limitPerMinute  窗口内允许的次数
     * @param userId          调用者 id
     */
    private void check(String quota, int limitPerMinute, Long userId) {
        check(quota, limitPerMinute, userId, 1);
    }

    /**
     * @param cost 本次请求实际消耗的额度（批量上传 = 文件个数）。余额不足时整次拒绝。
     */
    private void check(String quota, int limitPerMinute, Long userId, int cost) {
        if (userId == null) {
            // 无身份不记账。三个端点都被 hasRole('ADMIN') 挡着，能走到这里的调用方必有身份——
            // 取不到只可能发生在直接调控制器方法的单元测试里（那里没有 SecurityContext）。
            // 这里刻意不抛异常：配额是**成本控制**，不是授权；授权已经在上游判过了，
            // 让缺少身份的测试调用在配额这一层失败，只会逼着测试去搭一个假的认证上下文。
            return;
        }

        String key = "quota:" + quota + "|" + userId;
        long retryAfterSeconds = rateLimiter.allow(key, limitPerMinute, WINDOW_MS, cost);
        if (retryAfterSeconds > 0) {
            // 具体是哪个配额、多久后恢复，只有日志能看到：响应体受错误码契约约束，只能回
            // RATE_LIMITED + 一句通用的「请求过于频繁」。message 在这里的唯一用途就是进日志
            // （见 GlobalExceptionHandler 的 handleRateLimit）。
            throw new RateLimitException(
                    "「" + quota + "」配额已用尽（上限 " + limitPerMinute + " 次/分钟）", retryAfterSeconds);
        }
    }
}
