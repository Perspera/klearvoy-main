package com.klearvoy.service;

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
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * 新闻服务（多语言改造后）。
 *
 * <p>标题 / 摘要 / 正文已迁到 {@code news_translations}（一行一语言），本服务负责：
 * 批量装载译文组装 {@link NewsResponse}、创建 / 更新时维护译文行（upsert / 删行）、
 * 删除时显式删译文行。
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
    private final OperationLogService logService;

    public NewsService(NewsRepository repository,
                       NewsTranslationRepository translationRepository,
                       OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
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

    public Page<NewsResponse> getAll(int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        Page<NewsEntity> entities = repository.findAll(pageable);
        Map<Long, Map<String, NewsTranslationResponse>> translations = loadTranslations(entities.getContent());
        return entities.map(n -> NewsResponse.fromEntity(n, translations.getOrDefault(n.getId(), Collections.emptyMap())));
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
        applyTranslations(saved, request.getTranslations());

        Map<String, NewsTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("CREATE", "NEWS", saved.getId(), name, "创建新闻：" + name);
        return NewsResponse.fromEntity(saved, translations);
    }

    @Transactional
    public NewsResponse update(Long id, NewsRequest request) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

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
        applyTranslations(saved, request.getTranslations());

        Map<String, NewsTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("UPDATE", "NEWS", saved.getId(), name, "更新新闻：" + name);
        return NewsResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("新闻", "id", id);
        }
        // 显式删除翻译行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成 CASCADE，
        // 显式删除保证 prod/test 行为一致。
        translationRepository.deleteByNewsId(id);
        repository.deleteById(id);
        logService.log("DELETE", "NEWS", id, null, "删除新闻 (ID: " + id + ")");
    }

    // ==================== 翻译装载 / 组装 ====================

    /** 批量装载一批新闻的译文行，按 newsId 分组（一次查询，避免列表页 N+1）。 */
    private Map<Long, Map<String, NewsTranslationResponse>> loadTranslations(Collection<NewsEntity> newsList) {
        if (newsList == null || newsList.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = newsList.stream().map(NewsEntity::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, NewsTranslationResponse>> grouped = new HashMap<>();
        for (NewsTranslation row : translationRepository.findByNewsIdIn(ids)) {
            grouped.computeIfAbsent(row.getNews().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), NewsTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, NewsTranslationResponse> translationsOf(NewsEntity entity) {
        return loadTranslations(List.of(entity)).getOrDefault(entity.getId(), Collections.emptyMap());
    }

    /** 操作日志用的显示名：优先 zh，其次 en。 */
    private String displayName(Map<String, NewsTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            NewsTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getTitle() != null && !entry.getTitle().isBlank()) {
                return entry.getTitle();
            }
        }
        return "(未命名)";
    }

    // ==================== 翻译写入（upsert / 删除）====================

    /** 校验语言白名单：非 10 个受支持语言码 → 400（避免写入"永远读不到"的死数据）。 */
    private void validateLangs(Map<String, NewsTranslationRequest> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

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
        validateLangs(translations);
        if (hasBlankTitle(translations, "zh")) {
            throw new BusinessException("新闻中文标题不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh 标题不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, NewsTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankTitle(translations, "zh")) {
            throw new BusinessException("新闻中文标题不能为空（不可清空）");
        }
    }

    /**
     * 按请求里的 translations 做 upsert / 删除。语义（与产品/系列一致，见设计文档 §3.6）：
     * <ul>
     *   <li>键未出现 → 该语言不动；</li>
     *   <li>标题非空 → upsert（新增行 review_status=reviewed；已存在行**保持原校对状态**）；</li>
     *   <li>标题为空 → 删除该语言行（zh 已在校验阶段拦下，不会走到这里）。</li>
     * </ul>
     */
    private void applyTranslations(NewsEntity news, Map<String, NewsTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, NewsTranslation> existing = translationRepository.findByNewsId(news.getId())
                .stream()
                .collect(Collectors.toMap(NewsTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, NewsTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            NewsTranslationRequest req = entry.getValue();
            String title = (req == null || req.getTitle() == null) ? "" : req.getTitle().trim();
            NewsTranslation row = existing.get(lang);

            if (title.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }

            if (row == null) {
                row = new NewsTranslation();
                row.setNews(news);
                row.setLang(lang);
                // 手写新增 = 人工内容 = 已校对
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setTitle(title);
            row.setSummary(req.getSummary());
            row.setContent(req.getContent());
            translationRepository.save(row);
        }
    }
}
