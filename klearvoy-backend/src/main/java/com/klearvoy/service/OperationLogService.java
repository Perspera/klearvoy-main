package com.klearvoy.service;

import com.klearvoy.dto.response.OperationLogResponse;
import com.klearvoy.entity.OperationLog;
import com.klearvoy.repository.OperationLogRepository;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Service
public class OperationLogService {

    private final OperationLogRepository repository;

    public OperationLogService(OperationLogRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public void log(String action, String targetType, Long targetId, String targetName, String detail) {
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
                String ip = request.getHeader("X-Forwarded-For");
                if (ip == null || ip.isBlank()) ip = request.getHeader("X-Real-IP");
                if (ip == null || ip.isBlank()) ip = request.getRemoteAddr();
                log.setIp(ip);
            }
        } catch (Exception ignored) {}

        repository.save(log);
    }

    public Page<OperationLogResponse> getLogs(String action, String targetType, int page, int size) {
        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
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
