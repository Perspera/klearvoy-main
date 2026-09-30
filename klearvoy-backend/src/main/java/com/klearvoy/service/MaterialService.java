package com.klearvoy.service;

import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.MaterialTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.MaterialTranslationRepository;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class MaterialService {

    private final MaterialRepository repository;
    private final MaterialTranslationRepository translationRepository;
    private final OperationLogService logService;

    public MaterialService(MaterialRepository repository,
                           MaterialTranslationRepository translationRepository,
                           OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.logService = logService;
    }

    public List<DictResponse> getAll() {
        List<Material> all = repository.findAll();
        Map<Long, Map<String, DictTranslationResponse>> translations = loadTranslations(all);
        return all.stream()
                .map(m -> toResponse(m, translations.getOrDefault(m.getId(), Collections.emptyMap())))
                .collect(Collectors.toList());
    }

    public DictResponse getById(Long id) {
        Material entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("材质", "id", id));
        return toResponse(entity, translationsOf(entity));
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
        DictResponse saved = toResponse(repository.save(entity), Collections.emptyMap());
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
        DictResponse saved = toResponse(repository.save(entity), translationsOf(entity));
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

    private Map<Long, Map<String, DictTranslationResponse>> loadTranslations(Collection<Material> materials) {
        if (materials == null || materials.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = materials.stream().map(Material::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, DictTranslationResponse>> grouped = new HashMap<>();
        for (MaterialTranslation row : translationRepository.findByMaterialIdIn(ids)) {
            grouped.computeIfAbsent(row.getMaterial().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), DictTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, DictTranslationResponse> translationsOf(Material material) {
        if (material.getId() == null) {
            return Collections.emptyMap();
        }
        Map<String, DictTranslationResponse> grouped = new LinkedHashMap<>();
        for (MaterialTranslation row : translationRepository.findByMaterialId(material.getId())) {
            grouped.put(row.getLang(), DictTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private DictResponse toResponse(Material entity, Map<String, DictTranslationResponse> translations) {
        DictResponse resp = new DictResponse();
        resp.setId(entity.getId());
        resp.setCode(entity.getCode());
        resp.setName(entity.getName());
        resp.setVersion(entity.getVersion());
        resp.setTranslations(translations == null ? Collections.emptyMap() : translations);
        return resp;
    }
}
