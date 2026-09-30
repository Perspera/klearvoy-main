package com.klearvoy.config;

/** 缓存名称常量（字典列表缓存），供注解与兜底清理统一引用。 */
public final class CacheNames {

    private CacheNames() {
    }

    public static final String SERIES = "series";
    public static final String MATERIALS = "materials";
    public static final String INSTALLATION_METHODS = "installationMethods";

    /** 产品类目字典（8 类）列表缓存。 */
    public static final String PRODUCT_CATEGORIES = "productCategories";

    /** 产品风格系列字典（8 个）列表缓存。注意与结构系列 {@link #SERIES} 是两份不同缓存。 */
    public static final String PRODUCT_STYLES = "productStyles";

    /** 表面处理/颜色字典列表缓存。 */
    public static final String SURFACE_FINISHES = "surfaceFinishes";
}
