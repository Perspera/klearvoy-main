package com.klearvoy.config;

import com.klearvoy.repository.FileRepository;
import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.env.MockEnvironment;

import static org.mockito.Mockito.verifyNoInteractions;

/** 对账运行器：未显式开启时不得有任何扫描副作用。 */
@ExtendWith(MockitoExtension.class)
public class OssReconciliationRunnerTest {

    @Mock
    private FileRepository fileRepository;

    @Mock
    private AliOssUtil aliOssUtil;

    @Test
    @DisplayName("未设置 OSS_RECONCILE → 跳过，不触碰仓库与 OSS")
    void run_withoutFlag_skips() throws Exception {
        MockEnvironment env = new MockEnvironment();
        OssReconciliationRunner runner = new OssReconciliationRunner(fileRepository, aliOssUtil, env);

        runner.run();

        verifyNoInteractions(fileRepository, aliOssUtil);
    }
}
