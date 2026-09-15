package com.klearvoy.exception;

/**
 * 乐观锁冲突（OP-49 遗留）。
 *
 * <p>触发场景：后台两人同时打开同一条记录编辑，后者提交时表单里的版本号已经不是库里
 * 的最新值。此时**必须失败**——服务端是"先查后改"，直接放行会让后提交者静默覆盖前者的
 * 全部改动，而两边界面上都显示"保存成功"。
 *
 * <p>之所以单独成类而不是复用 {@link BusinessException}：这条需要映射成 **409**，
 * 前端据此提示"内容已被他人修改，请刷新后重试"，与 400 的参数错误是两种处置方式。
 */
public class OptimisticLockConflictException extends RuntimeException {

    public OptimisticLockConflictException() {
        super("CONFLICT");
    }

    public OptimisticLockConflictException(String message) {
        super(message);
    }
}
