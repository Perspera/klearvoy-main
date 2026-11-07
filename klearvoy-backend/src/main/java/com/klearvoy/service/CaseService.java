package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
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
import com.klearvoy.service.translation.CaseTranslationStore;
import com.klearvoy.service.translation.TranslationStoreRegistry;
import com.klearvoy.util.PublicProductImageRef;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 案例服务（多语言改造后）。
 *
 * <p>标题 / 描述已迁到 {@code case_translations}（一行一语言），本服务负责：批量装载译文组装
 * {@link CaseResponse}、创建 / 更新时维护译文行（upsert / 删行）、
 * 删除时只写 {@code deletedAt}，恢复时把它置空。
 *
 * <p>公开读（{@code getPublished} / {@code getPublishedById}）在既有的 {@code status='PUBLISHED'}
 * 过滤之上，由控制器再套一层 {@code reviewed} 译文过滤（见
 * {@code CaseController#stripUnreviewedTranslations}）。
 */
@Service
public class CaseService {

    private final CaseRepository repository;
    private final CaseTranslationRepository translationRepository;
    private final CaseTranslationStore store;
    private final OperationLogService logService;

    /** 封面与产品图同一口径：只认本桶产品前缀。见 {@link PublicProductImageRef}。 */
    @Value("${aliyun.oss.bucket-name}")
    private String ossBucketName;
    @Value("${aliyun.oss.endpoint}")
    private String ossEndpoint;

    public CaseService(CaseRepository repository,
                       CaseTranslationRepository translationRepository,
                       CaseTranslationStore store,
                       OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.store = store;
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

    /**
     * 管理端列表：草稿与已发布都在，但**排除已软删除**（与产品管理端主列表同一口径）。
     *
     * <p>必须走 {@link CaseRepository#findAllByDeletedAtIsNull}，不能走
     * {@code JpaRepository#findAll}——后者不带 {@code deletedAt IS NULL}，已删行会回到后台列表。
     * 已删记录走 {@link #getDeleted}；{@link #getById} 仍能按 id 读到，恢复前可以打开。
     */
    public Page<CaseResponse> getAll(int page, int size) {
        return getAll(page, size, null);
    }

    public Page<CaseResponse> getAll(int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        Page<CaseEntity> entities = keyword == null
                ? repository.findAllByDeletedAtIsNull(pageable)
                : repository.searchByReviewedTitle(keyword, pageable);
        Map<Long, Map<String, CaseTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(c -> CaseResponse.fromEntity(c, translations.getOrDefault(c.getId(), Collections.emptyMap())));
    }

    /**
     * 管理端「已删除」列表：只含已软删除的记录，按删除时间倒序。
     *
     * <p>不按发布状态过滤。草稿和已发布删过都要能在这里找到，再经 {@link #restore} 清掉 {@code deletedAt}。
     */
    public Page<CaseResponse> getDeleted(int page, int size) {
        return getDeleted(page, size, null);
    }

    public Page<CaseResponse> getDeleted(int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("deletedAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        Page<CaseEntity> entities = keyword == null
                ? repository.findAllByDeletedAtIsNotNull(pageable)
                : repository.searchDeletedByReviewedTitle(keyword, pageable);
        Map<Long, Map<String, CaseTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(c -> CaseResponse.fromEntity(c, translations.getOrDefault(c.getId(), Collections.emptyMap())));
    }

    /** KV-17：案例按已校对标题搜索；标题列是 varchar(200)。 */
    private static final int MAX_SEARCH_LENGTH = 200;

    private String normalizeSearch(String search) {
        if (search != null && search.length() > MAX_SEARCH_LENGTH) {
            throw new BusinessException("搜索关键字不能超过 " + MAX_SEARCH_LENGTH + " 个字符");
        }
        if (search == null || search.isBlank()) {
            return null;
        }
        return LikePattern.escape(search.toLowerCase(java.util.Locale.ROOT));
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
        requireImage(request.getImage());

        CaseEntity entity = new CaseEntity();
        entity.setSector(request.getSector());
        entity.setImage(request.getImage());
        entity.setStatus(request.getStatus() != null ? request.getStatus() : "PUBLISHED");
        entity.setSortOrder(request.getSortOrder() != null ? request.getSortOrder() : 0);
        CaseEntity saved = repository.save(entity);
        TranslationStoreRegistry.applyUpsert(store, saved, request.getTranslations());

        Map<String, CaseTranslationResponse> translations = translationsOf(saved);
        String name = displayName(saved);
        logService.logAfterCommit("CREATE", "CASE", saved.getId(), name, "创建案例：" + name);
        return CaseResponse.fromEntity(saved, translations);
    }

    @Transactional
    public CaseResponse update(Long id, CaseRequest request) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());
        // 先拒绝非法封面，再改其它字段。不传（null）表示不动。
        requireImage(request.getImage());

        if (request.getSector() != null) entity.setSector(request.getSector());
        if (request.getImage() != null) entity.setImage(request.getImage());
        if (request.getStatus() != null) entity.setStatus(request.getStatus());
        if (request.getSortOrder() != null) entity.setSortOrder(request.getSortOrder());

        CaseEntity saved = repository.save(entity);
        TranslationStoreRegistry.applyUpsert(store, saved, request.getTranslations());

        Map<String, CaseTranslationResponse> translations = translationsOf(saved);
        String name = displayName(saved);
        logService.logAfterCommit("UPDATE", "CASE", saved.getId(), name, "更新案例：" + name);
        return CaseResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        if (entity.getDeletedAt() != null) {
            return; // 幂等：已删除的不重复写日志
        }
        // 软删除：只写 deletedAt，不删译文行。恢复走 restore。不做物理清除。
        entity.setDeletedAt(java.time.LocalDateTime.now());
        logService.logAfterCommit("DELETE", "CASE", id, null, "软删除案例 (ID: " + id + ")");
    }

    /**
     * 从「已删除」恢复：只把 {@code deletedAt} 置空。发布状态与译文行都不动，
     * 所以原先已发布的记录会重新出现在公开列表。
     */
    @Transactional
    public void restore(Long id) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        if (entity.getDeletedAt() == null) {
            return; // 幂等：未删除的不重复写日志
        }
        entity.setDeletedAt(null);
        logService.logAfterCommit("RESTORE", "CASE", id, null, "恢复案例 (ID: " + id + ")");
    }

    // ==================== 翻译装载 / 组装 ====================

    /**
     * 批量装载一批案例的译文行，按 caseId 分组（一次查询，避免列表页 N+1）。
     *
     * <p>实现已抽到 {@link TranslationStoreRegistry#loadGrouped}。
     */
    private Map<Long, Map<String, CaseTranslationResponse>> loadTranslations(Collection<CaseEntity> caseList) {
        return TranslationStoreRegistry.loadGrouped(store, caseList);
    }

    private Map<String, CaseTranslationResponse> translationsOf(CaseEntity entity) {
        return loadTranslations(List.of(entity)).getOrDefault(entity.getId(), Collections.emptyMap());
    }

    /** 操作日志用的显示名：优先 zh，其次 en。 */
    private String displayName(CaseEntity entity) {
        return TranslationStoreRegistry.displayName(
                store, Map.of(entity.getId(), translationsOf(entity)), entity.getId());
    }

    // ==================== 翻译写入（upsert / 删除）====================

    private boolean hasBlankTitle(Map<String, CaseTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        CaseTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getTitle() == null || entry.getTitle().isBlank();
    }

    /** 创建：zh 标题必须非空；英文可选（旧 {@code title_en} 可空）。 */
    private void validateForCreate(Map<String, CaseTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
        if (hasBlankTitle(translations, "zh")) {
            throw new BusinessException("案例中文标题不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh 标题不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, CaseTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankTitle(translations, "zh")) {
            throw new BusinessException("案例中文标题不能为空（不可清空）");
        }
    }

    /** 封面与产品图同一条规则。null / 空白 = 没图。 */
    private void requireImage(String image) {
        PublicProductImageRef.requireAccepted(image, ossBucketName, ossEndpoint);
    }
}
