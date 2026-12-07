# SnapWeave（拾片）— 03 数据结构与 LLM 提示词协议

> 本文档定义 TypeScript 核心类型（`src/types/schema.ts` 的唯一依据）、本地存储布局、多模态碎片归一化规则、**强制溯源 JSON Schema** 与 4 大合成模式的 System Prompts。编码 AI 不得擅自增删字段；LLM 输出未经 Schema 校验与溯源校验前**禁止渲染到画布**。

---

## 1. 核心数据结构（TypeScript）

```ts
// ============ 碎片 Fragment ============
export type FragmentKind = 'text' | 'rich' | 'image' | 'file' | 'snip';
export type FragmentOrigin = 'doublecopy' | 'snip' | 'drop' | 'manual';

export interface SourceContext {
  appName: string | null;      // "Google Chrome"
  windowTitle: string | null;  // 原始窗口标题
  url: string | null;          // 仅浏览器
  capturedAt: number;          // unix ms
}

export interface Fragment {
  id: string;                  // nanoid(10)
  kind: FragmentKind;
  origin: FragmentOrigin;
  /** 纯文本内容或摘要；kind=rich 时为 html 的纯文本投影 */
  text: string;
  /** kind=rich 才有 */
  html?: string;
  /** kind=image|snip：本地文件相对路径（userData/fragments/xx.png） */
  imagePath?: string;
  /** kind=file：绝对路径数组 */
  filePaths?: string[];
  truncated: boolean;
  sha1: string;                // 去重键
  source: SourceContext;
  collectedAt: number;
  archived: boolean;           // 合成归档后置 true
}

// ============ 合成请求与产物 ============
export type TemplateKind = 'bento' | 'compare' | 'brief' | 'trace';
export type ThemeName = 'paper' | 'obsidian' | 'swiss';

export interface SynthRequest {
  fragmentIds: string[];       // 2–15 条，顺序即角标编号 [1]..[n]
  template: TemplateKind;
  theme: ThemeName;
  tweak?: string;              // 微调指令（可空）
  model: string;               // 由用户配置
}

/** LLM 返回的统一封装：所有模板共用 */
export interface CardDocument {
  template: TemplateKind;
  title: string;
  subtitle?: string;
  /** 模板各自的结构化负载，见 §3 各 Schema */
  payload: BentoPayload | ComparePayload | BriefPayload | TracePayload;
  /** 校验后回填：实际被引用过的碎片 id 列表 */
  citedIds: string[];
}

/** 任意可溯源文本单元：cards 内所有"结论性文字"必须走此类型 */
export interface CitedText {
  text: string;
  /** 引用的碎片编号，1-based，对应 fragmentIds 顺序；无依据时给 [] */
  refs: number[];
}
```

## 2. 本地存储布局（`userData/`）

```
userData/
├── store.json                 # electron-store 主文件
├── fragments/{id}.png         # 图片/截图碎片
└── exports/{ts}-{template}.png# 导出归档
```

`store.json` 结构：

```ts
interface PersistedState {
  session: { basket: Fragment[] };          // 暂存篮（未归档）
  history: SynthRecord[];                    // 最近 30 次合成
  settings: UserSettings;
}

interface SynthRecord {
  id: string;
  createdAt: number;
  card: CardDocument;
  theme: ThemeName;
  fragmentSnapshot: Fragment[];  // 归档快照（导出图可重渲）
  exportPath?: string;
}

interface UserSettings {
  provider: 'openai-compat' | 'gemini' | 'deepseek' | 'claude' | 'mock';
  apiBaseUrl: string;
  apiKey: string;                // 仅存本地，绝不外发第三方
  textModel: string;             // 如 "gpt-4o-mini" / "deepseek-chat"
  visionModel: string;           // 图片碎片走此模型
  theme: ThemeName;
  hotkeys: { summon: string; snip: string };
  launchAtLogin: boolean;
  reduceMotion: boolean;
}
```

规则：写入用原子写（electron-store 默认）；`history` 超 30 条时淘汰最旧并清理其 `exportPath` 文件；碎片图片无引用时随归档清理周期删除。

## 3. 强制溯源 JSON Schema（LLM 输出契约）

所有模板输出为**纯 JSON 对象**（`response_format: json_object`），顶层固定：

```json
{ "title": "string", "subtitle": "string?", "payload": {...} }
```

### 3.1 bento
```json
{"cells":[{"heading":"string","body":{"text":"string","refs":[1,2]},
           "span":2|3|6,"variant":"text"|"stat","stat":{"value":"string","unit":"string"}}]}
```

### 3.2 compare
```json
{"options":["string","string"],"rows":[{"dim":"string",
  "cells":[{"text":"string","refs":[1]}]}],
 "best":"string","verdict":{"text":"string","refs":[1,3]}}
```

### 3.3 brief
```json
{"points":[{"text":"string","refs":[1]}],
 "data":[{"text":"string","refs":[2]}],
 "next":[{"text":"string","refs":[]}]}
```

### 3.4 trace
```json
{"timeline":[{"fragmentRef":1,"note":{"text":"string","refs":[1]}}],
 "conclusion":{"text":"string","refs":[1,2,3]}}
```

### 校验器（`synthesizer.ts` 实现）

1. JSON parse 失败 → 一次"修复重试"（把 parse error 回喂模型）。
2. 用 zod schema 校验结构。
3. **溯源校验**：遍历所有 `refs`：编号必须 ∈ [1, n]；`verdict/conclusion` 及 `compare.best` 的 `refs` 不允许为空；未被引用的碎片在 UI 标灰提示"未参与合成"。
4. 校验失败两次 → 画布显示错误态 + 原始输出折叠区，绝不渲染半成品。

## 4. System Prompts（原文，供 `llmClient` 逐字使用）

### 4.0 公共前缀（所有模板拼接在头部）

```
你是 SnapWeave（拾片）的合成引擎。用户给你若干编号碎片 [1]..[n]，它们来自用户刚才在浏览器/聊天/文档中复制的内容。
你必须：
1. 只输出一个 JSON 对象，不要任何前后缀、不要 markdown 代码围栏。
2. 每个结论性文字单元都带 refs 数组，值为支撑它的碎片编号。没有碎片支撑的话不许写——宁可少写不可编造。
3. 全部使用中文（除非碎片本身是外文且需保留原文名词）。
4. 语气：克制、杂志编辑感、不用感叹号、不用"太棒了"类口水词。
5. 标题 ≤20 字；每条正文 ≤80 字；总长 ≤600 字。
```

### 4.1 bento（信息便当盒）

```
（公共前缀）+
模式：BENTO 便当盒。把碎片组织成 4–8 个信息格。每格一个主题，heading ≤6 字。
有明确数字（价格/百分比/日期）的格用 variant:"stat"，stat.value 保留原始数字与单位。
span 布局：核心结论格给 6，两两对比给 3，补充信息给 2。
输出：{"title":…,"payload":{"cells":[…]}}
```

### 4.2 compare（决策对比表）

```
（公共前缀）+
模式：COMPARE 决策对比。先归纳用户正在比较的 2–4 个对象作为 options；
提炼 4–6 个真实出现在碎片中的对比维度作为 rows.dim；
best 填最终推荐项名；verdict 一句话给结论，refs 必填。
若碎片信息不足以判定，verdict 写"依据不足，建议补充 XX 信息"并仍给出 refs。
输出：{"title":…,"payload":{"options":[…],"rows":[…],"best":…,"verdict":…}}
```

### 4.3 brief（一页纸纪要）

```
（公共前缀）+
模式：BRIEF 一页纸汇报。points 3–5 条（发生了什么/关键结论），
data 列硬数字（可空数组），next 为可执行的下一步（可据碎片推断，refs 可空）。
每条一行能读完，不超过 40 字。
输出：{"title":…,"payload":{"points":[…],"data":[…],"next":[…]}}
```

### 4.4 trace（脉络溯源卡）

```
（公共前缀）+
模式：TRACE 脉络溯源。按碎片收集时间顺序生成 timeline（每条对应一个 fragmentRef），
note 用 ≤30 字概括该碎片贡献了什么信息；conclusion 总结整条信息链指向的结论。
输出：{"title":…,"payload":{"timeline":[…],"conclusion":…}}
```

## 5. llmClient 调用约定

- 统一 `chat(messages, {json:true, stream:true, vision})`；OpenAI 兼容走 `/v1/chat/completions`，Gemini/Claude 各自适配层后归一化 chunk 流。
- 含 `image`/`snip` 碎片：该碎片以 base64 image_url 入 messages（走 visionModel）；纯文本 session 用 textModel。
- 流式：逐 chunk 拼接 → `partial-json` 解析 → 画布骨架渐显；完整结束才跑 §3.4 校验。
- Mock 模式：内置 4 套与各模板对应的假 CardDocument，按 template 直接返回（带 600ms 假流式延时），供无 Key 调试。
- 密钥只经 IPC 存取 `store.json`，渲染进程不持有明文（preload 暴露 `invoke('settings:setKey')` 单向写入 + `hasKey` 查询）。

## 6. 碎片归一化输入格式（送给 LLM 的 user message）

```
碎片列表（按角标编号）：
[1] 来源:Chrome《A vs B 横评》 2026-12-07 14:32
"""文本内容…"""
[2] 来源:微信 聊天窗口
[图片]（vision 模式随消息附带）
[3] kind=file 路径:/…/报价.pdf
```

注：`[n]` 编号与 `fragmentIds` 顺序严格一致——**这是 refs 与 Fragment 对齐的唯一桥梁**。
