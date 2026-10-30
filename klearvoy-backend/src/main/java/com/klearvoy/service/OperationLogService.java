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
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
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

    /**
     * **在业务事务提交后**才写审计日志。
     *
     * <p><b>为什么需要它</b>：{@link #log} 是 {@code REQUIRES_NEW}，在主事务内部调用时它会
     * 立刻独立提交。若主事务随后回滚（外键冲突、乐观锁失败、任何异常），审计表里就留下
     * 一条「已删除产品 #123」而产品还在——审计记录与真实状态不一致，事后无法作为证据。
     * 注册到 {@code afterCommit} 之后，日志只会在事务真正提交时写，回滚则什么都不留。
     *
     * <p><b>代价（必须知情）</b>：日志写入失败不再有任何补救，且调用方此时已拿到成功响应。
     * 故 {@link #log} 内部的 {@code catch} 必须配 {@code log.error} 告警，不能只 warn。
     *
     * <p>无事务上下文时（定时任务、非事务服务方法）直接同步写——此时本来就没有"回滚"可言。
     */
    public void logAfterCommit(String action, String targetType, Long targetId,
                               String targetName, String detail) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            log(action, targetType, targetId, targetName, detail);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                log(action, targetType, targetId, targetName, detail);
            }
        });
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
