# 材质 & 表面处理「源词 → 字典 code」映射

> 状态：**✅ 已落地（2026-10）**——本映射已落库为 Flyway `V13` 的 `materials` / `surface_finishes` 字典表 +
> `V15` 字典种子，并随 `V16` 导入的 209 条产品生效上线。下文是**生成时的映射记录**，保留作复核依据。
> 由 scripts/import-2026-products.mjs 生成。供人工复核：**默认 1:1，不合并同义词**（loud 优于 silent）。

## 1. 材质（materials.code）

| 源词 | 出现次数 | code | 说明 |
|---|---|---|---|
| 铝合金 | 165 | AL | 已映射 |
| 锌合金 | 24 | ZA | 已映射 |
| 镁 | 9 | MG | 已映射 |
| 压铸实心铝合金 | 7 | DCAL | 已映射 |
| 锌 | 5 | ZN | 已映射 |
| 尼龙塑料 | 3 | PA | 已映射 |
| 钢 | 2 | ST | 已映射 |
| 塑料 | 1 | PL | 已映射 |

## 2. 表面处理（surface_finishes.code）

| 源词 | 出现次数 | 归入 code | 说明 |
|---|---|---|---|
| 灰 | 60 | GREY |  |
| 金 | 48 | GOLD |  |
| 哑黑 | 34 | MATTE_BLACK |  |
| 青铜拉丝 | 28 | BRUSHED_ANTIQUE_BRONZE |  |
| 哑黑拉丝 | 17 | BRUSHED_BLACK |  |
| 哑金 | 7 | GOLD |  |
| 黑 | 6 | MATTE_BLACK |  |
| 香槟拉丝 | 5 | BRUSHED_CHAMPAGNE |  |
| 珍珠金 | 5 | GOLD |  |
| 哑黑（喷涂） | 4 | MATTE_BLACK |  |
| 缎面枪色 | 4 | SATIN_GUNMETAL（新建） | 新建 code，产品标 needs_review |
| 砂黑 | 3 | MATTE_BLACK |  |
| 拉丝金 | 3 | BRUSHED_GOLD |  |
| 铁灰 | 2 | GREY |  |
| 罗马灰 | 2 | GREY |  |
| 砂金+白 | 2 | GOLD | 复合色，按主色归类 |
| 黑（喷涂） | 2 | MATTE_BLACK |  |
| 哑拉丝镍 | 2 | BRUSHED_NICKEL |  |
| 珍珠镍 | 2 | PEARL_NICKEL |  |
| 拉丝镍 | 2 | BRUSHED_NICKEL |  |
| 粉末喷涂灰 | 2 | GREY |  |
| 青铜色 | 1 | ANTIQUE_BRONZE |  |
| 白色 | 1 | WHITE |  |
| 深灰 | 1 | GREY |  |
| 浅灰 | 1 | GREY |  |
| 黑+铬 | 1 | MATTE_BLACK | 复合色，按主色归类 |
| 黑+浅棕 | 1 | MATTE_BLACK | 复合色，按主色归类 |
| 珠光灰 | 1 | GREY |  |
| 深咖啡 | 1 | DARK_COFFEE（新建） | 新建 code，产品标 needs_review |
| 砂灰 | 1 | GREY |  |
| 砂金 | 1 | GOLD |  |
| 香槟灰 | 1 | GREY |  |
| 哑灰+橙色皮革 | 1 | GREY | 复合色，按主色归类 |
| 哑金+黑色皮革 | 1 | GOLD | 复合色，按主色归类 |
| 咖啡+咖啡皮革 | 1 | COFFEE（新建） | 新建 code，产品标 needs_review |
| 哑金+橙色皮革 | 1 | GOLD | 复合色，按主色归类 |
| 铁灰+黑色皮革 | 1 | GREY | 复合色，按主色归类 |
| 珠光灰+灰色皮革 | 1 | GREY | 复合色，按主色归类 |
| 黄铜+灰 | 1 | ANTIQUE_BRONZE | 复合色，按主色归类 |
| 亮金 | 1 | GOLD |  |
| 珍珠灰 | 1 | GREY |  |
| 金+烤白漆 | 1 | GOLD | 复合色，按主色归类 |
| 珍珠铬 | 1 | CHROME |  |
| 亮红 | 1 | BRIGHT_RED（新建） | 新建 code，产品标 needs_review |
| 哑灰 | 1 | GREY |  |
| 做旧青铜纹理 | 1 | ANTIQUE_BRONZE |  |
| 黄铜色 | 1 | ANTIQUE_BRONZE |  |
| 做旧青铜拉丝 | 1 | BRUSHED_ANTIQUE_BRONZE |  |
| 喷涂灰 | 1 | GREY |  |
| 做旧黄铜 | 1 | ANTIQUE_BRONZE |  |
