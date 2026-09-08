package com.klearvoy.service;

import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** OSS 清理服务：无事务上下文的删除/兜底路径与失败吞并行为。 */
@ExtendWith(MockitoExtension.class)
public class OssCleanupServiceTest {

    @Mock
    private AliOssUtil aliOssUtil;

    @Test
    @DisplayName("无活动事务时 afterCommitDelete 立即删除")
    void afterCommitDelete_withoutTransaction_deletesNow() {
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        service.afterCommitDelete("images/products/x.jpg");

        verify(aliOssUtil).delete("images/products/x.jpg");
    }

    @Test
    @DisplayName("blank 对象键为空操作")
    void afterCommitDelete_blankKey_noop() {
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        service.afterCommitDelete(null);
        service.afterCommitDelete("   ");

        verify(aliOssUtil, never()).delete(org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    @DisplayName("OSS 删除失败被吞并（不向上抛，交由对账恢复）")
    void deleteQuietly_ossFailure_swallowed() {
        doThrow(new RuntimeException("oss down")).when(aliOssUtil).delete("images/products/x.jpg");
        OssCleanupService service = new OssCleanupService(aliOssUtil);

        assertDoesNotThrow(() -> service.deleteQuietly("images/products/x.jpg"));
    }
}
