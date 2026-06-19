package com.klearvoy.service;

import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.SeriesRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class SeriesService {

    private final SeriesRepository repository;
    private final OperationLogService logService;

    public SeriesService(SeriesRepository repository, OperationLogService logService) {
        this.repository = repository;
        this.logService = logService;
    }

    public List<DictResponse> getAll() {
        return repository.findAll().stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    public DictResponse getById(Long id) {
        Series entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", id));
        return toResponse(entity);
    }

    public DictResponse create(DictCreateRequest request) {
        if (request.getName() == null || request.getName().isBlank()) {
            throw new BusinessException("系列名称不能为空");
        }
        if (repository.existsByName(request.getName())) {
            throw new BusinessException("系列名称已存在");
        }
        Series entity = new Series();
        entity.setName(request.getName());
        entity.setDescription(request.getDescription() != null ? request.getDescription() : "");
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("CREATE", "SERIES", saved.getId(), saved.getName(), "创建系列：" + saved.getName());
        return saved;
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        Series entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", id));
        if (request.getName() != null) entity.setName(request.getName());
        if (request.getDescription() != null) entity.setDescription(request.getDescription());
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("UPDATE", "SERIES", saved.getId(), saved.getName(), "更新系列：" + saved.getName());
        return saved;
    }

    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("系列", "id", id);
        }
        repository.deleteById(id);
        logService.log("DELETE", "SERIES", id, null, "删除系列 (ID: " + id + ")");
    }

    private DictResponse toResponse(Series entity) {
        DictResponse resp = new DictResponse();
        resp.setId(entity.getId());
        resp.setName(entity.getName());
        resp.setDescription(entity.getDescription());
        return resp;
    }
}
