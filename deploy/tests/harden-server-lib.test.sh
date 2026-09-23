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

echo "== render_sshd_dropin：内容口径 =="
dp="$(render_sshd_dropin)"
has "关密码登录"        "$dp" "PasswordAuthentication no"
has "关键盘交互"        "$dp" "KbdInteractiveAuthentication no"
has "root 仅密钥"       "$dp" "PermitRootLogin prohibit-password"
has "关空密码"          "$dp" "PermitEmptyPasswords no"
has "放行公钥"          "$dp" "PubkeyAuthentication yes"
eq "不含 PasswordAuthentication yes" "$(printf '%s\n' "$dp" | grep -c 'PasswordAuthentication yes')" "0"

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
