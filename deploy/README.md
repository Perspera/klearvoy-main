# deploy/ — 部署配置模板

> 部署的完整操作手顺在 [docs/handbook/部署手顺.md](../docs/handbook/部署手顺.md)（唯一手顺）；本目录只放
> **可执行配置模板**，两者通过本 README 互为索引。`<SERVER_IP>`/`<SSH_USER>` 等占位符
> 的实际值见本机运维记录，勿写回真实值（OP-28/OP-43）。

## nginx/klearvoy.conf

Nginx 站点配置（80 段；443 与证书由 certbot 追加）。与《部署手顺》§8 内嵌配置同源，
改动需两处同步（模板 + 手顺），或直接让手顺引用本文件。

红线：勿删 `/api/` 的 `X-Real-IP`（限流/审计取真实 IP）与 `X-Request-Id`（全链路串联）。

### 探活（OP-19）

| 路径 | 上游 | 判据 |
|---|---|---|
| `/healthz` | `/api/public/health` | liveness：进程活着即 200 |
| `/readyz` | `/api/public/health/readiness` | readiness：额外探 DB 连通与 OSS 配置；**DB 不可用返回 503** |

两个都是 `location =` 精确匹配。**不要改成前缀匹配**：`location /` 会把任何路径都代理到
Next.js，`/healthz` 会拿到 404 —— 那时探针就变成"永远失败"或（如果监控只判 `status < 500`）
"永远健康"，两种都是假的。

**为什么不引入 actuator**（OP-19 的决策）：现有两个端点已覆盖 liveness + readiness，
`pom.xml` 零新增依赖；actuator 的增量价值在指标面（metrics/threaddump/…），而它默认暴露的
端点面比这两个宽得多，需要额外的 ADMIN 门禁与 prod 收敛。**要做就单独一批做**，
和 `/api/v1` 前缀一起定（两者都会动暴露面，分开做等于把同一件事验证两遍）。
`/api/v1` 同理暂不做：现在所有调用方（前端、sitemap、外链、后台）都指向 `/api/…`，
加前缀是破坏性变更，收益（版本演进空间）目前用不上。

### 多实例前提（OP-20）

**本配置假设「一个后端实例 + 一个 Nginx」。** 后端限流状态在进程内存里
（`PublicRateLimitFilter` 的桶 + `IpRateLimiter` 的登录计数），扩到多实例前必须先：

1. 把限流状态搬到 Redis，或改用 Nginx 的 `limit_req` 做边缘限流；
2. 确认 `X-Real-IP` 仍由 Nginx **强制覆盖**（当前是 `$remote_addr`，正确）。
   一旦改成透传 `$http_x_real_ip`，客户端自带该头即可伪造来源 IP 绕过限流。

`X-Forwarded-For` 用的是 `$proxy_add_x_forwarded_for`（**追加**而非覆盖），后端只把它当
`X-Real-IP` 缺失时的兜底——它本身可被客户端伪造，不能单独当可信来源。

## systemd/klearvoy-backend.service

后端 systemd 单元。2026-09-14（OP-43）做了两处与现网的**偏差修正**，模板与现网不再一致：

| 项 | 模板（新） | 现网 | 说明 |
|---|---|---|---|
| `User=` | `klearvoy`（专用低权用户） | `root` | 下次部署时先 `useradd -r -s /usr/sbin/nologin klearvoy` + `chown -R klearvoy /opt/klearvoy`，再替换 unit 并 `systemctl daemon-reload` |
| `Restart=` | `on-failure` | `always` | 与 CODE_WIKI §9.2.7 的建议一致；`always` 会把人工 `stop` 也拉起来 |

若暂不迁移低权用户，把模板的 `User=klearvoy` 改回 `root` 即可，其余照用。
