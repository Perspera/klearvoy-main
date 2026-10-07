package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.StableSort;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.CaseRequest;
import com.klearvoy.dto.request.CaseTranslationRequest;
import com.klearvoy.dto.response.CaseResponse;
import com.klearvoy.dto.response.CaseTranslationResponse;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.entity.CaseTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.CaseTranslationRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * 案例服务（多语言改造后）。
 *
 * <p>标题 / 描述已迁到 {@code case_translations}（一行一语言），本服务负责：批量装载译文组装
 * {@link CaseResponse}、创建 / 更新时维护译文行（upsert / 删行）、删除时显式删译文行。
 *
 * <p>公开读（{@code getPublished} / {@code getPublishedById}）在既有的 {@code status='PUBLISHED'}
 * 过滤之上，由控制器再套一层 {@code reviewed} 译文过滤（见
 * {@code CaseController#stripUnreviewedTranslations}）。
 */
@Service
public class CaseService {

    private final CaseRepository repository;
    private final CaseTranslationRepository translationRepository;
    private final OperationLogService logService;

    public CaseService(CaseRepository repository,
                       CaseTranslationRepository translationRepository,
                       OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.logService = logService;
    }

    // ==================== 读 ====================

    /**
     * 公开读（B13：改为**服务端分页 + 行业筛选下推**）。
     *
     * <p><b>为什么改</b>：此前一次性返回全部已发布案例、筛选在客户端做。量级小的时候看不出问题，
     * 但它与 {@code /products} 的口径不一致（后者早已服务端分页），而且"筛选只作用于当前页"
     * 这类改动一旦引入就是**静默的错误结果** —— 筛选必须与分页一起下推。
     *
     * <p><b>排序</b>：{@code sort_order ASC → created_at DESC → id}（id 由 {@code StableSort} 兜底）。
     * 与旧列表版同序，只是多了 id —— 分页必须有全序，否则并列行的相对顺序由执行计划决定，
     * 翻页会重复 / 漏行（OP-95）。
     *
     * @param sector 行业代码；为空表示不筛（脏 URL 不产生空列表，与前端"解析不到就不采用"同取向）
     */
    public Page<CaseResponse> getPublished(int page, int size, String sector) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                StableSort.of(Sort.Order.asc("sortOrder"), Sort.Order.desc("createdAt"))) /* OP-44 / OP-95 */;
        Page<CaseEntity> entities = (sector == null || sector.isBlank())
                ? repository.findByStatus("PUBLISHED", pageable)
                : repository.findByStatusAndSector("PUBLISHED", sector, pageable);
        Map<Long, Map<String, CaseTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(c -> CaseResponse.fromEntity(c, translations.getOrDefault(c.getId(), Collections.emptyMap())));
    }

    /**
     * 已发布案例里出现过的**行业代码**（供前台筛选条取选项）。
     *
     * <p>服务端分页之后前端拿不到全量数据，筛选项必须由服务端给 —— 否则后台新增一个行业
     * 会从筛选条里**静默消失**（既看不到、也筛不了）。展示顺序不在这里定：固定清单在前、
     * 清单外的追加在后，由 {@code lib/cases.ts#sectorKeys} 负责（那里才有语言无关的展示口径）。
     */
    public List<String> getPublishedSectors() {
        return repository.findDistinctSectors("PUBLISHED");
    }

    /**
     * 前台单条读取（OP-09）：只认已发布。草稿与不存在的 id 都抛
     * {@link ResourceNotFoundException}（→ 404），理由同 {@code NewsService#getPublishedById}。
     */
    public CaseResponse getPublishedById(Long id) {
        CaseEntity entity = repository.findByIdAndStatus(id, "PUBLISHED")
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        return CaseResponse.fromEntity(entity, translationsOf(entity));
    }

    public Page<CaseResponse> getAll(int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        Page<CaseEntity> entities = repository.findAll(pageable);
        Map<Long, Map<String, CaseTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(c -> CaseResponse.fromEntity(c, translations.getOrDefault(c.getId(), Collections.emptyMap())));
    }

    public CaseResponse getById(Long id) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        return CaseResponse.fromEntity(entity, translationsOf(entity));
    }

    // ==================== 写 ====================

    @Transactional
    public CaseResponse create(CaseRequest request) {
        validateForCreate(request.getTranslations());

        CaseEntity entity = new CaseEntity();
        entity.setSector(request.getSector());
        entity.setImage(request.getImage());
        entity.setStatus(request.getStatus() != null ? request.getStatus() : "PUBLISHED");
        entity.setSortOrder(request.getSortOrder() != null ? request.getSortOrder() : 0);
        CaseEntity saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, CaseTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("CREATE", "CASE", saved.getId(), name, "创建案例：" + name);
        return CaseResponse.fromEntity(saved, translations);
    }

    @Transactional
    public CaseResponse update(Long id, CaseRequest request) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getSector() != null) entity.setSector(request.getSector());
        if (request.getImage() != null) entity.setImage(request.getImage());
        if (request.getStatus() != null) entity.setStatus(request.getStatus());
        if (request.getSortOrder() != null) entity.setSortOrder(request.getSortOrder());

        CaseEntity saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, CaseTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("UPDATE", "CASE", saved.getId(), name, "更新案例：" + name);
        return CaseResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("案例", "id", id);
        }
        // 显式删除翻译行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成 CASCADE。
        translationRepository.deleteByCaseId(id);
        repository.deleteById(id);
        logService.log("DELETE", "CASE", id, null, "删除案例 (ID: " + id + ")");
    }

    // ==================== 翻译装载 / 组装 ====================

    /** 批量装载一批案例的译文行，按 caseId 分组（一次查询，避免列表页 N+1）。 */
    private Map<Long, Map<String, CaseTranslationResponse>> loadTranslations(Collection<CaseEntity> caseList) {
        if (caseList == null || caseList.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = caseList.stream().map(CaseEntity::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, CaseTranslationResponse>> grouped = new HashMap<>();
        for (CaseTranslation row : translationRepository.findByCaseIdIn(ids)) {
            grouped.computeIfAbsent(row.getCaseEntity().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), CaseTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, CaseTranslationResponse> translationsOf(CaseEntity entity) {
        return loadTranslations(List.of(entity)).getOrDefault(entity.getId(), Collections.emptyMap());
    }

    /** 操作日志用的显示名：优先 zh，其次 en。 */
    private String displayName(Map<String, CaseTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            CaseTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getTitle() != null && !entry.getTitle().isBlank()) {
                return entry.getTitle();
            }
        }
        return "(未命名)";
    }

    // ==================== 翻译写入（upsert / 删除）====================

    /** 校验语言白名单：非 10 个受支持语言码 → 400。 */
    private void validateLangs(Map<String, CaseTranslationRequest> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

    private boolean hasBlankTitle(Map<String, CaseTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        CaseTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getTitle() == null || entry.getTitle().isBlank();
    }

    /** 创建：zh 标题必须非空；英文可选（旧 {@code title_en} 可空）。 */
    private void validateForCreate(Map<String, CaseTranslationRequest> translations) {
        validateLangs(translations);
        if (hasBlankTitle(translations, "zh")) {
            throw new BusinessException("案例中文标题不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh 标题不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, CaseTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankTitle(translations, "zh")) {
            throw new BusinessException("案例中文标题不能为空（不可清空）");
        }
    }

    /**
     * 按请求里的 translations 做 upsert / 删除。语义与产品/系列/新闻一致（见设计文档 §3.6）。
     */
    private void applyTranslations(CaseEntity caseEntity, Map<String, CaseTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, CaseTranslation> existing = translationRepository.findByCaseId(caseEntity.getId())
                .stream()
                .collect(Collectors.toMap(CaseTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, CaseTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            CaseTranslationRequest req = entry.getValue();
            String title = (req == null || req.getTitle() == null) ? "" : req.getTitle().trim();
            CaseTranslation row = existing.get(lang);

            if (title.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }

            if (row == null) {
                row = new CaseTranslation();
                row.setCaseEntity(caseEntity);
                row.setLang(lang);
                // 手写新增 = 人工内容 = 已校对
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setTitle(title);
            row.setDescription(req.getDescription());
            translationRepository.save(row);
        }
    }
}
