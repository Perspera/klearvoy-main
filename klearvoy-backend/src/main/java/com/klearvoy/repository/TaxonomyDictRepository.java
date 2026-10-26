package com.klearvoy.repository;

import com.klearvoy.entity.TaxonomyDictEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.NoRepositoryBean;

import java.util.List;

/**
 * 类目 / 风格系列 / 表面处理三个字典主表仓储的公共形状。
 *
 * <p>三个仓储本来各写一遍完全相同的 {@code existsByCode} 与
 * {@code findAllByOrderBySortOrderAscIdAsc}（连 javadoc 都一样），只是泛型不同。
 * 提到本接口后，子接口只剩各自独有的 {@code findByCode}。
 *
 * <p>{@link NoRepositoryBean} 必需：本接口不带实体类型，Spring Data 不能为它创建实现；
 * 派生查询按子接口绑定的实体解析（{@code code} 三表都有）。
 *
 * <p>本接口<b>只服务服务层骨架</b>，不改变任何已有查询的语义。
 */
@NoRepositoryBean
public interface TaxonomyDictRepository<E extends TaxonomyDictEntity>
        extends JpaRepository<E, Long> {

    /** 编码是否已被占用。 */
    boolean existsByCode(String code);

    /** 字典列表按展示顺序返回（sort_order 升序，并列用 id 兜底保证确定顺序）。 */
    List<E> findAllByOrderBySortOrderAscIdAsc();
}
