package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class OperationLogResponse {

    private Long id;
    private Long operatorId;
    private String operatorName;
    private String action;
    private String targetType;
    private Long targetId;
    private String targetName;
    private String detail;
    private String ip;
    private LocalDateTime createdAt;

    public static OperationLogResponse fromEntity(com.klearvoy.entity.OperationLog log) {
        OperationLogResponse r = new OperationLogResponse();
        r.setId(log.getId());
        r.setOperatorId(log.getOperatorId());
        r.setOperatorName(log.getOperatorName());
        r.setAction(log.getAction());
        r.setTargetType(log.getTargetType());
        r.setTargetId(log.getTargetId());
        r.setTargetName(log.getTargetName());
        r.setDetail(log.getDetail());
        r.setIp(log.getIp());
        r.setCreatedAt(log.getCreatedAt());
        return r;
    }
}
