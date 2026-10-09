package com.klearvoy.service.translation;

import com.klearvoy.common.ReviewStatus;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 一个"带译文表的实体"的读写接缝（泛型翻译存储）。
 *
 * <p><b>为什么存在</b>：产品 / 系列 / 新闻 / 案例四个 Service 各写过一份
 * {@code loadTranslations} 与 {@code applyTranslations}，两两之间在"去掉实体名与变量名之后"
 * 逐字相同（架构评审报告 A-17 实测：{@code loadTranslations} 强归一化后差异 0/15，
 * {@code applyTranslations} 的脚手架 100% 相同，重复量 ≈192 行）。差异**只在两个点上**：
 * 字段叫什么（{@code name} 还是 {@code title}）、字段有几个（2 个还是 3 个）。把这两个点
 * 抽成本接口的方法，四个 Service 的翻译读写就只剩一句委托。
 *
 * <p><b>它不是 repository 的包装</b>：本接口描述的是"这个实体的译文怎么读、怎么写"，
 * 属于 Service 层的策略；具体落到哪张表、哪个仓储由实现决定。
 *
 * <p><b>四个泛型参数</b>：
 * <ul>
 *   <li>{@code T} —— 父实体（{@code Product} / {@code Series} / …）；</li>
 *   <li>{@code TR} —— 译文行实体（{@code ProductTranslation} / …）；</li>
 *   <li>{@code TQ} —— 写入请求里的单语言条目（{@code ProductTranslationRequest} / …）；</li>
 *   <li>{@code TRESP} —— 对外响应 DTO（{@code ProductTranslationResponse} / …）。</li>
 * </ul>
 *
 * <p><b>不覆盖字典类实体</b>（材质 / 安装方式 / 产品类目 / 产品风格 / 表面处理）：那五个的
 * 写入语义**确实不同**——写入请求只带"名称"一个字段、语言白名单在写入路径上单独校验、
 * 且 {@code zh} 要同步回父表的遗留列。它们不是这份重复的一部分，见跟踪表的登记。
 */
public interface TranslationStore<T, TR, TQ, TRESP> {

    /**
     * 机翻字段表里各字段的键名——与 {@code TranslationEntityType} 声明的字段名必须逐字一致
     * （那边是唯一来源，这里只是常量视图）。{@link #applyFields} 按这些键取值。
     */
    String FIELD_NAME = "name";
    String FIELD_TITLE = "title";
    String FIELD_DESCRIPTION = "description";
    String FIELD_SUMMARY = "summary";
    String FIELD_CONTENT = "content";

    // ==================== 父实体 ====================

    /**
     * 按 id 取父实体；不存在返回 {@link Optional#empty()}。
     *
     * <p>调用方据此抛 {@code ResourceNotFoundException}（→ 404）——是否 404 由调用方决定，
     * 因为"取译文"与"生成译文"对不存在的父实体要求的文案与错误码不同。
     */
    Optional<T> findOwner(Long ownerId);

    /** 父实体的 id（用于装载与日志）。 */
    Long ownerIdOf(T owner);

    /**
     * 新建一行译文并挂到父实体上（**不落库**，由调用方 {@link #save}）。
     * 只设父关联与语言，字段值由调用方填。
     */
    TR newRow(T owner, String lang);

    // ==================== 译文行 ====================

    /** 单实体的全部译文行。 */
    List<TR> findAllByOwner(Long ownerId);

    /** 批量装载（一次查询，避免列表页 N+1）。 */
    List<TR> findAllByOwnerIn(Collection<Long> ownerIds);

    /** 该行所属父实体的 id——读 LAZY 代理的标识符，不触发额外查询。 */
    Long ownerIdOfRow(TR row);

    /** 该行的语言码。 */
    String langOf(TR row);

    /** 该行的校对状态。 */
    ReviewStatus statusOf(TR row);

    /** 覆盖该行的校对状态。 */
    void setStatus(TR row, ReviewStatus status);

    /** 该行的可译字段（{@code field → 值}）——必填字段在前，为空的字段不放入。 */
    Map<String, String> fieldsOf(TR row);

    /** 该行的必填字段值（{@code name} 或 {@code title}）。 */
    String requiredTextOf(TR row);

    /** 写入请求条目的必填字段值（{@code name} 或 {@code title}），null → 空串。 */
    String requiredTextOfRequest(TQ request);

    /** 把请求条目的可选字段写进译文行（{@code description} / {@code summary+content}）。 */
    void applyOptionalFields(TR row, TQ request);

    /** 把必填字段写进译文行（已 trim 的非空值）。 */
    void setRequiredText(TR row, String text);

    /**
     * 把<b>机翻校验后的整份字段表</b>写进译文行（{@code field → 值}）。
     *
     * <p>与 {@link #applyOptionalFields} 的区别：那个写的是调用方请求对象（写路径，
     * 走 getter），这个写的是校验器产出的字符串表（机翻路径，走 {@code Map}）。两条路径的
     * 字段名一致（都由 {@code TranslationEntityType} 定义），但取值方式不同，故分开两个方法
     * 而不是逼实现做类型判断。
     */
    void applyFields(TR row, Map<String, String> fields);

    /** 把译文行映射成对外响应 DTO。 */
    TRESP toResponse(TR row);

    /**
     * 从<b>响应 DTO</b> 里取必填字段值（用于显示名）。
     *
     * <p>与 {@link #requiredTextOf} 的差别只在入参类型：日志显示名是在装配完
     * {@code Map<语言, 响应DTO>} 之后算的，多绕一次实体没有必要。
     */
    String requiredTextOfResponse(TRESP response);

    /** 落库（新增或更新）。 */
    void save(TR row);

    /** 删除该译文行。 */
    void delete(TR row);
}
