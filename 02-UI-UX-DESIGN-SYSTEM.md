# 02. 双核交互状态机与杂志级视觉规范 (v2.0 UI/UX & Viral Card Spec)

> **视觉总基调：「精密仪器 × 纸质出版物」（Raycast 的操控爽感 + 锤子便签 / Monocle 杂志的排版克制感）**。
> 编码 AI 必须严格执行本规范的所有布局尺寸、状态机转换、图标选型与卡片样式。**严禁在任何界面控件中使用粗糙原生 Emoji（如 📄🖼✂），一律使用 `lucide-react` 图标库（统一 `strokeWidth={1.75}`）**！

---

## 1. 视觉设计戒律（Design Commandments）

1. **拒绝廉价 AI 塑料感**：严禁紫粉蓝霓虹渐变、严禁大面积发光炫光、严禁圆滚滚的超大玩具圆角。全站唯一品牌强调色为**琥珀暖橙（Amber Ochre）**。
2. **数字与序号等宽对齐**：所有队列编号（`#01`）、统计大数字、表格对比数值、倒计时必须应用 `font-variant-numeric: tabular-nums`（Tailwind `tabular-nums`）。
3. **跨平台原生标题栏礼仪**：
   - **macOS**：`StudioWindow` 使用 `titleBarStyle: 'hiddenInset'`（保留系统原生红黄绿交通灯，顶部 Header 左侧留白 `padding-left: 78px`，不显示重复的自定义关闭按钮）。
   - **Windows**：使用无边框 `frame: false`，顶部 Header 右侧渲染精致的最小化 `Minus`、最大化 `Square`、关闭 `X` 按钮。
4. **每次复制/粘贴必有即时微反馈**：无论是点贴碎片、复制高清 PNG 还是复制 Markdown，按钮必须就地切换为 `1.5s` 的绿色 `✓ 已复制 / 已贴入` 状态（绝不能点了毫无反应让用户怀疑没生效！）。

---

## 2. Design Tokens（`src/styles/tokens.css` 完整权威定义）

```css
:root, [data-theme="paper"] {
  --bg-base:        #F4F1EA;   /* 工坊主背景：温润原浆纸 */
  --bg-elevated:    #FBFAF6;   /* 卡片与浮层表面 */
  --bg-sunken:      #EAE5DA;   /* 画布桌垫 / 凹槽背景 */
  --bg-hover:       #EFECE4;   /* 列表悬停态 */
  --ink-1:          #1F1D18;   /* 一级主标题与正文 */
  --ink-2:          #575248;   /* 二级说明文字 */
  --ink-3:          #8C8578;   /* 三级弱化元数据/时间戳 */
  --line:           #DFD9CC;   /* 1px 标准分割线 */
  --line-strong:    #C9C1B0;   /* 强调边框 */
  --accent:         #D47424;   /* 核心琥珀橙 */
  --accent-soft:    #F7E5D2;   /* 琥珀浅底（选中/溯源脉冲） */
  --accent-ink:     #964D10;   /* 琥珀深色文字 */
  --success:        #2A7B4C;   /* 复制成功 / 粘贴完成反馈绿 */
  --success-soft:   #DEF2E6;
  --danger:         #C23E2B;   /* 急停警示 / 删除红 */
  --danger-soft:    #FADFD9;
  --capsule-glow:   rgba(212, 116, 36, 0.45);
}

[data-theme="obsidian"] {
  --bg-base:        #141310;
  --bg-elevated:    #1D1B17;
  --bg-sunken:      #0D0C0A;
  --bg-hover:       #26231D;
  --ink-1:          #EFECE4;
  --ink-2:          #B5AEA0;
  --ink-3:          #787266;
  --line:           #2E2B24;
  --line-strong:    #454035;
  --accent:         #E88D38;
  --accent-soft:    #382716;
  --accent-ink:     #F5AB62;
  --success:        #47A76E;
  --success-soft:   #193324;
  --danger:         #E05A47;
  --danger-soft:    #3B1C18;
  --capsule-glow:   rgba(232, 141, 56, 0.45);
}

[data-theme="swiss"] {
  --bg-base:        #F7F7F5;
  --bg-elevated:    #FFFFFF;
  --bg-sunken:      #EFEFEC;
  --bg-hover:       #F2F2EF;
  --ink-1:          #111111;
  --ink-2:          #484846;
  --ink-3:          #8E8E8A;
  --line:           #E4E4E0;
  --line-strong:    #CCCCC6;
  --accent:         #DC4C22;   /* 瑞士国际主义朱红橙 */
  --accent-soft:    #FDE8E1;
  --accent-ink:     #A63413;
  --success:        #1F7A4C;
  --success-soft:   #DCF2E6;
  --danger:         #C83228;
  --danger-soft:    #FCE2E0;
  --capsule-glow:   rgba(220, 76, 34, 0.42);
}

:root {
  --font-ui:    "Inter", "SF Pro Text", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", system-ui, sans-serif;
  --font-serif: "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", "Georgia", serif;
  --font-mono:  "JetBrains Mono", "SF Mono", "Cascadia Mono", Consolas, monospace;

  --r-pill: 999px;
  --r-card: 12px;
  --r-item: 8px;
  --r-btn:  6px;

  --shadow-card: 0 1px 2px rgba(25, 22, 18, 0.05), 0 6px 20px rgba(25, 22, 18, 0.06);
  --shadow-pop:  0 8px 30px rgba(25, 22, 18, 0.16), 0 1px 3px rgba(25, 22, 18, 0.08);

  --ease-out:    cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.32, 1.28, 0.38, 1);
}
```

### 标准图标映射表（`lucide-react`）
- 碎片类型：`text` -> `AlignLeft` | `rich` -> `FileText` | `image` -> `Image` | `snip` -> `Scan` | `file` -> `Paperclip`
- 快贴动作：点击即贴 -> `CornerDownLeft` | 仅复制 -> `Copy` | 置顶固定 -> `Pin` | 重置未贴 -> `RotateCcw` | 循环模式 -> `Repeat` | 消耗模式 -> `ListChecks` | 连发 -> `Zap` | 停止连发 -> `OctagonX`

---

## 3. 边缘微光胶囊（`CapsuleApp.tsx`）— 6 态精密交互规范

> **画布约束**：`CapsuleWindow` 固定为 `320px × 560px` 透明穿透窗口，紧贴屏幕右边缘。内部所有组件靠右对齐（`justify-end items-center`），仅 `.interactive-surface` 区域响应鼠标事件，其余空白区 `100%` 鼠标穿透。

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> COLLECT_ON : Alt+Q 开启连采
    COLLECT_ON --> IDLE : Alt+Q 关闭连采
    IDLE --> FLASH_TOAST : 吞入新碎片 (持续 1.4s)
    COLLECT_ON --> FLASH_TOAST : 吞入新碎片 (持续 1.4s)
    FLASH_TOAST --> IDLE : 动效结束 (非连采)
    FLASH_TOAST --> COLLECT_ON : 动效结束 (连采中)
    IDLE --> PEEK_CONSOLE : 鼠标移入右缘感应条
    COLLECT_ON --> PEEK_CONSOLE : 鼠标移入右缘感应条
    PEEK_CONSOLE --> IDLE : 鼠标移出面板 280ms
    IDLE --> BURST_ACTIVE : Alt+Shift+V 启动连发
    PEEK_CONSOLE --> BURST_ACTIVE : 点击连发按钮
    BURST_ACTIVE --> IDLE : 连发完成 / 按 Esc / 点击停止
    IDLE --> DRAG_HOVER : 拖起内容靠近屏幕右缘
    DRAG_HOVER --> FLASH_TOAST : 松手释放入篮
```

### 3.1 六种状态精确视觉规格

1. **`IDLE`（默认静默态）**：
   - 贴右缘居中渲染一条 `6px × 104px` 圆角左半胶囊条（`rounded-l-full`）。
   - 若暂存篮为空：`bg-ink-3/30` 极低调半透明；若暂存篮非空（`count > 0`）：`bg-accent/75`，鼠标靠近时微亮，顶端嵌一个小圆点提示内有待办碎片。
2. **`COLLECT_ON`（`Alt+Q` 连采激活常驻态）**：
   - 胶囊条加宽至 `22px × 116px`，背景 `bg-accent text-white shadow-pop`，内部纵向排列：呼吸闪烁的白色录制圆点 + 竖排字 `连采` + 底部数字徽标 `count`。让用户一眼明确当前每一次复制都在自动入队！
3. **`FLASH_TOAST`（吞入瞬间确认微吐司 — 根治 BUG-01）**：
   - 当新碎片入篮时，从右缘丝滑向左弹出（`translateX(100%) -> translateX(0)`，`220ms --ease-spring`）一张 **`236px × 62px`** 的精致迷你卡片（停留 `1.4s` 后自动滑回右缘，期间**零焦点抢占**）：
     - 第一行：左侧琥珀徽标 `+#4 已入篮` + 右侧来源小字 `Chrome`；
     - 第二行：若是文字显示 `1` 行截断摘要（如 `"iPhone 17 Pro 起售价 7999..."`）；若是截图显示右侧 `36×36` 圆角缩略图！
4. **`BURST_ACTIVE`（连发自动粘贴运行态 — 安全最高优先级）**：
   - 只要处于自动连发或循环连发中，固定展开一张 `256px × 56px` 的高对比悬浮控制条（`bg-elevated border-2 border-danger shadow-pop rounded-l-card`）：
     - 左侧脉冲图标 `Zap` + 文案：`连发粘贴中 · 第 3/8 条 (Tab)`；
     - 右侧醒目红色按钮：`[⏹ 停止 (Esc)]`（点击立即调用 `stopBurst()`）。
5. **`DRAG_HOVER`（拖拽吸入态）**：
   - 展开 `160px × 220px` 虚线琥珀色磁吸框（`border-2 border-dashed border-accent bg-accent-soft/90`），居中图标与文案：`松手收入拾片篮`。
6. **`PEEK_CONSOLE`（鼠标悬停展开：全能快贴与合成控制台，`304px × 520px`）**：

```text
┌─────────────────────────────────────────────┐
│ 拾片篮 (6)          [● 连采中]  [工坊 ↗] [×]│  <- 顶部栏：连采开关 + 打开主窗
├─────────────────────────────────────────────┤
│ 模式: [消耗贴 ✓ | 循环贴]   顺序: [正序 ↑]  │  <- 快贴控制第一行 (Alt+V)
│ 连发: [↵换行][⇥跳格][无][合并]  [⚡连发贴]  │  <- 快贴控制第二行 (Alt+Shift+V)
├─────────────────────────────────────────────┤
│ ┌─ ▶ #01 · Chrome · zhihu.com ─── [📌][📋][×]│  <- 循环游标高亮 / 悬浮操作组
│ │ 电池续航实测达到 14 小时 20 分钟，发热控制…│     (左键点卡片主体 = 立即贴入当前窗口！)
│ └───────────────────────────────────────────│
│ ┌─   #02 · 截图 · 15:40 ───────── [📌][📋][×]│
│ │ [缩略图 44x32] 京东自营到手价对比截图      │
│ └───────────────────────────────────────────│
│ ┌─ ✓ #03 · 微信 (已贴) ────────── [↺ 重置]  │  <- 软消耗已贴态（半透明，不粗暴删除）
│ │ 客户要求周五前交付第一版报价单             │
│ └───────────────────────────────────────────│
├─────────────────────────────────────────────┤
│ [↺ 重置已贴(1)]              [合并复制全文] │  <- 队列快捷维护栏
│ [      ✦ 一键 AI 合成卡片 (6条碎片) ▸     ] │  <- 主行动按钮 -> 打开 Studio 并合成
└─────────────────────────────────────────────┘
```

---

## 4. 合成工坊主界面（`StudioApp.tsx`）重构规范

窗口默认尺寸 `1220px × 800px`（最小 `980px × 640px`），采用清晰的三栏工作台：

### 4.1 顶部通栏 Header（高 `42px`，支持拖拽移动窗口）
- **左侧**（Mac 留出 `78px` 交通灯安全间距）：品牌标识 `■ 拾片 SnapWeave` + 当前状态胶囊（如 `连采模式开启中`）。
- **右侧操作区**（`no-drag`）：
  - `[🕘 历史卡片 (12)]`（点击展开右侧抽屉浏览最近 30 次合成快照，点击秒级恢复画布与当时的碎片快照）
  - `[⚙ 偏好与模型设置]`（点击打开模态/抽屉设置面板，不再挤占右侧常驻控制栏空间！）
  - Windows 平台显示窗口最小化/最大化/关闭按钮组。

### 4.2 左栏：碎片与快贴管理池（宽 `300px`）
- **顶部工具条**：`已选 5/6 条` | `全选` | `[+ 新建文本碎片]` | `[清空/新一轮]`（点击后将当前碎片标记归档，底部弹出 5 秒 `[撤销清空]` 吐司防手滑！）。
- **碎片卡片列表**：
  - 支持上下微调顺序（或拖拽排序），序号徽标 `[1] [2] ...` 与中间卡片引用角标严格一一对应。
  - **图片/截图碎片必须渲染真实缩略图**（`<img src="weave-asset://fragments/xxx.png" className="mt-1.5 max-h-28 w-full object-cover rounded border border-line" />`）。
  - 底部显示可点击的精简域名胶囊（如 `🔗 zhihu.com ↗`，而非一长串丑陋的原始 URL 乱码）。
  - **双向溯源联动**：当鼠标在中间合成卡片悬停角标 `[2]` 时，左侧第 `[2]` 号碎片自动平滑滚动居中，并呈现琥珀色高亮外框与柔和背景色过渡。
- **左栏底部快捷条**：`[📋 合并复制选中原文]`（方便用户直接把整理好顺序的多条碎片一次性拷走）。

### 4.3 中栏：杂志级实时画布（`flex-1`，带桌垫质感背景 `bg-sunken`）
- **画布顶部悬浮迷你栏**：缩放比例切换 `75% | 100% | 自适应` + 画布状态提示（`💡 点击卡片标题或正文可直接微调文字`）。
- **核心交互升级——卡片文字原地轻编辑（Inline Polish）**：
  - AI 合成出卡片后，如果用户觉得标题某个词不够准，**无需重新消耗 Token 调 AI**，直接点击卡片上的标题或段落即可 `contentEditable` 原地改两个字，改完直接点导出超清 PNG！
- **无损多模板缓存**：同一批碎片在当前会话中，从 `Bento` 切到 `决策对比表` 时若已生成过则秒切缓存，未生成过则触发生成；**合成过程绝对不归档/不清空左侧碎片池**！

### 4.4 右栏：模板视觉选择器与四路复制台（宽 `320px`）
1. **模板选择区（`2×2` 图文大按钮）**：每个按钮带微型排版线框 SVG 示意 + 名称 + 适用场景副标题：
   - **决策对比表**（比价 / 选型 / 优劣横评）
   - **Bento 便当盒**（多维摘要 / 核心数读）
   - **一页纸简报**（周报 / 纪要 / 行动清单）
   - **溯源脉络卡**（时间线 / 事件推演 / 证据链）
2. **纸张主题与角标控制**：
   - 三枚带真实色彩预览圆环的主题按钮：`暖砂纸感`、`曜石暗夜`、`瑞士白`；
   - 开关：`显示底部「拾片」品牌角标`（默认开启，设计极度克制美观）。
3. **AI 意图微调区**：
   - 4 个一键风格胶囊：`[更精炼]` `[突出数字结论]` `[犀利客观]` `[适合发群汇报]`（点击自动填入或追加到微调框）；
   - 输入框 + 主合成按钮 `[✦ 开始合成 / 重新合成]`（生成中显示流式进度与取消按钮）。
4. **底部核心交付区（四路复制与导出）**：
   - **主按钮（通栏醒目琥珀色）**：`[🖼 复制 3x 超清卡片图]`（点击后生成 `2160px` PNG 写入剪贴板，按钮变为绿色 `✓ 已复制超清图，去微信粘贴吧！`）
   - **副按钮行（三列并排）**：`[💾 存 PNG]` | `[📝 复制 MD]` | `[✨ 复制富文本]`

---

## 5. 设置面板与「交互式快捷键录制器」规范

打开 `[⚙ 偏好与模型设置]` 抽屉时，必须提供丝滑的人性化配置体验：

1. **AI 模型配置（预设联动）**：
   - 选择供应商下拉框时，**自动填充默认 `API Base URL` 与推荐模型名**（用户只需填一个 API Key 即可用！）：
     - `Mock 离线演示`（免 Key 开箱体验全流程）
     - `DeepSeek` -> 自动填 `https://api.deepseek.com/v1`，模型 `deepseek-chat`
     - `OpenAI / 兼容中转` -> 自动填 `https://api.openai.com/v1`，模型 `gpt-4o-mini`
     - `Google Gemini (OpenAI 兼容端点)` -> 自动填 `https://generativelanguage.googleapis.com/v1beta/openai/`，模型 `gemini-2.5-flash`
     - `本地 Ollama` -> 自动填 `http://localhost:11434/v1`
   - 右侧附带 **`[测试连接]`** 按钮，点击发送极简 ping 请求并显示 `✓ 连接成功 (320ms)` 或具体报错原因。
2. **快捷键录制器组件（`<ShortcutRecorder />` — 严禁裸文本输入框！）**：
   - 每个快捷键项显示为按键帽外观（如 `⌥` `V` 或 `Alt + Shift + S`）。
   - 点击后进入录制态：`[请按下组合键… Esc 取消]`，监听键盘按下修饰键（`Cmd/Ctrl/Alt/Shift`）+ 主键，自动组装成合法 Electron Accelerator 字符串并校验冲突后立即生效！

---

## 6. 四套裂变级卡片模板精确排版规范（固定 `720px` 逻辑画布）

所有卡片包裹在统一的 `<CardFrame>` 中：
- 顶部 `6px` 品牌色细条 + 极轻微纸张肌理背景 + 内边距 `padding: 44px 48px 36px`；
- 顶部元眉（Eyebrow）：左侧大写英文模板分类（如 `DECISION MATRIX · 决策横评`），右侧生成日期；
- 主标题：`font-serif` `28px` 字重 `700` 行高 `1.3`，副标题 `14px text-ink-2`；
- 底部签名栏（Footer）：左侧展示**真实来源域名胶囊组**（如 `来源依据：[1] zhihu.com  [2] jd.com  [3] 微信聊天`），右侧克制角标 `■ 拾片 SnapWeave`。

### 模板 1：`CompareCard`（决策对比表）
- 顶部若有图片碎片绑定到对比项，在表头各方案名称上方渲染 `100% × 110px` `object-cover` 圆角实拍/截图头图！
- 对比表格采用无竖线杂志风横线表，表头方案名加粗，推荐胜出方案（`best`）列自带浅琥珀底色徽章 `★ 综合首选`。
- 底部独立一块圆角沉降框 `bg-accent-soft/45 border border-accent/30 p-4`：**「最终选购/决策建议（Verdict）」**。

### 模板 2：`BentoCard`（Bento 信息便当盒）
- `6` 列 CSS Grid（`grid-cols-6 gap-3.5`），支持 `span: 2 | 3 | 4 | 6` 非对称混排。
- 支持三种格子变体：
  - `'stat'`（核心数读格）：超大等宽数字 `32px font-bold text-accent-ink` + 单位 + 简短注解；
  - `'image'`（图文视觉格）：左侧或顶部嵌入来自截图碎片的清晰配图（`imageRef` 指向对应图片碎片序号）+ 图注；
  - `'text'`（洞见要点格）：小标题 + 精炼结论 + 右上角溯源角标。

### 模板 3：`BriefCard`（一页纸汇报纪要）
- 仿经典《金融时报》/ 锤子便签执行简报排版：
  - 第一板块 **「核心结论 Key Takeaways」**（带编号 `01 / 02 / 03` 醒目左侧导引线）；
  - 第二板块 **「关键数据与事实 Key Metrics」**（双列紧凑卡片）；
  - 第三板块 **「下一步行动项 Next Actions」**（带方形复选框视觉符号 `☐`）。

### 模板 4：`TraceCard`（溯源脉络与证据链卡）
- 左侧贯穿一条 `2px` 垂直时间/逻辑轴线，每个节点左侧标明来源徽标与序号，右侧卡片展示提炼后的节点事实（若原碎片是截图则附带右对齐缩略图）；
- 底部收束于一块深色反白或强调色边框的 **「全局推演结论」**。
