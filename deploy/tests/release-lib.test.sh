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

# ── 源码扫描取值器 fn_code（2026-09-25 统一收敛）─────────────────────────────
# ⚠️ **凡是"数某函数里出现了几次某某"、"取某函数里某个真实命令的样子"，一律用 fn_code**。
#   理由（这条坑本项目已踩过两次）：函数体里的注释为了讲清来龙去脉，**故意**会提到
#   被数的串（例：OP-111 的注释里写着"不影响 return 1 契约"、OP-112 的注释里写着
#   "不是 warn"）。裸扫 `sed -n '/^fn()/,/^}/p' | grep` 会把注释一起数上、**假红**；
#   而"会误报的守卫迟早被关掉"。
#   ⇒ 收敛成一个函数，剥掉整行注释后再取。**别再各写一遍内联 `sed 's/^[[:space:]]*#.*$//'`**
#     （15 处分散写就漏了 11 处，正是本次修复的由来）。
#   ⚠️ 别往 release.sh 里写"行内注释 + 代码同一行"来绕：剥法只抹整行注释，
#     `cmd || die   # 说明` 这种行内注释不会被抹，其上若含被数串仍会假红
#     （现行 release.sh 无此类写法；真要加行内注释，注释里别写被数的关键字）。
fn_code() { # fn_code <函数名> —— 取该函数体后**抹掉整行注释**（计数场景的正确取值器）
  sed -n "/^${1}()/,/^}/p" "$SCRIPT" | sed 's/^[[:space:]]*#.*$//'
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

echo "== env_bucket_alias_problem：公共读桶与私有桶配成同一个（部署期拦截）=="
# 2026-10-04 真机：公共读桶与私有桶被填成同一个（都写 klearvoy）。两条后果都**不在部署期显形**：
#   ① 敏感文档被放行、**静默**落进公共读桶；② 为满足该桶的 private ACL 把 klearvoy 设成 private
#   → 全站产品图 403。这里把「两桶同名」的判据钉住：同桶必须报，不同桶 / 单桶缺失一律不报。
# ⚠️ 大小写不敏感是**故意**的：OSS 桶名只允许小写 ⇒ `Klearvoy`/`klearvoy` 必是同桶，用 `==`
#   会漏掉这个真实场景（第 3 条用例正是钉它；实现退化成 `${pub} == ${priv}` 时只有它会红）。
# 断言用 `grep -c '同一个桶'` 命中数、不断言整句文案——否则改一个词就假红，守卫迟早被关掉。
aliasfile="$TMP/alias.env"
write_alias() { # write_alias <公共桶> <私有桶> —— 只写这两个键，其余与判据无关
  printf 'OSS_BUCKET_NAME=%s\nOSS_PRIVATE_BUCKET_NAME=%s\n' "$1" "$2" >"$aliasfile"
}
alias_of() { env_bucket_alias_problem "$ENV_FILE"; }
ENV_FILE="$aliasfile"
# ① 同名 → 报
write_alias pub pub
eq "两桶同名 → 报" "$(alias_of | grep -c '同一个桶')" "1"
# ② 不同名 → 输出为空
write_alias pub pub-other
eq "两桶不同名 → 不报" "$(alias_of)" ""
# ③ 仅大小写不同 → 报（同桶；这条是大小写不敏感的实现守卫）
write_alias klearvoy Klearvoy
eq "仅大小写不同 → 报（同桶）" "$(alias_of | grep -c '同一个桶')" "1"
# ④ 私有桶为空 → 不报（缺私有桶由 cmd_init 的 WARN 覆盖，这里不重复报）
write_alias pub ''
eq "私有桶为空 → 不报（由缺私有桶 WARN 覆盖）" "$(alias_of)" ""
# ⑤ 公共桶为空 → 不报（由 env_required_problems 必填自检覆盖）
write_alias '' pub
eq "公共桶为空 → 不报（由必填自检覆盖）" "$(alias_of)" ""
# 防空转下限：函数体里必须**真的**有取值——否则"输出为空"的期望可以靠"函数根本不存在 / 空壳"满足。
# 用 ge（≥）不用 eq：多一处取值不该误红。fn_code 剥整行注释，避免注释里的 env_get 被数上。
ge "env_bucket_alias_problem 内含 env_get 调用（防空转下限）" \
   "$(fn_code env_bucket_alias_problem | grep -c 'env_get')" 2
# 接线守卫：判据抽成纯函数后，cmd_init 必须**真的**调用它，且用 die 而**不是** warn。
# 否则"改了判据忘了接"或"误降级成 warn"时，两桶同名仍会照常上线——正是本判据要拦的场景。
# 变异验红：把 cmd_init 里的 `die "$alias_problem"` 改成 `warn`，本行必须红。
eq "cmd_init 用 die（不是 warn）拦截两桶同名" \
   "$(fn_code cmd_init | grep -c 'die "\$alias_problem"')" "1"
# 接线守卫（cmd_deploy 侧）：同一判据必须**也**接在 deploy 的前置检查里——只接 init 等于没拦
# 最常走的日常更新（init 一台机器一般只跑一次）。用 ge（≥1）钉"接了"，将来多引用一次不该误红。
ge "cmd_deploy 接入了 env_bucket_alias_problem" \
   "$(fn_code cmd_deploy | grep -c 'env_bucket_alias_problem')" 1
# 且必须用 die 而非 warn（与 init 同款）。变异验红：把 deploy 里的 die 改成 warn，本行必须红；
# 删掉那三行调用，本行与上一条必须同时红。
eq "cmd_deploy 用 die（不是 warn）拦截两桶同名" \
   "$(fn_code cmd_deploy | grep -c 'die "\$alias_problem"')" "1"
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
eq "check_pending_migrations 内调用 is_destructive_migration 的次数" \
   "$(fn_code check_pending_migrations | grep -c 'is_destructive_migration')" "2"

echo "== is_destructive_dml：删数据判据（含 ON DELETE 排除）=="
# 这道门守的是「不可逆地删行」：V21 用 DELETE 删了 15 条历史测试产品，而旧判据只认 DDL ⇒ 被放行。
# 反向排除最关键：`ON DELETE CASCADE|SET NULL` 是**外键声明**、本身不删数据；
# 不排除会让 V1/V7/V13/V14 全被判成「会删数据」，安全门被训练成形式。
dml_yn() { is_destructive_dml "$1" && echo yes || echo no; }
# 正向：两种 DELETE 形态（`DELETE FROM t` 与 MySQL 多表写法 `DELETE p FROM t p`）
eq "DELETE FROM t"                     "$(dml_yn 'DELETE FROM t WHERE x=1;')" "yes"
eq "MySQL 多表写法 DELETE p FROM t p"  "$(dml_yn 'DELETE p FROM products p WHERE p.id IN (1);')" "yes"
eq "小写 + 多行缩进"                   "$(dml_yn $'delete from t\n   where x=1;')" "yes"
# 反向：外键子句与其它 DML/DDL 一律不报
eq "ON DELETE CASCADE → 不报"           "$(dml_yn 'FOREIGN KEY (a) REFERENCES b(id) ON DELETE CASCADE')" "no"
eq "ON DELETE SET NULL → 不报"          "$(dml_yn 'FOREIGN KEY (a) REFERENCES b(id) ON DELETE SET NULL')" "no"
eq "ALTER ADD COLUMN deleted_at → 不报" "$(dml_yn 'ALTER TABLE t ADD COLUMN deleted_at DATETIME;')" "no"
eq "is_deleted 列名 → 不报"             "$(dml_yn 'ALTER TABLE t ADD COLUMN is_deleted TINYINT;')" "no"
eq "INSERT → 不报"                      "$(dml_yn 'INSERT INTO t VALUES (1);')" "no"
eq "CREATE TABLE → 不报"                "$(dml_yn 'CREATE TABLE t (id INT);')" "no"
# 混合（防「按行跳过」的错实现）：同一段正文里既有 `ON DELETE CASCADE` 又有真 `DELETE` → 必须 yes
eq "混合：ON DELETE CASCADE + DELETE FROM → yes" \
   "$(dml_yn $'FOREIGN KEY (a) REFERENCES b(id) ON DELETE CASCADE;\nDELETE FROM t WHERE x=1;')" "yes"
# 同一行同时含 ON DELETE 与 DELETE —— 只有「全局替换」才对，「整行跳过」会误判为 no
eq "混合（同一行）：ON DELETE CASCADE 与 DELETE 同行 → yes" \
   "$(dml_yn 'DELETE FROM t WHERE id IN (1); -- 依赖 ON DELETE CASCADE')" "yes"
# 防空转下限：5 条正向控制项必须**全部**命中，否则「恒返回 no」的实现也能全绿
dml_hit=0
for s in 'DELETE FROM t;' 'DELETE p FROM products p WHERE p.id IN (1);' \
         'delete from t;' $'DELETE FROM a;\nDELETE FROM b;' 'DELETE   FROM t'; do
  is_destructive_dml "$s" && dml_hit=$((dml_hit + 1))
done
eq "正向控制项命中数（防空转下限）" "$dml_hit" "5"
# is_destructive_migration：DDL 或 DML 任一命中即 yes
mig_yn() { is_destructive_migration "$1" && echo yes || echo no; }
eq "合并判据：纯 DDL 正文 → yes" "$(mig_yn 'DROP TABLE t;')" "yes"
eq "合并判据：纯 DML 正文 → yes" "$(mig_yn 'DELETE FROM t;')" "yes"
eq "合并判据：两者皆无 → no"     "$(mig_yn 'CREATE TABLE t (id INT);')" "no"

# 接线守卫：判据换名后，check_pending_migrations 必须真的走合并入口，且删数据数组**既被填、也被报**。
# 只填不报 = 操作者仍然看不到「会删数据」；只报不填 = 报出来的是空名单。
eq "check_pending_migrations 内填充 hard_dml" \
   "$(fn_code check_pending_migrations | grep -c 'hard_dml+=')" "1"
eq "check_pending_migrations 内报告 hard_dml" \
   "$(fn_code check_pending_migrations | grep -c 'hard_dml\[\*\]')" "1"

echo "== usage 行范围防漂移 =="
# usage() 里写死 `sed -n '2,Np'`：头部注释块一旦加/删行，--help 就会被截断或带上噪声。
# 这里从**源码**里解析出那个行范围，再与"真实头部注释块末端"比对——比硬编码内容更耐改词。
# ⚠️ 头部注释块的**末端是 `set -Eeuo pipefail` 上面那行闭合横幅**（`banner_line`），
#    不是它再上面那行（`content_end`）：`usage` 打印的是 2..banner_line，横幅本身就是要打出来的。
set_line="$(grep -n '^set -Eeuo pipefail' "$SCRIPT" | head -1 | cut -d: -f1)"
if [[ -z "$set_line" ]]; then
  echo "  FAIL 找不到 'set -Eeuo pipefail' 行——头部结构变了，本测试需同步"
  fail=1
else
  banner_line=$((set_line - 1))   # 闭合的 `# =====` 横幅
  content_end=$((set_line - 2))   # 最后一行有内容的注释
  range_end="$(fn_code usage \
      | grep -oE "sed -n '[0-9]+,[0-9]+p'" | head -1 \
      | grep -oE ',[0-9]+p' | tr -dc '0-9')"
  eq "usage 范围末端 == 头部注释块末端" "${range_end:-<未解析到>}" "$banner_line"
  eq "头部末行是闭合横幅" "$(sed -n "${banner_line}p" "$SCRIPT" | grep -cE '^# =+$')" "1"
  # 再断言 usage 打出来的**最后一行有内容的注释**就是 banner_line 上面那行 ——
  # 这样既钉住"没截断"，也钉住"没少打最后一条说明"（`usage_lines >= 20` 只能证明没截断）。
  # ⚠️ 比的是**文本**、不是行数：早先写成 `grep -c .`（内容行计数 44）去比 `$content_end`
  #    （行号 52），两个量纲不同，永远不可能相等 —— 这条曾长期假红。
  # ⚠️ 按**位置**取，不用 `tail -1`：usage 在头部注释块之后还会追加子命令清单
  #    （probe 那两行），tail -1 取到的是清单末行而不是头部末条 ⇒ 合并后会假红。
  #    位置换算：usage 从文件第 2 行开始打印，故输出第 N 行 == 文件第 N+1 行。
  eq "usage 末条内容 == 横幅上一行" \
    "$(usage | sed -n "$((content_end - 1))p")" \
    "$(sed -n "${content_end}p" "$SCRIPT" | sed 's/^# \{0,1\}//')"
  usage_lines="$(usage | grep -c .)"
  if (( usage_lines >= 20 )); then
    echo "  ok   usage 输出 ${usage_lines} 行（非空、未截断）"
  else
    echo "  FAIL usage 输出只有 ${usage_lines} 行，疑似被截断"
    fail=1
  fi
fi

# =============================================================================
# 回滚槽位：保留 N 份 + 列表（OP-133）
# =============================================================================
# 架构评审 A-28：`.prev` 与 `.next.bak` 各只有**一份**，连续两次发布就把第一份覆盖掉
# ⇒ "上一版本身也是坏的"时无路可退。新增带时间戳历史副本，按 KEEP_ROLLBACK_SLOTS 份滚动。
#
# ⚠️ 本段最重要的一条是**反例**：模式若写成 `.next.*` 就会命中 `.next.bak`
#    （rollback_frontend 唯一认的那个名字），于是"清理旧副本"变成"删掉回滚退路"。
#    这正是本仓反复踩到的失效模式，故用实测钉死，而不是靠注释提醒。
echo
echo "== 回滚槽位清理与列表 =="

slot_dir="$TMP/slots"
mkdir -p "$slot_dir"
# 造 4 份历史副本 + 1 份 `.next.bak`，mtime 递增（新→旧为 .next.4 / 3 / 2 / 1）
for n in 1 2 3 4; do
  mkdir -p "$slot_dir/.next.$n"
  echo "build $n" >"$slot_dir/.next.$n/BUILD_ID"
  touch -d "2026-10-0${n} 10:00:00" "$slot_dir/.next.$n"
done
mkdir -p "$slot_dir/.next.bak"
echo "last good" >"$slot_dir/.next.bak/BUILD_ID"
touch -d "2026-10-05 09:00:00" "$slot_dir/.next.bak"

KEEP_ROLLBACK_SLOTS=3
# 归位：下面的子 shell 用例改了 DRY_RUN，不影响外层 —— 但显式写一遍，读的人不必回头找。
DRY_RUN=0

# 触发一次清理：留下最新的 3 份（.next.4 / .next.3 / .next.2），删掉 .next.1
prune_rollback_slots "$slot_dir" ".next.[0-9]*" "前端构建产物" >/dev/null 2>&1
eq "保留 KEEP_ROLLBACK_SLOTS 份" "$(ls -1d "$slot_dir"/.next.[0-9]* 2>/dev/null | wc -l)" "3"
eq "最旧一份被清理" "$([[ -d "$slot_dir/.next.1" ]] && echo exists || echo gone)" "gone"
eq "最新一份仍在"   "$([[ -d "$slot_dir/.next.4" ]] && echo exists || echo gone)" "exists"
# ★ 反例：`.next.bak` 必须活下来（用安全模式跑，它本就不该被匹配）
eq "★ .next.bak 未被误删（安全模式）" "$([[ -d "$slot_dir/.next.bak" ]] && echo exists || echo gone)" "exists"
# ★ 反例：故意用坏模式，证明它**会**吃掉 .next.bak —— 这条把"为什么必须写 [0-9]"变成可复现事实。
#   把 .next.bak 的 mtime 调成最旧，坏模式下它会排到队尾被当作"超出的旧副本"删掉。
touch -d "2026-09-01 09:00:00" "$slot_dir/.next.bak"
bad_dir="$TMP/badslots"
cp -a "$slot_dir" "$bad_dir"
prune_rollback_slots "$bad_dir" ".next.*" "前端构建产物" >/dev/null 2>&1
eq "★ 坏模式 .next.* 会误删 .next.bak（反例成立）" \
  "$([[ -d "$bad_dir/.next.bak" ]] && echo exists || echo gone)" "gone"

# 边界：目录不存在 / 无匹配 都必须静默 return 0（首次部署本来就没有历史副本）
prune_rollback_slots "$TMP/does-not-exist" ".next.[0-9]*" "前端构建产物" >/dev/null 2>&1
eq "目录不存在时返回 0" "$?" "0"
mkdir -p "$TMP/emptyslots"
prune_rollback_slots "$TMP/emptyslots" ".next.[0-9]*" "前端构建产物" >/dev/null 2>&1
eq "无匹配时返回 0" "$?" "0"
# ★ 非 DRY_RUN 下也必须返回 0：函数曾被写成 `(( DRY_RUN )) && {...}` 收尾，
#   那样非 DRY_RUN 时会返回 1，把"清理槽位"变成一次部署失败。这里直接钉住出口码。
#   ⚠️ 必须用**子 shell** 改 DRY_RUN：`DRY_RUN=0 prune_rollback_slots ...` 这种前缀赋值
#   只作用于"被调用命令的环境"，而函数在同进程内执行、读到的是外层那个 DRY_RUN
#   （release.sh 里是普通赋值、没有 export）⇒ 前缀写法测的是外层值，等于没测。
( DRY_RUN=0; prune_rollback_slots "$slot_dir" ".next.[0-9]*" "前端构建产物" >/dev/null 2>&1 )
eq "★ 非 DRY_RUN 时返回 0（不是 1）" "$?" "0"
( DRY_RUN=1; prune_rollback_slots "$slot_dir" ".next.[0-9]*" "前端构建产物" >/dev/null 2>&1 )
eq "DRY_RUN 时返回 0" "$?" "0"

# 列表：把可用槽位打出来（新→旧），且**不删任何东西**、退出码 0
before="$(ls -1d "$slot_dir"/.next.[0-9]* 2>/dev/null | wc -l)"
listout="$(list_rollback_slots "$slot_dir" ".next.[0-9]*" "前端构建产物" 2>&1)"
eq "列表不删东西" "$(ls -1d "$slot_dir"/.next.[0-9]* 2>/dev/null | wc -l)" "$before"
eq "列表提到最新槽位" "$(grep -c '\.next\.4' <<<"$listout")" "1"
eq "列表为空目录时返回 0" "$(list_rollback_slots "$TMP/emptyslots" ".next.[0-9]*" "x" >/dev/null 2>&1; echo $?)" "0"

# ★ 有东西要删却**没删掉** → 必须返回非 0。
#   旧实现里 `rm -rf` 的返回码没人看、函数恒 `return 0` ⇒ 删失败也报「清理完成」，
#   槽位会一直累积到磁盘撑满，而那时报出来的错会落在完全不相干的地方（cp 失败 / mv 半截 /
#   服务起不来），根本追不回「是清理没做成」。2026-10-27 本机就是被这条绊住：
#   safe-delete 垫片拒绝 `C:\` 中间盘符 ⇒ rm rc=1、目录留着、测试只表现为「计数比期望多」。
#   ⚠️ 用**函数覆盖 rm** 模拟删不掉（只读 FS / 权限），比 chmod 可靠且跨平台；
#      覆盖必须留在子 shell 里 —— 函数定义是全局的，漏出去后面所有用例的 rm 全坏。
fail_dir="$TMP/failslots"
mkdir -p "$fail_dir"
for n in 1 2 3 4; do
  mkdir -p "$fail_dir/.next.$n"
  touch -d "2026-10-0${n} 10:00:00" "$fail_dir/.next.$n"
done
failout="$(
  rm() { return 1; }
  DRY_RUN=0; KEEP_ROLLBACK_SLOTS=3
  prune_rollback_slots "$fail_dir" ".next.[0-9]*" "前端构建产物" 2>&1
  echo "RC=$?"
)"
eq "★ 删不掉 → 返回非 0（不是静默成功）" "$(grep -o 'RC=[0-9]*' <<<"$failout" | tail -1)" "RC=1"
eq "删不掉 → 点名是哪一份" "$(grep -c '删除失败' <<<"$failout")" "1"
eq "删不掉 → 给出排查方向" "$(grep -c '别继续发版' <<<"$failout")" "1"
eq "删不掉 → 目录确实还在（反例不是空转）" \
  "$([[ -d "$fail_dir/.next.1" ]] && echo exists || echo gone)" "exists"
# 防空转：同一份数据、rm **真能成功**时必须返回 0 —— 否则上面三条只是「恒返回 1」也能全绿。
# ⚠️ 不能拿本机的 rm 当"正常"基准：本机 safe-delete 垫片拒绝 `C:\` 中间盘符，rm 恒返回 1
#    ⇒ 这条会在 Windows 上假红、在 Linux 上绿，变成"看平台出结论"的用例。
#    改为把目标挪进回收目录：既真的少了一份（下一条断言要的就是这个），又跨平台成立。
recycle="$TMP/recycle"
mkdir -p "$recycle"
okout="$(
  rm() { command mv -- "${!#}" "$recycle/"; }
  DRY_RUN=0; KEEP_ROLLBACK_SLOTS=3
  prune_rollback_slots "$fail_dir" ".next.[0-9]*" "前端构建产物" 2>&1
  echo "RC=$?"
)"
eq "rm 正常 → 返回 0（上面不是恒 1）" "$(grep -o 'RC=[0-9]*' <<<"$okout" | tail -1)" "RC=0"
eq "rm 正常 → 确实删掉了一份" "$(ls -1d "$fail_dir"/.next.[0-9]* 2>/dev/null | wc -l)" "3"

# =============================================================================
# 维护态开关（OP-132）
# =============================================================================
# 架构评审 A-27：发版窗口内后端停 20~40s（最长 150s），用户看到的原本是 502 错误页。
# nginx 模板加了 `error_page 502 503 504 /maintenance.html` + 一个 `internal` 的维护页
# location；`release.sh maintenance on|off` 只切标记文件、**不 reload nginx**。
#
# 这里测的是**开关语义**（标记文件与页面的增删、幂等、顺序），不是 nginx 是否生效
# —— 后者是 scripts/check-nginx-template.mjs 的 R6 管。
echo
echo "== 维护态开关（标记文件 + 维护页铺设）=="

# 把维护页与标记文件重定向到临时目录，避免碰真 /var/www/klearvoy。
# ⚠️ 这几个变量在 release.sh 里是**普通赋值**，`VAR=x func` 前缀写法在函数体内看不见，
#    必须在子 shell 里改（与上面 DRY_RUN 那几条同一个坑）。
MAINT_DIR="$TMP/maint"
MAINT_FLAG="$MAINT_DIR/maintenance.flag"
MAINT_PAGE="$MAINT_DIR/maintenance.html"
mkdir -p "$MAINT_DIR"

# ★ root 守卫本身要有测试：非 root 且未开逃生门时必须拒绝。
#   CI 的 runner 与本机都是非 root，所以这条会真的跑到。
#   ⚠️ 这里**不能**用 `MAINT_ALLOW_NONROOT=0 cmd_maintenance` 前缀写法（那个赋值在函数体内
#   看不见），必须显式 unset —— 未设时 `${MAINT_ALLOW_NONROOT:-0}` 取默认 0 = 不放行。
if (( EUID != 0 )); then
  # ⚠️ 必须再套一层内层子 shell：cmd_maintenance 走 die() → exit 1，会直接结束
  #    `$( ... )` 这个命令替换的 shell，`echo $?` 根本没机会执行 ⇒ 实测拿到空串
  #    （不是 1）。与上面 env_require 那几条同一个坑。
  eq "非 root 且未开逃生门 → 被拒绝" \
     "$(unset MAINT_ALLOW_NONROOT; ( cmd_maintenance status ) >/dev/null 2>&1; echo $?)" "1"
else
  echo "  skip 当前是 root，跳过「非 root 被拒绝」断言"
fi
# 之后所有用例都走逃生门（EUID 是只读变量，测试无法伪装成 root）。
export MAINT_ALLOW_NONROOT=1

# status：初始应是关闭
out="$(cmd_maintenance status 2>&1)"
eq "初始 status 报关闭" "$(grep -c '维护态：关闭' <<<"$out")" "1"
# ⚠️ 用 `grep -cF`（固定串）：$MAINT_FLAG 在 Windows 下形如 C:\Users\...\maintenance.flag，
#    不加 -F 时 `\U \P \A` 会被当成 BRE 转义 ⇒ 明明打印了也匹配 0 条（假红）。
eq "status 会打印标记文件路径" "$(grep -cF "$MAINT_FLAG" <<<"$out")" "1"
eq "status 提示维护页缺失" "$(grep -c '缺失' <<<"$out")" "1"

# off：本来就是关的，应**幂等返回 0**、且不报错
eq "off 在未开启时返回 0" "$(cmd_maintenance off >/dev/null 2>&1; echo $?)" "0"
eq "off 在未开启时不创建标记" "$([[ -f "$MAINT_FLAG" ]] && echo yes || echo no)" "no"

# on：铺页面 + 置标记，且撤销 `run` 的 DRY_RUN（真跑）
( DRY_RUN=0; cmd_maintenance on >/dev/null 2>&1 )
eq "on 创建了标记文件" "$([[ -f "$MAINT_FLAG" ]] && echo yes || echo no)" "yes"
eq "on 铺好了维护页" "$([[ -f "$MAINT_PAGE" ]] && echo yes || echo no)" "yes"
eq "维护页内容与仓库源文件一致" \
   "$(cmp -s "$MAINT_PAGE" "$HERE/../nginx/maintenance.html" && echo same || echo diff)" "same"
# 维护页必须自带 noindex（它是给用户看的临时页，不该被搜索引擎收录）
eq "维护页声明 noindex" "$(grep -c 'noindex' "$MAINT_PAGE")" "1"

# on 的幂等：再跑两次不该改变内容、也不该报错
( DRY_RUN=0; cmd_maintenance on >/dev/null 2>&1; cmd_maintenance on >/dev/null 2>&1 )
eq "on 可重复执行（幂等）" "$([[ -f "$MAINT_FLAG" ]] && echo yes || echo no)" "yes"

# status：现在应报开启 + 页面已就位
out="$(cmd_maintenance status 2>&1)"
eq "开启后 status 报开启" "$(grep -c '维护态：\*\*开启\*\*' <<<"$out")" "1"
eq "开启后 status 报页面已就位" "$(grep -c '已就位' <<<"$out")" "1"

# off：删标记、**不动维护页**（留着下次 on 直接用）
( DRY_RUN=0; cmd_maintenance off >/dev/null 2>&1 )
eq "off 删掉了标记文件" "$([[ -f "$MAINT_FLAG" ]] && echo yes || echo no)" "no"
eq "off 不删维护页（下次 on 免重铺）" "$([[ -f "$MAINT_PAGE" ]] && echo yes || echo no)" "yes"

# ★ 顺序反例：`on` 必须**先铺页面再置标记**。
#   标记一旦存在，443 段立刻开始把 502 换成 /maintenance.html；若那一刻页面还没铺好，
#   用户会拿到维护页自身的 404 —— 比原来的 502 更难解释。
#   做法：在 fn_code 的输出里比较两行的行号（fn_code 已把整行注释换成空行，
#   留下的行号与执行顺序一一对应）。
on_code="$(fn_code cmd_maintenance)"
assets_line="$(grep -n 'ensure_maint_assets' <<<"$on_code" | head -1 | cut -d: -f1)"
flag_line="$(grep -n 'touch .\$MAINT_FLAG.' <<<"$on_code" | head -1 | cut -d: -f1)"
if [[ -n "$assets_line" && -n "$flag_line" ]] && (( assets_line < flag_line )); then
  echo "  ok   on 先铺维护页（第 ${assets_line} 行）再置标记（第 ${flag_line} 行）"
else
  echo "  FAIL on 的顺序反了：铺页面在第 [${assets_line:-解析失败}] 行、置标记在第 [${flag_line:-解析失败}] 行"
  fail=1
fi

# 未知动作必须失败（否则打错字会静默以为切成功了）
eq "未知动作返回 1" "$(cmd_maintenance 开启 >/dev/null 2>&1; echo $?)" "1"

# 维护页源文件必须在仓库里（release.sh 从脚本同目录找它）
eq "维护页源文件在 deploy/nginx/ 下" \
   "$([[ -f "$HERE/../nginx/maintenance.html" ]] && echo yes || echo no)" "yes"

# ★ init 也必须顺手铺维护页：模板里的 `error_page 502 503 504 /maintenance.html;` 是常驻的，
#   页面缺席时那条 location 会 404 ⇒ 发版窗口里用户拿到维护页自己的 404，比原来的 502 更难解释。
#   只对 `--nginx-file` 那条路径要求（没给模板时 init 本来就不碰 nginx）。
init_code="$(fn_code cmd_init)"
eq "init 装载 nginx 模板后铺维护页" \
   "$(grep -c 'ensure_maint_assets' <<<"$init_code")" "1"
# 顺序：必须在 install 模板**之后**（页面与配置同时就位，不存在"配置生效了但页面还没铺"的窗口）
tpl_line="$(grep -n 'install -m 644 "\$NGINX_FILE_SRC"' <<<"$init_code" | head -1 | cut -d: -f1)"
init_assets_line="$(grep -n 'ensure_maint_assets' <<<"$init_code" | head -1 | cut -d: -f1)"
if [[ -n "$tpl_line" && -n "$init_assets_line" ]] && (( tpl_line < init_assets_line )); then
  echo "  ok   init 先装模板（第 ${tpl_line} 行）再铺维护页（第 ${init_assets_line} 行）"
else
  echo "  FAIL init 的顺序反了：装模板在第 [${tpl_line:-解析失败}] 行、铺页面在第 [${init_assets_line:-解析失败}] 行"
  fail=1
fi

# =============================================================================
# 待跑迁移的计数口径（OP-111）
# =============================================================================
# 2026-09-24 真机：`plan` 打出 `PLAN_PENDING=11`，但 jar 内 `V1~V11`、已有库实际执行 `V2~V11`
# ⇒ 应为 10。`V1` 是 `FLYWAY_BASELINE_VERSION`，Flyway 只给它写一条 `type=BASELINE` 记账、
# 不下发它的 SQL ⇒ 它不是"待跑"。原实现只 `continue` 掉它的**破坏性判定**、没从 `pending`
# 数组剔除，所以它在 `flyway_schema_history` 还不存在时（`db_applied_versions` 返回空）
# 被算进了计数。
#
# 行为化而不是源码 grep：桩掉"从 jar 取脚本清单"与"从库取已应用版本"，
# 调**真** check_pending_migrations，直接看它回填的 LAST_PENDING_COUNT。
# 用的是真 migration_version / 真剔除逻辑，能被"把剔除删掉"这类变异打红。
echo
echo "== 待跑迁移的计数口径（baseline 不计入待跑）=="

# 与 release.sh 里 `jar_list_migrations` 对源码目录的产出同形（V1~V11）。
FAKE_LIST="$(printf '%s\n' \
  V1__baseline.sql V2__add_series_name_en_and_slug.sql V3__add_user_token_version.sql \
  V4__seed_dict_data.sql V5__add_file_sensitive_flag.sql V6__add_optimistic_lock_version.sql \
  V7__create_translation_tables.sql V8__migrate_product_names_to_translations.sql \
  V9__migrate_series_names_to_translations.sql V10__migrate_news_to_translations.sql \
  V11__migrate_cases_to_translations.sql)"
jar_list_migrations() { printf '%s\n' "$FAKE_LIST"; }
jar_migration_body() { :; }                 # 桩：不读 jar，返回空 body
db_applied_versions() { printf '%s' "$STUB_APPLIED"; }
db_schema_state() { printf '%s' "$STUB_STATE"; }
# check_pending_migrations 开头有 `[[ ! -f "$jar" ]] → 记 0 并 return`，必须先造出这个文件，
# 否则整段会走"找不到 jar"的早退分支、断言全假绿（首跑就是这么被骗到 0 的）。
: >"$TMP/plan-jar.fake"

pending_of() { # 跑一次真 check_pending_migrations，回显 LAST_PENDING_COUNT
  check_pending_migrations "$TMP/plan-jar.fake" >/dev/null 2>&1 || true
  printf '%s' "$LAST_PENDING_COUNT"
}
hard_of() { printf '%s' "$LAST_HARD_COUNT"; }

# ① 首次接 Flyway（history 不存在 → applied 为空）且库已有表：
#    jar 内 11 个脚本里 V1 是 baseline ⇒ 待跑应是 **10**，不是 11
STUB_APPLIED=""; STUB_STATE="has"; ALLOW_DESTRUCTIVE=0
eq "applied 为空 + 已有库 → 待跑 10（不含 baseline V1）" "$(pending_of)" "10"
eq "  同上：hard 计数为 0（本场景无 DROP）" "$(hard_of)" "0"

# ② 库为空（空库首装）：整条链要跑，但 V1 仍按 baseline 记账、不计入待跑
STUB_APPLIED=""; STUB_STATE="empty"
eq "applied 为空 + 空库 → 待跑仍为 10（V1 走 baseline 记账）" "$(pending_of)" "10"

# ③ 已有库且 V1~V11 全在：什么都不待跑
STUB_APPLIED="$(printf '1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11')"; STUB_STATE="has"
eq "V1~V11 全在 → 待跑 0" "$(pending_of)" "0"

# ④ jar 里**只有** V1（且库是空的）→ 待跑 0，而不是 1
FAKE_LIST="V1__baseline.sql"
STUB_APPLIED=""; STUB_STATE="empty"
eq "jar 内仅 baseline → 待跑 0（不是 1）" "$(pending_of)" "0"

# ⑤ 反向：baseline 之外的版本确实照常算（防"把所有都剔掉"这种过度剔除）
FAKE_LIST="$(printf '%s\n' V1__baseline.sql V2__x.sql V3__y.sql)"
eq "非 baseline 版本照常计入（V2/V3 → 2）" "$(pending_of)" "2"

# 恢复真实 jar 清单，避免影响后面的用例
FAKE_LIST="$(printf '%s\n' \
  V1__baseline.sql V2__add_series_name_en_and_slug.sql V3__add_user_token_version.sql \
  V4__seed_dict_data.sql V5__add_file_sensitive_flag.sql V6__add_optimistic_lock_version.sql \
  V7__create_translation_tables.sql V8__migrate_product_names_to_translations.sql \
  V9__migrate_series_names_to_translations.sql V10__migrate_news_to_translations.sql \
  V11__migrate_cases_to_translations.sql)"

# =============================================================================
# cmd_verify 的返回码契约（OP-110）
# =============================================================================
# 原先 `cmd_verify` 的唯一返回是 `return 0` ⇒「公开接口全 500」也报核验通过，
# 一个不会失败的核验等于没有核验。2026-09-24 拍板：按两条判据返回非零 ——
#   ① 后端 readiness 非 2xx → 失败；② 前端首页 5xx 或连不上 → 失败
#   （前端**容忍 3xx/4xx**：`$WEB_URL` 常被 nginx 重定向，判 !=200 会误报）。
# 行为化而不是源码 grep：桩掉 curl/服务状态/db/资源占用，调**真** cmd_verify 看返回码。
echo
echo "== cmd_verify 的返回码契约（核验会失败了）=="

# ⚠️ **为什么这里每个用例都新起一个 bash 进程、且把 rc 写进文件再读**（2026-09-24 排障 3h 的结论）：
#   直觉写法是「在本进程里 source release.sh → 桩掉外部命令 → 调 cmd_verify」。
#   但 release.sh 顶部是 `set -Eeuo pipefail` + `trap on_err ERR` + `trap cleanup EXIT`，
#   而 cmd_verify 的**失败路径以 `return 1` 收尾**；把它包在 `$( )` / 子 shell / 后台 job 里时，
#   `set -E` 会把 ERR trap 继承进那些嵌套上下文、EXIT trap 也会在每个子 shell 退出时触发，
#   叠加本机 Bash 工具链的沙箱限制后表现为**进程阻塞**（实测：CPU 时间冻结、state=S，
#   即卡在系统调用上而非死循环）。逐层排除后确认与 release.sh 的逻辑**无关**——
#   `cmd_verify` 在任意一条用例上都给出正确退出码；只是"嵌套调用"这个形态跑不动。
#   ⇒ 对策：**一个用例一个独立进程**（最接近生产：`./release.sh verify` 本来就是独立进程），
#     且 rc 走**文件**回读，避免再套一层 `$( )`。
#   ⚠️ 别"优化"成在本进程里循环调用——实测会在第 3~4 次调用时阻塞。
#   ⚠️ 子进程脚本里必须 `trap - ERR EXIT` 后再调：这里测的是 cmd_verify 的**返回码契约**，
#     不该让 on_err（会把 return 1 升级成 exit）/cleanup 参与进来，否则测的不是同一个东西。
VERIFY_CASE_SH="$TMP/verify-case.sh"
VERIFY_RC_FILE="$TMP/verify-rc.txt"

# 生成子进程脚本：source release.sh → 桩 → 调 cmd_verify → rc 落文件
{
  printf '%s\n' '#!/usr/bin/env bash'
  printf 'source %q\n' "$SCRIPT"
  cat <<'INNER'
# ⚠️ 用「环境变量优先、缺省兜底」而不是硬赋值：这两个值由 verify_rc 从父进程传进来，
#    硬写会把传进来的用例参数盖掉（2026-09-24 踩过：readiness 失败用例因此假绿成 0）。
CURL_HEALTH_OK="${CURL_HEALTH_OK:-1}"; CURL_WEB_CODE="${CURL_WEB_CODE:-200}"
curl() {
  local url="${*: -1}" out
  if [[ "$url" == "$HEALTH_URL" ]]; then
    if (( CURL_HEALTH_OK )); then printf '%s' '{"status":"UP"}'; return 0; fi
    printf '%s' 'HTTP 503'; return 22
  fi
  if [[ "$url" == "$WEB_URL" ]]; then out="$CURL_WEB_CODE"; else out="200"; fi
  printf '%s' "$out"; return 0
}
# cmd_verify 现在先跑 assert_single_instance（单实例前置检查，OP 新增）：
# 它要求 nginx -T 里 upstream 恰好 1 个 server、systemctl MainPID 非 0 且是 java、pgrep 恰 1 个 jar 进程。
# 这里按“健康单实例”打桩；缺任一桩，四条正例都会假红。
have() { return 0; }
sudo() { shift; "$@"; }
nginx() { printf 'upstream klearvoy_backend {\n    server 127.0.0.1:8080;\n}\n'; }
systemctl() {
  if [[ "${1:-}" == "show" ]]; then printf '4242'; return 0; fi
  printf 'active'
}
ps() { printf 'java\n'; }
pgrep() { printf '4242 java -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar\n'; }
pm2_status_of() { printf 'online'; }
free() { printf '              total        used\nMem:           1.0Gi       0.5Gi'; }
df() { printf 'Filesystem      Size  Used Avail Use%% Mounted on\n/dev/sda1        40G   20G   20G  50%% /'; }
db_applied_versions() { printf '1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11'; }
db_query() { printf '16'; }
rc=0
( trap - ERR EXIT; cmd_verify >/dev/null 2>&1 </dev/null ) || rc=$?
printf '%s' "$rc" > "$VERIFY_RC_FILE"
INNER
} >"$VERIFY_CASE_SH"

verify_rc() { # 跑真 cmd_verify（独立进程），回显退出码
  # $1=前端码 $2=readiness 是否 2xx（1=是）
  : >"$VERIFY_RC_FILE"
  CURL_WEB_CODE="$1" CURL_HEALTH_OK="$2" VERIFY_RC_FILE="$VERIFY_RC_FILE" \
    timeout 30 bash "$VERIFY_CASE_SH"
  # ⚠️ 超时（rc=124）时文件会是空的 —— 报 "timeout" 而不是空串，免得静默变成"看起来没失败"。
  if [[ -s "$VERIFY_RC_FILE" ]]; then cat "$VERIFY_RC_FILE"; else printf 'timeout/无输出'; fi
}

# ① 全好 → 0
eq "readiness 2xx + 前端 200 → 核验通过（0）" "$(verify_rc 200 1)" "0"

# ② readiness 失败（核心判据）
eq "readiness 非 2xx → 核验失败（1）" "$(verify_rc 200 0)" "1"

# ③ 前端 500（核心判据）
eq "前端 500 → 核验失败（1）" "$(verify_rc 500 1)" "1"

# ④ 前端连不上（码 000）→ 失败
eq "前端连不上（000）→ 核验失败（1）" "$(verify_rc 000 1)" "1"

# ⑤ 反向：前端 3xx 重定向**不算失败**（放开判据的关键，防"判 !=200"式误报）
eq "前端 301 重定向 → 核验通过（容忍重定向）" "$(verify_rc 301 1)" "0"
eq "前端 308 重定向 → 核验通过（容忍重定向）" "$(verify_rc 308 1)" "0"
# ⑥ 前端 404 也容忍（路由/鉴权问题不代表前端没起）
eq "前端 404 → 核验通过（容忍 4xx）" "$(verify_rc 404 1)" "0"

# ⑦ 结构断言：调用方必须显式吞掉返回码（`|| true`），否则 set -e 会打"脚本失败"
eq "cmd_deploy 里的 cmd_verify 显式 \|\| true（不反向判上线失败）" \
   "$(fn_code cmd_deploy | grep -c 'cmd_verify || true')" "1"
eq "cmd_rollback 里的 cmd_verify 显式 \|\| true" \
   "$(fn_code cmd_rollback | grep -c 'cmd_verify || true')" "1"
# ⑧ 结构断言：main 的 verify 臂不得让非零码裸冒泡进 ERR trap（否则打"脚本失败 exit=1"）
eq "main 的 verify 臂显式收尾（不裸冒泡触发 on_err 通用文案）" \
   "$(fn_code main | grep -cE '^\s*verify\)\s*$')" "1"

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
# ⚠️ 这条必须剥注释再数（2026-09-24 踩过）：OP-111 的改动在函数里加了说明性注释，
#    其中**提到** `return 1` 这个字样（讲解"剔除只影响计数、不影响返回码契约"），
#    直接 grep 会把注释里的那处也算上、假红成 3。判据要的是**真实代码里的 return 1**。
#    2026-09-25 收敛：所有计数型源码扫描统一改走 `fn_code`（见文件头该函数定义），
#    它内置了剥注释；别再用内联 `sed 's/^[[:space:]]*#.*$//'` 各写一遍（易漏、易不一致）。
#    同类坑见记忆：「源码级断言必须先剥注释」——注释为讲清来龙去脉**故意**会提到被禁／被数的串。
eq "check_pending_migrations 仍有 2 处 return 1（真·破坏性 + fail-closed）" \
   "$(fn_code check_pending_migrations | grep -c 'return 1')" "2"
eq "cmd_deploy 仍靠它的非零码拒绝" \
   "$(fn_code cmd_deploy | grep -cE 'check_pending_migrations.*\|\|[[:space:]]*die')" "1"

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
   "$(fn_code cmd_deploy | grep -cE 'db_backup[[:space:]]*>/dev/null[[:space:]]*\|\|[[:space:]]*die')" "1"
eq "db_backup 判了 mysqldump 退出码（PIPESTATUS 赋值，不是只在注释里提）" \
   "$(fn_code db_backup | grep -cE '^[[:space:]]*rc="\$\{PIPESTATUS\[0\]\}"')" "1"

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
   "$(fn_code deploy_backend | grep -cE 'ensure_runtime_dirs[[:space:]]*\|\|[[:space:]]*die')" "1"
eq "rollback_backend 也调它（回滚必须与部署同口径）" \
   "$(fn_code rollback_backend | grep -c 'ensure_runtime_dirs')" "1"
# 判据必须落到"实际写一个文件"，不能只看目录属主（ACL / 挂载选项也算数）
eq "写权限判据是实际 touch（不是只看属主）" \
   "$(fn_code ensure_runtime_dirs | grep -c 'touch "\$probe"')" "1"
# 失败路径要给出可执行的修法，别让操作者自己猜
eq "失败提示含 chown 修法" \
   "$(fn_code ensure_runtime_dirs | grep -c 'chown -R')" "1"
# 诊断：门禁失败时要把 Logback 权限错翻译成人话
eq "diagnose_backend_log 认得 Logback 权限错" \
   "$(fn_code diagnose_backend_log | grep -c 'Logback configuration error detected')" "1"

# ── diagnose_backend_log 认得 DevProfileProductionGuard（2026-10-10）────────────
# 这条与上面几条**性质不同**，值得单独说明：它描述的曾经是"服务照常起来了"的场景 ——
# 守卫当时是 log-only（判据含启发式），后端健康门禁会通过、上线看起来**成功**，
# 而 application-prod.yml 根本没加载（CORS 通配 + allowCredentials、OSS 占位符、
# ddl-auto=update、Cookie 不带 Secure 四条静默回落）。
# 2026-10-26 起守卫改 fail-fast，所以这条主要落在**失败路径**；仍保留它，是因为
# ① 逃生阀放行时服务会照常起来，这里仍是唯一线索 ② 回滚到旧 jar 时行为仍是 log-only。
# diagnose_backend_log 在成功与失败两条路径都被调用，所以两种情形都覆盖得到。
eq "diagnose_backend_log 认得 DevProfileProductionGuard" \
   "$(fn_code diagnose_backend_log | grep -c 'DevProfileProductionGuard')" "2"
# 必须给出可执行修法（否则操作者知道出事了却不知怎么修）
eq "该分支给出 SPRING_PROFILES_ACTIVE=prod 修法" \
   "$(fn_code diagnose_backend_log | grep -c 'SPRING_PROFILES_ACTIVE=prod')" "1"
# 四条静默回落要逐条点到（只说"profile 错了"不足以让操作者判断影响面）
eq "该分支点名 CORS 通配回落" \
   "$(fn_code diagnose_backend_log | grep -c 'CORS 白名单 → 通配')" "1"
eq "该分支点名 OSS 占位符回落" \
   "$(fn_code diagnose_backend_log | grep -c 'your-\* 占位符')" "1"
eq "该分支点名 ddl-auto=update 回落" \
   "$(fn_code diagnose_backend_log | grep -c 'ddl-auto → update')" "1"
eq "该分支点名 Cookie 不带 Secure 回落" \
   "$(fn_code diagnose_backend_log | grep -c 'cookie-secure → false')" "1"

# 功能验证（不只看源码字样）：桩掉 journalctl，喂一行含守卫类名的日志，
# 函数必须**真的**把这条诊断打出来——否则上面几条只是"字符串出现过"的巧合。
# 桩按 FILE_PATTERN（%logger{36}）造行，与真机 journalctl 抓到的 CONSOLE 输出同形。
STUB_LOG='2026-10-10 10:00:00.000 ERROR [main] [com.klearvoy.config.DevProfileProductionGuard] - 检测到 dev profile 正在**生产服务器**上运行'
backend_journal_tail() { printf '%s\n' "$STUB_LOG"; }
eq "喂入守卫日志 → 真的打印出该诊断" \
   "$(diagnose_backend_log 2>&1 | grep -c 'DevProfileProductionGuard')" "1"
eq "喂入守卫日志 → 连四条回落的影响面一起打印" \
   "$(diagnose_backend_log 2>&1 | grep -c 'CORS 白名单')" "1"
# 反证：无关日志不得触发该分支（防空转，也防上面几条因恒真而全绿）
STUB_LOG='2026-10-10 10:00:00.000 INFO [main] [com.klearvoy.Application] - Started Application in 8.1 seconds'
eq "无关日志不触发该分支（反证）" \
   "$(diagnose_backend_log 2>&1 | grep -c 'DevProfileProductionGuard')" "0"

# ── 核验段：表数**只报数、不硬编码期望值**（2026-09-24）────────────────────────
# 起因：脚本原写「期望 17 = 16 业务表 + 1 记账表」，但现网实测恒为 16 —— 因为 V1 是
# baseline（已有库不执行），其中 product_images 又无 JPA 实体映射，现网从来就没有它。
# 于是**每次上线都打印一行像异常、实际正常的 "16（期望 17）"**。
# ⚠️ 2026-10-04 补记：V13/V14 之后事实已变（`@Entity`=27、`product_images` 于 V14 有意复活、
#    线上与本地表数一致），上面这句"现网从来就没有它"只描述 2026-09-24 当时，**勿当现状**；
#    当前口径见 release.sh 核验段内注释，断言也已随之改成新锚点（见下）。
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
# 实测当前 6 行（1 行已应用版本 + 1 行表数 + 4 行口径说明）。
ge "剥离注释后该段仍有代码（防空转下限）" \
   "$(_verify_section_code | grep -c '^[[:space:]]*log ')" "3"
# 节级 fail-closed 探针不能被顺手改掉（它的口径是"判态"，与核验段的"只报数"不同）
eq "db_schema_state 仍排除记账表（fail-closed 探针不受本次改动影响）" \
   "$(fn_code db_schema_state | grep -c "table_name <> 'flyway_schema_history'")" "1"

# ⚠️ 2026-10-04：V13/V14 之后表数事实已变（`@Entity` 27、`product_images` 于 V14 有意复活），
# 旧锚点「线上 15+1=16 / 跨机差 1 张」**已失效**，故断言随之改为新锚点：
# 输出必须点明"这是当次实测值"且"V13/V14 部署后线上与本地表数一致（27+1=28）"，
# 否则读者会拿旧数字（线上比本地少 1 张）去对账、把正常的 28 当成异常。
eq "核验段点明该表数是『当次实测』的（只报本机实测、不声称期望值）" \
   "$(_verify_section_code | grep -c "当次实测")" "1"
# 并且必须给出"跨机一致"这个新锚点（V14 起 product_images 已复活、不再有跨机差）——否则读者无从判断本机数值是否正常
eq "核验段给出『线上与本地表数一致』这个新锚点（V14 起跨机一致）" \
   "$(_verify_section_code | grep -c "线上与本地表数一致")" "1"
# product_images 必须被正确叙述为"V14 起有意复活"，而非旧的"已废弃 / 本地独有残留"
eq "核验段点明 product_images 自 V14 起已复活（不再是跨机差异来源）" \
   "$(_verify_section_code | grep -c 'product_images')" "1"

# ── ensure_web_env：部署侧把 INTERNAL_API_BASE 幂等写入前端 .env ──────────────
# 隔离环境（覆盖脚本默认的 /opt/klearvoy/web，避免真碰服务器目录）
WEB_DIR="$TMP/web"; WEB_ENV_FILE="$WEB_DIR/.env"; DRY_RUN=0
mkdir -p "$WEB_DIR"
# 场景 1：文件不存在 → 创建并写入默认同机地址
rm -f "$WEB_ENV_FILE"
ensure_web_env
eq "ensure_web_env: 文件不存在时创建并写入默认同机地址" \
   "$(grep -c '^INTERNAL_API_BASE=' "$WEB_ENV_FILE")" "1"
eq "ensure_web_env: 默认值为 127.0.0.1:8080" \
   "$(grep '^INTERNAL_API_BASE=' "$WEB_ENV_FILE")" "INTERNAL_API_BASE=http://127.0.0.1:8080"
# 场景 2：已有该变量（运维手改过）→ 不动、不重复写入
printf 'FOO=bar\nINTERNAL_API_BASE=http://10.0.0.5:8080\n' > "$WEB_ENV_FILE"
ensure_web_env
eq "ensure_web_env: 已有自定义值则保留不改" \
   "$(grep '^INTERNAL_API_BASE=' "$WEB_ENV_FILE")" "INTERNAL_API_BASE=http://10.0.0.5:8080"
eq "ensure_web_env: 不重复写入（只 1 行）" \
   "$(grep -c '^INTERNAL_API_BASE=' "$WEB_ENV_FILE")" "1"
eq "ensure_web_env: 原其它键保留" \
   "$(grep -c '^FOO=' "$WEB_ENV_FILE")" "1"
# 场景 3：文件存在但无该变量 → 追写、原内容保留
printf 'OTHER=1\n' > "$WEB_ENV_FILE"
ensure_web_env
eq "ensure_web_env: 存在但无该变量时追写默认地址" \
   "$(grep '^INTERNAL_API_BASE=' "$WEB_ENV_FILE")" "INTERNAL_API_BASE=http://127.0.0.1:8080"
eq "ensure_web_env: 追写不破坏原内容" \
   "$(grep -c '^OTHER=' "$WEB_ENV_FILE")" "1"

# =============================================================================
# prune_rollback_slots / list_rollback_slots：回滚槽位保留 N 份（OP-133）
# =============================================================================
# 病灶：自动回滚（rollback_backend / rollback_frontend）只用 `.prev` / `.next.bak`
#   **单独一份**，连续两次发布就把第一份覆盖掉 —— 「上一版本身也是坏的」时无路可退。
# 这组用例**真的在临时目录里造文件、真的调函数**（不是源码文本断言），因为"保留 N 份"
#   的本质是**删除行为**，而删除行为只能靠"删完之后还剩什么"来证明。
# ⚠️ 必须同时验证**不该删的没被删**：本仓通配符吞掉当前版本的代价是把回滚能力本身清掉，
#   那是比"没清理"严重得多的失效（见 §调用点里 `.*` 分隔点那条注释）。
echo
echo "== prune_rollback_slots / list_rollback_slots（回滚槽位保留 N 份） =="

SLOTDIR="$TMP/slots"
rm -rf "$SLOTDIR"; mkdir -p "$SLOTDIR"
DRY_RUN=0
KEEP_ROLLBACK_SLOTS=3

# 造 5 份历史副本（用递进的时间戳保证 `ls -t` 的新旧次序确定）。
# ⚠️ 用 `touch -d` 显式给时间：同一秒内创建的 5 个文件 mtime 可能相同，
#    而 `ls -t` 对相同 mtime 的次序不保证 —— 那样用例会**随机红**（最坏的一种测试）。
for i in 1 2 3 4 5; do
  : > "$SLOTDIR/klearvoy-backend-1.0.0.jar.2026100${i}_000000"
  touch -d "2026-10-0${i} 00:00:00" "$SLOTDIR/klearvoy-backend-1.0.0.jar.2026100${i}_000000"
done
# 同时放一个**不该被算进槽位**的当前版本文件（无时间戳后缀）
: > "$SLOTDIR/klearvoy-backend-1.0.0.jar"

prune_rollback_slots "$SLOTDIR" "klearvoy-backend-1.0.0.jar.*" "后端 jar" >/dev/null 2>&1

eq "只保留 KEEP_ROLLBACK_SLOTS 份历史副本" \
   "$(ls -1 "$SLOTDIR"/klearvoy-backend-1.0.0.jar.* 2>/dev/null | wc -l | tr -d ' ')" "3"
eq "当前版本文件（无时间戳后缀）不被清理" \
   "$(ls -1 "$SLOTDIR"/klearvoy-backend-1.0.0.jar 2>/dev/null | wc -l | tr -d ' ')" "1"
# 保留的必须是**最新**的 3 份（清的是旧的），否则"保留"会退化成"随机留 3 个"
eq "保留的是最新的 3 份（最旧的两份被删）" \
   "$(ls -1 "$SLOTDIR"/klearvoy-backend-1.0.0.jar.* 2>/dev/null | grep -cE '2026100(1|2)_')" "0"
eq "最新的那份仍在" \
   "$(ls -1 "$SLOTDIR"/klearvoy-backend-1.0.0.jar.* 2>/dev/null | grep -c '20261005_')" "1"

# 目录不存在 / 无匹配：必须静默成功（首次部署本来就没有历史副本，不该报错更不该 die）
rm -rf "$SLOTDIR"
prune_rollback_slots "$SLOTDIR" "klearvoy-backend-1.0.0.jar.*" "后端 jar" >/dev/null 2>&1
eq "目录不存在时静默返回 0（首次部署场景）" "$?" "0"
mkdir -p "$SLOTDIR"
prune_rollback_slots "$SLOTDIR" "klearvoy-backend-1.0.0.jar.*" "后端 jar" >/dev/null 2>&1
eq "目录存在但无匹配时静默返回 0" "$?" "0"

# DRY_RUN 下不得真删（否则 --dry-run 变成"预览即执行"）
for i in 1 2 3 4 5; do
  : > "$SLOTDIR/.next.2026100${i}_000000"
  touch -d "2026-10-0${i} 00:00:00" "$SLOTDIR/.next.2026100${i}_000000"
done
DRY_RUN=1
prune_rollback_slots "$SLOTDIR" ".next.*" "前端构建产物" >/dev/null 2>&1
eq "DRY_RUN 下一份都不删" \
   "$(ls -1 "$SLOTDIR"/.next.* 2>/dev/null | wc -l | tr -d ' ')" "5"
DRY_RUN=0
prune_rollback_slots "$SLOTDIR" ".next.*" "前端构建产物" >/dev/null 2>&1
eq "DRY_RUN 关掉后再跑，恢复清理（保留 3 份）" \
   "$(ls -1 "$SLOTDIR"/.next.* 2>/dev/null | wc -l | tr -d ' ')" "3"

# list_rollback_slots：自动回滚用不了时，把可用槽位列出来（操作者要知道有什么可选）
listed="$(list_rollback_slots "$SLOTDIR" ".next.*" "前端构建产物" 2>&1)"
eq "list_rollback_slots 列出 3 个可用槽位" \
   "$(grep -c '\.next\.2026' <<<"$listed")" "3"
eq "list_rollback_slots 对新→旧排序有明示（避免操作者以为列表是旧的在前）" \
   "$(grep -c '新 → 旧' <<<"$listed")" "1"
listed_empty="$(list_rollback_slots "$TMP/nope" ".next.*" "前端构建产物" 2>&1)"
eq "list_rollback_slots 对空目录不报错（静默 return 0）" "$?" "0"

# ── 源码级断言：调用点必须真的接上（纯文本，不必造环境）─────────────────────
# 只测函数本体不够 —— 函数写对了但没人调，回滚槽位照样只有一份。
# ⚠️ 一律走 fn_code（剥整行注释）：本段相关注释里**故意**提到了 `.next.bak` / `jar.prev`，
#    裸 grep 会把注释算成命中（"会误报的守卫迟早被关掉"那条坑）。
eq "deploy_backend 部署时清理后端 jar 槽位" \
   "$(fn_code deploy_backend | grep -c 'prune_rollback_slots "\$BACKUP_DIR" "\${JAR_NAME}\.\*"')" "1"
# ⚠️ 期望的模式是 `.next.[0-9]*`（**数字锚点**），不是 `.next.*`：后者会连 `.next.bak`
#    一起命中，而 `.next.bak` 是 rollback_frontend 唯一认的回滚退路。本文件上面那条
#    "坏模式 .next.* 会误删 .next.bak（反例成立）"已经实测钉死了这件事。
#    这两条守卫曾长期按 `.next.*` 断言 —— 源码后来加固成数字锚点，守卫没跟着改，
#    于是"钉安全属性"的断言反而在要求不安全的写法（长期假红，且方向是错的）。
eq "deploy_frontend 部署时留前端历史副本并清理槽位" \
   "$(fn_code deploy_frontend | grep -c 'prune_rollback_slots "\$ROLLBACK_DIR" "\.next\.\[0-9\]\*"')" "1"
eq "rollback_backend 在 .prev 缺失时列出可用槽位（而不是只喊『请人工处理』）" \
   "$(fn_code rollback_backend | grep -c 'list_rollback_slots')" "1"
eq "rollback_frontend 在 .next.bak 缺失时列出可用槽位" \
   "$(fn_code rollback_frontend | grep -c 'list_rollback_slots')" "1"
# ⚠️ 模式里的分隔点（`${JAR_NAME}.` / `.next.`）是**安全属性**：漏掉它，
#    `ls ${JAR_NAME}*` 会把**正在使用的** jar 也算成历史副本，清理时删掉当前版本。
eq "清理模式带分隔点，不吞当前版本（deploy_backend）" \
   "$(fn_code deploy_backend | grep -c 'JAR_NAME}\.\*')" "1"
eq "清理模式用数字锚点，不吞 .next.bak（deploy_frontend）" \
   "$(fn_code deploy_frontend | grep -c 'prune_rollback_slots "\$ROLLBACK_DIR" "\.next\.\[0-9\]\*"')" "1"

# ── expand-contract 指引：拒绝信息里必须给出"不用加旗标"的出路 ───────────────
# 只拦不导 ⇒ 操作者被训练成"出事就加 --allow-destructive"，安全门退化成形式。
# 判据落在**打印出来的 err 行**上，不是注释上。
_contract_lines() {
  sed -n '/本次上线会执行/,/^  fi$/p' "$SCRIPT" | grep -E '^[[:space:]]*err ' || true
}
eq "破坏性拒绝信息含 expand-contract 出路" \
   "$(_contract_lines | grep -c 'expand-contract')" "1"
eq "出路明确分两步发布（先扩后缩）" \
   "$(_contract_lines | grep -c '下一次发布再「缩」')" "1"
eq "出路点明『拆开后回滚只需换回旧 jar』这个收益" \
   "$(_contract_lines | grep -c '回滚第一次发布只需换回旧 jar')" "1"
ge "拒绝信息仍保留原有三条（破坏性/不可整体回滚/加旗标重跑）" \
   "$(_contract_lines | grep -cE 'MySQL 的 DDL 隐式提交|拒绝继续')" "2"

# ── next 版本不一致时自动打开 npm ci ────────────────────────────────────────
# 默认 FORCE_NPM_CI=0。升 Next 后 lock 已是新版本、node_modules/next 仍是旧的，
# 新 .next 会报 ensureInstrumentation is not a function。只在本轮资源包带了 lock
# 且版本对不上时自动开；读不出、或本轮没带 lock，保持关闭。
eq "deploy_frontend 在 npm ci 之前调用 maybe_force_npm_ci" \
   "$(fn_code deploy_frontend | grep -c 'maybe_force_npm_ci')" "1"
eq "仓库 lock 能读出 next 版本" \
   "$(lockfile_next_version "$HERE/../../klearvoy-web/package-lock.json")" "16.4.5"

_saved_web="$WEB_DIR"
_saved_staged="$STAGED_ASSETS"
_saved_force="$FORCE_NPM_CI"
_NPMROOT="$TMP/npmci"
mkdir -p "$_NPMROOT/staged" "$_NPMROOT/web/node_modules/next"
printf '%s\n' '{"packages":{"node_modules/next":{"version":"16.4.3"}}}' > "$_NPMROOT/staged/package-lock.json"
printf '%s\n' '{"version":"16.2.4"}' > "$_NPMROOT/web/node_modules/next/package.json"
STAGED_ASSETS="$_NPMROOT/staged"
WEB_DIR="$_NPMROOT/web"
FORCE_NPM_CI=0
maybe_force_npm_ci >/dev/null
eq "lock 的 next 与已装不一致时自动打开 FORCE_NPM_CI" "$FORCE_NPM_CI" "1"

FORCE_NPM_CI=0
printf '%s\n' '{"version":"16.4.3"}' > "$_NPMROOT/web/node_modules/next/package.json"
maybe_force_npm_ci >/dev/null
eq "版本一致时不自动 npm ci" "$FORCE_NPM_CI" "0"

FORCE_NPM_CI=0
rm -rf "$_NPMROOT/web/node_modules"
maybe_force_npm_ci >/dev/null
eq "未安装 next 时自动 npm ci" "$FORCE_NPM_CI" "1"

FORCE_NPM_CI=0
mkdir -p "$_NPMROOT/nostage"
STAGED_ASSETS="$_NPMROOT/nostage"
maybe_force_npm_ci >/dev/null
eq "本轮没有 package-lock.json 时不自动 npm ci" "$FORCE_NPM_CI" "0"

FORCE_NPM_CI=0
STAGED_ASSETS="$_NPMROOT/staged"
printf '%s\n' 'not-json' > "$_NPMROOT/staged/package-lock.json"
maybe_force_npm_ci >/dev/null
eq "lock 读不出 next 版本时不自动 npm ci" "$FORCE_NPM_CI" "0"

FORCE_NPM_CI=1
maybe_force_npm_ci >/dev/null
eq "已经打开时保持 FORCE_NPM_CI=1" "$FORCE_NPM_CI" "1"

WEB_DIR="$_saved_web"
STAGED_ASSETS="$_saved_staged"
FORCE_NPM_CI="$_saved_force"

# =============================================================================
# 回滚与单实例（已确认多实例才在换回文件前拦住）
# =============================================================================
echo
echo "== 回滚前只拦截已确认的多实例 =="

rb_code="$(fn_code cmd_rollback)"
pre_line="$(printf '%s\n' "$rb_code" | grep -n 'confirmed_multi_instance || die' | head -1 | cut -d: -f1)"
swap_line="$(printf '%s\n' "$rb_code" | grep -n 'rollback_backend || rc=1' | head -1 | cut -d: -f1)"
if [[ "$pre_line" =~ ^[0-9]+$ && "$swap_line" =~ ^[0-9]+$ ]] && (( pre_line < swap_line )); then
  eq "回滚前检查出现在换回后端之前" "yes" "yes"
else
  eq "回滚前检查出现在换回后端之前" "pre=${pre_line:-空} swap=${swap_line:-空}" "yes"
fi
eq "已确认多实例时中止，且尚未换回文件" \
   "$(printf '%s\n' "$rb_code" | grep -c '尚未换回 jar / 前端')" "1"
eq "回滚成功后单实例失败写明已完成且不再换回" \
   "$(printf '%s\n' "$rb_code" | grep -c '回滚已完成，但单实例检查未通过')" "1"
eq "cmd_verify 的返回码仍按 OP-110 显式吞掉" \
   "$(printf '%s\n' "$rb_code" | grep -c 'cmd_verify || true')" "1"

# 行为用例。本段重定义 have/nginx/pgrep/sudo/systemctl/ps，放在文件末尾，后面不再用真命令。
have() {
  case "$1" in
    nginx) [[ "${FAKE_HAVE_NGINX:-1}" == "1" ]] ;;
    pgrep) [[ "${FAKE_HAVE_PGREP:-1}" == "1" ]] ;;
    sudo) [[ "${FAKE_HAVE_SUDO:-1}" == "1" ]] ;;
    systemctl) return 0 ;;
    *) return 1 ;;
  esac
}
sudo() { shift; "$@"; }
nginx() { printf '%s\n' "$FAKE_NGINX"; }
pgrep() { printf '%s\n' "$FAKE_PGREP"; }
systemctl() {
  if [[ "${1:-}" == "show" ]]; then printf '4242'; return 0; fi
  printf 'active'
}
ps() { printf 'java\n'; }

multi_rc() {
  local rc=0
  confirmed_multi_instance >/dev/null 2>&1 || rc=$?
  printf '%s' "$rc"
}

FAKE_HAVE_NGINX=1
FAKE_HAVE_PGREP=1
FAKE_HAVE_SUDO=1
FAKE_NGINX=$'upstream klearvoy_backend {\n    server 127.0.0.1:8080;\n}'
FAKE_PGREP='4242 java -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar'
eq "单节点且单进程 → 不拦截（0）" "$(multi_rc)" "0"

FAKE_NGINX=$'upstream klearvoy_backend {\n    server 127.0.0.1:8080;\n    server 127.0.0.1:8081;\n}'
eq "upstream 两个 server → 拦截（1）" "$(multi_rc)" "1"

FAKE_NGINX=$'upstream klearvoy_backend {\n    server 127.0.0.1:8080;\n}'
FAKE_PGREP=$'4242 java -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar\n4243 java -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar'
eq "两个 java 进程 → 拦截（1）" "$(multi_rc)" "1"

FAKE_PGREP=''
eq "没有 java 进程 → 不拦截（服务可能未起）" "$(multi_rc)" "0"

FAKE_HAVE_NGINX=0
FAKE_PGREP='4242 java -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar'
eq "没有 nginx 且只有一个 java → 不拦截" "$(multi_rc)" "0"

FAKE_HAVE_NGINX=1
FAKE_NGINX='events { worker_connections 1024; }'
eq "读不到 upstream 且单进程 → 不拦截" "$(multi_rc)" "0"

FAKE_HAVE_SUDO=0
eq "非 root 且无 sudo、单进程 → 不拦截" "$(multi_rc)" "0"

FAKE_HAVE_SUDO=1
FAKE_NGINX=$'upstream klearvoy_backend {\n    server 127.0.0.1:8080;\n}'
FAKE_PGREP='4242 java -jar /opt/klearvoy/klearvoy-backend-1.0.0.jar'
assert_single_instance >/dev/null 2>&1
eq "完整断言通过时 SINGLE_INSTANCE_OK=1" "${SINGLE_INSTANCE_OK:-}" "1"

FAKE_NGINX=$'upstream klearvoy_backend {\n    server 127.0.0.1:8080;\n    server 127.0.0.1:8081;\n}'
assert_single_instance >/dev/null 2>&1 || true
eq "完整断言失败时 SINGLE_INSTANCE_OK=0" "${SINGLE_INSTANCE_OK:-}" "0"

echo
if (( fail == 0 )); then
  echo "✓ release.sh 纯逻辑单测全部通过"
else
  echo "✗ release.sh 纯逻辑单测有失败项"
fi
exit "$fail"
