package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.StableSort;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.NewsRequest;
import com.klearvoy.dto.request.NewsTranslationRequest;
import com.klearvoy.dto.response.NewsResponse;
import com.klearvoy.dto.response.NewsTranslationResponse;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.entity.NewsTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.NewsTranslationRepository;
import com.klearvoy.service.translation.NewsTranslationStore;
import com.klearvoy.service.translation.TranslationStoreRegistry;
import com.klearvoy.util.PublicProductImageRef;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 新闻服务（多语言改造后）。
 *
 * <p>标题 / 摘要 / 正文已迁到 {@code news_translations}（一行一语言），本服务负责：
 * 批量装载译文组装 {@link NewsResponse}、创建 / 更新时维护译文行（upsert / 删行）、
 * 删除时只写 {@code deletedAt}，恢复时把它置空。
 *
 * <p>公开读（{@code getPublished} / {@code getPublishedById}）在既有的
 * {@code status='PUBLISHED'} 过滤之上，由控制器再套一层 {@code reviewed} 译文过滤
 * （见 {@code NewsController#stripUnreviewedTranslations}）——两层维度不同：status 是
 * **发布状态**，review_status 是**校对状态**。
 */
@Service
public class NewsService {

    private final NewsRepository repository;
    private final NewsTranslationRepository translationRepository;
    private final NewsTranslationStore store;
    private final OperationLogService logService;

    /** 封面与产品图同一口径：只认本桶产品前缀。见 {@link PublicProductImageRef}。 */
    @Value("${aliyun.oss.bucket-name}")
    private String ossBucketName;
    @Value("${aliyun.oss.endpoint}")
    private String ossEndpoint;

    public NewsService(NewsRepository repository,
                       NewsTranslationRepository translationRepository,
                       NewsTranslationStore store,
                       OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.store = store;
        this.logService = logService;
    }

    // ==================== 读 ====================

    /**
     * 公开读（B13：改为**服务端分页 + 分类筛选下推**）。
     *
     * <p><b>排序</b>：{@code sort_order ASC → published_at DESC → created_at DESC → id}。
     * 与旧列表版同一条 OP-14 口径（页面展示的是 {@code publishedAt}，所以按它排，
     * 而不是只按 {@code createdAt}），只是多了 id 兜底 —— 分页必须有全序，否则并列行
     * 的相对顺序由执行计划决定，翻页会重复 / 漏行（OP-95）。
     *
     * <p>{@code published_at} 允许为 NULL：MySQL 与 H2 都把 NULL 视作最小值，DESC 时排在末尾，
     * 不会占位。
     *
     * @param category 分类代码；为空表示不筛
     */
    public Page<NewsResponse> getPublished(int page, int size, String category) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                StableSort.of(Sort.Order.asc("sortOrder"), Sort.Order.desc("publishedAt"),
                        Sort.Order.desc("createdAt"))) /* OP-44 / OP-95 */;
        Page<NewsEntity> entities = (category == null || category.isBlank())
                ? repository.findByStatus("PUBLISHED", pageable)
                : repository.findByStatusAndCategory("PUBLISHED", category, pageable);
        Map<Long, Map<String, NewsTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(n -> NewsResponse.fromEntity(n, translations.getOrDefault(n.getId(), Collections.emptyMap())));
    }

    /**
     * 已发布新闻里出现过的**分类代码**（供前台筛选条取选项）。
     *
     * <p>理由同 {@code CaseService#getPublishedSectors}：服务端分页后筛选项必须由服务端给。
     * 展示顺序由 {@code lib/news.ts#categoryKeys} 决定。
     */
    public List<String> getPublishedCategories() {
        return repository.findDistinctCategories("PUBLISHED");
    }

    /**
     * 前台单条读取（OP-09）：只认已发布。
     *
     * <p>草稿与不存在的 id 都抛 {@link ResourceNotFoundException}（→ 404），**故意不区分**。
     * 回 403 会告诉对方"这条稿子存在，只是还没发布"，等于把未发布清单透出去。
     */
    public NewsResponse getPublishedById(Long id) {
        NewsEntity entity = repository.findByIdAndStatus(id, "PUBLISHED")
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        return NewsResponse.fromEntity(entity, translationsOf(entity));
    }

    /**
     * 管理端列表：草稿与已发布都在，但**排除已软删除**（与产品管理端主列表同一口径）。
     *
     * <p>必须走 {@link NewsRepository#findAllByDeletedAtIsNull}，不能走
     * {@code JpaRepository#findAll}——后者不带 {@code deletedAt IS NULL}，已删行会回到后台列表。
     * 已删记录走 {@link #getDeleted}；{@link #getById} 仍能按 id 读到，恢复前可以打开。
     */
    public Page<NewsResponse> getAll(int page, int size) {
        return getAll(page, size, null);
    }

    public Page<NewsResponse> getAll(int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        Page<NewsEntity> entities = keyword == null
                ? repository.findAllByDeletedAtIsNull(pageable)
                : repository.searchByReviewedTitle(keyword, pageable);
        Map<Long, Map<String, NewsTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(n -> NewsResponse.fromEntity(n, translations.getOrDefault(n.getId(), Collections.emptyMap())));
    }

    /**
     * 管理端「已删除」列表：只含已软删除的记录，按删除时间倒序。
     *
     * <p>不按发布状态过滤。草稿和已发布删过都要能在这里找到，再经 {@link #restore} 清掉 {@code deletedAt}。
     */
    public Page<NewsResponse> getDeleted(int page, int size) {
        return getDeleted(page, size, null);
    }

    public Page<NewsResponse> getDeleted(int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("deletedAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        Page<NewsEntity> entities = keyword == null
                ? repository.findAllByDeletedAtIsNotNull(pageable)
                : repository.searchDeletedByReviewedTitle(keyword, pageable);
        Map<Long, Map<String, NewsTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(n -> NewsResponse.fromEntity(n, translations.getOrDefault(n.getId(), Collections.emptyMap())));
    }

    /** KV-17：新闻按已校对标题搜索；标题列是 varchar(200)。 */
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

    public NewsResponse getById(Long id) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        return NewsResponse.fromEntity(entity, translationsOf(entity));
    }

    // ==================== 写 ====================

    @Transactional
    public NewsResponse create(NewsRequest request) {
        validateForCreate(request.getTranslations());
        requireImage(request.getImage());

        NewsEntity entity = new NewsEntity();
        entity.setCategory(request.getCategory());
        entity.setImage(request.getImage());
        entity.setStatus(request.getStatus() != null ? request.getStatus() : "PUBLISHED");
        entity.setFeatured(request.getFeatured() != null ? request.getFeatured() : false);
        entity.setSortOrder(request.getSortOrder() != null ? request.getSortOrder() : 0);
        if ("PUBLISHED".equals(entity.getStatus()) && entity.getPublishedAt() == null) {
            entity.setPublishedAt(LocalDateTime.now());
        }
        NewsEntity saved = repository.save(entity);
        TranslationStoreRegistry.applyUpsert(store, saved, request.getTranslations());

        Map<String, NewsTranslationResponse> translations = translationsOf(saved);
        String name = displayName(saved);
        logService.logAfterCommit("CREATE", "NEWS", saved.getId(), name, "创建新闻：" + name);
        return NewsResponse.fromEntity(saved, translations);
    }

    @Transactional
    public NewsResponse update(Long id, NewsRequest request) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());
        // 先拒绝非法封面，再改其它字段。不传（null）表示不动。
        requireImage(request.getImage());

        if (request.getCategory() != null) entity.setCategory(request.getCategory());
        if (request.getImage() != null) entity.setImage(request.getImage());
        if (request.getStatus() != null) {
            entity.setStatus(request.getStatus());
            if ("PUBLISHED".equals(request.getStatus()) && entity.getPublishedAt() == null) {
                entity.setPublishedAt(LocalDateTime.now());
            }
        }
        if (request.getFeatured() != null) entity.setFeatured(request.getFeatured());
        if (request.getSortOrder() != null) entity.setSortOrder(request.getSortOrder());

        NewsEntity saved = repository.save(entity);
        TranslationStoreRegistry.applyUpsert(store, saved, request.getTranslations());

        Map<String, NewsTranslationResponse> translations = translationsOf(saved);
        String name = displayName(saved);
        logService.logAfterCommit("UPDATE", "NEWS", saved.getId(), name, "更新新闻：" + name);
        return NewsResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        if (entity.getDeletedAt() != null) {
            return; // 幂等：已删除的不重复写日志
        }
        // 软删除：只写 deletedAt，不删译文行。恢复走 restore。不做物理清除。
        entity.setDeletedAt(java.time.LocalDateTime.now());
        logService.logAfterCommit("DELETE", "NEWS", id, null, "软删除新闻 (ID: " + id + ")");
    }

    /**
     * 从「已删除」恢复：只把 {@code deletedAt} 置空。发布状态与译文行都不动，
     * 所以原先已发布的记录会重新出现在公开列表。
     */
    @Transactional
    public void restore(Long id) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        if (entity.getDeletedAt() == null) {
            return; // 幂等：未删除的不重复写日志
        }
        entity.setDeletedAt(null);
        logService.logAfterCommit("RESTORE", "NEWS", id, null, "恢复新闻 (ID: " + id + ")");
    }

    // ==================== 翻译装载 / 组装 ====================

    /**
     * 批量装载一批新闻的译文行，按 newsId 分组（一次查询，避免列表页 N+1）。
     *
     * <p>实现已抽到 {@link TranslationStoreRegistry#loadGrouped}。
     */
    private Map<Long, Map<String, NewsTranslationResponse>> loadTranslations(Collection<NewsEntity> newsList) {
        return TranslationStoreRegistry.loadGrouped(store, newsList);
    }

    private Map<String, NewsTranslationResponse> translationsOf(NewsEntity entity) {
        return loadTranslations(List.of(entity)).getOrDefault(entity.getId(), Collections.emptyMap());
    }

    /** 操作日志用的显示名：优先 zh，其次 en。 */
    private String displayName(NewsEntity entity) {
        return TranslationStoreRegistry.displayName(
                store, Map.of(entity.getId(), translationsOf(entity)), entity.getId());
    }

    // ==================== 翻译写入（upsert / 删除）====================

    private boolean hasBlankTitle(Map<String, NewsTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        NewsTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getTitle() == null || entry.getTitle().isBlank();
    }

    /**
     * 创建：zh 标题必须非空（延续旧 {@code title} 的 {@code @NotBlank} 不变量）；英文可选
     * （旧 {@code title_en} 本就可空，V10 也只在 title_en 非空时建 en 行）。
     */
    private void validateForCreate(Map<String, NewsTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
        if (hasBlankTitle(translations, "zh")) {
            throw new BusinessException("新闻中文标题不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh 标题不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, NewsTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankTitle(translations, "zh")) {
            throw new BusinessException("新闻中文标题不能为空（不可清空）");
        }
    }

    /** 封面与产品图同一条规则。null / 空白 = 没图。 */
    private void requireImage(String image) {
        PublicProductImageRef.requireAccepted(image, ossBucketName, ossEndpoint);
    }
}
