package com.klearvoy.controller;

import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.TranslationConfigRequest;
import com.klearvoy.dto.request.TranslationReviewRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.TranslationConfigResponse;
import com.klearvoy.dto.response.TranslationConfigTestResponse;
import com.klearvoy.dto.response.TranslationGenerationResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.security.QuotaService;
import com.klearvoy.service.CaseService;
import com.klearvoy.service.NewsService;
import com.klearvoy.service.ProductQueryService;
import com.klearvoy.service.SeriesService;
import com.klearvoy.service.TranslationGenerationService;
import com.klearvoy.service.TranslationSettingsService;
import com.klearvoy.translation.TranslationEntityType;
import com.klearvoy.translation.TranslationProperties;
import com.klearvoy.translation.TranslationProvider;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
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
 * GET  /api/admin/translations/config                                   (ADMIN)  机翻配置（key 已掩码）
 * PUT  /api/admin/translations/config                                   (ADMIN)  改配置（立即生效，无需重启）
 * POST /api/admin/translations/config/test                              (ADMIN)  用当前配置发一次最小请求
 * </pre>
 *
 * <p><b>配置为什么放在这个控制器里而不是 {@code SystemSettingController}</b>：
 * {@code system_settings} 是「站点名/上传大小」这类可公开读的键值，而机翻配置含密钥，
 * 需要单独的存储（文件，见 {@code TranslationSettingsService} 的类注释）与单独的掩码口径。
 * 放在同一控制器里还能复用已经登记好的 {@code /api/admin/translations/**} ADMIN 规则——
 * 少一处安全登记点，就少一处漏登记的机会。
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
    private final TranslationSettingsService settingsStore;
    private final QuotaService quotaService;

    private final ProductQueryService productQueryService;
    private final SeriesService seriesService;
    private final NewsService newsService;
    private final CaseService caseService;

    public TranslationAdminController(TranslationGenerationService translationService,
                                      TranslationProperties properties,
                                      TranslationProvider provider,
                                      TranslationSettingsService settingsStore,
                                      QuotaService quotaService,
                                      ProductQueryService productQueryService,
                                      SeriesService seriesService,
                                      NewsService newsService,
                                      CaseService caseService) {
        this.translationService = translationService;
        this.properties = properties;
        this.provider = provider;
        this.settingsStore = settingsStore;
        this.quotaService = quotaService;
        this.productQueryService = productQueryService;
        this.seriesService = seriesService;
        this.newsService = newsService;
        this.caseService = caseService;
    }

    /**
     * 生成机翻草稿。
     *
     * <p><b>⚠️ {@code force} 不改变目标集合</b>：两种取值都会「填缺失 + 重译 draft」，
     * 已 {@code reviewed} 的语言一律跳过（硬不变量，见 {@code TranslationGenerationService}）。
     * 参数只表达调用意图——前端用它区分「生成机翻」与「强制重译」两个按钮是否二次确认，
     * **不要**据此认为 {@code force=false} 会保留草稿：它同样会覆盖。
     *
     * <p>{@code enabled=false} → 503 {@code TRANSLATION_NOT_CONFIGURED}；同实体并发 → 409。
     *
     * <p><b>R-05 配额</b>：本端点是全仓**唯一**会真金白银花钱的入口（一次 = 一次外部 LLM 调用）。
     * 配额检查必须放在方法**第一行**：放在 {@code translationService.generate} 之后就等于没限——
     * 钱已经花掉了。超限抛 429，响应体是通用的 {@code RATE_LIMITED}，具体配额名只在服务端日志里。
     *
     * <p>调用者 id 取不到时传 {@code null}（{@code QuotaService} 会放行）：配额是成本控制、不是授权，
     * 能进到本方法说明 {@code hasRole('ADMIN')} 已经判过了。这与 {@code UserAdminController}
     * 里「取不到身份就 403」的口径不同，因为那边判的是「谁允许做」，这边判的是「还能做几次」。
     */
    @PostMapping("/{entityType}/{id}/generate")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.SERIES, allEntries = true)
    public ResponseEntity<ApiResponse<TranslationGenerationResponse>> generate(
            @PathVariable String entityType,
            @PathVariable Long id,
            @RequestParam(name = "force", defaultValue = "false") boolean force,
            Authentication authentication) {
        quotaService.checkTranslationQuota(currentUserId(authentication));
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

    /**
     * 读取机翻配置（API key **只回掩码**，永不下发明文）。
     *
     * <p>同时回 {@code settingsFile} / {@code settingsFileWritable}：后台据此提前告诉运维
     * "这台机器的配置目录不可写，保存会失败"，而不是等他填完 key 点保存才吃一个 400。
     */
    @GetMapping("/config")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<TranslationConfigResponse>> getConfig() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", settingsStore.snapshot()));
    }

    /**
     * 修改机翻配置：写入配置文件并**立即生效**（不重启后端）。
     *
     * <p><b>部分更新语义</b>：只改请求里给出的字段。{@code apiKey} 缺省或空白 = 不改；
     * 真要删除必须显式 {@code clearApiKey=true}（且要求同时关闭 {@code enabled}）。
     *
     * <p><b>为什么这里不重启也能生效</b>：配置直接写进 {@link TranslationProperties} 单例，
     * 下游都是每次现读。唯一的例外 base URL 由 provider 自己检测变化后重建客户端。
     *
     * <p><b>校验前置</b>：{@code enabled=true} 而最终没有 key 时直接 400——否则运营会保存成功、
     * 直到下次重启才发现服务起不来（fail-fast 是好事，但不该等到重启）。
     */
    @PutMapping("/config")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<TranslationConfigResponse>> updateConfig(
            @RequestBody(required = false) TranslationConfigRequest body) {
        if (body == null) {
            throw new BusinessException("缺少请求体：至少给出 enabled / apiKey / model / baseUrl 之一");
        }
        TranslationConfigResponse data = settingsStore.update(body);
        return ResponseEntity.ok(ApiResponse.success("已保存并生效", data));
    }

    /**
     * 用**当前生效配置**发一次最小请求（1 字段 1 目标语言，约几十 token）。
     *
     * <p>失败返回 HTTP 200 + {@code ok=false} + 上游原文：这是诊断，不是业务失败——
     * 运维要看的是"401 key 错"还是"402 余额不足"，不是一段 500 堆栈。
     *
     * <p>⚠️ 会真花钱（几厘）。前端按钮应只在保存后提示一次，别做轮询。
     */
    @PostMapping("/config/test")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<TranslationConfigTestResponse>> testConfig() {
        TranslationConfigTestResponse data = settingsStore.testConnection();
        return ResponseEntity.ok(ApiResponse.success(data.isOk() ? "连接正常" : "连接失败", data));
    }

    /** 按实体类型回管理端响应（含全部译文）——校对后前端要用它刷新。 */
    private Object fetchAdminResponse(TranslationEntityType type, Long id) {
        return switch (type) {
            // 停产 / 测试中也要能校对。不要改成 getPublishedProductById——那条对未发布态返回 404。
            case PRODUCT -> productQueryService.getProductById(id);
            case SERIES -> seriesService.getById(id);
            case NEWS -> newsService.getById(id);
            case CASE -> caseService.getById(id);
        };
    }

    /**
     * 当前调用者 id，取不到返回 {@code null}。
     *
     * <p>只认 {@link Authentication} 的 {@code User} 主体——{@code @WithMockUser} 与匿名认证给的是
     * 字符串 principal，强转会 {@code ClassCastException}（同一个坑见 {@code FileControllerTest:272}）。
     * 因此这里用 {@code instanceof} 模式匹配而不是直接强转。
     */
    private static Long currentUserId(Authentication authentication) {
        return authentication != null && authentication.getPrincipal() instanceof User user
                ? user.getId()
                : null;
    }
}
