#!/usr/bin/env bash
# =============================================================================
# Klearvoy 服务端上线引擎（Ubuntu 26.04 · 单实例）
#
# 这是《部署手顺》(docs/handbook/部署手顺.md) 的可执行版本：手顺讲原理与排查，
# 本脚本负责把「照着做」变成「跑一次，且错了能退回去」。
#
# 用法（在服务器上以 root 执行）：
#   deploy/release.sh init     [选项]   # 首次部署：系统初始化 + 目录/env/systemd/nginx
#   deploy/release.sh plan     [选项]   # 上线预检（只读）：列出待跑迁移、判定破坏性
#   deploy/release.sh deploy   [选项]   # 增量上线：备份 → 换 jar / 换 .next → 重启 → 核验
#   deploy/release.sh rollback [选项]   # 手动回滚到上一次备份
#   deploy/release.sh verify            # 只核验（不改动任何东西）
#   deploy/release.sh status            # 状态速查
#   deploy/release.sh maintenance on|off|status
#                                       # 维护态开关：开启后 Nginx 把 502/503/504 换成维护页
#
# 通用选项：
#   --dry-run              只打印将要执行的动作，不做任何修改
#   --yes                  非交互：所有确认一律通过（无人值守用）
#   --allow-destructive    允许执行含 DROP / TRUNCATE / DELETE 的待跑迁移（**默认拒绝**）
#                          仅在「带数据的库增量上线」时才有意义；空库首装不会拦。
#   --skip-db-backup       跳过数据库备份（**极不推荐**，仅在确认无结构变更时用）
#   --skip-backend         跳过后端部署
#   --skip-frontend        跳过前端部署
#   --force-npm-ci         前端强制重装依赖（npm ci --omit=dev --legacy-peer-deps）
#                          默认不跑。升 Next 大/小版本必须显式加上，否则 node_modules/next
#                          停在旧版，新 .next 会报 ensureInstrumentation is not a function。
#                          本轮资源包里的 package-lock.json 与已装 next 版本不一致时也会自动打开。
#   --keep <N>             备份保留份数（默认 10）
#   --keep-rollback <N>    回滚槽位保留份数（默认 3）：jar / 前端产物的历史副本各留 N 份
#                          自动回滚只用「上一版」一份，连续两次发布即覆盖；本项决定
#                          「上一版也是坏的」时还能退回多早。设 0 表示不保留历史副本。
#   --env-file <路径>      init：/etc/klearvoy/env 的来源文件
#   --service-file <路径>  init：systemd 单元来源文件
#   --nginx-file <路径>    init：Nginx 站点配置来源文件
#   --staged-jar <路径>    deploy：新 jar 的暂存路径
#   --staged-web <路径>    deploy：前端产物 tar 的暂存路径
#   --no-system-upgrade    init：跳过 apt upgrade（只装缺的东西）
#
# 红线（有意保留的保守行为，别为了「跑通」改掉）：
#   1. 后端部署**默认强制备份数据库**。V8~V11 是破坏性迁移（DROP COLUMN），
#      MySQL DDL 隐式提交、不可整体回滚 —— 没备份就换 jar 等于把回滚这条路自己堵死。
#   2. 待跑迁移的破坏性判定分两种口径（先看目标库里有没有业务表，判不出来按「有」处理）：
#      · 带数据的库增量上线：出现真·DROP / TRUNCATE / DELETE 即**默认拒绝**，须显式 --allow-destructive；
#      · 空库首装：整条链从零跑、没有数据可丢，DROP / DELETE 只提示不阻断（否则 V1 的
#        `DROP TABLE IF EXISTS` 幂等建表会把首装挡死）。
#      判定前**必须剥掉注释行** —— V2/V3/V5/V6 的 DROP 全写在回滚说明里，不剥就是假警报。
#      baseline 版本（flyway.baseline-version）永不作为阻断项：已有库不执行、空库无数据可丢。
#      判不出来（无法解析 jar）时一律拒绝（fail-closed）。
#   3. 换 jar 与换 .next 都是「先把旧的 mv 走、再把新的 mv 进来」的原子换入，
#      不是原地覆盖 —— 原地覆盖正在运行的 jar 会让 scp 写坏文件。
#   4. 健康门禁失败 → **自动回滚 jar / .next 并重启**；**数据库不自动回滚**
#      （自动灌 dump 会覆盖线上新数据，比不回滚更危险），只打印回滚命令。
#   5. 不打印任何密钥：库口令只经 MYSQL_PWD 环境变量传入，不落命令行、不进日志。
# =============================================================================
set -Eeuo pipefail

# ------------------------------- 常量 ---------------------------------------
APP_NAME="klearvoy-backend"
APP_USER="klearvoy"
APP_DIR="/opt/klearvoy"
WEB_DIR="${APP_DIR}/web"
WEB_ENV_FILE="${WEB_DIR}/.env"
INCOMING_DIR="${APP_DIR}/incoming"
BACKUP_DIR="${APP_DIR}/backup"
# 前端历史构建产物的落点（OP-133）。为什么不放 BACKUP_DIR：`.next` 是**目录树**（数千文件、
# 上百 MB），与 BACKUP_DIR 里那些 `pre_change_*.sql.gz` 单个文件混在一起，
# 「按份清理」的语义会被搅浑；而且 `.next` 的历史副本与 WEB_DIR 同文件系统时可被 mv 快速搬动。
# ⚠️ 与 `.next.bak`（自动回滚唯一使用的那一份）**职责不同**：`.next.bak` 只服务"回到上一版"，
#    本目录服务"回到更早的某一版"，故两份都留。
ROLLBACK_DIR="${WEB_DIR}/.next.rollback"
LOG_DIR="${APP_DIR}/deploy-logs"
JAR_NAME="klearvoy-backend-1.0.0.jar"
ENV_FILE="/etc/klearvoy/env"
SERVICE_NAME="${APP_NAME}.service"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}"
NGINX_CONF="/etc/nginx/conf.d/klearvoy.conf"
# 维护态标记文件与维护页（OP-132）。Nginx 模板里 443 段与 80 段各有一条 location
# 读这个路径；存在 = 把 502/503/504 换成维护页，不存在 = 正常代理。
# ⚠️ 刻意**不放在** ${APP_DIR} 之下：${APP_DIR} 会在 init 时被 chown 给 APP_USER，
#    而 Nginx 的 worker 以 www-data 运行 —— 放在 /var/www/klearvoy/ 下只需该目录
#    对 www-data 可读（755），不必把整个 APP_DIR 的属主迁就 Nginx。
# ⚠️ 维护页**不能**放 ${WEB_DIR}/public/：那里由 rsync --delete 与构建产物同步，
#    下一次发版就会把它清掉；而它恰恰要能在前端挂掉时仍然可读。
MAINT_DIR="/var/www/klearvoy"
MAINT_FLAG="${MAINT_DIR}/maintenance.flag"
MAINT_PAGE="${MAINT_DIR}/maintenance.html"
PM2_APP="klearvoy-web"
BACKEND_PORT=8080
WEB_PORT=3000
DB_NAME="klearvoy_db"          # application-prod.yml 里 URL 是硬编码的，不从环境变量取
# application.yml: flyway.baseline-on-migrate=true / baseline-version=1
# 该版本的迁移**永远不会在已有库上执行**（Flyway 只写一条 BASELINE 记账），
# 在全新库上跑也没有数据可丢 —— 故不计入破坏性阻断（V1 通篇是 DROP TABLE IF EXISTS 幂等建表）。
FLYWAY_BASELINE_VERSION=1
HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/api/public/health/readiness"
WEB_URL="http://127.0.0.1:${WEB_PORT}/"
BACKEND_TIMEOUT=150            # 健康门禁上限（秒）；Spring Boot 冷启动约 10~30s
WEB_TIMEOUT=90
STAGED_JAR="${INCOMING_DIR}/${JAR_NAME}"
STAGED_WEB="${INCOMING_DIR}/next-build.tar.gz"
STAGED_ASSETS="${INCOMING_DIR}/web-assets"

# 回滚槽位保留份数（OP-133）。
# 为什么单独一个旋钮：自动回滚（rollback_backend/rollback_frontend）永远只用「上一版」这一份
# （`jar.prev` / `.next.bak`），**连续两次发布就会覆盖第一份** —— 于是「上一版本身就是坏的」
# 时只剩「再上一版」这条路，而它早已被冲掉。这里把**带时间戳的历史副本**保留 N 份，
# 让「回滚到更早版本」从"靠备份碰运气"变成"目录里翻得到"。
# ⚠️ 单位是「份」不是「天」：按份数清理无需 mtime、可预测，且与 --keep 的语义一致。
# 与 KEEP_BACKUPS（DB dump 保留份数）分开：两者的体积与价值都不同 —— DB dump 是可回滚的
# 唯一退路（应留得多），而 jar/前端产物可从仓库重建（留两三份应急即可）。
KEEP_ROLLBACK_SLOTS=3

# ------------------------------- 全局状态 -----------------------------------
DRY_RUN=0
ASSUME_YES=0
ALLOW_DESTRUCTIVE=0
SKIP_DB_BACKUP=0
SKIP_BACKEND=0
SKIP_FRONTEND=0
FORCE_NPM_CI=0
KEEP_BACKUPS=10
NO_SYSTEM_UPGRADE=0
ENV_FILE_SRC=""
SERVICE_FILE_SRC=""
NGINX_FILE_SRC=""
LOG_FILE=""
TMP_PATHS=()
STEP_NO=0
DEPLOY_TS=""
INIT_TS=""        # init 这一轮的时间戳；覆盖服务器既有文件前用它给备份目录命名
# maintenance 子的位置参数（on/off/status）。由 main 解析后填入再交给 cmd_maintenance；
# 在全局区给个默认值是 `set -u` 的要求（直接调 cmd_maintenance 的单测也走这个默认）。
MAINT_ACTION=""

# check_pending_migrations 的结论（供 plan 子命令输出机器可读结果，供本地编排解析）
LAST_PENDING_COUNT=0     # 待跑迁移个数
LAST_HARD_COUNT=0        # 其中判定为破坏性的个数；-1 = 判不出来（未知）
LAST_FRESH_DB=0          # 1 = 目标库无业务表（空库首装）

# prod 强读的必填项（application-prod.yml 里无默认值）。放在常量区而不是内联进 cmd_init，
# 是为了让 deploy/tests/release-lib.test.sh 能直接测这段判据。
ENV_REQUIRED_KEYS=(DB_USERNAME DB_PASSWORD OSS_ENDPOINT OSS_BUCKET_NAME
                   OSS_ACCESS_KEY_ID OSS_ACCESS_KEY_SECRET JWT_SECRET CORS_ALLOWED_ORIGINS)
JWT_SECRET_MIN_LEN=32    # HS256 要求 ≥ 256 bit；短于此 jjwt 的 hmacShaKeyFor 抛 WeakKeyException

# ------------------------------- 输出 ---------------------------------------
_emit() {
  local lvl="$1"; shift
  local line
  line="$(printf '%s [%-5s] %s' "$(date '+%F %T')" "$lvl" "$*")"
  printf '%s\n' "$line"
  if [[ -n "$LOG_FILE" ]]; then printf '%s\n' "$line" >>"$LOG_FILE"; fi
  return 0
}
log()  { _emit "INFO"  "$@"; return 0; }
warn() { _emit "WARN"  "$@"; return 0; }
err()  { _emit "ERROR" "$@" >&2; return 0; }
step() { STEP_NO=$((STEP_NO + 1)); _emit "STEP" "[${STEP_NO}] $*"; return 0; }
die()  { err "$@"; err "已中止（未完成的动作请对照上面的日志）"; exit 1; }

# 确认：--yes 或非交互环境下一律通过
confirm() {
  local prompt="$1"
  if (( ASSUME_YES )); then log "自动确认（--yes）：${prompt}"; return 0; fi
  if [[ ! -t 0 ]]; then
    err "需要交互确认但当前不是终端：${prompt}"
    err "无人值守请加 --yes；确认要执行请加 --allow-destructive（若提示的是破坏性迁移）"
    return 1
  fi
  local reply
  read -r -p "${prompt} [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]]
}

# 会改系统的命令一律走 run，便于 --dry-run
run() {
  if (( DRY_RUN )); then log "DRY-RUN 跳过：$*"; return 0; fi
  "$@"
}

# 需要判断返回值的探测命令走 probe（--dry-run 下返回「不存在」的语义由调用方定）
have() { command -v "$1" >/dev/null 2>&1; }

# 覆盖服务器上的既有文件前先留一份。
# 为什么需要它：`deploy/nginx/klearvoy.conf` 头部与《部署手顺》§8.1 都写着"**先备份**服务器上的
# 现有配置——本模板**整体替换**该文件"，但 init 是在**原文件上 install**。线上站点正跑着那份
# 配置，覆盖掉而新配置又有问题时（例如证书路径没改对）就回不去了——本仓的部署红线是"每步可回退"。
# 备份落 ${BACKUP_DIR}/init-<时间戳>/，与 DB 备份同根，出事时只翻一个目录就够。
# ⚠️ 用 `cp -a` 保留模式：`/etc/klearvoy/env` 是 600 root:root，备份件不能反而变宽。
# 目标不存在时什么都不做（首次安装本来就没有"原文件"可备份）。
# ⚠️ 备份失败**必须**中止（set -e + ERR trap 会兜住）——备不下来就不该覆盖。
backup_before_overwrite() {
  local dst="$1" dir="${BACKUP_DIR}/init-${INIT_TS}" base
  [[ -e "$dst" ]] || return 0
  base="$(basename "$dst")"
  if (( DRY_RUN )); then log "DRY-RUN：会先备份 ${dst} → ${dir}/${base}"; return 0; fi
  run mkdir -p "$dir"
  run cp -a "$dst" "${dir}/${base}"
  log "已备份 ${dst} → ${dir}/${base}"
}

on_err() {
  local code=$?
  err "脚本在 ${BASH_SOURCE[0]}:${BASH_LINENO[0]} 处失败（exit=${code}）"
  exit "$code"
}
trap on_err ERR

cleanup() {
  local p
  for p in ${TMP_PATHS[@]+"${TMP_PATHS[@]}"}; do
    if [[ -n "$p" && -e "$p" ]]; then rm -rf -- "$p" || true; fi
  done
}
trap cleanup EXIT

# ------------------------------- 环境文件 -----------------------------------
# 从 /etc/klearvoy/env 取一个变量（systemd EnvironmentFile 格式：KEY=value，支持 # 注释）
# ⚠️ 刻意与 systemd 的解析规则保持一致：等号两侧**不能有空格**（`KEY = v` 在 systemd 里
#    也读不出来，会以「Could not resolve placeholder」在启动时炸掉）。别在这里放宽成
#    「容忍空格」—— 那会让脚本认为配好了、而 systemd 认为没配，变成最难查的一类不一致。
env_get() {
  local key="$1" file="${2:-$ENV_FILE}" line v
  [[ -r "$file" ]] || return 1
  line="$(grep -E "^[[:space:]]*${key}=" "$file" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 1
  v="${line#*=}"
  v="${v#"${v%%[![:space:]]*}"}"   # 去前导空白
  v="${v%"${v##*[![:space:]]}"}"   # 去尾随空白
  v="${v%\"}"; v="${v#\"}"
  v="${v%\'}"; v="${v#\'}"
  printf '%s' "$v"
}

env_require() {
  local key="$1" v
  if ! v="$(env_get "$key")"; then
    die "${ENV_FILE} 缺少必填变量 ${key}（application-prod.yml 强读、无默认值，缺了后端起不来）"
  fi
  [[ -n "$v" ]] || die "${ENV_FILE} 里 ${key} 是空值"
  printf '%s' "$v"
}

# 从后台「翻译管理 → 机翻服务配置」写入的配置文件里取一个变量。
#
# ⚠️ **绝对不要 `source` 这个文件**：它是**应用用户（klearvoy）可写**的，而本脚本以 root 跑。
#    source 一个低权限用户可写的文件 = 把"应用账号可写"直接升级成"root 执行任意命令"。
#    这里只用 sed 抽一行文本，不执行任何内容。
#
# 优先级与后端一致：文件（后台显式操作）> 环境变量 > 默认值。
translation_settings_get() {
  local key="$1" file="${TRANSLATION_SETTINGS_FILE:-${APP_DIR}/config/translation.env}"
  [[ -r "$file" ]] || return 1
  local v
  v="$(sed -n "s/^${key}=//p" "$file" | tail -n 1)"
  [[ -n "$v" ]] || return 1
  printf '%s' "$v"
}

# 「键存在」≠「值非空」——判"某项配了没"必须看**值**。
# ⚠️ 别用 `env_get "$k" >/dev/null` 的**返回码**：env_get 只要求匹配到 `KEY=` 这一行
#    （刻意与 systemd EnvironmentFile 同口径），对**空值**照样返回 0。用它判配置会让
#    `KEY=`（空）被当成"已配置"，该报的警告被**静默跳过**。
#    实测（2026-09-23）：`OSS_PRIVATE_BUCKET_NAME=` 时 release.sh 不警告，而 release.ps1 的
#    `-not $map[...]`（PowerShell 里空串为假）**会**警告 → 两侧口径漂移，本机说没事、服务器说没事、
#    运营上传时才炸。同一类判据错在 env_required_problems 上已修过一次，这里漏了。
#    单测里有一条**白名单式接线守卫**：源码不许再出现 `env_get <KEY> >/dev/null` 这种形态。
env_has_value() { [[ -n "$(env_get "${1:-}" 2>/dev/null || true)" ]]; }

# 一次算清"必填项有哪些问题"，返回空格分隔的清单；全部正常时输出为空。
# ⚠️ 必须判**值非空**，不能只看 env_get 的返回码：env_get 对 `KEY=`（空值）同样返回 0，
#    只用返回码会让空值通过自检、直到更晚的 env_require 才炸 —— 而那时 init 已经跑完
#    apt upgrade / swap 等前面的步骤，白白浪费一整轮（2026-09-23 实测：6 个空值一路跑到
#    第 [10] 步「建库建用户」才停，且一次只报一个）。这里改成一次列全，让人一轮填完。
env_required_problems() {
  local k v out=()
  for k in "${ENV_REQUIRED_KEYS[@]}"; do
    v="$(env_get "$k" 2>/dev/null || true)"
    [[ -n "$v" ]] || out+=("${k}=空")
  done
  v="$(env_get JWT_SECRET 2>/dev/null || true)"
  if [[ -n "$v" ]] && (( ${#v} < JWT_SECRET_MIN_LEN )); then
    out+=("JWT_SECRET 仅 ${#v} 字符（HS256 要求 ≥ ${JWT_SECRET_MIN_LEN}，否则首次签发 token 时抛 WeakKeyException）")
  fi
  v="$(env_get DB_PASSWORD 2>/dev/null || true)"
  if [[ -n "$v" ]]; then
    if [[ "$v" == *"'"* || "$v" == *'\'* || "$v" == *'#'* ]]; then
      out+=("DB_PASSWORD 含 ' 或 \\ 或 #（要拼进 SQL，转义易错，见部署手顺 §4.2）")
    fi
  fi
  if (( ${#out[@]} > 0 )); then printf '%s' "${out[*]}"; fi
  return 0
}

# 「公共读桶与私有桶是不是同一个」的判据：正常输出为空；两桶同名时输出一句可直接照做的人话。
# ⚠️ 为什么抽成**纯函数**并接受可选 env 文件参数（默认 $ENV_FILE）：与 env_required_problems
#    同理——放在常量区而不是内联进 cmd_init，是为了让 deploy/tests/release-lib.test.sh 能
#    直接测这段判据，不必去跑 cmd_init 的真机步骤（apt/mysql/nginx…）。
# ⚠️ 为什么比较**大小写不敏感**（用 ${var,,} 而非 ==）：OSS 桶名规范只允许**小写**字母/数字/
#    连字符 ⇒ `Klearvoy` 与 `klearvoy` **不可能**对应两个不同的桶，必然指向同一个。用 `==`
#    会把 `Klearvoy` / `klearvoy` 这个真实同桶场景漏掉（正是 2026-10-04 踩到的形态）。
# ⚠️ 取值用 `v="$(env_get "$k" 2>/dev/null || true)"`（与 env_required_problems 同口径），
#    **不**写 `env_get <KEY> >/dev/null`——单测有一条白名单式接线守卫专门断言后者出现 0 次。
env_bucket_alias_problem() {  # env_bucket_alias_problem <env 文件路径> → 冲突时输出一句人话，否则输出空
  # ⚠️ env 文件路径是**必填**参数，不给默认值：两个生产调用点都显式传 `"$ENV_FILE"`。
  #    曾经写成 `${1:-$ENV_FILE}`，shellcheck 因此报 SC2120（"引用了参数但没有任何调用点传过"）
  #    —— 那条 warning 让 CI 的 `shellcheck -S warning` 直接红，把后面 7 个静态守卫全跳过了
  #    （2026-10-20 起，直到 2026-10-27 才发现）。必填后漏传会因 `set -u` 当场炸，比默认值更响。
  local file="$1" pub priv
  pub="$(env_get OSS_BUCKET_NAME "$file" 2>/dev/null || true)"
  priv="$(env_get OSS_PRIVATE_BUCKET_NAME "$file" 2>/dev/null || true)"
  # 私有桶取不到值 / 为空：由 cmd_init 里已有的 WARN 覆盖（缺私有桶是「配置不完整」、
  # 后果 fail-closed）。在这里重复报只会淹掉真正的冲突，故直接返回空。
  [[ -n "$priv" ]] || return 0
  # 公共桶取不到值 / 为空：由 env_required_problems 的必填自检覆盖，这里不重复报。
  [[ -n "$pub" ]] || return 0
  # 大小写不敏感比较（理由见上方注释）。
  [[ "${pub,,}" == "${priv,,}" ]] || return 0
  printf '%s' "OSS_BUCKET_NAME 与 OSS_PRIVATE_BUCKET_NAME 指向同一个桶（${pub}）：① 含密钥/凭据的敏感文档会被静默放进公共读桶；② 为满足该桶的 private ACL，运维会把公共桶设成 private → 全站产品图 403。修法：OSS 控制台另建一个 ACL=private 的独立桶 → 改 OSS_PRIVATE_BUCKET_NAME → 重跑 init"
}

# ------------------------------- 数据库 -------------------------------------
db_query() {  # db_query "<SQL>" → 制表符分隔、无表头的裸输出
  local sql="$1" user pass
  user="$(env_require DB_USERNAME)"
  pass="$(env_get DB_PASSWORD || true)"
  [[ -n "$pass" ]] || die "${ENV_FILE} 缺少 DB_PASSWORD"
  MYSQL_PWD="$pass" mysql --default-character-set=utf8mb4 -h 127.0.0.1 -u"$user" -N -B -e "$sql" "$DB_NAME" \
    | tr -d '\r'   # Windows 客户端/文本模式会带 CR，会让后续字符串比对静默失败
}

db_backup() {
  local user pass out
  user="$(env_require DB_USERNAME)"
  pass="$(env_get DB_PASSWORD || true)"
  [[ -n "$pass" ]] || die "${ENV_FILE} 缺少 DB_PASSWORD"
  out="${BACKUP_DIR}/pre_change_${DEPLOY_TS}.sql.gz"
  run mkdir -p "$BACKUP_DIR"
  log "备份数据库 → ${out}"
  if (( DRY_RUN )); then log "DRY-RUN 跳过 mysqldump"; printf '%s' "$out"; return 0; fi
  # ⚠️ 必须接住 mysqldump 的退出码，不能只看文件大小（2026-09-24 真机事故）：
  #    缺 PROCESS 权限时 mysqldump 只打一句
  #        'Access denied; you need (at least one of) the PROCESS privilege(s)
  #         for this operation' when trying to dump tablespaces
  #    这是**警告**不是致命错——它照常导出表结构与数据、退出码多为 0，于是"备份成功"
  #    的假象成立。但**别的**失败（连接断、库名错、磁盘满）也会留下一个 >1024 字节的
  #    半截文件。本次上线恰好带 4 个 DROP COLUMN，备份是**唯一退路**，所以"够不够大"
  #    这种间接判据不合格 —— 直接判退出码，并要求 dump 正常收尾。
  local dump_stderr; dump_stderr="$(mktemp)"
  # shellcheck disable=SC2064  # 立刻展开 PID，避免退出时才求值
  trap "rm -f '$dump_stderr'" RETURN
  local rc=0
  # PIPESTATUS[0] 才是 mysqldump 的码（管道整体码会被 gzip 掩盖）
  MYSQL_PWD="$pass" mysqldump -h 127.0.0.1 -u"$user" \
    --default-character-set=utf8mb4 --single-transaction --routines --triggers \
    "$DB_NAME" 2>"$dump_stderr" | gzip >"$out"
  rc="${PIPESTATUS[0]}"
  local size
  size="$(stat -c '%s' "$out" 2>/dev/null || echo 0)"
  # tablespaces 警告是**已知良性**（本项目表全是 InnoDB，缺该段不影响数据恢复），
  # 但要让它可见：其余 stderr 一律当失败处理。
  if [[ -s "$dump_stderr" ]]; then
    local benign='trying to dump tablespaces'
    if grep -qv "$benign" "$dump_stderr"; then
      err "mysqldump 报错："
      sed 's/^/        /' "$dump_stderr" >&2
      err "备份不可信 —— 中止（本次上线若含 DROP COLUMN，备份是唯一退路）"
      return 1
    fi
    warn "mysqldump 提示缺 PROCESS 权限（跳过 tablespaces 段）—— 数据段不受影响，继续"
  fi
  if (( rc != 0 )); then
    err "mysqldump 退出码 ${rc}（备份文件 ${size} 字节）—— 备份不可信，中止"
    return 1
  fi
  if (( size < 1024 )); then
    err "备份文件只有 ${size} 字节，明显不对（mysqldump 可能失败了）"
    return 1
  fi
  # 收尾标记：mysqldump 正常结束时最后一行是 '-- Dump completed ...'。
  # 这是"整库确实导完了"的直接证据，比文件大小强得多（半截文件也可能很大）。
  if ! gunzip -c "$out" 2>/dev/null | tail -n 5 | grep -q -- '-- Dump completed'; then
    err "备份缺少 '-- Dump completed' 收尾标记 —— gzip 流可能被截断，备份不可信"
    err "  文件：$(basename "$out")（${size} 字节）"
    return 1
  fi
  log "备份完成：$(basename "$out")（$((size / 1024)) KB，已验收尾标记）"
  # S5：本地备份已验收，再尽力传一份到私有桶（失败只 warn，不阻断发版）。
  upload_backup_to_oss "$out"
  printf '%s' "$out"
}

# 备份异地（S5）：把 dump 上传到**私有桶**的 backup/ 前缀。
#
# 为什么用私有桶：dump 含全部业务数据与用户邮箱，公共读桶等于把整库泄露到公网。
# 为什么失败只 warn：本地备份此时已通过退出码 + 收尾标记双重验收，异地副本是**加固**
#   而不是**前提**；因为 OSS 网络抖动阻断一次发版不划算。
# 为什么脚本不删旧对象：删除是不可逆的，而 OSS 的**生命周期规则**是桶级声明——
#   给 backup/ 前缀配「7 天过期」一次生效、长期可靠；脚本删错无法恢复。
upload_backup_to_oss() {
  local file="$1"
  [[ -n "$file" && -f "$file" ]] || { warn "备份文件不存在，跳过异地副本"; return 0; }
  local bucket endpoint ak sk
  bucket="$(env_get OSS_PRIVATE_BUCKET_NAME || true)"
  endpoint="$(env_get OSS_ENDPOINT || true)"
  ak="$(env_get OSS_ACCESS_KEY_ID || true)"
  sk="$(env_get OSS_ACCESS_KEY_SECRET || true)"
  if [[ -z "$bucket" || -z "$endpoint" || -z "$ak" || -z "$sk" ]]; then
    warn "未配置私有桶或凭据，跳过备份异地副本（本地备份仍在 ${BACKUP_DIR}）"
    return 0
  fi

  local object date ctype resource sts sign url code size
  object="backup/$(basename "$file")"
  date="$(date -u '+%a, %d %b %Y %H:%M:%S GMT')"
  ctype="application/gzip"
  resource="/${bucket}/${object}"
  url="https://${bucket}.${endpoint}/${object}"
  sts="PUT\n\n${ctype}\n${date}\n${resource}"
  sign="$(printf '%b' "$sts" | openssl dgst -sha1 -hmac "$sk" -binary | openssl base64 -A)"
  if (( DRY_RUN )); then
    log "[dry-run] 将上传备份 → ${url}"
    return 0
  fi

  size="$(stat -c '%s' "$file" 2>/dev/null || echo 0)"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 120 -X PUT \
    -H "Date: ${date}" -H "Content-Type: ${ctype}" \
    -H "Authorization: OSS ${ak}:${sign}" \
    --data-binary "@${file}" "$url" || true)"
  if [[ "$code" == "200" ]]; then
    log "备份已上传私有桶：${url}（$((size / 1024)) KB）"
    log "  保留 7 天依赖 OSS 生命周期规则（backup/ 前缀），脚本不删对象"
  else
    warn "备份上传失败（HTTP ${code}）——本地备份仍在 ${BACKUP_DIR}，发版继续"
  fi
  return 0
}

prune_backups() {
  (( DRY_RUN )) && { log "DRY-RUN 跳过备份清理"; return 0; }
  local keep_from
  keep_from="$(ls -1t "${BACKUP_DIR}"/pre_change_*.sql.gz 2>/dev/null | tail -n "+$((KEEP_BACKUPS + 1))" || true)"
  if [[ -n "$keep_from" ]]; then
    warn "清理超过 ${KEEP_BACKUPS} 份的旧备份："
    while IFS= read -r f; do [[ -n "$f" ]] && log "  rm $(basename "$f")" && rm -f -- "$f"; done <<<"$keep_from"
  fi
}

# 回滚槽位清理（OP-133）：把某一类带时间戳的历史副本保留最新 KEEP_ROLLBACK_SLOTS 份，其余删掉。
# 用法：prune_rollback_slots <目录> <通配模式> <人话名称>
#   例：prune_rollback_slots "$BACKUP_DIR" "${JAR_NAME}.*" "后端 jar"
#   例：prune_rollback_slots "$ROLLBACK_DIR" ".next.[0-9]*" "前端构建产物"
# ⚠️ **模式必须只命中"带时间戳的历史副本"**，不能顺手命中当前版本或上一版 ——
#    那等于把回滚能力本身清掉（本仓已有「通配符吞掉不该吞的东西」的教训）。实测两条：
#    · 后端：`${JAR_NAME}*` **会命中正在用的** `klearvoy-backend-1.0.0.jar`
#      ⇒ 必须写 `${JAR_NAME}.*`（带那个点）。
#    · 前端：`.next.*` **会命中** `.next.bak`（`rollback_frontend` 唯一认的那个名字）
#      ⇒ 必须写 `.next.[0-9]*`。本仓历史副本一律命名为 `.next.<yyyyMMdd>_<HHMMSS>`，
#        首字符必为数字，用 `[0-9]` 卡住就既排除 `.next.bak`，也排除 `.next.rollback`（本目录自身）。
#    ⚠️ 这两条不是"风格建议"，是**跑不跑得起来回滚**的区别；deploy/tests/release-lib.test.sh
#       里各有用例钉住（含一条反例证明漏掉数字类会把 .next.bak 误删）。
# ⚠️ 只删文件与目录、不跟随符号链接（`rm -rf --` 对符号链接只删链接本身），且逐条 log 出来 ——
#    删除是不可逆动作，宁可日志啰嗦。
# 目录不存在 / 什么都没匹配到：静默 return 0（首次部署本来就没有历史副本）。
# ⚠️ 但"有东西要删却没删掉"**必须 return 1**：两者都是"没删任何东西"，含义却相反 ——
#    前者是正常，后者是磁盘/权限已出问题。混成一个返回码，就等于把后者也报成正常。
prune_rollback_slots() {
  local dir="$1" pattern="$2" label="$3" stale failed=0
  # ⚠️ 不要用 `(( DRY_RUN )) && { log ...; return 0; }` 收尾（下面用 if 分流）：
  #    `set -e` 不会因为 `&&` 列表的左操作数失败而退出，但**整个列表的退出码**会成为函数退出码；
  #    末条语句若是那个列表，非 DRY_RUN 时就返回 1 —— 那会把"本来没有槽位要清"误报成失败。
  #    （对照 `prune_backups` 能那么写，只因为它是 `cmd_deploy` 的**最后一条**语句。）
  # 退出码契约（2026-10-27 起）：**全部删成功 / 无需删 → 0；有槽位删不掉 → 1**。
  #    非零是给调用点 `|| die` 用的 —— 那两处 `|| die` 在"函数恒返回 0"的年代是**死代码**，
  #    看着像"清理失败会中止发布"，实际永远不会触发。
  if (( DRY_RUN )); then
    log "DRY-RUN 跳过${label}槽位清理"
    return 0
  fi
  [[ -d "$dir" ]] || return 0
  # shellcheck disable=SC2012  # 文件名里没有换行（都是脚本自己按时间戳生成的），ls 的排序够用
  stale="$(ls -1dt "${dir}"/${pattern} 2>/dev/null | tail -n "+$((KEEP_ROLLBACK_SLOTS + 1))" || true)"
  [[ -n "$stale" ]] || return 0
  warn "清理超过 ${KEEP_ROLLBACK_SLOTS} 份的旧${label}（回滚槽位）："
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue
    log "  rm $(basename "$f")"
    # ⚠️ 必须看 rm 的返回码。删不掉还 `return 0` 就是**静默假装清理成功**：槽位会一直累积
    #    到磁盘撑满，而那时报出来的错会落在完全不相干的地方（cp 失败 / mv 半截 / 服务起不来），
    #    根本追不回「是清理没做成」。2026-10-27 本机实测过这条路径：safe-delete 垫片拒绝
    #    `C:\` 中间盘符 ⇒ rm rc=1、目录留着、函数照样返回 0，测试只表现为「计数比期望多」，
    #    看不出根因。
    if ! rm -rf -- "$f"; then
      err "❌ 删除失败：$(basename "$f") —— 槽位会继续累积"
      failed=1
    fi
  done <<<"$stale"
  if (( failed )); then
    err "旧${label}槽位清理未全部完成（${dir}）。常见原因：磁盘满 / 目录属主变更 / 只读挂载。"
    err "**别继续发版**：下一步要写入的正是这个分区。先 df -h 与 ls -ld \"${dir}\" 排查。"
    return 1
  fi
  return 0
}

# 「自动回滚用不了，但历史槽位里还有别的」时，把可用槽位列出来（OP-133）。
# 为什么要这个：手动回滚的前提是**操作者知道有什么可用**。`.prev` / `.next.bak` 缺失时
# 旧脚本只说「请人工处理」，人得自己去猜路径、猜时间戳格式 —— 事故现场最缺的正是这份清单。
# 只列不选：本脚本不替人决定"回到哪一版"（版本越旧、与现行库结构的偏差越大）。
list_rollback_slots() {
  local dir="$1" pattern="$2" label="$3" found
  [[ -d "$dir" ]] || return 0
  # shellcheck disable=SC2012
  found="$(ls -1t "${dir}"/${pattern} 2>/dev/null || true)"
  if [[ -z "$found" ]]; then
    warn "  ${label}历史槽位为空（${dir}/ 下没有 ${pattern}）"
    return 0
  fi
  warn "  ${label}历史槽位（新 → 旧）："
  while IFS= read -r f; do
    [[ -n "$f" ]] || continue
    warn "    $(basename "$f")"
  done <<<"$found"
  return 0
}

# --------------------------- 待跑迁移的破坏性检测 ---------------------------
# 从 jar 里列出迁移脚本名（只取文件名，按版本号数值排序）
#
# ⚠️ 两处防御，都是踩过的坑：
#   1) `reconfigure(newline="\n")` + 管道尾的 `tr -d '\r'`：Windows 版 python 以文本模式
#      输出，每行会带 `\r`；而 `$(...)` 只剥 `\n` 不剥 `\r`，于是 for 循环里的名字是
#      `V8__xxx.sql\r`，拿它去比对 jar 里的条目**永远匹配不上** —— 表现是"破坏性迁移
#      一个都没检出来"（假绿，比报错危险得多）。Ubuntu 上不触发，但不能靠环境运气。
#   2) 用 `grep -mN` 而不是 `| head -N`：`set -o pipefail` 下，`head` 提前关闭管道会让
#      上游吃到 SIGPIPE，整条管道变非零 —— 轻则误报、重则被 ERR trap 直接打死。
jar_list_migrations() {
  python3 - "$1" <<'PY' | tr -d '\r'
import re, sys, zipfile
sys.stdout.reconfigure(newline="\n")
try:
    z = zipfile.ZipFile(sys.argv[1])
except Exception as exc:                      # 解析不了就让上层 fail-closed
    print("__UNPARSABLE__:" + str(exc), file=sys.stderr)
    sys.exit(3)
names = {n.rsplit("/", 1)[-1] for n in z.namelist()
         if "/db/migration/" in n and n.endswith(".sql")}
def key(n):
    m = re.match(r"^V(\d+)__", n)
    return (int(m.group(1)) if m else 10**9, n)
for n in sorted(names, key=key):
    print(n)
PY
}

# 输出某个迁移脚本的**可执行行**（剥掉整行注释与行尾注释）
jar_migration_body() {
  python3 - "$1" "$2" <<'PY' | tr -d '\r'
import sys, zipfile
sys.stdout.reconfigure(newline="\n")
jar, want = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(jar)
for n in z.namelist():
    if "/db/migration/" in n and n.rsplit("/", 1)[-1] == want:
        for raw in z.read(n).decode("utf-8", "replace").splitlines():
            line = raw.strip()
            if not line or line.startswith("--"):
                continue
            if "--" in line:                  # 行尾注释（简化处理：不解析引号）
                line = line.split("--", 1)[0].strip()
            if line:
                print(line)
        break
PY
}

# jar 内文件名 → Flyway 的 version 字符串。
# ⚠️ flyway_schema_history.version 存的是「1」「11」，**不带 V 前缀**。
#    早先这里直接返回「V1」，与库里的值永远比不中 → 每次上线都误报「11 个待跑」，
#    进而把已应用过的破坏性迁移也一并拦下（假警报，会让人习惯性加 --allow-destructive）。
migration_version() {
  local v="${1%%__*}"          # V11__migrate_x.sql -> V11
  printf '%s' "${v#[Vv]}"      # V11 -> 11
}

# 已经成功应用过的版本（表不存在时返回空 = 全新库）
db_applied_versions() {
  db_query "SELECT version FROM flyway_schema_history WHERE success = 1;" 2>/dev/null || true
}

# 目标库里是否已经有业务表 → stdout 输出三态：has / empty / unknown。
# ⚠️ 不能拿"flyway_schema_history 为空"当"全新库"：本项目的现网库是 Hibernate
#    (ddl-auto=update) 建的，引入 Flyway 之前**根本没有** flyway_schema_history，
#    但业务表里全是要命的真实数据。靠这个探针才能区分"空库首装"与"带数据的库"。
# ⚠️ 查询失败必须落到 unknown —— 既不能被 `|| true` 吞成空、更不能当成 empty。
#    早先这里 fail-open：查询失败返回空 → 被当成「空库首装」→ 破坏性迁移不阻断，
#    正是最危险的假绿（库都连不上，plan 却报 PLAN_VERDICT=ok）。判不出来一律按「有数据」处理。
db_schema_state() {
  local n
  if ! n="$(db_query "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '${DB_NAME}' AND table_type = 'BASE TABLE' AND table_name <> 'flyway_schema_history';")"; then
    printf 'unknown'; return 0
  fi
  n="$(tr -d '[:space:]' <<<"$n")"
  if [[ -z "$n" || ! "$n" =~ ^[0-9]+$ ]]; then
    printf 'unknown'; return 0
  fi
  if (( n > 0 )); then printf 'has'; else printf 'empty'; fi
  return 0
}

# --------------------- 破坏性 DDL 的判据（供检查与单测共用）------------------
# ⚠️ **负向守卫必须枚举"所有能达成同一效果的写法"**（本仓 §其它教训，2026-09-22 固化）。
#    原先只写 `DROP[[:space:]]+(COLUMN|TABLE|INDEX|DATABASE|CONSTRAINT)`，**要求 `DROP` 后必须
#    跟一个关键词**；而 **MySQL 允许省略 `COLUMN`** —— `ALTER TABLE t DROP c` 是合法且常见的
#    写法，会被判为"非破坏性" → **不加 --allow-destructive 也照跑**。
#    ⚠️ 这是**潜伏**的洞，不是已发生的损失：实测现有 11 个迁移**没有**这种写法（命中的
#    V1/V8/V9/V10/V11 全带关键词）。但代价不对称——这道门守的是**不可逆**的数据丢失
#    （MySQL DDL 隐式提交、删掉的列只能靠备份恢复），**"假绿"比"报错"危险得多**：
#    报错只是多敲一个参数，假绿是数据没了。
#    改成"DROP 后跟任意记号"，但要求 DROP 前是**非标识符字符**：否则 `ADD COLUMN backdrop`、
#    `drop_date` 这类标识符会误报（误报的代价是"让人习惯性加 --allow-destructive"，
#    正是本仓最想避免的"安全门变成形式"）。
# ⚠️ **已知残留（有意不绕）**：本判据**不解析引号、也不认识 `DROP DEFAULT`**，故
#    ① 字符串字面量里的 `'drop down menu'`、② `ALTER COLUMN c DROP DEFAULT`（删默认值，
#    不丢数据）都会**误报**。权衡是有意的：漏判 = 不可逆丢数据；误报 = 显式拒绝 +
#    **把命中的 DDL 片段打印出来**（操作者一眼看出是假警报，一条命令即可带
#    --allow-destructive 重跑）。**刻意不用"逐条匹配再过滤 DROP DEFAULT"的写法**：
#    那会让判据与打印共用同一条正则（判据出错的爆炸半径变大）；现在两者**解耦**——
#    打印正则写错顶多显示难看，不会让门失效。
#    实测：换成这条之后，现有 11 个迁移的判定结果与旧正则**逐字一致**（不多不少）。
#
# ⚠️ 2026-10-04 追加：破坏性判据**不止 DDL**，还要纳入「删数据」（DML）。
#    ① 起因：`V21__purge_legacy_test_products.sql` 用 `DELETE FROM` 删了 15 条历史测试产品，
#       但旧判据只认 `DROP`/`TRUNCATE` ⇒ `plan` 报 `ok`、`deploy` 不要求 `--allow-destructive`，
#       操作者**看不到「本次会删数据」**。这道门守的是**不可逆**损失，`loud 优于 silent` 没做到。
#    ② 必须排除 `ON DELETE …`：V1/V7/V13/V14 等建表脚本里有大量 `ON DELETE CASCADE|SET NULL`，
#       那是**声明**父行删除时子行的动作、本身不删任何数据；不排除会把整条链误判成「会删数据」，
#       结果是操作者被训练成习惯性加 `--allow-destructive`（安全门变成形式）。
#    ③ **剥注释不在这里做**：迁移正文由 `jar_migration_body` 负责剥掉整行注释与行尾注释
#       （故 V16 注释里那 2 处 `DELETE FROM` 不会进入判据）。下面的判据函数只处理「已剥注释的正文」。
DESTRUCTIVE_DDL_RE='(^|[^[:alnum:]_])DROP[[:space:]]+[^[:space:]]|TRUNCATE'
# 打印用：把命中的 DDL 片段截出来给操作者看（上面那条只管"是不是"）。
DESTRUCTIVE_DDL_SHOW_RE='(^|[^[:alnum:]_])DROP[[:space:]]+[^,;]*|TRUNCATE[^,;]*'

# 供单测直接调用：一段迁移正文里是否含破坏性 DDL
is_destructive_ddl() { grep -qiE "$DESTRUCTIVE_DDL_RE" <<<"$1"; }

# 「删数据」的判据（DML）：`DELETE FROM t`，以及 MySQL 的多表写法 `DELETE p FROM products p`。
# ⚠️ 必须排除外键子句里的 `ON DELETE CASCADE|SET NULL|RESTRICT` —— 那是**声明**父行删除时子行
#    的动作，本身不删任何数据；不排除的话 V1/V7 这类建表脚本会全被判成「会删数据」，
#    结果是操作者被训练成习惯性加 --allow-destructive（安全门变成形式）。
DESTRUCTIVE_DML_RE='(^|[^[:alnum:]_])DELETE[[:space:]]'
DESTRUCTIVE_DML_SHOW_RE='(^|[^[:alnum:]_])DELETE[[:space:]][^;]*'

# 把外键子句里的 `ON DELETE …` 抹掉，只留真正会删行的 `DELETE`。
# 判据与**打印**共用同一份文本：否则警告里会打印出一堆 `ON DELETE CASCADE`，
# 让人对着它找半天「到底删了什么」。
# ⚠️ 用**全局替换**（`s///Ig`）而不是「按行跳过」：一份脚本里可能既建外键又删数据，
#    按行跳过会漏判后者。
strip_on_delete() { sed -E 's/ON[[:space:]]+DELETE//Ig' <<<"$1"; }

# 供单测直接调用：一段迁移正文里是否**会删数据**（DML）
is_destructive_dml() { grep -qiE "$DESTRUCTIVE_DML_RE" <<<"$(strip_on_delete "$1")"; }

# 「本次上线会不会不可逆地动数据或结构」——DDL 与 DML 的统一入口（检查与单测共用）。
is_destructive_migration() { is_destructive_ddl "$1" || is_destructive_dml "$1"; }

# 待跑迁移报告；有真·破坏性且未 --allow-destructive 时返回 1
check_pending_migrations() {
  local jar="$1"
  local list pending=() hard=() soft=() hard_dml=() v
  if [[ ! -f "$jar" ]]; then
    warn "找不到新 jar（${jar}），跳过待跑迁移检查"
    LAST_PENDING_COUNT=0; LAST_HARD_COUNT=0; LAST_FRESH_DB=0
    return 0
  fi
  if ! list="$(jar_list_migrations "$jar" 2>/dev/null)"; then
    warn "无法解析 jar 内的迁移脚本（缺 python3 / zipfile？）"
    LAST_PENDING_COUNT=0; LAST_HARD_COUNT=-1; LAST_FRESH_DB=0
    if (( ALLOW_DESTRUCTIVE )); then
      warn "已显式 --allow-destructive，继续"
      return 0
    fi
    err "无法证明待跑迁移是安全的 → **默认拒绝上线**（fail-closed）"
    err "确认无破坏性变更请显式加 --allow-destructive"
    return 1
  fi

  local applied
  applied="$(db_applied_versions || true)"
  while IFS= read -r v; do
    [[ -n "$v" ]] || continue
    if [[ -z "$applied" ]] || ! grep -qxF "$(migration_version "$v")" <<<"$applied"; then
      pending+=("$v")
    fi
  done <<<"$list"

  # baseline 版本**从 pending 里剔除**（OP-111，2026-09-24）：它不是"待跑"。
  #   `FLYWAY_BASELINE_VERSION`（默认 1）这一版**永远不会在已有库上执行**——Flyway 只写一条
  #   `<< Flyway Baseline >>` 记账（`type=BASELINE`），不下发该版本的 SQL；而"要跑迁移"这个
  #   判断只在**有数据的库**上做（空库首装的整条链也把 V1 当 baseline 记账，见下方 fresh 分支）。
  #   ⇒ 它出现在 `pending` 里只因为 **`flyway_schema_history` 尚不存在**（首次接 Flyway 前
  #   `db_applied_versions` 返回空 ⇒ 全部 jar 内脚本都被算成待跑，含 V1）。
  #   原实现只让下面的循环 `continue` 掉它的**破坏性判定**、没从数组剔除 ⇒ `PLAN_PENDING`
  #   在真机多报 1（11 应为 10）。⚠️ 剔除的**只是计数与列举**，**不影响返回码契约**
  #   （hard/soft 判定与 `return 1` 都在下方，baseline 本就永不进 `hard[]`）。
  #   ⚠️ 别把"剔除"实现成"整个丢掉"——要单独提示一行，否则读者会疑惑
  #   「jar 里明明 11 个脚本，怎么说只待跑 10 个」。
  local baseline_in_pending=0 v0
  local kept=()
  for v0 in "${pending[@]}"; do
    if [[ "$(migration_version "$v0")" == "$FLYWAY_BASELINE_VERSION" ]]; then
      baseline_in_pending=1
    else
      kept+=("$v0")
    fi
  done
  pending=("${kept[@]}")

  if (( ${#pending[@]} == 0 )); then
    if (( baseline_in_pending )); then
      # 只剩 baseline：jar 里除 V1 外都与库一致。V1 既已在库上（BASELINE 记账）---
      # 或在空库首装时按 baseline 记账 --- 两种情况都无"待跑"。
      log "待跑迁移：无（jar 内仅 ${FLYWAY_BASELINE_VERSION} 为 baseline 版本，已有库不执行）"
    else
      log "待跑迁移：无（jar 内迁移与 flyway_schema_history 已一致）"
    fi
    LAST_PENDING_COUNT=0; LAST_HARD_COUNT=0; LAST_FRESH_DB=0
    return 0
  fi
  LAST_PENDING_COUNT=${#pending[@]}
  if (( baseline_in_pending )); then
    log "（jar 内另有 1 个 baseline 版本 V${FLYWAY_BASELINE_VERSION}，已有库不执行、未计入待跑）"
  fi

  # 空库首装 vs 带数据的库增量：两者的 DROP 风险完全不同。
  # 空库首装 = 整条迁移链从零跑，没有任何数据可丢，DROP COLUMN 只是设计好的演进；
  # 带数据的库 = DROP COLUMN 删的是真列，不可逆。判不出来一律按"带数据"处理（fail-closed）。
  local fresh=0 state
  state="$(db_schema_state)"
  if [[ "$state" == "empty" ]]; then
    fresh=1
    log "目标库无业务表 → 按「空库首装」判定（DROP 无数据可丢，仅提示）"
  elif [[ "$state" == "unknown" ]]; then
    # 只有 empty 才 fresh=1；has 与 unknown 都走阻断口径（fail-closed）。
    warn "无法确认目标库是否已有业务表（查询失败）→ 按「有数据」处理（fail-closed）"
    log "目标库状态未知 → 按「增量上线」判定（DROP 视为真实风险）"
  else
    log "目标库已有业务表 → 按「增量上线」判定（DROP 视为真实风险）"
  fi
  LAST_FRESH_DB=$fresh

  log "待跑迁移 ${#pending[@]} 个："
  local body
  for v in "${pending[@]}"; do
    body="$(jar_migration_body "$jar" "$v" 2>/dev/null || true)"
    # ⚠️ baseline 版本已在上面从 pending 里剔除（OP-111），正常**不会**走到这里。
    #    留着这一支是**纵深防御**：万一上面的剔除被改坏/漏掉，这里会显式报警（loud 优于 silent），
    #    而不是让它悄悄参与破坏性判定。仍然 continue —— 即"漏剔"也不会被误判为 destructive。
    if [[ "$(migration_version "$v")" == "$FLYWAY_BASELINE_VERSION" ]]; then
      warn "  ⚠️ ${v}：baseline 版本未从待跑列表中剔除（见 OP-111 的剔除逻辑已失效）"
      continue
    fi
    if (( fresh )); then
      if is_destructive_migration "$body"; then
        log "  · ${v}（含 DROP/DELETE，但目标库为空库首装，无数据可丢）"
      else
        log "  · ${v}"
      fi
      continue
    fi
    if is_destructive_migration "$body"; then
      hard+=("$v")
      warn "  ⚠️ 破坏性：${v}"
      grep -m12 -oiE "$DESTRUCTIVE_DDL_SHOW_RE" <<<"$body" \
        | sed 's/^/        /' || true
      strip_on_delete "$body" | grep -m12 -oiE "$DESTRUCTIVE_DML_SHOW_RE" \
        | sed 's/^/        /' || true
      if is_destructive_dml "$body"; then hard_dml+=("$v"); fi
    elif grep -qiE 'MODIFY[[:space:]]+COLUMN|CHANGE[[:space:]]+COLUMN|RENAME[[:space:]]+TABLE' <<<"$body"; then
      soft+=("$v")
      warn "  ⚠️ 可能收窄/改名（请人工确认）：${v}"
    else
      log "  · ${v}"
    fi
  done

  LAST_HARD_COUNT=${#hard[@]}
  if (( ${#hard[@]} > 0 )); then
    err "本次上线会执行 ${#hard[@]} 个**破坏性迁移**：${hard[*]}"
    err "MySQL 的 DDL 隐式提交、无法整体回滚；删掉的列只能靠备份恢复。"
    # OP-133：给出「怎么改才不用加这个旗标」的出路。
    # 为什么把这段印在**拒绝**现场：这道门每次被撞开，操作者的处境都是"要上线、被拦住了"，
    # 此时唯一被强化的是"加个旗标就能过"——于是安全门退化成形式（本仓最想避免的失效模式）。
    # 把 expand-contract 写在拒绝信息里，是把"改脚本"变成现场看得见的一条路。
    # ⚠️ 只说路径、不自动改脚本：拆分迁移是**语义**判断（哪些读路径还依赖旧列），
    #    脚本猜不出来，猜错比不猜更糟。
    err "  出路（expand-contract，见《Flyway迁移脚本模板与规范》§七）："
    err "    ① 本次发布只「扩」：新增列/新表 + 双写，旧列**保留**（不 DROP）—— 结构可向后兼容；"
    err "    ② 应用切到只读新结构、观察一个发布周期；"
    err "    ③ 下一次发布再「缩」：单独一个 DROP 迁移（届时才是真正不可逆的一步）。"
    err "  ⇒ 拆成两次之后，回滚第一次发布只需换回旧 jar（旧列还在）；"
    err "     合并成一次则旧 jar 会因缺列**启动即失败**（ddl-auto=validate 下必然）。"
    if (( ${#hard_dml[@]} > 0 )); then
      err "其中 ${#hard_dml[@]} 个会**删数据**（DELETE）：${hard_dml[*]}"
      err "删掉的行只能靠备份恢复 —— Flyway 不会替你回滚。"
    fi
    if (( ALLOW_DESTRUCTIVE )); then
      warn "已显式 --allow-destructive，继续（备份是唯一退路）"
    else
      err "拒绝继续。确认已备份且接受不可逆变更后，重跑并加 --allow-destructive"
      return 1
    fi
  fi
  if (( ${#soft[@]} > 0 )); then
    warn "另有 ${#soft[@]} 个可能收窄/改名的迁移：${soft[*]}"
  fi
  return 0
}

# --------------------------- 健康门禁 ---------------------------------------
# 轮询 readiness 直到 UP；返回 JSON 到 stdout，失败返回 1
wait_backend_ready() {
  local timeout="${1:-$BACKEND_TIMEOUT}" waited=0 body fail_streak=0 state
  while (( waited < timeout )); do
    state="$(systemctl is-active "$APP_NAME" 2>/dev/null || true)"
    if [[ "$state" == "failed" ]]; then
      err "systemd 报 ${APP_NAME} 进入 failed 状态（启动即崩）"
      return 1
    fi
    body="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null || true)"
    if [[ "$body" == *'"status":"UP"'* ]]; then printf '%s' "$body"; return 0; fi
    if [[ "$state" != "active" ]]; then
      fail_streak=$((fail_streak + 1))
      if (( fail_streak >= 5 )); then
        err "${APP_NAME} 连续 ${fail_streak} 次不在 active 状态（当前：${state:-未知}）"
        return 1
      fi
    else
      fail_streak=0
    fi
    sleep 3; waited=$((waited + 3))
    (( waited % 15 == 0 )) && log "  等待后端就绪… ${waited}s"
  done
  err "等待后端就绪超时（${timeout}s）"
  return 1
}

wait_web_up() {
  local timeout="${1:-$WEB_TIMEOUT}" waited=0 code
  while (( waited < timeout )); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$WEB_URL" 2>/dev/null || true)"
    if [[ "$code" == "200" ]]; then return 0; fi
    sleep 3; waited=$((waited + 3))
  done
  err "等待前端就绪超时（${timeout}s，最后一次 HTTP ${code:-无响应}）"
  return 1
}

backend_journal_tail() {
  journalctl -u "$APP_NAME" --since "5 min ago" --no-pager 2>/dev/null | tail -n "${1:-60}" || true
}

# 启动日志里出现这几类字样，直接点名——比只报「起不来」有用得多
diagnose_backend_log() {
  local logs; logs="$(backend_journal_tail 120)"
  [[ -z "$logs" ]] && return 0
  if grep -q 'SchemaManagementException' <<<"$logs"; then
    err "命中 SchemaManagementException：实体与库结构不一致（ddl-auto=validate 的预期拦截）"
    grep -m3 -o 'Schema-validation:[^"]*' <<<"$logs" | sed 's/^/        /' || true
  fi
  if grep -q 'DdlAutoProductionCheck' <<<"$logs"; then
    warn "命中 DdlAutoProductionCheck：prod 下 ddl-auto 不是 validate（JPA_DDL_AUTO 没生效？）"
  fi
  # 判据 = 日志里出现该类名（dev/prod 两个 profile 下 root 都是 INFO，故一定落到 journald）。
  # 这条从 2026-10-26 起**主要出现在失败路径**：该守卫已改 fail-fast（见其类注释），命中时后端
  #    直接起不来、健康门禁失败。但仍有两条路会走到这里：(a) 有人显式设了逃生阀放行 —— 服务照常
  #    起来，而 application-prod.yml 根本没加载，这是唯一线索；(b) 回滚到旧 jar（log-only 行为）。
  #    两条都必须点名，否则操作者只看到"没起来/起来了"，不知道根因是 profile 错了。
  if grep -q 'DevProfileProductionGuard' <<<"$logs"; then
    err "命中 DevProfileProductionGuard：**跑的是 dev profile**（守卫已 fail-fast：服务多半没起来；若起来了=被逃生阀放行）"
    err "    后果（application-prod.yml 未加载，四条静默回落）："
    err "      ① CORS 白名单 → 通配 * 且 allowCredentials(true)（任意站点可发携带凭据的跨域请求）"
    err "      ② OSS 凭据 → your-* 占位符（上传接口返回成功，文件不落 OSS）"
    err "      ③ spring.jpa.hibernate.ddl-auto → update（Hibernate 可改生产表结构）"
    err "      ④ app.jwt.cookie-secure → false（会话 Cookie 不带 Secure）"
    err "    修法：给服务进程设 SPRING_PROFILES_ACTIVE=prod 后重启"
    err "          systemd 单元已含该行；**手工 java -jar 必须显式带上**（这正是本守卫要抓的场景）"
    err "    自检：systemctl show -p Environment ${APP_NAME} | grep SPRING_PROFILES_ACTIVE"
  fi
  if grep -q "Could not resolve placeholder" <<<"$logs"; then    err "命中 Could not resolve placeholder：${ENV_FILE} 缺变量"
    grep -m3 -o "Could not resolve placeholder '[^']*'" <<<"$logs" | sed 's/^/        /' || true
  fi
  # OSS 未配置不再"降级为 mock"：未开 mock 时五个操作直接抛异常（上传 500），
  # 开了 mock 才会返回假结果——所以这两条的处理方向是相反的，必须分开报。
  if grep -q 'app.oss.mock-enabled=true' <<<"$logs"; then
    err "生产上 OSS mock 开关被打开（app.oss.mock-enabled=true）：上传返回的是假 URL，会被当真落库，必须关掉"
  elif grep -q 'OSS not configured' <<<"$logs"; then
    warn "OSS 未配置：上传/删除/存在性/预签名会直接报错（500），不再写假地址"
  fi
  if grep -q 'Successfully applied' <<<"$logs"; then
    log "Flyway：$(grep -m1 -o 'Successfully applied [0-9]* migrations.*' <<<"$logs")"
  fi
  if grep -q 'Successfully baselined' <<<"$logs"; then
    log "Flyway：$(grep -m1 -o 'Successfully baselined schema with version: [0-9]*' <<<"$logs")"
  fi
  # ⚠️ 2026-09-24 真机事故：这一步的报错原文是 Logback 的
  #    'RollingFileAppender[FILE] - openFile(logs/klearvoy-backend.log,true) call failed.
  #     java.io.FileNotFoundException: logs/klearvoy-backend.log (Permission denied)'，
  #    夹在几十行 Spring 堆栈里，操作者很难一眼看出"是日志目录权限、不是新 jar 有问题"。
  if grep -q 'Logback configuration error detected' <<<"$logs" \
     && grep -qE 'openFile\(.*\) call failed|\(Permission denied\)' <<<"$logs"; then
    err "  ↑ 后端崩在 **Logback 初始化**，不是新 jar 本身有问题：日志目录不可写"
    err "    根因：systemd 的 WorkingDirectory=${APP_DIR} + application.yml 的"
    err "          logging.file.path=logs（相对路径 ⇒ ${APP_DIR}/logs）"
    err "    修法：chown -R ${APP_USER}:${APP_USER} ${APP_DIR}/logs"
    err "    自检：runuser -u ${APP_USER} -- touch ${APP_DIR}/logs/.probe"
  fi
  return 0
}

# --------------------------- 运行期目录 -------------------------------------
# ⚠️ 2026-09-24 真机踩坑：`User=klearvoy` + `WorkingDirectory=/opt/klearvoy` +
#    `application.yml` 的 `logging.file.path: logs`（**相对路径** ⇒ `/opt/klearvoy/logs`）。
#    Logback 在 ApplicationContext 刷新**之前**初始化（LoggingApplicationListener
#    .initializeSystem），而它的失败是**致命的**：
#        IllegalStateException: Logback configuration error detected:
#        ERROR RollingFileAppender[FILE] - openFile(logs/klearvoy-backend.log,true) failed
#        java.io.FileNotFoundException: logs/klearvoy-backend.log (Permission denied)
#    → 后端秒退、健康门禁 150s 白等、**回滚也起不来**（回滚只换 jar，不解决属主）。
#    所以"服务用户能不能写自己的运行期目录"必须在换 jar 之前就钉住：
#    这一步既可能在 init（以 root 建目录）之后被别的 root 操作弄脏，也可能因为
#    历史上的现网 unit 是 `User=root` 而留下 root 属主的 logs/。
#    判据要**落到具体文件上**（能创建就能写），别只看目录属主——ACL / 挂载选项也算数。
ensure_runtime_dirs() {
  if (( DRY_RUN )); then log "DRY-RUN：确保 ${APP_DIR}/logs 属 ${APP_USER} 且可写"; return 0; fi
  mkdir -p "${APP_DIR}/logs"
  # 只动运行期目录，不 -R 整个 APP_DIR：incoming/ 里是 root 收下的上传件，
  # 整体 chown 会顺带改变那些文件的属主（本仓红线是"每步可回退、变更面最小"）。
  chown "${APP_USER}:${APP_USER}" "${APP_DIR}/logs" 2>/dev/null || true
  chmod u+rwx "${APP_DIR}/logs" 2>/dev/null || true
  # 目录属主对了还不够：历史遗留的 root 属主日志文件会让 RollingFileAppender
  # 在 rename/rotate 时失败（新文件建得出、滚动却炸）。
  if compgen -G "${APP_DIR}/logs/*" >/dev/null; then
    chown "${APP_USER}:${APP_USER}" "${APP_DIR}"/logs/* 2>/dev/null || true
  fi
  # 真正的判据（loud 优于 silent）：以服务用户身份**实际写一个文件**，写不了就中止。
  # 用 runuser/su 而非 `sudo -u`（前者是 util-linux 自带，init 已保证在）。
  local probe="${APP_DIR}/logs/.write-probe.$$"
  if id -u "$APP_USER" >/dev/null 2>&1; then
    if have runuser; then
      if ! runuser -u "$APP_USER" -- touch "$probe" 2>/dev/null; then
        err "服务用户 ${APP_USER} 无法写入 ${APP_DIR}/logs —— 后端会在 Logback 初始化时直接退出"
        err "  修法：chown -R ${APP_USER}:${APP_USER} ${APP_DIR}/logs"
        err "  自检：runuser -u ${APP_USER} -- touch ${APP_DIR}/logs/.probe"
        return 1
      fi
    else
      warn "没有 runuser，跳过 ${APP_USER} 写权限实测（只按属主判断）"
    fi
  else
    warn "服务用户 ${APP_USER} 不存在（现网 unit 可能仍是 User=root）—— 跳过写权限实测"
  fi
  rm -f "$probe" 2>/dev/null || true
  log "运行期目录就绪：${APP_DIR}/logs（属 ${APP_USER}）"
  return 0
}

# --------------------------- 后端部署 ---------------------------------------
deploy_backend() {
  local jar="$1" prev_jar="${APP_DIR}/${JAR_NAME}.prev"
  step "后端：换入新 jar"
  [[ -f "$jar" ]] || die "暂存的 jar 不存在：${jar}"
  log "新 jar：$(basename "$jar")（$(du -h "$jar" | cut -f1)）"

  if (( DRY_RUN )); then
    log "DRY-RUN：备份现网 jar → ${prev_jar}；换入 ${jar}；restart ${APP_NAME}"
    return 0
  fi
  mkdir -p "$APP_DIR"
  # 换 jar 之前先确保服务用户能写运行期目录 —— 否则"服务起不来"会在健康门禁里
  # 被误报成"新 jar 有问题"，还会连带把回滚也拖下水（见本函数上方注释）。
  ensure_runtime_dirs || die "运行期目录不可写（${APP_DIR}/logs）—— 后端必然启动失败，已中止"
  # 现网 jar 留底（OP-133）：固定名 `.prev`（自动回滚用）+ 带时间戳副本（可回溯更早版本）。
  # ⚠️ 两者职责不同，缺一不可：`.prev` 是 rollback_backend 唯一认的那个名字；
  #    带时间戳副本是"上一版也是坏的"时唯一的退路 —— 连续两次发布只会覆盖 `.prev`，
  #    不会覆盖历史副本（历史副本按 KEEP_ROLLBACK_SLOTS 份滚动清理）。
  # ⚠️ 清理传的是 `${JAR_NAME}.*`（带点）：写成 `${JAR_NAME}*` 会把**正在用的**那份
  #    `${APP_DIR}/${JAR_NAME}` 之外的活文件也圈进来，语义就错了（见 prune_rollback_slots 上方）。
  if [[ -f "${APP_DIR}/${JAR_NAME}" ]]; then
    cp -f "${APP_DIR}/${JAR_NAME}" "$prev_jar"
    cp -f "${APP_DIR}/${JAR_NAME}" "${BACKUP_DIR}/${JAR_NAME}.${DEPLOY_TS}"
    log "已留底：$(basename "$prev_jar") + backup/$(basename "$JAR_NAME").${DEPLOY_TS}"
    # ⚠️ `|| die`：此处**尚未停服**，清理失败就中止是最便宜的时机。
    #    若放过去，后面 cp/mv/启服务会一个个失败，而根因（槽位删不掉）不会出现在任何一条报错里。
    prune_rollback_slots "$BACKUP_DIR" "${JAR_NAME}.*" "后端 jar" \
      || die "旧 jar 槽位清理失败（见上）—— 已中止，服务未停"
  else
    warn "现网还没有 ${JAR_NAME}（首次部署），无 jar 可留底"
  fi

  log "停止 ${APP_NAME}"
  systemctl stop "$APP_NAME" 2>/dev/null || true

  # 原子换入：同文件系统内 mv，避免「原地覆盖正在运行的 jar」
  mv -f "$jar" "${APP_DIR}/${JAR_NAME}"
  chown "${APP_USER}:${APP_USER}" "${APP_DIR}/${JAR_NAME}" 2>/dev/null || true

  log "启动 ${APP_NAME}"
  systemctl start "$APP_NAME"

  step "后端：健康门禁（最多 ${BACKEND_TIMEOUT}s）"
  local body
  if body="$(wait_backend_ready)"; then
    log "后端就绪：${body}"
    diagnose_backend_log
    return 0
  fi
  err "后端未通过健康门禁"
  diagnose_backend_log
  err "最后 40 行日志："
  backend_journal_tail 40 | sed 's/^/        /' || true
  return 1
}

rollback_backend() {
  local prev_jar="${APP_DIR}/${JAR_NAME}.prev"
  warn "回滚后端：用 ${prev_jar} 换回"
  if [[ ! -f "$prev_jar" ]]; then
    err "没有 ${prev_jar}，无法自动回滚后端 —— 请人工处理"
    list_rollback_slots "$BACKUP_DIR" "${JAR_NAME}.*" "后端 jar"
    return 1
  fi
  systemctl stop "$APP_NAME" 2>/dev/null || true
  cp -f "$prev_jar" "${APP_DIR}/${JAR_NAME}"
  # ⚠️ 回滚同样要过这一关：2026-09-24 真机事故里，故障原因是 logs/ 属主（**不在被回滚的
  #    jar 上**），于是"换回旧 jar"照样起不来 —— 回滚形同虚设。回滚路径必须与部署路径
  #    同口径，否则它只能在"故障确实由新 jar 引起"时才有用。
  ensure_runtime_dirs || warn "运行期目录仍不可写，回滚后大概率仍起不来（见上方提示）"
  systemctl start "$APP_NAME"
  local body
  if body="$(wait_backend_ready 90)"; then
    log "后端已回滚并恢复：${body}"
    return 0
  fi
  err "后端回滚后仍未就绪 —— 需要人工介入"
  backend_journal_tail 40 | sed 's/^/        /' || true
  return 1
}

# --------------------------- 前端部署 ---------------------------------------
sync_web_assets() {
  local src="${STAGED_ASSETS}" tar="${STAGED_ASSETS}.tar.gz"
  # 本地上传的是 web-assets.tar.gz（文件，release.ps1 的 AssetsTarName）；这里先解包成
  # ${STAGED_ASSETS}/ 目录再同步。⚠️ 早先只认目录、全脚本从不解包这个 tar →
  # 静态资源每次都**静默**不同步（新文案 / 新图片 / package.json 全上不了线，且无任何提示）。
  if [[ -f "$tar" ]]; then
    log "解包静态资源 $(basename "$tar") → ${src}/"
    run rm -rf "$src"
    run mkdir -p "$src"
    run tar -xzf "$tar" -C "$src"
    # ⚠️ 解包后**不删** tar：它是下一轮 `Push-Artifact` 的 sha256 对比基准。
    #    删掉后服务器上永远没有同名文件 → 每次发版都重传整个 public/（73MB）。
    #    保留占约 73MB 磁盘（/opt 还有 12G），换掉每次数十分钟的上传。
  fi
  if [[ ! -d "$src" ]]; then
    # 不许再静默 return：tar 与目录都没有时，静态资源本轮就是不上线，必须点名。
    (( DRY_RUN )) || warn "静态资源 ${src}/ 不存在（也没有 $(basename "$tar")）—— i18n/public/package.json/.npmrc 本次不会同步"
    return 0
  fi
  log "同步静态资源（i18n/ public/，--delete 清理已删除文件）"
  if have rsync; then
    for d in i18n public; do
      if [[ -d "${src}/${d}" ]]; then
        run rsync -a --delete "${src}/${d}/" "${WEB_DIR}/${d}/"
      fi
    done
  else
    warn "服务器没有 rsync，退化为 cp（不会清理已删除的文件）"
    for d in i18n public; do
      [[ -d "${src}/${d}" ]] && run cp -r "${src}/${d}/." "${WEB_DIR}/${d}/"
    done
  fi
  # .npmrc 含 legacy-peer-deps=true。线上 npm ci 只读 WEB_DIR：不同步它，
  # openapi-typescript@7（peer typescript@^5）会对上根上的 TypeScript 6 而 ERESOLVE。
  for f in package.json package-lock.json next.config.ts .npmrc; do
    [[ -f "${src}/${f}" ]] && run cp -f "${src}/${f}" "${WEB_DIR}/${f}"
  done
  return 0
}

# lockfile v2/v3：packages["node_modules/next"].version。读不出就打印空（调用方不因此 npm ci）。
lockfile_next_version() {
  local lock="$1"
  [[ -f "$lock" ]] || return 0
  python3 - "$lock" <<'PY' | tr -d '\r' || true
import json, sys
sys.stdout.reconfigure(newline="\n")
try:
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)
except Exception:
    sys.exit(0)
pkgs = data.get("packages") or {}
meta = pkgs.get("node_modules/next") or {}
ver = meta.get("version") or ""
if isinstance(ver, str) and ver.strip():
    print(ver.strip())
PY
}

# 已装的 next。目录不存在时打印空，调用方把它当成「未安装」。
installed_next_version() {
  local pkg="${WEB_DIR}/node_modules/next/package.json"
  [[ -f "$pkg" ]] || return 0
  python3 - "$pkg" <<'PY' | tr -d '\r' || true
import json, sys
sys.stdout.reconfigure(newline="\n")
try:
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)
except Exception:
    sys.exit(0)
ver = data.get("version") or ""
if isinstance(ver, str) and ver.strip():
    print(ver.strip())
PY
}

# npm ci 默认关着（FORCE_NPM_CI=0）。升 Next 之后若漏了 --force-npm-ci，
# package.json / lock 已是新版本，node_modules/next 仍是旧的，新 .next 一启动就
# 找 ensureInstrumentation（旧版没有这个导出）。
# 只在「本轮资源包里真有 package-lock.json」且 lock 里的 next 与已装版本不一致时自动打开。
# 读不出版本就不猜：1GB 机器上不该每次发版都 npm ci。升大/小版本仍应显式带旗标
# （-SkipAssets 时服务器上可能还是上一轮的 lock，自动检测不会开）。
maybe_force_npm_ci() {
  (( FORCE_NPM_CI )) && return 0
  local staged="${STAGED_ASSETS}/package-lock.json"
  [[ -f "$staged" ]] || return 0
  local want have
  want="$(lockfile_next_version "$staged")"
  if [[ -z "$want" ]]; then
    warn "本轮同步了 package-lock.json，但读不出 next 版本，不自动 npm ci。升 Next 大/小版本请显式加 --force-npm-ci"
    return 0
  fi
  have="$(installed_next_version)"
  if [[ "$want" != "$have" ]]; then
    log "package-lock 里的 next@${want} 与已装 node_modules/next@${have:-未安装} 不一致，自动 npm ci"
    FORCE_NPM_CI=1
  fi
  return 0
}

# 前端生产 env（${WEB_DIR}/.env）：Next.js 在 `next start` 启动时**无条件**加载 .env（不依赖
# NODE_ENV），用它注入 INTERNAL_API_BASE，让 SSR 取数显式走内网后端，而不是依赖
# lib/server-api.ts 里的兜底 127.0.0.1:8080（兜底也能用，但"隐式"且绕过 Nginx 的访问日志/
# 边缘限流/边缘缓存，且后端一旦不在本机就会静默连错地址）。
# ⚠️ 不用 .env.production：前端 pm2 进程没有 NODE_ENV=production（pm2 start 不传播内联 env），
#   .env.production 不会被加载；.env 在所有模式下都加载，故用它。
# 幂等：文件已有 INTERNAL_API_BASE 行则保留（尊重运维手改，例如后端移到独立主机时改成真实内网地址），
#   否则补一行；绝不整体覆盖 .env（里面可能有别的键）。
ensure_web_env() {
  (( DRY_RUN )) && { log "DRY-RUN：确保 ${WEB_ENV_FILE} 含 INTERNAL_API_BASE"; return 0; }
  [[ -d "$WEB_DIR" ]] || return 0
  if [[ -f "$WEB_ENV_FILE" ]] && grep -q '^INTERNAL_API_BASE=' "$WEB_ENV_FILE"; then
    return 0
  fi
  if [[ -f "$WEB_ENV_FILE" ]]; then
    log "向 ${WEB_ENV_FILE} 追加 INTERNAL_API_BASE（单实例同机默认 http://127.0.0.1:8080）"
    printf 'INTERNAL_API_BASE=http://127.0.0.1:8080\n' >> "$WEB_ENV_FILE"
  else
    log "创建 ${WEB_ENV_FILE}（INTERNAL_API_BASE=http://127.0.0.1:8080）"
    printf 'INTERNAL_API_BASE=http://127.0.0.1:8080\n' > "$WEB_ENV_FILE"
  fi
  chown "${APP_USER}:${APP_USER}" "$WEB_ENV_FILE" 2>/dev/null || true
  chmod 600 "$WEB_ENV_FILE" 2>/dev/null || true
}

deploy_frontend() {
  local tar="$1" new_dir="${WEB_DIR}/.next.new" bak_dir="${WEB_DIR}/.next.bak"
  step "前端：换入新构建"
  [[ -f "$tar" ]] || die "暂存的前端产物不存在：${tar}"

  if (( DRY_RUN )); then
    log "DRY-RUN：解包 ${tar} → ${new_dir}；.next → .next.bak；.next.new → .next；pm2 restart ${PM2_APP}"
    return 0
  fi
  mkdir -p "$WEB_DIR"
  rm -rf "$new_dir"
  mkdir -p "$new_dir"
  TMP_PATHS+=("$new_dir")

  # tar 内顶层是 .next/，--strip-components=1 解到 .next.new 里
  tar -xzf "$tar" -C "$new_dir" --strip-components=1
  [[ -d "${new_dir}/static" ]] || warn "${new_dir}/static 不存在 —— 产物可能不完整（期望 .next/static）"

  sync_web_assets
  ensure_web_env
  maybe_force_npm_ci

  if (( FORCE_NPM_CI )); then
    # 双保险：.npmrc 同步到位后 npm 也会读到 legacy-peer-deps；这里仍显式传旗标，
    # 避免 .npmrc 漏同步时 TS6 peer 把生产安装挡死（装一半则 node_modules/next 停在旧版）。
    step "前端：npm ci --omit=dev --legacy-peer-deps"
    ( cd "$WEB_DIR" && run npm ci --omit=dev --legacy-peer-deps --no-audit --no-fund )
  fi

  # 原子换入：旧的 mv 走（O(1)），新的 mv 进来
  # ⚠️ OP-133：`.next` 在换成 `.next.bak` 之前**先留一份带时间戳的历史副本**。
  #    只用 `.next.bak` 的话，连续两次发布就把它覆盖掉 —— 而「上一版本身也坏了」恰恰是
  #    需要回退到更早版本的最常见场景（本次发布的缺陷 + 上次发布留下的隐患）。
  #    用 `cp -a` 而不是 mv：`.next.bak` 仍要拿到同一份，两条回滚路径都得留得住。
  #    ⚠️ 这是**目录树**拷贝（数千文件、上百 MB），比 jar 的 `cp -f` 慢一个量级 ——
  #    放在这里是有意的取舍：它发生在**停服之前**（此时前端还在正常服务），
  #    用几秒换「回得到更早版本」；真要省这点时间应先解决停服窗口本身（该报告的另一条）。
  #    ⚠️ 清理传的是 `.next.[0-9]*` 而不是 `.next.*`：后者会把 **`.next.bak`**（rollback_frontend
  #       唯一认的那个名字）当成"历史副本"删掉 —— 那是把自动回滚的退路本身清掉。
  #       历史副本命名一律 `.next.<yyyyMMdd>_<HHMMSS>`，首字符必为数字（见 prune_rollback_slots 上方）。
  if [[ -d "${WEB_DIR}/.next" ]]; then
    if (( DRY_RUN )); then
      log "DRY-RUN：会先留历史副本 ${ROLLBACK_DIR}/.next.${DEPLOY_TS}"
    else
      run mkdir -p "$ROLLBACK_DIR"
      run cp -a "${WEB_DIR}/.next" "${ROLLBACK_DIR}/.next.${DEPLOY_TS}"
      log "已留历史副本：${ROLLBACK_DIR}/.next.${DEPLOY_TS}"
      # ⚠️ `|| die`：下面紧接着 cp -a 整个 .next（数十 MB 起）—— 磁盘真满的话
      #    会在中途失败并留下半坏状态，比在这里停下贵得多。
      prune_rollback_slots "$ROLLBACK_DIR" ".next.[0-9]*" "前端构建产物" \
        || die "旧前端构建产物槽位清理失败（见上）—— 已中止"
    fi
  fi
  rm -rf "$bak_dir"
  if [[ -d "${WEB_DIR}/.next" ]]; then mv "${WEB_DIR}/.next" "$bak_dir"; fi
  mv "$new_dir" "${WEB_DIR}/.next"
  # ⚠️ 同上：保留 next-build.tar.gz 作为下一轮 sha256 基准，别删（约 29MB）。
  #    删掉它会让「内容没变就跳过上传」永久失效。

  step "前端：重启 PM2"
  if pm2 describe "$PM2_APP" >/dev/null 2>&1; then
    run pm2 restart "$PM2_APP" --update-env
  else
    log "PM2 里还没有 ${PM2_APP}，按部署手顺 §7.3 新建"
    ( cd "$WEB_DIR" && run pm2 start ./node_modules/next/dist/bin/next \
        --name "$PM2_APP" -- start -H 127.0.0.1 -p "$WEB_PORT" )
  fi
  run pm2 save

  step "前端：健康门禁（最多 ${WEB_TIMEOUT}s）"
  if wait_web_up; then
    log "前端就绪：HTTP 200 @ ${WEB_URL}"
    return 0
  fi
  err "前端未通过健康门禁"
  pm2 logs "$PM2_APP" --err --lines 30 --nostream 2>/dev/null | sed 's/^/        /' || true
  return 1
}

rollback_frontend() {
  local bak_dir="${WEB_DIR}/.next.bak"
  warn "回滚前端：用 ${bak_dir} 换回"
  if [[ ! -d "$bak_dir" ]]; then
    err "没有 ${bak_dir}，无法自动回滚前端 —— 请人工处理"
    list_rollback_slots "$ROLLBACK_DIR" ".next.[0-9]*" "前端构建产物"
    return 1
  fi
  pm2 stop "$PM2_APP" 2>/dev/null || true
  rm -rf "${WEB_DIR}/.next"
  mv "$bak_dir" "${WEB_DIR}/.next"
  pm2 start "$PM2_APP" 2>/dev/null || pm2 restart "$PM2_APP" 2>/dev/null || true
  pm2 save 2>/dev/null || true
  if wait_web_up 60; then
    log "前端已回滚并恢复"
    return 0
  fi
  err "前端回滚后仍未就绪 —— 需要人工介入"
  return 1
}

# --------------------------- 核验 -------------------------------------------
# pm2 里某个进程的状态（读不到就返回「未知」）
pm2_status_of() {
  local name="$1" out
  out="$(pm2 jlist 2>/dev/null | python3 -c '
import json, sys
sys.stdout.reconfigure(newline="\n")
name = sys.argv[1]
try:
    data = json.load(sys.stdin)
except Exception:
    print("未知"); raise SystemExit(0)
print(next((x["pm2_env"]["status"] for x in data if x["name"] == name), "未找到"))
' "$name" 2>/dev/null | tr -d '\r')" || true
  printf '%s' "${out:-未知}"
  return 0
}

# 单实例前置检查（只读断言）。
# 为什么需要：限流（IpRateLimiter / LoginRateLimiter）、配额（QuotaService）与机翻去重
#   （TranslationGenerationService#inFlight）都是**进程内状态**。多实例下它们不会报错，
#   只会静默失效——每个实例各自计数、各自限额，等于把限制放大 N 倍。
# 适用前提：nginx 用 `upstream klearvoy_backend` 反代、后端由 systemd 单元 klearvoy-backend 管理。
#   不满足前提的环境按「无法确认」处理（fail-closed）：宁可中止发版，也不要带着多实例上线。
# 只读：不 reload、不 restart、不改配置、不写文件。
# 返回：三条全部满足 → 0；任一不满足或无法确认 → 1（调用方决定是中止还是记失败）。
# 副作用：SINGLE_INSTANCE_OK=1 表示本次通过，0 表示未通过。
#   cmd_rollback 会把 cmd_verify 的返回码按 OP-110 吞掉，但仍要单独看见这一项。
assert_single_instance() {
  local failed=0
  SINGLE_INSTANCE_OK=0

  # ① nginx 实际加载的配置（`nginx -T` 的运行态输出，不是磁盘上的模板文件）
  local nginx_conf="" upstream_block="" server_count=""
  if ! have nginx; then
    err "  单实例检查①失败：找不到 nginx 命令 ⇒ 无法确认 upstream 节点数"
    failed=1
  else
    if (( EUID == 0 )); then
      nginx_conf="$(nginx -T 2>&1 || true)"
    elif have sudo; then
      # 与脚本其余部分一致：非 root 时按需 sudo；`-n` 不交互，拿不到权限就按失败处理。
      nginx_conf="$(sudo -n nginx -T 2>&1 || true)"
    else
      err "  单实例检查①失败：非 root 且无 sudo ⇒ 读不到 nginx 运行配置，无法确认 upstream 节点数"
      failed=1
    fi
    if [[ -n "$nginx_conf" ]]; then
      upstream_block="$(awk '/^[[:space:]]*upstream[[:space:]]+klearvoy_backend[[:space:]]*\{/{f=1} f{print} f&&/^[[:space:]]*\}/{exit}' <<<"$nginx_conf")"
      if [[ -z "$upstream_block" ]]; then
        err "  单实例检查①失败：nginx -T 输出里没有 upstream klearvoy_backend ⇒ 无法确认节点数"
        err "    实际：未找到该 upstream（可能权限不足、nginx 未部署，或 upstream 名称已改）"
        failed=1
      else
        server_count="$(grep -cE '^[[:space:]]*server[[:space:]]+' <<<"$upstream_block" || true)"
        if (( server_count != 1 )); then
          err "  单实例检查①失败：upstream klearvoy_backend 期望 1 个 server，实际 ${server_count} 个"
          err "    原因：疑似已启用多实例。限流/配额/机翻去重都是进程内状态，多实例下会静默失效。"
          err "    处置：先引入 Redis 等外置共享状态，再启用多实例。"
          failed=1
        fi
      fi
    fi
  fi

  # ② systemd 只认一个 MainPID：非 0 单值，且该 PID 确实是 java
  local main_pid="" comm=""
  if ! have systemctl; then
    err "  单实例检查②失败：没有 systemctl ⇒ 无法确认 ${APP_NAME} 的 MainPID（本检查仅适用于 systemd 部署）"
    failed=1
  else
    main_pid="$(systemctl show -p MainPID --value "$APP_NAME" 2>/dev/null | tr -d '[:space:]' || true)"
    if [[ -z "$main_pid" || "$main_pid" == "0" || ! "$main_pid" =~ ^[0-9]+$ ]]; then
      err "  单实例检查②失败：systemctl 给出的 MainPID 期望非 0 单值，实际 '${main_pid:-空}'"
      err "    原因：${APP_NAME} 未运行，或未安装为同名 systemd 单元。"
      failed=1
    else
      comm="$(ps -p "$main_pid" -o comm= 2>/dev/null | tr -d '[:space:]' || true)"
      if [[ "$comm" != "java" ]]; then
        err "  单实例检查②失败：MainPID ${main_pid} 期望是 java 进程，实际 '${comm:-读不到}'"
        failed=1
      fi
    fi
  fi

  # ③ 跑这个 jar 的 java 进程数：只数真正的 java 进程
  #    pgrep 自身不会被列出；再排掉本脚本与父 shell，避免命令行里恰好带同样字样时误算。
  local java_lines="" java_count=""
  if ! have pgrep; then
    err "  单实例检查③失败：找不到 pgrep ⇒ 无法确认 java 进程数"
    failed=1
  else
    java_lines="$(pgrep -af 'java .*klearvoy-backend.*\.jar' 2>/dev/null || true)"
    java_count="$(printf '%s\n' "$java_lines" | awk -v self="$$" -v parent="$PPID" 'NF && $1 != self && $1 != parent' | wc -l | tr -d '[:space:]')"
    if (( java_count != 1 )); then
      err "  单实例检查③失败：跑该 jar 的 java 进程期望 1 个，实际 ${java_count:-0} 个"
      if (( java_count > 1 )); then
        err "    实际进程："
        printf '%s\n' "$java_lines" | awk -v self="$$" -v parent="$PPID" 'NF && $1 != self && $1 != parent' | sed 's/^/      /'
        err "    原因：疑似已启用多实例，限流/配额会静默失效。处置：先引入 Redis 等外置共享状态。"
      else
        err "    原因：没有匹配的 java 进程（jar 未启动，或进程命令行不含 klearvoy-backend*.jar）。"
      fi
      failed=1
    fi
  fi

  if (( failed == 0 )); then
    SINGLE_INSTANCE_OK=1
  fi
  return "$failed"
}

# 回滚前用的窄检查：只回答「已经能确认是多实例吗」。
# 为什么不直接用 assert_single_instance：那条是发版门禁，服务没起、读不到 nginx、
#   java 进程数为 0 都返回失败。回滚常常就是在服务起不来时做的，用同一条门禁会把恢复路径拦住。
# 确认多实例的两条（任一即真）：
#   ① upstream klearvoy_backend 的 server 多于 1 个；
#   ② 跑该 jar 的 java 进程多于 1 个。
# 读不到配置、没有 nginx / pgrep、进程数为 0：只警告，返回 0，让回滚继续。
# 返回：已确认多实例 → 1；否则 → 0。不改配置、不重启。
confirmed_multi_instance() {
  local multi=0

  local nginx_conf="" upstream_block="" server_count=""
  if ! have nginx; then
    warn "  回滚前单实例检查：找不到 nginx，无法确认 upstream 节点数，不因此中止回滚"
  elif (( EUID != 0 )) && ! have sudo; then
    warn "  回滚前单实例检查：非 root 且无 sudo，读不到 nginx 运行配置，不因此中止回滚"
  else
    if (( EUID == 0 )); then
      nginx_conf="$(nginx -T 2>&1 || true)"
    else
      nginx_conf="$(sudo -n nginx -T 2>&1 || true)"
    fi
    if [[ -z "$nginx_conf" ]]; then
      warn "  回滚前单实例检查：nginx -T 没有输出，无法确认 upstream 节点数，不因此中止回滚"
    else
      upstream_block="$(awk '/^[[:space:]]*upstream[[:space:]]+klearvoy_backend[[:space:]]*\{/{f=1} f{print} f&&/^[[:space:]]*\}/{exit}' <<<"$nginx_conf")"
      if [[ -z "$upstream_block" ]]; then
        warn "  回滚前单实例检查：没有 upstream klearvoy_backend，无法确认节点数，不因此中止回滚"
      else
        server_count="$(grep -cE '^[[:space:]]*server[[:space:]]+' <<<"$upstream_block" || true)"
        if (( server_count > 1 )); then
          err "  回滚前单实例检查：upstream klearvoy_backend 有 ${server_count} 个 server，已确认多实例"
          multi=1
        fi
      fi
    fi
  fi

  if ! have pgrep; then
    warn "  回滚前单实例检查：找不到 pgrep，无法确认 java 进程数，不因此中止回滚"
  else
    local java_lines="" java_count=""
    java_lines="$(pgrep -af 'java .*klearvoy-backend.*\.jar' 2>/dev/null || true)"
    java_count="$(printf '%s\n' "$java_lines" | awk -v self="$$" -v parent="$PPID" 'NF && $1 != self && $1 != parent' | wc -l | tr -d '[:space:]')"
    if (( java_count > 1 )); then
      err "  回滚前单实例检查：跑该 jar 的 java 进程有 ${java_count} 个，已确认多实例"
      printf '%s\n' "$java_lines" | awk -v self="$$" -v parent="$PPID" 'NF && $1 != self && $1 != parent' | sed 's/^/      /'
      multi=1
    elif (( java_count == 0 )); then
      warn "  回滚前单实例检查：没有匹配的 java 进程（服务可能未起），不因此中止回滚"
    fi
  fi

  return "$multi"
}

cmd_verify() {
  # 返回码契约（OP-110，2026-09-24 拍板）：**核验会失败**。判据 ——
  #   ⓪ 单实例前置检查（见 assert_single_instance；多实例下限流/配额会静默失效）；
  #   ① 后端 readiness 必须 2xx（服务没起 / DB 不通 / OSS 未配置都会非 2xx）；
  #   ② 前端首页必须"非 5xx 且非无响应"（容忍 3xx/4xx：重定向与鉴权问题不代表前端没起）。
  #   其余项目（服务状态 / Flyway / 表数 / 资源占用 / 单个 API 冒烟码）**只打印、不判定** ——
  #   它们要么是给人看的记录，要么在不同环境下取值本就不同（如 OSS 未配置时某端点 5xx 属已知情形）。
  #   调用方 cmd_deploy / cmd_rollback 有意只看输出（同批拍板：上线已成功，不该被某个公开端点
  #   500 反判为失败）；`verify` 子命令自己把这个码转成 exit 1（见 main 里的 case 臂）。
  local verify_failed=0
  step "核验：单实例前置检查"
  # 参与门禁：多实例下限流/配额静默失效，属于"看着正常、实则不设防"的形态。
  assert_single_instance || verify_failed=1

  step "核验：后端 readiness"
  local body
  if body="$(curl -fsS --max-time 10 "$HEALTH_URL" 2>/dev/null)"; then
    log "  ${body}"
  else
    warn "  readiness 未返回 2xx（服务没起 / DB 不通 / OSS 未配置）。原始输出："
    curl -sS --max-time 10 "$HEALTH_URL" 2>&1 | sed 's/^/        /' || true
    verify_failed=1
  fi

  step "核验：服务状态"
  local s
  for s in "$APP_NAME" mysql nginx; do
    printf '  %-22s %s\n' "$s" "$(systemctl is-active "$s" 2>/dev/null || echo 未知)"
  done
  printf '  %-22s %s\n' "pm2:${PM2_APP}" "$(pm2_status_of "$PM2_APP")"

  step "核验：Flyway 记录与表数"
  local applied tables biz
  applied="$(db_applied_versions || true)"
  if [[ -z "$applied" ]]; then
    warn "  flyway_schema_history 为空或不存在（全新库首次启动前属正常）"
  else
    log "  已应用迁移版本：$(tr '\n' ' ' <<<"$applied")"
  fi
  # ⚠️ 这里**只报数、不做判定**（与 db_schema_state 的 fail-closed 探针不同，别混用）：
  #    它出现在「核验」段，是给人看的记录，不是门禁。
  # ⚠️ 别把期望值写成硬编码的「业务表 N 张」——**它会随遗留资产而错**（2026-09-24 踩过：
  #    原注释写"期望 17"，线上恒打印 16，看着像异常、其实正常）⇒ 只报当次实测值、别跨机对比。
  #    口径（仓库脚本 V1~V26）：@Entity 28 个（含 email_outbox）；V22 另建无实体的 operation_logs_archive，
  #    全量空库 29 张业务表 + 1 记账 = 30。V24 / V25 都不新增表（V25 只给 contacts 加 version）。
  #    V26 只建 email_outbox。删 products.material / image_path / image_paths 的草稿未进 migration，不要执行。
  #    2026-10-05 现网读数是 27+1=28（停在 V21）。
  #    product_images 自 V14（2026-09-30）起有意复活。打印值以本次查询为准，不是期望值。
  tables="$(db_query "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_NAME}';" 2>/dev/null || true)"
  biz="$(db_query "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_NAME}' AND table_type='BASE TABLE' AND table_name <> 'flyway_schema_history';" 2>/dev/null || true)"
  log "  ${DB_NAME} 表数：${biz:-未知} 张业务表 + 1 张记账表（flyway_schema_history），合计 ${tables:-未知}"
  log "    （本值 = **当次实测**。product_images 自 V14 起有意复活，V13/V14 部署后线上与本地表数一致（当时 27 + 1 = 28）。"
  log "      仓库脚本现为 V1~V26：V22 另建 operation_logs_archive（无实体），V26 另建 email_outbox，全量空库 29 张业务表 + 1 记账 = 30。"
  log "      V24 删索引并改外键，V25 只给 contacts 加 version，都不删产品遗留列。V26 只建审核邮件队列。"
  log "      删 material/image_path/image_paths 的草稿未进 migration，不要执行。目标库跑到哪一版，以上面这一次查询为准。）"

  step "核验：公开接口冒烟"
  # ⚠️ 下面三个 API 的码**只打印、不判失败**（见函数头：它们是记录；OSS 未配置时某端点 5xx 属已知情形）。
  local p code
  for p in /api/public/settings /api/public/cases "/api/products?page=0&size=1"; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:${BACKEND_PORT}${p}" || true)"
    printf '  %-40s %s\n' "$p" "${code:-无响应}"
  done
  # 前端首页**参与判定**：只把 5xx 与"连不上（码为空 / 000）"当失败 —— 那才是前端真没起来；
  #   容忍 3xx（`$WEB_URL` 很可能被 nginx 重定向到 https）与 4xx（路由/鉴权问题）。
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$WEB_URL" || true)"
  printf '  %-40s %s\n' "前端 ${WEB_URL}" "${code:-无响应}"
  if [[ -z "$code" || "$code" == "000" || "$code" =~ ^5 ]]; then
    warn "  前端首页不可用（码=${code:-无响应}）—— 5xx 或连不上 ⇒ 前端没起"
    verify_failed=1
  fi

  step "核验：资源占用"
  free -h | sed 's/^/  /'
  df -h / | sed 's/^/  /'

  if (( verify_failed )); then
    err "核验未通过（上面的 单实例 / readiness / 前端首页 有失败项）"
    return 1
  fi
  log "核验通过（单实例检查通过、readiness 2xx 且前端首页非 5xx）"
  return 0
}

# --------------------------- 外部依赖自检（S4） -----------------------------
# 为什么单独一个子命令、**不塞进 verify**：
#   verify 的返回码是发版门禁（readiness + 前端首页）。外部依赖不通（OSS 网络/AK 权限、
#   LLM key 失效）不代表这次发版失败——并进 verify 会让「发版被第三方卡住」。
#   本命令只回答一个问题：**这台机器现在能不能真的写 OSS、真的调到 LLM**。
#
# 为什么值得有：单测里 OSS 与 LLM 都走 mock，上线后第一次真调用才知道通不通；
#   而"第一次真调用"往往就是运营点生成、或客户上传文件的那一刻。
#
# 只读业务数据：OSS 写一个随机探针对象后立即删除；LLM 只发 1 次最小请求（max_tokens=5）。
# 用法：deploy/release.sh probe [--dry-run]
cmd_probe() {
  local failed=0

  step "外部依赖自检：OSS（PUT → DELETE 探针）"
  local endpoint bucket ak sk
  endpoint="$(env_get OSS_ENDPOINT || true)"
  bucket="$(env_get OSS_BUCKET_NAME || true)"
  ak="$(env_get OSS_ACCESS_KEY_ID || true)"
  sk="$(env_get OSS_ACCESS_KEY_SECRET || true)"
  if [[ -z "$endpoint" || -z "$bucket" || -z "$ak" || -z "$sk" ]]; then
    warn "  OSS 凭据不完整（endpoint/bucket/AK/SK 有空值）——跳过"
  elif (( DRY_RUN )); then
    log "  [dry-run] PUT https://${bucket}.${endpoint}/__probe__/<timestamp>.txt 后立即 DELETE"
  else
    # OSS V1 签名：Signature = base64(hmac-sha1(SK, VERB\nContent-MD5\nContent-Type\nDate\nCanonicalizedResource))
    # CanonicalizedResource 必须带 bucket 前缀；Date 必须是 GMT 格式，否则签名对不上。
    local object date ctype resource sts sign url code
    object="__probe__/probe-$(date -u +%Y%m%dT%H%M%SZ)-$$.txt"
    date="$(date -u '+%a, %d %b %Y %H:%M:%S GMT')"
    ctype="text/plain"
    resource="/${bucket}/${object}"
    url="https://${bucket}.${endpoint}/${object}"
    sts="PUT\n\n${ctype}\n${date}\n${resource}"
    sign="$(printf '%b' "$sts" | openssl dgst -sha1 -hmac "$sk" -binary | openssl base64 -A)"
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X PUT \
      -H "Date: ${date}" -H "Content-Type: ${ctype}" \
      -H "Authorization: OSS ${ak}:${sign}" \
      --data-binary 'klearvoy-probe' "$url" || true)"
    if [[ "$code" == "200" ]]; then
      log "  PUT 成功（${object}）"
      sts="DELETE\n\n${ctype}\n${date}\n${resource}"
      sign="$(printf '%b' "$sts" | openssl dgst -sha1 -hmac "$sk" -binary | openssl base64 -A)"
      code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X DELETE \
        -H "Date: ${date}" -H "Content-Type: ${ctype}" \
        -H "Authorization: OSS ${ak}:${sign}" "$url" || true)"
      if [[ "$code" == "204" || "$code" == "200" ]]; then
        log "  DELETE 成功，探针已清理"
      else
        warn "  DELETE 返回 ${code}——探针对象可能残留：${object}"
        failed=1
      fi
    else
      warn "  PUT 返回 ${code}（AK 权限 / 桶名 / 网络）"
      failed=1
    fi
  fi

  step "外部依赖自检：机翻上游（最小请求）"
  local base key model
  # 配置可能来自两处：后台页面写入的 translation.env（**优先**）或 /etc/klearvoy/env。
  # 只看环境变量会误报"跳过"——2026-10-29 起运营在后台配好 key、env 里什么都没有是常态。
  local base key model key_from
  local file_key file_base file_model
  file_key="$(translation_settings_get TRANSLATION_API_KEY || true)"
  file_base="$(translation_settings_get TRANSLATION_BASE_URL || true)"
  file_model="$(translation_settings_get TRANSLATION_MODEL || true)"
  key="${file_key:-$(env_get TRANSLATION_API_KEY || true)}"
  base="${file_base:-$(env_get TRANSLATION_BASE_URL || true)}"; base="${base:-https://api.deepseek.com/v1}"
  model="${file_model:-$(env_get TRANSLATION_MODEL || true)}"; model="${model:-deepseek-chat}"
  if [[ -n "$file_key" ]]; then
    key_from="后台配置文件"
  elif [[ -n "$key" ]]; then
    key_from="环境变量"
  else
    key_from=""
  fi
  if [[ -z "$key" ]]; then
    warn "  TRANSLATION_API_KEY 为空——跳过（机翻未启用时属正常；可在后台「翻译管理 → 配置机翻」填写）"
  elif (( DRY_RUN )); then
    log "  [dry-run] POST ${base%/}/chat/completions（model=${model}，max_tokens=5，key 来源=${key_from}）"
  else
    local body tmp code
    body="$(printf '{"model":"%s","messages":[{"role":"user","content":"Reply with the single word: ok"}],"max_tokens":5}' "$model")"
    tmp="$(mktemp)"
    code="$(curl -s -o "$tmp" -w '%{http_code}' --max-time 30 -X POST "${base%/}/chat/completions" \
      -H "Authorization: Bearer ${key}" -H 'Content-Type: application/json' \
      --data-binary "$body" || true)"
    if [[ "$code" == "200" ]]; then
      log "  LLM 调用成功（model=${model}，key 来源=${key_from}）"
    else
      # 只回显前 200 字符：足以看出 401（key）还是 429（限流），又不会把整段响应刷屏。
      warn "  LLM 返回 ${code}：$(head -c 200 "$tmp" 2>/dev/null | tr '\n' ' ')"
      failed=1
    fi
    rm -f "$tmp"
  fi

  if (( failed )); then
    err "外部依赖自检未全通（见上方 WARN）"
    return 1
  fi
  log "外部依赖自检通过"
  return 0
}

cmd_status() {
  log "===== 服务 ====="
  local s
  for s in "$APP_NAME" mysql nginx; do
    printf '  %-22s %s\n' "$s" "$(systemctl is-active "$s" 2>/dev/null || echo 未知)"
  done
  log "===== PM2 ====="
  pm2 status 2>/dev/null | sed 's/^/  /' || warn "pm2 不可用"
  log "===== 端口 ====="
  ss -lntp 2>/dev/null | grep -E ":(${BACKEND_PORT}|${WEB_PORT}|80|443)\b" | sed 's/^/  /' || true
  log "===== 版本 ====="
  local jar="${APP_DIR}/${JAR_NAME}"
  if [[ -f "$jar" ]]; then
    printf '  jar      %s  (%s, mtime %s)\n' "$(basename "$jar")" "$(du -h "$jar" | cut -f1)" "$(date -r "$jar" '+%F %T')"
  else
    printf '  jar      未部署\n'
  fi
  if [[ -f "${APP_DIR}/${JAR_NAME}.prev" ]]; then
    printf '  jar.prev %s\n' "$(date -r "${APP_DIR}/${JAR_NAME}.prev" '+%F %T')"
  fi
  if [[ -d "${WEB_DIR}/.next" ]]; then
    printf '  .next    %s\n' "$(date -r "${WEB_DIR}/.next" '+%F %T')"
  fi
  if [[ -d "${WEB_DIR}/.next.bak" ]]; then
    printf '  .next.bak %s\n' "$(date -r "${WEB_DIR}/.next.bak" '+%F %T')"
  fi
  log "===== 最近备份 ====="
  local recent
  recent="$(ls -1t "${BACKUP_DIR}"/pre_change_*.sql.gz 2>/dev/null | sed -n '1,3p' || true)"
  if [[ -z "$recent" ]]; then
    log "  暂无备份"
  else
    while IFS= read -r f; do
      [[ -n "$f" ]] && printf '  %s  (%s)\n' "$(basename "$f")" "$(du -h "$f" | cut -f1)"
    done <<<"$recent"
  fi
  log "===== 磁盘/内存 ====="
  free -h | sed 's/^/  /'
  df -h / | sed 's/^/  /'
  return 0
}

# --------------------------- 首次部署 ---------------------------------------
cmd_init() {
  step "前置检查"
  (( EUID == 0 )) || die "init 需要 root（sudo -i 后重跑）"
  have systemctl || die "没有 systemd，本脚本面向 Ubuntu 26.04"
  # 本轮 init 的时间戳：覆盖 /etc/klearvoy/env、systemd unit、Nginx 配置前，
  # backup_before_overwrite 用它给备份目录命名（同一个目录，不散落）。
  INIT_TS="$(date '+%Y%m%d_%H%M%S')"
  # 只声明实际用到的变量：原先多声明的 disk_avail 从未被赋值/读取（磁盘可用量是在下面
  # 的 log 行里直接 `df` 内联取的），shellcheck 的 SC2034 会因此报 warning → 删掉。
  local mem_mb
  mem_mb="$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)"
  log "内存：${mem_mb} MB；磁盘 / 可用：$(df -h / | awk 'NR==2{print $4}')"
  (( mem_mb < 900 )) && warn "内存不足 1 GB，编译/安装极易被 OOM 杀掉（swap 必须做）"

  step "系统更新与基础工具"
  run apt-get update
  if (( NO_SYSTEM_UPGRADE )); then
    warn "按 --no-system-upgrade 跳过 apt upgrade"
  else
    confirm "执行 apt upgrade -y（会升级全部已装包，可能重启内核）" || die "已取消"
    run apt-get upgrade -y
  fi
  run apt-get install -y curl wget vim git rsync gnupg ca-certificates lsb-release unzip jq

  step "Swap（1 GB 内存机必做）"
  if swapon --show=NAME --noheadings 2>/dev/null | grep -q .; then
    log "已有 swap：$(swapon --show=SIZE --noheadings 2>/dev/null | tr -d ' ' | paste -sd, -)"
  elif (( DRY_RUN )); then
    log "DRY-RUN：创建 2 GB /swapfile"
  else
    if ! fallocate -l 2G /swapfile 2>/dev/null; then
      dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
    fi
    chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
    grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
    echo 'vm.swappiness=10' >/etc/sysctl.d/99-swap.conf
    sysctl --system >/dev/null
    log "swap 已启用：$(free -h | awk '/Swap/{print $2}')"
  fi

  step "Java 21（后端运行只需 JRE）"
  if have java && java -version 2>&1 | grep -q 'version "21'; then
    log "已有 Java 21：$(java -version 2>&1 | head -1)"
  else
    run apt-get install -y openjdk-21-jre-headless
  fi

  step "Node.js + PM2"
  if have node; then
    log "已有 Node：$(node -v)"
  else
    log "从 NodeSource 装 Node 24 LTS（Ubuntu 源自带版作兜底）"
    if (( DRY_RUN )); then
      log "DRY-RUN：NodeSource setup_24.x + apt install nodejs"
    else
      if curl -fsSL https://deb.nodesource.com/setup_24.x | bash -; then
        apt-get install -y nodejs
      else
        warn "NodeSource 不可用，退回 Ubuntu 源自带 node"
        apt-get install -y nodejs npm
      fi
    fi
  fi
  have pm2 || run npm install -g pm2

  step "Nginx"
  have nginx || run apt-get install -y nginx
  run systemctl enable --now nginx

  step "MySQL 8.4 + 低内存调优"
  have mysql || run apt-get install -y mysql-server
  if (( DRY_RUN )); then
    log "DRY-RUN：写 /etc/mysql/mysql.conf.d/99-klearvoy-lowmem.cnf 并重启 mysql"
  else
    cat >/etc/mysql/mysql.conf.d/99-klearvoy-lowmem.cnf <<'EOF'
[mysqld]
# 1GB 内存下的保守参数（《部署手顺》§4.1）
performance_schema = OFF
innodb_buffer_pool_size = 96M
innodb_log_buffer_size = 4M
max_connections = 60
thread_cache_size = 8
table_open_cache = 400
key_buffer_size = 8M
EOF
    systemctl restart mysql
    log "innodb_buffer_pool_size = $(mysql -N -B -e "SHOW VARIABLES LIKE 'innodb_buffer_pool_size';" | awk '{print $2}')（期望 100663296）"
  fi

  step "目录与服务用户"
  run mkdir -p "$APP_DIR" "$BACKUP_DIR" "$INCOMING_DIR" "$LOG_DIR" "$WEB_DIR" /etc/klearvoy
  if ! id -u "$APP_USER" >/dev/null 2>&1; then
    log "创建低权用户 ${APP_USER}（systemd 单元模板里 User=${APP_USER}）"
    run useradd -r -s /usr/sbin/nologin "$APP_USER"
  fi
  run chown -R "${APP_USER}:${APP_USER}" "$APP_DIR"

  step "环境变量文件 ${ENV_FILE}"
  if [[ -n "$ENV_FILE_SRC" ]]; then
    [[ -f "$ENV_FILE_SRC" ]] || die "找不到 --env-file：${ENV_FILE_SRC}"
    # 服务器上已有的 env 可能是"当初配对了、后端正跑着"的那一份；本地这份若不全就把它冲掉了。
    backup_before_overwrite "$ENV_FILE"
    run install -m 600 -o root -g root "$ENV_FILE_SRC" "$ENV_FILE"
    log "已安装 ${ENV_FILE}（600 root:root）"
  elif [[ -f "$ENV_FILE" ]]; then
    log "${ENV_FILE} 已存在，保留不动"
  else
    warn "没有 --env-file 且 ${ENV_FILE} 不存在"
    warn "请把 deploy/env.prod.example 复制成 deploy/env.prod、填好真实值后重跑："
    warn "  ./release.sh init --env-file /tmp/env.prod"
    warn "（该文件含 DB/OSS/JWT 密钥，绝不入仓；模板见 deploy/env.prod.example）"
    die "缺少 ${ENV_FILE}"
  fi
  # 自检：prod 强读的必填项一个都不能少，且**值不能为空**（判据见 env_required_problems）。
  # 这一步在"建库建用户"之前，所以问题会在这里一次报全，不会等到更晚才炸。
  local problems
  problems="$(env_required_problems)"
  if [[ -n "$problems" ]]; then
    die "${ENV_FILE} 必填项有问题：${problems}（application-prod.yml 强读、无默认值，缺了后端起不来）"
  fi
  log "必填项自检通过（DB_* / OSS_* / JWT_SECRET / CORS_ALLOWED_ORIGINS 齐备且非空）"

  # 前端 .env（INTERNAL_API_BASE）—— WEB_DIR 已建好，这里幂等补一行，保证 SSR 取数走显式内网地址。
  ensure_web_env

  # 私有桶是"安全必需但非启动必需"：不阻断部署（缺了只是敏感文档上传被拒，fail-closed），
  # 但必须被看见——否则首个踩到的是运营（上传含密钥的文档时才报错），
  # 而运营在交付压力下的绕行是"不勾敏感重传"，那一次会静默落进公共读桶。
  # ⚠️ 刻意**不**把 OSS_PRIVATE_BUCKET_NAME 加进上面的 for 循环 die 列表：缺它不该阻断部署。
  # ⚠️ 判"配了没"用 env_has_value（判**值非空**），不用 env_get 的返回码——后者对 `KEY=` 空值
  #    也返回 0，会让这条警告在最需要它的场景（键在、值为空）下**静默跳过**（见 env_has_value 注释）。
  if ! env_has_value OSS_PRIVATE_BUCKET_NAME; then
    warn "${ENV_FILE} 未设 OSS_PRIVATE_BUCKET_NAME —— 含密钥/凭据的敏感文档将无法上传"
    warn "启用方式：OSS 控制台建一个 ACL=private 的独立桶，填入该键后重跑 init"
  fi

  # 两桶同名是「配置自相矛盾」，与「缺私有桶」性质不同，必须在部署期**拦住**、die 而非 warn：
  #   缺私有桶是「配置不完整」，后果 fail-closed（敏感上传被明确拒绝，不会静默放行）⇒ warn 即可；
  #   两桶同名则是 ① 敏感文档被放行、**静默**落进公共读桶（没有任何报错）；② 为满足该桶的
  #   private ACL，运维会把公共桶设成 private → 全站产品图 403。两条都不在部署期显形，
  #   不能让它上线。判据见 env_bucket_alias_problem。
  local alias_problem
  alias_problem="$(env_bucket_alias_problem "$ENV_FILE")"
  if [[ -n "$alias_problem" ]]; then
    die "$alias_problem"
  fi

  step "建库建用户"
  if (( DRY_RUN )); then
    log "DRY-RUN：CREATE DATABASE ${DB_NAME} + 应用账号"
  else
    local dbuser dbpass
    dbuser="$(env_require DB_USERNAME)"
    dbpass="$(env_require DB_PASSWORD)"
    if [[ "$dbpass" == *"'"* || "$dbpass" == *'\'* || "$dbpass" == *'#'* ]]; then
      die "DB_PASSWORD 含 ' \\ # 之一，heredoc/SQL 转义易出错 —— 换一个密码（见部署手顺 §4.2）"
    fi
    mysql <<EOF
CREATE DATABASE IF NOT EXISTS ${DB_NAME} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${dbuser}'@'localhost' IDENTIFIED BY '${dbpass}';
CREATE USER IF NOT EXISTS '${dbuser}'@'127.0.0.1' IDENTIFIED BY '${dbpass}';
ALTER USER '${dbuser}'@'localhost' IDENTIFIED BY '${dbpass}';
ALTER USER '${dbuser}'@'127.0.0.1' IDENTIFIED BY '${dbpass}';
GRANT ALL PRIVILEGES ON ${DB_NAME}.* TO '${dbuser}'@'localhost';
GRANT ALL PRIVILEGES ON ${DB_NAME}.* TO '${dbuser}'@'127.0.0.1';
FLUSH PRIVILEGES;
EOF
    log "库与账号就绪；连通性自检：$(db_query 'SELECT 1;' 2>/dev/null || echo '失败')"
  fi

  step "systemd 单元"
  if [[ -n "$SERVICE_FILE_SRC" ]]; then
    [[ -f "$SERVICE_FILE_SRC" ]] || die "找不到 --service-file：${SERVICE_FILE_SRC}"
    backup_before_overwrite "$SERVICE_FILE"
    run install -m 644 "$SERVICE_FILE_SRC" "$SERVICE_FILE"
    run systemctl daemon-reload
    run systemctl enable "$APP_NAME"
    log "已安装 ${SERVICE_FILE} 并 enable"
  elif [[ -f "$SERVICE_FILE" ]]; then
    log "${SERVICE_FILE} 已存在，保留不动"
  else
    warn "没有 --service-file 且 ${SERVICE_FILE} 不存在 → 跳过（后端将无法以服务方式启动）"
  fi

  step "Nginx 站点配置"
  if [[ -n "$NGINX_FILE_SRC" ]]; then
    [[ -f "$NGINX_FILE_SRC" ]] || die "找不到 --nginx-file：${NGINX_FILE_SRC}"
    # 这一处最要紧：站点正跑着这份配置，而模板是**整体替换**。模板头部与《部署手顺》§8.1
    # 都要求"先备份"——原先是靠人手敲 `cp … .bak-$(date +%F)`，走脚本这条路时没人敲。
    backup_before_overwrite "$NGINX_CONF"
    run install -m 644 "$NGINX_FILE_SRC" "$NGINX_CONF"
    # 维护页必须与配置同时就位：模板里的 `error_page 502 503 504 /maintenance.html;`
    # 是常驻的，页面文件缺席时该 location 会 404 —— 也就是发版窗口里用户拿到的是
    # 维护页自己的 404，比原来的 502 更难解释。故 init 顺手把它铺好（幂等）。
    ensure_maint_assets
    if [[ -e /etc/nginx/sites-enabled/default ]]; then
      warn "移除 Ubuntu 默认站点 /etc/nginx/sites-enabled/default（它占了 80 端口）"
      run rm -f /etc/nginx/sites-enabled/default
    fi
    if (( ! DRY_RUN )); then
      nginx -t || die "nginx -t 失败，配置未生效（未 reload）"
      systemctl reload nginx
      log "nginx 配置已生效"
    fi
  else
    warn "没有 --nginx-file，跳过 Nginx 配置"
  fi

  step "防火墙（ufw）"
  if have ufw; then
    warn "放行顺序很重要：先 SSH，再 enable（否则会把自己锁在门外）"
    if confirm "配置 ufw（allow OpenSSH/80/443 并 enable）"; then
      run ufw allow OpenSSH
      run ufw allow 80/tcp
      run ufw allow 443/tcp
      run ufw --force enable
      run ufw status verbose
    else
      log "已跳过 ufw"
    fi
  else
    warn "没有 ufw，跳过（记得在云厂商控制台配置安全组）"
  fi

  step "init 完成"
  log "下一步："
  log "  1) 上传后端 jar 与前端产物到 ${INCOMING_DIR}/（本地跑 deploy/release.ps1 即可）"
  log "  2) ./release.sh plan          # 先只读预检：本次跑哪些迁移、有无破坏性（空库首装判为 ok）"
  log "  3) ./release.sh deploy        # 上线；仅当 plan 判为 destructive 才需加 --allow-destructive"
  log "  4) 域名与 HTTPS：certbot certonly --webroot -w /var/www/certbot -d klearvoy.com -d www.klearvoy.com（需 DNS 已生效；勿用 --nginx，见《部署手顺》§14.2）"
  log "  5) 核验：./release.sh verify"
  log "  6) 以后发版想让访客看到维护页而不是 502：./release.sh maintenance on（发完 ./release.sh maintenance off）"
  return 0
}

# --------------------------- 上线预检（只读）--------------------------------
# 只读：不备份、不换 jar、不重启、不写任何东西。
# 存在的意义有两个：① 让本地编排在「真正换入之前」拿到权威结论；
# ② 让本地 PowerShell **不必重实现一遍**破坏性判定 —— 两处口径迟早会漂移，
#    而漂移的后果是"本地说没事、服务器说有事"这类最难查的不一致。
# 输出末尾带 PLAN_* 机器可读行，供本地解析。
cmd_plan() {
  step "上线预检（只读，不改动任何东西）"
  (( EUID == 0 )) || die "plan 需要 root（要读 ${ENV_FILE} 600 并查库）"
  [[ -f "$ENV_FILE" ]] || die "缺少 ${ENV_FILE}（先跑 release.sh init）"
  # --skip-backend：本次不换 jar，就不会有"待跑迁移"可检（迁移只可能随 jar 一起来）。
  # 仍强制要求上传 jar，等于把"只发一次前端"逼成"再搬 70MB 后端产物"的假流程。
  # PLAN_SKIPPED=1 明说这一步没跑，别让下游把"没检"读成"检过且干净"。
  if (( SKIP_BACKEND )); then
    log "按 --skip-backend 跳过 jar / 待跑迁移预检（本次不换后端）"
    printf '\nPLAN_SKIPPED=1\nPLAN_PENDING=0\nPLAN_HARD=0\nPLAN_FRESH_DB=0\nPLAN_VERDICT=ok\n'
    return 0
  fi
  [[ -f "$STAGED_JAR" ]] || die "找不到待检的 jar：${STAGED_JAR}（本地应先上传）"

  # 结论只由下面的 PLAN_VERDICT 表达，退出码只表示"预检本身跑没跑完"（OP-109）。
  # check_pending_migrations 的 rc=1 是**设计内**的两种结论（判定出真·破坏性且未授权 /
  # jar 解析不了 fail-closed），它们都已经写进 PLAN_VERDICT。若让它冒泡成 cmd_plan 的
  # 退出码，set -Eeuo pipefail 会触发 on_err，在 main 的 case 臂行打出一行
  #   [ERROR] 脚本在 /opt/klearvoy/release.sh:1241 处失败（exit=1）
  # —— 用"失败"描述一个设计好的拒绝，操作者会以为预检崩了（2026-09-24 真机踩到）。
  # rc>1 不在设计内（check_pending_migrations 只 return 0/1）→ 照旧非零退出，别把真故障咽成 ok。
  # ⚠️ 别把这条规则搬到 check_pending_migrations 上：cmd_deploy 的
  #    `check_pending_migrations "$STAGED_JAR" || die "待跑迁移未通过安全检查"`
  #    正是靠它的非零码兜住破坏性迁移；把那个函数改成恒 0 等于静默放行 DROP COLUMN。
  local rc=0
  check_pending_migrations "$STAGED_JAR" || rc=$?
  if (( rc > 1 )); then
    err "待跑迁移检查异常退出（exit=${rc}）—— 见上方输出"
    return "$rc"
  fi

  printf '\n'
  printf 'PLAN_PENDING=%s\n'   "$LAST_PENDING_COUNT"
  printf 'PLAN_HARD=%s\n'      "$LAST_HARD_COUNT"
  printf 'PLAN_FRESH_DB=%s\n'  "$LAST_FRESH_DB"
  if (( LAST_HARD_COUNT < 0 )); then
    printf 'PLAN_VERDICT=unknown\n'
  elif (( LAST_HARD_COUNT > 0 )); then
    printf 'PLAN_VERDICT=destructive\n'
  else
    printf 'PLAN_VERDICT=ok\n'
  fi
  return 0
}

# --------------------------- 增量上线 ---------------------------------------
cmd_deploy() {
  step "前置检查"
  (( EUID == 0 )) || die "deploy 需要 root"
  have systemctl || die "没有 systemd"
  [[ -f "$ENV_FILE" ]] || die "缺少 ${ENV_FILE}（先跑 release.sh init）"
  # 两桶同名（配置自相矛盾）与 cmd_init 里那道是**同一判据的两处接线**：init 与 deploy 两条路
  # 都必须拦——只拦 init 等于没拦最常走的日常更新（init 一台机器一般只跑一次）。
  # ⚠️ 必须排在数据库备份与部署**之前**：这一步只读 env 文件，极便宜；先跑能让"配置自相矛盾"
  #    这种必然失败的场景在花掉一次全库 dump 之前就退出（与下面 check_pending_migrations 的
  #    排布理由一致）。
  local alias_problem
  alias_problem="$(env_bucket_alias_problem "$ENV_FILE")"
  if [[ -n "$alias_problem" ]]; then
    die "$alias_problem"
  fi
  have mysqldump || die "缺少 mysqldump（apt install mysql-client）"

  local avail_kb
  avail_kb="$(df --output=avail -k / | tail -1 | tr -d ' ')"
  log "磁盘 / 可用：$((avail_kb / 1024)) MB"
  (( avail_kb < 512 * 1024 )) && warn "根分区可用空间不足 512 MB，备份与解包可能失败"
  log "内存：$(free -h | awk '/Mem:/{print $2}')，Swap：$(free -h | awk '/Swap/{print $2}')"

  if (( ! SKIP_BACKEND )) && [[ ! -f "$STAGED_JAR" ]]; then
    die "找不到暂存的新 jar：${STAGED_JAR}（本地脚本应上传到 ${INCOMING_DIR}/）"
  fi
  if (( ! SKIP_FRONTEND )) && [[ ! -f "$STAGED_WEB" ]]; then
    die "找不到暂存的前端产物：${STAGED_WEB}（本地脚本应上传到 ${INCOMING_DIR}/）"
  fi

  # ---- 单实例前置检查（只读）----
  # ⚠️ 必须排在 deploy_backend 之前：那里会停服务、换 jar。多实例一旦上线，限流/配额/机翻去重
  #    都是进程内状态，会静默失效——必须在动服务前拦住。只在真正要部署后端时检查：
  #    --skip-backend 的纯前端发版不会新增后端实例，没必要因此被拦。
  if (( ! SKIP_BACKEND )); then
    step "单实例前置检查"
    assert_single_instance || die "单实例前置检查未通过 —— 中止上线（尚未停服务、尚未换 jar）"
  fi

  # ---- 待跑迁移的破坏性检测 ----
  # ⚠️ 必须排在备份**之前**：这一步只读 jar + 查库，很便宜；先跑能让"本次会上线
  #    破坏性迁移但没授权"这种必然失败的场景在花掉一次全库 dump 之前就退出。
  if (( ! SKIP_BACKEND )); then
    step "检查待跑迁移"
    check_pending_migrations "$STAGED_JAR" || die "待跑迁移未通过安全检查"
  fi

  # ---- 备份（后端要换 jar 就必须备份：V8~V11 删列不可逆）----
  if (( SKIP_BACKEND )); then
    log "按 --skip-backend 跳过后端，本次不备份数据库"
  elif (( SKIP_DB_BACKUP )); then
    warn "⚠️ 按 --skip-db-backup 跳过了数据库备份"
    warn "⚠️ 若本次含破坏性迁移（DROP COLUMN），**没有任何自动退路**"
    confirm "确认在没有数据库备份的情况下继续？" || die "已取消"
  else
    step "备份数据库（强制）"
    # ⚠️ 备份失败**必须**中止（不是 warn）：本次若含 DROP COLUMN，这份 dump 是唯一退路。
    #    2026-09-24 真机事故里备份其实报了错却"看起来成功"，所以才补上了退出码与
    #    收尾标记两道验收 —— 在这里把"没过验收"翻译成操作者看得懂的一句话。
    db_backup >/dev/null || die "数据库备份未通过验收 —— 中止上线（含破坏性迁移时备份是唯一退路）"
  fi

  # ---- 部署 ----
  # ⚠️ --skip-backend 时必须把 backend_ok 置 0（"没部署"≠"部署失败"）。此前它留着初值 1，
  #    而前端部署又硬挂在这个条件上，于是 `--skip-backend` 一次也部署不了前端：先被下面
  #    的 elif 误报"后端失败，跳过前端部署"，再被"失败即回滚"当真去回滚**没动过**的后端。
  #    flag 写在用法头里却静默不生效，是本脚本最不该有的形态。
  local backend_ok=1 web_ok=1
  if (( SKIP_BACKEND )); then
    backend_ok=0
    log "按 --skip-backend 跳过后端部署（后端保持运行，不算失败）"
  else
    if deploy_backend "$STAGED_JAR"; then backend_ok=0; else backend_ok=1; fi
  fi

  if (( backend_ok == 0 )) && (( ! SKIP_FRONTEND )); then
    if deploy_frontend "$STAGED_WEB"; then web_ok=0; else web_ok=1; fi
  elif (( backend_ok != 0 )); then
    warn "后端失败，跳过前端部署"
  fi

  # ---- 失败即回滚 ----
  if (( backend_ok != 0 )); then
    step "自动回滚后端"
    rollback_backend || true
    err "本次上线失败：后端未通过门禁，已尝试回滚"
    err "数据库**未**自动回滚（自动灌 dump 会覆盖线上数据）。确需回滚请人工执行："
    err "  gunzip -c ${BACKUP_DIR}/pre_change_${DEPLOY_TS}.sql.gz | mysql --default-character-set=utf8mb4 -u<user> -p ${DB_NAME}"
    exit 1
  fi
  if (( web_ok != 0 )); then
    step "自动回滚前端"
    rollback_frontend || true
    err "本次上线失败：前端未通过门禁，已尝试回滚（后端保留新版本）"
    exit 1
  fi

  step "上线后核验"
  # OP-110：`cmd_verify` 现在会失败（readiness / 前端首页不过就 return 1），但这里**有意只看输出**。
  # 理由：本函数在调它**之前**已有独立门禁（后端/前端门禁不过就 exit 1），不该因为
  # "上线已成功、但某个公开端点返回 500"把一次成功的上线**反向判成失败**。
  # ⚠️ 必须显式 `|| true`：`set -Eeuo pipefail` 下裸调用若返回 1 会经 ERR trap 打出
  #    「脚本在 … 处失败」并 exit 1（OP-109 同族坑：用"失败"描述一个设计内的结论）。
  cmd_verify || true

  prune_backups

  step "完成"
  log "本次上线时间戳：${DEPLOY_TS}"
  log "日志：${LOG_FILE}"
  log "回滚：./release.sh rollback"
  return 0
}

cmd_rollback() {
  step "回滚"
  (( EUID == 0 )) || die "rollback 需要 root"
  confirm "确认回滚到上一次备份的 jar / .next？" || die "已取消"
  # 已确认多实例时，换回旧 jar 不会让限流/配额重新变成全局一份。
  # 必须排在 rollback_backend / rollback_frontend 之前：失败时文件还没换。
  # --skip-backend 不动后端进程，不跑这道检查。
  # 服务没起或读不到 nginx 不在这里中止，见 confirmed_multi_instance。
  if (( ! SKIP_BACKEND )); then
    step "回滚前单实例检查"
    confirmed_multi_instance || die "已确认多实例 —— 中止回滚（尚未换回 jar / 前端）"
  fi
  local rc=0
  if (( ! SKIP_BACKEND )); then rollback_backend || rc=1; fi
  if (( ! SKIP_FRONTEND )); then rollback_frontend || rc=1; fi
  if (( rc == 0 )); then
    log "回滚完成"
    # OP-110：readiness / 前端首页失败不把已成功的回滚判成失败。
    # 显式 `|| true` 防 set -e 冒泡。单实例结果另看 SINGLE_INSTANCE_OK，不跟这一行一起吞。
    cmd_verify || true
    if (( ! SKIP_BACKEND )) && [[ "${SINGLE_INSTANCE_OK:-0}" != "1" ]]; then
      err "回滚已完成，但单实例检查未通过。jar / 前端已经换回，本次不会再换回去。"
      rc=1
    fi
  else
    err "回滚过程中有失败项，请对照上面日志人工处理"
  fi
  warn "数据库**未**回滚。如结构/数据被改坏，人工执行（会覆盖当前数据）："
  warn "  gunzip -c ${BACKUP_DIR}/pre_change_<时间戳>.sql.gz | mysql --default-character-set=utf8mb4 -u<user> -p ${DB_NAME}"
  return "$rc"
}

# --------------------------- 维护态（OP-132）---------------------------------
# 停服窗口怎么来的：`deploy` 是「先停后端 → 换 jar → 起后端 → 等门禁 → 再停前端 →
# 换 .next → 起前端 → 等门禁」的串行流程，两端各有最长 150s / 90s 的等待。
# 这期间访客拿到的是 nginx 默认的 502/504 —— 一句 "Bad Gateway" 对访客等于"站点挂了"。
#
# 维护页解决的是**观感**，不是**可用性**：站点在发版窗口内确实不可用，我们能做的是
# 让用户看到"我们在更新，请稍候"而不是一个错误码。
#
# ⚠️ 本子命令只切标记文件，**不动 nginx 配置、不 reload**：模板里那两条 location
#    是常驻的，标记文件只是它们的开关。这样避免"为了显示维护页反而先 reload 一次
#    nginx"（reload 期间若有语法错误，站点会真心挂掉）。
ensure_maint_assets() {
  # 把仓库里的维护页铺到 ${MAINT_PAGE}。来源是 `init --nginx-file` 那一批之外的单文件，
  # 故这里从脚本同目录找 `nginx/maintenance.html`（与 NGINX_CONF 模板同一个目录）。
  local here src
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  src="${here}/nginx/maintenance.html"
  # ⚠️ 用 if 而不是 `(( DRY_RUN )) && { …; return 0; }`：后者作为函数**末条**语句时，
  #    整个 && 列表的退出码会成为函数退出码（OP-133 实测踩过：把一次成功调用变成失败）。
  #    这里后面还有语句、当前无害，但同一个坑不值得留第二处。
  if (( DRY_RUN )); then
    log "DRY-RUN：铺维护页 ${src} → ${MAINT_PAGE}"
    return 0
  fi
  if [[ ! -f "$src" ]]; then
    die "找不到维护页源文件 ${src}（应与本脚本同在 deploy/nginx/ 下）"
  fi
  run mkdir -p "$MAINT_DIR"
  # 幂等：内容一致就不重写（避免无谓的 mtime 变化）
  if [[ -f "$MAINT_PAGE" ]] && cmp -s "$src" "$MAINT_PAGE"; then
    log "维护页已是最新：${MAINT_PAGE}"
    return 0
  fi
  run install -m 644 "$src" "$MAINT_PAGE"
  log "维护页已就位：${MAINT_PAGE}"
  return 0
}

cmd_maintenance() {
  local action="${1:-status}"
  step "维护态：${action}"
  # ⚠️ 这道 root 检查存在的唯一理由是"待会要写 ${MAINT_DIR}"，而不是"提权才安全"。
  #    加了它会让本函数在非 root 下**无法被单测覆盖**（`EUID` 是 bash 只读变量，测试改不了），
  #    于是"先铺页面再置标记"这类顺序不变量就只剩注释在管 —— 那是本仓最不想要的形态。
  #    故留一个显式逃生门：MAINT_ALLOW_NONROOT=1 时跳过（只给测试用，默认关闭）。
  if (( EUID != 0 )) && [[ "${MAINT_ALLOW_NONROOT:-0}" != "1" ]]; then
    die "maintenance 需要 root（要写 ${MAINT_DIR}）；如确要在非 root 下试跑，设 MAINT_ALLOW_NONROOT=1"
  fi

  case "$action" in
    on)
      # ⚠️ **先铺页面再置标记**，顺序不能反：标记一旦存在，443 段立刻开始把 502 换成
      #    /maintenance.html；若那一刻页面还没铺好，用户会拿到维护页自身的 404
      #    —— 比原来的 502 更难解释。
      ensure_maint_assets
      run mkdir -p "$MAINT_DIR"
      run touch "$MAINT_FLAG"
      log "维护态已开启 —— 502/503/504 现在返回维护页"
      log "关闭：./release.sh maintenance off"
      ;;
    off)
      if [[ ! -f "$MAINT_FLAG" ]]; then
        log "维护态本就是关的（无 ${MAINT_FLAG}）"
        return 0
      fi
      run rm -f "$MAINT_FLAG"
      log "维护态已关闭"
      ;;
    status)
      if [[ -f "$MAINT_FLAG" ]]; then
        log "维护态：**开启**（${MAINT_FLAG} 存在）"
      else
        log "维护态：关闭"
      fi
      log "标记文件路径：${MAINT_FLAG}"
      log "维护页路径：${MAINT_PAGE}$([[ -f "$MAINT_PAGE" ]] && echo "（已就位）" || echo "（**缺失**，先跑 maintenance on）")"
      ;;
    *)
      err "未知动作：${action}（应为 on / off / status）"
      return 1
      ;;
  esac
  return 0
}

# --------------------------- 用法 -------------------------------------------
usage() {
  # 2..56 = 文件头部的注释块（含收尾那行 `# ====`，它在第 56 行）；改了头部行数要同步
  # 这里，否则 --help 会截断（deploy/tests/release-lib.test.sh 有一条"防漂移"断言会把
  # 两者对上，改一半会被打红）。
  # ⚠️ 上界取**闭合横幅那一行**、不是它上一行：横幅是这段注释的一部分，漏掉只表现为
  #    `--help` 末尾少一条横线，最难发现（OP-133 时踩过：47→50 改对了数量却错位一行）。
  # ⚠️ 用 `${BASH_SOURCE[0]}` 而不是 `$0`：被 `source` 进来时 `$0` 仍是**调用方**脚本，
  #    这里会去读调用方的第 2..56 行（deploy/tests/release-lib.test.sh 因此报过假红）。
  #    `${BASH_SOURCE[0]}` 在函数内恒为**定义本函数的文件**。
  sed -n '2,56p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  # 子命令清单在头部注释块之外追加：头部行数被 usage 的 sed 上界（2,56）锁着，
  # 往里加一行会让 --help 截断错位（deploy/tests 里有一条防漂移断言盯着这个上界）。
  cat <<'PROBE_USAGE'
  probe                 外部依赖自检（OSS PUT/DELETE 探针 + 机翻最小请求；不改业务数据）
PROBE_USAGE
  return 0
}

# --------------------------- 主流程 -----------------------------------------
main() {
  # 子命令可省略：`release.sh --help` / `release.sh` 都应当走 usage，而不是把 --help
  # 当成一个"未知子命令"报错。
  local cmd=""
  if [[ $# -gt 0 && "$1" != -* ]]; then cmd="$1"; shift; fi
  # maintenance 的第二个位置参数（on/off/status）。在这里就地取走，不能用 "$@"：
  # 下面的 while 会把它当未知参数（不是 `--` 开头）直接 die。
  # ⚠️ 只对 maintenance 取，别的子命令多给一个位置参数仍应被 while 拦下报错。
  local maint_action=""
  if [[ "$cmd" == "maintenance" && $# -gt 0 && "$1" != -* ]]; then
    maint_action="$1"; shift
  fi
  # 用全局变量而不是把 local 传进 case 臂：case 在同一个函数里，直接可见；这里提升为
  # 全局是为了让 `release-lib.test.sh` 能直接调 cmd_maintenance 而不必复刻 main 的解析。
  MAINT_ACTION="$maint_action"

  while (( $# > 0 )); do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      --yes|-y) ASSUME_YES=1 ;;
      --allow-destructive) ALLOW_DESTRUCTIVE=1 ;;
      --skip-db-backup) SKIP_DB_BACKUP=1 ;;
      --skip-backend) SKIP_BACKEND=1 ;;
      --skip-frontend) SKIP_FRONTEND=1 ;;
      --force-npm-ci) FORCE_NPM_CI=1 ;;
      --no-system-upgrade) NO_SYSTEM_UPGRADE=1 ;;
      --keep) shift; KEEP_BACKUPS="${1:?--keep 需要数值}" ;;
      --keep-rollback) shift; KEEP_ROLLBACK_SLOTS="${1:?--keep-rollback 需要数值}" ;;
      --env-file) shift; ENV_FILE_SRC="${1:?--env-file 需要路径}" ;;
      --service-file) shift; SERVICE_FILE_SRC="${1:?--service-file 需要路径}" ;;
      --nginx-file) shift; NGINX_FILE_SRC="${1:?--nginx-file 需要路径}" ;;
      --staged-jar) shift; STAGED_JAR="${1:?--staged-jar 需要路径}" ;;
      --staged-web) shift; STAGED_WEB="${1:?--staged-web 需要路径}" ;;
      -h|--help) usage; return 0 ;;
      *) die "未知参数：$1（--help 看用法）" ;;
    esac
    shift
  done

  case "$cmd" in
    init|plan|deploy|rollback|verify|status|maintenance|probe|help|"") ;;
    *) die "未知子命令：$cmd（init|plan|deploy|rollback|verify|status|maintenance|probe）" ;;
  esac
  [[ -z "$cmd" || "$cmd" == "help" ]] && { usage; return 0; }

  DEPLOY_TS="$(date '+%Y%m%d_%H%M%S')"
  mkdir -p "$LOG_DIR" 2>/dev/null || true
  LOG_FILE="${LOG_DIR}/${cmd}_${DEPLOY_TS}.log"
  : >"$LOG_FILE" 2>/dev/null || LOG_FILE=""

  log "===== Klearvoy ${cmd} @ $(hostname) ====="
  log "时间戳 ${DEPLOY_TS}；dry-run=$((DRY_RUN))；yes=$((ASSUME_YES))；allow-destructive=$((ALLOW_DESTRUCTIVE))"
  [[ -n "$LOG_FILE" ]] && log "日志：${LOG_FILE}"

  case "$cmd" in
    init)     cmd_init ;;
    plan)     cmd_plan ;;
    deploy)   cmd_deploy ;;
    rollback) cmd_rollback ;;
    # OP-110：`verify` 现在会以非零码表达"核验未通过"。**必须在这里吞掉那个码再自己收尾**，
    # 否则 `set -e` 会因 case 臂非零而触发 `on_err`，打出
    #   [ERROR] 脚本在 …:NNNN 处失败（exit=1）
    # —— 与 OP-109「成功被说成失败」是**同一个坑**：拿通用失败文案描述一个设计内的结论。
    # 这里改成"打完结论行后显式 exit"，让输出是「核验未通过（exit=1）」而不是「脚本失败」。
    verify)
      if cmd_verify; then
        return 0
      else
        err "核验未通过（exit=1）—— 见上方 单实例 / readiness / 前端首页 的失败项"
        exit 1
      fi
      ;;
    status)   cmd_status ;;
    # 外部依赖自检（S4）：与 verify 分开，**不参与发版门禁**——第三方不通不该判发版失败。
    probe)
      if cmd_probe; then
        return 0
      else
        err "外部依赖自检未全通（exit=1）"
        exit 1
      fi
      ;;
    # 维护态是唯一的**带位置参数**的子命令（on / off / status）。
    # ⚠️ 位置参数在这里拿不到：上面那个 while 已经把 `main` 的 "$@" 消费光了，
    #    所以提前在解析阶段把它存进 MAINT_ACTION（见上面 local cmd 之后那段）。
    maintenance) cmd_maintenance "$MAINT_ACTION" ;;
  esac
}

# 仅在被**直接执行**时进入主流程；被 `source` 时只暴露上面的函数（供 deploy/tests 纯逻辑单测）。
# 用 BASH_SOURCE[0] == $0 判断是 bash 社区标准做法：`bash release.sh ...` / `./release.sh`
# 行为完全不变，唯一新增的能力是 `source release.sh` 不再触发 main。
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
