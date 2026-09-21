package com.klearvoy.exception;

/**
 * 同一实体的机翻生成任务已在途（per-entity 在途锁冲突）。
 *
 * <p>映射成 **409**（{@code TRANSLATION_IN_PROGRESS}）：并发对同一实体点"自动翻译"会
 * 重复调用上游模型（烧钱）并互相覆盖草稿。前端据此提示"正在生成中，请稍候"。
 *
 * <p>与 {@link OptimisticLockConflictException} 分开：那条是"数据版本落后"（编辑冲突），
 * 这条是"同一条机翻任务并发"（幂等保护），语义与前端文案都不同。
 */
public class TranslationInProgressException extends RuntimeException {

    public TranslationInProgressException(String message) {
        super(message);
    }
}
