#!/usr/bin/env bash
# =============================================================================
# release.sh 的**纯逻辑**单测（零依赖、纯 bash）。
#
# 只测那些"不连服务器、不碰 cmd.exe、不改系统"的函数：env 文件解析、版本号解析、
# usage 行范围防漂移、以及"sourced 时不进主流程"这条前提本身。
# 真机步骤（scp/systemctl/nginx/certbot/mysql 建号…）**不在**这里测——它们无法在 CI 里跑。
#
# 用法：bash deploy/tests/release-lib.test.sh
# 退出码：0 全过 / 1 有失败
#
# 依赖 release.sh 末尾的 `if [[ "${BASH_SOURCE[0]}" == "${0}" ]]` guard：
# 没有它，source 会直接执行 main（打印 usage、甚至 mkdir 日志目录），本测试无法进行。
# =============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/../release.sh"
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
ge() { # ge <名称> <实际> <下限> —— 防空转下限用"≥"语义，避免加一行说明就误红
  if [[ "$2" =~ ^[0-9]+$ ]] && (( $2 >= $3 )); then
    echo "  ok   $1（实测 $2）"
  else
    echo "  FAIL $1: 实际=[$2] 应 ≥[$3]"
    fail=1
  fi
}

echo "== 前提：source release.sh 不应触发主流程 =="
srcout="$TMP/source.out"
# 把 source 的输出重定向到文件：函数仍在当前 shell 定义，但能看到 source 期间打印了什么。
# shellcheck source=/dev/null
source "$SCRIPT" >"$srcout" 2>&1
# 恢复一个适合"跑测试"的 shell 环境：release.sh 顶部开了 set -Eeuo pipefail 并挂了 ERR/EXIT trap，
# 不清掉的话，下面任何一条"故意返回非零"的用例都会被 ERR trap 直接 exit。
set +eu
set +o pipefail
trap - ERR
trap - EXIT

if [[ -s "$srcout" ]]; then
  echo "  FAIL source 期间产生了输出（说明 guard 失效、main 被跑了）："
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

echo "== migration_version：V11__x.sql → 11 =="
eq "V11" "$(migration_version 'V11__migrate_cases_to_translations.sql')" "11"
eq "V8"  "$(migration_version 'V8__x.sql')" "8"
eq "V1"  "$(migration_version 'V1__baseline.sql')" "1"

echo "== env_get：KEY=value 解析（须与 systemd EnvironmentFile 同口径）=="
envfile="$TMP/e.env"
cat >"$envfile" <<'EOF'
# 注释行应被忽略
A=1
B="two words"
C='single quoted'
D = spaced
E=   padded
F=first
F=second
EOF
eq "普通值"        "$(env_get A "$envfile")" "1"
eq "双引号剥离"    "$(env_get B "$envfile")" "two words"
eq "单引号剥离"    "$(env_get C "$envfile")" "single quoted"
eq "等号两侧空格→读不出（与 systemd 一致）" "$(env_get D "$envfile" || echo MISSING)" "MISSING"
eq "值两侧空白被裁剪" "$(env_get E "$envfile")" "padded"
eq "同名键取最后一条" "$(env_get F "$envfile")" "second"
eq "缺失键返回非零" "$(env_get NOPE "$envfile" >/dev/null 2>&1; echo $?)" "1"

echo "== env_require：必填 / 空值 =="
ENV_FILE="$envfile"
eq "有值 → 原样返回" "$(env_require A)" "1"
# die 会 exit，故放在子 shell 里取退出码
eq "缺失 → 退出码 1" "$( (env_require NOPE) >/dev/null 2>&1; echo $?)" "1"
printf 'EMPTY=\n' >"$TMP/empty.env"
ENV_FILE="$TMP/empty.env"
eq "空值 → 退出码 1" "$( (env_require EMPTY) >/dev/null 2>&1; echo $?)" "1"
ENV_FILE="$envfile"   # 还原，避免影响后续

echo "== env_get 对空值仍返回 0（这正是自检曾漏判的根因）=="
# 旧自检写成 `env_get "$k" >/dev/null || missing+=(...)`：env_get 只要求匹配到 "KEY=" 行，
# 对 `KEY=`（空值）照样返回 0 → 空值通过自检，直到更晚的 env_require 才炸。
# 把这条口径钉在这里：以后谁再想"用返回码判必填"，会先看到它。
eq "env_get EMPTY → 返回码 0（空值不是错误）" \
   "$(env_get EMPTY "$TMP/empty.env" >/dev/null 2>&1; echo $?)" "0"

echo "== env_required_problems：缺失 / 空值 / 短密钥 / 危险字符 =="
req="$TMP/req.env"
JWT_OK='0123456789abcdef0123456789abcdef0123456789abcdef'   # 48 字符
write_req() { # write_req <DB_PASSWORD> <JWT_SECRET>
  printf 'DB_USERNAME=klearvoy\nDB_PASSWORD=%s\nOSS_ENDPOINT=oss-cn-guangzhou.aliyuncs.com\nOSS_BUCKET_NAME=pub\nOSS_ACCESS_KEY_ID=id\nOSS_ACCESS_KEY_SECRET=sec\nJWT_SECRET=%s\nCORS_ALLOWED_ORIGINS=https://www.klearvoy.com\n' "$1" "$2" >"$req"
}
ENV_FILE="$req"
write_req 'Str0ng-Passw0rd' "$JWT_OK"
eq "齐备且非空 → 无问题" "$(env_required_problems)" ""
write_req '' "$JWT_OK"
eq "空 DB_PASSWORD → 点名（2026-09-23 真机踩的就是这条）" "$(env_required_problems)" "DB_PASSWORD=空"
# 一次报全：多个空值不该只报第一个（旧实现也是"跑到第 [10] 步一次只炸一个"）
printf 'DB_USERNAME=klearvoy\nDB_PASSWORD=\nOSS_ENDPOINT=oss-cn-guangzhou.aliyuncs.com\nOSS_BUCKET_NAME=\nOSS_ACCESS_KEY_ID=\nOSS_ACCESS_KEY_SECRET=\nJWT_SECRET=\nCORS_ALLOWED_ORIGINS=https://www.klearvoy.com\n' >"$req"
eq "多个空值 → 一次列全" "$(env_required_problems)" \
   "DB_PASSWORD=空 OSS_BUCKET_NAME=空 OSS_ACCESS_KEY_ID=空 OSS_ACCESS_KEY_SECRET=空 JWT_SECRET=空"
printf 'DB_USERNAME=klearvoy\nOSS_ENDPOINT=e\nOSS_BUCKET_NAME=pub\nOSS_ACCESS_KEY_ID=id\nOSS_ACCESS_KEY_SECRET=sec\nJWT_SECRET=%s\nCORS_ALLOWED_ORIGINS=https://x\n' "$JWT_OK" >"$req"
eq "整键缺失也点名" "$(env_required_problems)" "DB_PASSWORD=空"
write_req 'Str0ng-Passw0rd' 'short-secret'
eq "JWT_SECRET 过短 → 点名（12 < 32）" \
   "$(env_required_problems | grep -c 'JWT_SECRET 仅 12 字符')" "1"
write_req 'pa#ss' "$JWT_OK"
eq "DB_PASSWORD 含 # → 点名" "$(env_required_problems | grep -c 'DB_PASSWORD 含')" "1"
write_req "pa'ss" "$JWT_OK"
eq "DB_PASSWORD 含单引号 → 点名" "$(env_required_problems | grep -c 'DB_PASSWORD 含')" "1"
ENV_FILE="$envfile"   # 还原，避免影响后续

echo "== env_has_value：「键存在」≠「值非空」（判"配了没"必须看值）=="
# 同一类判据错在 env_required_problems 上修过一次，但 OSS_PRIVATE_BUCKET_NAME 那处仍写成
# `! env_get KEY >/dev/null` —— 实测空值时 warn 被**静默跳过**，而 release.ps1 的
# `-not $map[...]`（空串为假）是**会**警告的 → 两侧漂移。
hv="$TMP/hv.env"
printf 'PRESENT=value\nEMPTY=\n' >"$hv"
ENV_FILE="$hv"
eq "有值 → 真"     "$(env_has_value PRESENT && echo yes || echo no)" "yes"
eq "空值 → 假（原实现漏的正是这一格）" "$(env_has_value EMPTY && echo yes || echo no)" "no"
eq "整键缺失 → 假" "$(env_has_value NOPE && echo yes || echo no)" "no"
eq "未给键名 → 假（不炸）" "$(env_has_value '' && echo yes || echo no)" "no"
# 接线守卫（白名单式）：判"配了没"不许再用 env_get 的**返回码**——空值也返回 0。
# 断言源码里**不存在** `env_get <大写键名> >/dev/null` 这种形态；多了就说明有人又写回去了。
eq "release.sh 无用返回码判配置的写法" \
   "$(grep -cE 'env_get[[:space:]]+[A-Z_]+[[:space:]]+>/dev/null' "$SCRIPT")" "0"
eq "私有桶那处已改走 env_has_value" \
   "$(grep -c 'env_has_value OSS_PRIVATE_BUCKET_NAME' "$SCRIPT")" "1"
ENV_FILE="$envfile"   # 还原

echo "== backup_before_overwrite：覆盖前留一份（模板头部与《部署手顺》§8.1 都要求先备份）=="
# 线上站点正跑着 /etc/nginx/conf.d/klearvoy.conf，而 init 是**整体替换**它；
# 原先是靠人手敲 `cp … .bak-$(date +%F)`，走脚本这条路时没人敲。把行为钉住。
bakroot="$TMP/bakroot"
BACKUP_DIR="$bakroot"
INIT_TS="20260923_120000"
DRY_RUN=0
mkdir -p "$TMP/srv"
printf 'listen 80;\n' >"$TMP/srv/klearvoy.conf"
backup_before_overwrite "$TMP/srv/klearvoy.conf" >/dev/null 2>&1
eq "有原文件 → 备份件存在" \
   "$([[ -f "$bakroot/init-$INIT_TS/klearvoy.conf" ]] && echo yes || echo no)" "yes"
eq "备份件与原文件逐字节相同" \
   "$(cmp -s "$TMP/srv/klearvoy.conf" "$bakroot/init-$INIT_TS/klearvoy.conf" && echo same || echo diff)" "same"
backup_before_overwrite "$TMP/srv/never-existed.conf" >/dev/null 2>&1
eq "目标不存在 → 静默跳过（首次安装没有原文件）" \
   "$([[ -e "$bakroot/init-$INIT_TS/never-existed.conf" ]] && echo wrote || echo skipped)" "skipped"
# /etc/klearvoy/env 是 600 root:root：备份件若按 umask 落成 644，就等于凭空多一份可读的密钥副本。
# ⚠️ **不能把期望值写死成 600**：本机 Git Bash 挂在 **noacl** 的 NTFS 上，模式位不可表达
#    （实测 `chmod 600` / `700` / `777` 之后 `stat -c %a` **一律报 644**）→ 写死 600 会变成
#    "本机永远红"。故断言**与源文件模式一致**：本机恒真（无判别力），但在 CI 的
#    `ubuntu-latest` 上能抓到"用普通 `cp` 代替 `cp -a`"这个真实退化。
printf 'JWT_SECRET=x\n' >"$TMP/srv/env"; chmod 600 "$TMP/srv/env" 2>/dev/null || true
touch -d '2020-01-02 03:04:05' "$TMP/srv/env"
backup_before_overwrite "$TMP/srv/env" >/dev/null 2>&1
eq "备份件模式与源文件一致（不按 umask 放宽）" \
   "$(stat -c '%a' "$bakroot/init-$INIT_TS/env" 2>/dev/null)" "$(stat -c '%a' "$TMP/srv/env")"
# `cp -a` 保留 mtime，普通 `cp` 会把 mtime 刷成"现在" —— 这条在 noacl 的本机上**仍有判别力**，
# 是"到底用的是 `cp -a` 还是 `cp`"的平台无关证据（实测源 1577905445 → 普通 cp 1790171176）。
eq "备份件保留源 mtime（证明用的是 cp -a 而非 cp）" \
   "$(stat -c '%Y' "$bakroot/init-$INIT_TS/env" 2>/dev/null)" "$(stat -c '%Y' "$TMP/srv/env")"
DRY_RUN=1
printf 'listen 8080;\n' >"$TMP/srv/second.conf"
backup_before_overwrite "$TMP/srv/second.conf" >/dev/null 2>&1
eq "DRY-RUN → 不写盘" \
   "$([[ -e "$bakroot/init-$INIT_TS/second.conf" ]] && echo wrote || echo skipped)" "skipped"
DRY_RUN=0

echo "== is_destructive_ddl：破坏性 DDL 判据（含 MySQL 裸 DROP 写法）=="
# 这道门守的是**不可逆**的数据丢失，两个方向的代价不对称：
#   漏判（该拦没拦）= 真丢数据；误判（不该拦拦了）= 让人习惯性加 --allow-destructive。
# 原先只认 `DROP <关键词>`，而 **MySQL 允许省略 COLUMN**：`ALTER TABLE t DROP c` 会被静默放行。
ddl_yn() { is_destructive_ddl "$1" && echo yes || echo no; }
eq "裸 DROP（MySQL 合法写法，原实现漏判）" "$(ddl_yn 'ALTER TABLE t DROP c;')" "yes"
eq "DROP COLUMN"     "$(ddl_yn 'ALTER TABLE t DROP COLUMN c;')" "yes"
eq "DROP TABLE"      "$(ddl_yn 'DROP TABLE IF EXISTS t;')" "yes"
eq "DROP INDEX"      "$(ddl_yn 'DROP INDEX idx ON t;')" "yes"
eq "TRUNCATE"        "$(ddl_yn 'TRUNCATE TABLE t;')" "yes"
# 大小写不敏感 + 跨行：迁移正文是多行 SQL，DROP 常在行首
eq "小写 + 多行缩进" "$(ddl_yn $'ALTER TABLE t\n  drop c;')" "yes"
# 反向：DROP 必须是**独立记号**，否则 `backdrop` / `drop_date` 这类标识符会误报
eq "ADD COLUMN backdrop → 不报"  "$(ddl_yn 'ALTER TABLE t ADD COLUMN backdrop VARCHAR(10);')" "no"
eq "drop_date 列名 → 不报"       "$(ddl_yn 'ALTER TABLE t ADD COLUMN drop_date DATE;')" "no"
eq "普通建表 → 不报"             "$(ddl_yn 'CREATE TABLE t (id INT);')" "no"
# 旧判据漏掉的**第二类**写法：`DROP FOREIGN KEY` 同样不含 COLUMN/TABLE/INDEX/DATABASE/CONSTRAINT
eq "DROP FOREIGN KEY（旧判据同样漏判）" "$(ddl_yn 'ALTER TABLE t DROP FOREIGN KEY fk;')" "yes"
# 有意保留的**已知误报**——钉住它们，是为了让"放宽/收窄判据"这个决定必须同时改这里，
# 而不是某天被人悄悄收窄、把上面那条裸 DROP 的洞重新打开。
# ① `DROP DEFAULT` 删的是默认值、不丢数据；② 字符串字面量里的 drop（判据不解析引号）。
eq "已知误报（有意保留）：DROP DEFAULT"      "$(ddl_yn 'ALTER TABLE t ALTER COLUMN c DROP DEFAULT;')" "yes"
eq "已知误报（有意保留）：字面量里的 drop"   "$(ddl_yn "SELECT 'drop down menu';")" "yes"
# 防空转下限：正向控制项必须**全部**命中——否则"恒返回 no"的实现也能全绿。
pos_hit=0
for s in 'ALTER TABLE t DROP c;' 'ALTER TABLE t DROP COLUMN c;' 'DROP TABLE t;' \
         'TRUNCATE TABLE t;' 'DROP INDEX i ON t;' 'ALTER TABLE t DROP FOREIGN KEY fk;'; do
  is_destructive_ddl "$s" && pos_hit=$((pos_hit + 1))
done
eq "正向控制项命中数（防空转下限）" "$pos_hit" "6"

# 接线守卫：判据抽成常量后，若函数体里又冒出一个本地正则，就是"改了 A 忘了 B"——
# 常量再对也不生效。这里钉住"函数体真的调用 is_destructive_ddl"，且旧本地变量没复活。
eq "release.sh 无残留 hard_re" "$(grep -c 'hard_re' "$SCRIPT")" "0"
eq "check_pending_migrations 内调用 is_destructive_ddl 的次数" \
   "$(sed -n '/^check_pending_migrations()/,/^}/p' "$SCRIPT" | grep -c 'is_destructive_ddl')" "2"

echo "== usage 行范围防漂移 =="
# usage() 里写死 `sed -n '2,47p'`：头部注释块一旦加/删行，--help 就会被截断或带上噪声。
# 这里从**源码**里解析出那个行范围，再与"真实头部注释块末端"比对——比硬编码内容更耐改词。
set_line="$(grep -n '^set -Eeuo pipefail' "$SCRIPT" | head -1 | cut -d: -f1)"
if [[ -z "$set_line" ]]; then
  echo "  FAIL 找不到 'set -Eeuo pipefail' 行——头部结构变了，本测试需同步"
  fail=1
else
  banner_line=$((set_line - 1))   # 闭合的 `# =====` 横幅
  content_end=$((set_line - 2))   # 最后一行有内容的注释
  range_end="$(sed -n '/^usage()/,/^}/p' "$SCRIPT" \
      | grep -oE "sed -n '[0-9]+,[0-9]+p'" | head -1 \
      | grep -oE ',[0-9]+p' | tr -dc '0-9')"
  eq "usage 范围末端 == 头部注释块末端" "${range_end:-<未解析到>}" "$content_end"
  eq "头部末行是闭合横幅" "$(sed -n "${banner_line}p" "$SCRIPT" | grep -cE '^# =+$')" "1"
  usage_lines="$(usage | grep -c .)"
  if (( usage_lines >= 20 )); then
    echo "  ok   usage 输出 ${usage_lines} 行（非空、未截断）"
  else
    echo "  FAIL usage 输出只有 ${usage_lines} 行，疑似被截断"
    fail=1
  fi
fi

# =============================================================================
# cmd_plan 的返回码契约（OP-109）
# =============================================================================
# 2026-09-24 真机：`./deploy/release.ps1 plan` 判定出破坏性迁移后，远端打出
#   [ERROR] 脚本在 /opt/klearvoy/release.sh:1241 处失败（exit=1）
# —— 那是 cmd_plan 把 check_pending_migrations 的"设计性 return 1"原样冒泡，
#    经 set -e 触发 on_err 打出的通用失败文案（1241 是 main 的 case 臂行号）。
# 契约：cmd_plan 的退出码只表示"预检本身跑没跑完"；结论只由 PLAN_VERDICT 表达。
#
# 行为化而不是源码 grep：桩掉 check_pending_migrations，直接调真 cmd_plan 看它的返回码。
# ⚠️ 本段覆盖 die / check_pending_migrations，必须留在文件最后。
echo
echo "== cmd_plan 的返回码契约（结论不借退出码表达）=="

# 真 die 会 exit，测不到后面的返回码；换成"记一笔并返回 1"的桩。
die() { echo "DIED: $*" >&2; return 1; }
ENV_FILE="$TMP/plan-env.fake"; STAGED_JAR="$TMP/plan-jar.fake"
: >"$ENV_FILE"; : >"$STAGED_JAR"

STUB_RC=0; STUB_PENDING=0; STUB_HARD=0
check_pending_migrations() { # 桩：只回填三个 LAST_* 并按 STUB_RC 返回
  LAST_PENDING_COUNT="$STUB_PENDING"
  LAST_HARD_COUNT="$STUB_HARD"
  LAST_FRESH_DB=0
  return "$STUB_RC"
}
plan_rc() { # 跑一次真 cmd_plan，输出落 $TMP/plan.out，回显退出码
  local rc=0
  cmd_plan >"$TMP/plan.out" 2>&1 || rc=$?
  printf '%s' "$rc"
}

# ① 破坏性结论（设计性 return 1）绝不能再变成 cmd_plan 的退出码
STUB_RC=1; STUB_PENDING=11; STUB_HARD=4
eq "破坏性结论（桩 return 1）→ cmd_plan 返回 0" "$(plan_rc)" "0"
eq "仍打印 4 条 PLAN_*（防空转下限）" "$(grep -c '^PLAN_' "$TMP/plan.out")" "4"
eq "PLAN_VERDICT=destructive（结论由变量表达）" \
   "$(grep '^PLAN_VERDICT=' "$TMP/plan.out")" "PLAN_VERDICT=destructive"
eq "PLAN_HARD=4" "$(grep '^PLAN_HARD=' "$TMP/plan.out")" "PLAN_HARD=4"
eq "PLAN_FRESH_DB=0" "$(grep '^PLAN_FRESH_DB=' "$TMP/plan.out")" "PLAN_FRESH_DB=0"

# ② 正常路径
STUB_RC=0; STUB_PENDING=0; STUB_HARD=0
eq "无待跑迁移 → cmd_plan 返回 0" "$(plan_rc)" "0"
eq "PLAN_VERDICT=ok" "$(grep '^PLAN_VERDICT=' "$TMP/plan.out")" "PLAN_VERDICT=ok"

# ③ 反向：非设计内的非零码必须照旧冒泡（证明不是"一律吞掉"）
STUB_RC=2; STUB_PENDING=0; STUB_HARD=0
eq "非设计内的非零码（2）照旧冒泡（不吞真故障）" "$(plan_rc)" "2"

# ④ 耦合守卫（结构断言）：cmd_deploy 的 `|| die` 靠 check_pending_migrations 的非零码兜住
#    破坏性迁移。这条防的是"下一轮有人把函数改成恒 return 0 来消灭那行 ERROR"。
eq "check_pending_migrations 仍有 2 处 return 1（真·破坏性 + fail-closed）" \
   "$(sed -n '/^check_pending_migrations()/,/^}/p' "$SCRIPT" | grep -c 'return 1')" "2"
eq "cmd_deploy 仍靠它的非零码拒绝" \
   "$(sed -n '/^cmd_deploy()/,/^}/p' "$SCRIPT" \
      | grep -cE 'check_pending_migrations.*\|\|[[:space:]]*die')" "1"

# =============================================================================
# db_backup 的"备份可信"验收（2026-09-24 真机事故）
# =============================================================================
# 真机 [3] 备份数据库（强制）那一步打出：
#   mysqldump: Error: 'Access denied; you need (at least one of) the PROCESS
#   privilege(s) for this operation' when trying to dump tablespaces
# 然后脚本**继续**走了 [4] 换 jar —— 因为原来的唯一判据是"文件 > 1024 字节"。
# 那是个**良性警告**（数据段照导，只少 tablespaces 段），但它证明了：
# 只看文件大小无法区分"导完了"与"导了一半"；而本次正好带 4 个 DROP COLUMN，
# 备份是唯一退路。所以判据升级为：退出码 + 收尾标记 '-- Dump completed'。
echo
echo "== db_backup 的备份可信验收 =="

# 桩掉外部依赖：env 读取、run、log/warn/err、以及 mysqldump/gzip/gunzip
env_require() { printf '%s' "u"; }
env_get() { printf '%s' "p"; }
run() { "$@"; }
log() { :; }
warn() { echo "WARN: $*" >&2; }
BACKUP_DIR="$TMP/backup"; DEPLOY_TS="20260924_000000"; DRY_RUN=0
mkdir -p "$BACKUP_DIR"

# 造一个假的 mysqldump：按 FAKE_DUMP_KIND 决定行为
#   完整  → 输出正常 dump 文本（末行带 -- Dump completed），rc=0
#   半截  → 输出一段很大的内容但没有收尾标记，rc=0（模拟"大到骗过 size 判据"）
#   报错  → stderr 打一句**非** tablespaces 的错，rc=1
#   表空间 → stderr 只打 tablespaces 警告，rc=0，正文完整
# ⚠️ 固件必须用**不可压缩**的内容（随机字节）。第一版用 `head -c 3000 /dev/zero | tr`，
#    3000 个相同字节被 gzip 压成 38 字节 → 撞上代码里的 `size < 1024` 判据，
#    于是"完整"用例假失败、"半截"用例走错了分支。**这是固件的错，不是代码的错。**
_fake_dump_pad() { head -c 8192 /dev/urandom | base64; }
mysqldump() {
  case "${FAKE_DUMP_KIND:-完整}" in
    完整) _fake_dump_pad; printf -- '\n-- Dump completed on 2026-09-24\n' ;;
    半截) _fake_dump_pad ;;
    报错) _fake_dump_pad; printf 'mysqldump: Got error: 1045: Access denied for user\n' >&2; return 1 ;;
    表空间) _fake_dump_pad; printf -- '\n-- Dump completed on 2026-09-24\n'
            printf "mysqldump: Error: 'Access denied; you need (at least one of) the PROCESS privilege(s) for this operation' when trying to dump tablespaces\n" >&2 ;;
  esac
}

backup_rc() { local rc=0; db_backup >"$TMP/backup.out" 2>"$TMP/backup.err" || rc=$?; printf '%s' "$rc"; }
backup_file() { ls -1 "$BACKUP_DIR"/pre_change_*.sql.gz 2>/dev/null | tail -1; }
reset_backup() { rm -f "$BACKUP_DIR"/pre_change_*.sql.gz "$TMP/backup.err" "$TMP/backup.out"; }

# ① 完整备份：rc=0
reset_backup; FAKE_DUMP_KIND=完整
eq "完整 dump → db_backup 返回 0" "$(backup_rc)" "0"
eq "完整 dump → 打过收尾标记（gzip 里能解出 -- Dump completed）" \
   "$(gunzip -c "$(backup_file)" 2>/dev/null | grep -c -- '-- Dump completed')" "1"

# ② 半截备份（大到骗过旧的 size 判据，但没收尾标记）→ 必须失败
#    ⚠️ 这条是"防空转"：删掉收尾标记校验后它一定会红。
reset_backup; FAKE_DUMP_KIND=半截
eq "半截 dump（大、无收尾标记）→ 必须返回非 0" "$(backup_rc)" "1"
eq "  且错因指向收尾标记（不是误报成 size 太小）" \
   "$(grep -c '收尾标记' "$TMP/backup.err")" "1"
# 顺带钉住"旧判据确实会被它骗过"：文件比 1024 字节大得多
big="$(stat -c '%s' "$(backup_file)" 2>/dev/null || echo 0)"
if (( big > 1024 )); then echo "  ok   半截文件 ${big} 字节 > 1024（证明旧的 size 判据拦不住它）"
else echo "  FAIL 半截文件只有 ${big} 字节，用例没构造出「比 1024 大」的语义"; fail=1; fi

# ③ mysqldump 真报错（非 tablespaces）→ 必须失败，且错因要可见
reset_backup; FAKE_DUMP_KIND=报错
eq "mysqldump 报错（非 tablespaces）→ 必须返回非 0" "$(backup_rc)" "1"
if grep -q 'mysqldump' "$TMP/backup.err"; then echo "  ok   错因透传到输出（不再是静默继续）"
else echo "  FAIL 错因未透传：$(cat "$TMP/backup.err")"; fail=1; fi

# ④ tablespaces 权限警告是**良性**（本项目表全 InnoDB）→ 仍应成功
#    ⚠️ 这条防"矫枉过正"：把已知良性警告也当成失败会让上线彻底卡死。
reset_backup; FAKE_DUMP_KIND=表空间
eq "tablespaces 权限警告 → 仍返回 0（已知良性，不拦）" "$(backup_rc)" "0"
eq "  但仍给出 WARN（让它可见，而不是静默）" \
   "$(grep -c 'PROCESS 权限' "$TMP/backup.err")" "1"

# ⑤ 结构断言：备份失败必须**中止上线**，不能退化成 warn
#    （本次事故的要害正是"备份报了错却继续换 jar"）
eq "cmd_deploy 里备份失败 → die（不是 warn）" \
   "$(sed -n '/^cmd_deploy()/,/^}/p' "$SCRIPT" \
      | grep -cE 'db_backup[[:space:]]*>/dev/null[[:space:]]*\|\|[[:space:]]*die')" "1"
eq "db_backup 判了 mysqldump 退出码（PIPESTATUS 赋值，不是只在注释里提）" \
   "$(sed -n '/^db_backup()/,/^}/p' "$SCRIPT" | grep -cE '^[[:space:]]*rc="\$\{PIPESTATUS\[0\]\}"')" "1"

# =============================================================================
# ensure_runtime_dirs：服务用户必须能写运行期日志目录（2026-09-24 真机事故）
# =============================================================================
# 真机 [5] 健康门禁超时的真因：systemd 的 WorkingDirectory=/opt/klearvoy +
# application.yml 的 logging.file.path=logs（相对路径 ⇒ /opt/klearvoy/logs），
# 而 logs/ 的属主是 root ⇒ Logback 初始化就 FileNotFoundException(Permission denied)
# ⇒ 后端秒退 ⇒ 门禁等满 150s ⇒ **回滚也起不来**（回滚只换 jar，不碰 logs/）。
echo
echo "== ensure_runtime_dirs 与「回滚同口径」 =="

eq "ensure_runtime_dirs 存在" \
   "$(grep -c '^ensure_runtime_dirs()' "$SCRIPT")" "1"
eq "deploy_backend 在换 jar **之前**调它（且失败即 die）" \
   "$(sed -n '/^deploy_backend()/,/^}/p' "$SCRIPT" \
      | grep -cE 'ensure_runtime_dirs[[:space:]]*\|\|[[:space:]]*die')" "1"
eq "rollback_backend 也调它（回滚必须与部署同口径）" \
   "$(sed -n '/^rollback_backend()/,/^}/p' "$SCRIPT" \
      | grep -c 'ensure_runtime_dirs')" "1"
# 判据必须落到"实际写一个文件"，不能只看目录属主（ACL / 挂载选项也算数）
eq "写权限判据是实际 touch（不是只看属主）" \
   "$(sed -n '/^ensure_runtime_dirs()/,/^}/p' "$SCRIPT" | grep -c 'touch "\$probe"')" "1"
# 失败路径要给出可执行的修法，别让操作者自己猜
eq "失败提示含 chown 修法" \
   "$(sed -n '/^ensure_runtime_dirs()/,/^}/p' "$SCRIPT" | grep -c 'chown -R')" "1"
# 诊断：门禁失败时要把 Logback 权限错翻译成人话
eq "diagnose_backend_log 认得 Logback 权限错" \
   "$(sed -n '/^diagnose_backend_log()/,/^}/p' "$SCRIPT" \
      | grep -c 'Logback configuration error detected')" "1"

# ── 核验段：表数**只报数、不硬编码期望值**（2026-09-24）────────────────────────
# 起因：脚本原写「期望 17 = 16 业务表 + 1 记账表」，但现网实测恒为 16 —— 因为 V1 是
# baseline（已有库不执行），其中 product_images 又无 JPA 实体映射，现网从来就没有它。
# 于是**每次上线都打印一行像异常、实际正常的 "16（期望 17）"**。
#
# ⚠️ 源码级断言必须**先剥注释**：本段的注释里为了解释来龙去脉，**故意**提到了
#    "期望 17" 与 "张业务表 + 1 张记账表" 这两个被禁的串。不剥注释就会把注释算成命中，
#    假失败（这正是"会误报的守卫迟早被关掉"那条坑）。
#    剥法：只保留 `log ` / `warn ` / `printf ` 开头的行（本段真正会打印的语句）。
_verify_section_code() {
  sed -n '/核验：Flyway 记录与表数/,/核验：公开接口冒烟/p' "$SCRIPT" \
    | grep -E '^[[:space:]]*(log|warn|err|printf|tables=|biz=|applied=)' \
    || true
}
eq "核验段不再硬编码『期望 17』这类会腐烂的期望值" \
   "$(_verify_section_code | grep -c '期望 17')" "0"
eq "核验段不再硬编码『16 业务表』" \
   "$(_verify_section_code | grep -c '16 业务表')" "0"
# 业务表数必须**排除**记账表，否则又和合计混在一起（判据与 db_schema_state 同口径）
eq "业务表数查询排除 flyway_schema_history（与 db_schema_state 同口径）" \
   "$(_verify_section_code | grep -c "table_name <> 'flyway_schema_history'")" "1"
# 仍要打印两条数（业务表 / 合计），别把信息删了
eq "核验段仍报业务表数与合计" \
   "$(_verify_section_code | grep -c '张业务表 + 1 张记账表')" "1"
# 防空转下限：剥注释后的代码行数不能塌成 0，否则上面几条断言会全绿但什么都没查。
# 用"下限"语义（≥3 行 log）而不是精确相等 —— 后续往这段加/减一行说明不该误红。
# 实测当前 4 行（1 行已应用版本 + 1 行表数 + 2 行口径说明）。
ge "剥离注释后该段仍有代码（防空转下限）" \
   "$(_verify_section_code | grep -c '^[[:space:]]*log ')" "3"
# 节级 fail-closed 探针不能被顺手改掉（它的口径是"判态"，与核验段的"只报数"不同）
eq "db_schema_state 仍排除记账表（fail-closed 探针不受本次改动影响）" \
   "$(sed -n '/^db_schema_state()/,/^}/p' "$SCRIPT" \
      | grep -c "table_name <> 'flyway_schema_history'")" "1"

# 表数差 1 张的成因**不能默认读者知道**（线上 15+1=16、本地 16+1=17，差在已废弃的 product_images），
# 所以输出必须点明"这是当次实测值、线上实测为 15+1=16、跨机可能差 1 张"，
# 否则读者会把本地的 17 当成线上应有的值去对账
# （2026-09-24 线上实测回填：15 业务表 + 1 记账 = 16，无 product_images；本地为 16+1=17）
eq "核验段点明该表数是『当次实测』的（跨机可能差 1 张）" \
   "$(_verify_section_code | grep -c "当次实测")" "1"
# 并且必须给出线上实测值与差 1 张的来源（已废弃的 product_images）——否则读者无从判断本机数值是否正常
eq "核验段给出『线上实测为 15+1=16』这个锚点" \
   "$(_verify_section_code | grep -c "线上实测为 15+1=16")" "1"
eq "核验段提示已废弃的 product_images 是差 1 张的来源" \
   "$(_verify_section_code | grep -c 'product_images')" "1"

echo
if (( fail == 0 )); then
  echo "✓ release.sh 纯逻辑单测全部通过"
else
  echo "✗ release.sh 纯逻辑单测有失败项"
fi
exit "$fail"
