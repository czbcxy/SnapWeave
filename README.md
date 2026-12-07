# SnapWeave（拾片）

零打断跨窗口碎片收集 + 一键高颜值成果合成（macOS / Windows 桌面工具）。

规范文档：`00-MASTER-GUIDE.md` → `01` 架构 → `02` 设计系统 → `03` 数据与 Prompt。

## 开发

```bash
npm install
npm run dev        # Vite + Electron（脚本已清除 ELECTRON_RUN_AS_NODE）
npm run typecheck  # tsc -b --noEmit
```

## 当前进度：M1–M4 全部完成 + 采集/回贴功能

- [x] Electron + Vite + React + TS + Tailwind 多窗口工程（capsule / studio / export / snip 四入口）
- [x] `doubleCopyWatcher`：macOS JXA 常驻进程推 NSPasteboard.changeCount，450ms 同内容双击吞入
- [x] `activeContext`：macOS AppleScript 前台应用/窗口标题/浏览器 URL；Windows PowerShell 前台窗口
- [x] `capsuleWindow`：右缘 6px 呼吸条、FLASH 微光、PEEK 悬停速览、零抢焦点
- [x] `screenSnipper`：`Alt+Shift+S` 区域选区截图（全屏遮罩 + 拖框 + DPI 裁剪）
- [x] M2 合成：4 模板 + 强制溯源校验 + Mock/真实 LLM 流式 + 角标双向高亮
- [x] M3 导出：隐藏窗组件级渲染 + zoomFactor 3x PNG → 系统剪贴板 + 归档；复制 MD/富文本
- [x] M4：30 条历史复原、设置面板（模型/Key/热键/自启）、electron-builder 打包（zip 已验证）
- [x] 采集模式（Alt+Q 单次复制入队）+ 粘贴三玩法：`Alt+V` 消耗/循环、`Alt+Shift+V` 连发、点击速览随意贴
- [ ] Windows `GetClipboardSequenceNumber`（现为换内容判定降级）
- [ ] DMG 打包（本机需先 `sudo xcodebuild -license` 使 python 可用）

## 注意

- 宿主环境若注入 `ELECTRON_RUN_AS_NODE=1` 会导致 Electron 以纯 Node 运行（`require('electron')` 失败）；dev 脚本已处理，IDE 集成终端手动起 electron 时需 `ELECTRON_RUN_AS_NODE=`。
- macOS 首次吞入需在 系统设置→隐私与安全性→辅助功能 授权，否则来源应用/URL 字段为 null（静默降级）。

## 里程碑路线图

- **M1** 收集闭环 + 边缘胶囊（当前）
- **M2** 合成工坊 + llmClient/synthesizer + 溯源联动
- **M3** 4 套卡片模板 + 3x 离屏导出
- **M4** 历史归档、DPI 打磨、托盘完善、打包
