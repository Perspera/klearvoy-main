<#
.SYNOPSIS
  Klearvoy 本地一键上线编排（Windows / PowerShell 5.1+）。

.DESCRIPTION
  职责分工（有意如此，别把两边合并）：

    本脚本（本地）  = 构建 + 上传 + 编排。因为 `next build` 需要 >1GB 内存，
                      而服务器只有 1GB —— **构建只能在本地做**，这是硬约束。
    远端 release.sh = 备份 + 换入 + 重启 + 核验 + 失败自动回滚。它可单独重跑，
                      所以"线上出问题时你手边总有一个能跑的东西"。

  破坏性迁移的判定**只在远端 release.sh 里做一份**。本脚本不重实现，
  而是上传后调 `release.sh plan` 取权威结论 —— 两处口径迟早会漂移，
  而漂移的后果是"本地说没事、服务器说有事"这类最难查的不一致。

.PARAMETER Command
  deploy  构建 + 上传 + 上线（默认流程）
  plan    只上传 jar 并跑远端只读预检，不做任何改动
  init    首次部署：上传脚本/配置，远端做系统初始化
  verify  只跑远端核验
  status  远端状态速查
  rollback 远端回滚到上一次备份
  help    显示帮助

.EXAMPLE
  # 最常用：一键上线（会跑测试门禁，含破坏性迁移时需显式 -AllowDestructive）
  ./deploy/release.ps1 deploy

  # 赶时间、且确认无破坏性迁移
  ./deploy/release.ps1 deploy -SkipTests

  # 只看"这次上线会跑哪些迁移"，不做任何改动
  ./deploy/release.ps1 plan

.NOTES
  连接信息放 `deploy/local.env`（已 gitignore），也可用命令行参数覆盖。
  前端生产构建变量放 `klearvoy-web/.env.production.local`（Next.js 原生支持，已 gitignore）。
#>
[CmdletBinding()]
param(
    # 不用 [ValidateSet] 限定取值：那样写错的子命令会在**参数绑定阶段**就被拒，
    # 脚本体还没跑、trap 也没生效，用户只会看到 exit=1 而看不到任何提示。
    # 这里收下任意字符串，在下面的 switch 里给出可读报错。
    [Parameter(Position = 0)]
    [string]$Command = 'help',

    # ---- 连接（默认取 deploy/local.env）----
    [string]$Server,
    [string]$SshUser,
    [int]$SshPort = 0,
    [string]$IdentityFile,
    [string]$RemoteDir,

    # ---- 行为开关 ----
    [switch]$AllowDestructive,   # 透传给远端：允许破坏性迁移（有备份才用）
    [switch]$SkipTests,          # 跳过测试门禁
    [switch]$SkipBackend,
    [switch]$SkipFrontend,
    # 跳过静态资源包（i18n/ + public/ + 三个配置文件）。用于「本轮没动静态资源、且上传带宽很差」：
    # 这个包有 73MB，实测上行只有 ~14 KB/s，不跳的话一次发版要多花一个多小时。
    # ⚠️ 跳过后远端 `sync_web_assets` 会明确 WARN「本轮不同步」，不是静默跳过。
    [switch]$SkipAssets,
    [switch]$ForceNpmCi,         # 远端强制 npm ci。升 Next 大/小版本必须加；lock 与已装 next 不一致时远端也会自动开
    [switch]$NoUpload,           # 跳过构建与上传，直接用服务器 incoming/ 里已有的产物
    [switch]$DryRun,             # 透传给远端 --dry-run
    [switch]$Yes,                # 透传给远端 --yes
    [int]$Keep = 0,              # 透传给远端 --keep
    [int]$KeepRollback = 0,      # 透传给远端 --keep-rollback（回滚槽位保留份数）
    [string]$OutDir              # 本地暂存目录（默认 .workbuddy-ai/tmp/release）
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# =============================================================================
# 输出
# =============================================================================
$script:StepNo = 0
$script:LastRemoteRc = 0      # 最近一次远端命令的退出码（见 Invoke-Remote 注释）
$script:LastNativeRc = 0      # 最近一次经 Invoke-RemoteTool 调用的退出码
$script:Utf8 = [System.Text.Encoding]::UTF8   # 远端一律 UTF-8；见 Invoke-RemoteTool 注释

function Write-Log  { param([string]$m) Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
function Write-Step { param([string]$m) $script:StepNo++; Write-Host ''; Write-Host ("=== [{0}] {1} ===" -f $script:StepNo, $m) -ForegroundColor Cyan }
function Write-Ok   { param([string]$m) Write-Host ("  OK   {0}" -f $m) -ForegroundColor Green }
function Write-Warn2{ param([string]$m) Write-Host ("  WARN {0}" -f $m) -ForegroundColor Yellow }
function Write-Err2 { param([string]$m) Write-Host ("  ERR  {0}" -f $m) -ForegroundColor Red }
function Fail       { param([string]$m) Write-Err2 $m; $script:FailPrinted = $true; throw $m }
$script:FailPrinted = $false

# 统一出口：Fail 已经把可读消息打出来了，这里只负责干净退出（exit 1），
# 别把 PowerShell 的堆栈噪音倒给用户。真正"没预料到"的异常仍然打印位置信息，
# 否则调试时连哪儿炸的都不知道。
trap {
    if (-not $script:FailPrinted) {
        Write-Host ''
        Write-Err2 ("未预期的错误：" + $_.Exception.Message)
        Write-Host ($_.InvocationInfo.PositionMessage) -ForegroundColor DarkGray
    }
    exit 1
}

# =============================================================================
# 外部命令封装
# =============================================================================
function Assert-Tool {
    param([string]$Name, [string]$Hint)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        Fail "找不到命令 '$Name'。$Hint"
    }
}

# 运行外部命令；输出直接透传给用户（不吞日志），非零退出即抛错。
# ⚠️ PowerShell 5.1 不会因为原生命令非零退出而抛异常，必须显式查 $LASTEXITCODE。
# ⚠️ 本函数**不返回值**：PowerShell 会把函数体里所有未被捕获的输出都当作返回值，
#    末尾写 `return 0` 会让每次调用都往控制台多打一个 `0`。需要退出码的调用方
#    自己读 $LASTEXITCODE。
# ⚠️ 子进程的 stdout **必须显式改道到宿主（`| Out-Host`）**，不能留在成功流里（OP-106）。
#    留在成功流里的后果不是"多打印几行"，而是**污染调用方的返回值**：`Build-Backend` 这类
#    函数是用 `$jarPath = Build-Backend` 捕获的，于是 Maven 的整段日志会变成返回值的一部分，
#    一路传成"jar 路径"。2026-09-23 实测：`./deploy/release.ps1 plan` 在第 [8] 步炸在
#    `Get-LocalSha256`，而报错原文里引号内的"驱动器名"就是 Maven 的输出 ——
#    找不到驱动器。名为"[INFO] Scanning for projects... [INFO]  [INFO] -------------------< com.klearvoy"…
#    难查的原因有两个：① 症状与根因隔了 3 层调用，报错行完全指不到这里；② PowerShell 5.1 把
#    **数组绑到 `[string]` 参数时用空格拼成一整串、且不报错**，于是失败看起来像"路径写错了"
#    而不是"类型错了"。（这一条已在 PowerShell 5.1 上实测。）
#    `| Out-Host` 同时满足两件事：日志照样实时打到控制台 + 本函数的成功流保持为空。
#    守卫：`node scripts/check-ps-native-output.mjs`（CI 的 deploy job 会跑）。
#
# ⚠️ **子进程的输出编码不是一回事，别一律对待**（2026-09-24 字节级实测）：
#    `[Console]::OutputEncoding` 是 PowerShell **解码**子进程 stdout 用的编码，而各子进程
#    实际吐什么编码**由它自己决定**，与父进程的 chcp **无关**：
#      · **node / npm（vitest 等）**：永远吐 **UTF-8**。实测同一 node 命令在 chcp=936 与
#        chcp=65001 下 stdout **逐字节相同**（`e9 80 9a e8 bf 87` = 「通过」的 UTF-8）。
#        而 PS 5.1 默认按 GBK 解 → `鉁?娴嬭瘯`（`鉁?` 就是 U+2714 ✔ 被 GBK 读出来的样子）。
#      · **Maven（java）**：跟**控制台码页**走。实测默认码页下它的中文正是 **GBK**
#        （按 UTF-8 读是乱码、按 GBK 读是「某些输入文件使用或覆盖了已过时的 API」）；
#        而 `chcp 65001` 下它的中文**直接消失**（Maven 检测到码页后改了输出形态）。
#    ⇒ **两者要相反处理**：npm 那几次要切 UTF-8，Maven **绝对不能**切。
#    这正是本函数要 `-Utf8Output` 开关、而不是无条件切编码的原因。
function Invoke-External {
    param(
        [Parameter(Mandatory)][string]$Exe,
        [Parameter(Mandatory)][string[]]$Arguments,
        [Parameter(Mandatory)][string]$What,
        [string]$WorkingDirectory,
        # 子进程输出是 UTF-8 时打开（node/npm 系）。Maven 等跟控制台码页的**不要**打开。
        [switch]$Utf8Output
    )
    Write-Log ("$What`n         > $Exe $($Arguments -join ' ')")
    $pushed = $false
    if ($WorkingDirectory) { Push-Location $WorkingDirectory; $pushed = $true }
    $enc0 = $null
    $encChanged = $false
    try {
        if ($Utf8Output) {
            try {
                $enc0 = [Console]::OutputEncoding
                [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
                $encChanged = $true
            } catch {
                # 与 Invoke-RemoteTool 同判据：这只是"中文显示得对不对"，不该让上线流程挂掉。
                Write-Warn2 "无法把控制台输出编码切到 UTF-8（$($_.Exception.Message)）：$What 的中文可能显示为乱码"
            }
        }
        # `| Out-Host` 不能省：见上方注释（OP-106）。少了它，本函数的成功流就是子进程的
        # 全部 stdout，任何 `$x = <调用了本函数的函数>` 都会被污染。
        & $Exe @Arguments | Out-Host
        $rc = $LASTEXITCODE
    } finally {
        if ($encChanged) { try { [Console]::OutputEncoding = $enc0 } catch { } }
        if ($pushed) { Pop-Location }
    }
    if ($rc -ne 0) {
        Fail "$What 失败（exit=$rc）"
    }
}

# =============================================================================
# env 文件解析（KEY=VALUE；值可带引号；忽略 # 注释）
# =============================================================================
function Read-EnvMap {
    param([Parameter(Mandatory)][string]$Path)
    $map = @{}
    if (-not (Test-Path -LiteralPath $Path)) { return $map }
    foreach ($raw in (Get-Content -LiteralPath $Path -Encoding UTF8)) {
        $line = $raw.Trim()
        if ($line -eq '' -or $line.StartsWith('#')) { continue }
        $i = $line.IndexOf('=')
        if ($i -lt 1) { continue }
        $k = $line.Substring(0, $i).Trim()
        $v = $line.Substring($i + 1).Trim()
        if ($v.Length -ge 2) {
            if (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'"))) {
                $v = $v.Substring(1, $v.Length - 2)
            }
        }
        $map[$k] = $v
    }
    return $map
}

function Assert-EnvProdReady {
    param([Parameter(Mandatory)][string]$Path)
    # 在**跑任何远端动作之前**校验本地 env.prod：缺项/空值在服务器上要等 init 跑到
    # 「建库建用户」才炸，而那时 apt upgrade / swap 都做完了（2026-09-23 实测：6 个空值
    # 一路跑到第 [10] 步，且一次只报一个）。
    # 判据与远端 release.sh 的 env_required_problems() 保持一致；**远端仍是权威**
    # （手工 `release.sh init --env-file …` 的路径不经过这里）。
    $required = @(
        'DB_USERNAME', 'DB_PASSWORD', 'OSS_ENDPOINT', 'OSS_BUCKET_NAME',
        'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET', 'JWT_SECRET', 'CORS_ALLOWED_ORIGINS'
    )
    $map = Read-EnvMap -Path $Path
    $problems = @()
    foreach ($k in $required) {
        if (-not $map.ContainsKey($k) -or [string]::IsNullOrWhiteSpace($map[$k])) { $problems += "$k=空" }
    }
    if ($map['JWT_SECRET'] -and $map['JWT_SECRET'].Length -lt 32) {
        $problems += "JWT_SECRET 仅 $($map['JWT_SECRET'].Length) 字符（HS256 要求 >= 32，否则首次签发 token 时抛 WeakKeyException）"
    }
    if ($map['DB_PASSWORD']) {
        foreach ($c in @("'", '\', '#')) {
            if ($map['DB_PASSWORD'].Contains($c)) {
                $problems += "DB_PASSWORD 含 $c（要拼进 SQL，转义易错，见《部署手顺》4.2）"
                break
            }
        }
    }
    if ($problems.Count -gt 0) {
        $list = ($problems | ForEach-Object { "  - $_" }) -join "`n"
        Fail @"
deploy/env.prod 有问题，已在上传前中止（否则要等服务器跑完 apt/swap 才失败）：
$list

填好后重跑：./deploy/release.ps1 init -Yes
模板见 deploy/env.prod.example。
"@
    }
    if (-not $map['OSS_PRIVATE_BUCKET_NAME']) {
        Write-Warn2 'env.prod 未设 OSS_PRIVATE_BUCKET_NAME —— 含密钥/凭据的敏感文档将无法上传（不阻断部署）'
    }
    Write-Ok "env.prod 必填项齐备且非空（$($required.Count) 项）"
}

# =============================================================================
# 路径
# =============================================================================
$RepoRoot = Split-Path -Parent $PSScriptRoot          # deploy/ 的上一级
$BackendDir = Join-Path $RepoRoot 'klearvoy-backend'
$WebDir = Join-Path $RepoRoot 'klearvoy-web'
if (-not $OutDir) { $OutDir = Join-Path $RepoRoot '.workbuddy-ai/tmp/release' }

$LocalEnvFile = Join-Path $PSScriptRoot 'local.env'
$JarName = 'klearvoy-backend-1.0.0.jar'               # = pom 的 artifactId-version
$NextTarName = 'next-build.tar.gz'
$AssetsTarName = 'web-assets.tar.gz'

# =============================================================================
# 连接配置：local.env → 命令行覆盖
# =============================================================================
function Resolve-Connection {
    $cfg = Read-EnvMap -Path $LocalEnvFile

    if (-not $Server)     { $Server     = $cfg['DEPLOY_HOST'] }
    if (-not $SshUser)    { $SshUser    = $cfg['DEPLOY_USER'] }
    if ($SshPort -eq 0)   { $SshPort    = if ($cfg.ContainsKey('DEPLOY_PORT') -and $cfg['DEPLOY_PORT']) { [int]$cfg['DEPLOY_PORT'] } else { 22 } }
    if (-not $IdentityFile) { $IdentityFile = $cfg['DEPLOY_KEY'] }
    if (-not $RemoteDir)  { $RemoteDir  = if ($cfg.ContainsKey('DEPLOY_REMOTE_DIR') -and $cfg['DEPLOY_REMOTE_DIR']) { $cfg['DEPLOY_REMOTE_DIR'] } else { '/opt/klearvoy' } }

    if (-not $Server) {
        Fail @"
没有服务器地址。请二选一：
  1) 创建 deploy/local.env（已 gitignore），内容示例见 deploy/local.env.example：
       DEPLOY_HOST=你的服务器IP或域名
       DEPLOY_USER=root
       DEPLOY_KEY=C:\Users\you\.ssh\id_ed25519
  2) 命令行传入：-Server <ip> [-SshUser root] [-IdentityFile <key>]
"@
    }
    if (-not $SshUser) { $SshUser = 'root' }
    $script:SshHost = $Server
    $script:SshUser = $SshUser
    $script:SshPort = $SshPort
    $script:IdentityFile = $IdentityFile
    $script:RemoteDir = $RemoteDir
    $script:RemoteIncoming = "$RemoteDir/incoming"
    $script:RemoteScript = "$RemoteDir/release.sh"
}

# =============================================================================
# SSH / SCP
# =============================================================================

# 远端调用（ssh / scp）的**唯一出口**：本仓所有 ssh/scp 都必须从这里走。
# 它替调用方扛两件本机环境特有的脏活，缺一样 `plan` 都跑不完（OP-107）：
#
# ① 编码口径 —— 本机控制台默认 GBK，远端一律 UTF-8。
#    `[Console]::OutputEncoding` 在本机实测是 `gb2312` / 代码页 936，而 PowerShell 5.1
#    正是用它来**解码**子进程的 stdout/stderr。远端 `release.sh` 的中文是 UTF-8，
#    按 GBK 解就成了 `鏈涓婄嚎浼氭墽琛?4 涓?*鐮村潖鎬ц縼绉?*锛歏8__…`（2026-09-23 真机原文）。
#    判据不是"看着像乱码"，而是**可逆性**：把看到的那串按 GBK 编回字节、再按 UTF-8 解，
#    能读出 `上线会执`、`破坏性迁` 这些真汉字 —— 反向成立才说明方向是"UTF-8 被当 GBK 读"。
#    ⚠️ 只在远端调用前后改口径、并在 finally 里恢复：本地构建（Maven / npm）的输出走的是
#    平台编码（Windows 上 Java 默认 `file.encoding` 也是 GBK），一起切成 UTF-8 反而会把
#    它们的中文弄花 —— 这也是**不**把 `Invoke-External` 一起并进来的原因。
#
# ② 别让 stderr 中断本地流程 —— 全局 `$ErrorActionPreference = 'Stop'` + `2>&1`。
#    `2>&1` 会把原生命令的 stderr 提升成 ErrorRecord；EAP=Stop 下**第一条 stderr 就终止**
#    整个调用（异常类型 `RemoteException`、FQEID `NativeCommandError`，`Message` 就是那行
#    stderr 原文 —— 真机 trap 打出的"未预期的错误：<stderr 原文>"正是这个形状）。
#    而远端把"需要人工确认"写在 stderr 上是**正常设计**（`check_pending_migrations` 的
#    "本次上线会执行 N 个破坏性迁移"就走 `err`），于是 `Get-RemotePlan` 里那句
#    `$lines = & ssh @a 2>&1` 一抛，**后面的 `PLAN_*` 解析根本没机会跑**。
#    ⚠️ 反证：`Invoke-External`（Maven / npm）用的是 `| Out-Host`、**没有** `2>&1`，
#    而 npm 往 stderr 写警告是常态 —— 第 [8] 步照样跑过。所以"抛"是 `2>&1` 带来的，
#    不是"有 stderr 就抛"。修法因此是"把 stderr 并进来 + 放宽 EAP"，**不是**"把 stderr 丢掉"
#    （丢掉就看不见远端让我们先备份的那句警告了）。
#
# 输出形态：
#   不带 -Capture：直接流式打到宿主（长任务能实时看进度，不会攒到最后一起吐）。
#   带 -Capture  ：返回**字符串数组**（stderr 已并入）；退出码放 `$script:LastNativeRc`
#                 —— 与 `$script:LastRemoteRc` 同套路，避免"函数返回值被退出码污染"。
# 守卫：`node scripts/check-ps-native-output.mjs` 的 R3 / R4（CI 的 deploy job 会跑）。
function Invoke-RemoteTool {
    param(
        [Parameter(Mandatory)][string]$Exe,
        [Parameter(Mandatory)][string[]]$Arguments,
        [switch]$Capture
    )
    $enc0 = $null
    try { $enc0 = [Console]::OutputEncoding } catch { }
    $eap0 = $ErrorActionPreference
    $encChanged = $false
    try {
        try {
            [Console]::OutputEncoding = $script:Utf8
            $encChanged = $true
        } catch {
            # 输出被重定向到文件/管道时控制台句柄可能无效。这只是"中文显示得对不对"，
            # 不该让整个上线流程挂掉 —— 降级为警告后继续。
            Write-Warn2 "无法把控制台输出编码切到 UTF-8（$($_.Exception.Message)）：远端中文可能显示为乱码"
        }
        # 见上方 ②：EAP=Stop + 2>&1 会让第一条 stderr 终止整个调用。
        $ErrorActionPreference = 'Continue'
        # `[string]$_` 把 ErrorRecord（stderr）压成它的 Message 文本，与 stdout 行同型，
        # 后面 `-match '^PLAN_VERDICT='` 这类判断才不会因为对象类型不同而失手。
        if ($Capture) {
            $out = @(& $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ })
            $script:LastNativeRc = $LASTEXITCODE
            return $out
        }
        & $Exe @Arguments 2>&1 | ForEach-Object { [string]$_ } | Out-Host
        $script:LastNativeRc = $LASTEXITCODE
    } finally {
        # 恢复是"尽力而为"：每次调用开头都会重设，所以这里失败最多影响两次调用之间
        # 本地命令的中文显示，不值得把整个流程炸掉。
        if ($encChanged) { try { [Console]::OutputEncoding = $enc0 } catch { } }
        $ErrorActionPreference = $eap0
    }
}

function New-SshArgs {
    $a = @('-p', "$($script:SshPort)",
           '-o', 'BatchMode=yes',                 # 只走公钥；失败要快、要响，别卡在密码提示
           '-o', 'StrictHostKeyChecking=accept-new',
           '-o', 'ConnectTimeout=15',
           '-o', 'ServerAliveInterval=15')
    if ($script:IdentityFile) { $a += @('-i', $script:IdentityFile) }
    return $a
}

# 远端执行。默认非零即抛错。
# ⚠️ 退出码放在 $script:LastRemoteRc 里而不是 return：PowerShell 的函数会把所有
#    未捕获输出都当返回值，`return $rc` 会让每次以语句形式调用时都多打一行 `0`。
function Invoke-Remote {
    param(
        [Parameter(Mandatory)][string]$RemoteCommand,
        [switch]$AllowFail,
        [switch]$Quiet
    )
    $a = New-SshArgs
    $a += "$($script:SshUser)@$($script:SshHost)"
    $a += $RemoteCommand
    if ($Quiet) { $a = @('-q') + $a }
    Write-Log ("远端: {0}" -f $RemoteCommand)
    # 走统一出口（OP-107）：编码口径 + 不让远端 stderr 中断本地流程，都收在 Invoke-RemoteTool 里。
    # 它同时满足 OP-106 的"输出必须显式改道"——内部是 `… | Out-Host`，本函数成功流保持为空，
    # 于是将来有人写 `$out = Invoke-Remote …` 也不会把远端整段日志当成返回值。
    Invoke-RemoteTool -Exe 'ssh' -Arguments $a
    $script:LastRemoteRc = $script:LastNativeRc
    if ($script:LastRemoteRc -ne 0 -and -not $AllowFail) {
        Fail "远端命令失败（exit=$($script:LastRemoteRc)）：$RemoteCommand"
    }
}

function Copy-ToRemote {
    param(
        [Parameter(Mandatory)][string]$LocalPath,
        [Parameter(Mandatory)][string]$RemotePath
    )
    if (-not (Test-Path -LiteralPath $LocalPath)) { Fail "本地文件不存在：$LocalPath" }
    # `-C` 压缩：`.next` 里的 JS/CSS/HTML 能压 3-5 倍；jar 本身已压缩，压缩无害。
    # 这条链路实测上传只有 ~14 KB/s（Vultr 法兰克福），压缩是唯一不换网络就能提速的手段。
    $a = @('-C', '-P', "$($script:SshPort)", '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=15')
    if ($script:IdentityFile) { $a += @('-i', $script:IdentityFile) }
    $a += $LocalPath
    $a += "$($script:SshUser)@$($script:SshHost):$RemotePath"
    $sizeMb = [math]::Round((Get-Item -LiteralPath $LocalPath).Length / 1MB, 1)
    Write-Log ("上传 {0} ({1} MB) → {2}:{3}" -f (Split-Path -Leaf $LocalPath), $sizeMb, $script:SshHost, $RemotePath)
    # 同 OP-106 / OP-107：走统一出口 —— 输出显式改道到宿主，编码与 stderr 一并交给它
    Invoke-RemoteTool -Exe 'scp' -Arguments $a
    if ($script:LastNativeRc -ne 0) { Fail "上传失败：$LocalPath → $RemotePath" }
}

# 远端 sha256（用于"内容没变就跳过上传"）
# ⚠️ 必须先把参数数组存进变量再用 @变量 展开；写成 `& ssh @(New-SshArgs) ...` 是错的 ——
#    `@(...)` 是数组子表达式，会把整个数组当成**一个**参数传进去。
function Get-RemoteSha256 {
    param([Parameter(Mandatory)][string]$RemotePath)
    $a = New-SshArgs
    $a += "$($script:SshUser)@$($script:SshHost)"
    $a += "sha256sum '$RemotePath' 2>/dev/null | cut -d' ' -f1"
    # 走统一出口（OP-107）。⚠️ 出口会把 stderr 并进返回值，所以这里**按哈希形状挑行**，
    # 不能像原来那样"取第一行"—— 否则远端报个错，"第一行"就是那句错误文本，会被当成哈希。
    # 挑不到就返回 $null：`Push-Artifact` 判 `if ($remoteHash -and …)`，方向是"重新上传"。
    $out = Invoke-RemoteTool -Exe 'ssh' -Arguments $a -Capture
    if ($script:LastNativeRc -ne 0 -or -not $out) { return $null }
    return ($out | Where-Object { $_ -match '^[0-9a-f]{64}$' } | Select-Object -First 1)
}

function Get-LocalSha256 {
    param([Parameter(Mandatory)][string]$Path)
    # ⚠️ 先判存在再算哈希（OP-106）。`Get-FileHash -LiteralPath` 对不存在的路径**不报"路径错"**：
    #    Resolve-Path 先失败（只留一条非终止性错误），取 `.Hash` 时才抛
    #    "在此对象上找不到属性 Hash" —— 报错完全不指向"这个路径是错的"。
    #    ⚠️ 必须先挡空串：`Test-Path -LiteralPath ''` 自己会抛 ParameterBindingValidationException，
    #    而且 `-ErrorAction SilentlyContinue` **压不住**它（那是参数**绑定**校验错误，不是动作偏好），
    #    于是"防御"会变成新的噪音源。`[string]::IsNullOrWhiteSpace` 先短路掉这一支。
    if ([string]::IsNullOrWhiteSpace($Path) -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        $shown = $Path
        if (-not $shown) { $shown = '(空字符串)' }
        if ($shown.Length -gt 160) { $shown = $shown.Substring(0, 160) + '…（已截断）' }
        Fail "找不到本地文件：$shown"
    }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower()
}

# =============================================================================
# 前置检查
# =============================================================================
function Assert-Preflight {
    Write-Step '本地前置检查'
    foreach ($t in @(
        @{ n = 'ssh';  h = 'Windows 可选功能里勾上"OpenSSH 客户端"。' },
        @{ n = 'scp';  h = '随 OpenSSH 客户端一起装。' },
        @{ n = 'node'; h = '需要 Node 20+ 构建前端。' },
        @{ n = 'npm';  h = '随 Node 一起装。' },
        @{ n = 'tar';  h = 'Windows 10+ 自带 bsdtar。' }
    )) { Assert-Tool -Name $t.n -Hint $t.h }

    if (-not (Test-Path -LiteralPath $BackendDir)) { Fail "找不到后端目录：$BackendDir" }
    if (-not (Test-Path -LiteralPath $WebDir)) { Fail "找不到前端目录：$WebDir" }

    # mvnw 需要 JAVA_HOME 或 PATH 里有 java；提前判，别等构建到一半才炸
    $mvnw = Join-Path $BackendDir 'mvnw.cmd'
    if (-not (Test-Path -LiteralPath $mvnw)) { Fail "找不到 $mvnw" }
    if (-not (Get-Command 'java' -ErrorAction SilentlyContinue) -and -not $env:JAVA_HOME) {
        Write-Warn2 'PATH 里没有 java 且 JAVA_HOME 未设置 —— mvnw 可能起不来'
    }
    Write-Ok '工具链与目录结构就绪'

    # 连通性：连不上就别往下走了（后面每一步都要 ssh）
    Write-Step '服务器连通性'
    Write-Log "目标 $($script:SshUser)@$($script:SshHost):$($script:SshPort)，远端目录 $($script:RemoteDir)"
    Invoke-Remote -RemoteCommand "echo CONNECTED; id -un; test -d '$($script:RemoteDir)' && echo REMOTE_DIR_OK || echo REMOTE_DIR_MISSING" -AllowFail
    if ($script:LastRemoteRc -ne 0) {
        Fail @"
连不上服务器（exit=$($script:LastRemoteRc)）。逐项确认：
  · 地址/端口/用户对不对（-Server / -SshUser / -SshPort，或 deploy/local.env）
  · 公钥登录是否配好：本脚本用 BatchMode=yes，**不接受密码交互**
      测试：ssh $($script:SshUser)@$($script:SshHost) 'echo ok'
  · 私钥路径（-IdentityFile），Windows 上私钥权限过宽时 ssh 会直接拒绝
"@
    }
}

# =============================================================================
# 测试门禁
# =============================================================================
function Invoke-Gates {
    if ($SkipTests) { Write-Step '测试门禁'; Write-Warn2 '按 -SkipTests 跳过'; return }

    if (-not $SkipBackend) {
        Write-Step '门禁：后端测试（./mvnw -B test）'
        Invoke-External -Exe 'cmd.exe' -Arguments @('/c', 'mvnw.cmd', '-B', 'test') `
            -What '后端测试' -WorkingDirectory $BackendDir
        Write-Ok '后端测试全绿'
    }

    if (-not $SkipFrontend) {
        Write-Step '门禁：前端类型检查（tsc --noEmit）'
        Invoke-External -Exe 'npx.cmd' -Arguments @('tsc', '--noEmit') -What '前端类型检查' -WorkingDirectory $WebDir -Utf8Output
        Write-Ok '类型检查通过'

        Write-Step '门禁：前端 lint（要求 0 errors）'
        Invoke-External -Exe 'npm.cmd' -Arguments @('run', 'lint') -What '前端 lint' -WorkingDirectory $WebDir -Utf8Output
        Write-Ok 'lint 通过'

        Write-Step '门禁：前端单测（vitest run）'
        Invoke-External -Exe 'npm.cmd' -Arguments @('run', 'test') -What '前端单测' -WorkingDirectory $WebDir -Utf8Output
        Write-Ok '前端单测通过'
    }
}

# =============================================================================
# 构建
# =============================================================================
function Build-Backend {
    Write-Step '构建后端 jar'
    # -DskipTests：测试已在门禁阶段跑过，这里再跑一遍纯属浪费时间
    Invoke-External -Exe 'cmd.exe' -Arguments @('/c', 'mvnw.cmd', '-B', '-DskipTests', 'clean', 'package') `
        -What '后端打包' -WorkingDirectory $BackendDir

    $targetDir = Join-Path $BackendDir 'target'
    $jar = Get-ChildItem -LiteralPath $targetDir -Filter '*.jar' |
        Where-Object { $_.Name -notlike '*.original' -and $_.Name -notlike '*-sources.jar' } |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $jar) { Fail "打包完成但 $targetDir 下没有 jar" }

    # 必须确认是可执行 fat jar：少了 BOOT-INF 就只是个普通 jar，起不来
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($jar.FullName)
    try {
        $names = $zip.Entries | ForEach-Object { $_.FullName }
        $hasBoot = $names | Where-Object { $_ -like 'BOOT-INF/*' } | Select-Object -First 1
        $hasMigr = $names | Where-Object { $_ -like 'BOOT-INF/classes/db/migration/V*.sql' }
        if (-not $hasBoot) { Fail "$($jar.Name) 里没有 BOOT-INF/ —— 不是 Spring Boot 可执行 jar" }
        if (-not $hasMigr) { Write-Warn2 "$($jar.Name) 里没找到 Flyway 迁移脚本（BOOT-INF/classes/db/migration/）" }
        else { Write-Ok ("jar 内迁移脚本 {0} 个" -f $hasMigr.Count) }
    } finally { $zip.Dispose() }

    $dest = Join-Path $OutDir $JarName
    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
    Copy-Item -LiteralPath $jar.FullName -Destination $dest -Force
    Write-Ok "产物 $dest（$([math]::Round((Get-Item $dest).Length / 1MB, 1)) MB）"
    return $dest
}

# Next.js 的环境变量**优先级**（前 > 后）：.env.production.local > .env.local > .env.production > .env
# ⚠️ 这个顺序反直觉：`.env.local` 会压过 `.env.production`。所以只要
#    `.env.production.local` 没把 NEXT_PUBLIC_API_URL 显式置空，`.env.local` 里的
#    http://localhost:8080 就会被烘进客户端 bundle —— 线上用户浏览器去连他自己的
#    localhost:8080，整站接口全挂，而构建日志里一个错都没有。这一步就是为了拦住它。
function Get-EffectiveFrontendEnv {
    param([Parameter(Mandatory)][string]$Key)
    foreach ($f in @('.env.production.local', '.env.local', '.env.production', '.env')) {
        $p = Join-Path $WebDir $f
        if (-not (Test-Path -LiteralPath $p)) { continue }
        $m = Read-EnvMap -Path $p
        if ($m.ContainsKey($Key)) { return @{ Value = $m[$Key]; From = $f } }
    }
    return @{ Value = $null; From = $null }
}

function Assert-ProdBuildEnv {
    Write-Step '前端生产构建变量'
    $api = Get-EffectiveFrontendEnv -Key 'NEXT_PUBLIC_API_URL'
    if ($null -eq $api.From) {
        Write-Warn2 'NEXT_PUBLIC_API_URL 没有任何 .env 文件定义 → 构建产物走相对路径（等同生产口径）'
    } elseif ($api.Value -match 'localhost|127\.0\.0\.1') {
        Fail @"
NEXT_PUBLIC_API_URL 会被烘进**浏览器**代码，当前生效值是 '$($api.Value)'（来自 $($api.From)）。
这会让线上用户的浏览器去连他自己的 localhost，接口全挂。

修法（二选一）：
  · 在 klearvoy-web/.env.production.local 里写一行：NEXT_PUBLIC_API_URL=
    （留空 = 走同域相对路径，由 Nginx 反代 /api —— 这是生产口径）
  · 或直接删掉 klearvoy-web/.env.local（本地开发用），但那样本地 dev 会不方便
注意优先级：.env.production.local > .env.local > .env.production > .env，
只把 .env.production 置空**不够**，必须让 .env.production.local 显式置空。
"@
    } else {
        Write-Ok "NEXT_PUBLIC_API_URL = '$($api.Value)'（来自 $($api.From)）"
    }

    $site = Get-EffectiveFrontendEnv -Key 'NEXT_PUBLIC_SITE_URL'
    if ($null -eq $site.From) {
        Write-Warn2 'NEXT_PUBLIC_SITE_URL 未设置 → 代码里默认 https://www.klearvoy.com（canonical/sitemap 用）'
    } else {
        Write-Ok "NEXT_PUBLIC_SITE_URL = '$($site.Value)'（来自 $($site.From)）"
    }
}

function Build-Frontend {
    Write-Step '构建前端'
    Assert-ProdBuildEnv

    $lock = Join-Path $WebDir 'package-lock.json'
    $nm = Join-Path $WebDir 'node_modules'
    $needInstall = $ForceNpmCi -or (-not (Test-Path -LiteralPath $nm))
    if (-not $needInstall -and (Test-Path -LiteralPath $lock)) {
        $lockTime = (Get-Item -LiteralPath $lock).LastWriteTimeUtc
        $nmTime = (Get-Item -LiteralPath $nm).LastWriteTimeUtc
        if ($lockTime -gt $nmTime) { $needInstall = $true; Write-Warn2 'lockfile 比 node_modules 新 → 需要重装依赖' }
    }

    if ($needInstall) {
        # 有 lockfile 就用 ci（可复现、严格按锁文件）；没有才退 install
        if (Test-Path -LiteralPath $lock) {
            Invoke-External -Exe 'npm.cmd' -Arguments @('ci', '--no-audit', '--no-fund') -What 'npm ci' -WorkingDirectory $WebDir -Utf8Output
        } else {
            Write-Warn2 '没有 package-lock.json，退化用 npm install（构建不可复现）'
            Invoke-External -Exe 'npm.cmd' -Arguments @('install', '--no-audit', '--no-fund') -What 'npm install' -WorkingDirectory $WebDir -Utf8Output
        }
    } else {
        Write-Log '依赖已是最新（lockfile 未变），跳过 npm ci'
    }

    # 清掉上一次的产物：不清的话旧 chunk 可能被一起打进 tar，白涨体积还可能留下旧代码
    $nextDir = Join-Path $WebDir '.next'
    if (Test-Path -LiteralPath $nextDir) {
        Write-Log '清理 klearvoy-web/.next（避免旧 chunk 混进产物）'
        Remove-Item -LiteralPath $nextDir -Recurse -Force
    }

    Invoke-External -Exe 'npm.cmd' -Arguments @('run', 'build') -What 'next build' -WorkingDirectory $WebDir -Utf8Output

    if (-not (Test-Path -LiteralPath (Join-Path $nextDir 'static'))) {
        Fail '构建完成但 .next/static 不存在 —— 产物不完整'
    }
    Assert-NoLocalhostInBuild -NextDir $nextDir
    Write-Ok '前端构建完成'

    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
    $tar = Join-Path $OutDir $NextTarName
    if (Test-Path -LiteralPath $tar) { Remove-Item -LiteralPath $tar -Force }
    # tar 内顶层必须是 `.next/`：远端用 --strip-components=1 解到 .next.new
    Invoke-External -Exe 'tar' -Arguments @('-czf', $tar, '.next') -What '打包 .next' -WorkingDirectory $WebDir
    Write-Ok "产物 $tar（$([math]::Round((Get-Item $tar).Length / 1MB, 1)) MB）"
    return $tar
}

# 构建产物里不该出现 localhost —— 出现了就说明环境变量没按预期生效
function Assert-NoLocalhostInBuild {
    param([Parameter(Mandatory)][string]$NextDir)
    Write-Step '防线检查：产物里不得烘进 localhost'
    $hits = @()
    foreach ($f in (Get-ChildItem -LiteralPath $NextDir -Recurse -File -ErrorAction SilentlyContinue)) {
        # 跳过 cache（构建缓存，不是发给浏览器的东西）与 sourcemap
        if ($f.FullName -match '[\\/]cache[\\/]') { continue }
        if ($f.Extension -in @('.map', '.gz', '.br', '.png', '.jpg', '.jpeg', '.webp', '.woff', '.woff2', '.ico', '.svg')) { continue }
        if ($f.Length -gt 8MB) { continue }
        try {
            $txt = [System.IO.File]::ReadAllText($f.FullName)
        } catch { continue }
        if ($txt -match 'localhost:\d+') { $hits += $f.FullName.Substring($NextDir.Length).TrimStart('\', '/') }
    }
    if ($hits.Count -gt 0) {
        Fail @"
构建产物里出现了 localhost —— 这几乎一定是 NEXT_PUBLIC_API_URL 被烘成了本地地址。
线上用户的浏览器会去连他自己的 localhost，接口全挂，而构建本身不报错。

命中文件（前 10 个）：
$((($hits | Select-Object -First 10) | ForEach-Object { "  · $_" }) -join "`n")

先看 klearvoy-web/.env.production.local 有没有把 NEXT_PUBLIC_API_URL 显式置空。
"@
    }
    Write-Ok '未发现烘进产物的 localhost 地址'
}

function New-WebAssets {
    Write-Step '打包静态资源（i18n / public / 依赖清单）'
    $stage = Join-Path $OutDir 'web-assets'
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $stage | Out-Null

    foreach ($d in @('i18n', 'public')) {
        $src = Join-Path $WebDir $d
        if (Test-Path -LiteralPath $src) {
            Copy-Item -LiteralPath $src -Destination (Join-Path $stage $d) -Recurse -Force
            Write-Log "  + $d/"
        } else {
            Write-Warn2 "前端没有 $d/ 目录，跳过"
        }
    }
    # 远端 sync_web_assets 会把这几个文件 cp 到 web 目录（package.json 决定 next 版本）。
    # .npmrc 必须在列：生产目录没有它时，npm ci 读不到 legacy-peer-deps=true。
    foreach ($f in @('package.json', 'package-lock.json', 'next.config.ts', '.npmrc')) {
        $src = Join-Path $WebDir $f
        if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $stage $f) -Force; Write-Log "  + $f" }
    }

    $tar = Join-Path $OutDir $AssetsTarName
    if (Test-Path -LiteralPath $tar) { Remove-Item -LiteralPath $tar -Force }
    Invoke-External -Exe 'tar' -Arguments @('-czf', $tar, '-C', $stage, '.') -What '打包静态资源'
    Write-Ok "产物 $tar（$([math]::Round((Get-Item $tar).Length / 1MB, 2)) MB）"
    return $tar
}

# =============================================================================
# 上传
# =============================================================================
function Push-ReleaseScript {
    # 每次都上传，确保服务器跑的是仓库里这一版引擎 —— 别让服务器跑旧脚本
    $local = Join-Path $PSScriptRoot 'release.sh'
    Assert-LfLineEndings -Path $local
    Copy-ToRemote -LocalPath $local -RemotePath "$($script:RemoteScript).new"
    Invoke-Remote -RemoteCommand "mv -f '$($script:RemoteScript).new' '$($script:RemoteScript)' && chmod +x '$($script:RemoteScript)'"
}

# 上传前拦下 CRLF：带 CRLF 的 bash 脚本在 Linux 上报
# `bad interpreter: /usr/bin/env bash^M` 或 `$'\r': command not found`，
# 而错误信息完全不指向"行尾"，是最费时间的一类排查。
# 这里**不做静默修复**（悄悄剥掉 CR 会把"行尾策略坏了"这件事藏起来），只报错。
function Assert-LfLineEndings {
    param([Parameter(Mandatory)][string]$Path)
    $txt = [System.IO.File]::ReadAllText($Path)
    $crlf = ([regex]::Matches($txt, "`r`n")).Count
    if ($crlf -gt 0) {
        Fail @"
$Path 含 $crlf 处 CRLF 行尾 —— 传到 Linux 上 bash 会直接报错。

根因通常是 Windows 的 core.autocrlf=true 把检出转成了 CRLF，而该文件没有被
.gitattributes 钉住。确认 .gitattributes 里有这一行：
    deploy/release.sh text eol=lf

修法（二选一）：
  · 重新检出：git rm --cached deploy/release.sh  然后  git checkout -- deploy/release.sh
  · 或直接把文件里的 CRLF 换成 LF
"@
    }
}

function Push-Artifact {
    param(
        [Parameter(Mandatory)][string]$LocalPath,
        [Parameter(Mandatory)][string]$RemotePath,
        [string]$Label
    )
    if (-not $Label) { $Label = Split-Path -Leaf $LocalPath }
    $localHash = Get-LocalSha256 -Path $LocalPath
    $remoteHash = Get-RemoteSha256 -RemotePath $RemotePath
    if ($remoteHash -and $remoteHash -eq $localHash) {
        Write-Ok "$Label 与服务器上的一致，跳过上传"
        return
    }
    Copy-ToRemote -LocalPath $LocalPath -RemotePath $RemotePath
    Write-Ok "$Label 已上传"
}

function Push-All {
    param([string]$JarPath, [string]$NextTar, [string]$AssetsTar)
    Write-Step '上传产物'
    Invoke-Remote -RemoteCommand "mkdir -p '$($script:RemoteIncoming)'"
    if ($JarPath)   { Push-Artifact -LocalPath $JarPath   -RemotePath "$($script:RemoteIncoming)/$JarName" }
    if ($NextTar)   { Push-Artifact -LocalPath $NextTar   -RemotePath "$($script:RemoteIncoming)/$NextTarName" }
    if ($AssetsTar) { Push-Artifact -LocalPath $AssetsTar -RemotePath "$($script:RemoteIncoming)/$AssetsTarName" }
}

# =============================================================================
# 远端预检（权威判定）
# =============================================================================
function Get-RemotePlan {
    # ⚠️ **刻意没有参数**：原先这里写的是 `param([Parameter(Mandatory)][string]$JarPath)`，但
    #    函数体**从头到尾没用过它**——真正用的是 `$script:RemoteIncoming` + `$JarName`（与
    #    `Push-All` 上传时的落点同源）。于是 `Invoke-PlanOnly`（`plan` 子命令）裸调用就撞上
    #    Mandatory 校验：交互式终端会**强制提示输入**、非交互式直接抛 ParameterBindingException
    #    —— 一个"会咬人的死参数"。删掉它比"补上调用点"更稳：参数不存在就不可能再漏传。
    #    守卫：`node scripts/check-ps-mandatory-params.mjs`（CI 的 deploy job 会跑）。
    Write-Step '远端预检（release.sh plan，只读）'
    $a = New-SshArgs
    $a += "$($script:SshUser)@$($script:SshHost)"
    # ⚠️ 远端命令串一律拼进 `$remote`（`Invoke-Deploy` / `Invoke-Init` 同此约定）——
    #    `scripts/check-orchestrator-parity.mjs` 就是靠这个变量名识别"往远端传了哪些 flag"；
    #    另起 `$planCmd` 之类会让它漏看（守卫文件头写明了这条约定）。
    $remote = "bash '$($script:RemoteScript)' plan --staged-jar '$($script:RemoteIncoming)/$JarName'"
    # `--skip-backend` 必须真的透传：远端 `cmd_plan` 靠它走早退分支（打 PLAN_SKIPPED=1）。
    # 不透传的话，`plan -SkipBackend` 会照旧去检一个这次根本没上传的 jar —— 要么 die
    # "找不到待检的 jar"，要么（若服务器上残留着上次的 jar）给出一份**过期的**结论。
    if ($SkipBackend) { $remote += ' --skip-backend' }
    $a += $remote
    Write-Log ("远端: bash {0} plan ..." -f $script:RemoteScript)
    # 走统一出口（OP-107）。这里必须把远端 stderr 也收进来 —— 远端把
    # "本次上线会执行 N 个破坏性迁移"写在 stderr 上（`err`），那正是操作者最需要看到的一句；
    # 而出口已经把 `$ErrorActionPreference` 放宽，stderr 不会再终止调用。
    $lines = Invoke-RemoteTool -Exe 'ssh' -Arguments $a -Capture
    $rc = $script:LastNativeRc
    $lines | ForEach-Object { Write-Host ("  " + $_) }

    $verdict = ($lines | Where-Object { $_ -match '^PLAN_VERDICT=' } | Select-Object -Last 1)
    $hard = ($lines | Where-Object { $_ -match '^PLAN_HARD=' } | Select-Object -Last 1)
    $pending = ($lines | Where-Object { $_ -match '^PLAN_PENDING=' } | Select-Object -Last 1)
    # `--skip-backend` 时远端走早退分支，只打 `PLAN_SKIPPED=1` + `PLAN_VERDICT=ok`（pending=0）。
    # 不解析它的话，调用方会把"**根本没检**"读成"检过且干净"——那正是 `cmd_plan` 里
    # 紧挨着早退分支那句注释警告的事，也是本脚本最不该有的形态（flag 写了、看起来生效了、其实没做）。
    $skipped = ($lines | Where-Object { $_ -match '^PLAN_SKIPPED=' } | Select-Object -Last 1)
    if (-not $verdict) { Fail "远端预检没有给出结论（exit=$rc）—— 见上方输出" }

    # ⚠️ 不在这里用 `if (...) {...} else {...}` 当哈希值：PowerShell 5.1 的哈希字面量
    #    不接受 if 语句作表达式（会报"意外的标记"）。先算好再放进哈希。
    $vVerdict = ($verdict -replace '^PLAN_VERDICT=', '').Trim()
    $vHard = '?'
    if ($hard)    { $vHard = ($hard -replace '^PLAN_HARD=', '').Trim() }
    $vPending = '?'
    if ($pending) { $vPending = ($pending -replace '^PLAN_PENDING=', '').Trim() }
    $vSkipped = '0'
    if ($skipped) { $vSkipped = ($skipped -replace '^PLAN_SKIPPED=', '').Trim() }

    return @{
        Verdict = $vVerdict
        Hard    = $vHard
        Pending = $vPending
        Skipped = $vSkipped
        Exit    = $rc
    }
}

# =============================================================================
# 子命令
# =============================================================================
function Invoke-Deploy {
    Assert-Preflight
    Push-ReleaseScript

    $jarPath = $null; $nextTar = $null; $assetsTar = $null
    if ($NoUpload) {
        Write-Step '按 -NoUpload 跳过构建与上传'
        Write-Warn2 '将直接使用服务器 incoming/ 里已有的产物'
    } else {
        Invoke-Gates
        if (-not $SkipBackend)  { $jarPath  = Build-Backend }
        if (-not $SkipFrontend) {
            $nextTar = Build-Frontend
            if ($SkipAssets) {
                Write-Warn2 '按 -SkipAssets 跳过静态资源打包与上传（i18n/public 本轮不同步）'
            } else {
                $assetsTar = New-WebAssets
            }
        }
        Push-All -JarPath $jarPath -NextTar $nextTar -AssetsTar $assetsTar
    }

    # 权威判定：交给远端做，本脚本不重实现
    if (-not $SkipBackend) {
        $plan = Get-RemotePlan
        if ($plan.Verdict -eq 'unknown') {
            Fail '远端无法判定待跑迁移是否安全（fail-closed）—— 需人工确认后加 -AllowDestructive'
        }
        if ($plan.Verdict -eq 'destructive' -and -not $AllowDestructive) {
            Fail @"
远端判定本次上线含**破坏性迁移**（DROP / TRUNCATE / DELETE），已拒绝继续。
  待跑迁移 $($plan.Pending) 个，其中破坏性 $($plan.Hard) 个。

MySQL 的 DDL 隐式提交、无法整体回滚 —— 删掉的列只能靠备份恢复；
DELETE 删掉的行同样不可回滚（Flyway 不会替你回滚）。上方远端输出会点名是哪几个迁移、删了什么。
确认已备份、且接受不可逆变更后，重跑并加 -AllowDestructive：
    ./deploy/release.ps1 deploy -AllowDestructive
"@
        }
        if ($plan.Verdict -eq 'destructive') {
            Write-Warn2 "含 $($plan.Hard) 个破坏性迁移，已按 -AllowDestructive 放行（备份是唯一退路）"
        } else {
            Write-Ok "待跑迁移 $($plan.Pending) 个，无破坏性变更"
        }
    }

    Write-Step '远端上线（备份 → 换入 → 重启 → 核验，失败自动回滚）'
    $remote = "bash '$($script:RemoteScript)' deploy"
    if ($AllowDestructive) { $remote += ' --allow-destructive' }
    if ($DryRun)  { $remote += ' --dry-run' }
    if ($Yes)     { $remote += ' --yes' }
    if ($SkipBackend)  { $remote += ' --skip-backend' }
    if ($SkipFrontend) { $remote += ' --skip-frontend' }
    if ($ForceNpmCi)   { $remote += ' --force-npm-ci' }
    if ($Keep -gt 0)   { $remote += " --keep $Keep" }
    # ⚠️ 只在显式传了正数时透传：远端 `--keep-rollback 0` 是"不保留历史副本"的**有效语义**，
    #    但本地默认值 0 表示"未指定"。两者同形会让默认调用退化成"关掉回滚槽位"——
    #    所以这里判 `-gt 0`，未指定时让远端用自己的 KEEP_ROLLBACK_SLOTS 默认值。
    if ($KeepRollback -gt 0) { $remote += " --keep-rollback $KeepRollback" }
    Invoke-Remote -RemoteCommand $remote

    Write-Host ''
    Write-Host '上线完成。' -ForegroundColor Green
    # ⚠️ 这句提示必须是「要跑」而不是「可以跑」：`Invoke-Deploy` 尾部那次核验**有意只看输出**
    #    （OP-110 同批拍板 —— 上线已成功，不该被某个公开端点 500 反判成"发版失败"）。
    #    所以"上线完成"**不等于**"我核验过了"。只有 `verify` 子命令会以非零码报出
    #    readiness 非 2xx / 前端首页 5xx 或连不上 —— 它是操作者唯一的复核入口。
    Write-Host "  核验：  ./deploy/release.ps1 verify"
    Write-Host '          ^ 必须跑 —— readiness 非 2xx 或首页 5xx/连不上会返回非 0'
    Write-Host "  状态：  ./deploy/release.ps1 status"
    Write-Host "  回滚：  ./deploy/release.ps1 rollback"
}

function Invoke-PlanOnly {
    Assert-Preflight
    Push-ReleaseScript

    if (-not $NoUpload) {
        if ($SkipTests) { Write-Warn2 '按 -SkipTests 跳过门禁' } else { Invoke-Gates }
        if ($SkipBackend) {
            # 本次不换后端 ⇒ 没有 jar 可构建、可上传（远端 `cmd_plan` 同口径早退）。
            # 门禁照跑（上面那行）：plan 的定位是"把 deploy 之前该做的都做一遍"，
            # 跳过它省不下多少，却让"plan 绿了"这件事的含金量变得说不清。
            Write-Warn2 '按 -SkipBackend 跳过 jar 构建与上传（本次不换后端）'
        } else {
            $jarPath = Build-Backend
            Push-All -JarPath $jarPath
        }
    }
    $plan = Get-RemotePlan
    Write-Host ''
    # fail-closed：与 Invoke-Deploy 同口径（那边在 $plan.Verdict -eq 'unknown' 时 Fail）。
    # plan 是只读的，操作者看完这行就去跑 deploy —— 这里漏判 unknown 等于把远端的
    # fail-closed 拒绝当成"没事"吞掉（2026-09-24 复核发现：原先只判 destructive）。
    if ($plan.Verdict -eq 'unknown') {
        Fail '远端无法判定待跑迁移是否安全（fail-closed）—— 见上方输出，需人工确认后加 -AllowDestructive'
    }
    # `-SkipBackend` 下远端早退：PLAN_VERDICT=ok **且** PLAN_SKIPPED=1（pending=0）。
    # 那个 ok 是"没检"，不是"检过且干净"—— 必须在这里说开，否则下面那句
    # "待跑迁移 0 个，无破坏性变更"会被读成一次通过的健康检查（cmd_plan 早退分支的注释
    # 警告的正是这件事）。早退放在 unknown 之后：fail-closed 永远优先。
    if ($plan.Skipped -eq '1') {
        Write-Warn2 '本次**未**做待跑迁移预检（-SkipBackend：不换 jar，也就没有迁移可检）'
        Write-Host '  这不等于"已检过且无风险" —— 只是本次不涉及后端变更。'
        Write-Host '  下次要带后端上线时，仍需跑一次 ./deploy/release.ps1 plan（不加 -SkipBackend）拿结论。'
        return
    }
    Write-Host ("预检结论：{0}（待跑 {1} 个，其中破坏性 {2} 个）" -f $plan.Verdict, $plan.Pending, $plan.Hard)
    if ($plan.Verdict -eq 'destructive') {
        Write-Warn2 '上线需加 -AllowDestructive'
        # 远端那三条 [ERROR] 是**结论**不是故障（它同时服务 deploy，不能只在本地消掉），
        # 而操作者的判断是在本地这一步做的 —— 所以必须由本地明确说一次（OP-109）。
        Write-Host '  说明：以上是**预检结论**，不是脚本故障（plan 只读，未改动线上）。'
        Write-Host '  确认已备份、且接受不可逆变更后执行：./deploy/release.ps1 deploy -AllowDestructive'
    } else {
        Write-Ok ("待跑迁移 {0} 个，无破坏性变更 —— 可直接 ./deploy/release.ps1 deploy" -f $plan.Pending)
    }
}

function Invoke-Init {
    Assert-Preflight
    $envProd = Join-Path $PSScriptRoot 'env.prod'
    # 本地先校验：别等服务器把 apt upgrade / swap 都做完、跑到「建库建用户」才因空值中止
    if (Test-Path -LiteralPath $envProd) { Assert-EnvProdReady -Path $envProd }
    Write-Step '首次部署：上传脚本与配置'
    Push-ReleaseScript

    $serviceFile = Join-Path $PSScriptRoot 'systemd/klearvoy-backend.service'
    $nginxFile = Join-Path $PSScriptRoot 'nginx/klearvoy.conf'

    Invoke-Remote -RemoteCommand "mkdir -p '$($script:RemoteIncoming)'"
    if (Test-Path -LiteralPath $serviceFile) { Copy-ToRemote -LocalPath $serviceFile -RemotePath "$($script:RemoteIncoming)/klearvoy-backend.service" }
    if (Test-Path -LiteralPath $nginxFile)   { Copy-ToRemote -LocalPath $nginxFile   -RemotePath "$($script:RemoteIncoming)/klearvoy.conf" }

    $remote = "bash '$($script:RemoteScript)' init"
    $remote += " --service-file '$($script:RemoteIncoming)/klearvoy-backend.service'"
    $remote += " --nginx-file '$($script:RemoteIncoming)/klearvoy.conf'"

    if (Test-Path -LiteralPath $envProd) {
        # 环境变量文件含密钥：传到 root 家目录、权限收紧、init 结束后立刻销毁
        $tmpEnv = '/root/.klearvoy-env.upload'
        Copy-ToRemote -LocalPath $envProd -RemotePath $tmpEnv
        Invoke-Remote -RemoteCommand "chmod 600 '$tmpEnv'"
        $remote += " --env-file '$tmpEnv'"
        Write-Warn2 "将使用本地 deploy/env.prod 作为 $($script:RemoteDir) 的环境变量来源"
    } else {
        Write-Warn2 "没有 deploy/env.prod —— init 会跳过安装 /etc/klearvoy/env，请稍后手工放置"
    }
    if ($Yes) { $remote += ' --yes' }

    Write-Step '远端初始化'
    try {
        Invoke-Remote -RemoteCommand $remote
    } finally {
        if (Test-Path -LiteralPath $envProd) {
            # 无论成败都销毁上传的密钥副本（shred 不可用时退 rm -f）
            # 这里不再接 `| Out-Null`：OP-106 之后 Invoke-Remote 的成功流保证为空，
            # 留着它反而在暗示"这个调用会产生输出"。
            Invoke-Remote -RemoteCommand "shred -u '$tmpEnv' 2>/dev/null || rm -f '$tmpEnv'" -AllowFail
            Write-Log '已销毁服务器上临时存放的环境变量文件'
        }
    }

    Write-Host ''
    Write-Host '初始化完成。接下来：' -ForegroundColor Green
    Write-Host '  1) ./deploy/release.ps1 plan        # 先只读预检：本次跑哪些迁移、有无破坏性'
    # ⚠️ 这一行**不能写死结论**（OP-105）。原先是"（空库首装判为 ok，无需 -AllowDestructive）"，
    #    而《部署手顺》§0.3 的现网快照写着：线上**尚无** flyway_schema_history，首次部署会依次
    #    跑 V2~V11，其中 **V8~V11 是 DROP COLUMN** → `plan` 必然给出 destructive，`deploy` 会
    #    **直接拒绝**。于是那句"无需"把操作者引向一次注定被拒的命令，而且它与另外三处互相矛盾：
    #    《上线脚本使用手顺》§2.4（"必须加 -AllowDestructive"）、`release.sh` 自己的收尾提示
    #    （"仅当 plan 判为 destructive 才需加"）、以及本文件 `plan` 的输出（"上线需加"）。
    #    → 结论一律由 `plan` 出，这里只指向它，措辞与 release.sh 保持一致（别再各写一份）。
    Write-Host '  2) ./deploy/release.ps1 deploy      # 上线；仅当 plan 判为 destructive 才需加 -AllowDestructive'
    Write-Host '  3) 域名与 HTTPS：服务器上 certbot certonly --webroot -w /var/www/certbot -d klearvoy.com -d www.klearvoy.com'
    Write-Host '     ⚠️ 别用 certbot --nginx：它会改写服务器上的 klearvoy.conf，见《部署手顺》§14.2'
}

function Invoke-RemoteSimple {
    param([Parameter(Mandatory)][string]$Sub)
    Assert-Preflight
    Push-ReleaseScript
    Write-Step "远端 $Sub"
    Invoke-Remote -RemoteCommand "bash '$($script:RemoteScript)' $Sub"
}

function Show-Usage {
    Write-Host @"
Klearvoy 本地上线编排（deploy/release.ps1）

用法：
  ./deploy/release.ps1 deploy    [选项]   # 构建 + 上传 + 上线（默认流程）
  ./deploy/release.ps1 plan      [选项]   # 只构建 jar + 远端只读预检，不改动线上
  ./deploy/release.ps1 init -Yes [选项]   # 首次部署：上传脚本/配置 + 远端系统初始化（-Yes 必加）
  ./deploy/release.ps1 verify             # 远端核验（只读）
  ./deploy/release.ps1 status             # 远端状态速查
  ./deploy/release.ps1 rollback           # 远端回滚到上一次备份

连接（默认读 deploy/local.env，可被命令行覆盖）：
  -Server <ip>          -SshUser <user>      -SshPort <22>
  -IdentityFile <key>   -RemoteDir <path>

行为：
  -AllowDestructive   允许含 DROP/TRUNCATE/DELETE 的迁移（远端默认拒绝；有备份才用）
  -SkipTests          跳过测试门禁（后端 test / 前端 tsc+lint+test）
  -SkipBackend        只发前端        -SkipFrontend  只发后端
  -SkipAssets         跳过静态资源包（i18n/ + public/，约 73MB；上行慢或本轮没动静态资源时用）
  -ForceNpmCi         前端强制重装依赖。升 Next 大/小版本必须加，否则 node_modules/next
                      停在旧版，新 .next 报 ensureInstrumentation is not a function。
                      本轮 package-lock 与已装 next 版本不一致时，服务器也会自动 npm ci
  -NoUpload           跳过构建与上传，直接用服务器 incoming/ 里已有的产物
  -DryRun             远端只打印动作、不做修改
  -Yes                远端所有确认一律通过（init 必加：apt upgrade 的确认会卡住非交互会话）
  -Keep <N>           远端备份保留份数
  -KeepRollback <N>   远端回滚槽位保留份数（jar / 前端产物各留 N 份历史副本，默认 3）
  -OutDir <path>      本地暂存目录（默认 .workbuddy-ai/tmp/release）

分工（有意如此）：
  构建与上传在**本地**做 —— next build 需要 >1GB 内存，服务器只有 1GB，装不下。
  备份/换入/重启/核验/回滚在**服务器**上做 —— 那个脚本可单独重跑，线上出事时手边有得用。
  破坏性迁移的判定只在服务器端做一份，本地取结论而不重实现（避免口径漂移）。
"@
}

# =============================================================================
# 入口
# =============================================================================
switch ($Command.ToLower()) {
    'help'     { Show-Usage }
    'deploy'   { Resolve-Connection; Invoke-Deploy }
    'plan'     { Resolve-Connection; Invoke-PlanOnly }
    'init'     { Resolve-Connection; Invoke-Init }
    'verify'   { Resolve-Connection; Invoke-RemoteSimple -Sub 'verify' }
    'status'   { Resolve-Connection; Invoke-RemoteSimple -Sub 'status' }
    'rollback' { Resolve-Connection; Invoke-RemoteSimple -Sub 'rollback' }
    default {
        Write-Err2 "未知子命令：$Command"
        Write-Host ''
        Show-Usage
        exit 1
    }
}
