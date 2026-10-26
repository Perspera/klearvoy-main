package com.klearvoy.entity;

/**
 * 类目 / 风格系列 / 表面处理三个字典主表的公共形状。
 *
 * <p><b>为什么存在</b>：这三张表结构与语义同构——{@code code}（语言无关唯一业务键）+
 * {@code sort_order}（展示顺序）+ {@code @Version}（乐观锁），名称一律住在各自的
 * {@code *_translations} 表。服务层随之逐行同构，抽公共骨架
 * （{@link com.klearvoy.service.AbstractTaxonomyDictService}）需要一组统一的访问器；
 * Java 没有结构化类型，只能落成显式接口。
 *
 * <p>实现方是 JPA 实体，本接口<b>不参与映射</b>：不加字段、不改列、不影响 DDL。
 * 访问器全部由 Lombok {@code @Getter / @Setter} 生成，实现方只需在类声明上补
 * {@code implements}。
 *
 * <p><b>不覆盖材质 / 安装方式</b>：那两张表还留着 {@code name} 遗留列（公开读从它取值），
 * 写译文时要同步回写父列，形状不同，故不进本契约。
 */
public interface TaxonomyDictEntity {

    /** 主键。 */
    Long getId();

    /** 乐观锁版本号（{@code @Version}）。 */
    Long getVersion();

    /** 语言无关的唯一业务键。 */
    String getCode();

    /** 改编码。 */
    void setCode(String code);

    /** 改展示顺序。 */
    void setSortOrder(Integer sortOrder);
}
