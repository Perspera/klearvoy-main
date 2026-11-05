package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictTranslationRequest;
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
        Material saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());
        logService.logAfterCommit("CREATE", "MATERIAL", saved.getId(), saved.getName(), "创建材质：" + saved.getName());
        return toResponse(saved, translationsOf(saved));
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        Material entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("材质", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        String previousName = entity.getName();
        if (request.getCode() != null) entity.setCode(request.getCode());
        if (request.getName() != null) entity.setName(request.getName());
        // 放在 setName 之后：传了 translations.zh 就以它为准（两者必须收敛到同一个值）。
        // 没传 zh、但 name 变了：管理端只提交遗留列，公开读却优先用已校对的 zh 译文。
        applyTranslations(entity, DictLegacyNameSync.withZhFromLegacyName(
                previousName, entity.getName(), request.getTranslations()));
        Material saved = repository.save(entity);
        logService.logAfterCommit("UPDATE", "MATERIAL", saved.getId(), saved.getName(), "更新材质：" + saved.getName());
        return toResponse(saved, translationsOf(saved));
    }

    /**
     * 按请求里的 {@code translations} 增删改材质译文行（T05：管理端 10 语言维护）。
     *
     * <p>语义与产品译文一致：**非空 upsert、空名删行、键缺失不动**。手写内容一律标
     * {@code reviewed}（人工录入 = 已校对，不是机翻草稿）。
     *
     * <p>写了 {@code zh} 就同步覆盖遗留列 {@code name}——公开读的 {@code materialNameMap()}
     * 至今从 {@code name} 取值，不同步就会出现"后台改名、产品页显示旧名"。
     */
    private void applyTranslations(Material material, Map<String, DictTranslationRequest> translations) {
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, MaterialTranslation> existing = new HashMap<>();
        for (MaterialTranslation row : translationRepository.findByMaterialId(material.getId())) {
            existing.put(row.getLang(), row);
        }
        for (Map.Entry<String, DictTranslationRequest> entry : translations.entrySet()) {
            String lang = entry.getKey();
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言码：" + lang);
            }
            DictTranslationRequest body = entry.getValue();
            String name = body == null || body.getName() == null ? "" : body.getName().trim();
            MaterialTranslation row = existing.get(lang);
            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }
            if (row == null) {
                row = new MaterialTranslation();
                row.setMaterial(material);
                row.setLang(lang);
            }
            row.setName(name);
            row.setReviewStatus(ReviewStatus.REVIEWED);
            translationRepository.save(row);
            if ("zh".equals(lang)) {
                material.setName(name);
            }
        }
    }

    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("材质", "id", id);
        }
        // 显式删译文行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成，且导入数据
        // （V16）已带 10 语言译文行——漏删会让"删除材质"直接撞外键 500。
        translationRepository.deleteByMaterialId(id);
        repository.deleteById(id);
        logService.logAfterCommit("DELETE", "MATERIAL", id, null, "删除材质 (ID: " + id + ")");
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
