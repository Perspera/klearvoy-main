package com.klearvoy.service.translation;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.translation.TranslationEntityType;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 把 {@link TranslationEntityType}（机翻侧的实体类型码）映射到 {@link TranslationStore}。
 *
 * <p><b>为什么需要它</b>：机翻编排服务按<b>运行时的字符串</b>（{@code "product"} / {@code "series"} /
 * {@code "news"} / {@code "case"}）工作，而 store 是<b>编译期的类型</b>。此前这个映射由编排服务里
 * 三处 {@code switch} 各自实现（装载 / 校对 / 落库），加第五个实体要同时改三处、且漏改一处
 * 只会在运行时暴露。集中到本类之后，映射是**唯一来源**，新增实体只需注册一个 store。
 *
 * <p><b>类型擦除的代价与它的边界</b>：四个 store 的泛型参数不同，注册表只能以
 * {@code TranslationStore<?, ?, ?, ?>} 持有。为了让调用方仍能写出类型安全的代码，共用的读写逻辑
 * 放在本类的静态泛型方法里（见 {@link #loadGrouped} / {@link #applyUpsert} /
 * {@link #validateLangs} / {@link #displayName}），接触 {@code ?} 的只有 {@link #storeOf} 一行。
 */
@Component
public class TranslationStoreRegistry {

    private final Map<TranslationEntityType, TranslationStore<?, ?, ?, ?>> stores;

    public TranslationStoreRegistry(ProductTranslationStore productStore,
                                    SeriesTranslationStore seriesStore,
                                    NewsTranslationStore newsStore,
                                    CaseTranslationStore caseStore) {
        Map<TranslationEntityType, TranslationStore<?, ?, ?, ?>> map = new HashMap<>();
        map.put(TranslationEntityType.PRODUCT, productStore);
        map.put(TranslationEntityType.SERIES, seriesStore);
        map.put(TranslationEntityType.NEWS, newsStore);
        map.put(TranslationEntityType.CASE, caseStore);
        this.stores = Map.copyOf(map);
    }

    /**
     * 取某个实体类型的 store。
     *
     * <p>取不到即**编程错误**（有人加了枚举常量却忘了注册）：抛 {@link IllegalStateException}
     * 而非 {@code BusinessException}——这不是调用方写错了路径变量，是本服务的装配漏了东西，
     * 应当以 500 暴露出来而不是伪装成 400。
     */
    @SuppressWarnings("unchecked")
    public <T, TR, TQ, TRESP> TranslationStore<T, TR, TQ, TRESP> storeOf(TranslationEntityType type) {
        TranslationStore<?, ?, ?, ?> store = stores.get(type);
        if (store == null) {
            throw new IllegalStateException(
                    "实体类型 " + type.code() + " 没有注册 TranslationStore——请检查 TranslationStoreRegistry 的构造器");
        }
        return (TranslationStore<T, TR, TQ, TRESP>) store;
    }

    /** 已注册的实体类型数量（供守卫测试断言"枚举有的都有 store"）。 */
    public int size() {
        return stores.size();
    }

    // ==================== 四实体共用的读写逻辑 ====================
    //
    // 这一段此前散落在 ProductService / SeriesService / NewsService / CaseService 四处，
    // 去掉实体名与变量名后逐字相同（架构评审报告 A-17 实测）。放在本类里之后，
    // 四个 Service 各自只剩一句委托。

    /**
     * 批量装载一批父实体的译文，按父 id 分组、按语言索引（一次查询，避免列表页 N+1）。
     *
     * <p>两个早退分支（空集合 / 全为 null 的 id）此前四个 Service 各写一遍，且**语义重要**：
     * 不早退就会拿空 {@code IN ()} 去查库。
     *
     * <p>内层用 {@link LinkedHashMap}——与改造前逐字一致，保持"同一条 SQL 返回的顺序即渲染顺序"。
     */
    public static <T, TR, TQ, TRESP> Map<Long, Map<String, TRESP>> loadGrouped(
            TranslationStore<T, TR, TQ, TRESP> store,
            Collection<T> owners) {
        if (owners == null || owners.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = owners.stream().map(store::ownerIdOf).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, TRESP>> grouped = new HashMap<>();
        for (TR row : store.findAllByOwnerIn(ids)) {
            grouped.computeIfAbsent(store.ownerIdOfRow(row), k -> new LinkedHashMap<>())
                    .put(store.langOf(row), store.toResponse(row));
        }
        return grouped;
    }

    /**
     * 按请求里的 translations 做 upsert / 删除（设计文档 §3.6 的语义）：
     * <ul>
     *   <li>键未出现 → 该语言不动；</li>
     *   <li>必填字段非空 → upsert（**新增行** review_status=reviewed；**已存在行保持原校对状态**）；</li>
     *   <li>必填字段为空 → 删除该语言行（zh/en 已在调用方的校验阶段拦下）。</li>
     * </ul>
     *
     * <p><b>"已存在行保持原状态"是条不变量</b>：编辑内容不改校对状态——否则"改个错别字"会把
     * 已校对打成待校对、前台该语言瞬间消失。此处只在 {@code row == null} 时设 reviewed。
     */
    public static <T, TR, TQ, TRESP> void applyUpsert(TranslationStore<T, TR, TQ, TRESP> store,
                                                       T owner,
                                                       Map<String, TQ> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, TR> existing = new LinkedHashMap<>();
        for (TR row : store.findAllByOwner(store.ownerIdOf(owner))) {
            existing.putIfAbsent(store.langOf(row), row);
        }

        for (Map.Entry<String, TQ> entry : requested.entrySet()) {
            String lang = entry.getKey();
            TQ req = entry.getValue();
            String required = store.requiredTextOfRequest(req);
            TR row = existing.get(lang);

            if (required.isEmpty()) {
                if (row != null) {
                    store.delete(row);
                }
                continue;
            }

            if (row == null) {
                row = store.newRow(owner, lang);
                // 手写新增 = 人工内容 = 已校对
                store.setStatus(row, ReviewStatus.REVIEWED);
            }
            store.setRequiredText(row, required);
            store.applyOptionalFields(row, req);
            store.save(row);
        }
    }

    /**
     * 校验请求里的语言码都在白名单内；不在 → 400（避免写入"永远读不到"的死数据）。
     *
     * <p>四个 Service 此前各写一遍。放在这里是因为它和译文写入是同一件事的两半——
     * 分开就又会漂移。
     */
    public static <TQ> void validateLangs(Map<String, TQ> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

    /**
     * 操作日志用的显示名：优先 zh，其次 en，再回退 {@code (未命名)}。
     *
     * <p>入参就是 {@link #loadGrouped} 的返回值（单实体时传
     * {@code loadGrouped(store, List.of(owner))} 并取该 owner 的一行）。
     */
    public static <T, TR, TQ, TRESP> String displayName(
            TranslationStore<T, TR, TQ, TRESP> store,
            Map<Long, Map<String, TRESP>> grouped,
            Long ownerId) {
        Map<String, TRESP> byLang = grouped.getOrDefault(ownerId, Map.of());
        for (String lang : List.of("zh", "en")) {
            String text = store.requiredTextOfResponse(byLang.get(lang));
            if (text != null && !text.isBlank()) {
                return text;
            }
        }
        return "(未命名)";
    }
}
