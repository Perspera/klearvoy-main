package com.klearvoy.service;

import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.InstallationMethodRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class InstallationMethodService {

    private final InstallationMethodRepository repository;
    private final OperationLogService logService;

    public InstallationMethodService(InstallationMethodRepository repository, OperationLogService logService) {
        this.repository = repository;
        this.logService = logService;
    }

    public List<DictResponse> getAll() {
        return repository.findAll().stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    public DictResponse getById(Long id) {
        InstallationMethod entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
        return toResponse(entity);
    }

    public DictResponse create(DictCreateRequest request) {
        if (request.getCode() == null || request.getCode().isBlank()) {
            throw new BusinessException("编码不能为空");
        }
        if (request.getName() == null || request.getName().isBlank()) {
            throw new BusinessException("名称不能为空");
        }
        if (repository.existsByCode(request.getCode())) {
            throw new BusinessException("编码已存在");
        }
        InstallationMethod entity = new InstallationMethod();
        entity.setCode(request.getCode());
        entity.setName(request.getName());
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("CREATE", "INSTALL_METHOD", saved.getId(), saved.getName(), "创建安装方式：" + saved.getName());
        return saved;
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        InstallationMethod entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        if (request.getCode() != null) entity.setCode(request.getCode());
        if (request.getName() != null) entity.setName(request.getName());
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("UPDATE", "INSTALL_METHOD", saved.getId(), saved.getName(), "更新安装方式：" + saved.getName());
        return saved;
    }

    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("安装方式", "id", id);
        }
        repository.deleteById(id);
        logService.log("DELETE", "INSTALL_METHOD", id, null, "删除安装方式 (ID: " + id + ")");
    }

    private DictResponse toResponse(InstallationMethod entity) {
        DictResponse resp = new DictResponse();
        resp.setId(entity.getId());
        resp.setCode(entity.getCode());
        resp.setName(entity.getName());
        resp.setVersion(entity.getVersion());
        return resp;
    }
}
