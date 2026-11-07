/**
 * 本文件由 `npm run contract:gen` 从 `contract/openapi.json` 生成 —— **不要手改**。
 * 契约变更流程：改后端 → `npm run contract:pull`（连运行中的后端，需 ADMIN）→
 * `npm run contract:gen` → 提交 contract/openapi.json 与 lib/api-types.ts 两个文件。
 *
 * 为什么要有这层：此前这些类型是手写在 `lib/api.ts` 里的，与后端契约漂移时没有任何报错，
 * 只会在运行时表现为"字段是 undefined"，或逼调用方写 `as unknown as` 把类型系统关掉。
 * 生成之后，契约漂移会变成 `tsc` 错误。
 *
 * 守卫：lib/api-contract.test.ts（产物与快照必须同步 + 关键字段必须在场）。
 */
export interface paths {
    "/api/admin/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAllCases"];
        put?: never;
        post: operations["createCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/cases/deleted": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getDeletedCases"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/cases/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getCase"];
        put: operations["updateCase"];
        post?: never;
        delete: operations["deleteCase"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/cases/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["restoreCase"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/health/readiness": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["adminReadiness"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/dashboard/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["summary"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getLogs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/news": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAllNews"];
        put?: never;
        post: operations["createNews"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/news/deleted": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getDeletedNews"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/news/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getNews"];
        put: operations["updateNews"];
        post?: never;
        delete: operations["deleteNews"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/news/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["restoreNews"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/mail/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getMailConfig"];
        put: operations["updateMailConfig"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getSettings"];
        put: operations["updateSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/translations/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getConfig"];
        put: operations["updateConfig"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/translations/config/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["testConfig"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/translations/providers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["providers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/translations/{entityType}/{id}/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["generate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/translations/{entityType}/{id}/{lang}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["review"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listUsers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/pending-count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPendingCount"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getUser"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["resetPassword"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}/role": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["updateRole"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/admin/users/{id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["updateStatus"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getCurrentUser"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["register"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/contacts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAllContacts"];
        put?: never;
        post: operations["createContact"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/contacts/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["exportContacts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/contacts/status/{status}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getContactsByStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/contacts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getContactById"];
        put: operations["updateContact"];
        post?: never;
        delete: operations["deleteContact"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getFilesByBusinessType"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/files/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllFiles"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/files/batch-upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["batchUpload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/files/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["uploadFile"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/files/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getFileById"];
        put?: never;
        post?: never;
        delete: operations["deleteFile"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/files/{id}/download-url": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getDownloadUrl"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/installation-methods": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAll_5"];
        put?: never;
        post: operations["create_5"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/installation-methods/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin_6"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/installation-methods/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["update_5"];
        post?: never;
        delete: operations["delete_5"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/materials": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAll_4"];
        put?: never;
        post: operations["create_4"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/materials/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin_5"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/materials/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["update_4"];
        post?: never;
        delete: operations["delete_4"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/product-categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAll_3"];
        put?: never;
        post: operations["create_3"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/product-categories/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin_4"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/product-categories/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["update_3"];
        post?: never;
        delete: operations["delete_3"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/product-styles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAll_2"];
        put?: never;
        post: operations["create_2"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/product-styles/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin_3"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/product-styles/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["update_2"];
        post?: never;
        delete: operations["delete_2"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAllProducts"];
        put?: never;
        post: operations["createProduct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/admin/deleted": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listDeletedAdmin"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin_2"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/admin/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getProductAdminById"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/admin/{id}/purge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["purgeProduct"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/admin/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["restoreProduct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/batch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete: operations["batchDeleteProducts"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/check-code/{companyCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["checkCompanyCodeExists"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/code/{companyCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getProductByCompanyCode"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["exportProducts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/material/{material}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getProductsByMaterial"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["searchProducts"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getProductById"];
        put: operations["updateProduct"];
        post?: never;
        delete: operations["deleteProduct"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/products/{id}/copy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["copyProduct"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/cases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicCases"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/cases/sectors": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicCaseSectors"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/cases/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicCaseItem"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["health"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/health/readiness": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["readiness"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/news": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicNews"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/news/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicNewsCategories"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/news/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicNewsItem"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/public/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getPublicSettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/series": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAll_1"];
        put?: never;
        post: operations["create_1"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/series/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin_1"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/series/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["update_1"];
        post?: never;
        delete: operations["delete_1"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surface-finishes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAll"];
        put?: never;
        post: operations["create"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surface-finishes/admin/list": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAllAdmin"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/surface-finishes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put: operations["update"];
        post?: never;
        delete: operations["delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AdminResetPasswordRequest: {
            newPassword: string;
        };
        ApiResponseBatchDeleteResponse: {
            data?: components["schemas"]["BatchDeleteResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseBatchUploadResponse: {
            data?: components["schemas"]["BatchUploadResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseBoolean: {
            data?: boolean;
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseCaseResponse: {
            data?: components["schemas"]["CaseResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseContactResponse: {
            data?: components["schemas"]["ContactResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseDictResponse: {
            data?: components["schemas"]["DictResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseDownloadUrlResponse: {
            data?: components["schemas"]["DownloadUrlResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseFileResponse: {
            data?: components["schemas"]["FileResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListDictResponse: {
            data?: components["schemas"]["DictResponse"][];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListFileResponse: {
            data?: components["schemas"]["FileResponse"][];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListProductCategoryResponse: {
            data?: components["schemas"]["ProductCategoryResponse"][];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListProductStyleResponse: {
            data?: components["schemas"]["ProductStyleResponse"][];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListSeriesResponse: {
            data?: components["schemas"]["SeriesResponse"][];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListString: {
            data?: string[];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseListSurfaceFinishResponse: {
            data?: components["schemas"]["SurfaceFinishResponse"][];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseLoginResponse: {
            data?: components["schemas"]["LoginResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseLong: {
            /** Format: int64 */
            data?: number;
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseMapStringObject: {
            data?: {
                [key: string]: unknown;
            };
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseNewsResponse: {
            data?: components["schemas"]["NewsResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseObject: {
            data?: unknown;
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageCaseResponse: {
            data?: components["schemas"]["PageCaseResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageContactResponse: {
            data?: components["schemas"]["PageContactResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageFileResponse: {
            data?: components["schemas"]["PageFileResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageNewsResponse: {
            data?: components["schemas"]["PageNewsResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageOperationLogResponse: {
            data?: components["schemas"]["PageOperationLogResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageProductResponse: {
            data?: components["schemas"]["PageProductResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponsePageUserResponse: {
            data?: components["schemas"]["PageUserResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseProductCategoryResponse: {
            data?: components["schemas"]["ProductCategoryResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseProductResponse: {
            data?: components["schemas"]["ProductResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseProductStyleResponse: {
            data?: components["schemas"]["ProductStyleResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseSeriesResponse: {
            data?: components["schemas"]["SeriesResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseMailConfigResponse: {
            data?: components["schemas"]["MailConfigResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseSettingsResponse: {
            data?: components["schemas"]["SettingsResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseSurfaceFinishResponse: {
            data?: components["schemas"]["SurfaceFinishResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseTranslationConfigResponse: {
            data?: components["schemas"]["TranslationConfigResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseTranslationConfigTestResponse: {
            data?: components["schemas"]["TranslationConfigTestResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseTranslationGenerationResponse: {
            data?: components["schemas"]["TranslationGenerationResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseUserResponse: {
            data?: components["schemas"]["UserResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        ApiResponseVoid: {
            data?: unknown;
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
        BatchDeleteResponse: {
            /** Format: int32 */
            deletedCount?: number;
            missingIds?: number[];
        };
        BatchUploadResponse: {
            /** Format: int32 */
            failCount?: number;
            failFiles?: string[];
            /** Format: int32 */
            successCount?: number;
            successFiles?: components["schemas"]["FileResponse"][];
        };
        CaseRequest: {
            image?: string;
            sector?: string;
            /** Format: int32 */
            sortOrder?: number;
            status?: string;
            translations?: {
                [key: string]: components["schemas"]["CaseTranslationRequest"];
            };
            /** Format: int64 */
            version?: number;
        };
        CaseResponse: {
            /** Format: date-time */
            createdAt?: string;
            /** Format: int64 */
            id?: number;
            image?: string | null;
            sector?: string;
            /** Format: int32 */
            sortOrder?: number;
            status?: string;
            translations?: {
                [key: string]: components["schemas"]["CaseTranslationResponse"];
            };
            /** Format: date-time */
            updatedAt?: string | null;
            /** Format: int64 */
            version?: number;
        };
        CaseTranslationRequest: {
            description?: string;
            title?: string;
        };
        CaseTranslationResponse: {
            description?: string | null;
            reviewStatus?: string;
            title?: string;
        };
        ContactCreateRequest: {
            company?: string;
            /** Format: email */
            email: string;
            message: string;
            name: string;
            phone?: string;
            subject?: string;
            website?: string;
        };
        ContactReplyRequest: {
            adminReply?: string;
            status: string;
        };
        ContactResponse: {
            adminReply?: string | null;
            company?: string | null;
            /** Format: date-time */
            createdAt?: string | null;
            email?: string;
            /** Format: int64 */
            id?: number;
            message?: string;
            name?: string;
            phone?: string | null;
            status?: string | null;
            subject?: string | null;
            /** Format: date-time */
            updatedAt?: string | null;
        };
        DictCreateRequest: {
            code?: string;
            description?: string;
            name: string;
            nameEn?: string;
            slug?: string;
            translations?: {
                [key: string]: components["schemas"]["DictTranslationRequest"];
            };
        };
        DictResponse: {
            code?: string;
            /** Format: int64 */
            id?: number;
            name?: string;
            translations?: {
                [key: string]: components["schemas"]["DictTranslationResponse"];
            };
            /** Format: int64 */
            version?: number;
        };
        DictTranslationRequest: {
            name?: string;
        };
        DictTranslationResponse: {
            name?: string;
            reviewStatus?: string;
        };
        DictUpdateRequest: {
            code?: string;
            description?: string;
            name?: string;
            nameEn?: string;
            slug?: string;
            translations?: {
                [key: string]: components["schemas"]["DictTranslationRequest"];
            };
            /** Format: int64 */
            version?: number;
        };
        DownloadUrlResponse: {
            /** Format: int64 */
            expiresInSeconds?: number;
            presigned?: boolean;
            url?: string;
        };
        FileResponse: {
            businessId?: string | null;
            businessType?: string;
            /** Format: date-time */
            createdAt?: string;
            fileName?: string;
            filePath?: string;
            /** Format: int64 */
            fileSize?: number;
            fileType?: string;
            fileUrl?: string | null;
            /** Format: int64 */
            id?: number;
            originalName?: string;
            sensitive?: boolean;
            suffix?: string | null;
            /** Format: date-time */
            updatedAt?: string | null;
            /** Format: int64 */
            uploaderId?: number | null;
            uploaderName?: string | null;
        };
        LoginRequest: {
            /** Format: email */
            email: string;
            password: string;
        };
        MailConfigRequest: {
            adminRecipients?: string;
            /** Format: int32 */
            batchSize?: number;
            clearPassword?: boolean;
            enabled?: boolean;
            from?: string;
            host?: string;
            /** Format: int32 */
            maxAttempts?: number;
            password?: string;
            /** Format: int32 */
            port?: number;
            starttls?: boolean;
            username?: string;
        };
        MailConfigResponse: {
            adminRecipients?: string;
            /** Format: int32 */
            batchSize?: number;
            /** Format: int64 */
            dispatchInitialDelayMs?: number;
            /** Format: int64 */
            dispatchIntervalMs?: number;
            enabled?: boolean;
            from?: string;
            hasPassword?: boolean;
            host?: string;
            /** Format: int32 */
            maxAttempts?: number;
            passwordMasked?: string;
            passwordSource?: string;
            /** Format: int32 */
            port?: number;
            settingsFile?: string;
            settingsFileExists?: boolean;
            settingsFileWritable?: boolean;
            starttls?: boolean;
            username?: string;
        };
        LoginResponse: {
            accessToken?: string;
            tokenType?: string;
            user?: components["schemas"]["UserResponse"];
        };
        NewsRequest: {
            category?: string;
            featured?: boolean;
            image?: string;
            /** Format: int32 */
            sortOrder?: number;
            status?: string;
            translations?: {
                [key: string]: components["schemas"]["NewsTranslationRequest"];
            };
            /** Format: int64 */
            version?: number;
        };
        NewsResponse: {
            category?: string;
            /** Format: date-time */
            createdAt?: string;
            featured?: boolean;
            /** Format: int64 */
            id?: number;
            image?: string | null;
            /** Format: date-time */
            publishedAt?: string | null;
            /** Format: int32 */
            sortOrder?: number;
            status?: string;
            translations?: {
                [key: string]: components["schemas"]["NewsTranslationResponse"];
            };
            /** Format: date-time */
            updatedAt?: string | null;
            /** Format: int64 */
            version?: number;
        };
        NewsTranslationRequest: {
            content?: string;
            summary?: string;
            title?: string;
        };
        NewsTranslationResponse: {
            content?: string | null;
            reviewStatus?: string;
            summary?: string | null;
            title?: string;
        };
        OperationLogResponse: {
            action?: string;
            /** Format: date-time */
            createdAt?: string;
            detail?: string;
            /** Format: int64 */
            id?: number;
            ip?: string;
            /** Format: int64 */
            operatorId?: number;
            operatorName?: string;
            /** Format: int64 */
            targetId?: number;
            targetName?: string;
            targetType?: string;
        };
        PageCaseResponse: {
            content?: components["schemas"]["CaseResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageContactResponse: {
            content?: components["schemas"]["ContactResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageFileResponse: {
            content?: components["schemas"]["FileResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageNewsResponse: {
            content?: components["schemas"]["NewsResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageOperationLogResponse: {
            content?: components["schemas"]["OperationLogResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageProductResponse: {
            content?: components["schemas"]["ProductResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageUserResponse: {
            content?: components["schemas"]["UserResponse"][];
            empty?: boolean;
            first?: boolean;
            last?: boolean;
            /** Format: int32 */
            number?: number;
            /** Format: int32 */
            numberOfElements?: number;
            pageable?: components["schemas"]["PageableObject"];
            /** Format: int32 */
            size?: number;
            sort?: components["schemas"]["SortObject"];
            /** Format: int64 */
            totalElements?: number;
            /** Format: int32 */
            totalPages?: number;
        };
        PageableObject: {
            /** Format: int64 */
            offset?: number;
            /** Format: int32 */
            pageNumber?: number;
            /** Format: int32 */
            pageSize?: number;
            paged?: boolean;
            sort?: components["schemas"]["SortObject"];
            unpaged?: boolean;
        };
        ProductCategoryResponse: {
            code?: string;
            /** Format: int64 */
            id?: number;
            /** Format: int32 */
            sortOrder?: number;
            translations?: {
                [key: string]: components["schemas"]["ProductCategoryTranslationResponse"];
            };
            /** Format: int64 */
            version?: number;
        };
        ProductCategoryTranslationResponse: {
            name?: string;
            reviewStatus?: string;
        };
        ProductCreateRequest: {
            /** Format: int64 */
            categoryId?: number;
            companyCode: string;
            creator: string;
            finishCodes?: string[];
            imagePath?: string;
            imagePaths?: string[];
            installationMethod: string;
            material: string;
            materialCodes?: string[];
            remark?: string;
            /** Format: int64 */
            seriesId: number;
            shtModel?: string;
            status?: string;
            /** Format: int64 */
            styleId?: number;
            subtype?: string;
            translations?: {
                [key: string]: components["schemas"]["ProductTranslationRequest"];
            };
            variants?: components["schemas"]["ProductVariantRequest"][];
        };
        ProductFinishResponse: {
            code?: string;
            /** Format: int64 */
            finishId?: number;
            name?: string;
            /** Format: int32 */
            sortOrder?: number;
            sourceToken?: string | null;
            translations?: {
                [key: string]: components["schemas"]["SurfaceFinishTranslationResponse"];
            };
        };
        ProductImageResponse: {
            altText?: string | null;
            /** Format: int64 */
            id?: number;
            imagePath?: string;
            isCover?: boolean;
            /** Format: int32 */
            sortOrder?: number | null;
            /** Format: int64 */
            variantId?: number | null;
        };
        ProductMaterialResponse: {
            code?: string;
            /** Format: int64 */
            materialId?: number;
            name?: string;
            /** Format: int32 */
            sortOrder?: number;
            sourceToken?: string | null;
            translations?: {
                [key: string]: components["schemas"]["DictTranslationResponse"];
            };
        };
        ProductResponse: {
            category?: components["schemas"]["ProductCategoryResponse"];
            companyCode?: string;
            /** Format: date-time */
            createdAt?: string;
            creator?: string;
            finishes?: components["schemas"]["ProductFinishResponse"][];
            /** Format: int64 */
            id?: number;
            imagePath?: string | null;
            images?: string[];
            installationMethod?: string;
            installationMethodName?: string;
            material?: string;
            materialName?: string;
            materials?: components["schemas"]["ProductMaterialResponse"][];
            productImages?: components["schemas"]["ProductImageResponse"][];
            remark?: string | null;
            /** Format: int64 */
            seriesId?: number;
            seriesSlug?: string;
            seriesTranslations?: {
                [key: string]: components["schemas"]["SeriesTranslationResponse"];
            };
            shtModel?: string | null;
            status?: string;
            style?: components["schemas"]["ProductStyleResponse"];
            subtype?: string | null;
            translations?: {
                [key: string]: components["schemas"]["ProductTranslationResponse"];
            };
            /** Format: date-time */
            updatedAt?: string | null;
            variants?: components["schemas"]["ProductVariantResponse"][];
            /** Format: int64 */
            version?: number;
        };
        ProductStyleResponse: {
            code?: string;
            /** Format: int64 */
            id?: number;
            /** Format: int32 */
            sortOrder?: number;
            translations?: {
                [key: string]: components["schemas"]["ProductStyleTranslationResponse"];
            };
            /** Format: int64 */
            version?: number;
        };
        ProductStyleTranslationResponse: {
            description?: string | null;
            designFeatures?: string | null;
            name?: string;
            pricePositioning?: string | null;
            reviewStatus?: string;
            styleKeywords?: string | null;
            targetCustomers?: string | null;
        };
        ProductTranslationRequest: {
            description?: string;
            name?: string;
        };
        ProductTranslationResponse: {
            description?: string | null;
            name?: string;
            reviewStatus?: string;
        };
        ProductUpdateRequest: {
            /** Format: int64 */
            categoryId?: number;
            creator?: string;
            finishCodes?: string[];
            imagePath?: string;
            imagePaths?: string[];
            installationMethod?: string;
            material?: string;
            materialCodes?: string[];
            remark?: string;
            /** Format: int64 */
            seriesId?: number;
            shtModel?: string;
            status?: string;
            /** Format: int64 */
            styleId?: number;
            subtype?: string;
            translations?: {
                [key: string]: components["schemas"]["ProductTranslationRequest"];
            };
            variants?: components["schemas"]["ProductVariantRequest"][];
            /** Format: int64 */
            version?: number;
        };
        ProductVariantRequest: {
            heightMm?: number;
            installMethodCode?: string;
            isDefault?: boolean;
            lengthMm?: number;
            sizeText?: string;
            /** Format: int32 */
            sortOrder?: number;
            thicknessMm?: number;
            variantCode?: string;
            widthMm?: number;
        };
        ProductVariantResponse: {
            heightMm?: number | null;
            /** Format: int64 */
            id?: number;
            installMethodCode?: string | null;
            isDefault?: boolean;
            lengthMm?: number | null;
            needsReview?: boolean;
            sizeText?: string | null;
            /** Format: int32 */
            sortOrder?: number;
            thicknessMm?: number | null;
            variantCode?: string | null;
            /** Format: int64 */
            version?: number;
            widthMm?: number | null;
        };
        RegisterRequest: {
            company?: string;
            country?: string;
            /** Format: email */
            email: string;
            name: string;
            password: string;
            phone?: string;
            position?: string;
            source?: string;
        };
        SeriesCreateRequest: {
            slug: string;
            translations?: {
                [key: string]: components["schemas"]["SeriesTranslationRequest"];
            };
        };
        SeriesResponse: {
            /** Format: int64 */
            id?: number;
            slug?: string;
            translations?: {
                [key: string]: components["schemas"]["SeriesTranslationResponse"];
            };
            /** Format: int64 */
            version?: number;
        };
        SeriesTranslationRequest: {
            description?: string;
            name?: string;
        };
        SeriesTranslationResponse: {
            description?: string | null;
            name?: string;
            reviewStatus?: string;
        };
        SeriesUpdateRequest: {
            slug?: string;
            translations?: {
                [key: string]: components["schemas"]["SeriesTranslationRequest"];
            };
            /** Format: int64 */
            version?: number;
        };
        SettingItem: {
            description?: string;
            group?: string;
            key?: string;
            label?: string;
            type?: string;
            /** Format: date-time */
            updatedAt?: string;
            value?: string;
        };
        SettingsResponse: {
            groups?: {
                [key: string]: components["schemas"]["SettingItem"][];
            };
        };
        SettingsUpdateRequest: {
            settings?: {
                [key: string]: string;
            };
        };
        SortObject: {
            empty?: boolean;
            sorted?: boolean;
            unsorted?: boolean;
        };
        SurfaceFinishResponse: {
            code?: string;
            /** Format: int64 */
            id?: number;
            /** Format: int32 */
            sortOrder?: number;
            translations?: {
                [key: string]: components["schemas"]["SurfaceFinishTranslationResponse"];
            };
            /** Format: int64 */
            version?: number;
        };
        SurfaceFinishTranslationResponse: {
            name?: string;
            reviewStatus?: string;
        };
        TaxonomyDictRequest: {
            code?: string;
            /** Format: int32 */
            sortOrder?: number;
            translations?: {
                [key: string]: components["schemas"]["TaxonomyTranslationRequest"];
            };
            /** Format: int64 */
            version?: number;
        };
        TaxonomyTranslationRequest: {
            description?: string;
            designFeatures?: string;
            name?: string;
            pricePositioning?: string;
            styleKeywords?: string;
            targetCustomers?: string;
        };
        TranslationConfigRequest: {
            apiKey?: string;
            baseUrl?: string;
            clearApiKey?: boolean;
            enabled?: boolean;
            model?: string;
        };
        TranslationConfigResponse: {
            activeProvider?: string;
            apiKeyMasked?: string;
            apiKeySource?: string;
            baseUrl?: string;
            enabled?: boolean;
            hasApiKey?: boolean;
            mockProvider?: boolean;
            model?: string;
            provider?: string;
            settingsFile?: string;
            settingsFileExists?: boolean;
            settingsFileWritable?: boolean;
        };
        TranslationConfigTestResponse: {
            /** Format: int64 */
            latencyMs?: number;
            message?: string;
            ok?: boolean;
        };
        TranslationGenerationResponse: {
            failed?: {
                [key: string]: string;
            };
            generated?: {
                [key: string]: {
                    [key: string]: string;
                };
            };
            skippedReviewed?: string[];
            usage?: components["schemas"]["TranslationUsage"];
        };
        TranslationReviewRequest: {
            /** @description 是否通过校对：true=已校对(reviewed)，false=撤销为草稿(draft) */
            approved?: boolean;
        };
        TranslationUsage: {
            /** Format: int32 */
            completionTokens?: number;
            model?: string;
            /** Format: int32 */
            promptTokens?: number;
            provider?: string;
            /** Format: int32 */
            totalTokens?: number;
        };
        UserResponse: {
            company?: string | null;
            country?: string | null;
            /** Format: date-time */
            createdAt?: string;
            email?: string;
            enabled?: boolean;
            /** Format: int64 */
            id?: number;
            name?: string;
            phone?: string | null;
            pendingReview?: boolean;
            position?: string | null;
            role?: string | null;
            sourceChannel?: string | null;
        };
        UserRoleRequest: {
            role?: string;
        };
        UserStatusRequest: {
            enabled: boolean;
        };
        DashboardSummaryResponse: {
            /** Format: int64 */
            products?: number;
            /** Format: int64 */
            contacts?: number;
            /** Format: int64 */
            users?: number;
            /** Format: int64 */
            series?: number;
            /** Format: int64 */
            productsThisMonth?: number;
            /** Format: int64 */
            contactsThisMonth?: number;
            /** Format: int64 */
            usersThisMonth?: number;
            trend?: components["schemas"]["DashboardMonthPoint"][];
        };
        DashboardMonthPoint: {
            month?: string;
            /** Format: int64 */
            products?: number;
            /** Format: int64 */
            contacts?: number;
            /** Format: int64 */
            users?: number;
        };
        ApiResponseDashboardSummaryResponse: {
            data?: components["schemas"]["DashboardSummaryResponse"];
            description?: string;
            message?: string;
            path?: string;
            success?: boolean;
            timestamp?: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getAllCases: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageCaseResponse"];
                };
            };
        };
    };
    createCase: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseCaseResponse"];
                };
            };
        };
    };
    getDeletedCases: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageCaseResponse"];
                };
            };
        };
    };
    getCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseCaseResponse"];
                };
            };
        };
    };
    updateCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaseRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseCaseResponse"];
                };
            };
        };
    };
    deleteCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    restoreCase: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    adminReadiness: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseMapStringObject"];
                };
            };
        };
    };
    summary: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseDashboardSummaryResponse"];
                };
            };
        };
    };
    getLogs: {
        parameters: {
            query?: {
                action?: string;
                targetType?: string;
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageOperationLogResponse"];
                };
            };
        };
    };
    getAllNews: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageNewsResponse"];
                };
            };
        };
    };
    createNews: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewsRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseNewsResponse"];
                };
            };
        };
    };
    getDeletedNews: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageNewsResponse"];
                };
            };
        };
    };
    getNews: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseNewsResponse"];
                };
            };
        };
    };
    updateNews: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["NewsRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseNewsResponse"];
                };
            };
        };
    };
    deleteNews: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    restoreNews: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getMailConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseMailConfigResponse"];
                };
            };
        };
    };
    updateMailConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["MailConfigRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseMailConfigResponse"];
                };
            };
        };
    };
    getSettings: {
        parameters: {
            query?: {
                group?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSettingsResponse"];
                };
            };
        };
    };
    updateSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SettingsUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSettingsResponse"];
                };
            };
        };
    };
    getConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseTranslationConfigResponse"];
                };
            };
        };
    };
    updateConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["TranslationConfigRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseTranslationConfigResponse"];
                };
            };
        };
    };
    testConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseTranslationConfigTestResponse"];
                };
            };
        };
    };
    providers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseMapStringObject"];
                };
            };
        };
    };
    generate: {
        parameters: {
            query?: {
                force?: boolean;
            };
            header?: never;
            path: {
                entityType: string;
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseTranslationGenerationResponse"];
                };
            };
        };
    };
    review: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                entityType: string;
                id: number;
                lang: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["TranslationReviewRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseObject"];
                };
            };
        };
    };
    listUsers: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
                search?: string;
                status?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageUserResponse"];
                };
            };
        };
    };
    getPendingCount: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseLong"];
                };
            };
        };
    };
    getUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseUserResponse"];
                };
            };
        };
    };
    resetPassword: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminResetPasswordRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseUserResponse"];
                };
            };
        };
    };
    updateRole: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserRoleRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseUserResponse"];
                };
            };
        };
    };
    updateStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserStatusRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseUserResponse"];
                };
            };
        };
    };
    login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseLoginResponse"];
                };
            };
        };
    };
    logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getCurrentUser: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseUserResponse"];
                };
            };
        };
    };
    register: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseUserResponse"];
                };
            };
        };
    };
    getAllContacts: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageContactResponse"];
                };
            };
        };
    };
    createContact: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactCreateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseContactResponse"];
                };
            };
        };
    };
    exportContacts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getContactsByStatus: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path: {
                status: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageContactResponse"];
                };
            };
        };
    };
    getContactById: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseContactResponse"];
                };
            };
        };
    };
    updateContact: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ContactReplyRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseContactResponse"];
                };
            };
        };
    };
    deleteContact: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getFilesByBusinessType: {
        parameters: {
            query: {
                businessType: string;
                businessId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListFileResponse"];
                };
            };
        };
    };
    listAllFiles: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
                search?: string;
                type?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageFileResponse"];
                };
            };
        };
    };
    batchUpload: {
        parameters: {
            query: {
                files: string[];
                businessType: string;
                businessId?: string;
                sensitive?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseBatchUploadResponse"];
                };
            };
        };
    };
    uploadFile: {
        parameters: {
            query: {
                businessType: string;
                businessId?: string;
                sensitive?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    /** Format: binary */
                    file: string;
                };
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseFileResponse"];
                };
            };
        };
    };
    getFileById: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseFileResponse"];
                };
            };
        };
    };
    deleteFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getDownloadUrl: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseDownloadUrlResponse"];
                };
            };
        };
    };
    getAll_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListDictResponse"];
                };
            };
        };
    };
    create_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DictCreateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseDictResponse"];
                };
            };
        };
    };
    listAllAdmin_6: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListDictResponse"];
                };
            };
        };
    };
    update_5: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DictUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseDictResponse"];
                };
            };
        };
    };
    delete_5: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getAll_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListDictResponse"];
                };
            };
        };
    };
    create_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DictCreateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseDictResponse"];
                };
            };
        };
    };
    listAllAdmin_5: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListDictResponse"];
                };
            };
        };
    };
    update_4: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DictUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseDictResponse"];
                };
            };
        };
    };
    delete_4: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getAll_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListProductCategoryResponse"];
                };
            };
        };
    };
    create_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxonomyDictRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductCategoryResponse"];
                };
            };
        };
    };
    listAllAdmin_4: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListProductCategoryResponse"];
                };
            };
        };
    };
    update_3: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxonomyDictRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductCategoryResponse"];
                };
            };
        };
    };
    delete_3: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getAll_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListProductStyleResponse"];
                };
            };
        };
    };
    create_2: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxonomyDictRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductStyleResponse"];
                };
            };
        };
    };
    listAllAdmin_3: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListProductStyleResponse"];
                };
            };
        };
    };
    update_2: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxonomyDictRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductStyleResponse"];
                };
            };
        };
    };
    delete_2: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getAllProducts: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
                sortBy?: string;
                sortDir?: string;
                search?: string;
                category?: string;
                categoryId?: number;
                styleId?: number;
                seriesId?: number;
                materialCodes?: string[];
                finishCodes?: string[];
                installCodes?: string[];
                sizeMin?: number;
                sizeMax?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageProductResponse"];
                };
            };
        };
    };
    createProduct: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductCreateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductResponse"];
                };
            };
        };
    };
    listDeletedAdmin: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageProductResponse"];
                };
            };
        };
    };
    listAllAdmin_2: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
                sortBy?: string;
                sortDir?: string;
                search?: string;
                category?: string;
                categoryId?: number;
                styleId?: number;
                seriesId?: number;
                materialCodes?: string[];
                finishCodes?: string[];
                installCodes?: string[];
                sizeMin?: number;
                sizeMax?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageProductResponse"];
                };
            };
        };
    };
    getProductAdminById: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductResponse"];
                };
            };
        };
    };
    purgeProduct: {
        parameters: {
            query?: {
                confirm?: boolean;
            };
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    restoreProduct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    batchDeleteProducts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    [key: string]: number[];
                };
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseBatchDeleteResponse"];
                };
            };
        };
    };
    checkCompanyCodeExists: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                companyCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseBoolean"];
                };
            };
        };
    };
    getProductByCompanyCode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                companyCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductResponse"];
                };
            };
        };
    };
    exportProducts: {
        parameters: {
            query?: {
                search?: string;
                category?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    getProductsByMaterial: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
            };
            header?: never;
            path: {
                material: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageProductResponse"];
                };
            };
        };
    };
    searchProducts: {
        parameters: {
            query: {
                keyword: string;
                page?: number;
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageProductResponse"];
                };
            };
        };
    };
    getProductById: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductResponse"];
                };
            };
        };
    };
    updateProduct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ProductUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductResponse"];
                };
            };
        };
    };
    deleteProduct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    copyProduct: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseProductResponse"];
                };
            };
        };
    };
    getPublicCases: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
                sector?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageCaseResponse"];
                };
            };
        };
    };
    getPublicCaseSectors: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListString"];
                };
            };
        };
    };
    getPublicCaseItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseCaseResponse"];
                };
            };
        };
    };
    health: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseMapStringObject"];
                };
            };
        };
    };
    readiness: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseMapStringObject"];
                };
            };
        };
    };
    getPublicNews: {
        parameters: {
            query?: {
                page?: number;
                size?: number;
                category?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponsePageNewsResponse"];
                };
            };
        };
    };
    getPublicNewsCategories: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListString"];
                };
            };
        };
    };
    getPublicNewsItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseNewsResponse"];
                };
            };
        };
    };
    getPublicSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSettingsResponse"];
                };
            };
        };
    };
    getAll_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListSeriesResponse"];
                };
            };
        };
    };
    create_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SeriesCreateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSeriesResponse"];
                };
            };
        };
    };
    listAllAdmin_1: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListSeriesResponse"];
                };
            };
        };
    };
    update_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SeriesUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSeriesResponse"];
                };
            };
        };
    };
    delete_1: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
    getAll: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListSurfaceFinishResponse"];
                };
            };
        };
    };
    create: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxonomyDictRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSurfaceFinishResponse"];
                };
            };
        };
    };
    listAllAdmin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseListSurfaceFinishResponse"];
                };
            };
        };
    };
    update: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TaxonomyDictRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseSurfaceFinishResponse"];
                };
            };
        };
    };
    delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ApiResponseVoid"];
                };
            };
        };
    };
}
