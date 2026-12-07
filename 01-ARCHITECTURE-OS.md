# 01. 跨平台系统架构与复制粘贴底层规范 (v2.0 OS & Paste Engine Spec)

> **核心目标**：用纯 JS FFI（`koffi`）与标准 Electron 原生机制，在 **macOS 与 Windows 10/11** 上同时实现**毫秒级响应、零闪烁、零死锁、零误吞按键**的「跨窗采集 + 全能队列粘贴 + 2160px 超清卡片导出」底层引擎。

---

## 1. 核心依赖增量说明

在现有 `package.json` 基础上，必须引入以下两个轻量核心库（无需用户本机安装 Python / Visual Studio C++ 构建工具，均自带全平台预编译二进制）：

- **`koffi`**：高性能零编译 Node.js C FFI 库（支持 macOS arm64/x64 与 Windows x64/arm64）。用于在 Windows 直接调用 `user32.dll` / `kernel32.dll`（耗时 `< 1ms`），彻底取代缓慢且频繁超时的 `powershell.exe` 子进程！
- **`lucide-react`**：统一精致线性图标库，全面替换界面中的粗糙原生 Emoji。

---

## 2. 自定义安全本地资源协议（`weave-asset://`）

为了让渲染进程（胶囊预览、工坊碎片列表、合成卡片内嵌配图、离屏导出窗）都能零跨域、毫秒级加载 `userData/fragments/` 下的本地截图或图片碎片：

- 在 `app.whenReady()` 最早期使用 `protocol.handle('weave-asset', ...)` 注册协议（且在 `app.ready` 前调用 `protocol.registerSchemesAsPrivileged([{ scheme: 'weave-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])`）。
- 路径映射规则：`weave-asset://fragments/{filename}` -> 安全校验文件名（禁止 `..` 路径穿越） -> 返回 `net.fetch(pathToFileURL(path.join(fragmentsDir(), filename)).toString())`。
- **严禁**再把大图转成几十 MB 的 Base64 字符串塞进 IPC 或 Store！卡片内引用图片一律使用 `<img src="weave-asset://fragments/xxx.png" />`。

---

## 3. 跨平台采集引擎规范（`doubleCopyWatcher.ts`）

### 3.1 四路采集入口汇总
所有入口统一经 `ingestFragment()` 去重、提取来源元数据、写入暂存篮并通知胶囊播放吞入预览：
1. **双击复制（`doublecopy`）**：默认常驻，`120ms ~ 480ms` 内对同一内容连续按两次 `Cmd+C`（Mac）或 `Ctrl+C`（Win）。
2. **连采模式（`collect_mode`）**：按 `Alt+Q` 开启后，每次单次复制（剪贴板序列号递增且非本应用自身写入）直接入队。
3. **区域截图（`snip`）**：按 `Alt+Shift+S` 框选屏幕区域入队。
4. **边缘拖拽（`drop`）**：拖拽任意选中文本、网页图片或本地文件到屏幕右侧胶囊区松手入队。

### 3.2 Mac & Windows 真·剪贴板序列号监听（根治 BUG-02）
**严禁注册 `globalShortcut('CommandOrControl+C')`！严禁用“内容哈希变化”代替序列号（否则同一段话复制第二次无法检测）！**

请实现统一的 `ClipboardSequenceMonitor`（每 `60ms` 轮询一次系统级剪贴板写入计数器 `seq: number`）：

- **Windows 实现（通过 `koffi` 直调 `user32.dll`）**：
  ```typescript
  import koffi from 'koffi';
  const user32 = koffi.load('user32.dll');
  const GetClipboardSequenceNumber = user32.func('uint32 __stdcall GetClipboardSequenceNumber()');
  // 每次轮询直接调用 GetClipboardSequenceNumber()，耗时 < 0.01ms！
  // 即使用户对同一段文字连按两次 Ctrl+C，Windows 内核序列号也会从 N 变为 N+1 再变为 N+2！
  ```
- **macOS 实现（通过 `koffi` 直调 Objective-C Runtime，或保留稳定的常驻 JXA 管道）**：
  - *推荐 `koffi` 直调 `libobjc.A.dylib`*（无需额外驻留 `osascript` 子进程，零内存泄漏）：
    调用 `NSPasteboard.generalPasteboard` 的 `changeCount` selector，每 `60ms` 读取一次整型返回值。
- **双击判定状态机**：
  1. 若 `Date.now() < suppressUntil`（本应用刚刚执行了粘贴写剪贴板或卡片导出写剪贴板）：同步更新 `lastSeq = currentSeq`，直接跳过，**绝对禁止自我吞入**！
  2. 检查敏感数据标记：若 `clipboard.availableFormats()` 包含密码管理器隐私标记（Mac: `org.nspasteboard.ConcealedType` / `org.nspasteboard.TransientType`；Win: `Clipboard Viewer Ignore`），直接跳过！
  3. 计算当前内容指纹 `fp`（文本/图片/文件路径 SHA1）：
     - 若处于 **连采模式（`collectMode === true`）**：只要 `fp` 非空，且不等于最近 `800ms` 刚入队的指纹，立即入队！
     - 若处于 **默认双击模式（`collectMode === false`）**：当 `120ms <= (now - lastCopyEventAt) <= 480ms` 且 `fp === lastCopyFingerprint` 时，判定双击复制成立，立即入队，并将 `lastCopyEventAt = 0` 清零（防止连按三次触发两次入队）！

---

## 4. 固定画布穿透胶囊窗架构（`capsuleWindow.ts` — 根治 BUG-01）

### 4.1 为什么必须废除动态 `setBounds`？
v1 将窗口设为 `6px` 宽，鼠标移入再 `setBounds(220, 480)`：
1. 在 `6px` 宽度下，任何微光吐司、`+1` 气泡、连发状态条全部被操作系统窗口边界硬裁切！
2. Windows DWM 合成器在透明窗口频繁改尺寸时会出现肉眼可见的黑色残影与跳动！

### 4.2 标准固定画布 + 动态穿透方案
1. **固定窗口几何尺寸**：
   - `CAPSULE_WIN_W = 320`，`CAPSULE_WIN_H = 560`（停靠在当前活动显示器 `workArea` 右边缘垂直居中，仅在显示器分辨率变化或跨屏移动时更新坐标，**交互动画期间绝不调用 `setBounds` 改宽高**！）。
   - 窗口属性：`frame: false`, `transparent: true`, `hasShadow: false`（阴影一律由内部 DOM CSS 渲染），`focusable: false`（**核心铁律：点击胶囊内任何快贴条目或模式按钮，前台软件光标绝不失焦！**），`skipTaskbar: true`，`alwaysOnTop: true`（Mac 级别 `'screen-saver'` + `visibleOnAllWorkspaces: true`；Win 级别 `'screen-saver'`）。
2. **精确鼠标穿透控制（Hit-Testing）**：
   - 初始状态：`win.setIgnoreMouseEvents(true, { forward: true })`。此时整个 `320×560` 窗口完全不挡鼠标，底下网页的右侧滚动条可正常拖动（可将休眠细线高度控制在 `110px`，避开浏览器最右上角关闭按钮区域，且支持上下拖拽调整胶囊停靠高度 Y 偏移）。
   - 在渲染进程 `CapsuleApp.tsx` 中，仅为**实际可见的交互 DOM 元素**（右侧边缘感应条 `.edge-trigger`、展开后的 `.peek-panel`、连发运行时的 `.burst-bar`）绑定：
     - `onMouseEnter` -> `window.snapweave.setCapsuleMouseIgnore(false)`（捕获点击与滚轮）
     - `onMouseLeave` -> `window.snapweave.setCapsuleMouseIgnore(true)`（恢复透明穿透）
   - *双保险兜底*：主进程保留一个 `250ms` 低频守护检查，若 `ignoreMouse === false` 但 `screen.getCursorScreenPoint()` 已离开窗口矩形超过 `20px`，强制恢复 `setIgnoreMouseEvents(true, { forward: true })`，彻底杜绝鼠标移出过快丢失 `mouseleave` 导致透明区卡死挡鼠标的经典 Electron 顽疾！

---

## 5. 毫秒级来源上下文提取（`activeContext.ts` — 根治 BUG-03）

采样顺序铁律：**先零成本读剪贴板自带元数据，再毫秒级查前台窗口**！

1. **第一步（双平台通用 · `0ms` 零权限提取网页 URL）**：
   读取 `clipboard.readHTML()`：
   - Windows 上 Chrome / Edge / Firefox / 飞书复制时，系统 `CF_HTML` 剪贴板数据头部天然包含 `SourceURL:https://...`！用正则 `/SourceURL:(\S+)/i` 直接提取原始 URL！
2. **第二步（平台前台应用名与窗口标题提取）**：
   - **Windows（废除 PowerShell！改用 `koffi` 直调 Win32 API，耗时 `< 1ms`）**：
     - `user32.dll`: `GetForegroundWindow()`, `GetWindowTextW(hwnd, buf, 512)`, `GetWindowThreadProcessId(hwnd, outPid)`
     - `kernel32.dll`: `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)` -> `QueryFullProcessImageNameW` -> 提取 `.exe` 文件名并映射友好应用名（如 `chrome.exe -> Chrome`, `msedge.exe -> Edge`, `WeChat.exe / Weixin.exe -> 微信`, `Feishu.exe -> 飞书`, `WINWORD.EXE -> Word`）。
   - **macOS**：
     - 保持 `150ms` 超时的 AppleScript 提取前台 `appName`、`windowTitle` 及主流浏览器活动标签页 URL；任何权限未授或超时一律静默返回已有字段，绝不抛错弹窗。

---

## 6. 全能快贴与防竞态按键注入引擎（`paster.ts` — 根治 BUG-06）

这是用户最高频使用的核心生产力模块，必须按工业级稳定性实现：

### 6.1 队列排序、游标与「软消耗」模型
- **激活队列（Active Queue）**：取暂存篮中 `!f.archived` 的碎片，按用户设置的 `queueOrder`（默认 `'fifo'` 按采集时间正序 `#1, #2, #3...`；可选 `'lifo'` 最新采集优先）排列。
- **软消耗机制（Soft-Consume，替代粗暴删除！）**：
  - 在 `pasteMode === 'consume'`（消耗模式）下，通过 `Alt+V` 或连发贴出一条碎片后：
    - 若该碎片 `pinned === true`（钉住的常用语）：保持未消耗或跳过，永不丢失；
    - 普通碎片：**不要从暂存篮物理删除**！而是设置 `f.pastedAt = Date.now()`。
    - 下一次 `Alt+V` 自动取队列中第一条 `!f.pastedAt` 的未贴碎片。
    - 胶囊界面中，`pastedAt != null` 的条目显示为半透明“✓ 已贴”，顶部提供一键**「↺ 重置未贴」**按钮（贴错输入框时 1 秒满血重来！）以及「清理已贴」按钮。
- **循环游标（Cycle Cursor）**：
  - 在 `pasteMode === 'cycle'`（循环模式）下，维护 `cycleCursorId: string | null`（指向下一条即将贴出的碎片 ID，比单纯数字下标更稳健，增删碎片不会错位）。
  - 每次 `Alt+V` 贴出当前游标碎片后，游标自动推进到下一条（末尾回绕至第 1 条），并向胶囊广播最新 `cycleCursorId`，胶囊实时移动 **`▶` 琥珀色游标指示灯**。
  - 用户可在胶囊中点击任意碎片的序号角标 `#k`，手动将 `cycleCursorId` 定位到该条。

### 6.2 四种粘贴动作与严格防竞态时序锁（Mutex Lock）

定义一个串行异步锁 `isPastingMutex`，严禁并发执行两次模拟粘贴！单次粘贴 `executePasteStep(fragment, options)` 的**标准微观时序**：

```text
[T = 0ms]    1. 调用 watcher.suppress(900) 锁定采集监听，防止自我吞入；
             2.(可选人性化细节) 备份用户当前系统剪贴板快照（仅在单步随意贴且开启“粘贴后恢复原剪贴板”时使用）；
             3. 将 fragment 写入系统剪贴板：
                - 图片/截图 (image/snip)：clipboard.writeImage(nativeImg)
                - 文本/富文本：默认按 settings.pasteFormat ('plain' 纯文本干净粘贴 | 'rich' 保留 HTML 样式) 写入；
[T + 35ms]   4. 等待 35ms 确保 OS 剪贴板缓冲区完全刷新就绪；
             5. 发送原生粘贴按键事件（Mac: Cmd+V / Win: Ctrl+V）；
[T + 95ms]   6. 等待 60ms 确保目标应用（如 Excel/微信/浏览器）已完成异步剪贴板读取！
             7. 若带有连发分隔符 (separator === 'tab' | 'enter')：
                发送原生 Tab 键或 Enter 键事件，再等待 40ms！
```

### 6.3 双平台毫秒级按键注入实现（废除 Windows PowerShell！）
- **Windows（通过 `koffi` 直调 `user32.dll!SendInput`，耗时 `< 1ms`）**：
  - 注意防修饰键串扰坑点：当用户按下热键 `Alt+V` 时，物理键盘上的 **`Alt` 键此时正处于按下状态**！如果此时直接注入 `Ctrl+V`，目标软件收到的是 `Ctrl+Alt+V`（在 Word/Excel 里会弹出“选择性粘贴”对话框导致失败！）。
  - **关键工程细节**：注入 `Ctrl+V` 前，先检查或发送 `VK_MENU (Alt)` / `VK_SHIFT` 的 `KEYEVENTF_KEYUP` 释放修饰键（或等待最多 `120ms` 待修饰键抬起），再注入干净的 `[Ctrl Down -> V Down -> V Up -> Ctrl Up]`！
- **macOS**：
  - 先检查 `systemPreferences.isTrustedAccessibilityClient(false)`；
  - 已授权：通过 AppleScript / JXA 或 `CGEvent` 发送 `Cmd+V`（以及连发分隔键 `key code 48` = Tab, `key code 36` = Return）；
  - 未授权：仍然完成第 3 步“写入系统剪贴板”，返回 `{ ok: true, keystrokeSimulated: false }`，胶囊顶部温和浮现提示条：*“已复制到剪贴板（开启辅助功能后可自动直贴）”*。

### 6.4 智能连发（Burst Paste）与紧急制动（Kill Switch）
- **连发分隔符（`BurstSeparator`）支持 4 档**：
  1. `'enter'`：每贴一条自动敲一次回车（适合逐行贴清单、聊天框多条输入）；
  2. `'tab'`：每贴一条自动敲一次 Tab（**跨系统填表杀手锏**：左屏复制 4 格数据，右屏点进第一格按一下 `Alt+Shift+V`，自动填完横向 4 格！）；
  3. `'none'`：仅连续粘贴不敲额外键；
  4. `'merge_lines'`（仅限全文本碎片）：在内存中用 `\n` 拼成一整段文本，只执行 **1 次** `Cmd/Ctrl+V` 瞬间贴完 50 条，零延迟！
- **防暴走急停保护**：
  - 一旦进入连发（无论是消耗连发多条，还是循环无限连发），立即动态注册临时全局热键 `Escape` -> `stopBurst()`，连发结束立即注销 `Escape`（平时绝不占用用户的 `Esc` 键！）。
  - 胶囊强制切入 `BURST_RUNNING` 状态，在屏幕右缘显眼展示：`⚡ 连发中 (3/8) [⏹ 停止 Esc]`，点击按钮或按 `Esc` 或再次按 `Alt+Shift+V` 均可在 `50ms` 内立即终止后续按键！

---

## 7. 真·3x 超清离屏导出引擎（`offscreenExporter.ts` — 根治 BUG-05）

### 7.1 错误复盘与正确数学关系
卡片设计的标准逻辑排版宽度为 **`720px`**。要导出物理宽度为 **`2160px`**（`3x` Retina 超清）且排版毫不变形的 PNG，必须保证 **CSS 布局视口宽度恒等于 `720px`**！

### 7.2 正确实现代码模型
```typescript
const LOGICAL_WIDTH = 720;
const SCALE = 3;

// 1. 先在 1x 逻辑尺寸下渲染并测量卡片真实 DOM 高度
exporterWin.webContents.setZoomFactor(1);
exporterWin.setContentSize(LOGICAL_WIDTH, 1200);
// 发送卡片数据给 ExportCanvasApp，等待字体 (document.fonts.ready) 与所有 weave-asset:// 图片 complete
// 渲染层返回 document.getElementById('export-root').offsetHeight -> 记为 logicalHeight

const clampedHeight = Math.min(Math.max(Math.ceil(logicalHeight), 240), 4800);

// 2. 【核心修正】同时放大窗口物理像素尺寸 (×3) 与 ZoomFactor (×3)！
// 这样 2160 物理像素 ÷ 3 倍缩放 = 依然是 720px 的 CSS 逻辑布局视口！网格绝不坍缩！
exporterWin.setContentSize(LOGICAL_WIDTH * SCALE, clampedHeight * SCALE);
exporterWin.webContents.setZoomFactor(SCALE);

// 等待两帧合成器刷新 (80ms)
await new Promise((r) => setTimeout(r, 80));

const image = await exporterWin.webContents.capturePage({
  x: 0,
  y: 0,
  width: LOGICAL_WIDTH * SCALE,
  height: clampedHeight * SCALE,
});

// 恢复默认缩放
exporterWin.webContents.setZoomFactor(1);

// 写入剪贴板前先通知 watcher.suppress(900)，防止导出的卡片图被当成新碎片吞入！
watcher.suppress(900);
clipboard.writeImage(image);
```
> *补充验证点*：若在较小笔记本屏幕上操作系统的 `BrowserWindow` 最大尺寸受屏幕高度限制截断，请改用 `webPreferences: { offscreen: true }` 的纯内存离屏渲染窗口（不受物理显示器最大尺寸限制，即使 `4000px × 3 = 12000px` 超长图也能完整无损截取！）。**强烈要求编码 AI 对 `exporterWin` 开启 `offscreen: true`！**
