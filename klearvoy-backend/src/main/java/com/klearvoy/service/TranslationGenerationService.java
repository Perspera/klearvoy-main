package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.dto.response.TranslationGenerationResponse;
import com.klearvoy.dto.response.TranslationUsage;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.exception.TranslationInProgressException;
import com.klearvoy.exception.TranslationNotConfiguredException;
import com.klearvoy.service.translation.TranslationStore;
import com.klearvoy.service.translation.TranslationStoreRegistry;
import com.klearvoy.translation.TranslationEntityType;
import com.klearvoy.translation.TranslationProperties;
import com.klearvoy.translation.TranslationProvider;
import com.klearvoy.translation.TranslationRequest;
import com.klearvoy.translation.TranslationResponseValidator;
import com.klearvoy.translation.TranslationResult;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 机翻编排（设计文档 §4.3）：{@code generate(entityType, id, force)} →
 * 取源文本（zh 优先，缺则 en）→ 调 provider → 校验 → 落 {@code draft} → 报告。
 *
 * <p><b>四实体通用</b>：{@link TranslationEntityType} 决定字段集；本服务按类型分派到对应
 * 仓储（产品/系列/新闻/案例各自的翻译表）。
 *
 * <p><b>只写 draft、绝不覆盖 reviewed</b>（§3.3 / §7）：
 * <ul>
 *   <li>目标语言 = 9 种非源语言中"**缺失或 draft**"的——{@code reviewed} 的语言**根本不进目标**；</li>
 *   <li>落库时还有**第二道防线**：若某行已是 {@code reviewed}（理论上不该发生），直接跳过，不覆盖。</li>
 * </ul>
 * {@code force} 参数：文档对它的定义只有一条**否定式**保证——"force=true 仍不覆盖 reviewed，只覆盖 draft"。
 * 结合"默认即含 draft"（§4.3），force 在目标语言选择上**不产生额外集合**；保留该参数以表达调用意图，
 * 并在落库处作为"绝不覆盖 reviewed"这条不变量的一部分（见 {@link #persistAll}）。
 *
 * <p><b>并发</b>：内存级 per-entity 在途锁（键 = {@code entityType + ':' + id}）；同一实体并发生成 → 409。
 * ⚠️ 多实例部署时该锁**不跨实例**（后续可换 DB/分布式锁，文档 §7 已标注）。
 *
 * <p><b>事务边界</b>：本方法**不加** {@code @Transactional}——一次机翻包含最长 60s 的上游 HTTP 调用，
 * 若包在一个事务里，会在整个调用期间占着一条数据库连接。落库按语言粒度各自成事务，
 * 与"部分成功落库"（§7）的语义天然吻合。
 */
@Slf4j
@Service
public class TranslationGenerationService {

    private final TranslationProvider provider;
    private final TranslationProperties properties;
    private final TranslationResponseValidator validator;
    private final TranslationStoreRegistry registry;

    private final OperationLogService logService;

    /** per-entity 在途锁（键 = entityType:id）。多实例部署下不跨实例。 */
    private final ConcurrentHashMap<String, Boolean> inFlight = new ConcurrentHashMap<>();

    public TranslationGenerationService(TranslationProvider provider,
                                        TranslationProperties properties,
                                        TranslationResponseValidator validator,
                                        TranslationStoreRegistry registry,
                                        OperationLogService logService) {
        this.provider = provider;
        this.properties = properties;
        this.validator = validator;
        this.registry = registry;
        this.logService = logService;
    }

    // ==================== 生成 ====================

    /**
     * 为一个实体的"缺失或 draft"语言生成机翻草稿。
     *
     * @param entityType {@code product|series|news|case}
     * @param id         实体 id
     * @param force      见类注释；不改变"绝不覆盖 reviewed"这条不变量
     * @return 逐语言结果（generated / skippedReviewed / failed）+ usage
     * @throws TranslationNotConfiguredException 机翻未启用（→ 503）
     * @throws TranslationInProgressException    同实体并发生成（→ 409）
     */
    public TranslationGenerationResponse generate(String entityType, Long id, boolean force) {
        if (!properties.isEnabled()) {
            throw new TranslationNotConfiguredException(
                    "机翻功能未启用（translation.enabled=false）：请在服务端配置并启用后再试。");
        }
        TranslationEntityType type = TranslationEntityType.fromCode(entityType);

        String lockKey = entityType + ":" + id;
        if (inFlight.putIfAbsent(lockKey, Boolean.TRUE) != null) {
            throw new TranslationInProgressException("该内容的翻译任务正在进行中，请稍候再试。");
        }
        try {
            return doGenerate(type, id, force);
        } finally {
            inFlight.remove(lockKey);
        }
    }

    private TranslationGenerationResponse doGenerate(TranslationEntityType type, Long id, boolean force) {
        EntityContext context = loadContext(type, id);
        if (context.sourceLang() == null) {
            throw new BusinessException("缺少中文或英文原文，无法机翻（请先补全 zh 或 en 内容）");
        }

        // 目标语言：9 种非源语言中"缺失或 draft"的；reviewed 的**不进目标**。
        List<String> targets = new ArrayList<>();
        List<String> skippedReviewed = new ArrayList<>();
        for (String lang : SupportedLangs.ORDERED) {
            if (lang.equals(context.sourceLang())) {
                continue;
            }
            ExistingRow row = context.existing().get(lang);
            if (row == null) {
                targets.add(lang);
            } else if (row.status() == ReviewStatus.REVIEWED) {
                skippedReviewed.add(lang);
            } else {
                // draft：默认也重译（§4.3 "缺失或 draft"）。
                targets.add(lang);
            }
        }

        if (targets.isEmpty()) {
            // 全部已校对 → 空结果（§4.3 alt 分支），不调用上游。
            return new TranslationGenerationResponse(
                    new LinkedHashMap<>(), skippedReviewed, new LinkedHashMap<>(),
                    TranslationUsage.empty(provider.name()));
        }

        TranslationRequest request = new TranslationRequest(
                context.sourceLang(), context.sourceFields(), targets, type.code());
        TranslationResult result = provider.translate(request);

        TranslationResponseValidator.Validated validated =
                validator.validate(type, targets, result.translations());

        persistAll(type, id, validated.valid());

        logService.log("TRANSLATE", type.code().toUpperCase(), id, context.displayName(),
                "机翻生成：" + type.code() + " #" + id
                        + " provider=" + provider.name()
                        + " model=" + (result.usage() == null ? properties.getModel() : result.usage().model())
                        + " generated=" + validated.valid().keySet()
                        + " skippedReviewed=" + skippedReviewed
                        + " failed=" + validated.failed()
                        + " tokens=" + (result.usage() == null ? "n/a" : result.usage().totalTokens()));

        return new TranslationGenerationResponse(
                validated.valid(), skippedReviewed, validated.failed(), result.usage());
    }

    // ==================== 校对（显式动作）====================

    /**
     * 显式校对动作：{@code approved=true} → {@code reviewed}；{@code approved=false} → {@code draft}
     * （可撤销、可审计）。与"保存内容"分离——避免"改个错别字就自动通过校对"。
     *
     * @throws BusinessException         未知实体类型 / 不支持的语言码（→ 400）
     * @throws ResourceNotFoundException 该语言行不存在（→ 404）
     */
    @Transactional
    public void review(String entityType, Long id, String lang, boolean approved) {
        TranslationEntityType type = TranslationEntityType.fromCode(entityType);
        if (!SupportedLangs.isSupported(lang)) {
            throw new BusinessException("不支持的语言代码：" + lang);
        }
        ReviewStatus target = approved ? ReviewStatus.REVIEWED : ReviewStatus.DRAFT;
        String displayName = applyReview(type, id, lang, target);
        logService.log(approved ? "REVIEW" : "UNREVIEW", type.code().toUpperCase(), id, displayName,
                (approved ? "校对通过" : "撤销校对") + "：" + type.code() + " #" + id + " [" + lang + "]");
    }

    /** 定位该语言行并改其校对状态；返回实体显示名（供日志）。 */
    private String applyReview(TranslationEntityType type, Long id, String lang, ReviewStatus target) {
        TranslationStore<Object, Object, Object, Object> store = storeOf(type);
        store.findOwner(id).orElseThrow(() -> new ResourceNotFoundException(entityLabel(type), "id", id));

        Map<String, Object> rows = new LinkedHashMap<>();
        for (Object r : store.findAllByOwner(id)) {
            rows.put(store.langOf(r), r);
        }
        Object row = rows.get(lang);
        if (row == null) {
            throw new ResourceNotFoundException(entityLabel(type) + "译文", "lang", lang);
        }
        store.setStatus(row, target);
        store.save(row);
        return displayName(rows, type, store);
    }
    // ==================== 装载（源文本 + 现有译文）====================

    private EntityContext loadContext(TranslationEntityType type, Long id) {
        TranslationStore<Object, Object, Object, Object> store = storeOf(type);
        store.findOwner(id).orElseThrow(() -> new ResourceNotFoundException(entityLabel(type), "id", id));

        Map<String, ExistingRow> existing = new LinkedHashMap<>();
        for (Object r : store.findAllByOwner(id)) {
            existing.put(store.langOf(r),
                    new ExistingRow(store.statusOf(r), store.fieldsOf(r)));
        }

        String sourceLang = resolveSourceLang(existing, type);
        Map<String, String> sourceFields = sourceLang == null
                ? Map.of()
                : existing.get(sourceLang).fields();
        return new EntityContext(existing, sourceLang, sourceFields, displayName(existing, type));
    }

    /** 源语言：优先 zh（中文是主数据），缺则 en；两者都无有效必填字段 → null。 */
    private String resolveSourceLang(Map<String, ExistingRow> existing, TranslationEntityType type) {
        for (String lang : List.of("zh", "en")) {
            ExistingRow row = existing.get(lang);
            if (row != null && isNotBlank(row.fields().get(type.requiredField()))) {
                return lang;
            }
        }
        return null;
    }

    /** 操作日志用的显示名：优先 zh，其次 en，再回退 (未命名)。 */
    private String displayName(Map<String, ExistingRow> existing, TranslationEntityType type) {
        for (String lang : List.of("zh", "en")) {
            ExistingRow row = existing.get(lang);
            if (row != null) {
                String value = row.fields().get(type.requiredField());
                if (isNotBlank(value)) {
                    return value;
                }
            }
        }
        return "(未命名)";
    }

    /** 校对路径的显示名：已有的是实体行（不是 ExistingRow 快照），直接问 store 取必填文本。 */
    private static String displayName(Map<String, Object> rows,
                                      TranslationEntityType type,
                                      TranslationStore<Object, Object, Object, Object> store) {
        for (String lang : List.of("zh", "en")) {
            Object row = rows.get(lang);
            if (row == null) {
                continue;
            }
            String value = store.requiredTextOf(row);
            if (isNotBlank(value)) {
                return value;
            }
        }
        return "(未命名)";
    }

    // ==================== 落库（draft，绝不覆盖 reviewed）====================

    /**
     * 按语言粒度把通过校验的译文落成 {@code draft}。
     *
     * <p><b>第二道防线</b>：即便某语言因计算误差进了 {@code valid}，只要库里那行已是
     * {@code reviewed}，就**跳过不写**——"绝不覆盖已校对内容"这条不变量在此处硬兜底。
     * （这也是本批最易埋 bug 处：删掉这里的判断，机翻就会冲掉人工已校对内容。）
     *
     * <p><b>包级可见</b>（非 {@code private}）：第二道防线在正常流程下不可达（目标语言已排除
     * {@code reviewed}），只有直接调用本方法、构造"含 reviewed 行的 valid"才能覆盖到它——
     * 这正是"删掉 skip-reviewed 判断就会让对应测试变红"的变异测试所依赖的接缝。
     */
    void persistAll(TranslationEntityType type, Long id, Map<String, Map<String, String>> valid) {
        if (valid.isEmpty()) {
            return;
        }
        TranslationStore<Object, Object, Object, Object> store = storeOf(type);

        Map<String, Object> rows = new LinkedHashMap<>();
        for (Object r : store.findAllByOwner(id)) {
            rows.put(store.langOf(r), r);
        }
        for (Map.Entry<String, Map<String, String>> entry : valid.entrySet()) {
            Object row = rows.get(entry.getKey());
            if (row != null && store.statusOf(row) == ReviewStatus.REVIEWED) {
                continue;
            }
            if (row == null) {
                row = store.newRow(store.findOwner(id)
                        .orElseThrow(() -> new ResourceNotFoundException(entityLabel(type), "id", id)), entry.getKey());
            }
            store.setStatus(row, ReviewStatus.DRAFT);
            store.applyFields(row, entry.getValue());
            store.save(row);
        }
    }

    // ==================== 小工具 ====================

    /** 实体中文名（错误信息用）。与 TranslationEntityType 的 code 一一对应。 */
    private static String entityLabel(TranslationEntityType type) {
        return switch (type) {
            case PRODUCT -> "产品";
            case SERIES -> "系列";
            case NEWS -> "新闻";
            case CASE -> "案例";
        };
    }

    /** 取某个实体类型的 store，并统一成 Object 泛型视图（类型擦除处只此一行）。 */
    @SuppressWarnings("unchecked")
    private TranslationStore<Object, Object, Object, Object> storeOf(TranslationEntityType type) {
        return (TranslationStore<Object, Object, Object, Object>) (TranslationStore<?, ?, ?, ?>)
                registry.storeOf(type);
    }

    private static boolean isNotBlank(String value) {
        return value != null && !value.isBlank();
    }

    /** 某实体现有译文行的快照：校对状态 + 字段值（供源选择与显示名用）。 */
    private record ExistingRow(ReviewStatus status, Map<String, String> fields) {
    }

    /** 一次生成的上下文：现有译文 + 源语言 + 源字段 + 显示名。 */
    private record EntityContext(Map<String, ExistingRow> existing,
                                 String sourceLang,
                                 Map<String, String> sourceFields,
                                 String displayName) {
    }
}
