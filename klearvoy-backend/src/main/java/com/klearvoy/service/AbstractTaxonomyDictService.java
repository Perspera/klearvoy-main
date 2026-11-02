package com.klearvoy.service;

import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.TaxonomyDictRequest;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.entity.TaxonomyDictEntity;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.TaxonomyDictRepository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
import java.util.function.Supplier;

/**
 * 类目 / 风格系列 / 表面处理三个字典服务的公共骨架（CRUD 五方法 + 编码归一 + 语言码校验）。
 *
 * <p><b>为什么抽</b>：三个服务的主表同构（{@code code} + {@code sort_order} + {@code @Version}，
 * 见 {@link TaxonomyDictEntity}），请求类型共用 {@link TaxonomyDictRequest}，CRUD 五方法此前是
 * 逐行复制——唯一的差异是类型、文案和日志标识。复制三份的真实代价不是行数，而是
 * <b>改一处要改三处</b>：修一个 {@code existsByCode} 的判断顺序得同步改三个文件。
 *
 * <p><b>译文部分刻意不在本类</b>：{@code applyTranslations} 的语义是各表自己的兼容口径
 * （尤其「写不写父表遗留列」逐表不同），抽错的症状是"后台改名了、前台还是旧名"且不报错。
 * 故译文装载 / 校验 / 写入仍由子类实现，本类只通过下面 7 个抽象方法调用它们。
 *
 * <p><b>不覆盖材质 / 安装方式</b>：那两张表带 {@code name} 遗留列且写译文要回写父列，
 * 另有一套 {@code Dict*} 请求/响应类型与不同的排序口径，不在本骨架的抽象范围内。
 *
 * @param <E>    字典主表实体
 * @param <TRES> 译文响应类型（{@code XxxTranslationResponse}）
 * @param <RESP> 字典响应类型（{@code XxxResponse}）
 */
public abstract class AbstractTaxonomyDictService<E extends TaxonomyDictEntity, TRES, RESP> {

    private final TaxonomyDictRepository<E> repository;
    private final OperationLogService logService;
    private final Supplier<E> factory;
    private final BiFunction<E, Map<String, TRES>, RESP> responseFactory;

    /**
     * @param repository      本字典的主表仓储
     * @param logService      操作日志
     * @param factory         空实体工厂（{@code Xxx::new}），避免反射造对象
     * @param responseFactory 响应组装（{@code XxxResponse::fromEntity}），签名与
     *                        {@code (E, Map<String, TRES>) -> RESP} 天然吻合
     */
    protected AbstractTaxonomyDictService(TaxonomyDictRepository<E> repository,
                                          OperationLogService logService,
                                          Supplier<E> factory,
                                          BiFunction<E, Map<String, TRES>, RESP> responseFactory) {
        this.repository = repository;
        this.logService = logService;
        this.factory = factory;
        this.responseFactory = responseFactory;
    }

    /**
     * 字典元信息。
     *
     * @param label     异常与日志用的名称（如「产品类目」）
     * @param codeNoun  「编码不能为空 / 编码已存在」文案里的主语（如「类目」）——与 label
     *                  不必相同：产品类目沿用「类目编码…」的既有文案，换掉会改变 400 提示
     * @param logType  操作日志的实体标识（如 {@code PRODUCT_CATEGORY}）
     */
    protected record DictMeta(String label, String codeNoun, String logType) {
    }

    /** 子类提供自己的元信息。 */
    protected abstract DictMeta meta();

    // ==================== 译文钩子（实现留在子类）====================

    /** 批量装载译文：实体 id → (语言 → 译文响应)。 */
    protected abstract Map<Long, Map<String, TRES>> loadTranslations(Collection<E> entities);

    /** 装载单个实体的译文（语言 → 译文响应）。 */
    protected abstract Map<String, TRES> translationsOf(E entity);

    /** 取展示名：zh 优先，其次 en，都空则「(未命名)」。 */
    protected abstract String displayName(Map<String, TRES> translations);

    /** 创建前的译文校验（中文名必填等）。 */
    protected abstract void validateForCreate(Map<String, TaxonomyTranslationRequest> translations);

    /** 更新前的译文校验（已给出的语言不得清空等）。 */
    protected abstract void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations);

    /** 增删改译文行。 */
    protected abstract void applyTranslations(E entity, Map<String, TaxonomyTranslationRequest> translations);

    /** 删除该实体的全部译文行（先于删主表行，避开外键）。 */
    protected abstract void deleteTranslations(Long id);

    /**
     * 主表行被产品引用的数量。默认 0（无产品外键的字典不用覆写）。
     *
     * <p><b>为什么需要这一道</b>：{@code products.category_id} / {@code products.style_id} 的外键是
     * {@code ON DELETE SET NULL}（V14），删除字典**不会报错**，只会把 N 个产品的归类静默清空；
     * 而 V24 只把 {@code series_id} 改成了 RESTRICT。故必须在删除前显式计数并拒绝，把"静默丢关联"
     * 变成可解释的 400。此处按**全部**产品计数（含软删除行）：物理删除主表行时外键仍会改动
     * 已删产品的历史行，历史归类不应被这样抹掉。
     */
    protected long countProductReferences(Long id) {
        return 0;
    }

    // ==================== 读 ====================

    public List<RESP> getAll() {
        List<E> all = repository.findAllByOrderBySortOrderAscIdAsc();
        Map<Long, Map<String, TRES>> translations = loadTranslations(all);
        return all.stream()
                .map(e -> responseFactory.apply(e, translations.getOrDefault(e.getId(), Collections.emptyMap())))
                .collect(java.util.stream.Collectors.toList());
    }

    public RESP getById(Long id) {
        E entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(meta().label(), "id", id));
        return responseFactory.apply(entity, translationsOf(entity));
    }

    // ==================== 写 ====================

    @Transactional
    public RESP create(TaxonomyDictRequest request) {
        String code = normalizeCode(request.getCode());
        if (code == null) {
            throw new BusinessException(meta().codeNoun() + "编码不能为空");
        }
        if (repository.existsByCode(code)) {
            throw new BusinessException(meta().codeNoun() + "编码已存在：" + code);
        }
        validateForCreate(request.getTranslations());

        E entity = factory.get();
        entity.setCode(code);
        entity.setSortOrder(request.getSortOrder() == null ? 0 : request.getSortOrder());
        E saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, TRES> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.logAfterCommit("CREATE", meta().logType(), saved.getId(), name,
                "创建" + meta().label() + "：" + name);
        return responseFactory.apply(saved, translations);
    }

    @Transactional
    public RESP update(Long id, TaxonomyDictRequest request) {
        E entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(meta().label(), "id", id));
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getCode() != null) {
            String code = normalizeCode(request.getCode());
            if (code == null) {
                throw new BusinessException(meta().codeNoun() + "编码不能为空");
            }
            // 自己不算冲突：编码没变时不必查库。
            if (!code.equals(entity.getCode()) && repository.existsByCode(code)) {
                throw new BusinessException(meta().codeNoun() + "编码已存在：" + code);
            }
            entity.setCode(code);
        }
        if (request.getSortOrder() != null) {
            entity.setSortOrder(request.getSortOrder());
        }

        E saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, TRES> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.logAfterCommit("UPDATE", meta().logType(), saved.getId(), name,
                "更新" + meta().label() + "：" + name);
        return responseFactory.apply(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException(meta().label(), "id", id);
        }
        long inUse = countProductReferences(id);
        if (inUse > 0) {
            throw new BusinessException(meta().label() + "仍被 " + inUse + " 个产品使用，无法删除");
        }
        deleteTranslations(id);
        repository.deleteById(id);
        logService.logAfterCommit("DELETE", meta().logType(), id, null, "删除" + meta().label() + " (ID: " + id + ")");
    }

    // ==================== 共用小工具 ====================

    /**
     * 归一化编码：去空白；空串返回 null（调用方转 400）。
     *
     * <p>与材质 / 安装方式不同：那两张表直接用原始 code，本组三个字典一直是 trim 口径。
     */
    private static String normalizeCode(String raw) {
        if (raw == null) {
            return null;
        }
        String code = raw.trim();
        return code.isEmpty() ? null : code;
    }

    /** 语言码白名单校验（三处原本逐字相同）。 */
    protected static void validateLangs(Map<String, TaxonomyTranslationRequest> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

    /** 某语言的名称是否缺失（三处原本逐字相同）。 */
    protected static boolean hasBlankName(Map<String, TaxonomyTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        TaxonomyTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getName() == null || entry.getName().isBlank();
    }
}
