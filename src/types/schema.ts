// SnapWeave（拾片）v2.0 核心数据契约 —— 严格对应 03-DATA-AND-PROMPTS.md §1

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
  model?: string;
}

export type SynthResult =
  | { ok: true; card: CardDocument }
  | { ok: false; error: string; raw?: string };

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
export type LLMProvider = 'mock' | 'deepseek' | 'openai-compat' | 'gemini' | 'claude' | 'ollama';

export interface UserSettings {
  provider: LLMProvider;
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

export const DEFAULT_SETTINGS: UserSettings = {
  provider: 'mock',
  apiBaseUrl: '',
  apiKey: '',
  textModel: 'gpt-4o-mini',
  visionModel: 'gpt-4o-mini',
  theme: 'paper',
  showWatermark: true,
  collectMode: false,
  pasteMode: 'consume',
  queueOrder: 'fifo',
  pasteFormat: 'plain',
  burstSeparator: 'enter',
  burstIntervalMs: 320,
  hotkeys: {
    summon: 'Alt+Space',
    snip: 'Alt+Shift+S',
    toggleCollect: 'Alt+Q',
    pasteNext: 'Alt+V',
    pasteBurst: 'Alt+Shift+V',
  },
  launchAtLogin: false,
  reduceMotion: false,
};

export interface PersistedState {
  session: { basket: Fragment[] };
  history: SynthRecord[];
  settings: UserSettings;
}

// ============ 5. 向后兼容迁移辅助工具 ============
export function extractDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname) return null;
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }
}

export type LegacyFragmentInput = Omit<Fragment, 'pinned' | 'pastedAt' | 'archived' | 'source'> & {
  pinned?: boolean;
  pastedAt?: number | null;
  archived?: boolean;
  source: Omit<SourceContext, 'domain'> & { domain?: string | null };
};

/** 补齐旧存储碎片缺失的 v2.0 字段（pinned / pastedAt / archived / source.domain） */
export function normalizeFragment(raw: LegacyFragmentInput): Fragment {
  const url = raw.source?.url ?? null;
  return {
    ...raw,
    truncated: raw.truncated ?? false,
    pinned: raw.pinned ?? false,
    pastedAt: raw.pastedAt ?? null,
    archived: raw.archived ?? false,
    source: {
      appName: raw.source?.appName ?? null,
      windowTitle: raw.source?.windowTitle ?? null,
      url,
      domain: raw.source?.domain ?? extractDomain(url),
      capturedAt: raw.source?.capturedAt ?? raw.collectedAt,
    },
  };
}

export type LegacySettingsInput = Partial<Omit<UserSettings, 'hotkeys'>> & {
  hotkeys?: Partial<UserSettings['hotkeys']> & { pasteAll?: string };
};

/** 兼容合并旧版配置（自动将 hotkeys.pasteAll 迁移至 pasteBurst，并补齐新增字段默认值） */
export function normalizeSettings(raw?: LegacySettingsInput | null): UserSettings {
  const rawHotkeys = raw?.hotkeys;
  const mergedHotkeys: UserSettings['hotkeys'] = {
    summon: rawHotkeys?.summon || DEFAULT_SETTINGS.hotkeys.summon,
    snip: rawHotkeys?.snip || DEFAULT_SETTINGS.hotkeys.snip,
    toggleCollect: rawHotkeys?.toggleCollect || DEFAULT_SETTINGS.hotkeys.toggleCollect,
    pasteNext: rawHotkeys?.pasteNext || DEFAULT_SETTINGS.hotkeys.pasteNext,
    pasteBurst: rawHotkeys?.pasteBurst || rawHotkeys?.pasteAll || DEFAULT_SETTINGS.hotkeys.pasteBurst,
  };

  return {
    provider: raw?.provider ?? DEFAULT_SETTINGS.provider,
    apiBaseUrl: raw?.apiBaseUrl ?? DEFAULT_SETTINGS.apiBaseUrl,
    apiKey: raw?.apiKey ?? DEFAULT_SETTINGS.apiKey,
    textModel: raw?.textModel ?? DEFAULT_SETTINGS.textModel,
    visionModel: raw?.visionModel ?? DEFAULT_SETTINGS.visionModel,
    theme: raw?.theme ?? DEFAULT_SETTINGS.theme,
    showWatermark: raw?.showWatermark ?? DEFAULT_SETTINGS.showWatermark,
    collectMode: raw?.collectMode ?? DEFAULT_SETTINGS.collectMode,
    pasteMode: raw?.pasteMode ?? DEFAULT_SETTINGS.pasteMode,
    queueOrder: raw?.queueOrder ?? DEFAULT_SETTINGS.queueOrder,
    pasteFormat: raw?.pasteFormat ?? DEFAULT_SETTINGS.pasteFormat,
    burstSeparator: raw?.burstSeparator ?? DEFAULT_SETTINGS.burstSeparator,
    burstIntervalMs:
      typeof raw?.burstIntervalMs === 'number' && raw.burstIntervalMs > 0
        ? raw.burstIntervalMs
        : DEFAULT_SETTINGS.burstIntervalMs,
    hotkeys: mergedHotkeys,
    launchAtLogin: raw?.launchAtLogin ?? DEFAULT_SETTINGS.launchAtLogin,
    reduceMotion: raw?.reduceMotion ?? DEFAULT_SETTINGS.reduceMotion,
  };
}

export type LegacySynthRecordInput = Omit<SynthRecord, 'showWatermark' | 'fragmentSnapshot'> & {
  showWatermark?: boolean;
  fragmentSnapshot?: LegacyFragmentInput[];
};

/** 补齐旧历史记录缺失的 showWatermark 与快照碎片字段 */
export function normalizeSynthRecord(raw: LegacySynthRecordInput): SynthRecord {
  return {
    ...raw,
    showWatermark: raw.showWatermark ?? true,
    fragmentSnapshot: Array.isArray(raw.fragmentSnapshot)
      ? raw.fragmentSnapshot.map(normalizeFragment)
      : [],
  };
}
