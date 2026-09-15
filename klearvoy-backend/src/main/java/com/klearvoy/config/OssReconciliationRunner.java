package com.klearvoy.config;

import com.klearvoy.entity.FileRecord;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.util.AliOssUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * OSS 对账运行器：设置环境变量 {@code OSS_RECONCILE=true} 后在启动时扫描 files 表，
 * 找出「DB 有记录但 OSS 对象缺失」的悬空记录并汇总告警（幂等，只读）。
 * 供删除顺序变更后的人工巡检使用；对象成孤儿（OSS 有而 DB 无）的一侧需 bucket 侧 list 比对。
 */
@Component
public class OssReconciliationRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(OssReconciliationRunner.class);

    private static final int SAMPLE_LIMIT = 20;

    private final FileRepository fileRepository;
    private final AliOssUtil aliOssUtil;
    private final Environment environment;

    public OssReconciliationRunner(FileRepository fileRepository, AliOssUtil aliOssUtil, Environment environment) {
        this.fileRepository = fileRepository;
        this.aliOssUtil = aliOssUtil;
        this.environment = environment;
    }

    @Override
    public void run(String... args) {
        if (!"true".equalsIgnoreCase(environment.getProperty("OSS_RECONCILE"))) {
            return;
        }
        if (!aliOssUtil.isConfigured()) {
            log.warn("OSS_RECONCILE=true 但 OSS 未配置，跳过对账");
            return;
        }

        List<FileRecord> all = fileRepository.findAll();
        int missing = 0;
        List<String> samples = new ArrayList<>();
        for (FileRecord record : all) {
            String filePath = record.getFilePath();
            // 敏感文件在私有 bucket：不带标记去公共桶查会一律"查不到"，把全部敏感文件误报成缺失
            boolean sensitive = Boolean.TRUE.equals(record.getSensitive());
            try {
                if (filePath != null && !aliOssUtil.exists(filePath, sensitive)) {
                    missing++;
                    if (samples.size() < SAMPLE_LIMIT) {
                        samples.add(filePath + (sensitive ? " (私有)" : ""));
                    }
                }
            } catch (Exception e) {
                missing++;
                if (samples.size() < SAMPLE_LIMIT) {
                    samples.add(filePath + " (检查失败: " + e.getMessage() + ")");
                }
            }
        }

        log.info("OSS 对账完成：files 记录 {} 条，其中 OSS 对象缺失 {} 个", all.size(), missing);
        if (missing > 0) {
            log.warn("缺失对象示例（前 {} 个）：{}", samples.size(), samples);
        }
    }
}
