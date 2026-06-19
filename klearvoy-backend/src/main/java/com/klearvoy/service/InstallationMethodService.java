package com.klearvoy.service;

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

    public InstallationMethodService(InstallationMethodRepository repository) {
        this.repository = repository;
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
        return toResponse(repository.save(entity));
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        InstallationMethod entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
        if (request.getCode() != null) entity.setCode(request.getCode());
        if (request.getName() != null) entity.setName(request.getName());
        return toResponse(repository.save(entity));
    }

    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("安装方式", "id", id);
        }
        repository.deleteById(id);
    }

    private DictResponse toResponse(InstallationMethod entity) {
        DictResponse resp = new DictResponse();
        resp.setId(entity.getId());
        resp.setCode(entity.getCode());
        resp.setName(entity.getName());
        return resp;
    }
}
