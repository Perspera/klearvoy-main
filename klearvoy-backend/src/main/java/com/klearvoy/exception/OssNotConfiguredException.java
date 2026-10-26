package com.klearvoy.exception;

/**
 * OSS 未配置，且没有**显式**开启 mock（{@code app.oss.mock-enabled}）时抛出。
 *
 * <p><b>为什么要有这个类（缺陷溯源）</b>：{@code AliOssUtil} 的五个方法
 * （{@code upload} / {@code delete} / {@code exists} / {@code getFileSize} /
 * {@code generatePresignedDownloadUrl}）原本都是 {@code if (!isConfigured())} 直接返回 mock——
 * 假 URL、删除"成功"、存在性恒 {@code false}、大小 {@code 0}，只留一行 WARN。而**同一个类**里的
 * {@link com.klearvoy.util.AliOssUtil#resolveBucket(boolean)} 明确写着"宁抛异常也不降级"。
 * 一份文件里两种相反的失败哲学，说明降级不是设计决定、是逐方法长出来的。
 *
 * <p>后果不是"开发方便"，而是**静默的数据损坏**：配置拼错（占位符没替换、env 名打错）时上传照样
 * 返回成功，并把 {@code https://mock-oss.example.com/...} 写进 {@code files.file_url}、把假对象名
 * 写进 {@code file_path}；删除静默无效（用户以为删了，文件还在）；故障只在最终用户点开图片时暴露，
 * 此时已无从追溯是哪一次上传坏的。这正是本项目"loud 优于 silent"主线的反面样本。
 *
 * <p><b>为什么是"显式开关"而不是"有凭据就走真、没凭据走假"</b>：后者让"忘了配"与"故意不配"
 * 长得一模一样。改成 {@code app.oss.mock-enabled} 之后，mock 变成一个**写出来的决定**：
 * 没配凭据也没开开关 = 配置缺失 = 拒绝服务，而不是悄悄降级。
 *
 * <p><b>为什么在方法里抛、不在构造器抛（不像 {@code OssCredentialProductionCheck} 那样 fail-fast）</b>：
 * <ul>
 *   <li>生产环境的启动期已经有 {@code OssCredentialProductionCheck}（prod 下凭据不可用 → 中止启动）
 *       与 {@code DevProfileProductionGuard}（dev profile 跑在生产机 → 中止启动）两道门，
 *       "生产静默 mock"这条主路已经被堵住；本异常兜的是**其余所有部署形态**（新机器、容器、
 *       别人写的启动脚本、env 名拼错但 profile 对）。</li>
 *   <li>构造器抛会让全部 Spring 上下文级测试（含 CI）在无凭据时集体起不来，逼所有人给测试环境
 *       加一个"假装配好了"的开关——那又变回了"开关常开、等于没改"。按调用点抛只影响真的要用
 *       OSS 的那一次操作，且那一次**本来就不可能成功**。</li>
 * </ul>
 *
 * <p><b>为什么刻意没有对应的 {@code @ExceptionHandler}</b>：它落到兜底的 {@code Exception} 分支 →
 * <b>500</b> + {@code log.error}（带堆栈，msg 即下面的可执行文案）。要单独映射成 503 就得新增一个
 * {@code ErrorCode}（牵动前端语言包），或复用 {@code INTERNAL_ERROR}（那个码有译文，会把这里的
 * 文案盖成"服务器内部错误，请稍后重试"，反而不可执行）。这条异常的受众是**运维/开发**、不是终端
 * 用户，日志才是它的主出口；沿用 {@code resolveBucket} 抛 {@code IllegalStateException} 的现状口径
 * 即可，多一条 handler 不会让它更响。
 */
public class OssNotConfiguredException extends RuntimeException {

    /** 被拒绝的操作名（{@code upload} / {@code delete} / …）：日志里要能一眼看出是哪一步。 */
    private final String operation;

    public OssNotConfiguredException(String operation) {
        super("OSS 未配置，且未显式开启 mock（app.oss.mock-enabled=false）—— " + operation + " 已被拒绝。"
                + "此前这里会静默返回假结果（上传得到 https://mock-oss.example.com/...、删除假装成功、"
                + "存在性恒 false、大小为 0），那些假结果会被当真落库或回给调用方。"
                + "修法：注入 OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET（清单见 deploy/env.prod.example）；"
                + "本地开发 / CI 若确实要 mock，显式设 app.oss.mock-enabled: true。");
        this.operation = operation;
    }

    public String getOperation() {
        return operation;
    }
}
