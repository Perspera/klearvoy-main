package com.klearvoy.security;

import com.klearvoy.exception.RateLimitException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 昂贵端点的按用户配额（R-05）。
 *
 * <p>这里刻意用**真的** {@link IpRateLimiter} 而不是 mock：配额的语义完全落在计数器的边界行为上
 * （第 N 次放行、第 N+1 次拒绝），把计数器换成 mock 等于把要验证的东西替换成一句 when(...)。
 * 计数器的并发正确性由 {@code IpRateLimiterTest} 负责，本类只管「配额怎么用它」。
 */
class QuotaServiceTest {

    private static QuotaService service() {
        return new QuotaService(new IpRateLimiter());
    }

    @Test
    @DisplayName("机翻配额 20 次/分：前 20 次放行，第 21 次拒绝并给出等待秒数")
    void translationQuota_allows20ThenBlocks() {
        QuotaService service = service();

        for (int i = 0; i < 20; i++) {
            service.checkTranslationQuota(1L);
        }

        RateLimitException ex = assertThrows(RateLimitException.class,
                () -> service.checkTranslationQuota(1L));
        assertTrue(ex.getRetryAfterSeconds() > 0, "必须给出 Retry-After，否则客户端只能瞎猜");
        assertTrue(ex.getMessage().contains("translation"),
                "异常 message 要能认出是哪个配额——它只进日志，是 429 的唯一解释出口");
        assertTrue(ex.getMessage().contains("20"), "上限值也应出现在日志里：" + ex.getMessage());
    }

    @Test
    @DisplayName("导出配额 3 次/分：阈值比机翻紧一个数量级")
    void exportQuota_allows3ThenBlocks() {
        QuotaService service = service();

        for (int i = 0; i < 3; i++) {
            service.checkExportQuota(1L);
        }

        assertThrows(RateLimitException.class, () -> service.checkExportQuota(1L));
    }

    @Test
    @DisplayName("上传配额 60 次/分：留足批量传图的余量")
    void uploadQuota_allows60ThenBlocks() {
        QuotaService service = service();

        for (int i = 0; i < 60; i++) {
            service.checkUploadQuota(1L);
        }

        assertThrows(RateLimitException.class, () -> service.checkUploadQuota(1L));
    }

    @Test
    @DisplayName("批量上传按实际文件数计入配额：3 次 20 文件即用尽 60 的上限")
    void uploadQuota_batchCountsByFileCount() {
        QuotaService service = service();

        for (int i = 0; i < 3; i++) {
            service.checkUploadQuota(1L, 20);
        }

        assertThrows(RateLimitException.class, () -> service.checkUploadQuota(1L, 1));
    }

    @Test
    @DisplayName("余额不足时整次拒绝且不计数：不会把被拒的批量请求拆成半个额度")
    void uploadQuota_insufficientRemainderRejectsWholeBatch() {
        QuotaService service = service();

        service.checkUploadQuota(1L, 50);
        assertThrows(RateLimitException.class, () -> service.checkUploadQuota(1L, 20));
        // 被拒的那次不计数，剩余 10 个额度仍应可用
        assertDoesNotThrow(() -> service.checkUploadQuota(1L, 10));
    }

    @Test
    @DisplayName("配额按用户隔离：一个人用尽不影响另一个人")
    void quotasArePerUser() {
        QuotaService service = service();

        for (int i = 0; i < 20; i++) {
            service.checkTranslationQuota(1L);
        }
        assertThrows(RateLimitException.class, () -> service.checkTranslationQuota(1L));

        assertDoesNotThrow(() -> service.checkTranslationQuota(2L),
                "另一个管理员不该被拖累——这正是按用户而不是按 IP 记账的理由");
    }

    @Test
    @DisplayName("三种配额互不干扰：导出用尽不影响机翻")
    void quotasAreIndependentPerKind() {
        QuotaService service = service();

        for (int i = 0; i < 3; i++) {
            service.checkExportQuota(1L);
        }
        assertThrows(RateLimitException.class, () -> service.checkExportQuota(1L));

        // 若三条配额共用一个桶（key 里漏了配额名），这里会立刻红。
        assertDoesNotThrow(() -> service.checkTranslationQuota(1L));
        assertDoesNotThrow(() -> service.checkUploadQuota(1L));
    }

    @Test
    @DisplayName("调用者 id 为 null 时放行且不计数：配额不是授权，不在这里制造第二条身份要求")
    void nullUserId_passesThroughWithoutCounting() {
        QuotaService service = service();

        // 导出配额只有 3 次/分。若 null 被当成某个「匿名桶」的 key，第 4 次就会抛。
        for (int i = 0; i < 100; i++) {
            assertDoesNotThrow(() -> service.checkExportQuota(null));
        }
    }

    @Test
    @DisplayName("超限后继续调用仍然是 429（不会因为被拒绝就重置窗口）")
    void repeatedCallsAfterLimit_stayBlocked() {
        QuotaService service = service();

        for (int i = 0; i < 3; i++) {
            service.checkExportQuota(1L);
        }

        // IpRateLimiter 在超限时不 count++，所以窗口不会被「被拒的请求」不断续命，
        // 但也不会因为一次拒绝就提前恢复。
        for (int i = 0; i < 5; i++) {
            RateLimitException ex = assertThrows(RateLimitException.class,
                    () -> service.checkExportQuota(1L));
            assertTrue(ex.getRetryAfterSeconds() > 0);
        }
    }
}
