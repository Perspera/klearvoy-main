#!/usr/bin/env bash
# =============================================================================
# Klearvoy 服务器加固引擎（Ubuntu 26.04 · 单实例）
#
# 把 deploy/README.md 偏差表与《部署手顺》§9 / §15 里那几件"只能在真机上做"的事，
# 变成一条**幂等**命令：低权用户迁移 + systemd 单元替换 + SSH 认证面 + 防火墙核对。
#
# 用法（在服务器上以 root 执行）：
#   deploy/harden-server.sh check   [选项]   # 只读体检：当前谁在跑 / SSH 现状 / 防火墙
#   deploy/harden-server.sh harden  [选项]   # 执行加固（幂等，可重复跑）
#
# 通用选项：
#   --dry-run                只打印将要执行的动作，不做任何修改
#   --yes                    非交互：所有确认一律通过（无人值守用）
#   --only <列表>            只做指定项，逗号分隔：user,systemd,ssh,firewall（默认全做）
#   --service-file <路径>    systemd 单元来源（默认脚本同目录的 systemd/klearvoy-backend.service）
#   --app-dir <路径>         应用根目录（默认 /opt/klearvoy）
#   --public-ip <IP>         firewall 项：尽力从服务器侧探测 8080/3000 是否对外可达
#   --backup-root <路径>     备份根目录（默认 /root/klearvoy-harden-backup）
#   --allow-ssh-without-key  找不到可用公钥时仍继续 SSH 加固（**默认拒绝**，防把自己锁死）
#
# ⚠️ 真机依赖（本仓 CI **无法**验证，见 deploy/README.md）：
#   useradd / chown / systemctl / sshd / ufw / nc —— 只在真机有意义。
#   CI 只覆盖：bash -n + shellcheck -S warning + tests/harden-server-lib.test.sh（纯逻辑）。
#
# 红线（有意保留的保守行为，别为了"跑通"改掉）：
#   1. 改 sshd 前先备份、改完 `sshd -t` 校验；**绝不** restart，只 reload，
#      且脚本自身不做任何 kill、不主动断开任何会话。
#   2. 切低权用户前先建用户 + chown；User= 指向不存在的用户会让服务直接 failed。
#   3. 所有被改文件先备份到 ${BACKUP_ROOT}/<时间戳>/，末尾打印逐条回滚命令。
#   4. SSH 项前先确认存在可用公钥；找不到且未加 --allow-ssh-without-key 时**拒绝执行**。
#      2026-10-28 起目标态是「密码 + 密钥**双开**」（用户要求保留密码登录），所以缺钥匙
#      不再等于锁死；但仍要求必须有钥匙 —— 它是口令被改错/遗忘时的唯一兜底通道。
# =============================================================================
set -Eeuo pipefail

# ------------------------------- 常量 ---------------------------------------
APP_USER="klearvoy"
APP_DIR="/opt/klearvoy"
SERVICE_NAME="klearvoy-backend.service"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}"
SSHD_CONFIG="/etc/ssh/sshd_config"
SSHD_DROPIN_DIR="/etc/ssh/sshd_config.d"
# ⚠️ 前缀必须是 `01-`，**不能**用 `99-`。这是 2026-09-28 真机实测踩出来的：
#   Ubuntu 云镜像自带 `/etc/ssh/sshd_config.d/50-cloud-init.conf`（内容 `PasswordAuthentication yes`）；
#   OpenSSH 的规则是「**第一个出现的值获胜**」，drop-in 之间按**文件名字典序**加载，
#   所以 `99-*` 排在 `50-*` **之后** → 被云镜像那个文件压住、`PasswordAuthentication no` **不生效**
#   （实测：`sshd -T` 仍是 `passwordauthentication yes`，而 `permitrootlogin` 因云镜像没设它而加固成功
#    —— 后者的"成功"极具迷惑性，会让人以为整个 drop-in 都生效了）。
#   `01-` 排在 `50-` 之前，才是真正"优先"。
SSHD_DROPIN="${SSHD_DROPIN_DIR}/01-klearvoy-hardening.conf"
# 历史文件名：2026-09-28 之前用 `99-`。若服务器上还留着它，**必须删掉**，
# 否则旧文件里的配置依旧躺在加载链里（虽然被 01- 压住，但留着是隐患与误导）。
SSHD_DROPIN_LEGACY="${SSHD_DROPIN_DIR}/99-klearvoy-hardening.conf"
SSHD_SERVICE="ssh"                 # Ubuntu 26.04 上 sshd 的 unit 名是 ssh.service
AUTHORIZED_KEYS="/root/.ssh/authorized_keys"
BACKEND_PORT=8080
HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/api/public/health/readiness"
READY_TIMEOUT=150

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# ------------------------------- 全局状态 -----------------------------------
DRY_RUN=0
ASSUME_YES=0
ONLY=""
SERVICE_SRC=""
PUBLIC_IP=""
BACKUP_ROOT="/root/klearvoy-harden-backup"
ALLOW_SSH_WITHOUT_KEY=0
BACKUP_TS_DIR=""
STEP_NO=0

# ------------------------------- 输出 ---------------------------------------
_emit() {
  local lvl="$1"; shift
  printf '%s [%-5s] %s\n' "$(date '+%F %T')" "$lvl" "$*"
  return 0
}
log()  { _emit "INFO"  "$@"; return 0; }
warn() { _emit "WARN"  "$@"; return 0; }
err()  { _emit "ERROR" "$@" >&2; return 0; }
step() { STEP_NO=$((STEP_NO + 1)); _emit "STEP" "[${STEP_NO}] $*"; return 0; }
die()  { err "$@"; err "已中止（改动过的文件请对照「回滚步骤」或备份目录）"; exit 1; }

# 确认：--yes 或非交互环境下一律通过
confirm() {
  local prompt="$1"
  if (( ASSUME_YES )); then log "自动确认（--yes）：${prompt}"; return 0; fi
  if [[ ! -t 0 ]]; then
    err "需要交互确认但当前不是终端：${prompt}"
    err "无人值守请加 --yes"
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

have() { command -v "$1" >/dev/null 2>&1; }

on_err() {
  local code=$?
  err "脚本在 ${BASH_SOURCE[0]}:${BASH_LINENO[0]} 处失败（exit=${code}）"
  exit "$code"
}
trap on_err ERR

# --------------------------- 纯逻辑助手（可单测）----------------------------
# 是否要执行某一项（--only 为空 = 全做）
only_has() {
  local want="$1"
  if [[ -z "$ONLY" ]]; then return 0; fi
  [[ ",${ONLY}," == *",${want},"* ]]
}

# 从类 systemd 单元 / 类 KEY=VALUE 文件里取一个键的值（去注释、取最后一条）。
# 找不到时输出空串并返回 0（调用方自行判断空）。
unit_value() {
  local file="$1" key="$2" line v
  [[ -r "$file" ]] || return 0
  line="$(tr -d '\r' <"$file" | sed -e 's/[[:space:]]*#.*$//' \
    | grep -E "^[[:space:]]*${key}[[:space:]]*=" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 0
  v="${line#*=}"
  v="${v#"${v%%[![:space:]]*}"}"   # 去前导空白
  v="${v%"${v##*[![:space:]]}"}"   # 去尾随空白
  printf '%s' "$v"
}

# 从 sshd_config 里抽出**生效的**（未注释）认证相关指令，输出 `key value`（小写）。
# 用途：drop-in 之外，主配置里若还留着一条生效的 `PasswordAuthentication yes`，这里能抓到。
sshd_active_directives() {
  local file="$1"
  [[ -r "$file" ]] || return 0
  tr -d '\r' <"$file" \
    | sed -e 's/[[:space:]]*#.*$//' \
    | awk 'NF >= 2 && $1 ~ /^(PasswordAuthentication|KbdInteractiveAuthentication|ChallengeResponseAuthentication|PermitRootLogin|PermitEmptyPasswords|PubkeyAuthentication)$/ {print tolower($1), tolower($2)}'
}

# SSH 加固 drop-in 的内容（纯函数：不读不写，便于单测比对）
render_sshd_dropin() {
  cat <<'EOF'
# Klearvoy SSH 配置 —— 由 deploy/harden-server.sh 写入，勿手工改（改脚本）。
# 目标态（**2026-10-28 变更**）：**密码 + 密钥双开**，root 允许密码登录。
#   原目标态是「关死密码面」，理由是「生产公网 IP + 用户名 root 已进过 git 历史且无法收回」。
#   2026-10-28 用户明确要求保留密码登录（运维习惯用密码 + Xshell），并按《部署手顺》§15.5
#   完成口令轮换（chage 实测 Last password change = 2026-10-28），故改为双开。
#   要收回这个决定：把下面 PasswordAuthentication / KbdInteractiveAuthentication 改回 no、
#   PermitRootLogin 改回 prohibit-password，然后 `deploy/harden-server.sh harden --only ssh`。
# 生效顺序：OpenSSH 规则是「第一个出现的值获胜」。Ubuntu 的 sshd_config 顶部
#   `Include /etc/ssh/sshd_config.d/*.conf` 先于主配置正文，所以 drop-in 优先于正文；
#   而 drop-in **之间按文件名字典序**加载，故本文件前缀取 `01-`，排在云镜像自带的
#   `50-cloud-init.conf` **之前**，才能真正生效。
#   ⚠️ 曾用 `99-` 前缀 —— 排在 `50-` 之后、被云镜像压住，配置静默失效
#   （2026-09-28 真机实测：sshd -T 与文件内容不一致）。
PasswordAuthentication yes
KbdInteractiveAuthentication yes
PermitEmptyPasswords no
PermitRootLogin yes
PubkeyAuthentication yes
EOF
}

# 目标态键值对，**从 render_sshd_dropin() 派生**，不手抄。
# 2026-10-27：此前 do_ssh / cmd_check 各自硬编码 2 个键（passwordauthentication + permitrootlogin），
# 而 drop-in 实际写 5 个 ⇒ `kbdinteractiveauthentication yes` 时两条命令都报 ✅，
# 而键盘交互本身就是一条密码通道。目标态与判据必须是同一个来源，否则加一个键就漏一个。
dropin_expect() {
  render_sshd_dropin | grep -vE '^[[:space:]]*(#|$)' | awk 'NF >= 2 { print tolower($1), tolower($2) }'
}

# 从 `sshd -T` 的合并结果里挑出目标态涉及的那几个键，用于打印生效值。
print_sshd_eff_keys() {
  local eff="$1" re
  re="$(dropin_expect | awk '{ printf "%s|", $1 }' | sed 's/|$//')"
  [[ -n "$re" ]] || return 0
  printf '%s\n' "$eff" | grep -E "^(${re}) " || true
}

# 判定 `sshd -T` 的生效值是否**逐键**达到 drop-in 的目标态。
# 返回：0=全部达标；1=有偏差（已逐条 err 打印）；2=无法判定（eff 为空，不是通过）
judge_sshd_eff() {
  local eff="$1" key want got bad=0
  [[ -n "$eff" ]] || return 2
  while read -r key want; do
    [[ -n "$key" ]] || continue
    got="$(printf '%s\n' "$eff" | awk -v k="$key" 'tolower($1) == k { print tolower($2); exit }')"
    if [[ "$got" != "$want" ]]; then
      err "❌ ${key} 期望 ${want}，实际 ${got:-<缺失>} —— 加固未生效，或被字典序更靠前的 drop-in 压住"
      bad=1
    fi
  done < <(dropin_expect)
  return "$bad"
}

resolve_service_src() {
  if [[ -n "$SERVICE_SRC" ]]; then printf '%s' "$SERVICE_SRC"; return 0; fi
  printf '%s' "${SCRIPT_DIR}/systemd/${SERVICE_NAME}"
}

# ------------------------------- 备份 / 回滚 --------------------------------
backup_file() {
  local f="$1"
  if (( DRY_RUN )); then log "DRY-RUN 跳过备份：${f}"; return 0; fi
  [[ -e "$f" ]] || return 0
  mkdir -p "$BACKUP_TS_DIR"
  cp -a "$f" "${BACKUP_TS_DIR}/$(basename "$f")"
  log "已备份：${f} → ${BACKUP_TS_DIR}/$(basename "$f")"
}

print_rollback() {
  step "回滚步骤（如需）"
  log "本次备份目录：${BACKUP_TS_DIR:-<dry-run 未产生>}"
  log "  1) 恢复 systemd 单元："
  log "       install -m 644 ${BACKUP_TS_DIR}/${SERVICE_NAME} ${SERVICE_FILE} && systemctl daemon-reload && systemctl restart ${SERVICE_NAME}"
  log "  2) 撤销本脚本写入的 SSH drop-in（撤销后回退到主配置正文的值）："
  # ⚠️ 用 mv 而不是 rm：原清单是 `rm -f $DROPIN && sshd -t && systemctl reload` —— 先删后验，
  #    而「验证失败后怎么退回去」没写。drop-in 一删就没了，回滚的人此时手里没有退路。
  #    改成改名保留，任何一步失败都能 mv 回来。
  log "       mv ${SSHD_DROPIN} ${SSHD_DROPIN}.off-\$(date +%F_%H%M%S)   # 改名保留，不删"
  log "       sshd -t && systemctl reload ${SSHD_SERVICE} || echo '失败：把上一步的 .off-* 改回原名再 reload'"
  log "       （本脚本**从不修改** ${SSHD_CONFIG} —— 只加/删 drop-in，所以撤销时不需要恢复主配置。
    2026-10-27 更正：此处原写"若本次也备份了主配置：cp -a …"，但 backup_file 从未备份过它，
    那句是**不可执行**的说明，会让回滚的人去找一个不存在的备份。）"
  log "  3) 低权用户一般**不回滚**（删用户要先把服务切回 root，风险更大）："
  log "       systemctl stop ${SERVICE_NAME} && userdel ${APP_USER} && （改单元 User=root 后）systemctl start ${SERVICE_NAME}"
  log "⚠️ 2026-10-28 起目标态是「密码 + 密钥双开」，所以回滚第 2 步**不再等于重开密码面**"
  log "   （主配置正文第 54/78 行本来就写着 yes，撤销 drop-in 后密码登录依旧开着）。"
  # 2026-10-27 补：原清单只有"怎么做"，没有"从哪做"和"做完算不算数"。改的是唯一远程管理通道，
  # 这三条比步骤本身更要紧。
  log "⚠️ 本清单**修不了「改 sshd 后被锁死」**：锁死时 ssh 根本进不来。唯一出路是 Vultr 控制台 →"
  log "   实例 → View Console（Web Console / VNC），用**系统账号口令**以 root 登录后执行第 2 步。"
  log "   ⇒ 「关掉 SSH 密码登录」并不能关掉控制台这条通道，口令轮换才是（见《部署手顺》§15.5）。"
  log "⚠️ 第 2 步删掉的 ${SSHD_DROPIN_LEGACY}（99- 前缀旧文件）**不在**本次备份的恢复清单里；"
  log "   真要恢复它，从 ${BACKUP_TS_DIR}/$(basename "$SSHD_DROPIN_LEGACY") 手工 install 回去（存在才需要）。"
  log "⚠️ 回滚完成后必须**立刻恢复本脚本的目标态**，否则线上会漂移到主配置正文的值、与本脚本的判据不一致。"
  log "       deploy/harden-server.sh check   # 逐键判定，返回码非 0 即未达标"
  log "   期望：$(dropin_expect | awk '{ printf "%s=%s ", $1, $2 }')"
  log "   （键集从 render_sshd_dropin() 派生、共 $(dropin_expect | wc -l | tr -d ' ') 项 ——
    手抄键名会随目标态变更而漏键：2026-09-28 就是因为只核两项，让 kbdinteractiveauthentication 漏了过去。）"
  return 0
}

# ------------------------------- 各项动作 -----------------------------------
do_user() {
  step "低权用户 ${APP_USER}"
  # 真机：id / useradd
  if id -u "$APP_USER" >/dev/null 2>&1; then
    log "用户 ${APP_USER} 已存在（幂等：跳过 useradd）"
  else
    log "创建系统用户 ${APP_USER}（-r 系统账号 + nologin shell）"
    run useradd -r -s /usr/sbin/nologin "$APP_USER"
  fi
  if [[ -d "$APP_DIR" ]]; then
    log "chown -R ${APP_USER}:${APP_USER} ${APP_DIR}（数据 / 日志 / 备份 / incoming 都在其下）"
    run chown -R "${APP_USER}:${APP_USER}" "$APP_DIR"
  else
    warn "应用目录不存在，跳过 chown：${APP_DIR}（先跑 release.sh init？）"
  fi
  return 0
}

verify_service_user() {
  step "核验：服务确实以 ${APP_USER} 身份运行"
  if (( DRY_RUN )); then log "DRY-RUN 跳过核验"; return 0; fi
  local pid="" i=0 owner
  while (( i < 30 )); do
    pid="$(systemctl show -p MainPID --value "$SERVICE_NAME" 2>/dev/null || true)"
    if [[ -n "$pid" && "$pid" != "0" ]]; then break; fi
    sleep 2; i=$((i + 1))
  done
  if [[ -z "$pid" || "$pid" == "0" ]]; then
    err "拿不到 MainPID（服务没起来？）—— 最近日志："
    systemctl status "$SERVICE_NAME" --no-pager -n 20 2>/dev/null | sed 's/^/    /' || true
    return 1
  fi
  owner="$(ps -o user= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
  if [[ "$owner" == "$APP_USER" ]]; then
    log "OK：MainPID=${pid} 属主=${owner}"
  else
    err "MainPID=${pid} 属主=${owner:-未知}，期望 ${APP_USER} —— 替换未生效？"
    return 1
  fi
  # 端到端：readiness 是否 UP（DB / OSS 一并探到）
  local body waited=0
  while (( waited < READY_TIMEOUT )); do
    body="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null || true)"
    if [[ "$body" == *'"status":"UP"'* ]]; then log "readiness UP：${body}"; return 0; fi
    sleep 3; waited=$((waited + 3))
  done
  warn "readiness 未在 ${READY_TIMEOUT}s 内返回 UP（服务可能在跑但依赖没通）"
  warn "常见原因：${APP_USER} 读不到 /etc/klearvoy/env（systemd 以 root 读取 EnvironmentFile，通常不受影响）"
  warn "或 DB / OSS 配置缺失 —— 排查：journalctl -u ${SERVICE_NAME} -n 80"
  return 0
}

do_systemd() {
  step "systemd 单元（User=${APP_USER} / Restart=on-failure）"
  local src
  src="$(resolve_service_src)"
  [[ -f "$src" ]] || die "找不到单元来源文件：${src}（用 --service-file 指定）"

  local want_user
  want_user="$(unit_value "$src" User)"
  [[ "$want_user" == "$APP_USER" ]] || die "单元来源 ${src} 的 User= 是 '${want_user:-<空>}'，期望 '${APP_USER}'"

  # 真机：读现网单元
  if [[ -f "$SERVICE_FILE" ]]; then
    local cur_user
    cur_user="$(unit_value "$SERVICE_FILE" User)"
    if [[ "$cur_user" == "$want_user" ]] && cmp -s "$src" "$SERVICE_FILE"; then
      log "现网单元与来源一致（User=${cur_user}）→ 幂等跳过"
      verify_service_user || return 1
      return 0
    fi
    log "现网单元 User='${cur_user:-<未写=默认 root>}' → 将替换为 User=${want_user}"
    confirm "替换 ${SERVICE_FILE} 并重启 ${SERVICE_NAME}？" || die "已取消"
    backup_file "$SERVICE_FILE"
  else
    warn "现网还没有 ${SERVICE_FILE}，将新建（首次部署应先跑 release.sh init）"
  fi

  # 真机：install / daemon-reload / restart
  run install -m 644 "$src" "$SERVICE_FILE"
  run systemctl daemon-reload
  run systemctl restart "$SERVICE_NAME"
  verify_service_user
}

check_ssh_key_present() {
  local n
  [[ -s "$AUTHORIZED_KEYS" ]] || return 1
  n="$(grep -cE '^[[:space:]]*(ssh-|ecdsa-|sk-)' "$AUTHORIZED_KEYS" 2>/dev/null || true)"
  [[ "$n" =~ ^[0-9]+$ ]] || return 1
  (( n > 0 ))
}

do_ssh() {
  step "SSH 认证面（密码 + 密钥双开，root 允许密码登录）"
  if [[ ! -d "$SSHD_DROPIN_DIR" ]]; then
    warn "没有 ${SSHD_DROPIN_DIR}（旧版 OpenSSH？）→ 跳过 drop-in，请手工改 ${SSHD_CONFIG}"
    return 0
  fi

  # 目标态是「密码 + 密钥双开」⇒ 缺钥匙不再是锁死路径，但**仍要求有钥匙**：
  # 它是口令被改错 / 遗忘时唯一不依赖口令的入口（2026-10-28 就是靠它把忘掉的口令换回来的）。
  if check_ssh_key_present; then
    log "已发现可用公钥：${AUTHORIZED_KEYS}"
  elif (( ALLOW_SSH_WITHOUT_KEY )); then
    warn "未发现可用公钥，但已显式 --allow-ssh-without-key → 继续（确认你另有可用账号）"
  else
    die "未在 ${AUTHORIZED_KEYS} 找到可用公钥 —— 双开状态下口令仍能进，但你将失去「口令忘掉/改错」时的兜底入口。先 ssh-copy-id，或加 --allow-ssh-without-key 显式承担风险"
  fi

  local main_dirs
  main_dirs="$(sshd_active_directives "$SSHD_CONFIG")"
  if [[ -n "$main_dirs" ]]; then
    log "主配置 ${SSHD_CONFIG} 里的生效认证指令（drop-in 优先，这里仅作核对）："
    printf '%s\n' "$main_dirs" | sed 's/^/    /'
    # 与目标态**逐键**比对，不预设目标是 yes 还是 no。目标态已从「关死密码面」改为「双开」，
    # 若这里仍硬编码「值等于 yes 就是与目标相反」，改目标态后会立刻变成反向误报。
    local mk want got_val
    while read -r mk want; do
      [[ -n "$mk" ]] || continue
      got_val="$(printf '%s\n' "$main_dirs" | awk -v k="$mk" '$1 == k { print $2; exit }')"
      if [[ -n "$got_val" && "$got_val" != "$want" ]]; then
        warn "主配置 ${SSHD_CONFIG} 写了 ${mk} ${got_val}，与目标态 ${want} 不同（drop-in 因 Include 在顶部而优先，通常不生效）"
      fi
    done < <(dropin_expect)
    warn "仍请以 sshd -T 的实际值为准 —— 若与目标态不符，需在 ${SSHD_CONFIG} 里同步改掉"
  fi

  # ⚠️ 顺序要紧：**先写新的、成功后再删旧的**。2026-09-28 踩到的真实中间态：
  #    脚本原本先删 `99-` 再写 `01-`，而写入那步要 `y` 确认 —— 在非交互环境（如 `ssh host 'cmd'`）
  #    里 `confirm` 直接取消，于是**旧的删了、新的没写**，服务器一度落到"一个 Klearvoy drop-in
  #    都没有"的状态（`permitrootlogin` 连带退回主配置第 146 行的 `yes`）。
  #    改成"写成功 → 再删"，最坏情况只是"新旧并存"（新前缀 01- 获胜，旧文件无害），不会出现空窗。
  if [[ -f "$SSHD_DROPIN" ]] && cmp -s <(render_sshd_dropin) "$SSHD_DROPIN"; then
    log "drop-in 已是最新内容（幂等：跳过写回）"
  else
    confirm "写入 ${SSHD_DROPIN}（PasswordAuthentication yes / PermitRootLogin yes = 密码+密钥双开）并 reload sshd？" || die "已取消"
    backup_file "$SSHD_DROPIN"
    if (( DRY_RUN )); then
      log "DRY-RUN 跳过写入 ${SSHD_DROPIN}"
    else
      mkdir -p "$SSHD_DROPIN_DIR"
      render_sshd_dropin >"$SSHD_DROPIN"
      chmod 644 "$SSHD_DROPIN"
      log "已写入 ${SSHD_DROPIN}"
    fi
  fi

  # 新文件已就位（或被确认跳过），此时删旧的才安全 —— 任何时刻都至少有一份 Klearvoy 配置在场。
  if [[ -f "$SSHD_DROPIN_LEGACY" ]]; then
    # 旧 `99-` 前缀文件（2026-09-28 前写入）：虽被 01- 压住，但留着是隐患与误导，删掉。
    if (( DRY_RUN )); then
      log "DRY-RUN 跳过删除历史 drop-in：${SSHD_DROPIN_LEGACY}"
    else
      backup_file "$SSHD_DROPIN_LEGACY" >/dev/null 2>&1 || true
      rm -f "$SSHD_DROPIN_LEGACY"
      log "已删除历史 drop-in（99- 前缀，会因字典序落后于 50-cloud-init 而失效）：${SSHD_DROPIN_LEGACY}"
    fi
  fi

  # 真机：sshd -t 校验 → reload（**不 restart**）
  if (( DRY_RUN )); then
    log "DRY-RUN 跳过 sshd -t 与 reload"
    return 0
  fi
  if ! sshd -t; then
    err "sshd -t 校验失败 —— 配置未 reload，正在回滚 drop-in"
    backup_file "$SSHD_DROPIN" >/dev/null 2>&1 || true
    rm -f "$SSHD_DROPIN"
    die "已删除刚写入的 ${SSHD_DROPIN}；请检查后重跑"
  fi
  log "sshd -t 通过"
  # ⚠️ reload 失败必须**中止**，不能只 warn。原因：reload 只换 sshd **内存里**的配置，
  #    而下一步的 `sshd -T` 读的是**磁盘上的配置文件** —— reload 失败时它会显示"已加固"，
  #    于是日志看起来成功、实际线上仍是旧策略。这正是 2026-09-28 那类"看着生效、其实是空操作"
  #    的形态，`sshd -T` 兜不住它。（2026-10-27 补：原实现是 `|| warn`，等于给自己留了一条假绿路径。）
  #    注意这里**不会**锁死自己：reload 失败 = 守护进程还在用旧配置（密码面仍开），连接不受影响。
  systemctl reload "$SSHD_SERVICE" || systemctl reload sshd \
    || die "reload sshd 失败 —— 配置已写盘但守护进程仍是旧策略。先 sshd -t 排查，再手工 reload；别关当前会话"
  log "sshd 已 reload（**未**断开任何现有会话）"

  # ⚠️ 只打印生效值是不够的 —— 必须**判定**。本项就是 2026-09-28 踩出来的：
  #    写入 drop-in 后 `passwordauthentication` 仍是 yes（被 50-cloud-init 按字典序压住），
  #    而日志只打了一行 `生效值：… passwordauthentication yes`，**看起来像成功**。
  local eff jrc=0
  eff="$(sshd -T 2>/dev/null || true)"
  log "生效值：$(print_sshd_eff_keys "$eff" | tr '\n' ' ' || true)"
  judge_sshd_eff "$eff" || jrc=$?
  if (( jrc == 2 )); then
    err "❌ 无法判定：sshd -T 无输出（需要 root，或 sshd 不可用）—— 这不是通过"
    return 1
  fi
  if (( jrc != 0 )); then
    err "   排查：ls -la ${SSHD_DROPIN_DIR}/ —— drop-in **按文件名字典序**加载，**第一个出现的值获胜**。"
    err "   若存在比 $(basename "$SSHD_DROPIN") 更靠前的文件（如 50-cloud-init.conf）且其中设了相反值，它会赢。"
    err "   处置：确认本脚本写的 ${SSHD_DROPIN} 前缀足够靠前；或把那处改掉后 systemctl reload ${SSHD_SERVICE}。"
    return 1
  fi
  log "✅ 生效值已确认（$(dropin_expect | wc -l | tr -d ' ') 项全达标）：$(dropin_expect | awk '{ printf "%s=%s ", $1, $2 }')"
  warn "⚠️ 先别关当前这个 SSH 会话：**另开一个新终端**验证密钥登录可用，再关这个。"
  return 0
}

probe_port() {
  local host="$1" port="$2"
  if ! have nc; then warn "没有 nc，跳过端口探测"; return 0; fi
  if nc -z -w3 "$host" "$port" >/dev/null 2>&1; then
    printf '    %s:%s 可达\n' "$host" "$port"
  else
    printf '    %s:%s 不可达\n' "$host" "$port"
  fi
  return 0
}

do_firewall() {
  step "防火墙核对（Vultr 组 × ufw）"
  if have ufw; then
    log "ufw 现状："
    ufw status verbose 2>/dev/null | sed 's/^/    /' || true
  else
    warn "没有 ufw（主机内那层缺失）"
  fi
  warn "Vultr 防火墙组**无法从服务器内确认**（它在 Vultr 网络边缘，不在本机）—— 只能人工核对："
  log "  1) 组 klearvoy 的 Inbound IPv4 规则含 22 / 80 / 443 放行（《部署手顺》§9.2.1）"
  log "  2) 组 klearvoy 已「附加到实例」（Attached Instances 非空，§9.2.2）"
  log "  ⚠️ 顺序红线：先加规则、再附加实例；只加规则不附加 = 组不起作用，只附加不加规则 = 立刻锁死。"
  if [[ -n "$PUBLIC_IP" ]]; then
    log "尽力探测（从本机连自己的公网 IP；**可能被 NAT 回环影响，权威判断请从外部机器做**）："
    log "  语义：8080/3000 不可达 = 组可能已附加且生效；可达 = 组未附加（或仅 ufw 在挡）。"
    probe_port "$PUBLIC_IP" 22
    probe_port "$PUBLIC_IP" 80
    probe_port "$PUBLIC_IP" 443
    probe_port "$PUBLIC_IP" 8080
    probe_port "$PUBLIC_IP" 3000
  else
    log "（加 --public-ip <IP> 可尽力探测 22/80/443/8080/3000 的对外可达性）"
  fi
  return 0
}

# ------------------------------- 子命令 -------------------------------------
cmd_check() {
  step "体检（只读，不改任何东西）"
  log "app_dir=${APP_DIR}；user=${APP_USER}；service=${SERVICE_NAME}"

  local cur_user pid owner
  if [[ -f "$SERVICE_FILE" ]]; then
    cur_user="$(unit_value "$SERVICE_FILE" User)"
    log "现网单元 User='${cur_user:-<未写=默认 root>}'（期望 ${APP_USER}）"
  else
    warn "没有 ${SERVICE_FILE}"
  fi
  pid="$(systemctl show -p MainPID --value "$SERVICE_NAME" 2>/dev/null || true)"
  if [[ -n "$pid" && "$pid" != "0" ]]; then
    owner="$(ps -o user= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
    log "服务 MainPID=${pid} 属主=${owner:-未知}"
  else
    warn "服务未在运行（拿不到 MainPID）"
  fi

  log "sshd 生效的认证相关指令（sshd -T 合并结果）："
  local eff=""
  if have sshd; then
    eff="$(sshd -T 2>/dev/null || true)"
    printf '%s\n' "$eff" | grep -E '^(passwordauthentication|permitrootlogin|kbdinteractiveauthentication|permitemptypasswords|pubkeyauthentication) ' | sed 's/^/    /' || warn "    sshd -T 无输出（需要 root）"
  else
    warn "没有 sshd 可执行文件"
  fi

  # ⚠️ 列出 drop-in 目录**全部**文件（不只本脚本那个）—— drop-in 之间按**文件名字典序**加载、
  #    **第一个出现的值获胜**，所以"目录里还有谁"直接决定加固是否生效。2026-09-28 实测：
  #    云镜像的 50-cloud-init.conf 压在 99-klearvoy-hardening.conf 前面，导致 Pauth no 静默失效。
  if [[ -d "$SSHD_DROPIN_DIR" ]]; then
    log "drop-in 目录内容（**按字典序加载、第一个出现的值获胜**）："
    ls -1 "$SSHD_DROPIN_DIR" 2>/dev/null | sed 's/^/    /' || true
  fi
  local dropin_state key_state key_ok=0
  if [[ -f "$SSHD_DROPIN" ]]; then dropin_state="是（${SSHD_DROPIN}）"; else dropin_state="否"; fi
  log "本脚本的 drop-in 是否已装：${dropin_state}"
  if [[ -f "$SSHD_DROPIN_LEGACY" ]]; then
    warn "发现历史 drop-in（99- 前缀，会因字典序落后于 50-* 而失效）：${SSHD_DROPIN_LEGACY} —— 建议删掉"
  fi
  # ⚠️ 用**布尔标志**承接结果，不拿 key_state 的文案当判据 —— 后者是给人看的字符串，
  #    改一个字（哪怕只是去掉那个 ⚠️）判定就静默失效，属于「判据耦合显示层」的典型。
  if check_ssh_key_present; then key_state="有（${AUTHORIZED_KEYS}）"; key_ok=1; else key_state="无 ⚠️"; fi
  log "可用公钥：${key_state}"

  # 判定（不只打印）：这三项是 SSH 加固的目标，任一不达标就明说。
  # ⚠️ 2026-10-27 补：**判定必须影响返回码**。原实现无论判定如何都 `return 0`，
  #    于是 `harden-server.sh check` 永远"成功"、根本不能当门禁 —— 一个只喊"❌"却返回 0 的
  #    体检命令，在任何脚本里都会被读成"通过"。同理：`sshd -T` 拿不到时是**无法判定**，不是通过。
  local bad=0
  if [[ -n "$eff" ]]; then
    # 逐键判定，键集从 render_sshd_dropin() 派生（见 dropin_expect 的注释）。
    local jrc=0
    judge_sshd_eff "$eff" || jrc=$?
    if (( jrc != 0 )); then
      log "（目标态：$(dropin_expect | awk '{ printf "%s=%s ", $1, $2 }')）"; bad=1
    else
      log "✅ SSH 认证面已达到目标态（$(dropin_expect | wc -l | tr -d ' ') 项全达标）"
    fi
  else
    warn "sshd -T 无输出 ⇒ SSH 认证面**无法判定**（不是通过）：需要 root，或 sshd 不可用"; bad=1
  fi

  # ⚠️ 钥匙为空必须计入 bad：`check_ssh_key_present` 早就返回 1 了，但此前只用于打印
  #    `可用公钥：无 ⚠️`，没进判定 ⇒ 一台**已经锁死**（无钥匙 + 密码面已关）的机器
  #    照样拿到 ✅ 和退出码 0。门禁最不该漏的恰恰是「进不去了」这种状态。
  #    2026-10-28 目标态改为双开后，缺钥匙**不再等于锁死**（口令还能进），
  #    但它仍是「口令忘掉/改错时」的唯一兜底通道 ⇒ 继续计入 bad，只是文案不再说"锁死"。
  if (( key_ok == 0 )); then
    err "❌ 没有任何可用公钥 —— 若同时把密码面关掉就是**锁死**；即使双开，你也失去了口令失效时的兜底入口。判为失败。"; bad=1
  fi

  # 覆盖范围声明：不写清"没查什么"，退出码 0 会被读成"全部没问题"。
  log "本体检覆盖：SSH 认证面 $(dropin_expect | wc -l | tr -d ' ') 项 + 公钥存在性。"
  log "**不覆盖**：防火墙（Vultr 组在网络边缘、服务器内不可观测）/ Match 块（见《部署手顺》§9.3.5 的"
  log "  deploy/audit/ssh-match-scan.sh）/ root 等价路径（cron·timer·sudoers·UID 0）。"

  do_firewall
  return "$bad"
}

cmd_harden() {
  step "前置检查"
  (( EUID == 0 )) || die "harden 需要 root（sudo -i 后重跑）"
  have systemctl || die "没有 systemd，本脚本面向 Ubuntu 26.04"
  log "only='${ONLY:-<全部>}'；dry-run=${DRY_RUN}；yes=${ASSUME_YES}"

  BACKUP_TS_DIR="${BACKUP_ROOT}/$(date '+%Y%m%d_%H%M%S')"
  log "备份根目录：${BACKUP_TS_DIR}"

  if only_has user;    then do_user;    fi
  # ⚠️ 必须 `|| die`：原先裸调用，`--only systemd` 时 do_systemd 返回非 0 也不影响整体，
  #    而它是**唯一**做的项 ⇒ 命令报成功、实际什么都没换成。
  if only_has systemd; then do_systemd || die "systemd 项失败（见上），已中止"; fi
  # ⚠️ SSH 项**必须判返回码**：do_ssh 会在"生效值复核不通过"时返回 1。
  #    放在裸 `if only_has ssh; then do_ssh; fi` 里会被 `if` 静默吞掉、fi 之后继续跑完并报"完成"
  #    —— 那正是 2026-09-28 那次"看起来成功、实际 passwordauthentication 仍是 yes"的形态。
  if only_has ssh; then
    do_ssh || die "SSH 加固未生效（见上方 ❌ 行）—— 已中止，请按提示排查后重跑"
  fi
  if only_has firewall;then do_firewall;fi

  print_rollback
  step "完成"
  log "建议接着做：deploy/harden-server.sh check（复核生效值）"
  return 0
}

# ------------------------------- 用法 ---------------------------------------
usage() {
  # 2..32 = 文件头部的注释块；改了头部行数要同步这里，否则 --help 会截断（有单测守卫）
  sed -n '2,33p' "$0" | sed 's/^# \{0,1\}//'
  return 0
}

# ------------------------------- 主流程 -------------------------------------
validate_only() {
  local item
  local -a items=()
  IFS=',' read -r -a items <<<"$ONLY"
  for item in "${items[@]}"; do
    case "$item" in
      user|systemd|ssh|firewall) ;;
      "") ;;
      *) die "未知的 --only 项：${item}（可选 user,systemd,ssh,firewall）" ;;
    esac
  done
  return 0
}

main() {
  local cmd=""
  if [[ $# -gt 0 && "$1" != -* ]]; then cmd="$1"; shift; fi

  while (( $# > 0 )); do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      --yes|-y) ASSUME_YES=1 ;;
      --only) shift; ONLY="${1:?--only 需要列表}" ;;
      --service-file) shift; SERVICE_SRC="${1:?--service-file 需要路径}" ;;
      --app-dir) shift; APP_DIR="${1:?--app-dir 需要路径}" ;;
      --public-ip) shift; PUBLIC_IP="${1:?--public-ip 需要 IP}" ;;
      --backup-root) shift; BACKUP_ROOT="${1:?--backup-root 需要路径}" ;;
      --allow-ssh-without-key) ALLOW_SSH_WITHOUT_KEY=1 ;;
      -h|--help) usage; return 0 ;;
      *) die "未知参数：$1（--help 看用法）" ;;
    esac
    shift
  done

  case "$cmd" in
    check|harden|help|"") ;;
    *) die "未知子命令：${cmd}（check|harden）" ;;
  esac
  [[ -z "$cmd" || "$cmd" == "help" ]] && { usage; return 0; }
  [[ -z "$ONLY" ]] || validate_only

  log "===== Klearvoy 服务器加固：${cmd} @ $(hostname) ====="
  case "$cmd" in
    check)  cmd_check ;;
    harden) cmd_harden ;;
  esac
}

# 仅在被**直接执行**时进入主流程；被 `source` 时只暴露上面的函数（供 deploy/tests 纯逻辑单测）。
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
