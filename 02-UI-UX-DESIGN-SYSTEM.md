# SnapWeave（拾片）— 02 UI/UX 设计系统规范

> 本文档是 SnapWeave 视觉与交互的**唯一权威来源**。所有色值、圆角、动效参数必须使用本文档的 Design Tokens（CSS 变量），**严禁硬编码色值**、严禁使用 AI 常见的紫粉渐变、毛玻璃滥用与过度阴影。整体气质：**纸感、克制、杂志级排版**——对标锤子便签 / Notion 印刷感，而非 SaaS 仪表盘。

---

## 1. 视觉戒律（Design Commandments）

1. **无渐变、无彩虹**。品牌强调色只有一个琥珀暖橙，一切"高级感"靠留白、字重、网格达成。
2. **纸的隐喻**：底是纸（微暖灰白 / 深墨），卡片是剪下来的纸片（1px 细边 + 极浅投影），不是玻璃。
3. **阴影必须极轻**：最大阴影不超过 `0 2px 12px rgba(0,0,0,.08)`；悬浮态最多加深到 `.12`。
4. **圆角分级**：胶囊 `999px`；卡片 `10px`；碎片条目 `8px`；按钮 `6px`。禁出现其他圆角值。
5. **字号阶梯固定**：见 Tokens，禁出现任意 px。
6. **动效三原则**：快（120–300ms）、弹性克制（cubic-bezier 固定三档）、可完全关闭（`prefers-reduced-motion` 及设置开关）。
7. **中文排版**：中西文混排自动空格（`pangu` 式间距交给 CSS `letter-spacing` 与自动 margin 微调即可，MVP 不做注入空格）。

---

## 2. Design Tokens（`src/styles/tokens.css` 唯一定义处）

### 2.1 三主题配色

```css
:root, [data-theme="paper"] {            /* 暖砂纸感（默认亮色） */
  --bg-base:        #F4F1EA;   /* 纸底 */
  --bg-elevated:    #FBFAF6;   /* 卡片纸 */
  --bg-sunken:      #EAE6DC;   /* 凹陷区/代码块底 */
  --ink-1:          #23201B;   /* 主文字 */
  --ink-2:          #57524A;   /* 次文字 */
  --ink-3:          #8B8578;   /* 弱化/时间戳 */
  --line:           #E0DACD;   /* 1px 细边 */
  --accent:         #D97E2B;   /* 琥珀橙 —— 唯一强调色 */
  --accent-soft:    #F6E3CC;   /* 强调色浅底（高亮溯源用） */
  --accent-ink:     #9C5512;   /* 强调色深文字 */
  --danger:         #C0432F;
  --capsule-glow:   rgba(217,126,43,.55);
}
[data-theme="obsidian"] {              /* 曜石暗夜 */
  --bg-base:#15140F; --bg-elevated:#1E1C16; --bg-sunken:#0E0D0A;
  --ink-1:#EDE8DC; --ink-2:#B5AFA1; --ink-3:#7C766A;
  --line:#333026; --accent:#E8923E; --accent-soft:#3D2C17;
  --accent-ink:#F0A95C; --danger:#D9624C;
  --capsule-glow:rgba(232,146,62,.5);
}
[data-theme="swiss"] {                 /* 极简瑞士白 */
  --bg-base:#FFFFFF; --bg-elevated:#FFFFFF; --bg-sunken:#F4F4F2;
  --ink-1:#111111; --ink-2:#4A4A48; --ink-3:#9A9A96;
  --line:#E6E6E2; --accent:#E0582A; --accent-soft:#FDE9E2;
  --accent-ink:#B23E18; --danger:#C03828;
  --capsule-glow:rgba(224,88,42,.5);
}
```

### 2.2 字体与字号

```css
:root {
  --font-ui:   "SF Pro Text","PingFang SC","Microsoft YaHei UI",system-ui,sans-serif;
  --font-serif:"Source Han Serif SC","Noto Serif CJK SC","Songti SC",serif;  /* 卡片标题用 */
  --font-mono: "SF Mono","JetBrains Mono",Consolas,monospace;

  --fs-xs:11px; --fs-sm:12.5px; --fs-md:14px; --fs-lg:17px;
  --fs-xl:22px; --fs-xxl:30px;          /* 卡片标题 */
  --lh-tight:1.25; --lh-body:1.65;

  --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px;
  --space-6:24px; --space-8:32px; --space-10:40px;

  --r-pill:999px; --r-card:10px; --r-item:8px; --r-btn:6px;

  --shadow-card:0 1px 2px rgba(35,32,27,.05),0 2px 12px rgba(35,32,27,.06);
  --shadow-pop: 0 4px 24px rgba(35,32,27,.12);

  --ease-out:cubic-bezier(.22,.9,.3,1);
  --ease-spring:cubic-bezier(.34,1.4,.4,1);
  --dur-fast:120ms; --dur-med:220ms; --dur-slow:320ms;
}
```

Tailwind 通过 `tailwind.config.ts` 将上述变量映射为 `bg-base`、`ink-1`、`accent` 等语义类名；**组件中禁止 `text-[#xxx]`**。

---

## 3. 边缘微光胶囊（Capsule）— 四态状态机

### 3.1 状态机

```
        ┌──────────┐  fragment-added   ┌──────────┐
        │  IDLE    │ ────────────────▶ │  FLASH   │
        │ (6px缝)  │                   │ (1.2s)   │
        └──────────┘ ◀──────────────── └──────────┘
            │  ▲        动效结束自动回落
 hover-enter│  │hover-leave
            ▼  │
        ┌──────────┐  click/快捷键    ┌──────────┐
        │ PEEK     │ ───────────────▶ │  STUDIO  │
        │(展开速览) │                  │ (工坊接管)│
        └──────────┘ ◀──── esc─────── └──────────┘
```

| 态 | 尺寸/外观 | 交互 |
| :--- | :--- | :--- |
| **IDLE** | 屏幕右缘 `6px × 120px` 竖条，`--accent` 色，50% 透明度，4s 一次呼吸（透明度 .35↔.65） | 鼠标穿透（`ignoreMouseEvents`），不打扰 |
| **FLASH** | 竖条向左延展至 `40px`，发出 `--capsule-glow` 外发光，内嵌白色 `+1` 计数字，1.2s 后弹回 IDLE | 纯视觉，零焦点 |
| **PEEK** | 光标贴近右缘（热区 24px）→ 展开 `220px × 480px` 浮层：碎片列表（最新在上，每条 2 行截断 + 来源 favicon/应用名），顶部计数 `暂存篮 · n`，底部按钮「合成 ▸」 | 列表项悬停显示完整来源；点空白/移出 400ms 收回 IDLE |
| **STUDIO** | 胶囊整体左滑退场（`translateX(100%)`），工坊主窗从右侧滑入 | esc 或关闭工坊后胶囊滑回 |

### 3.2 动画参数

- IDLE→FLASH：宽 `6→40px` `--dur-med` `--ease-spring`；发光 `box-shadow:0 0 24px var(--capsule-glow)` 渐入渐出。
- FLASH→IDLE：回落 `--dur-slow` `--ease-out`。
- PEEK 展开：`transform:translateX(0)` 自 `translateX(100%)`，`--dur-med`；逐项 `stagger 30ms` 淡入。
- `prefers-reduced-motion`：所有过渡降为 80ms 淡入淡出，呼吸与弹性禁用。

---

## 4. 合成工坊（Studio）三栏布局

```
┌────────────────────────────────────────────────────────────┐
│ 自定义标题栏 32px：SnapWeave · 工坊      [主题][设置][— ▢ ×] │
├──────────────┬───────────────────────────┬─────────────────┤
│ 碎片池 280px │      成果画布 自适应        │  控制栏 300px    │
│ (可拖选/多选) │   (卡片实时渲染区)         │ 模板/主题/微调/导出│
└──────────────┴───────────────────────────┴─────────────────┘
```

### 4.1 左栏 · 碎片池

- 顶部：计数 + 「全选 / 清空 / 仅选未归档」。
- 每条碎片卡片：`--bg-elevated` 底、`--r-item`、1px `--line` 边。
  - 第 1 行：类型图标（📄text / 🖼image / 📎file / ✂snip）+ 来源应用名 + 时间 `HH:mm`。
  - 第 2–3 行：内容摘要两行截断（`line-clamp:2`）。
  - 右上：复选框（合成选集）；悬停显示「跳回来源 ↗」「删除 ×」。
- **溯源高亮态**：被结论角标引用时，条目加 `2px solid var(--accent)` + `--accent-soft` 底 + 4s 呼吸脉动（`opacity .7↔1`）。
- 碎片顺序固定时间倒序，编号 `[1]..[n]` 即角标 ID，**按选择集重新连续编号**后才送入 LLM。

### 4.2 中栏 · 成果画布

- 底 `--bg-base`，卡片居中 `max-width:720px`，卡片为 `--bg-elevated` + `--r-card` + `--shadow-card`。
- 顶部模板切换条（4 模板分段控件 `--r-pill`）；生成中流式渲染：骨架块逐段落位（shimmer 用 `--bg-sunken`，禁止转圈菊花）。
- 卡片内每条结论右上角标 `¹ ² ³`（superscript，`--accent-ink`，`--fs-xs`）；角标可点/悬停 → 触发左栏溯源高亮。
- 画布缩放：`Cmd/Ctrl +/-/0` 仅影响预览，不影响导出。

### 4.3 右栏 · 控制栏

自上而下：
1. **模板选择**：4 个大按钮带缩略示意图（决策对比表 / Bento 便当盒 / 一页简报 / 脉络卡）。
2. **主题**：纸感 / 曜石 / 瑞士白 三选（即时预览）。
3. **微调指令栏**：单行输入（placeholder："语气更克制一点 / 只要 3 行结论…"），Enter 重新生成；最近 5 条指令历史下拉。
4. **导出**：`导出高清 PNG`（主按钮，`--accent` 填充白字）、`复制 Markdown`、`复制富文本` 次按钮。
5. 底部：模型状态行（当前模型名 / Mock 模式标 / token 用量）。

### 4.4 全局交互细节

- 全应用 `cursor:default` 为主；可点元素 `cursor:pointer`；拖拽 `grabbing`。
- 所有浮层统一 `--shadow-pop` + `--r-card`。
- 空态文案克制："双击复制，碎片会出现在这里。" 配 1 张线性插图，不放营销话术。

---

## 5. 四套导出卡片模板（精确排版）

通用规格：逻辑宽 `720px`（导出 3x = 2160px），内边距 `48px`，背景 `--bg-base`，四周留 `24px` 出血白边。右下角统一**品牌角标**：`拾片 SnapWeave` 8pt `--ink-3` + 左侧 `8px` 琥珀小方块——**唯一品牌露出位，禁止额外加水印**。卡片顶 `6px` 通栏 `--accent` 细线（纸边撕线意象）。

### 5.1 Bento 信息便当盒 `bento`

- 网格 `grid-template-columns:repeat(6,1fr)`，单元格跨 `2/3/6` 由 LLM 输出的 `span` 决定。
- 每格：`--bg-elevated`、`--r-card`、padding `20px`；格内小标题 `--fs-xs uppercase tracking .08em --ink-3`，正文 `--fs-md --lh-body`。
- 数字高亮格（`variant:"stat"`）：`--fs-xxl --font-serif` 数字 + 单位小字。

### 5.2 决策对比表 `compare`

- 首行表头：对象名 `--fs-lg --font-serif`；首列维度名 `--fs-sm --ink-2`。
- 单元格结论文字 `--fs-sm`，优选项格底 `--accent-soft` + 左上角 `★` 琥珀标。
- 底部「一句话结论」通栏：`--font-serif --fs-lg` + `‹[n]›` 溯源角标。
- 表格线仅横线 `--line`，**无竖线无表格外框**（瑞士排版）。

### 5.3 一页纸汇报纪要 `brief`

- 标题 `--fs-xxl --font-serif`；副题/日期 `--fs-sm --ink-3`。
- 三段式：`要点`（3–5 条，`--fs-md`，条首 `—` 短横无圆点）、`数据`（行内 **加粗数字**）、`下一步`（`☐` 空心框清单）。
- 条间距 `--space-4`，段间距 `--space-8`；底部细分隔线 + 来源角标行。

### 5.4 脉络溯源卡 `trace`

- 纵向时间轴：左 `2px --line` 轴线，节点 `8px` 琥珀圆点；每节点：时间 `--fs-xs --ink-3` + 碎片摘要 `--fs-sm` + 来源链接 `--accent-ink` 下划线。
- 右下「结论区」引用块：左 `3px --accent` 竖条 + `--fs-md --font-serif`。
- 用途："我从哪看到这些"——适合分享到群聊时佐证信息链。

### 5.5 角标与溯源呈现

- 结论角标：上标数字，hover 浮层显示对应碎片首 60 字；点击=工坊内高亮，导出图上为静态上标。
- 卡片底部固定一行 `来源 ¹ ² ³ · 拾片合成`（`--fs-xs --ink-3`）。

---

## 6. 图标与资源

- 图标集：`lucide-react`（线性、1.5px 描边、尺寸 14/16/18 三档），禁止混用 emoji 图标做 UI 图标（碎片类型符可用字符符号，保持克制）。
- 应用图标：胶囊抽象形（竖条+微光），交付 `icns/ico/png`。
