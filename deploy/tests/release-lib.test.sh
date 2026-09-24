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

echo
if (( fail == 0 )); then
  echo "✓ release.sh 纯逻辑单测全部通过"
else
  echo "✗ release.sh 纯逻辑单测有失败项"
fi
exit "$fail"
