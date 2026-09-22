'use client';

import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

/**
 * 首页转化数据带（B5 / OP-61 的 A 档）。
 *
 * 文案（`home.statistics.*`）在 10 个语言包里早已齐备，但首页从未渲染过——本组件把它补上。
 *
 * 三条取舍：
 * ① **只做数据带，不做认证/资质条**：`about.certifications` 那 4 项认证客户已确认**一项都不持有**
 *    （OP-64 已撤下认证条、连同那组键与全部 ISO 文案），挂上去等于替客户做事实声明。本组件不引用那组键。
 * ② **纯展示、零交互**：整块里没有任何 `<a>` / `<button>` / `tabindex`，因此不引入多余的
 *    键盘焦点停靠点（访客 Tab 穿过它不会多停一次）。
 * ③ 数值与标签分开渲染：`*Value` 是加粗大字（如 `15+`），`*` 是说明（如 `Years Experience`）。
 *    两项都用语言包，不在这里硬编码任何数字——将来改数值只改语言包。
 */
const ITEMS = ['years', 'countries', 'clients', 'products'] as const;

/** 与页面其它区块同一套入场约定（见 HomeClient 的 fadeIn）。 */
const fadeIn = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-40px' },
  transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const },
};

export default function StatisticsBand() {
  const { t } = useTranslation();

  return (
    <section className="border-y border-zinc-100 bg-zinc-50">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <ul className="grid grid-cols-2 gap-x-8 gap-y-10 py-16 md:grid-cols-4 md:py-20">
          {ITEMS.map((key, i) => (
            <motion.li
              key={key}
              data-reveal
              {...fadeIn}
              transition={{ ...fadeIn.transition, delay: i * 0.08 }}
              className="text-center md:text-start"
            >
              <p className="text-4xl font-semibold tracking-tight text-zinc-900 tabular-nums md:text-5xl">
                {t(`home.statistics.${key}Value`)}
              </p>
              <p className="mt-3 text-sm font-medium uppercase tracking-[0.15em] text-zinc-500">
                {t(`home.statistics.${key}`)}
              </p>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}
