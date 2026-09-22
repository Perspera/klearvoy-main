package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.response.OperationLogResponse;
import com.klearvoy.entity.OperationLog;
import com.klearvoy.repository.OperationLogRepository;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Slf4j
@Service
public class OperationLogService {

    private final OperationLogRepository repository;

    public OperationLogService(OperationLogRepository repository) {
        this.repository = repository;
    }

    /**
     * 尽力而为的审计日志：REQUIRES_NEW 独立事务 + 内部吞异常，
     * 保证日志写入失败不会回滚/阻断注册、产品增删改等主业务流程。
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void log(String action, String targetType, Long targetId, String targetName, String detail) {
        try {
            OperationLog log = new OperationLog();
            log.setAction(action);
            log.setTargetType(targetType);
            log.setTargetId(targetId);
            log.setTargetName(targetName);
            log.setDetail(detail);

            // 从 SecurityContext 获取当前用户
            try {
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth != null && auth.getPrincipal() instanceof com.klearvoy.entity.User user) {
                    log.setOperatorId(user.getId());
                    log.setOperatorName(user.getName());
                }
            } catch (Exception ignored) {}

            // 获取客户端 IP
            try {
                ServletRequestAttributes attrs = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
                if (attrs != null) {
                    HttpServletRequest request = attrs.getRequest();
                    // 优先取反向代理（Nginx）强制覆盖的 X-Real-IP，避免审计 IP 被伪造
                    String ip = request.getHeader("X-Real-IP");
                    if (ip == null || ip.isBlank()) ip = request.getHeader("X-Forwarded-For");
                    if (ip == null || ip.isBlank()) ip = request.getRemoteAddr();
                    log.setIp(ip);
                }
            } catch (Exception ignored) {}

            repository.save(log);
        } catch (Exception e) {
            log.warn("审计日志写入失败（不影响主流程）: {}", e.getMessage(), e);
        }
    }

    public Page<OperationLogResponse> getLogs(String action, String targetType, int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        Page<OperationLog> logs;
        if ((action == null || action.isBlank()) && (targetType == null || targetType.isBlank())) {
            logs = repository.findAll(pageable);
        } else {
            logs = repository.findByFilters(
                    (action == null || action.isBlank()) ? null : action,
                    (targetType == null || targetType.isBlank()) ? null : targetType,
                    pageable);
        }
        return logs.map(OperationLogResponse::fromEntity);
    }
}
