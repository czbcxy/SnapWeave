# SnapWeave（拾片）v2.0 — 总控架构与重构指南 (Master Blueprint for Coding AI)

> **致接手编码的 AI（Coding Agent）**：
> 当前仓库已存在一版初步代码（v1），但在底层跨平台机制、复制粘贴引擎、窗口动画与导出排版上存在**多处严重结构性缺陷**。
> 请**不要修修补补**，必须在阅读完 `00` ~ `03` 四份 v2.0 权威设计文档后，对照本文档第 3 节的《v1 代码致命缺陷审计与重构清单》对相应模块进行系统性重做。
> **核心铁律**：「跨窗口无感采集 + 全能队列快贴能力」与「一键高颜值 AI 卡片合成能力」是本产品的**双核心引擎**，二者同等重要，缺一不可！

---

## 1. 产品双核定位（Dual-Engine Product Vision）

SnapWeave 不只是一个低频的“AI 总结工具”，而是将**高频刚需的「跨窗口采集快贴队列」**与**深度整理的「杂志级 AI 碎片合成器」**融为一体的桌面效率神器（全部本地优先、无限次使用，无任何次数限制），共享同一个「边缘微光暂存篮」：

```mermaid
flowchart LR
    subgraph Input["1. 零打断采集层 (Mac & Win)"]
        C1["Cmd/Ctrl + C + C\n双击复制吞入"]
        C2["Alt + Q 连采模式\n单次复制自动入队"]
        C3["Alt + Shift + S\n框选截图直吞"]
        C4["屏幕右缘拖拽\n文字/图片/文件入篮"]
    end

    Basket[("核心枢纽\n拾片暂存篮\n(带来源URL/应用/顺序/置顶)")]

    subgraph EngineA["2A. 高频刚需：全能快贴引擎 (无限次使用)"]
        P1["悬停胶囊·点击随意贴\n(零抢焦点，指哪贴哪)"]
        P2["Alt + V 顺序单步贴\n(消耗填表模式 / 循环轮贴模式)"]
        P3["Alt + Shift + V 智能连发贴\n(支持 Enter换行 / Tab跳格填表 / 急停)"]
        P4["纯文本/原格式复制 & 批量合并复制"]
    end

    subgraph EngineB["2B. 深度整理与裂变：AI 合成工坊 (无限次使用)"]
        S1["4套杂志级卡片模板\n(决策对比/Bento/简报/脉络)"]
        S2["图文混排 + 双向溯源核验\n(点角标高亮原碎片 & 跳原网页)"]
        S3["真 3x (2160px) 离屏超清 PNG\n一键复制进剪贴板直贴微信/小红书"]
        S4["全结构 Markdown / 富文本 HTML 复制"]
    end

    Input --> Basket
    Basket --> EngineA
    Basket --> EngineB
```

---

## 2. 必须完整保留并升级的「复制/粘贴」核心能力清单

编码 AI 在重构时，**必须 100% 实现并打磨好以下全部复制与粘贴能力**（严禁删减或降级）：

1. **双模式采集入队**：
   - **默认模式（双击复制吞入）**：Mac `Cmd+C+C` / Win `Ctrl+C+C`（`120ms ~ 480ms` 内连续两次复制同一内容即入队，普通单次复制完全不受影响）。
   - **连采模式（`Alt+Q` 一键开关）**：开启后，每一次单次 `Cmd/Ctrl+C` 直接自动入队（适合连续从网页/表格采集十几个字段），边缘胶囊必须常亮琥珀色“连采中”指示，再按 `Alt+Q` 退出。
   - **截图与拖拽入队**：`Alt+Shift+S` 区域截图入队；拖拽文字/图片/文件到屏幕右缘自动吸附入队。
2. **四维快贴输出（Paste Engine）**：
   - **① 悬停胶囊「点击随意贴」（Point & Paste）**：鼠标移至屏幕右缘展开胶囊队列，因胶囊窗口 `focusable: false` 不抢焦点，**左键点击任意碎片即刻原位粘贴进当前前台输入框**（不出队、不打乱顺序游标）；同时每条碎片右侧悬浮提供：`[仅复制到剪贴板]`、`[置顶固定 Pin]`、`[删除]`。
   - **② 顺序消耗贴（`Alt+V` · Consume 模式）**：按队列顺序（支持切换 `FIFO 先入先贴` / `LIFO 后入先贴`）每次贴一条；贴过的条目转为**“已贴置灰态”**（支持一键「重置未贴状态」再来一轮，而不是粗暴永久删除导致贴错无法重来！钉住 `Pinned` 的常用项可免疫消耗）。
   - **③ 顺序循环贴（`Alt+V` · Cycle 模式）**：按顺序无限轮询粘贴队列内容，不消耗条目；胶囊列表实时显示醒目的 **`▶ 下一条` 游标指示器**，且支持右键或点击游标图标手动指定从哪一条开始贴。
   - **④ 智能连发自动贴（`Alt+Shift+V` · Burst 模式）**：
     - **消耗连发**：自动依次将队列未贴条目全部贴出，**必须支持配置「连发分隔动作」**：`Tab（Excel/网页表单自动跳下一格！）`、`Enter（自动换行/连发消息）`、`None（紧挨拼接）` 或 `Merge（拼成一整段一次性高速粘贴）`。
     - **循环连发**：按一次 `Alt+Shift+V` 启动定时轮贴，**再按一次 `Alt+Shift+V` 或按 `Esc` 键立即急停**；连发期间边缘胶囊必须强制置顶显示醒目的**「连发运行中 · 第 N 次 [⏹ 停止]」**控制台！
3. **合成成果的四路复制能力**：
   - **一键复制超清 PNG 卡片**（直接进系统剪贴板，去微信/飞书直接粘贴发图，同时落盘保存）；
   - **一键复制全结构 Markdown**（4 套模板均生成标准漂亮的 Markdown 表格/列表，严禁输出裸 JSON）；
   - **一键复制富文本（HTML + Plain 双轨剪贴板）**（可直接带排版粘贴至飞书文档、Notion、Word、邮件）；
   - **一键合并复制选中碎片原文**（不经 AI，直接将暂存篮碎片按序合并为纯文本或带来源引用的列表复制到剪贴板）。

---

## 3. v1 现有代码的 9 大致命缺陷审计（重构必改清单！）

当前仓库中的 v1 代码存在以下严重 Bug，编码 AI 重构时必须逐一彻底根除：

| 编号 | 所在文件 (v1) | 致命缺陷描述 | v2.0 强制重构方案 |
| :--- | :--- | :--- | :--- |
| **BUG-01** | `electron/windows/capsuleWindow.ts`<br>`src/windows/CapsuleApp.tsx` | **胶囊裁切与闪烁**：窗口平时宽仅 `6px`，但 `FLASH` 态渲染了 `40px` 宽的 `+1` 徽标，导致 `+1` 被 `6px` 窗口硬生生截断看不见！且每 `30ms` 轮询鼠标调 `win.setBounds` 改窗口大小，在 Windows 上严重闪烁抖动。 | **固定窗口尺寸 `320×560` 永不 resize**！利用 `setIgnoreMouseEvents(true, { forward: true })` 实现透明区穿透，所有微光吐司、展开收起全部在固定画布内用 GPU `transform: translateX()` 完成（详见 `01` §4）。 |
| **BUG-02** | `electron/collectors/doubleCopyWatcher.ts` | **Windows 双击复制 100% 失效**：Win 端回退成了“内容 SHA1 变化检测”，用户选中同一段话连按两次 `Ctrl+C` 内容哈希不变，`onSeqChange` 永远不触发！ | 引入纯 JS FFI 库 **`koffi`**（零 C++ 编译依赖），在 Windows 直接调用 `user32.dll!GetClipboardSequenceNumber()`，精确捕获每一次同内容重复复制（详见 `01` §3）。 |
| **BUG-03** | `electron/collectors/activeContext.ts`<br>`electron/collectors/paster.ts` | **Windows 慢速 PowerShell 必超时与竞态**：每次采样前台窗口和每次模拟 `Ctrl+V` 都冷启动 `powershell.exe` 甚至动态编译 C# `Add-Type`，耗时 `600~1500ms`，在 `150ms` 超时和 `350ms` 连发下彻底崩溃乱序！ | Windows 全部改用 **`koffi` 内存级直调 Win32 API**（`GetForegroundWindow` + `SendInput`），单次耗时 `< 2ms`；且优先从剪贴板 `CF_HTML` 头部零成本提取浏览器 `SourceURL`（详见 `01` §5, §6）。 |
| **BUG-04** | `electron/synth.ts` (第34行) | **合成即自杀式清空暂存篮**：一旦点击「开始合成」，`basket.archiveAll()` 直接把所有碎片归档隐藏！导致：① 合成后点溯源角标 `[1]` 左侧空空如也无法高亮；② 无法换模板重排或输入微调指令重试；③ 把用户正在用的快贴队列也全清空了！ | **废除合成自动清空逻辑**！合成操作对暂存篮必须是**只读无损（Non-destructive）**的，方便用户反复切换 4 种模板、微调语气、继续粘贴使用；仅当用户主动点「清空/新一轮」时才归档清空。 |
| **BUG-05** | `electron/windows/offscreenExporter.ts` | **3x 导出把卡片挤成 240px 手机窄条**：在 `720px` 宽的窗口上调 `setZoomFactor(3)`，导致 CSS 逻辑视口宽度坍缩成 `720 / 3 = 240px`！所有网格排版全部挤爆变形！ | 将离屏窗口内容物理宽度设为 **`2160px`（`720 × 3`）** 配合 `zoomFactor = 3`（或使用 `enableDeviceEmulation` `scaleFactor: 3`），确保 CSS 视口严格等于 `720px` 而输出 PNG 物理像素为 `2160px` 超清图（详见 `01` §7）。 |
| **BUG-06** | `electron/collectors/paster.ts` | **连发粘贴粘成一坨 & 剪贴板竞态 & 无急停 UI**：连发只发 `^v` 没有 `Tab/Enter` 分隔符；写剪贴板后 `0ms` 立刻发按键导致目标软件读到旧内容；循环连发启动后屏幕上没有任何停止按钮。 | 增加 `Tab / Enter / None / Merge` 分隔器；严格实现 `写剪贴板 -> 35ms 稳定窗 -> 注入按键 -> 65ms 消费窗` 异步串行锁；增加胶囊急停条与全局 `Esc` 急停（详见 `01` §6）。 |
| **BUG-07** | `src/windows/CapsuleApp.tsx` | **胶囊功能残缺且队列顺序错乱**：胶囊面板看不到当前是“连采”还是“双击”、看不到“消耗 vs 循环”模式、看不到循环游标 `▶` 指在哪一条，且胶囊显示顺序与 `paster.ts` `.reverse()` 顺序相反！ | 重做胶囊 `PEEK` 控制台：统一队列正序编号 `#1, #2...`，集成连采开关、消耗/循环切换、分隔符快选、游标指示、重置已贴、单条复制/置顶/删除（详见 `02` §3）。 |
| **BUG-08** | `src/windows/StudioApp.tsx` | **Markdown / 富文本导出敷衍 & 设置面板简陋**：`compare` 与 `trace` 模板点复制 MD/富文本竟然直接吐出 `JSON.stringify` 代码块！快捷键设置居然让用户手敲英文字符串；大量粗糙原生 Emoji 图标。 | 为全部 4 套模板编写完整的 Markdown 表格/列表与内联样式 HTML 转换器；用 `lucide-react` 替代全站粗糙 Emoji；设置改为抽屉弹窗并实现**按键录制器（Shortcut Recorder）**与「测试 API 连通性」按钮。 |
| **BUG-09** | `src/components/templates/*` | **图片碎片在合成卡片中沦为废文字 `[图片]`**：用户截图或复制产品图后，合成出的卡片只显示干瘪文字，毫无图文混排美感。 | 在数据结构与 4 套卡片模板中支持 `imageIndex` 引用，通过自定义协议 `weave-asset://` 安全加载本地截图缩略图，实现真正的图文便当盒与图文横评卡（详见 `02` §5, `03` §1）。 |

---

## 4. 文档分工与编码执行顺序

请编码 AI 先完整通读以下三份详细设计文档，再按重构阶段动工：

- **`01-ARCHITECTURE-OS.md`**：双平台底层采集（`koffi` Win32/ObjC 方案）、固定画布穿透胶囊窗、全能快贴状态机与按键注入时序、真 `2160px` 离屏高清导出、自定义本地图片协议 `weave-asset://`。
- **`02-UI-UX-DESIGN-SYSTEM.md`**：纸感杂志级视觉系统、胶囊 6 态交互与快贴迷你控制台样式、工坊三栏重构、快捷键录制器交互、4 套图文混排裂变卡片精确布局规格。
- **`03-DATA-AND-PROMPTS.md`**：v2.0 完整 TypeScript 类型契约、IPC 通信接口全表、4 套模板的强制溯源 Prompt 以及 4 套模板的 Markdown / 富文本序列化规范。

### 推荐重构执行阶段（Refactoring Order）
1. **Phase R1（底层引擎重做）**：安装 `koffi` 与 `lucide-react`；重写 `activeContext.ts`、`doubleCopyWatcher.ts`、`paster.ts`、`capsuleWindow.ts`、`offscreenExporter.ts` 及 `weave-asset://` 协议注册，彻底消灭 BUG-01 ~ BUG-06。
2. **Phase R2（数据层与 IPC 契约升级）**：升级 `src/types/schema.ts`、`localStore.ts`、`preload.ts`、`synth.ts`（移除自动归档，增加软消耗状态、置顶、游标与图片引用校验）。
3. **Phase R3（边缘胶囊快贴控制台 UI 重做）**：重写 `CapsuleApp.tsx`，交付丝滑 6 态动画、吞入预览吐司、快贴队列管理与连发急停条。
4. **Phase R4（合成工坊与 4 套裂变卡片精装）**：重写 `StudioApp.tsx`、4 套卡片模板组件、全模板 MD/HTML 复制器与按键录制设置抽屉，运行 `npm run typecheck` 与双端功能自测。
