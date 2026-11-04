/**
 * 竖卡网格，与样卡 v4 `.product-grid` 同构：
 * 手机 1 列（触控、文案不挤）、窄屏 2 列、桌面 3 列。
 *
 * 放在服务端也能直接 import 的模块里：列表骨架和详情骨架不该为了这一串类名
 * 去引卡片组件，否则 fallback 会被拉进客户端边界。
 */
export const productCardGridClassName = 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3';
