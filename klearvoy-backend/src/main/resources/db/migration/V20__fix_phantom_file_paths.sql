-- V20__fix_phantom_file_paths.sql
--
-- 目的：把 files 表里"幻影"的 file_path / file_name 回填成**真实 OSS 对象 key**。
--
-- 背景（缺陷）：
--   FileService.uploadFile 在调 AliOssUtil.upload() 之前先自己 generateFileName() 造了一个名字
--   落库，而 upload() 内部又独立生成第二个名字去 putObject —— 两次生成各用各的，落库的
--   file_path 永远指不到真实对象。后果：
--     · 删除（FileService.deleteFile → OssCleanupService）按 file_path 删 → 删的是**不存在**的
--       对象 → 真实对象永不被删，存储只增不减（孤儿对象持续累积）；
--     · 敏感文档预签名下载（FileService.getDownloadUrl）按 file_path 签 → 签的是不存在对象的
--       链接 → **404**（「私有桶 + 预签名下载」这条设计目前功能不通）。
--   实测：files 表 222/222 行的 file_path basename ≠ file_url basename。
--
-- 代码侧已修：upload() 改为回传 UploadResult(objectName, fileUrl)，对象名**只生成一次**，
--   落库的 file_path 与 putObject 的对象名逐字相同。本迁移负责回填存量。
--
-- 做法：真实 key 从 file_url 反推 —— file_url 形如 https://<host>/<key>，key 即 scheme 之后
--   第一个 '/' 起的整段。file_path ← 真实 key；file_name ← 真实 key 的 basename。
--
-- 幂等：WHERE 仅命中"basename 仍与 file_url 不一致"的行；重复执行不再改动
--   （过 scripts/check-migration-idempotency.mjs —— 它只盯 INSERT...SELECT，UPDATE 不在其列，
--   但幂等仍是本迁移的硬要求：半途失败后要能原地续跑）。
--
-- ⚠️ file_url IS NULL 的行反推不出真实 key（key 不在库里）→ 跳过。本仓当前为 0 行
--   （敏感上传此前从未成功过）；若某库非 0，本迁移不硬造，需人工核对。
UPDATE `files`
   SET `file_path` = SUBSTRING(`file_url`, LOCATE('/', `file_url`, LOCATE('://', `file_url`) + 3) + 1),
       `file_name` = SUBSTRING_INDEX(`file_url`, '/', -1)
 WHERE `file_url` IS NOT NULL
   AND `file_url` LIKE 'http%://%/%'
   AND SUBSTRING_INDEX(`file_path`, '/', -1) <> SUBSTRING_INDEX(`file_url`, '/', -1);
