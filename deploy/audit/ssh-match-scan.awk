# ssh-match-scan.awk —— 静态扫 sshd 配置里的 Match 块与认证键。
#
# 存在的理由：`sshd -T -C` 的 -C 只接受 addr / user / host / laddr / lport / rdomain
# （+ 文档化的 invalid-user），**没有 group=**。所以 `Match Group` 块对任何 -C 调用都不可见 ——
# 而 `ubuntu` 恰在 sudo 组里，`Match Group sudo` + `AllowUsers ubuntu` 正是唯一能绕过
# 全部动态检查的组合。动态矩阵抓不到的，只能静态扫。
#
# 能力边界（决定了输出语义，别指望它给「通过」）：
#   ① 读的是**原始文本**，看不到继承来的全局值 ⇒ 对 Match 块内的有效值只能给「疑似」。
#   ② `Match Group` 块的有效值**永远无法复算**（-C 没有 group 维度）⇒ 只能人工判定。
#   ③ 不跟随 Include 跳出去的文件（只报出来，由调用方保证扫描集合覆盖）。
#
# 分类三档，WIDEN 才计入「需人工」的硬判据：
#   WIDEN   —— 明确放宽（开密码面 / 开 root 口令 / 换掉钥匙来源 / 认证链里塞进口令）
#   TIGHTEN —— 明确收紧（也可能造成锁死，见 INFO）
#   NEUTRAL —— 改了认证面但方向取决于上下文（全局 AllowUsers 是收窄、Match 内是追加）
#
# 分类器自己踩过两次假绿，别再「简化」它：
#   ① 用大写模式匹配 ⇒ 全小写写法（完全合法）一行都不命中 ⇒ 无输出 ⇒ 判绿
#   ② 只扫主配置 ⇒ sshd_config.d/ 里的加固 drop-in 完全没看

BEGIN {
    # 13 项固定键清单 —— 改动这里必须同步 deploy/tests/ssh-match-scan.test.sh 的期望集合，
    # 那边的 fixture 会逐个键喂一次，少一个就红。
    NKEYS = split("allowusers denyusers allowgroups denygroups " \
                  "authorizedkeysfile authorizedkeyscommand authorizedkeyscommanduser " \
                  "passwordauthentication permitrootlogin authenticationmethods " \
                  "pubkeyauthentication kbdinteractiveauthentication permitemptypasswords", K, " ")
    for (i = 1; i <= NKEYS; i++) KNOWN[K[i]] = 1

    mb = 0; hits = 0; widen = 0
    pf = ""; blk = ""; mline = 0; bhits = 0
    lockpk = 0; lockpw = 0; lockki = 0; lockhb = 0; lockgss = 0
    noverify = 0; ugroup = 0; uversion = 0
}

# 一个 Match 块结束时结算：块内没有认证键要说出来（否则读的人以为漏扫了）；
# 三键同时 no 要报「疑似锁死」；不可复算的块要**自带补完命令**。
# 锁死判定的前提：`HostbasedAuthentication` / `GSSAPIAuthentication` 全局为 no（Ubuntu 默认）。
# 若某个 Match 把它们设成 yes，那本身就是一条放宽（调用方退 1 会先抓到）⇒ 抑制锁死 INFO，
# 免得同一件事报两遍、且方向相反。
function flush(   ) {
    if (mline == 0) return
    if (bhits == 0) {
        printf "INFO     %s:%d  %s  | 块内无认证键，不影响 SSH 入口\n", pf, mline, blk
        return
    }
    if (lockpk && lockpw && lockki && !lockhb && !lockgss) {
        printf "INFO     %s:%d  %s  | 疑似锁死：块内 pubkey/password/kbdinteractive 同时 no" \
               "（前提是 hostbased/gssapi 全局 no；静态看不到全局继承值，须人工判定）\n", pf, mline, blk
    }
    # 「不可复算」≠「不可判定」：-C 算不出来，但人工能补完。所以必须把命令一起吐出来 ——
    # 只说「需人工判定」的清单，第二次就没人看了。
    if (noverify) {
        printf "NEED-HUMAN %s:%d  %s\n", pf, mline, blk
        printf "  不可 -C 复算的维度: %s\n", udim
        if (ugroup) {
            # ⚠️ 必须用 `id -Gn`，不能用 `getent group`：后者只列**附加组**成员，
            #    主组成员只体现在 /etc/passwd 第 4 字段 GID 上 ⇒ 主组恰为 sudo 时会漏报，
            #    读成「不匹配 ⇒ PASS」，而实际生效。（补完命令自身假绿，第 10 次同一个病。）
            printf "  补完: id -Gn <user>          # 权威：主组 + 附加组一并解析（别用 getent group）\n"
            printf "        awk -F: -v gid=$(getent group %s | cut -d: -f3) '$4==gid{print $1}' /etc/passwd\n", grp
            printf "  反例: getent group ubuntu 成员字段为空、而 id -Gn ubuntu 含自身" \
                   " ⇒ 证明主组不进 /etc/group 成员字段（用现成账号，别在生产建号）\n"
            printf "  判定: id -Gn <user> 含 %s ⇒ 该块对该用户生效 ⇒ 含放宽性赋值即 FAIL\n", grp
            printf "        id -Gn 报错（用户名拼错/已删）⇒ UNDETERMINED，**不是** PASS\n"
        }
        if (uversion) {
            # `man sshd_config(5)`: "The Version keyword matches against the version string of sshd(8)"。
            # ⇒ 比的是**服务端**版本，对给定二进制是常量条件：该块对所有连接要么全生效、要么全不生效，
            #    没有 per-connection 变数，也不存在「攻击者自称匹配」。
            printf "  补完: sshd -V 2>&1 | awk '{print $1}'   # 例 OpenSSH_10.0p2，与 Match pattern 比对\n"
            printf "  判定: 匹配且块内含放宽性赋值 ⇒ FAIL；不匹配 ⇒ 该块不生效\n"
            printf "  保留: pattern 含 */?/多值/范围 ⇒ 通配语义未断言，标「需人工」，不得自动 PASS\n"
        }
    }
}

function classify(key, val,   v) {
    v = tolower(val)
    sub(/[[:space:]].*$/, "", v)          # 只取第一个词
    if (key == "denyusers" || key == "denygroups") return "TIGHTEN"
    if (key == "allowusers" || key == "allowgroups")
        return (mline > 0) ? "WIDEN" : "NEUTRAL"     # Match 内是追加（放宽），全局是收窄
    if (key == "authorizedkeysfile" || key == "authorizedkeyscommand" || key == "authorizedkeyscommanduser")
        return "WIDEN"                                # 换掉钥匙来源 = 认证面变更
    if (key == "authenticationmethods")
        return (v ~ /password|keyboard-interactive/) ? "WIDEN" : "TIGHTEN"
    if (key == "permitrootlogin") return (v == "yes") ? "WIDEN" : "TIGHTEN"
    if (key == "pubkeyauthentication") return (v == "no") ? "TIGHTEN" : "NEUTRAL"
    if (v == "yes") return "WIDEN"
    if (v == "no") return "TIGHTEN"
    return "WIDEN"                                    # 未知取值：fail-safe 算放宽
}

FNR == 1 { flush(); pf = FILENAME; blk = ""; mline = 0; bhits = 0; lockpk = lockpw = lockki = lockhb = lockgss = 0 }

{
    low = tolower($0)
    sub(/[[:space:]]*#.*$/, "", low)                  # 去行尾注释
    sub(/^[[:space:]]+/, "", low); sub(/[[:space:]]+$/, "", low)
    if (low == "") next

    if (low ~ /^match[[:space:]]/) {
        flush()
        blk = $0; mline = FNR; bhits = 0; lockpk = lockpw = lockki = lockhb = lockgss = 0
        mb++
        # 标 BLOCKU（unverifiable）：该块的**有效值无法用 -C 复算**，调用方必须据此强制人工判定、
        # 不得给「通过」。判据是机制而不是名单 —— 只要块里出现 -C 不支持的维度就算。
        # `group` 是已确认的（-C 无 group=）；`version` 未实测，按 fail-safe 一并算进去。
        noverify = (low ~ /group|version/) ? 1 : 0
        # ⚠️ 用**标志位**而不是拿 udim 字符串再做 ~ 匹配：awk 的 ~ 区分大小写，
        #    udim 里存的是 "Group"，`udim ~ /group/` 恒不命中 ⇒ 补完命令分支永远不执行。
        #    这个坑与扫描器本身的「大小写假绿」是同一个病，只是换了个位置复发。
        ugroup = (low ~ /group/) ? 1 : 0
        uversion = (low ~ /version/) ? 1 : 0
        udim = ""
        if (ugroup)   udim = "Group"
        if (uversion) udim = (udim == "" ? "" : udim ",") "Version"
        grp = ""
        if (match(low, /group[[:space:]]+/)) {
            grp = substr(low, RSTART + RLENGTH)
            sub(/[[:space:]].*$/, "", grp)
        }
        if (noverify) printf "BLOCKU   %s:%d  %s\n", FILENAME, FNR, blk
        else          printf "BLOCK    %s:%d  %s\n", FILENAME, FNR, blk
        next
    }

    if (low ~ /^include[[:space:]]/) {
        printf "INFO     %s:%d  Include %s  | 确认该路径已在扫描集合内，否则本报告覆盖不全\n", \
               FILENAME, FNR, substr(low, 9)
        next
    }

    if (match(low, /[[:space:]=]/)) {
        key = substr(low, 1, RSTART - 1)
        val = substr(low, RSTART + 1)
    } else {
        key = low; val = ""
    }
    sub(/^[[:space:]=]+/, "", val)

    # 锁死判定的前提键：不在 13 项固定清单里（它们不是"认证面变更"而是"额外认证方式"），
    # 但必须在 KNOWN 过滤**之前**取到，否则锁死 INFO 会误报。
    if (key == "hostbasedauthentication" && tolower(val) ~ /^yes/) { lockhb = 1;  next }
    if (key == "gssapiauthentication"    && tolower(val) ~ /^yes/) { lockgss = 1; next }

    if (!(key in KNOWN)) next

    hits++; bhits++; SEEN[key] = 1
    cls = classify(key, val)
    if (cls == "WIDEN") widen++
    if (key == "pubkeyauthentication"          && tolower(val) ~ /^no/) lockpk = 1
    if (key == "passwordauthentication"        && tolower(val) ~ /^no/) lockpw = 1
    if (key == "kbdinteractiveauthentication"  && tolower(val) ~ /^no/) lockki = 1

    where = (mline > 0) ? sprintf("在 %s:%d", pf, mline) : "全局"
    printf "%-8s %s:%d  %s %s  | %s\n", cls, FILENAME, FNR, key, val, where
}

END {
    flush()
    # 两个数故意分开，语义不同、不能合并：
    #   keys_defined   = 分类器的固定键清单大小（常量）。调用方据此校验「分类器没被改坏」。
    #   keys_classified = 本次真正产出分类结果的键数（随配置变化）。全键 fixture 上必须 == 13。
    # 若只报前者，它在任何输入下都恒等于 13，等于常量、证明不了任何事。
    absent = ""; nseen = 0
    for (i = 1; i <= NKEYS; i++) {
        if (K[i] in SEEN) nseen++
        else absent = absent " " K[i]
    }
    printf "TALLY match_blocks=%d auth_hits=%d keys_defined=%d keys_classified=%d widen=%d\n", \
           mb, hits, NKEYS, nseen, widen
    if (absent != "") printf "INFO     -  | 本次输入中未出现的固定键：%s\n", absent
}
