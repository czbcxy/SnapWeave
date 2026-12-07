// SnapWeave 核心数据结构 —— 严格对应 03-DATA-AND-PROMPTS.md §1

export type FragmentKind = 'text' | 'rich' | 'image' | 'file' | 'snip';
export type FragmentOrigin = 'doublecopy' | 'snip' | 'drop' | 'manual';

export interface SourceContext {
  appName: string | null;
  windowTitle: string | null;
  url: string | null;
  capturedAt: number;
}

export interface Fragment {
  id: string;
  kind: FragmentKind;
  origin: FragmentOrigin;
  text: string;
  html?: string;
  imagePath?: string;
  filePaths?: string[];
  truncated: boolean;
  sha1: string;
  source: SourceContext;
  collectedAt: number;
  archived: boolean;
}

export type TemplateKind = 'bento' | 'compare' | 'brief' | 'trace';
export type ThemeName = 'paper' | 'obsidian' | 'swiss';

export interface SynthRequest {
  fragmentIds: string[];
  template: TemplateKind;
  theme: ThemeName;
  tweak?: string;
  model: string;
}

export interface CitedText {
  text: string;
  refs: number[];
}

export interface BentoCell {
  heading: string;
  body: CitedText;
  span: 2 | 3 | 6;
  variant: 'text' | 'stat';
  stat?: { value: string; unit: string };
}
export interface BentoPayload {
  cells: BentoCell[];
}

export interface ComparePayload {
  options: string[];
  rows: { dim: string; cells: CitedText[] }[];
  best: string;
  verdict: CitedText;
}

export interface BriefPayload {
  points: CitedText[];
  data: CitedText[];
  next: CitedText[];
}

export interface TracePayload {
  timeline: { fragmentRef: number; note: CitedText }[];
  conclusion: CitedText;
}

export interface CardDocument {
  template: TemplateKind;
  title: string;
  subtitle?: string;
  payload: BentoPayload | ComparePayload | BriefPayload | TracePayload;
  citedIds: string[];
}

export interface SynthRecord {
  id: string;
  createdAt: number;
  card: CardDocument;
  theme: ThemeName;
  fragmentSnapshot: Fragment[];
  exportPath?: string;
}

export interface UserSettings {
  provider: 'openai-compat' | 'gemini' | 'deepseek' | 'claude' | 'mock';
  apiBaseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
  theme: ThemeName;
  hotkeys: { summon: string; snip: string; pasteNext: string; pasteAll: string; toggleCollect: string };
  /** 采集模式：每次复制直接入队（否=双击复制才吞入） */
  collectMode: boolean;
  /** 粘贴模式：consume=贴一条删一条（队列清空）；cycle=循环轮贴（队列不消耗，无限重复） */
  pasteMode: 'consume' | 'cycle';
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
  hotkeys: {
    summon: 'Alt+Space',
    snip: 'Alt+Shift+S',
    pasteNext: 'Alt+V',
    pasteAll: 'Alt+Shift+V',
    toggleCollect: 'Alt+Q',
  },
  collectMode: false,
  pasteMode: 'consume',
  launchAtLogin: false,
  reduceMotion: false,
};

export interface PersistedState {
  session: { basket: Fragment[] };
  history: SynthRecord[];
  settings: UserSettings;
}
