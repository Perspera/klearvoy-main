# Klearvoy 硬件 - 设计系统

## 设计理念
专业、现代和简约的设计，专注于展示高质量的五金家具产品。灵感源自 topcent.com 的现代工业风格。

## 配色方案

### 主色调
- **主色**: `#171717` (深灰/黑色) - 用于标题、主要文本和行动按钮
- **次要色**: `#4B5563` (中灰色) - 用于正文和描述
- **背景色**: `#FFFFFF` (白色) - 主要背景颜色
- **卡片背景**: `#FAFAFA` (浅灰色) - 卡片和区块背景

### 强调色
- **强调色**: `#C4A484` (暖米色) - 用于高亮和行动按钮
- **深强调色**: `#B8860B` (深米色) - 用于悬停状态

### 边框色
- **边框**: `#E5E7EB` (浅灰色) - 用于边框和分隔线

### 灰色系列
- `#F9FAFB` (gray-50) - 极浅背景
- `#F3F4F6` (gray-100) - 浅色背景
- `#E5E7EB` (gray-200) - 边框
- `#D1D5DB` (gray-300) - 禁用状态
- `#9CA3AF` (gray-400) - 图标
- `#6B7280` (gray-500) - 次要文本
- `#4B5563` (gray-600) - 正文
- `#374151` (gray-700) - 强调文本
- `#1F2937` (gray-800) - 深色文本
- `#111827` (gray-900) - 最深文本

## 字体系统

### 字体家族
- **标题字体**: `Inter`, `Segoe UI` (无衬线体) - 现代、专业的标题外观
- **正文字体**: `Inter`, `Segoe UI` (无衬线体) - 清晰、易读的正文

### 字体大小
- **H1**: `text-5xl md:text-6xl lg:text-7xl xl:text-8xl` (英雄标题)
- **H2**: `text-4xl md:text-5xl` (区块标题)
- **H3**: `text-xl` (卡片标题)
- **正文**: `text-base` (常规文本)
- **小字**: `text-sm` (标签、元数据)

### 字体粗细
- **细体**: `300` (微妙的文本)
- **常规**: `400` (正文)
- **中等**: `500` (强调文本)
- **半粗**: `600` (强烈强调和标题)
- **粗体**: `700` (重要标题)

## 间距

### 容器宽度
- **小**: `max-w-4xl` (窄区块)
- **中**: `max-w-6xl` (标准区块)
- **大**: `max-w-7xl` (宽区块)

### 区块内边距
- **紧凑**: `py-16` (小区块)
- **标准**: `py-20` (常规区块)
- **大**: `py-28` (英雄区块)

### 网格间距
- **小**: `gap-4` (紧凑网格)
- **中**: `gap-6` (标准网格)
- **大**: `gap-8` (宽网格)
- **超大**: `gap-12` (分隔区块)

## 组件

### 产品卡片（现代风格）
```tsx
<div className="group cursor-pointer bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 hover:-translate-y-2">
  <div className="relative h-72 overflow-hidden">
    <Image
      src={product.image}
      alt={product.title}
      fill
      className="object-cover group-hover:scale-110 transition-transform duration-700"
      quality={85}
    />
    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
  </div>
  <div className="p-6">
    <h3 className="text-xl font-heading font-semibold text-primary">{product.title}</h3>
    <p className="text-secondary text-sm leading-relaxed">{product.description}</p>
    <Link href={product.link} className="inline-flex items-center text-sm font-medium text-primary hover:text-accent transition-colors">
      View Details
      <svg className="ml-2 w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
      </svg>
    </Link>
  </div>
</div>
```

### 导航栏（透明滚动效果）
```tsx
<nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
  scrolled ? 'bg-primary/95 backdrop-blur-md shadow-lg py-3' : 'bg-transparent py-5'
}`}>
  {/* 导航内容 */}
</nav>
```

### 按钮（主按钮 - 圆角）
```tsx
<button className="bg-accent text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-accent-dark transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-accent/25">
  按钮文本
</button>
```

### 按钮（次按钮 - 轮廓）
```tsx
<button className="border-2 border-white/30 text-white px-10 py-4 text-sm font-semibold tracking-wider hover:bg-white/10 hover:border-white/50 transition-all duration-300 cursor-pointer rounded-full backdrop-blur-sm">
  按钮文本
</button>
```

## 布局模式

### 英雄区块（全屏）
- 全屏高度背景图片带渐变遮罩
- 居中内容，白色文字
- 动态背景光晕效果
- 两个行动按钮（主按钮和次按钮）
- 高度: `min-h-screen`

### 统计区块
- 深色背景 (`bg-primary`)
- 白色文字，强调色数字
- 四列网格展示统计数据
- 居中内容
- 悬停颜色变化效果

### 产品网格
- 响应式网格: `grid-cols-1 md:grid-cols-2 lg:grid-cols-3`
- 带悬停效果的产品卡片（缩放、阴影、上移）
- 一致的间距和对齐

### 关于区块
- 桌面端双列布局
- 右侧文字，左侧图片（带装饰性背景偏移）
- 清晰的排版和间距
- 功能亮点图标

### 视频展示区块
- 深色背景带光晕效果
- 左侧文字，右侧视频/图片
- 播放按钮覆盖层

### CTA 区块
- 渐变背景
- 居中内容
- 两个行动按钮

## RTL 与方向（口径：一律用逻辑属性）

站点 10 种语言里有 **ar（阿语）和 he（希伯来语）是 RTL**，两者的翻译包早已完整，
根布局也按 cookie 输出 `<html dir>`。所以"方向"不是一个待办，而是已经生效的行为——
**任何物理方向类都会在 RTL 下静默错位，而在 LTR 下看不出任何问题。**

| 不要写 | 要写 | 含义 |
|---|---|---|
| `ml-*` / `mr-*` | `ms-*` / `me-*` | 内联方向的外边距 |
| `pl-*` / `pr-*` | `ps-*` / `pe-*` | 内联方向的内边距 |
| `left-*` / `right-*` | `start-*` / `end-*` | 绝对定位的内联边 |
| `text-left` / `text-right` | `text-start` / `text-end` | 文本对齐到行首/行尾 |
| `border-l` / `border-r` | `border-s` / `border-e` | 内联方向的边框 |
| `rounded-l/r`、`rounded-tl/tr/bl/br` | `rounded-s/e`、`rounded-ss/se/es/ee` | 圆角 |
| `style={{ borderRight }}` | `borderInlineEnd` | 内联样式同理 |

**已实测的前提**（Tailwind v4.2.4）：负值逻辑类 `-start-4`、`-ms-1`、`-me-2`、
`-start-[9999px]` 都会正常生成；而 `rounded-l/r`、`border-l/r`、`text-left`
**确实仍是物理属性**（生成 `border-top-right-radius` / `border-left-width` /
`text-align: left`），所以它们必须被拦下。

**例外只有一处**：`left-1/2` + `-translate-x-1/2` 的**物理居中**（ProductForm 的
「主图」徽章）。它是物理的，LTR/RTL 下都居中；换成 `start-1/2` 会先 `right:50%`
再左移自身宽度，在 RTL 下偏掉半个元素宽。代码里有注释，别在清扫时顺手改掉。

**有守卫**：`lib/rtl.test.ts` 会扫描 `app/` + `components/` 源码，出现物理方向类或物理
内联样式即失败。确需保持物理的，必须在该文件的 `ALLOWED_CLASSES` 里登记并写明理由——
**别直接把测试关掉**，那等于把这条口径退回成口头约定。

**注释里的类名不算违规**：文档会用文字提到这些类名（例如解释某处为何保持物理），
守卫会先剥掉注释再扫描。

---

## 交互设计

### 悬停效果
- **产品卡片**: 图片缩放 1.1 倍，增加阴影，向上移动 8px
- **导航链接**: 从左到右的下划线动画
- **按钮**: 颜色变化，阴影效果
- **统计数字**: 悬停时颜色变为强调色
- **所有交互元素**: `cursor-pointer` 类

### 过渡效果
- **标准**: `transition-smooth` (0.3秒 cubic-bezier)
- **快速**: `transition-colors duration-200`
- **慢速**: `duration-500` 用于图片缩放
- **超慢**: `duration-700` 用于卡片悬停

### 动画效果
- **脉冲光晕**: `animate-pulse` 背景装饰
- **弹跳箭头**: `animate-bounce` 滚动提示
- **浮动动画**: `animate-float` 悬浮效果

## 响应式设计

### 断点
- **移动端**: `375px` - 单列，堆叠布局
- **平板**: `768px` - 双列，调整间距
- **桌面端**: `1024px` - 三列，完整布局
- **大桌面**: `1440px` - 最大宽度容器

### 移动端考虑
- 堆叠式导航菜单（深色背景）
- 单列网格
- 触摸友好的按钮尺寸（最小 44px 高度）
- 移动端优化图片
- 汉堡菜单动画

## 无障碍设计

### 颜色对比度
- 所有文本符合 WCAG AA 标准（最小 4.5:1）
- 交互元素有清晰的视觉反馈
- 颜色不是状态的唯一指示器

### 键盘导航
- 所有交互元素可通过键盘访问
- 可见的焦点状态
- 逻辑的 Tab 顺序

### 屏幕阅读器
- 所有图片都有正确的 alt 文本
- 语义化 HTML 结构
- 需要的地方添加 ARIA 标签

## 避免的反模式

1. **不使用表情符号图标** - 使用 SVG 图标（Heroicons、Lucide）
2. **悬停时不产生布局偏移** - 使用颜色/不透明度过渡，不使用缩放变换影响布局
3. **不使用不可见边框** - 在浅色模式下使用 `border-gray-200`
4. **不使用低对比度文本** - 静音文本最小使用 `#4B5563` (gray-600)
5. **不使用不一致的间距** - 使用一致的最大宽度和内边距
6. **不使用方形按钮** - 使用圆角按钮（`rounded-full`）

## 性能指南

1. **图片优化**
   - 使用 Next.js Image 组件
   - 设置适当的质量（80-90）
   - 对非关键图片使用 `loading="lazy"`
   - 使用 `sizes` 属性优化响应式图片
   - 对折叠以下内容实现懒加载

2. **代码分割**
   - 对重型组件使用动态导入
   - 懒加载非关键区块
   - 优化包大小

3. **CSS 优化**
   - 使用 Tailwind 工具类
   - 最小化自定义 CSS
   - 在 Next.js 中启用 CSS 优化
   - 使用 `@layer` 组织样式

4. **交互优化**
   - 使用 `will-change` 优化动画
   - 使用 GPU 加速属性（transform, opacity）
   - 避免布局抖动

## 品牌指南

### Logo
- **文本**: "KLEARVOY"
- **字体**: Inter，粗体
- **颜色**: 主色 (#171717) 或白色（深色背景）
- **字间距**: 宽 (tracking-widest)

### 品牌语调
- 专业且权威
- 清晰简洁
- 专注于质量和可靠性
- 国际化吸引力（B2B 受众）

### 摄影
- 高质量产品图片
- 干净、极简的背景
- 一致的灯光和角度
- 专业的呈现
- 工业风格的工厂展示

### 图标
- 使用 Heroicons 或 Lucide 图标库
- 统一的描边宽度
- 一致的尺寸和间距

## 新增功能

### 玻璃拟态效果
```css
.glass-effect {
  background: rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.2);
}
```

### 背景光晕
- 使用 `blur-3xl` 创建柔和的光晕效果
- 配合 `animate-pulse` 实现动态效果
- 增强视觉层次感

### 平滑滚动
```css
html {
  scroll-behavior: smooth;
}
```