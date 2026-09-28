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
