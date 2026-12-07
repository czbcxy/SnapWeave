# SnapWeave（拾片）

> **零打断跨窗口碎片收集 + 全能快贴队列 + 一键杂志级 AI 成果卡片合成**  
> 一款同时支持 **macOS** 与 **Windows** 的桌面端轻量高频效率工具。

---

## 为什么做 SnapWeave？

在信息过载的工作流中（比价购物、竞品调研、写周报、跨系统填表、整理聊天需求），人类往往在十几个标签页、微信/飞书、PDF 与表格之间反复执行：  
`复制 -> 切窗口 -> 粘贴 -> 调格式 -> 切回原窗口`。

**SnapWeave（拾片）** 将每天高频使用的 **「跨窗口无感采集与全能快贴队列」** 和 **「一键高颜值 AI 碎片合成工坊」** 融为一体，共享同一个屏幕右缘「微光暂存篮」：

- **收集时零打断**：当前窗口绝不失焦，边缘胶囊闪过微光即完成吞入，并自动记录来源应用、窗口标题与网页 URL。
- **快贴时指哪打哪**：无需切窗口，支持点击随意贴、消耗贴、循环轮贴与带 `Tab` 跳格 / `Enter` 换行的自动连发。
- **合成时拒绝 Chatbot**：不写冗长 Prompt，一键把零散文字与截图洗成杂志级图文卡片，每一条结论可点击溯源回原始网页，并支持 `2160px`（3x）超清 PNG、Markdown 表格与富文本一键复制分享。

---

## 界面预览

| 边缘微光胶囊 · 全能快贴控制台 | 合成工坊 · 杂志级图文卡片与溯源联动 |
| :---: | :---: |
| <img src="docs/screenshots/capsule.png" width="260" alt="SnapWeave 边缘胶囊快贴控制台" /> | <img src="docs/screenshots/studio.jpg" width="600" alt="SnapWeave 合成工坊三栏工作台" /> |

---

## 核心功能特性

### 1. 四路无感采集（Collect）
- **双击复制吞入（默认）**：`120ms ~ 480ms` 内连续按两次复制键（Mac `Cmd+C+C` / Win `Ctrl+C+C`）自动入篮；普通单次复制完全不受影响。
- **连采模式（`Alt+Q`）**：一键开启后，每一次单次 `Cmd/Ctrl+C` 直接自动入队（胶囊常亮琥珀色指示），适合连续采集多个字段。
- **区域框选截图（`Alt+Shift+S`）**：快速框选屏幕任意区域作为图片碎片入篮。
- **边缘磁吸拖拽**：拖起选中的文字、图片或本地文件靠近屏幕右缘即可吸入暂存篮。
- **毫秒级来源溯源**：自动提取前台应用名、窗口标题及浏览器活动页 URL（优先零成本解析剪贴板 `CF_HTML` `SourceURL`）。

### 2. 全能四维快贴引擎（Paste Engine）
- **零抢焦点悬停控制台**：鼠标移至屏幕右缘展开 `PEEK` 快贴面板（macOS `NSPanel` 非激活面板），点击任意条目**不夺走当前编辑器光标**；支持点击顶部**图钉按钮**将面板固定在最顶层并自由拖动位置。
- **点击随意贴**：左键点击队列中任意碎片，直接原位粘贴进当前前台输入框（不出队、不动游标）；右侧悬浮提供 `[置顶 Pin]`、`[仅复制]`、`[删除]`。
- **单步顺序贴（`Alt+V`）**：
  - **消耗模式**：按队列顺序每次贴一条，已贴条目软消耗置灰（不物理丢失，支持一键「重置未贴」反悔重来；`Pinned` 置顶项免疫消耗）。
  - **循环模式**：按顺序无限轮询粘贴，实时显示 `▶` 游标指示器，支持点击任意序号重设起点。
- **智能连发贴（`Alt+Shift+V`）**：支持四种分隔动作——`Enter（自动换行）`、`Tab（跨系统填表自动跳下一格）`、`None（紧挨拼接）`、`Merge（合并成段一次高速贴出）`；连发期间弹出高对比控制条，支持按 `Esc` 急停。

### 3. 去对话框化的 AI 合成工坊（Studio）
- **4 套杂志级图文混排模板**：
  1. **决策对比表（Compare）**：横评矩阵 + 方案头图 + `综合首选` 徽章 + 最终决策建议。
  2. **Bento 便当盒（Bento）**：6 列非对称网格，支持超大数字统计格、截图视觉格与洞见格。
  3. **一页纸简报（Brief）**：核心结论、关键数据与下一步行动清单。
  4. **溯源脉络卡（Trace）**：垂直逻辑时间轴 + 阶段标签 + 证据缩略图 + 全局定论。
- **双向溯源核验**：悬停或点击合成卡片上的角标 `[1]`，左侧自动滚动并呼吸高亮对应原始碎片，点击域名胶囊可直接跳回原网页。
- **无损合成与原地轻编辑**：合成过程绝不清空暂存篮，支持随时切换模板、输入微调语气、或直接点击卡片标题/副标题原地微调文字。
- **三套纸感主题**：暖砂纸感（Paper）、曜石暗夜（Obsidian）、极简瑞士白（Swiss）。
- **多模型支持**：内置离线 `Mock` 演示模式（免 Key 开箱体验），支持 DeepSeek、OpenAI 兼容接口、Google Gemini、Claude 与本地 Ollama，提供「一键测试连接」与多模态图片压缩上传。

### 4. 四路高颜值导出与复制
- **3x 超清 PNG 卡片**：通过独立离屏 `offscreen` 窗口以 `2160px`（`720px × 3`）像素密度无损截图，直接写入系统剪贴板（去微信/飞书直接 `Cmd/Ctrl+V` 即可发高清图）并自动归档。
- **全结构 Markdown**：4 套模板均生成标准 GFM 表格/任务列表及文末参考链接清单。
- **富文本 HTML**：带内联 CSS 样式的 HTML + 纯文本双轨剪贴板写入，可直接粘贴至飞书文档、Notion、Word 或微信公众号后台。
- **合并复制原文**：不经 AI，一键将选中碎片按序合并为干净文本。

---

## 默认快捷键一览

| 功能 | 默认快捷键 | 说明 |
| :--- | :--- | :--- |
| 双击复制入篮 | `Cmd+C+C` / `Ctrl+C+C` | 450ms 内连按两次复制 |
| 开关连采模式 | `Alt+Q` | 开启后单次复制直接入队 |
| 区域截图入篮 | `Alt+Shift+S` | 框选屏幕区域保存为图片碎片 |
| 顺序单步粘贴 | `Alt+V` | 按消耗或循环模式贴出下一条 |
| 智能连发粘贴 | `Alt+Shift+V` | 按分隔符自动连发（`Esc` 急停） |
| 呼出 / 隐藏工坊 | `Alt+Space` | 打开三栏合成工作台 |

> 所有快捷键均可在工坊右上角「偏好与模型设置」中使用交互式按键录制器自定义。

---

## 技术栈与目录结构

- **容器与跨平台底层**：Electron 33 + Node.js + `koffi`（Windows `<1ms` Win32 `GetClipboardSequenceNumber` / `SendInput` 可选加速）
- **前端与状态**：React 18 + TypeScript + Tailwind CSS + Zustand + `lucide-react`
- **持久化与构建**：`electron-store` + `electron-vite` + `electron-builder`

```text
snapweave/
├── 00-MASTER-GUIDE.md           # 产品双核总纲与架构路线
├── 01-ARCHITECTURE-OS.md        # 跨平台采集、快贴锁与离屏 3x 导出架构
├── 02-UI-UX-DESIGN-SYSTEM.md    # 纸感设计令牌、胶囊 6 态与卡片排版规范
├── 03-DATA-AND-PROMPTS.md       # TypeScript 数据契约、IPC 全表与 Prompt 协议
├── electron/
│   ├── main.ts                  # 主进程入口、托盘、全局快捷键与 weave-asset:// 协议
│   ├── preload.ts               # contextBridge 类型安全桥接
│   ├── synth.ts                 # 无损合成调度管线
│   ├── collectors/              # doubleCopyWatcher / activeContext / paster / screenSnipper / win32Native
│   ├── windows/                 # capsuleWindow / studioWindow / offscreenExporter
│   └── storage/localStore.ts    # 暂存篮、30条历史快照与配置持久化
└── src/
    ├── windows/                 # CapsuleApp / StudioApp / ExportCanvasApp / snip
    ├── components/
    │   ├── templates/           # CardFrame / CompareCard / BentoCard / BriefCard / TraceCard
    │   └── controls/            # ShortcutRecorder / SettingsDrawer
    ├── services/                # llmClient / prompts / validate / serializers
    ├── store/useWeaveStore.ts   # 跨窗口同步状态树
    ├── styles/tokens.css        # 三主题 CSS Design Tokens
    └── types/schema.ts          # 核心类型与向后迁移逻辑
```

---

## 本地开发与打包

### 1. 安装依赖与开发运行

```bash
npm install
npm run dev
```

> **提示**：若在部分 IDE 集成终端中环境变量注入了 `ELECTRON_RUN_AS_NODE=1` 导致 Electron 启动异常，请使用 `ELECTRON_RUN_AS_NODE= npm run dev`（`package.json` 的 `dev` 脚本已内置处理）。

### 2. 类型检查与构建打包

```bash
# 严格 TypeScript 类型检查
npm run typecheck

# 构建产物并打包（macOS）
npm run build
npx electron-builder --mac

# 构建 Windows 安装包（需在 Windows 环境或对应交叉编译环境运行，建议先安装 koffi）
npm install koffi --save-optional
npx electron-builder --win
```

### 3. macOS 权限说明
- 首次使用「一键直贴」与「来源应用/浏览器 URL 抓取」时，需在 **系统设置 → 隐私与安全性 → 辅助功能** 中勾选授权 `SnapWeave`（开发模式下为 `Electron`）。未授权时软件会自动静默降级为写入剪贴板，不会报错中断使用。

---

## License

MIT
