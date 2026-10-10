# 安全策略

## 报告安全问题

如果你发现本项目的安全漏洞，请**不要**通过公开的 GitHub Issue 报告。

请发送邮件至项目维护者（联系方式见仓库 README 与 Git 提交历史），并在邮件中说明：

- 漏洞的简要描述与影响面（能否读数据、能否写数据、是否需要登录）；
- 复现步骤或最小复现样例；
- 受影响的版本 / 提交；
- 如果你已有修复思路，欢迎一并附上。

我们会在收到后尽快确认并回复。在修复发布前，请勿公开披露漏洞细节。

## 支持范围

本项目为 Klearvoy 内部专有项目（见 [LICENSE](LICENSE)），不对外提供安全更新承诺。
目前处于持续开发阶段，安全修复进入 `main` 分支后随下一次部署生效。

## 部署与运维须知

以下约定是**安全边界的一部分**，改部署时必须一并考虑：

- **后端只监听回环地址**。`klearvoy-backend/src/main/resources/application.yml`
  里 `server.address` 默认 `${SERVER_ADDRESS:127.0.0.1}`。TLS 终止、访问限流、
  维护页与安全响应头都由 `deploy/nginx/klearvoy.conf` 这一层提供；
  把后端改成监听 `0.0.0.0` 等于绕过上述全部防护，除非另有等价措施，否则不要这么做。
- **密钥与凭据不进入仓库**。生产配置走 `deploy/env.prod.example` 描述的环境变量
  文件（服务器上的 `/etc/klearvoy/env`），不进版本库。CI 有 gitleaks 扫描
  （`secret-scan` job）作为兜底。
- **上传接口的身份取自安全上下文**，不接受调用方自报的 `uploaderId` / `uploaderName`。
  审计留痕若可由调用方伪造，则审计本身失效。
- **敏感文件可见性**由服务端判定（`FileController.canReadSensitiveFiles()`），
  取不到认证按「不可见」处理。
- **数据库迁移**由 Flyway 管理，生产 `ddl-auto` 为 `validate`；
  迁移脚本一旦发布不再修改，改动用新版本号。
