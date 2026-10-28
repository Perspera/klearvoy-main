#!/usr/bin/env bash
# =============================================================================
# harden-server.sh 的**纯逻辑**单测（零依赖、纯 bash）。
#
# 只测"不连服务器、不碰 cmd.exe、不改系统"的函数：--only 解析、单元键提取、
# sshd_config 生效指令抽取、drop-in 内容、usage 行范围防漂移。
# 真机步骤（useradd/chown/systemctl/sshd -t/ufw/nc…）**不在**这里测——它们只能真机跑，
# 见 deploy/README.md。
#
# 用法：bash deploy/tests/harden-server-lib.test.sh
# 退出码：0 全过 / 1 有失败
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/../harden-server.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail=0
eq() { # eq <名称> <实际> <期望>
  if [[ "$2" == "$3" ]]; then
    echo "  ok   $1"
  else
    echo "  FAIL $1: 实际=[$2] 期望=[$3]"
    fail=1
  fi
}
has() { # has <名称> <文本> <子串>
  if [[ "$2" == *"$3"* ]]; then
    echo "  ok   $1"
  else
    echo "  FAIL $1: 未找到子串 [$3]"
    fail=1
  fi
}

echo "== 前提：source harden-server.sh 不应触发主流程 =="
srcout="$TMP/source.out"
# shellcheck source=/dev/null
source "$SCRIPT" >"$srcout" 2>&1
# 清掉被 source 带进来的 set -Eeuo pipefail 与 ERR trap，否则下面"故意返回非零"的用例会被 ERR trap 打死。
set +eu
set +o pipefail
trap - ERR
trap - EXIT

if [[ -s "$srcout" ]]; then
  echo "  FAIL source 期间产生了输出（guard 失效？）："
  sed 's/^/       /' "$srcout"
  fail=1
else
  echo "  ok   source 期间静默（main 未执行）"
fi
if grep -q 'BASH_SOURCE\[0\].*==.*\${0}' "$SCRIPT"; then
  echo "  ok   脚本含 BASH_SOURCE guard"
else
  echo "  FAIL 脚本缺 BASH_SOURCE guard（source 会跑 main）"
  fail=1
fi

echo "== only_has：--only 选择语义 =="
ONLY=""
eq "空 ONLY → 任一项都做" "$(only_has ssh && echo yes || echo no)" "yes"
ONLY="user,systemd"
eq "多选命中"   "$(only_has systemd && echo yes || echo no)" "yes"
eq "多选未命中" "$(only_has ssh && echo yes || echo no)"     "no"
ONLY="ssh"
eq "单选命中"   "$(only_has ssh && echo yes || echo no)"     "yes"
eq "子串不误判" "$(only_has s && echo yes || echo no)"       "no"
ONLY=""

echo "== unit_value：单元键提取 =="
unit="$TMP/unit.service"
printf '%s\n' \
  '[Service]' \
  '# User=root' \
  'User=klearvoy' \
  '  Restart = on-failure' \
  >"$unit"
eq "取 User"          "$(unit_value "$unit" User)" "klearvoy"
eq "注释行不算"        "$(unit_value "$unit" Group)" ""
eq "缺失键返回空"      "$(unit_value "$unit" NoSuchKey)" ""
printf 'User=klearvoy\r\n' >"$TMP/crlf.service"
eq "容忍 CRLF"        "$(unit_value "$TMP/crlf.service" User)" "klearvoy"
eq "文件不存在返回空"  "$(unit_value "$TMP/nope.service" User)" ""

echo "== sshd_active_directives：只抽生效指令 =="
sshd="$TMP/sshd_config"
printf '%s\n' \
  '# PasswordAuthentication yes' \
  'PasswordAuthentication yes   # inline comment' \
  'PermitRootLogin yes' \
  'Include /etc/ssh/sshd_config.d/*.conf' \
  'X11Forwarding yes' \
  >"$sshd"
eq "注释行被剥掉"      "$(sshd_active_directives "$sshd" | grep -c '^passwordauthentication')" "1"
eq "行内注释被剥掉"    "$(sshd_active_directives "$sshd" | grep '^passwordauthentication')" "passwordauthentication yes"
has "PermitRootLogin 在" "$(sshd_active_directives "$sshd")" "permitrootlogin yes"
eq "无关键不抽"        "$(sshd_active_directives "$sshd" | grep -c 'x11forwarding')" "0"
eq "文件不存在返回空"  "$(sshd_active_directives "$TMP/nope" | wc -l | tr -d ' ')" "0"

echo "== render_sshd_dropin：内容口径（2026-10-28 改为 密码+密钥双开） =="
dp="$(render_sshd_dropin)"
has "开密码登录"        "$dp" "PasswordAuthentication yes"
has "开键盘交互"        "$dp" "KbdInteractiveAuthentication yes"
has "root 允许密码登录" "$dp" "PermitRootLogin yes"
has "关空密码"          "$dp" "PermitEmptyPasswords no"
has "放行公钥"          "$dp" "PubkeyAuthentication yes"
# 反向断言：这两个值一旦回潮，就说明有人把目标态悄悄改回「仅密钥」而没同步各处口径。
eq "不再含 PasswordAuthentication no" "$(printf '%s\n' "$dp" | grep -cE '^PasswordAuthentication no$')" "0"
eq "不再含 PermitRootLogin prohibit-password" "$(printf '%s\n' "$dp" | grep -c 'PermitRootLogin prohibit-password')" "0"
# 双开的核心断言：密码通道与密钥通道必须**同时**在 —— 只关一边就是回归。
eq "密码 + 密钥两条通道并存" "$(printf '%s\n' "$dp" | grep -cE '^(PasswordAuthentication yes|PubkeyAuthentication yes)$')" "2"

echo "== drop-in 文件名前缀：必须排在 50-cloud-init 之前（2026-09-28 真机踩坑） =="
# 背景：OpenSSH 规则是「第一个出现的值获胜」，drop-in 之间按**文件名字典序**加载。
# Ubuntu 云镜像自带 `50-cloud-init.conf`（把密码认证设为"开"）；若本脚本的 drop-in 用 `99-`，
# 就会排在 50- 之后、被它压住 —— 实测 `sshd -T` 仍显示 passwordauthentication=yes，
# 而日志只打印一行生效值、看起来像成功。故前缀必须是**字典序小于 50** 的值。
dropin_base="$(basename "$SSHD_DROPIN")"
prefix="$(printf '%s' "$dropin_base" | grep -oE '^[0-9]+' || true)"
if [[ -z "$prefix" ]]; then
  echo "  FAIL drop-in 文件名无数字前缀（无法确定加载顺序）：$dropin_base"
  fail=1
else
  if (( 10#$prefix < 50 )); then
    echo "  ok   前缀 ${prefix} 排在 50-cloud-init.conf 之前（字符串比较：'${dropin_base}' < '50-…'）"
  else
    echo "  FAIL 前缀 ${prefix} 排在 50-cloud-init.conf 之后 —— 会被云镜像文件压住、加固静默失效"
    fail=1
  fi
  # 双重判据：直接用字符串比较验证字典序（不只看数字）
  if [[ "$dropin_base" < "50-cloud-init.conf" ]]; then
    echo "  ok   字典序确在 50-cloud-init.conf 之前"
  else
    echo "  FAIL 字典序不在 50-cloud-init.conf 之前：'$dropin_base' vs '50-cloud-init.conf'"
    fail=1
  fi
fi
# 历史文件名常量必须存在且与当前文件名不同（供 do_ssh 清理旧文件）
eq "历史 drop-in 名不同于当前" "$([[ "$SSHD_DROPIN_LEGACY" != "$SSHD_DROPIN" ]] && echo yes || echo no)" "yes"
eq "历史 drop-in 名是 99- 前缀" "$(basename "$SSHD_DROPIN_LEGACY" | grep -cE '^99-')" "1"

echo "== do_ssh 写/删顺序：必须先写新、再删旧（2026-09-28 真机踩出的空窗） =="
# 背景：写入 drop-in 那步要 `y` 确认；在非交互环境（`ssh host 'cmd'`）里 confirm 会直接取消。
# 若脚本**先删旧再写新**，一旦写入被取消，服务器就落到"新旧都没有"的空窗
# （实测连带让 permitrootlogin 退回主配置的 yes）。故断言：删 LEGACY 的行号 > 写 SSHD_DROPIN 的行号。
line_write="$(grep -n 'render_sshd_dropin >"\$SSHD_DROPIN"' "$SCRIPT" | head -1 | cut -d: -f1)"
line_rm_legacy="$(grep -n 'rm -f "\$SSHD_DROPIN_LEGACY"' "$SCRIPT" | head -1 | cut -d: -f1)"
if [[ -z "$line_write" || -z "$line_rm_legacy" ]]; then
  echo "  FAIL 找不到写入行(${line_write:-无}) 或 删旧行(${line_rm_legacy:-无}) —— 脚本结构变了，本测试需同步"
  fail=1
elif (( line_rm_legacy > line_write )); then
  echo "  ok   删旧(${line_rm_legacy}) 在写新(${line_write}) 之后 —— 中间态最坏是"新旧并存"，无空窗"
else
  echo "  FAIL 删旧(${line_rm_legacy}) 在写新(${line_write}) 之前 —— 写入被取消时会留下"一个 drop-in 都没有"的空窗"
  fail=1
fi

echo "== do_ssh 的 reload 失败必须中止（不许留假绿路径） =="
# 背景：reload 只换 sshd **内存里**的配置，而紧随其后的 `sshd -T` 读的是**磁盘文件**。
# 所以 reload 失败时 `sshd -T` 会显示"已加固"，日志看起来成功、线上仍是旧策略。
# 2026-10-27 前的实现是 `|| warn`，等于给自己留了一条假绿路径。两条断言成对：
# 既要求 `die` 在场，也要求旧的 `warn` 已消失（只加不删 = 两套语义并存，仍可能走 warn）。
eq "reload 失败走 die" "$(grep -c 'die "reload sshd 失败' "$SCRIPT")" "1"
eq "reload 失败不再只 warn" "$(grep -c 'warn "reload 失败' "$SCRIPT")" "0"

echo "== check 的判定必须影响返回码（否则不能当门禁） =="
# 背景：原实现无论判定如何都 `return 0` —— 一个只喊 ❌ 却返回 0 的体检命令，
# 在任何脚本里都会被读成"通过"。2026-10-27 改为累积 bad 并 `return "$bad"`。
# ⚠️ 口径必须是**函数内** grep：`judge_sshd_eff()` 也以 `return "$bad"` 结尾，
#    全局 grep 会数到 2，于是断言变成"文件里有几处这个字符串"，而不是"cmd_check 有没有返回判定"。
eq "cmd_check 返回累积判定值" "$(awk '/^cmd_check\(\)/,/^}$/' "$SCRIPT" | grep -c 'return "\$bad"')" "1"
eq "cmd_check 不再恒 return 0" "$(awk '/^cmd_check\(\)/,/^}$/' "$SCRIPT" | grep -cE '^  return 0$')" "0"
# 钥匙为空必须计入 bad：否则一台已锁死（无钥匙 + 密码面已关）的机器照样拿到 ✅ / 退出码 0。
eq "cmd_check 把「无可用公钥」计入 bad" "$(awk '/^cmd_check\(\)/,/^}$/' "$SCRIPT" | grep -c '没有任何可用公钥')" "1"
# ⚠️ 判据不得耦合显示文案：key_state 是给人看的字符串，改一个字（去掉那个 ⚠️）判定就静默失效。
eq "cmd_check 不拿 key_state 文案当判据" "$(grep -c 'key_state" == 无' "$SCRIPT")" "0"
# ⚠️ only_has 分支必须 `|| die`：`--only systemd` 时它是唯一做的项，吞掉失败 = 报成功但什么都没换。
eq "only_has systemd 失败必须中止" "$(grep -c 'do_systemd || die' "$SCRIPT")" "1"

echo "== 目标态键集必须从 render_sshd_dropin() 派生，不得硬编码 =="
# 背景：do_ssh / cmd_check 曾各自硬编码 2 个键，而 drop-in 实际写 5 个 ⇒
# `kbdinteractiveauthentication yes` 时两条命令都报 ✅，而键盘交互就是一条密码通道。
eq "dropin_expect 存在" "$(grep -c '^dropin_expect() {' "$SCRIPT")" "1"
eq "judge_sshd_eff 存在" "$(grep -c '^judge_sshd_eff() {' "$SCRIPT")" "1"
eq "do_ssh 不再硬编码 2 键判定" "$(grep -c 'grep -qiE .\^passwordauthentication yes\$' "$SCRIPT")" "0"
eq "drop-in 目标态恰为 5 项" "$(sed -n '/^render_sshd_dropin()/,/^}$/p' "$SCRIPT" | grep -vE '^[[:space:]]*(#|$)' | grep -cE '^[A-Za-z]+[[:space:]]')" "5"

echo "== 回滚清单不得先 rm（锁死路径上要先保命） =="
# 背景：原清单 `rm -f $SSHD_DROPIN && sshd -t && systemctl reload` —— 先 rm 后验，
# 而「验证失败后怎么退回去」没写。改成 mv 保留可逆性。
eq "print_rollback 用 mv 而非 rm 撤销 drop-in" "$(awk '/^print_rollback\(\)/,/^}$/' "$SCRIPT" | grep -c 'rm -f \${SSHD_DROPIN}')" "0"
# ⚠️ 锚点必须是**命令行本身**（`log "       mv …`），不能是裸 `mv `：
#    上面那段注释里就写了「用 mv 而不是 rm」「mv 回来」，裸 grep 会数到 3 行。
#    源码口径的守卫必须先剥注释/锚定到语句，否则守的是注释。
eq "print_rollback 撤销时用 mv 留后路" "$(awk '/^print_rollback\(\)/,/^}$/' "$SCRIPT" | grep -c 'log "       mv \${SSHD_DROPIN}')" "1"

echo "== usage 行范围防漂移 =="
set_line="$(grep -n '^set -Eeuo pipefail' "$SCRIPT" | head -1 | cut -d: -f1)"
if [[ -z "$set_line" ]]; then
  echo "  FAIL 找不到 'set -Eeuo pipefail' 行——头部结构变了，本测试需同步"
  fail=1
else
  banner_line=$((set_line - 1))
  content_end=$((set_line - 2))
  range_end="$(sed -n '/^usage()/,/^}/p' "$SCRIPT" \
      | grep -oE "sed -n '[0-9]+,[0-9]+p'" | head -1 \
      | grep -oE ',[0-9]+p' | tr -dc '0-9')"
  eq "usage 范围末端 == 头部注释块末端" "${range_end:-<未解析到>}" "$content_end"
  eq "头部末行是闭合横幅" "$(sed -n "${banner_line}p" "$SCRIPT" | grep -cE '^# =+$')" "1"
fi
# 直接执行时的 --help（$0 == 脚本本身）必须非空、未截断
usage_lines="$(bash "$SCRIPT" --help 2>/dev/null | grep -c . || true)"
if (( usage_lines >= 20 )); then
  echo "  ok   --help 输出 ${usage_lines} 行（非空、未截断）"
else
  echo "  FAIL --help 输出只有 ${usage_lines} 行，疑似被截断"
  fail=1
fi

echo
if (( fail == 0 )); then
  echo "✓ harden-server.sh 纯逻辑单测全部通过"
else
  echo "✗ harden-server.sh 纯逻辑单测有失败项"
fi
exit "$fail"
