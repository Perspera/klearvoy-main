package com.klearvoy.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * OpenAPI 契约（OP-59）。
 *
 * <p><b>要解决的问题</b>：前端 {@code lib/api.ts} 里的请求/响应类型完全靠手工跟随后端改动，
 * 后端加一个字段不会在前端产生任何编译期或运行期报错——只在"这个字段后端到底收不收"
 * 这类问题上表现为静默不一致。OP-49 加乐观锁 {@code version} 时，同一份契约要在四个地方
 * 手工同步（后端 DTO、README 接口表、前端 {@code lib/api.ts}、跟踪表），漏掉任何一处
 * 都不会有人发现。把契约变成可被机器读取的产物，是这类漂移的结构性解药。
 *
 * <p><b>为什么这里几乎不写注解</b>：springdoc 会从 {@code @RestController} 的映射、参数上的
 * {@code @RequestParam}/{@code @Valid} 与 DTO 字段推断出绝大部分内容。手工 {@code @Operation}
 * 描述只在推断不出业务含义时才值得加，否则等于把契约又抄了一遍——抄一遍就会漂移，
 * 正是本条要消灭的东西。需要补充语义时再按需加。
 *
 * <p><b>暴露面</b>：契约面（{@code /v3/api-docs}、{@code /swagger-ui/**}）在
 * {@link SecurityConfig} 中要求 ADMIN，且 prod profile 下由 {@code application-prod.yml}
 * 整体关闭——它是内部工具，不是公开文档站。
 */
@Configuration
public class OpenApiConfig {

    /**
     * 契约标题与版本。
     *
     * <p>版本号手工与 {@code pom.xml} 的 {@code <version>} 对齐：本模块没有开启
     * {@code spring-boot-maven-plugin} 的 {@code build-info}（那会额外生成
     * {@code build-info.properties} 并引入一个构建期目标），而契约版本写错的实际代价
     * 仅限于"读文档的人以为版本变了"，不值得为它增加构建复杂度。改动 pom 版本时同步这里。
     */
    private static final String API_VERSION = "1.0.0";

    @Bean
    public OpenAPI klearvoyOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Klearvoy Backend API")
                        .version(API_VERSION)
                        .description("""
                                站点后端接口。响应统一包在 ApiResponse<T> 里（success / message / data）。
                                认证方式二选一：Authorization: Bearer <token>，或登录后自动下发的
                                httpOnly cookie klearvoy_token（浏览器走后者）。
                                """))
                // 只登记安全方案、不设全局 security 要求：公开端点（产品/系列/材质/新闻/案例/
                // 联系表单/健康检查）本来就无需认证，若在契约里全局要求 token，
                // 读文档的人会以为这些接口需要登录——契约必须描述真实行为。
                .components(new Components().addSecuritySchemes("bearerAuth",
                        new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT")
                                .description("登录接口返回的 JWT；浏览器端也可依赖 klearvoy_token cookie 自动携带")));
    }
}
