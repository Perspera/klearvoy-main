package com.klearvoy.common;

import com.klearvoy.exception.OptimisticLockConflictException;

/**
 * 客户端版本号比对（OP-49 遗留）。
 *
 * <p>为什么需要服务端显式比对，而不是只依赖 Hibernate 的 {@code @Version}：本项目的更新
 * 路径都是"findById → 改字段 → save"，事务内读到的版本永远是最新的，因此 {@code @Version}
 * 只能挡住"两个事务在同一毫秒窗口交错"，挡不住真正的场景——**两人各自打开表单，后提交者
 * 拿着过期的表单覆盖前者的全部改动**。要挡住它，只能把"我读到的版本"从客户端带回来。
 *
 * <p>版本号**必填**（缺失即 {@link ErrorCode#VERSION_REQUIRED}）：可选会让"忘了传"的调用
 * 静默退化成"没有并发保护"，那正是这条优化要消灭的东西。
 */
public final class VersionGuard {

    private VersionGuard() {
    }

    /**
     * 校验客户端持有的版本号与库中当前版本一致。
     *
     * @param clientVersion  请求体里回传的版本号
     * @param currentVersion 库中当前版本号
     */
    public static void requireMatch(Long clientVersion, Long currentVersion) {
        if (clientVersion == null) {
            throw new OptimisticLockConflictException(ErrorCode.VERSION_REQUIRED.getCode());
        }
        if (!clientVersion.equals(currentVersion)) {
            throw new OptimisticLockConflictException(ErrorCode.CONFLICT.getCode());
        }
    }
}
