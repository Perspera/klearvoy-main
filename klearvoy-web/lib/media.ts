/**
 * 站点大体积媒体（工厂视频 / 产品目录册）的唯一定义处。
 *
 * 为什么单独成文件：这批文件合计 62 MB，是仓库体积的主要来源（前端 public/ 直接引用曾导致
 * 它们被提交进 git 历史）。2026-12-30 起它们不再入仓：文件由 OSS 公共桶分发，仓库只留引用。
 * `public/assets/images/` 的站点图片仍在仓内，不在这里；字幕（`.vtt`）也随仓库分发。
 *
 * 为什么默认是本地 `/assets`：OSS 上传是独立的人工步骤（后台上传或 ossutil），在文件真正
 * 到位前不能把线上指过去。默认保持迁移前行为，OSS 就绪后在构建环境里设
 * `NEXT_PUBLIC_MEDIA_BASE=https://klearvoy.oss-cn-guangzhou.aliyuncs.com/site` 即可切换。
 * 换桶/换路径只改这一个变量；若改用后台「文件库」上传（键是 uploads/年/月/uuid），
 * 键名与下面 5 个地址不同，改这 5 处即可。
 */
export const MEDIA_BASE = process.env.NEXT_PUBLIC_MEDIA_BASE || '/assets';

/** 首页视频播放列表与下载页「工厂视频」共用的 3 个地址。 */
export const FACTORY_VIDEOS = {
  overview: `${MEDIA_BASE}/videos/factory-overview.mp4`,
  productionLine: `${MEDIA_BASE}/videos/factory-production-line.mp4`,
  showcase: `${MEDIA_BASE}/videos/factory-showcase-20260422.mp4`,
} as const;

/** 下载页的 2 份产品目录册。 */
export const CATALOG_PDFS = {
  catalog2026: `${MEDIA_BASE}/catalogs/new-klearvoy-catalog-2026.pdf`,
  closetAccessories: `${MEDIA_BASE}/catalogs/closet-accessories.pdf`,
} as const;
