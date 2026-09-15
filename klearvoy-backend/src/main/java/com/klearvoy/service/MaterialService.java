package com.klearvoy.service;

import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.MaterialRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class MaterialService {

    private final MaterialRepository repository;
    private final OperationLogService logService;

    public MaterialService(MaterialRepository repository, OperationLogService logService) {
        this.repository = repository;
        this.logService = logService;
    }

    public List<DictResponse> getAll() {
        return repository.findAll().stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    public DictResponse getById(Long id) {
        Material entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("材质", "id", id));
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
        Material entity = new Material();
        entity.setCode(request.getCode());
        entity.setName(request.getName());
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("CREATE", "MATERIAL", saved.getId(), saved.getName(), "创建材质：" + saved.getName());
        return saved;
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        Material entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("材质", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        if (request.getCode() != null) entity.setCode(request.getCode());
        if (request.getName() != null) entity.setName(request.getName());
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("UPDATE", "MATERIAL", saved.getId(), saved.getName(), "更新材质：" + saved.getName());
        return saved;
    }

    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("材质", "id", id);
        }
        repository.deleteById(id);
        logService.log("DELETE", "MATERIAL", id, null, "删除材质 (ID: " + id + ")");
    }

    private DictResponse toResponse(Material entity) {
        DictResponse resp = new DictResponse();
        resp.setId(entity.getId());
        resp.setCode(entity.getCode());
        resp.setName(entity.getName());
        resp.setVersion(entity.getVersion());
        return resp;
    }
}
