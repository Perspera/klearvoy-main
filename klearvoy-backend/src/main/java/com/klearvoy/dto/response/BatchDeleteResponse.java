package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * 批量删除结果：本次实际软删除的条数，以及请求里不存在（或已被物理清除）的 id。
 *
 * <p>此前批量删除返回 {@code void}，不存在的 id 静默跳过——调用方无法区分
 * 「这条本来就不存在」和「这条因为别的原因没删掉」。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class BatchDeleteResponse {

    private Integer deletedCount;
    private List<Long> missingIds;
}
