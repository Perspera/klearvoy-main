package com.klearvoy.service;

import com.klearvoy.common.VersionGuard;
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
        String slug = normalizeSlug(request.getSlug() != null ? request.getSlug() : request.getNameEn());
        if (slug != null && repository.existsBySlug(slug)) {
            throw new BusinessException("系列 URL 标识已存在：" + slug);
        }
        Series entity = new Series();
        entity.setName(request.getName());
        entity.setNameEn(blankToNull(request.getNameEn()));
        entity.setSlug(slug);
        entity.setDescription(request.getDescription() != null ? request.getDescription() : "");
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("CREATE", "SERIES", saved.getId(), saved.getName(), "创建系列：" + saved.getName());
        return saved;
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        Series entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        if (request.getName() != null) entity.setName(request.getName());
        if (request.getNameEn() != null) entity.setNameEn(blankToNull(request.getNameEn()));
        if (request.getSlug() != null) {
            // 允许显式清空 slug（传空串）→ 前台回退按 name 匹配旧链接
            String slug = normalizeSlug(request.getSlug());
            if (slug != null && repository.existsBySlugAndIdNot(slug, id)) {
                throw new BusinessException("系列 URL 标识已存在：" + slug);
            }
            entity.setSlug(slug);
        }
        if (request.getDescription() != null) entity.setDescription(request.getDescription());
        DictResponse saved = toResponse(repository.save(entity));
        logService.log("UPDATE", "SERIES", saved.getId(), saved.getName(), "更新系列：" + saved.getName());
        return saved;
    }

    /**
     * slug 归一化：小写、非字母数字折叠成单个连字符、去掉首尾连字符。
     * 纯中文名会得到 null（而不是一串连字符）——此时前台回退按 name 匹配，
     * 不会产生"看起来像 slug 实际是空壳"的值。
     */
    private static String normalizeSlug(String raw) {
        if (raw == null) return null;
        String slug = raw.trim().toLowerCase(java.util.Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        return slug.isEmpty() ? null : slug;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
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
        resp.setNameEn(entity.getNameEn());
        resp.setSlug(entity.getSlug());
        resp.setDescription(entity.getDescription());
        resp.setVersion(entity.getVersion());
        return resp;
    }
}
