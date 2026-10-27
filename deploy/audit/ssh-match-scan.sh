#!/usr/bin/env bash
# 只读审计：静态扫 sshd 配置里的 Match 块与认证键。
#
# 为什么需要它：`sshd -T -C` 的 -C 只接受 addr/user/host/laddr/lport/rdomain（+ invalid-user），
# **没有 group=** ⇒ `Match Group` 块对任何 -C 调用都不可见。而 `ubuntu` 恰在 sudo 组里，
# `Match Group sudo` + `AllowUsers ubuntu` 正是唯一能绕过全部动态检查的组合。
# 动态矩阵抓不到的，只能静态扫。
#
# 本脚本**不改任何文件、不重启任何服务、不读私钥**，可以在生产上直接跑。
#
# 退出码是三段式，别当二值用：
#   0 = 扫完且未见放宽性赋值、也没有无法复算的 Match 块
#   1 = **没查完 / 需人工判定**（有 WIDEN、有 BLOCKU 块、或部分文件不可读）
#   2 = 工具或输入故障（awk 缺失、无任何可读配置）⇒ **不是通过，是无法判定**
#
# 用法：
#   ssh-match-scan.sh                       # 扫默认集合（主配置 + sshd_config.d/*.conf）
#   ssh-match-scan.sh FILE...               # 扫指定文件（测试与临时核对用）
#   ssh-match-scan.sh --list-default-files  # 只打印默认扫描集合，供单测断言
set -uo pipefail

HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
AWK_SCRIPT="$HERE/ssh-match-scan.awk"

# 分类器的固定键清单大小。这里**故意写死**并与 awk 的 NKEYS 交叉校验：
# 两边任何一边被改坏，本脚本直接以 2 退出，而不是安静地少分类几个键。
NKEYS_EXPECTED=13

die() { echo "ERROR: $*" >&2; exit 2; }

command -v awk >/dev/null 2>&1 || die "找不到 awk"
[[ -r "$AWK_SCRIPT" ]] || die "找不到 $AWK_SCRIPT"

# 默认扫描根目录。允许覆盖**只为可测**：本机（Windows）没有 /etc/ssh，
# 不给覆盖就只能断言"源码里写了 sshd_config.d"，而那种源码 grep 式断言在注释里
# 出现关键词就会假绿。给了覆盖，单测能真的把 drop-in 目录喂进去跑一遍。
SSHD_ROOT=${SSHD_ROOT:-/etc/ssh}

default_files() {
  printf '%s\n' "$SSHD_ROOT/sshd_config"
  local d="$SSHD_ROOT/sshd_config.d" f
  if [[ -d $d ]]; then
    # 不用 nullglob：空目录时 `"$d"/*.conf` 会原样展开成一个不存在的路径，
    # 由下面的 -e 判掉即可，比开 nullglob 更好读（也不会影响调用方 shell 选项）。
    for f in "$d"/*.conf; do
      [[ -e $f ]] && printf '%s\n' "$f"
    done
  fi
}

case "${1:-}" in
  -h|--help)
    sed -n '2,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  --list-default-files)
    default_files
    exit 0
    ;;
esac

FILES=()
if [[ $# -gt 0 ]]; then
  FILES=("$@")
else
  while IFS= read -r line; do FILES+=("$line"); done < <(default_files)
fi

EXISTING=()
SKIPPED=()
for f in "${FILES[@]}"; do
  if [[ -r $f ]]; then EXISTING+=("$f"); else SKIPPED+=("$f"); fi
done

[[ ${#EXISTING[@]} -gt 0 ]] || die "没有可读的 sshd 配置文件（试过：${FILES[*]:-<空>}）—— 不是通过，是无法判定"

OUT=$(awk -f "$AWK_SCRIPT" "${EXISTING[@]}") || die "awk 执行失败"
[[ -n $OUT ]] || die "awk 无输出 —— 不是「没发现问题」，是扫描没跑成"
printf '%s\n' "$OUT"

# TALLY 行是机器可读的汇总，格式固定为 `TALLY k=v k=v ...`
tally=$(grep '^TALLY ' <<<"$OUT" || true)
[[ -n $tally ]] || die "缺少 TALLY 行 —— 报告不完整，不能当判据"
read -r _ f_mb f_hits f_kd f_kc f_widen <<<"$tally"
mb=${f_mb#match_blocks=}
hits=${f_hits#auth_hits=}
kd=${f_kd#keys_defined=}
kc=${f_kc#keys_classified=}
wn=${f_widen#widen=}

# 校验的是 keys_defined（分类器清单大小，常量），不是 keys_classified（随配置变）。
[[ $kd == "$NKEYS_EXPECTED" ]] \
  || die "分类器定义 $kd 个键，期望 $NKEYS_EXPECTED —— 分类器被改坏了，本次结果不可信"

# BLOCKU = 有效值无法用 -C 复算的 Match 块（含 Match Group）。这类块**永远只能人工判定**。
ublocks=$(grep -c '^BLOCKU ' <<<"$OUT" || true)
ublocks=${ublocks:-0}

rc=0
(( wn > 0 )) && rc=1
(( ublocks > 0 )) && rc=1
(( ${#SKIPPED[@]} > 0 )) && rc=1

if (( ${#SKIPPED[@]} > 0 )); then
  echo "WARN: 下列路径不可读、已跳过 —— 覆盖范围因此不完整，不得据此判「未发现」：" >&2
  printf '       %s\n' "${SKIPPED[@]}" >&2
fi

# 覆盖范围证据：即使判定通过也要打这一行，否则「无输出」无法区分「没发现问题」和「没扫」。
verdict=$([[ $rc -eq 0 ]] && echo pass || echo review)
printf 'SCAN files=%s match_blocks=%s auth_hits=%s keys_classified=%s widen=%s unverifiable_blocks=%s skipped=%s verdict=%s\n' \
  "$(IFS=,; printf '%s' "${EXISTING[*]}")" "$mb" "$hits" "$kc" "$wn" "$ublocks" "${#SKIPPED[@]}" "$verdict"

if (( rc == 0 )); then
  echo "✅ 未见放宽性赋值，也没有无法用 -C 复算的 Match 块"
else
  echo "⚠️  需人工判定（不是「有问题」）：$wn 处放宽性赋值 / $ublocks 个无法复算的 Match 块 / ${#SKIPPED[@]} 个未读文件"
  echo "    逐条判定方法见《部署手顺》§9.3.7"
fi
exit "$rc"
