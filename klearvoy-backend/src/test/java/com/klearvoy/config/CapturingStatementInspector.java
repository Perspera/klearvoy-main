package com.klearvoy.config;

import org.hibernate.resource.jdbc.spi.StatementInspector;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 测试用 {@link StatementInspector}：把 Hibernate 真正发给 JDBC 的 SQL 原文抓下来，
 * 供守卫断言"物理列名到底有没有被引用"。
 *
 * <p><b>为什么用静态集合</b>：Hibernate 通过配置里的**类名**反射实例化本类
 * （{@code hibernate.session_factory.statement_inspector}），拿不到 Spring 容器，
 * 也无法注入构造参数。静态成员在这里是刻意的、且仅在测试作用域内。
 *
 * <p><b>为什么这能测出 MySQL 专属缺陷</b>：列名有没有被引用，是**映射元数据**决定的
 * （{@code @Column.name} 带不带反引号），与运行在哪个方言上无关——Hibernate 只是把
 * 已标记为"需要引用"的名字按方言的引用符输出。所以在 H2 上抓到的 INSERT 里，
 * {@code sensitive} 是否被引用，与 MySQL 上完全同构：修复前是裸列名，修复后是被引用的。
 */
public class CapturingStatementInspector implements StatementInspector {

    private static final List<String> CAPTURED = new CopyOnWriteArrayList<>();

    @Override
    public String inspect(String sql) {
        CAPTURED.add(sql);
        return sql;
    }

    /** 清空已捕获的 SQL（每个用例开始前调用）。 */
    public static void clear() {
        CAPTURED.clear();
    }

    /** 已捕获 SQL 的快照。 */
    public static List<String> snapshot() {
        return List.copyOf(CAPTURED);
    }
}
