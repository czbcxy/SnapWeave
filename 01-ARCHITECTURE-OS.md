# SnapWeave（拾片）— 01 技术架构与跨平台系统方案

> 本文档定义 SnapWeave 的技术栈、Electron 多窗口进程模型、Mac/Win 双平台"双击复制"监听算法、活动窗口上下文提取方案与离屏超清渲染引擎。编码 AI 必须严格遵守本文档的 API 选型与参数约束，**禁止替换为依赖内核驱动或高权限 Hook 的方案**。

---

## 1. 技术栈选型（锁定项）

| 层 | 选型 | 版本约束 | 理由 |
| :--- | :--- | :--- | :--- |
| 壳层 | Electron | `>= 33.x` | 跨平台透明窗、剪贴板序列号、离屏截图唯一成熟方案 |
| 构建 | Vite + `vite-plugin-electron` | `>= 5.x` | 多入口 HTML（Capsule / Studio / ExportCanvas）热更新 |
| UI | React 18 + TypeScript `strict` | — | 组件化卡片模板，严格类型对应 03 文档 Schema |
| 样式 | Tailwind CSS `>= 3.4` + CSS 变量 | — | Design Tokens 见 02 文档，**禁止内联色值** |
| 状态 | Zustand | `>= 4.x` | 轻量，跨窗口通过 IPC 广播同步 |
| 持久化 | `electron-store`（JSON） | — | MVP 阶段禁止 SQLite；后期可平滑迁移 |
| 剪贴板监听 | Electron `clipboard` API 轮询 + 平台差异适配 | 见 §3 | 不使用全局键盘 Hook，避开系统拦截 |
| 活动窗口信息 | macOS: AppleScript (`osascript`) / Windows: `get-win` 或 uiohook-free 原生模块 | 见 §4 | 只读查询，不注入目标进程 |
| 打包 | `electron-builder` | `>= 24.x` | Mac `dmg+zip`，Win `nsis+portable` |

**禁止引入**：`iohook`/`node-global-key-listener` 级别的全局键盘 Hook（需辅助功能高危权限）；任何注入式 URL 抓取；任何常驻 >50MB 的第三方运行时。

---

## 2. 多窗口进程模型

### 2.1 窗口矩阵

| 窗口 | 文件 | 职责 | BrowserWindow 关键参数 |
| :--- | :--- | :--- | :--- |
| **胶囊窗** | `electron/windows/capsuleWindow.ts` | 屏幕右缘常驻呼吸条，吞入反馈，悬停速览 | `width:220, height:480`（展开态）/ 收起态 `width:6`；`frame:false, transparent:true, alwaysOnTop:true, focusable:false, skipTaskbar:true, resizable:false`，`acceptFirstMouse` 依态切换 |
| **工坊主窗** | `electron/windows/studioWindow.ts` | 三栏合成工作台 | `minWidth:1180, minHeight:760, frame:false`（自定义标题栏），`show:false` 冷启动预载 |
| **离屏导出窗** | `electron/windows/offscreenExporter.ts` | 3x 超采样 PNG 渲染 | `show:false`，`webPreferences.offscreen:false`（用隐藏窗而非真 offscreen，保证字体/GPU 光栅正常），`deviceScaleFactor:3` |
| 托盘 | `electron/main.ts` | 右键菜单：呼出工坊 / 暂存篮计数 / 退出 | `Tray` + 16x16 模板图标（Mac `Template` 后缀） |

### 2.2 零抢焦点铁律（Capsule）

- 胶囊窗创建即 `focusable: false`，macOS 额外设置 `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`。
- 弹出确认动效仅做 **视觉变化**，严禁调用 `win.show()`/`win.focus()`；窗口本就一直 show，只改 CSS。
- 悬停展开列表需要鼠标事件：常态下 `setIgnoreMouseEvents(true, { forward: true })`，通过主进程轮询光标位置（`screen.getCursorScreenPoint()`，30ms 节流）判断进入热区后再 `setIgnoreMouseEvents(false)`；离开热区立即恢复穿透。这样胶囊在 6px 微缝态完全不遮挡用户点击。

### 2.3 进程与 IPC 拓扑

```
Main Process
 ├── Capsule Window  (renders src/windows/CapsuleApp.tsx)
 ├── Studio Window   (renders src/windows/StudioApp.tsx)
 └── Export Window   (renders src/windows/ExportCanvasApp.tsx)
```

- 单一数据源在 **主进程**（`storage/localStore.ts`）。渲染进程的 Zustand store 是投影：渲染层发 `store:dispatch`，主进程变更后向所有窗口广播 `store:sync`（全量小、频次低，MVP 直接全量同步，不做增量 diff）。
- IPC 通道命名：`collector:fragment-added`、`store:*`、`synth:request`、`synth:stream-chunk`、`export:png`、`context:last-active`。

### 2.4 生命周期

- 启动 < 1s：主进程只做 Tray + Capsule + 快捷键注册；Studio 窗 `show:false` 预载但不渲染重组件（React lazy）。
- `window-all-closed` 不退出（常驻工具）；显式 Tray「退出」或 `Cmd+Q` 才 `app.quit()`。
- macOS 需 `app.dock.hide()`——本工具无 Dock 图标，纯菜单栏/托盘应用。

---

## 3. "双击复制"跨平台监听算法（doubleCopyWatcher）

### 3.1 原理

不使用键盘 Hook。**只监听剪贴板**：用户在 450ms 内连续触发两次复制，剪贴板序列号会递增两次。第二次递增时判定为"有意吞入"（普通单次复制不动）。

- macOS：`clipboard.readText()` 之外，用 `clipboard.read('public.nspasteboard-changeCount')` 不可行 —— Electron 无此 API。**改用原生方案**：轮询 `clipboard` 内容哈希 + 时间戳。macOS 上复制同一段文本两次，序列号依然递增（NSPasteboard changeCount），但内容哈希不变，因此**时间窗判定而非内容变化判定**。
- Windows：剪贴板 sequence number 每次 SetClipboardData 递增，同样表现为"轮询到内容时间戳刷新"。

### 3.2 算法（伪代码）

```
const WINDOW_MS = 450
const POLL_MS   = 80        // 轮询间隔，CPU 可忽略
let lastSeq = 0, lastChangeAt = 0

every POLL_MS:
    seq, hash, formats = readClipboard()   // seq=平台序列号或内容时间戳代理
    if seq != lastSeq:
        lastSeq = seq
        if now() - lastChangeAt <= WINDOW_MS && hash == lastHash:
            // 第二次复制 = 吞入信号
            fragment = normalize(formats)   // 见 §5
            emit('collector:fragment-added', fragment)
        lastChangeAt = now()
        lastHash = hash
```

要点：
1. **同 hash 才吞入**：450ms 内复制了*不同*内容，视为快速复制两次，不吞入（避免误收集）。不同 hash 时重置计时并以新内容为基准。
2. **仅 content 类型白名单**：`text/plain`、`text/html`、`image/png|jpeg`（`clipboard.readImage()` 非空）、`files`（Win 的 `FileNameW` / Mac 的 `public.file-url`，通过 `clipboard.readBuffer` 解析或读取 `clipboard.read('public.file-url')`）。
3. **自我复制免疫**：SnapWeave 自身写剪贴板（如导出 PNG 时）前，主进程置 `suppressUntil = now()+500ms`， watcher 跳过该窗口内变化。
4. **性能**：轮询内不做 base64 编码大图；仅当判定吞入时才 `readImage()` 取全量并落盘。

### 3.3 备选/增强

- 截图碎片：注册全局快捷键（默认 `Cmd/Ctrl+Shift+S` 已由系统占用，默认改为 `Alt+Shift+S`，可在设置改）→ `screenSnipper` 区域截图 → 直接生成 image 碎片（不走双击判定）。
- 拖拽吞入：胶囊热区接受 HTML5 drag-drop；拖文件/图片到屏幕右缘同样生成碎片。

---

## 4. 活动上下文提取（activeContext）

吞入瞬间需要来源应用名、窗口标题、浏览器 URL。**时机**：检测到吞入信号后 50ms 内同步采样——必须先采样再处理内容，否则用户已切窗。

### 4.1 macOS

通过 `osascript -e` 执行（spawn，非 shell）：

```applescript
tell application "System Events"
  set frontApp to name of first application process whose frontmost is true
  tell process frontApp to set winTitle to name of front window
end tell
```

- 需要用户授予 **辅助功能（Accessibility）** 权限：首次启动检测 `AXIsProcessTrusted`（通过 `systemPreferences.isTrustedAccessibilityClient(false)` 检测，`true` 参数可弹系统引导）。未授权时优雅降级：应用名用 `active-win` 类二进制或仅记 `unknown`。
- 浏览器 URL：若 `frontApp` ∈ {Safari, Chrome, Arc, Edge, Firefox, Brave}，追加执行浏览器专属 AppleScript，如 Chrome:
  `tell application "Google Chrome" to get URL of active tab of front window`。
- 执行预算：单次 ≤120ms，异步 await，失败静默降级为 `null` 字段。

### 4.2 Windows

- 前台窗口：`GetForegroundWindow` + `GetWindowText` + `GetWindowThreadProcessId` → 进程名。通过现成原生模块（`@paymo/active-win` 同类）或 tiny ffi 封装；**不允许用 `powershell Get-Process` 轮询**（启动进程 300ms+ 太慢）。
- 浏览器 URL：Chrome/Edge 用 UIAutomation 读取地址栏 `Value`；失败降级为窗口标题中的域名猜测 → 再降级 `null`。

### 4.3 上下文数据结构

```ts
interface SourceContext {
  appName: string | null       // "Google Chrome" / "WeChat" / "Code"
  windowTitle: string | null   // 原始窗口标题
  url: string | null           // 仅浏览器
  capturedAt: number           // unix ms
}
```

---

## 5. 多模态碎片归一化管线

剪贴板原始格式 → 统一 `Fragment`（字段见 03 文档）。规则：

| 剪贴板格式 | 判定优先级 | 产物 |
| :--- | :--- | :--- |
| `text/html` 含 `<table>`/富结构 | 1 | `kind:'rich'`，存 html + 纯文本摘要 |
| `text/plain` | 2 | `kind:'text'`；>4000 字截断并 `truncated:true` |
| image（`readImage()` 非空） | 3 | `kind:'image'`，PNG 落盘 `userData/fragments/{id}.png`，存相对路径 |
| file-url（单/多文件） | 4 | `kind:'file'`，存绝对路径数组，不复制文件本体 |
| 区域截图 / 拖入图片 | — | 同 image 分支，`origin:'snip'|'drop'` |

去重：同 session 内 `sha1(content)` 相同且来源相同 → 更新旧碎片 `collectedAt` 而非新建。

---

## 6. 离屏超清渲染引擎（offscreenExporter）

**禁止 html2canvas / dom-to-image**（字体、backdrop-filter、emoji 渲染失真）。

流程：
1. 用户点导出 → 主进程取当前卡片 `CardDocument`（03 文档）→ 若 Export 窗未创建则创建（隐藏 `BrowserWindow`，尺寸 = 卡片逻辑尺寸，`deviceScaleFactor` 由 `capturePage` 放大替代）。
2. Export 窗加载 `ExportCanvasApp`，经 IPC 收到 `CardDocument` + 主题 token，渲染纯静态卡片（无交互控件、无滚动条：CSS `::-webkit-scrollbar{display:none}`）。
3. 渲染进程回报 `export:ready`（字体 `document.fonts.ready` 后）→ 主进程 `webContents.capturePage({ x:0, y:0, width, height })`，在 capturePage 前执行 `webContents.setZoomFactor(3)` 实现 3x 超采样（优先方案 A）；备选方案 B：卡片 CSS `transform:scale(3)` + capture 物理区域。方案 A 输出更干净。
4. `NativeImage` → `clipboard.writeImage(png)`（直接进系统剪贴板，用户切到微信 Cmd+V 即发送），同时另存 `userData/exports/{ts}.png` 归档，胶囊闪过导出成功微光。

性能预算：单次导出 ≤800ms；导出窗常驻复用，避免每次重建。

---

## 7. 快捷键与系统集成

| 动作 | 默认键 | 实现 |
| :--- | :--- | :--- |
| 呼出/收起工坊 | `Alt+Space`（可改） | `globalShortcut.register` |
| 区域截图吞入 | `Alt+Shift+S` | `globalShortcut.register` → screenSnipper |
| 双击复制吞入 | `Cmd/Ctrl+C ×2` | §3 轮询算法，非快捷键注册 |

注册失败（被占用）→ 设置页提示重绑，不崩溃。

开机自启：`app.setLoginItemSettings({ openAtLogin })`，Win 自动写注册表 Run 键由 Electron 托管。

---

## 8. 平台差异清单

| 项 | macOS | Windows 10/11 |
| :--- | :--- | :--- |
| 剪贴板序列号 | 内容+时间戳代理（changeCount 需原生，MVP 用代理） | `GetClipboardSequenceNumber`（原生模块）或同代理方案 |
| 辅助功能权限 | 必须申请，否则窗口标题/URL 为 null | 不需要 |
| 多显示器 | `screen.getAllDisplays()`，胶囊跟随光标所在屏右缘；Retina `scaleFactor=2` 坐标自动换算 | 注意 `scaleFactor 1.25/1.5`：`screen.getCursorScreenPoint()` 返回 DIP，Capsule 定位一律用 DIP 禁止混用物理像素 |
| 刘海屏 | `screen.getDisplayNearestPoint().workArea` 已避让刘海，胶囊用 `workArea` 而非 `bounds` | — |
| 托盘图标 | `xxxTemplate.png` | 彩色 `ico` |

---

## 9. 非功能指标（验收线）

- 冷启动到胶囊可吞入：< 1s（SSD 常规机）
- 常驻内存（Capsule 常驻 + 主进程，Studio 预载未开）：< 180MB
- 剪贴板轮询 CPU：< 0.5%
- 双击吞入端到端反馈（闪光出现）：< 300ms
- 导出 PNG：宽度 ≥ 2160px（3x of 720），字体无位图模糊
