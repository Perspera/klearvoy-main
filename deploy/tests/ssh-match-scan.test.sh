#!/usr/bin/env bash
# deploy/audit/ssh-match-scan.sh 的行为单测。
#
# 为什么要有这套用例：这条静态扫描是用来兜住 `sshd -T -C` **没有 group 维度**的盲区的，
# 它自己假绿就等于整条链没有兜底。它自己踩过两次假绿，各用一个 fixture 钉住：
#   ① 大写模式匹配 ⇒ 全小写写法（完全合法）一行都不命中 ⇒ 无输出 ⇒ 判绿      → fixture C
#   ② 只传主配置 ⇒ sshd_config.d/ 里的加固 drop-in 完全没扫                    → fixture E1/E2 + T1
#
# 断言原则：**看真实输出，不看源码 grep**。源码 grep 式守卫在注释里提到关键词就会假绿，
# 而且改了实现仍能通过 —— 那种守卫比没有更糟。
set -uo pipefail

HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
SCRIPT="$HERE/../audit/ssh-match-scan.sh"
FIX="$HERE/fixtures/sshd"

pass=0; fail=0
ok() { pass=$((pass + 1)); printf 'ok   %s\n' "$1"; }
no() { fail=$((fail + 1)); printf 'FAIL %s\n' "$1"; }
eq() { if [[ "$2" == "$3" ]]; then ok "$1"; else no "$1（期望 [$3]，实际 [$2]）"; fi; }
has() { if grep -qF -- "$2" <<<"$OUT"; then ok "$1"; else no "$1（输出里没有 [$2]）"; fi; }
hasnt() { if grep -qF -- "$2" <<<"$OUT"; then no "$1（输出里不该有 [$2]）"; else ok "$1"; fi; }
hasre() { if grep -qE -- "$2" <<<"$OUT"; then ok "$1"; else no "$1（输出里没有 /$2/）"; fi; }

# git 里是 100644。直接 "$SCRIPT" 在 checkout 上退出 126。
# 用 bash 调，不靠可执行位，也不要只在 CI 里 chmod。
run() { OUT=$(bash "$SCRIPT" "$@" 2>&1); RC=$?; }

echo "== T1 默认扫描必须真的读到 drop-in 目录（回归②，端到端） =="
SSHD_ROOT="$FIX/root" run --list-default-files
eq "退出码" "$RC" 0
has "含主配置" "root/sshd_config"
has "含 drop-in 文件" "root/sshd_config.d/01-hardening.conf"
# 端到端断言：drop-in 里那条放宽性赋值，只有扫描器真的读了那个目录才会被抓到。
# 曾经只扫主配置 ⇒ 这里 rc=0、widen=0，本用例直接红。
SSHD_ROOT="$FIX/root" run
eq "默认扫描 rc=1（drop-in 里的放宽被抓到）" "$RC" 1
has "widen=1" "widen=1"
has "SCAN 行里列出了 drop-in 文件（覆盖范围证据）" "01-hardening.conf"

echo "== T2 全局收紧、无 Match 块 ⇒ pass =="
run "$FIX/a-global-only.conf"
eq "rc=0" "$RC" 0
has "widen=0" "widen=0"
has "match_blocks=0" "match_blocks=0"
has "unverifiable_blocks=0" "unverifiable_blocks=0"
has "pass 时也必须打 SCAN 行（覆盖范围证据）" "verdict=pass"

echo "== T3 Match Group 块 ⇒ 强制 review（-C 永远无法复算） =="
run "$FIX/b-match-upper.conf"
eq "rc=1" "$RC" 1
has "widen=1" "widen=1"
has "unverifiable_blocks=1" "unverifiable_blocks=1"
has "标出 BLOCKU" "BLOCKU"
has "给出补完命令 id -Gn" "id -Gn"
# 注意：`getent group <g>` 在补完命令里是**取 GID** 用的，那是对的；错的只有把它当「成员判定」。
# 所以这里断言的是「输出里明说了别拿它当权威」这条字面量，而不是"输出里不出现该命令"
# —— 后者会误伤正确用法，属于断言写错而非代码错。
has "明说 getent group 不能当权威" "别用 getent group"

echo "== T4 全小写写法必须同样命中（回归①） =="
run "$FIX/c-match-lower.conf"
eq "rc=1" "$RC" 1
has "widen=1" "widen=1"

echo "== T5 只含收紧键 + -C 可复算维度 ⇒ pass =="
run "$FIX/d-match-addr-tighten.conf"
eq "rc=0" "$RC" 0
has "widen=0" "widen=0"
has "match_blocks=1" "match_blocks=1"
has "unverifiable_blocks=0" "unverifiable_blocks=0"

echo "== T6 多文件时行号用 FNR 而非 NR（回归②） =="
run "$FIX/e-multi-1.conf" "$FIX/e-multi-2.conf"
has "第 2 个文件的键报 :2" "e-multi-2.conf:2"
hasnt "不得报成全局行号 :8" "e-multi-2.conf:8"
has "第 1 个文件的键报 :6" "e-multi-1.conf:6"

echo "== T7 分类器键集合必须等于 13 项固定清单 =="
run "$FIX/f-all-keys.conf"
eq "rc=1（含 WIDEN 键）" "$RC" 1
has "keys_defined=13" "keys_defined=13"
has "keys_classified=13（13 项全部给出分类结果）" "keys_classified=13"
EXPECTED_KEYS='allowusers denyusers allowgroups denygroups authorizedkeysfile authorizedkeyscommand authorizedkeyscommanduser passwordauthentication permitrootlogin authenticationmethods pubkeyauthentication kbdinteractiveauthentication permitemptypasswords'
got=$(awk '$1=="WIDEN"||$1=="TIGHTEN"||$1=="NEUTRAL"{print $3}' <<<"$OUT" | sort -u | tr '\n' ' ' | sed 's/ $//')
want=$(tr ' ' '\n' <<<"$EXPECTED_KEYS" | sort -u | tr '\n' ' ' | sed 's/ $//')
eq "13 个键名逐个命中（集合相等）" "$got" "$want"

echo "== T8 锁死判定：三键同时 no 才报，两键不报 =="
run "$FIX/g-lockout-3.conf"
has "三键 ⇒ 报疑似锁死" "疑似锁死"
run "$FIX/h-lockout-2.conf"
hasnt "两键 ⇒ 不报" "疑似锁死"
run "$FIX/i-lockout-suppressed.conf"
hasnt "块内 hostbased yes ⇒ 抑制锁死 INFO" "疑似锁死"

echo "== T9 不可读输入 ⇒ rc=2（不是通过，是无法判定） =="
run "$FIX/does-not-exist.conf"
eq "rc=2" "$RC" 2
has "说清「无法判定」而不是「没发现问题」" "无法判定"

echo "== T10 部分文件不可读 ⇒ 至少 review，且警告覆盖不全 =="
run "$FIX/a-global-only.conf" "$FIX/does-not-exist.conf"
eq "rc=1" "$RC" 1
has "警告覆盖范围不完整" "覆盖范围因此不完整"
has "skipped=1" "skipped=1"

echo
echo "-----"
printf 'pass=%d fail=%d\n' "$pass" "$fail"
(( fail == 0 )) || exit 1
