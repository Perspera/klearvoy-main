package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictTranslationRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.InstallationMethodTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.InstallationMethodTranslationRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductVariantRepository;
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
public class InstallationMethodService {

    private final InstallationMethodRepository repository;
    private final InstallationMethodTranslationRepository translationRepository;
    private final ProductRepository productRepository;
    private final ProductVariantRepository productVariantRepository;
    private final OperationLogService logService;

    public InstallationMethodService(InstallationMethodRepository repository,
                                     InstallationMethodTranslationRepository translationRepository,
                                     ProductRepository productRepository,
                                     ProductVariantRepository productVariantRepository,
                                     OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.productRepository = productRepository;
        this.productVariantRepository = productVariantRepository;
        this.logService = logService;
    }

    public List<DictResponse> getAll() {
        List<InstallationMethod> all = repository.findAll();
        Map<Long, Map<String, DictTranslationResponse>> translations = loadTranslations(all);
        return all.stream()
                .map(m -> toResponse(m, translations.getOrDefault(m.getId(), Collections.emptyMap())))
                .collect(Collectors.toList());
    }

    public DictResponse getById(Long id) {
        InstallationMethod entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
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
        InstallationMethod entity = new InstallationMethod();
        entity.setCode(request.getCode());
        entity.setName(request.getName());
        InstallationMethod saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());
        logService.logAfterCommit("CREATE", "INSTALL_METHOD", saved.getId(), saved.getName(), "创建安装方式：" + saved.getName());
        return toResponse(saved, translationsOf(saved));
    }

    public DictResponse update(Long id, DictUpdateRequest request) {
        InstallationMethod entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        String previousName = entity.getName();
        if (request.getCode() != null) entity.setCode(request.getCode());
        if (request.getName() != null) entity.setName(request.getName());
        // 放在 setName 之后：传了 translations.zh 就以它为准（两者必须收敛到同一个值）。
        // 没传 zh、但 name 变了：管理端只提交遗留列，公开读却优先用已校对的 zh 译文。
        applyTranslations(entity, DictLegacyNameSync.withZhFromLegacyName(
                previousName, entity.getName(), request.getTranslations()));
        InstallationMethod saved = repository.save(entity);
        logService.logAfterCommit("UPDATE", "INSTALL_METHOD", saved.getId(), saved.getName(), "更新安装方式：" + saved.getName());
        return toResponse(saved, translationsOf(saved));
    }

    /**
     * 按请求里的 {@code translations} 增删改安装方式译文行（T05：管理端 10 语言维护）。
     *
     * <p>语义与产品译文一致：**非空 upsert、空名删行、键缺失不动**；手写内容一律标
     * {@code reviewed}。写了 {@code zh} 同步覆盖遗留列 {@code name}（公开读从它取值）。
     */
    private void applyTranslations(InstallationMethod method, Map<String, DictTranslationRequest> translations) {
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, InstallationMethodTranslation> existing = new HashMap<>();
        for (InstallationMethodTranslation row : translationRepository.findByMethodId(method.getId())) {
            existing.put(row.getLang(), row);
        }
        for (Map.Entry<String, DictTranslationRequest> entry : translations.entrySet()) {
            String lang = entry.getKey();
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言码：" + lang);
            }
            DictTranslationRequest body = entry.getValue();
            String name = body == null || body.getName() == null ? "" : body.getName().trim();
            InstallationMethodTranslation row = existing.get(lang);
            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }
            if (row == null) {
                row = new InstallationMethodTranslation();
                row.setMethod(method);
                row.setLang(lang);
            }
            row.setName(name);
            row.setReviewStatus(ReviewStatus.REVIEWED);
            translationRepository.save(row);
            if ("zh".equals(lang)) {
                method.setName(name);
            }
        }
    }

    public void delete(Long id) {
        InstallationMethod method = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
        // KV-33：products.installation_method 与 product_variants.install_method_code 都没有外键，
        // 删除字典不会报错，只会让产品里的 code 变成孤值（名称回退成 code、下拉里选不中）。
        // 与类目/风格同口径：计数 > 0 直接 400；含软删除行（历史数据不应被静默抹掉）。
        long used = productRepository.countByInstallationMethod(method.getCode())
                + productVariantRepository.countByInstallMethodCode(method.getCode());
        if (used > 0) {
            throw new BusinessException("安装方式仍被 " + used + " 个产品/规格使用，无法删除");
        }
        // 显式删译文行（同 MaterialService：ddl-auto 不生成 CASCADE，导入数据带译文行）。
        translationRepository.deleteByMethodId(id);
        repository.deleteById(id);
        logService.logAfterCommit("DELETE", "INSTALL_METHOD", id, null, "删除安装方式 (ID: " + id + ")");
    }

    private Map<Long, Map<String, DictTranslationResponse>> loadTranslations(Collection<InstallationMethod> methods) {
        if (methods == null || methods.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = methods.stream().map(InstallationMethod::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, DictTranslationResponse>> grouped = new HashMap<>();
        for (InstallationMethodTranslation row : translationRepository.findByMethodIdIn(ids)) {
            grouped.computeIfAbsent(row.getMethod().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), DictTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, DictTranslationResponse> translationsOf(InstallationMethod method) {
        if (method.getId() == null) {
            return Collections.emptyMap();
        }
        Map<String, DictTranslationResponse> grouped = new LinkedHashMap<>();
        for (InstallationMethodTranslation row : translationRepository.findByMethodId(method.getId())) {
            grouped.put(row.getLang(), DictTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private DictResponse toResponse(InstallationMethod entity, Map<String, DictTranslationResponse> translations) {
        DictResponse resp = new DictResponse();
        resp.setId(entity.getId());
        resp.setCode(entity.getCode());
        resp.setName(entity.getName());
        resp.setVersion(entity.getVersion());
        resp.setTranslations(translations == null ? Collections.emptyMap() : translations);
        return resp;
    }
}
