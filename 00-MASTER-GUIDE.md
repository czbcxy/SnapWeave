# SnapWeave（拾片）— AI 开发总控指南 (Master Blueprint for Coding AI)

> **致编码 AI（Coding Agent）的最高指令**：
> 本目录包含桌面端跨平台效率工具 **SnapWeave（暂定名：拾片）** 的完整产品架构、交互状态机、视觉设计系统、数据结构与提示词规范。
> 请在开始编写任何业务代码前，**按顺序完整阅读 `00` 至 `03` 四份文档**，严格遵循其中的窗口焦点规则、跨平台兼容方案、CSS 设计令牌（Design Tokens）与 JSON 结构化输出协议，**禁止自行发挥廉价的“AI 紫粉渐变风”或破坏“零打断收集”的核心交互原则**。

---

## 1. 产品核心定义与商业逻辑

### 1.1 一句话定位
一款同时支持 **macOS 与 Windows** 的**“零打断跨窗口碎片收集 + 一键高颜值成果合成”**桌面常驻轻量工具。

### 1.2 解决的核心痛点
用户在做比价购物、竞品调研、写周报、攒攻略、整理聊天需求时，往往要在浏览器十几个标签页、微信/飞书、PDF 之间反复执行 `复制 -> 切换窗口 -> 粘贴到备忘录 -> 调整格式`。每一次切换窗口都会严重打断阅读心流，且最终攒下的是一堆杂乱无章的文字截图碎片。

### 1.3 颠覆式交互闭环（3 步核心体验）
1. **无感吞入（Collect — 零抢焦点）**：
   用户在任意软件中看到有用内容，只需**连续按两次复制键（Mac: `Cmd+C+C` / Win: `Ctrl+C+C`）**，或按框选截图热键，或将文件/图片拖向屏幕边缘。当前窗口**绝不失焦**，仅在屏幕侧边胶囊闪过一道微光并完成吞入，同时自动记录当时的来源应用名、窗口标题、网页 URL 与时间戳。
2. **一键合成（Synthesize — 去对话框化）**：
   攒够 2~15 条碎片后，点击边缘胶囊（或按呼出快捷键），**不进入传统的聊天对话框**，而是直接点击目标动作：**「决策对比表」**、**「Bento 信息便当盒」**、**「一页纸汇报纪要」** 或 **「脉络溯源卡」**。
3. **溯源核验与裂变导出（Verify & Share）**：
   AI 生成结构化成果后，点击成果中的任意结论/数据，左侧自动高亮对应的原始碎片并支持一键跳回原网页（解决 AI 幻觉信任问题）；确认无误后，一键导出 **3倍超清视网膜级 PNG 卡片**（直接粘贴进微信/小红书/飞书，自带克制的高审美品牌角标实现口碑裂变）或复制为 Markdown / 富文本。

---

## 2. 严格边界：做什么 vs 绝不做什么（Anti-Scope）

编码 AI 必须严格遵守以下克制原则，保持软件极度轻量：

| 必须做到极致（In Scope） | 绝对不要做（Out of Scope — 严禁过度设计） |
| :--- | :--- |
| 启动速度 < 1s，常驻内存占用低，边缘胶囊丝滑不卡顿 | **不要做成重型笔记软件**（不做多级文件夹树、双链图谱、富文本块编辑器） |
| 收集碎片时 **100% 不抢夺当前活动窗口焦点** | **不要做成传统 Chatbot**（主界面严禁设计成一问一答的气泡聊天窗口） |
| 导出的 PNG 卡片具备杂志级/锤子便签级排版审美 | **不要强制注册登录才能用**（本地优先 Local-First，开箱即用，支持自定义 API Key） |
| 每一条合成结论必须绑定原始碎片 ID（可溯源） | **不要在初期引入重型数据库或复杂后端**（MVP 纯客户端即可闭环运行） |
| 同时完美兼容 macOS（含刘海屏/多显示器）与 Windows 10/11 | **不要依赖高危或极难通过系统拦截的内核驱动级 Hook** |

---

## 3. 文档索引（阅读地图）

请编码 AI 按以下顺序读取规范：

1. **`00-MASTER-GUIDE.md`（本文档）**：理解产品定位、核心闭环、范围边界与分阶段开发路线图。
2. **`01-ARCHITECTURE-OS.md`**：技术栈选型、Electron 多窗口进程模型、Mac/Win 双平台“双击复制”无痛监听算法、活动窗口 URL/标题提取方案、离屏超清卡片渲染引擎。
3. **`02-UI-UX-DESIGN-SYSTEM.md`**：视觉风格戒律、完整 CSS 变量（Design Tokens）、边缘微光胶囊 4 态状态机、合成工坊三栏布局、4 套裂变级导出卡片的精确排版样式与角标规范。
4. **`03-DATA-AND-PROMPTS.md`**：TypeScript 核心数据结构、本地存储结构、多模态碎片归一化管线、强制溯源 JSON Schema 与 4 大合成模式的 System Prompts。

---

## 4. 推荐目录结构（供编码 AI 初始化项目）

请在当前项目根目录下采用以下清晰的单体仓库结构（基于 Electron + Vite + React + TypeScript + Tailwind CSS）：

```text
snapweave/
├── electron/
│   ├── main.ts                 # 主进程入口：生命周期、托盘、全局快捷键注册
│   ├── preload.ts              # 安全桥接 contextBridge API
│   ├── windows/
│   │   ├── capsuleWindow.ts    # 边缘微光胶囊窗（透明、置顶、不抢焦点、鼠标穿透控制）
│   │   ├── studioWindow.ts     # 合成工坊主窗（三栏工作台）
│   │   └── offscreenExporter.ts# 隐藏离屏渲染窗（3x DPI 原生截图导出 PNG，杜绝 html2canvas 失真）
│   ├── collectors/
│   │   ├── doubleCopyWatcher.ts# Mac/Win 跨平台双击复制检测器（剪贴板序列号 + 时间窗算法）
│   │   ├── activeContext.ts    # 获取当前前台应用名、窗口标题、浏览器活动 URL（Mac AppleScript / Win UIA）
│   │   └── screenSnipper.ts    # 轻量级区域截图捕获器
│   └── storage/
│       └── localStore.ts       # 本地 JSON/SQLite 持久化（Session 暂存篮、历史合成卡片、用户配置）
├── src/                        # 渲染进程源码（React + TypeScript + Tailwind）
│   ├── windows/
│   │   ├── CapsuleApp.tsx      # 边缘胶囊独立渲染入口
│   │   ├── StudioApp.tsx       # 合成工坊主界面入口
│   │   └── ExportCanvasApp.tsx # 专供离屏高清导出的纯净卡片画布入口
│   ├── components/
│   │   ├── capsule/            # 胶囊四态动画与悬停速览组件
│   │   ├── fragments/          # 左侧碎片时间流、来源角标、溯源高亮组件
│   │   ├── templates/          # 4 套核心裂变卡片模板（Bento / 对比表 / 简报 / 脉络卡）
│   │   └── controls/           # 模板切换、主题皮肤、微调指令栏、导出按钮组
│   ├── services/
│   │   ├── llmClient.ts        # 统一多模态大模型调用层（支持 OpenAI 兼容接口 / Gemini / DeepSeek / Claude）
│   │   └── synthesizer.ts      # Prompt 组装、流式 JSON 解析与溯源 ID 校验器
│   ├── store/
│   │   └── useWeaveStore.ts    # Zustand 状态管理（跨窗口 IPC 同步）
│   ├── types/
│   │   └── schema.ts           # 严格对应 03 文档的核心数据类型
│   └── styles/
│       └── tokens.css          # 严格对应 02 文档的设计系统变量
├── package.json
├── electron-builder.yml        # Mac (dmg/zip) 与 Windows (nsis/portable) 打包配置
└── README.md
```

---

## 5. 分阶段实施路线图（编码 AI 执行顺序）

请严格按以下 **4 个里程碑（Milestones）** 渐进式编码，每完成一步确保可独立运行验证，不要一次性堆砌未联调的代码：

### Milestone 1：底层收集闭环与边缘微光胶囊（核心手感）
- 搭建 Electron + Vite + React + TypeScript 基础工程，支持多窗口路由。
- 实现 `doubleCopyWatcher`：在 macOS 与 Windows 上稳定识别 `450ms` 内连续两次复制动作，区分文本、富文本、图片与文件路径。
- 实现 `activeContext`：捕获复制瞬间的来源应用名称、窗口标题及主流浏览器 URL。
- 实现 `capsuleWindow`：屏幕右侧边缘吸附、平时仅露 `6px` 呼吸微缝、吞入时弹出 `1.2s` 极简确认动效且**绝不打断前台输入焦点**、鼠标悬停展开已收集碎片列表。

### Milestone 2：合成工坊主界面与溯源联动
- 实现 `studioWindow` 三栏布局（左：原始碎片池；中：实时成果画布；右：样式与导出控制栏）。
- 接入 `llmClient`（支持配置 API Base URL、API Key 与视觉/文本模型名，内置 Mock 演示模式以便无 Key 时也能调试全套 UI）。
- 实现双向溯源交互：鼠标悬停或点击画布中的某条结论角标 `[1]`，左侧自动滚动并以琥珀色呼吸边框高亮第 1 条原始碎片；点击原始碎片的来源链接可直接调起系统默认浏览器跳回原网页。

### Milestone 3：4 套裂变级高颜值卡片模板与离屏高清导出
- 按 `02-UI-UX-DESIGN-SYSTEM.md` 精确实现 4 套卡片组件（Bento 便当盒、决策横评表、一页简报、溯源脉络卡）及 3 套主题配色（暖砂纸感、曜石暗夜、极简瑞士白）。
- 实现 `offscreenExporter`：利用隐藏 `BrowserWindow` + `webContents.capturePage()` 实现 `3x` 超采样无损 PNG 导出并自动写入系统剪贴板（用户按完导出，切到微信直接 `Cmd/Ctrl+V` 就能发出高清长图）。

### Milestone 4：跨平台细节打磨、历史归档与打包配置
- 实现“合成后自动归档清空暂存篮”，支持翻阅最近 30 次合成记录。
- 处理多显示器 DPI 缩放兼容（特别是 Windows `125% / 150%` 缩放与 Mac Retina 屏坐标对齐）。
- 完善系统托盘菜单、开机自启开关、快捷键自定义与 `electron-builder` 双平台打包脚本。
