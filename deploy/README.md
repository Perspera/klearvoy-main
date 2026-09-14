# deploy/ — 部署配置模板

> 部署的完整操作手顺在 [docx/部署手顺.md](../docx/部署手顺.md)（唯一手顺）；本目录只放
> **可执行配置模板**，两者通过本 README 互为索引。`<SERVER_IP>`/`<SSH_USER>` 等占位符
> 的实际值见本机运维记录，勿写回真实值（OP-28/OP-43）。

## nginx/klearvoy.conf

Nginx 站点配置（80 段；443 与证书由 certbot 追加）。与《部署手顺》§8 内嵌配置同源，
改动需两处同步（模板 + 手顺），或直接让手顺引用本文件。

红线：勿删 `/api/` 的 `X-Real-IP`（限流/审计取真实 IP）与 `X-Request-Id`（全链路串联）。

## systemd/klearvoy-backend.service

后端 systemd 单元。2026-09-14（OP-43）做了两处与现网的**偏差修正**，模板与现网不再一致：

| 项 | 模板（新） | 现网 | 说明 |
|---|---|---|---|
| `User=` | `klearvoy`（专用低权用户） | `root` | 下次部署时先 `useradd -r -s /usr/sbin/nologin klearvoy` + `chown -R klearvoy /opt/klearvoy`，再替换 unit 并 `systemctl daemon-reload` |
| `Restart=` | `on-failure` | `always` | 与 CODE_WIKI §9.2.7 的建议一致；`always` 会把人工 `stop` 也拉起来 |

若暂不迁移低权用户，把模板的 `User=klearvoy` 改回 `root` 即可，其余照用。
