package com.klearvoy.controller;

import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.TranslationReviewRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.TranslationGenerationResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.service.CaseService;
import com.klearvoy.service.NewsService;
import com.klearvoy.service.ProductService;
import com.klearvoy.service.SeriesService;
import com.klearvoy.translation.TranslationEntityType;
import com.klearvoy.translation.TranslationGenerationService;
import com.klearvoy.translation.TranslationProperties;
import com.klearvoy.translation.TranslationProvider;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 机翻 / 校对的**统一**管理端点（四实体通用，{@code entityType} 参数区分）。
 *
 * <pre>
 * POST /api/admin/translations/{entityType}/{id}/generate?force=false   (ADMIN)
 * POST /api/admin/translations/{entityType}/{id}/{lang}/review          (ADMIN)  body {"approved":true|false}
 * GET  /api/admin/translations/providers                                (ADMIN)  当前 provider / 是否启用
 * </pre>
 *
 * <p><b>为什么是一个控制器而不是每实体一个</b>：设计文档决策 #22 是"四实体通用（{@code entityType} 参数）"，
 * 且 {@code TranslationGenerationService.generate(entityType, id, force)} 本就按参数化设计；四个控制器
 * 会带来 8 个重复 handler，并把安全登记点从一处变成四处。统一后 {@code SecurityConfig} 只需登记
 * {@code /api/admin/translations/**} 一次，将来做"批量翻译"也是一个端点。
 *
 * <p><b>安全</b>：{@code SecurityConfig} 已把 {@code /api/admin/translations/**} 登记为 ADMIN
 * （放在 {@code anyRequest()} 之前）；这里再叠一层 {@code @PreAuthorize} 作为纵深防御——
 * 任一层单独失效时另一层仍拦得住（普通已登录用户不得触发机翻或改校对状态）。
 */
@RestController
@RequestMapping("/api/admin/translations")
public class TranslationAdminController {

    private final TranslationGenerationService translationService;
    private final TranslationProperties properties;
    private final TranslationProvider provider;

    private final ProductService productService;
    private final SeriesService seriesService;
    private final NewsService newsService;
    private final CaseService caseService;

    public TranslationAdminController(TranslationGenerationService translationService,
                                      TranslationProperties properties,
                                      TranslationProvider provider,
                                      ProductService productService,
                                      SeriesService seriesService,
                                      NewsService newsService,
                                      CaseService caseService) {
        this.translationService = translationService;
        this.properties = properties;
        this.provider = provider;
        this.productService = productService;
        this.seriesService = seriesService;
        this.newsService = newsService;
        this.caseService = caseService;
    }

    /**
     * 生成机翻草稿。{@code force=false}（默认）：只填"缺失"语言；{@code force=true}：连带重译 draft。
     * 两者都**绝不覆盖 reviewed**（见 {@code TranslationGenerationService}）。
     *
     * <p>{@code enabled=false} → 503 {@code TRANSLATION_NOT_CONFIGURED}；同实体并发 → 409。
     */
    @PostMapping("/{entityType}/{id}/generate")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.SERIES, allEntries = true)
    public ResponseEntity<ApiResponse<TranslationGenerationResponse>> generate(
            @PathVariable String entityType,
            @PathVariable Long id,
            @RequestParam(name = "force", defaultValue = "false") boolean force) {
        TranslationGenerationResponse data = translationService.generate(entityType, id, force);
        return ResponseEntity.ok(ApiResponse.success("生成完成", data));
    }

    /**
     * 校对 / 撤销校对。返回该实体的**管理端**响应（含全部译文，含 draft），前端据此刷新状态徽标。
     *
     * <p>{@code approved} 必须显式给出：缺失 → 400。避免"没带 body 就静默当成通过"这种危险默认。
     *
     * <p><b>G2：必须清 series 缓存</b>。{@code review} 改的是 {@code review_status}，而公开读
     * {@code GET /api/series} 的 {@code @Cacheable} 缓存的是**过滤后**（只留 reviewed）的结果——
     * 撤销校对后若不清缓存，前台会**继续展示**已撤销的语言，最长到兜底 TTL（5 分钟）才消失。
     * 公开读/写路径的 {@code @CacheEvict} 只挂在 {@code SeriesController} 的 create/update/delete 上，
     * 本控制器此前是**漏登记的写路径**。故 generate / review 都要清（任何改 {@code series_translations}
     * 的路径都清，别只修一半）。
     */
    @PostMapping("/{entityType}/{id}/{lang}/review")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.SERIES, allEntries = true)
    public ResponseEntity<ApiResponse<Object>> review(
            @PathVariable String entityType,
            @PathVariable Long id,
            @PathVariable String lang,
            @RequestBody(required = false) TranslationReviewRequest body) {
        if (body == null || body.getApproved() == null) {
            throw new BusinessException("缺少 approved 参数（true=通过校对，false=撤销校对）");
        }
        boolean approved = body.getApproved();
        translationService.review(entityType, id, lang, approved);

        Object adminResponse = fetchAdminResponse(TranslationEntityType.fromCode(entityType), id);
        return ResponseEntity.ok(ApiResponse.success(approved ? "已标记为已校对" : "已撤销校对", adminResponse));
    }

    /**
     * 当前 provider 概览（供后台展示"真数据 vs 假数据"）。**不返回 api-key**。
     */
    @GetMapping("/providers")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> providers() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("enabled", properties.isEnabled());
        data.put("configuredProvider", properties.getProvider());
        data.put("activeProvider", provider.name());
        data.put("model", properties.getModel());
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /** 按实体类型回管理端响应（含全部译文）——校对后前端要用它刷新。 */
    private Object fetchAdminResponse(TranslationEntityType type, Long id) {
        return switch (type) {
            case PRODUCT -> productService.getProductById(id);
            case SERIES -> seriesService.getById(id);
            case NEWS -> newsService.getById(id);
            case CASE -> caseService.getById(id);
        };
    }
}
