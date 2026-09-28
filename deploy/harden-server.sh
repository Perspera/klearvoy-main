#!/usr/bin/env bash
# =============================================================================
# Klearvoy 服务器加固引擎（Ubuntu 26.04 · 单实例）
#
# 把 deploy/README.md 偏差表与《部署手顺》§9 / §15 里那几件"只能在真机上做"的事，
# 变成一条**幂等**命令：低权用户迁移 + systemd 单元替换 + SSH 仅密钥 + 防火墙核对。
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
#   4. SSH 加固前先确认存在可用公钥；找不到且未加 --allow-ssh-without-key 时**拒绝执行**
#      （公网 IP + 用户名 root 已进过 git 历史，密码面必须关死，但关死前得先证明密钥能用）。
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
# Klearvoy SSH 加固 —— 由 deploy/harden-server.sh 写入，勿手工改（改脚本）。
# 背景：生产公网 IP + 用户名 root 已进过 git 历史且无法收回 → 把"密码面"关死。
# 生效顺序：OpenSSH 规则是「第一个出现的值获胜」。Ubuntu 的 sshd_config 顶部
#   `Include /etc/ssh/sshd_config.d/*.conf` 先于主配置正文，所以 drop-in 优先于正文；
#   而 drop-in **之间按文件名字典序**加载，故本文件前缀取 `01-`，排在云镜像自带的
#   `50-cloud-init.conf`（其中把密码认证设为"开"）**之前**，才能真正生效。
#   ⚠️ 曾用 `99-` 前缀 —— 排在 `50-` 之后、被云镜像压住，"关密码认证"这条静默失效
#   （2026-09-28 真机实测：sshd -T 仍显示 passwordauthentication=yes）。
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
EOF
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
  log "  2) 撤销 SSH 加固："
  log "       rm -f ${SSHD_DROPIN} && sshd -t && systemctl reload ${SSHD_SERVICE}"
  log "       （若本次也备份了主配置：cp -a ${BACKUP_TS_DIR}/sshd_config ${SSHD_CONFIG} && sshd -t && systemctl reload ${SSHD_SERVICE}）"
  log "  3) 低权用户一般**不回滚**（删用户要先把服务切回 root，风险更大）："
  log "       systemctl stop ${SERVICE_NAME} && userdel ${APP_USER} && （改单元 User=root 后）systemctl start ${SERVICE_NAME}"
  log "⚠️ 回滚第 2 步会**重新打开密码登录** —— 只在确认被锁死时用。"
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
  step "SSH 加固（仅密钥 + root 仅密钥）"
  if [[ ! -d "$SSHD_DROPIN_DIR" ]]; then
    warn "没有 ${SSHD_DROPIN_DIR}（旧版 OpenSSH？）→ 跳过 drop-in，请手工改 ${SSHD_CONFIG}"
    return 0
  fi

  # 关死密码面前，先证明密钥能用（否则会把自己锁在门外）
  if check_ssh_key_present; then
    log "已发现可用公钥：${AUTHORIZED_KEYS}"
  elif (( ALLOW_SSH_WITHOUT_KEY )); then
    warn "未发现可用公钥，但已显式 --allow-ssh-without-key → 继续（确认你另有可用账号）"
  else
    die "未在 ${AUTHORIZED_KEYS} 找到可用公钥 —— 关掉密码登录会把自己锁在门外。先 ssh-copy-id，或加 --allow-ssh-without-key 显式承担风险"
  fi

  local main_dirs
  main_dirs="$(sshd_active_directives "$SSHD_CONFIG")"
  if [[ -n "$main_dirs" ]]; then
    log "主配置 ${SSHD_CONFIG} 里的生效认证指令（drop-in 优先，这里仅作核对）："
    printf '%s\n' "$main_dirs" | sed 's/^/    /'
    if grep -qE '^(passwordauthentication|kbdinteractiveauthentication|permitemptypasswords) yes$' <<<"$main_dirs"; then
      warn "主配置里存在与加固目标相反的 '... yes'（drop-in 因 Include 在顶部而优先，通常不生效）"
      warn "但仍请以 sshd -T 的实际值为准 —— 若显示 yes，需在 ${SSHD_CONFIG} 里同步改掉"
    fi
    if grep -qE '^permitrootlogin yes$' <<<"$main_dirs"; then
      warn "主配置里 PermitRootLogin yes —— 核对 sshd -T 的 permitrootlogin 是否为 prohibit-password"
    fi
  fi

  # ⚠️ 顺序要紧：**先写新的、成功后再删旧的**。2026-09-28 踩到的真实中间态：
  #    脚本原本先删 `99-` 再写 `01-`，而写入那步要 `y` 确认 —— 在非交互环境（如 `ssh host 'cmd'`）
  #    里 `confirm` 直接取消，于是**旧的删了、新的没写**，服务器一度落到"一个 Klearvoy drop-in
  #    都没有"的状态（`permitrootlogin` 连带退回主配置第 146 行的 `yes`）。
  #    改成"写成功 → 再删"，最坏情况只是"新旧并存"（新前缀 01- 获胜，旧文件无害），不会出现空窗。
  if [[ -f "$SSHD_DROPIN" ]] && cmp -s <(render_sshd_dropin) "$SSHD_DROPIN"; then
    log "drop-in 已是最新内容（幂等：跳过写回）"
  else
    confirm "写入 ${SSHD_DROPIN}（PasswordAuthentication no / PermitRootLogin prohibit-password）并 reload sshd？" || die "已取消"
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
  systemctl reload "$SSHD_SERVICE" || systemctl reload sshd || warn "reload 失败，请人工 systemctl reload ${SSHD_SERVICE}"
  log "sshd 已 reload（**未**断开任何现有会话）"

  # ⚠️ 只打印生效值是不够的 —— 必须**判定**。本项就是 2026-09-28 踩出来的：
  #    写入 drop-in 后 `passwordauthentication` 仍是 yes（被 50-cloud-init 按字典序压住），
  #    而日志只打了一行 `生效值：… passwordauthentication yes`，**看起来像成功**。
  local eff
  eff="$(sshd -T 2>/dev/null || true)"
  log "生效值：$(printf '%s\n' "$eff" | grep -E '^(passwordauthentication|permitrootlogin) ' | tr '\n' ' ' || true)"
  if grep -qiE '^passwordauthentication yes$' <<<"$eff"; then
    err "❌ 加固未生效：sshd 生效值里 PasswordAuthentication 仍是 yes（drop-in 被其他文件压住了）"
    err "   排查：ls -la ${SSHD_DROPIN_DIR}/ —— drop-in **按文件名字典序**加载，**第一个出现的值获胜**。"
    err "   若存在比 $(basename "$SSHD_DROPIN") 更靠前的文件（如 50-cloud-init.conf）且其中设了 yes，它会赢。"
    err "   处置：确认本脚本写的 ${SSHD_DROPIN} 前缀足够靠前；或把那处的 yes 改掉后 systemctl reload ${SSHD_SERVICE}。"
    return 1
  fi
  if grep -qiE '^permitrootlogin yes$' <<<"$eff"; then
    err "❌ 加固未生效：sshd 生效值里 PermitRootLogin 仍是 yes。"
    return 1
  fi
  log "✅ 生效值已确认：PasswordAuthentication no / PermitRootLogin prohibit-password"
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
  local dropin_state key_state
  if [[ -f "$SSHD_DROPIN" ]]; then dropin_state="是（${SSHD_DROPIN}）"; else dropin_state="否"; fi
  log "本脚本的 drop-in 是否已装：${dropin_state}"
  if [[ -f "$SSHD_DROPIN_LEGACY" ]]; then
    warn "发现历史 drop-in（99- 前缀，会因字典序落后于 50-* 而失效）：${SSHD_DROPIN_LEGACY} —— 建议删掉"
  fi
  if check_ssh_key_present; then key_state="有（${AUTHORIZED_KEYS}）"; else key_state="无 ⚠️"; fi
  log "可用公钥：${key_state}"

  # 判定（不只打印）：这三项是 SSH 加固的目标，任一不达标就明说
  if [[ -n "$eff" ]]; then
    if grep -qiE '^passwordauthentication yes$' <<<"$eff"; then
      err "❌ 密码认证仍开着（passwordauthentication yes）—— 加固未生效或未做"
    fi
    if grep -qiE '^permitrootlogin yes$' <<<"$eff"; then
      err "❌ root 仍可密码登录（permitrootlogin yes）—— 加固未生效或未做"
    fi
    if ! grep -qiE '^passwordauthentication no$' <<<"$eff" || ! grep -qiE '^permitrootlogin prohibit-password$' <<<"$eff"; then
      log "（目标态：passwordauthentication no / permitrootlogin prohibit-password）"
    else
      log "✅ SSH 认证面已达到目标态"
    fi
  fi

  do_firewall
  return 0
}

cmd_harden() {
  step "前置检查"
  (( EUID == 0 )) || die "harden 需要 root（sudo -i 后重跑）"
  have systemctl || die "没有 systemd，本脚本面向 Ubuntu 26.04"
  log "only='${ONLY:-<全部>}'；dry-run=${DRY_RUN}；yes=${ASSUME_YES}"

  BACKUP_TS_DIR="${BACKUP_ROOT}/$(date '+%Y%m%d_%H%M%S')"
  log "备份根目录：${BACKUP_TS_DIR}"

  if only_has user;    then do_user;    fi
  if only_has systemd; then do_systemd; fi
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
  sed -n '2,32p' "$0" | sed 's/^# \{0,1\}//'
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
