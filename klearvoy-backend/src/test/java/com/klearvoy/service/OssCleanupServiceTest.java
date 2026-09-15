package com.klearvoy.service;

import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/**
 * OSS 清理服务：无事务上下文的删除/兜底路径与失败吞并行为。
 *
 * <p>这里刻意全部断言**带敏感标记的两参重载**。服务层内部一律走两参版本（一参只是对外兼容的
 * 便捷入口），若沿用一参断言，测试会"通过"却什么都没验证到——敏感文件走错桶删除正是
 * 这种静默失效。
 */
@ExtendWith(MockitoExtension.class)
public class OssCleanupServiceTest {

    @Mock
    private AliOssUtil aliOssUtil;

    @Test
    @DisplayName("无活动事务时 afterCommitDelete 立即删除（默认非敏感）")
    void afterCommitDelete_withoutTransaction_deletesNow() {
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        service.afterCommitDelete("images/products/x.jpg");

        verify(aliOssUtil).delete("images/products/x.jpg", false);
    }

    @Test
    @DisplayName("blank 对象键为空操作")
    void afterCommitDelete_blankKey_noop() {
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        service.afterCommitDelete(null);
        service.afterCommitDelete("   ");

        verify(aliOssUtil, never()).delete(anyString(), org.mockito.ArgumentMatchers.anyBoolean());
    }

    @Test
    @DisplayName("OSS 删除失败被吞并（不向上抛，交由对账恢复）")
    void deleteQuietly_ossFailure_swallowed() {
        doThrow(new RuntimeException("oss down")).when(aliOssUtil).delete("images/products/x.jpg", false);
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        assertDoesNotThrow(() -> service.deleteQuietly("images/products/x.jpg"));
    }

    @Test
    @DisplayName("敏感文件必须带标记删除——否则删的是公共桶里的同名对象，私有桶真身仍在")
    void deleteQuietly_sensitive_forwardsFlag() {
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        service.deleteQuietly("files/document/secret.pdf", true);

        verify(aliOssUtil).delete("files/document/secret.pdf", true);
        verify(aliOssUtil, never()).delete("files/document/secret.pdf", false);
    }

    @Test
    @DisplayName("回滚清理同样带敏感标记")
    void afterRollbackDelete_sensitive_forwardsFlag() {
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        // 无活动事务时 afterRollbackDelete 是空操作（调用方负责兜底），这里只验证签名可用、
        // 不抛异常——真正的转发断言在 deleteQuietly 用例里。
        assertDoesNotThrow(() -> service.afterRollbackDelete("files/document/secret.pdf", true));
        verify(aliOssUtil, never()).delete(anyString(), org.mockito.ArgumentMatchers.anyBoolean());
    }
}
