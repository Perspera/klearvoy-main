#!/usr/bin/env bash
#
# verify-migrations.sh —— 「空库建全 + validate」一条命令化（Flyway 现网核验手顺 §四 R2 的可执行版）
#
# ## 为什么需要它
#
# 后端单测用 H2 + `ddl-auto=create-drop` + **Flyway 关闭**（见各 `@SpringBootTest` 的
# `@TestPropertySource`：`spring.flyway.enabled=false`），所以迁移 SQL 不在单测里跑
# —— 真实 MySQL 上"迁移跑得通、且跑完与实体一致"由本脚本补上。
# 它建全的是 `db/migration/` 里现有的全部脚本（**按目录扫描，不维护版本清单**；
# 当前 26 个，新增 `V{n}__*.sql` 无需到本文件登记）。
# 文件头曾经写「只到 V1~V11」、后又写「V1~V24，V25 未纳入」，那是脚本维护时点留下的范围
# 描述，不是天花板——扫描逻辑本身没有「已知最大版本」这一说。
# 当前 26 个里的 V25 是 V25__add_contact_version.sql（只给 contacts 加 version）。
# V26 是 V26__create_email_outbox.sql（审核邮件队列，新增 1 张表）。
# 删 products.material / image_path / image_paths 的草稿不在本目录
# （deliverables/db-migration-V22-V25/V25__drop_legacy_product_columns.sql），
# 扫描不会把它算进来；不要把它复制进 db/migration/（版本号已与联系人脚本撞车）。
#
# 手顺 `docs/handbook/Flyway现网核验与ddl-auto切换手顺.md` §四 已经写明维护口径：
# **「以后每次新增 `V{n}__*.sql` 都重跑一遍 R2（空库建全 + `validate`）—— 漂移只会在
# 下次部署启动时才暴露，而那时是生产」**。但 R2 此前是一段手工 PowerShell（要手敲库名、
# 手敲口令、手看日志、手删库），最便宜也最容易漏。本脚本把它固化成一条命令 + 明确的退出码。
#
# ## 它做什么（等价于 R2 / R5）
#
#   1. 建一个**一次性 scratch 库**（名字固定前缀 `kv_migrate_verify_*`，**绝不碰 `klearvoy_db`**）；
#   2. 用 `spring-boot:run` 让 Flyway 对空库**从头跑全部** `V*__*.sql`；
#   3. 断言 `flyway_schema_history` 里**每条都是 `success=1`**，且条数 == 迁移文件数；
#   4. 断言 `ddl-auto=validate` 通过（= 应用真的启动成功；实体与库一致，否则启动即失败）；
#   5. 断言业务表数 == 期望值（登记制，见 EXPECTED_BUSINESS_TABLES）；
#   6. 清理：drop scratch 库。
#
# **任一步不满足即退出码 1**；全过退出码 0。
#
# ## 为什么走 `spring-boot:run` 而不是 `flyway:migrate`
#
# `pom.xml` **没有** `flyway-maven-plugin`（只有 `flyway-core` / `flyway-mysql` 依赖），
# 而本机网络不通、拉不到插件；更关键的是：**`flyway:migrate` 只跑迁移，验不了 `validate`**
# —— 而"实体与库是否一致"才是本项要守的东西。让 Spring Boot 起一次，Flyway + Hibernate
# 校验都会跑，且**与现网首启路径完全同构**（这才是 R2 的意义）。
#
# ## 为什么用 `--spring.profiles.active=verify` + 环境变量
#
# `config/application-dev.yml`（gitignore，本地开发用）里**硬编码**了 `klearvoy_db` 的连接，
# 且它由 `spring.config.import` 引入、**优先级高于环境变量**——实测：dev profile 下把
# `DB_URL` 指向 scratch 库**不生效**，应用仍连 `klearvoy_db`（只是"已是最新、无迁移"，
# 于是脚本会静默地对错库断言）。所以本脚本切到 `verify` profile：该 profile 不在任何
# `application-*.yml` / `logback-spring.xml` 的 profile 块里，`config/application-dev.yml`
# 的 `on-profile: dev` 不匹配 → 不生效，于是 `DB_URL` / `DB_USERNAME` / `DB_PASSWORD`
# 这三个环境变量真正接管（口令**不落命令行**，与 `deploy/release.sh`、`scripts/flyway-checksum.py` 一致）。
#
# 代价：`logback-spring.xml` 只为 `dev` / `prod` 配了 appender，`verify` 下 root logger
# 无 appender → 启动日志（含 `Started ...Application` / `SchemaManagementException`）不会
# 输出到 stdout。故脚本另生成一份临时 logback 配置、用 `--logging.config=file:...` 挂上，
# 只为让这几行判读信号可见（不改仓库里任何文件）。
#
# ## 用法
#
#   bash scripts/verify-migrations.sh              # 本机默认（Windows Git Bash / Linux 均可）
#   bash scripts/verify-migrations.sh --help
#
# 可用环境变量覆盖（CI 与变异测试用）：
#   MIGRATION_DIR          迁移目录（默认仓库内 db/migration）。**指向别处时**会显式把
#                          `spring.flyway.locations` 切到 `filesystem:<dir>`（变异测试用）。
#   MIN_MIGRATIONS         防空转下限（默认 24）。**只是下限，不是版本上限**——脚本按目录
#                          扫描，当前仓库 26 个脚本；扫到的数量低于该值即拒绝通过。
#   EXPECTED_BUSINESS_TABLES  期望业务表数（默认 29：V22 的 operation_logs_archive 计入，该表无 @Entity；
#                          V26 的 email_outbox 有实体。V24/V25 不新增表）。
#                          新增表时**请更新**——它红了是在提醒你确认。
#   APP_START_TIMEOUT      等待应用启动的秒数（默认 150）。
#   MYSQL_BIN/MYSQL_HOST/MYSQL_PORT/MYSQL_USER/MYSQL_PASSWORD  连接参数
#                          （口令默认从 config/application-dev.yml 读；CI 走 MYSQL_PASSWORD 环境变量）
#   JAVA_HOME / MVN        工具链（默认探测本机 JDK 21 与 maven wrapper）
#   KEEP_SCRATCH_DB=1      调试用：跑完不 drop scratch 库
#
# 退出码：0 通过 / 1 失败（含"扫不到迁移"这种防空转失败）/ 2 用法或前置条件错误。
#
set -uo pipefail

# ── 定位仓库 ────────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND_DIR="$REPO_ROOT/klearvoy-backend"
DEV_CFG="$BACKEND_DIR/config/application-dev.yml"
DEFAULT_MIGRATION_DIR="$BACKEND_DIR/src/main/resources/db/migration"

usage() {
  sed -n '2,80p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
esac

# ── 平台探测与默认值 ────────────────────────────────────────────────────────
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) IS_WINDOWS=1 ;;
  *) IS_WINDOWS=0 ;;
esac

# java.exe 在 Windows 上**不认** Git Bash 的 `/d/...` 形式（会 ClassNotFound 或读不到文件），
# 故凡是要传给 JVM 的路径（-classpath / -Dmaven.multiModuleProjectDirectory / --logging.config
# / --spring.flyway.locations）都先转成 Windows 形式（`cygpath -m` → `D:/...`）。
# Linux/CI 上原样返回。
winpath() {
  if [ "$IS_WINDOWS" = "1" ] && command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$1"
  else
    printf '%s' "$1"
  fi
}

MIGRATION_DIR="${MIGRATION_DIR:-$DEFAULT_MIGRATION_DIR}"
MIGRATION_DIR_IS_OVERRIDE=0
[ "$MIGRATION_DIR" != "$DEFAULT_MIGRATION_DIR" ] && MIGRATION_DIR_IS_OVERRIDE=1

MIN_MIGRATIONS="${MIN_MIGRATIONS:-24}"
EXPECTED_BUSINESS_TABLES="${EXPECTED_BUSINESS_TABLES:-29}"
APP_START_TIMEOUT="${APP_START_TIMEOUT:-150}"

MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${MYSQL_PORT:-3306}"
MYSQL_USER="${MYSQL_USER:-root}"

if [ -z "${MYSQL_BIN:-}" ]; then
  if [ "$IS_WINDOWS" = "1" ] && [ -x "D:/MySQL/mysql/bin/mysql.exe" ]; then
    MYSQL_BIN="D:/MySQL/mysql/bin/mysql.exe"
  else
    MYSQL_BIN="mysql"
  fi
fi

if [ -z "${JAVA_HOME:-}" ]; then
  if [ "$IS_WINDOWS" = "1" ] && [ -x "D:/Developmenttools/jdk-21/bin/java.exe" ]; then
    JAVA_HOME="D:/Developmenttools/jdk-21"
  fi
fi

SCRATCH_DB="${SCRATCH_DB:-kv_migrate_verify_$$}"
KEEP_SCRATCH_DB="${KEEP_SCRATCH_DB:-0}"

# ── 前置检查（早失败，别等启动到一半才发现） ───────────────────────────────
fail() { printf '\n✗ %s\n' "$*" >&2; exit 1; }
usage_err() { printf '\n✗ %s\n' "$*" >&2; exit 2; }

[ -d "$BACKEND_DIR" ] || usage_err "找不到后端目录：$BACKEND_DIR"
[ -d "$MIGRATION_DIR" ] || usage_err "找不到迁移目录：$MIGRATION_DIR（用 MIGRATION_DIR 指定）"

# 口令：优先环境变量，其次 config/application-dev.yml（本地）。口令只经 MYSQL_PWD 传给客户端。
if [ -z "${MYSQL_PASSWORD:-}" ] && [ -f "$DEV_CFG" ]; then
  MYSQL_PASSWORD="$(sed -n 's/^[[:space:]]*password:[[:space:]]*\(.*\)/\1/p' "$DEV_CFG" \
    | head -1 | tr -d '\r' | sed 's/[[:space:]]*$//; s/^"//; s/"$//')"
fi

# ★ 安全闸：scratch 库名必须是本脚本自己的前缀。**永不碰 klearvoy_db**。
case "$SCRATCH_DB" in
  kv_migrate_verify_*) : ;;
  *) usage_err "SCRATCH_DB 必须以 kv_migrate_verify_ 开头（防误删真库）。当前：$SCRATCH_DB" ;;
esac
[ "$SCRATCH_DB" = "klearvoy_db" ] && usage_err "SCRATCH_DB 不能是 klearvoy_db"

# ★ 防空转：扫不到迁移脚本就**拒绝通过**（失效的守卫比没有守卫更危险）。
MIGRATION_COUNT=0
while IFS= read -r _f; do
  [ -n "$_f" ] && MIGRATION_COUNT=$((MIGRATION_COUNT + 1))
done < <(find "$MIGRATION_DIR" -maxdepth 1 -type f -name 'V*__*.sql' 2>/dev/null | sort)

if [ "$MIGRATION_COUNT" -lt "$MIN_MIGRATIONS" ]; then
  fail "只扫到 $MIGRATION_COUNT 个迁移脚本（V*__*.sql），低于防空转下限 $MIN_MIGRATIONS。\
目录：$MIGRATION_DIR。拒绝静默通过——请确认迁移目录是否正确。"
fi

mysql_exec() { MYSQL_PWD="${MYSQL_PASSWORD:-}" "$MYSQL_BIN" -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" "$@"; }
mysql_scalar() { MYSQL_PWD="${MYSQL_PASSWORD:-}" "$MYSQL_BIN" -h"$MYSQL_HOST" -P"$MYSQL_PORT" -u"$MYSQL_USER" -N -B "$@"; }

TMP_DIR="$(mktemp -d 2>/dev/null || echo "$REPO_ROOT/.workbuddy-ai/tmp/kv_verify_$$")"
mkdir -p "$TMP_DIR"
APP_LOG="$TMP_DIR/app.log"
LOGBACK_CFG="$TMP_DIR/logback-verify.xml"
APP_PID=""

cleanup() {
  if [ -n "$APP_PID" ] && kill -0 "$APP_PID" 2>/dev/null; then
    kill "$APP_PID" 2>/dev/null
    wait "$APP_PID" 2>/dev/null
  fi
  if [ "$KEEP_SCRATCH_DB" = "1" ]; then
    printf '\nℹ KEEP_SCRATCH_DB=1：保留 scratch 库 `%s`（记得手动 drop）。\n' "$SCRATCH_DB"
  else
    mysql_exec -e "DROP DATABASE IF EXISTS \`$SCRATCH_DB\`;" 2>/dev/null
  fi
  rm -f "$LOGBACK_CFG" "$APP_LOG" 2>/dev/null
  rmdir "$TMP_DIR" 2>/dev/null
}
trap cleanup EXIT

# ── 生成临时 logback（只为让 verify profile 下的启动日志可见；不改仓库文件） ──
cat > "$LOGBACK_CFG" <<'XML'
<configuration>
  <appender name="CONSOLE" class="ch.qos.logback.core.ConsoleAppender">
    <encoder><pattern>%d{yyyy-MM-dd HH:mm:ss.SSS} %-5level %logger{36} - %msg%n</pattern></encoder>
  </appender>
  <root level="INFO"><appender-ref ref="CONSOLE"/></root>
</configuration>
XML

printf '══ verify-migrations ══\n'
printf '  迁移目录   : %s（%s 个脚本）\n' "$MIGRATION_DIR" "$MIGRATION_COUNT"
printf '  scratch 库 : %s @ %s:%s\n' "$SCRATCH_DB" "$MYSQL_HOST" "$MYSQL_PORT"
printf '  期望       : %s 条迁移全 success=1，业务表 %s 张，validate 通过\n\n' \
  "$MIGRATION_COUNT" "$EXPECTED_BUSINESS_TABLES"

# ── 1. 建 scratch 库 ────────────────────────────────────────────────────────
if ! mysql_exec -e "DROP DATABASE IF EXISTS \`$SCRATCH_DB\`; CREATE DATABASE \`$SCRATCH_DB\` CHARACTER SET utf8mb4;" 2>"$TMP_DIR/mysql.err"; then
  fail "建 scratch 库失败（连不上 MySQL？）：$(cat "$TMP_DIR/mysql.err")"
fi
printf '· scratch 库已建\n'

# ── 2. 起一次应用（Flyway 建全 + Hibernate validate） ───────────────────────
# 数据源走环境变量（不落命令行）；verify profile 让 config/application-dev.yml 失效。
export DB_URL="jdbc:mysql://${MYSQL_HOST}:${MYSQL_PORT}/${SCRATCH_DB}?useSSL=false&serverTimezone=UTC&allowPublicKeyRetrieval=true&characterEncoding=utf8"
export DB_USERNAME="$MYSQL_USER"
export DB_PASSWORD="${MYSQL_PASSWORD:-}"

SPRING_ARGS="--spring.profiles.active=verify --spring.main.web-application-type=none --spring.jpa.hibernate.ddl-auto=validate --logging.config=file:$(winpath "$LOGBACK_CFG")"
if [ "$MIGRATION_DIR_IS_OVERRIDE" = "1" ]; then
  SPRING_ARGS="$SPRING_ARGS --spring.flyway.locations=filesystem:$(winpath "$MIGRATION_DIR")"
fi

# 工具链：**优先仓库内 maven wrapper**（pom 的既定约定：「构建统一走 ./mvnw，wrapper 固定
# Maven 3.9.9」），PATH 上的 mvn 只作兜底。用数组而不是字符串拼命令，避免引号/空格问题。
[ -n "${JAVA_HOME:-}" ] && export JAVA_HOME  # wrapper 靠 JAVA_HOME 找 java，必须导出
WRAPPER_JAR="$BACKEND_DIR/.mvn/wrapper/maven-wrapper.jar"
MVN_CMD=()
JAVA_EXE=""
for _cand in "$JAVA_HOME/bin/java" "$JAVA_HOME/bin/java.exe"; do
  if [ -n "$JAVA_HOME" ] && [ -x "$_cand" ]; then JAVA_EXE="$_cand"; break; fi
done
if [ -n "${MVN:-}" ]; then
  MVN_CMD=("$MVN")
elif [ -f "$WRAPPER_JAR" ] && [ -n "$JAVA_EXE" ]; then
  MVN_CMD=("$JAVA_EXE" -classpath "$(winpath "$WRAPPER_JAR")" \
    "-Dmaven.multiModuleProjectDirectory=$(winpath "$BACKEND_DIR")" \
    org.apache.maven.wrapper.MavenWrapperMain)
elif command -v mvn >/dev/null 2>&1; then
  MVN_CMD=("mvn")
else
  usage_err "找不到可用的 maven（仓库 wrapper + JAVA_HOME / PATH 上的 mvn 都没有）。"
fi

printf '· 启动应用（最多等 %ss）…\n' "$APP_START_TIMEOUT"
(
  cd "$BACKEND_DIR" || exit 1
  "${MVN_CMD[@]}" -B spring-boot:run "-Dspring-boot.run.arguments=$SPRING_ARGS"
) >"$APP_LOG" 2>&1 &
APP_PID=$!

OUTCOME=""
for _i in $(seq 1 "$APP_START_TIMEOUT"); do
  if grep -qE 'Started KlearvoyBackendApplication' "$APP_LOG" 2>/dev/null; then OUTCOME="started"; break; fi
  if grep -qE 'APPLICATION FAILED TO START|SchemaManagementException|Error starting ApplicationContext|BUILD FAILURE' "$APP_LOG" 2>/dev/null; then OUTCOME="failed"; break; fi
  if ! kill -0 "$APP_PID" 2>/dev/null; then OUTCOME="exited"; break; fi
  sleep 1
done

if [ "$OUTCOME" != "started" ]; then
  printf '\n--- 应用日志尾部 ---\n' >&2
  tail -40 "$APP_LOG" >&2
  case "$OUTCOME" in
    failed)  fail "应用启动失败（多为 validate 不通过：实体与库漂移，或迁移脚本报错）。见上方日志。" ;;
    exited)  fail "应用进程提前退出，且未见启动成功标记。见上方日志。" ;;
    *)       fail "等待 ${APP_START_TIMEOUT}s 仍未启动成功（超时）。见上方日志。" ;;
  esac
fi
printf '· 应用启动成功（validate 通过）\n'

# ── 3. 断言 flyway_schema_history ───────────────────────────────────────────
HIST_TABLE="$(mysql_scalar -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$SCRATCH_DB' AND table_name='flyway_schema_history';" 2>/dev/null | tr -d '[:space:]')"
[ "$HIST_TABLE" = "1" ] || fail "scratch 库里没有 flyway_schema_history —— Flyway 没跑？拒绝通过。"

TOTAL_ROWS="$(mysql_scalar -e "SELECT COUNT(*) FROM \`$SCRATCH_DB\`.flyway_schema_history;" 2>/dev/null | tr -d '[:space:]')"
OK_ROWS="$(mysql_scalar -e "SELECT COUNT(*) FROM \`$SCRATCH_DB\`.flyway_schema_history WHERE success=1;" 2>/dev/null | tr -d '[:space:]')"
BAD_ROWS="$(mysql_scalar -e "SELECT COUNT(*) FROM \`$SCRATCH_DB\`.flyway_schema_history WHERE success=0;" 2>/dev/null | tr -d '[:space:]')"

printf '· flyway_schema_history：共 %s 条，success=1 共 %s 条，success=0 共 %s 条\n' \
  "$TOTAL_ROWS" "$OK_ROWS" "$BAD_ROWS"

[ "$BAD_ROWS" = "0" ] || fail "有 $BAD_ROWS 条迁移 success=0（失败）。"
[ "$TOTAL_ROWS" = "$MIGRATION_COUNT" ] || fail "迁移记录 $TOTAL_ROWS 条 ≠ 迁移脚本 $MIGRATION_COUNT 个。"
[ "$OK_ROWS" = "$MIGRATION_COUNT" ] || fail "success=1 的记录 $OK_ROWS 条 ≠ 迁移脚本 $MIGRATION_COUNT 个。"
[ "$OK_ROWS" -ge "$MIN_MIGRATIONS" ] || fail "success=1 仅 $OK_ROWS 条，低于防空转下限 $MIN_MIGRATIONS。"

# ── 4. 断言业务表数（登记制） ───────────────────────────────────────────────
TBL_COUNT="$(mysql_scalar -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$SCRATCH_DB';" 2>/dev/null | tr -d '[:space:]')"
EXPECTED_TOTAL=$((EXPECTED_BUSINESS_TABLES + 1)) # +1 = flyway_schema_history
printf '· 表数：%s（期望 %s = 业务 %s + 记账 1）\n' "$TBL_COUNT" "$EXPECTED_TOTAL" "$EXPECTED_BUSINESS_TABLES"
[ "$TBL_COUNT" = "$EXPECTED_TOTAL" ] || fail "表数 $TBL_COUNT ≠ 期望 $EXPECTED_TOTAL。\
若本次**有意**新增/删除业务表，请同步更新 EXPECTED_BUSINESS_TABLES。"

printf '\n✓ 通过：%s 条迁移全 success=1，业务表 %s 张，validate 通过。\n' "$MIGRATION_COUNT" "$EXPECTED_BUSINESS_TABLES"
exit 0
