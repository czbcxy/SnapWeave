# 03. 数据契约、IPC 协议与多模态提示词规范 (v2.0 Schema, IPC & Prompts Spec)

> **致编码 AI 的强约束声明**：
> `src/types/schema.ts`、`electron/preload.ts`、`src/services/prompts.ts` 与导出序列化器必须 **100% 严格对齐本文档**，确保快贴队列引擎与 AI 合成引擎共享同一套自洽的数据模型，且所有复制导出通道（PNG / Markdown / 富文本 HTML / 合并原文）零乱码、零裸 JSON 泄露。

---

## 1. 核心 TypeScript 数据结构（`src/types/schema.ts` 唯一权威源）

```typescript
// ============ 1. 采集碎片与快贴队列状态 ============
export type FragmentKind = 'text' | 'rich' | 'image' | 'file' | 'snip';
export type FragmentOrigin = 'doublecopy' | 'collect_mode' | 'snip' | 'drop' | 'manual';

export interface SourceContext {
  appName: string | null;       // 友好应用名，如 "Chrome", "微信", "Edge"
  windowTitle: string | null;   // 采集瞬间窗口标题
  url: string | null;           // 原始网页链接（CF_HTML SourceURL 或 AppleScript 提取）
  domain: string | null;        // 预解析精简域名，如 "zhihu.com"
  capturedAt: number;           // Unix ms
}

export interface Fragment {
  id: string;                   // nanoid(10)
  kind: FragmentKind;
  origin: FragmentOrigin;
  /** 纯文本正文；若为截图/图片，默认存简要说明或后续 OCR/用户备注 */
  text: string;
  /** kind === 'rich' 时保留清洗后的安全 HTML */
  html?: string;
  /** kind === 'image' | 'snip' 时存储相对路径，如 "fragments/abc123.png"（渲染用 weave-asset://fragments/abc123.png） */
  imagePath?: string;
  /** kind === 'file' 时记录本地绝对路径数组 */
  filePaths?: string[];
  truncated: boolean;
  sha1: string;                 // 内容去重指纹
  source: SourceContext;
  collectedAt: number;

  // ---- v2.0 快贴队列核心增强字段 ----
  pinned: boolean;              // 置顶常用项：在消耗模式下免疫消耗，永不自动置灰
  pastedAt: number | null;      // 软消耗时间戳：null 表示“未贴”，非 null 表示“已贴置灰”（可一键重置回 null！）
  archived: boolean;            // 仅当用户主动点击“清空/新一轮”时才置为 true，AI 合成严禁修改此字段！
}

// ============ 2. 快贴引擎枚举与运行态 ============
export type PasteMode = 'consume' | 'cycle';
export type QueueOrder = 'fifo' | 'lifo';
export type PasteFormat = 'plain' | 'rich';
export type BurstSeparator = 'enter' | 'tab' | 'none' | 'merge_lines';

export interface PasteRuntimeState {
  collectMode: boolean;         // Alt+Q 连采开关
  pasteMode: PasteMode;         // consume 软消耗 | cycle 循环轮贴
  queueOrder: QueueOrder;       // fifo 先入先贴 | lifo 最新先贴
  burstSeparator: BurstSeparator;
  cycleCursorId: string | null; // 循环模式下“下一条即将贴出”的碎片 ID
  burstRunning: boolean;        // 是否正在执行自动连发
  burstProgress: { current: number; total: number } | null;
}

// ============ 3. 合成卡片结构化文档（支持图文混排） ============
export type TemplateKind = 'compare' | 'bento' | 'brief' | 'trace';
export type ThemeName = 'paper' | 'obsidian' | 'swiss';

export interface CitedText {
  text: string;
  /** 1-based 溯源引用序号，严格对应传入 fragmentIds 的下标 [1..N] */
  refs: number[];
}

export interface BentoCell {
  heading: string;
  body: CitedText;
  span: 2 | 3 | 4 | 6;
  variant: 'text' | 'stat' | 'image';
  stat?: { value: string; unit: string };
  /** 当 variant === 'image' 或需配图时，指向第几号图片碎片 (1-based) */
  imageRef?: number;
}
export interface BentoPayload {
  cells: BentoCell[];
}

export interface CompareOptionHeader {
  name: string;
  /** 可选：绑定对应的产品图/截图碎片序号 (1-based) */
  imageRef?: number;
}
export interface ComparePayload {
  options: CompareOptionHeader[];
  rows: { dim: string; cells: CitedText[] }[];
  best: string;                 // 胜出方案名称（需与 options[].name 匹配）
  verdict: CitedText;           // 底部最终选购/决策建议
}

export interface BriefPayload {
  points: CitedText[];          // 核心结论 (2-4条)
  data: CitedText[];            // 关键数据指标 (2-6条)
  next: CitedText[];            // 下一步行动项 (2-4条)
}

export interface TracePayload {
  timeline: {
    fragmentRef: number;        // 1-based 碎片序号
    stageLabel?: string;        // 阶段短标签，如 "起因" / "实测" / "报价"
    note: CitedText;
    imageRef?: number;          // 若对应碎片含图，可关联展示缩略图
  }[];
  conclusion: CitedText;
}

export interface CardDocument {
  template: TemplateKind;
  title: string;
  subtitle?: string;
  payload: BentoPayload | ComparePayload | BriefPayload | TracePayload;
  citedIds: string[];           // 实际引用到的 Fragment.id 集合
}

export interface SynthRequest {
  fragmentIds: string[];        // 2–15 条有序 ID
  template: TemplateKind;
  theme: ThemeName;
  tweak?: string;
}

export interface SynthRecord {
  id: string;
  createdAt: number;
  card: CardDocument;
  theme: ThemeName;
  showWatermark: boolean;
  fragmentSnapshot: Fragment[]; // 深拷贝快照：即使原暂存篮后续清空，历史记录依然能完整回看与重导出！
  exportPath?: string;
}

// ============ 4. 用户持久化设置 ============
export interface UserSettings {
  provider: 'mock' | 'deepseek' | 'openai-compat' | 'gemini' | 'claude' | 'ollama';
  apiBaseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
  theme: ThemeName;
  showWatermark: boolean;
  collectMode: boolean;
  pasteMode: PasteMode;
  queueOrder: QueueOrder;
  pasteFormat: PasteFormat;
  burstSeparator: BurstSeparator;
  burstIntervalMs: number;      // 默认 320ms
  hotkeys: {
    summon: string;             // 默认 'Alt+Space'
    snip: string;               // 默认 'Alt+Shift+S'
    toggleCollect: string;      // 默认 'Alt+Q'
    pasteNext: string;          // 默认 'Alt+V'
    pasteBurst: string;         // 默认 'Alt+Shift+V'
  };
  launchAtLogin: boolean;
  reduceMotion: boolean;
}
```

---

## 2. 主进程与渲染进程 IPC 标准接口表（`window.snapweave`）

`electron/preload.ts` 必须完整暴露以下类型安全的桥接方法：

| 方法名 | 参数与返回值 | 核心职责说明 |
| :--- | :--- | :--- |
| `setCapsuleMouseIgnore(ignore)` | `(ignore: boolean) => void` | 胶囊渲染层移入/移出可见控件时动态切换鼠标穿透 |
| `getBasket()` | `() => Promise<Fragment[]>` | 获取当前未归档的活动碎片列表 |
| `addManualFragment(text)` | `(text: string) => Promise<Fragment>` | 工坊手动粘贴/新建一条文本碎片 |
| `updateFragment(id, patch)` | `(id, Partial<Fragment>) => Promise<void>` | 切换 `pinned`、编辑碎片备注文字等 |
| `reorderBasket(orderedIds)` | `(ids: string[]) => Promise<void>` | 调整队列与合成引用顺序 |
| `removeFragment(id)` | `(id: string) => Promise<void>` | 单条物理移除 |
| `clearBasket()` | `() => Promise<{ archivedIds: string[] }>` | 软归档清空当前暂存篮（返回 ID 列表供 5 秒撤销！） |
| `undoClearBasket(ids)` | `(ids: string[]) => Promise<void>` | 撤销刚才的清空操作 |
| `pasteById(id, copyOnly?)` | `(id: string, copyOnly?: boolean) => Promise<{ ok: boolean; keystrokeSimulated: boolean }>` | 胶囊点击随意贴（`copyOnly=true` 时仅写入系统剪贴板不发按键） |
| `pasteNext()` | `() => Promise<void>` | 手动触发同等于 `Alt+V` 的单步顺序贴 |
| `startBurst()` / `stopBurst()` | `() => Promise<void>` | 启动或紧急终止连发自动粘贴 |
| `resetConsumed()` | `() => Promise<void>` | 将所有 `pastedAt != null` 的碎片一键恢复为“未贴” |
| `setCycleCursor(id)` | `(id: string) => Promise<void>` | 手动指定循环粘贴的下一条起点 |
| `copyMergedFragments(ids)` | `(ids: string[]) => Promise<void>` | 将多条碎片原文按序合并写入系统剪贴板（先调 `suppress`！） |
| `runSynth(req)` | `(req: SynthRequest) => Promise<SynthResult>` | 执行无损 AI 合成（流式推送 `synth:chunk`，**绝不清空暂存篮**） |
| `testLlmConnection(cfg)` | `(Partial<UserSettings>) => Promise<{ ok: boolean; latencyMs?: number; error?: string }>` | 设置面板一键测试模型 API 连通性 |
| `exportCardPng(card, theme, frags, watermark)` | `(...) => Promise<{ ok: boolean; filePath: string }>` | 离屏 `2160px` 3x PNG 写入系统剪贴板并保存归档 |
| `copyRichClipboard(html, plain)` | `(html: string, plain: string) => Promise<void>` | 通过主进程 `watcher.suppress()` + `clipboard.write({ html, text })` 安全写入双格式剪贴板，防止自我吞入！ |

> **关键防坑提醒**：渲染进程复制 Markdown 或富文本时，**严禁直接调浏览器 `navigator.clipboard.writeText`**！因为直接调浏览器 API 不会触发主进程的 `watcher.suppress()`，在开启 `Alt+Q` 连采模式时会导致刚导出的 Markdown 又被自己当成新碎片吞进篮子里！所有写剪贴板动作一律走主进程 IPC 并自动 `suppress(900)`！

---

## 3. 多模态碎片输入组装与 LLM 提示词协议

### 3.1 多模态输入归一化规则
向大模型发送请求时，将选中的 `N` 条碎片按 `[1] .. [N]` 顺序组装为用户消息：
- **纯文本/富文本碎片**：
  ```text
  === 碎片 [1] (类型: 文本 | 来源: Chrome · zhihu.com | 标题: xxx) ===
  {fragment.text}
  ```
- **图片/截图碎片（`kind === 'image' | 'snip'`）**：
  - 若当前配置的模型支持视觉输入（OpenAI Vision / Gemini / Claude）：将本地图片缩放至长边 `<= 1280px` 转 JPEG Base64，作为 `image_url` 内容块紧跟在 `=== 碎片 [k] (类型: 截图 | 可用配图编号 imageRef: k) ===` 之后一并发送！
  - 若当前模型不支持图片（如纯文本 `deepseek-chat`）：附上来源窗口标题与用户备注文字，并标注 `(图片碎片 #k，可在卡片需要配图处使用 imageRef: k 引用)`。

### 3.2 通用系统提示词底座（System Prompt Base）

```text
你是 SnapWeave（拾片）的首席信息架构师与杂志视觉编辑。
你的任务是将用户跨窗口收集的 [1] 至 [N] 号零散信息碎片，提炼重组为一张逻辑严密、极高可读性的结构化卡片 JSON。

【绝对铁律】：
1. 只输出合法、纯净的单个 JSON 对象，严禁包裹 ```json 代码块，严禁输出任何解释性前后缀。
2. 零幻觉与强制溯源：所有事实、数据、观点必须源自给定碎片；每个 CitedText 对象的 "refs" 数组必须准确填入支撑该句结论的碎片编号（1 到 N 的整数，如 [1, 3]），严禁越界捏造编号。
3. 精炼杂志文风：拒绝正确的废话与套话（如“综上所述”、“值得注意的是”），多用短句、精确数字与鲜明对比词。标题控制在 10–22 字以内，直击核心结论。
4. 图文联动：当输入碎片中包含图片/截图（标注了可用配图编号 k）时，优先在合适的卡片槽位填入 "imageRef": k，让最终生成的卡片具备精美的图文混排效果。
```

### 3.3 四套模板专属 Schema 约束（追加在底座之后）

1. **`compare`（决策对比表）**：
   - `options`: 提取 2~4 个对比主体 `[{ "name": "方案名", "imageRef": 可选图片碎片编号 }]`；
   - `rows`: 提取 4~7 个最关键的决策对比维度 `[{ "dim": "价格/续航/优缺点等", "cells": [对应每个 option 的 CitedText，长度必须严格等于 options.length] }]`；
   - `best`: 综合胜出的某一个 `options[i].name`；
   - `verdict`: 一锤定音的差异化选购/决策建议（如“预算有限选 A，重度出差无脑选 B”）。
2. **`bento`（Bento 便当盒）**：
   - `cells`: 生成 4~6 个网格单元，每行 `span` 之和最好拼满 `6`（如 `4+2`, `3+3`, `2+2+2`, `6`）；
   - 只要碎片里有核心百分比/金额/时长等亮眼数字，至少生成 1~2 个 `variant: "stat"` 单元；
   - 若碎片含截图，生成 1 个 `variant: "image"`（带 `imageRef`）单元。
3. **`brief`（一页纸汇报纪要）**：
   - `points`: 2~4 条最核心的执行结论；
   - `data`: 2~6 条关键事实或量化指标；
   - `next`: 2~4 条具体可落地的待办行动建议。
4. **`trace`（溯源脉络卡）**：
   - `timeline`: 按时间先后或因果推演顺序排列关键节点，`fragmentRef` 填主碎片序号，`stageLabel` 填 2~4 字阶段名（如 `"起因"`、`"转折"`、`"实锤"`）；
   - `conclusion`: 综合全链条得出的最终定论。

---

## 4. 四套模板全覆盖的 Markdown 与富文本复制规范（根治 BUG-08）

**严禁对任何模板使用 `JSON.stringify` 充当 Markdown 或 HTML 导出！** 必须为全部 4 套模板编写完整的格式化序列化函数：

1. **Markdown 导出标准（`serializeCardToMarkdown`）**：
   - `compare`：输出标准 GitHub Flavored Markdown 表格（`| 对比维度 | 方案A ★首选 | 方案B |` + `| :--- | :--- | :--- |`）+ `> **决策建议**：...` 引用块！
   - `bento`：按 `### 【标题】`（若为 `stat` 则加粗显示 **`数值 单位`**）分段输出清爽列表。
   - `brief`：分 `## 核心结论`、`## 关键数据`、`## 下一步行动`（使用 `- [ ] ` 任务列表语法）三节输出。
   - `trace`：按 `1. **[阶段名]** 内容 [引用]` 编号脉络列表 + 底部总结块输出。
   - 所有模板末尾统一附带真实来源链接清单（如 `[1] 知乎: https://...`），让用户粘贴到 Notion / 飞书 / Obsidian 时连带保留完整可点击参考资料！
2. **富文本 HTML 导出标准（`serializeCardToHtml`）**：
   - 全部采用兼容性最强的**内联样式（Inline CSS）**：
     - `compare` 生成带细边框、浅色表头底色的 `<table>`；
     - `bento` / `brief` / `trace` 生成带左侧 `3px solid #D47424` 强调线、清晰字重对比的 `<section>` 与 `<p>` 块；
   - 确保直接 `Cmd/Ctrl+V` 粘贴进 **飞书文档、微信公众号后台、Notion、Word、邮件正文** 时排版优雅、表格对齐、绝不乱码！
