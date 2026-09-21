package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.SeriesCreateRequest;
import com.klearvoy.dto.request.SeriesTranslationRequest;
import com.klearvoy.dto.request.SeriesUpdateRequest;
import com.klearvoy.dto.response.SeriesResponse;
import com.klearvoy.dto.response.SeriesTranslationResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * 系列服务（多语言改造后）。
 *
 * <p>名称 / 描述已迁到 {@code series_translations}（一行一语言），本服务负责：
 * 批量装载译文组装 {@link SeriesResponse}、创建 / 更新时维护译文行（upsert / 删行）、
 * 删除时显式删译文行。唯一键是 {@code slug}（语言无关），名称不再是键。
 */
@Service
public class SeriesService {

    private final SeriesRepository repository;
    private final SeriesTranslationRepository translationRepository;
    private final OperationLogService logService;

    public SeriesService(SeriesRepository repository,
                         SeriesTranslationRepository translationRepository,
                         OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.logService = logService;
    }

    // ==================== 读 ====================

    public List<SeriesResponse> getAll() {
        List<Series> all = repository.findAll();
        Map<Long, Map<String, SeriesTranslationResponse>> translations = loadTranslations(all);
        return all.stream()
                .map(s -> SeriesResponse.fromEntity(s, translations.getOrDefault(s.getId(), Collections.emptyMap())))
                .collect(Collectors.toList());
    }

    public SeriesResponse getById(Long id) {
        Series entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", id));
        return SeriesResponse.fromEntity(entity, translationsOf(entity));
    }

    /**
     * 旧链接兼容（设计文档 §3.4.1 S2）的服务端实现：按 slug 或任一语言（已校对）译文名解析系列。
     *
     * <p>当前前端 {@code findSeriesByKey} 在 {@code /api/series} 列表上**客户端**做同样的匹配
     * （见 §3.4.1 S5），故本方法暂无生产调用方——它是该匹配口径在服务端的落点，供后续把匹配
     * 下沉到后端（例如为旧链接加服务端重定向）时复用。
     */
    public Optional<SeriesResponse> findByKey(String key) {
        return repository.findBySlugOrTranslationName(key)
                .map(s -> SeriesResponse.fromEntity(s, translationsOf(s)));
    }

    // ==================== 写 ====================

    @Transactional
    public SeriesResponse create(SeriesCreateRequest request) {
        String slug = normalizeSlug(request.getSlug());
        if (slug == null) {
            throw new BusinessException("系列 URL 标识不能为空");
        }
        if (repository.existsBySlug(slug)) {
            throw new BusinessException("系列 URL 标识已存在：" + slug);
        }
        validateForCreate(request.getTranslations());

        Series entity = new Series();
        entity.setSlug(slug);
        Series saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, SeriesTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("CREATE", "SERIES", saved.getId(), name, "创建系列：" + name);
        return SeriesResponse.fromEntity(saved, translations);
    }

    @Transactional
    public SeriesResponse update(Long id, SeriesUpdateRequest request) {
        Series entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getSlug() != null) {
            String slug = normalizeSlug(request.getSlug());
            if (slug == null) {
                throw new BusinessException("系列 URL 标识不能为空");
            }
            if (repository.existsBySlugAndIdNot(slug, id)) {
                throw new BusinessException("系列 URL 标识已存在：" + slug);
            }
            entity.setSlug(slug);
        }

        Series saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, SeriesTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("UPDATE", "SERIES", saved.getId(), name, "更新系列：" + name);
        return SeriesResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("系列", "id", id);
        }
        // 显式删除翻译行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成 CASCADE，
        // 显式删除保证 prod/test 行为一致。
        translationRepository.deleteBySeriesId(id);
        repository.deleteById(id);
        logService.log("DELETE", "SERIES", id, null, "删除系列 (ID: " + id + ")");
    }

    // ==================== 翻译装载 / 组装 ====================

    /** 批量装载一批系列的译文行，按 seriesId 分组（一次查询，避免列表页 N+1）。 */
    private Map<Long, Map<String, SeriesTranslationResponse>> loadTranslations(Collection<Series> seriesList) {
        if (seriesList == null || seriesList.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = seriesList.stream().map(Series::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, SeriesTranslationResponse>> grouped = new HashMap<>();
        for (SeriesTranslation row : translationRepository.findBySeriesIdIn(ids)) {
            grouped.computeIfAbsent(row.getSeries().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), SeriesTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, SeriesTranslationResponse> translationsOf(Series series) {
        return loadTranslations(List.of(series)).getOrDefault(series.getId(), Collections.emptyMap());
    }

    /** 操作日志用的显示名：优先 zh，其次 en。 */
    private String displayName(Map<String, SeriesTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            SeriesTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        return "(未命名)";
    }

    // ==================== 翻译写入（upsert / 删除）====================

    /** 校验语言白名单：非 10 个受支持语言码 → 400（避免写入"永远读不到"的死数据）。 */
    private void validateLangs(Map<String, SeriesTranslationRequest> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

    private boolean hasBlankName(Map<String, SeriesTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        SeriesTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getName() == null || entry.getName().isBlank();
    }

    /** 创建：zh 名称必须非空（延续旧 {@code name} 的 @NotBlank 不变量）；英文可选。 */
    private void validateForCreate(Map<String, SeriesTranslationRequest> translations) {
        validateLangs(translations);
        if (hasBlankName(translations, "zh")) {
            throw new BusinessException("系列中文名称不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh/en 名称不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, SeriesTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankName(translations, "zh")) {
            throw new BusinessException("系列中文名称不能为空（不可清空）");
        }
        if (translations.containsKey("en") && hasBlankName(translations, "en")) {
            throw new BusinessException("系列英文名称不能为空（不可清空）");
        }
    }

    /**
     * 按请求里的 translations 做 upsert / 删除。语义（与产品一致，见设计文档 §3.6）：
     * <ul>
     *   <li>键未出现 → 该语言不动；</li>
     *   <li>名非空 → upsert（新增行 review_status=reviewed；已存在行**保持原校对状态**）；</li>
     *   <li>名为空 → 删除该语言行（zh/en 已在校验阶段拦下，不会走到这里）。</li>
     * </ul>
     */
    private void applyTranslations(Series series, Map<String, SeriesTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, SeriesTranslation> existing = translationRepository.findBySeriesId(series.getId())
                .stream()
                .collect(Collectors.toMap(SeriesTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, SeriesTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            SeriesTranslationRequest req = entry.getValue();
            String name = (req == null || req.getName() == null) ? "" : req.getName().trim();
            SeriesTranslation row = existing.get(lang);

            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }

            if (row == null) {
                row = new SeriesTranslation();
                row.setSeries(series);
                row.setLang(lang);
                // 手写新增 = 人工内容 = 已校对
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setName(name);
            row.setDescription(req.getDescription());
            translationRepository.save(row);
        }
    }

    /**
     * slug 归一化（**响亮失败**，B11 第 6 批）。
     *
     * <p>只做"去空白 + 转小写"两步归一（{@code "  Knob-Handle  "} → {@code knob-handle}），
     * **不再**把非法字符"折叠"成连字符。原因：slug 现在既是唯一键、又是公开 URL 键
     * （{@code /series/<slug>}），由运营手填。旧的折叠写法会把 {@code 1条形} 静默降级成
     * {@code 1}——一个合法的非空值，于是既不报错、又把 {@code /series/1} 这种退化 URL 当正常值
     * 写进库；而运营看到"保存成功"根本不会察觉。与其静默改写用户的输入，不如**明确拒绝**，
     * 并要求他另填一个英文标识。
     *
     * <p>返回 {@code null} 表示"归一化后为空"（调用方转 400「URL 标识不能为空」）；
     * 含 {@code [a-z0-9-]} 之外的字符则**直接抛 400**（不落库）。
     */
    private static String normalizeSlug(String raw) {
        if (raw == null) {
            return null;
        }
        String slug = raw.trim().toLowerCase(java.util.Locale.ROOT);
        if (slug.isEmpty()) {
            return null;
        }
        if (!slug.matches("[a-z0-9-]+")) {
            throw new BusinessException(
                    "URL 标识只能包含小写字母、数字和连字符（如 one-bar）；纯中文名称请另填英文标识");
        }
        return slug;
    }
}
