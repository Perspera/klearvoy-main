package com.klearvoy.service;

import com.klearvoy.util.AliOssUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * OSS 对象删除与数据库事务的协调器：文件/产品删除遵循“DB 先行、事务提交后再删 OSS”，
 * 上传则在事务回滚时清理已写入的对象，尽量减少悬空记录与孤儿对象。
 * 删除失败不阻断主流程（记录日志，可由对账/清理脚本兜底恢复）。
 */
@Component
public class OssCleanupService {

    private static final Logger log = LoggerFactory.getLogger(OssCleanupService.class);

    private final AliOssUtil aliOssUtil;

    public OssCleanupService(AliOssUtil aliOssUtil) {
        this.aliOssUtil = aliOssUtil;
    }

    /** 提交后删除 OSS 对象；无活动事务时立即删除（幂等，失败仅记日志）。 */
    public void afterCommitDelete(String objectKey, boolean sensitive) {
        if (blank(objectKey)) {
            return;
        }
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            bestEffortDelete(objectKey, sensitive);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                bestEffortDelete(objectKey, sensitive);
            }
        });
    }

    /** 兼容旧调用：非敏感文件。 */
    public void afterCommitDelete(String objectKey) {
        afterCommitDelete(objectKey, false);
    }

    /** 事务回滚时删除本次已上传的 OSS 对象（清理孤儿）；无活动事务时调用方负责兜底。 */
    public void afterRollbackDelete(String objectKey, boolean sensitive) {
        if (blank(objectKey) || !TransactionSynchronizationManager.isSynchronizationActive()) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != TransactionSynchronization.STATUS_COMMITTED) {
                    bestEffortDelete(objectKey, sensitive);
                }
            }
        });
    }

    /** 兼容旧调用：非敏感文件。 */
    public void afterRollbackDelete(String objectKey) {
        afterRollbackDelete(objectKey, false);
    }

    /** 静默删除（幂等，失败仅记日志）；供非事务上下文在失败路径兜底调用。 */
    public void deleteQuietly(String objectKey, boolean sensitive) {
        bestEffortDelete(objectKey, sensitive);
    }

    /** 兼容旧调用：非敏感文件。 */
    public void deleteQuietly(String objectKey) {
        deleteQuietly(objectKey, false);
    }

    private void bestEffortDelete(String objectKey, boolean sensitive) {
        try {
            // 敏感标记必须传下去：私有桶里的对象若按公共桶删，会"删成功"但真身仍在
            aliOssUtil.delete(objectKey, sensitive);
        } catch (Exception e) {
            log.warn("OSS 对象删除失败（可交由对账脚本处理）: {} - {}", objectKey, e.getMessage());
        }
    }

    private boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
