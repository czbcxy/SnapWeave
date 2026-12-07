import { contextBridge, ipcRenderer } from 'electron';
import type {
  CardDocument,
  Fragment,
  PasteRuntimeState,
  SynthRecord,
  SynthRequest,
  SynthResult,
  ThemeName,
  UserSettings,
} from '../src/types/schema';
import type { DropPayload } from './collectors/doubleCopyWatcher';
import type { CapsuleToastPayload } from './windows/capsuleWindow';

const api = {
  // ---- 胶囊穿透与事件 ----
  setCapsuleMouseIgnore: (ignore: boolean): void => {
    ipcRenderer.send('capsule:mouse-ignore', ignore);
  },
  setCapsulePinned: (pinned: boolean): void => {
    ipcRenderer.send('capsule:set-pinned', pinned);
  },
  moveCapsuleBy: (dx: number, dy: number): void => {
    ipcRenderer.send('capsule:move-by', dx, dy);
  },
  onCapsuleState: (cb: (s: 'idle' | 'flash' | 'peek') => void): (() => void) => {
    const h = (_e: Electron.IpcRendererEvent, s: 'idle' | 'flash' | 'peek') => cb(s);
    ipcRenderer.on('capsule:state', h);
    return () => ipcRenderer.removeListener('capsule:state', h);
  },
  onCapsuleToast: (cb: (payload: CapsuleToastPayload | null) => void): (() => void) => {
    const h = (_e: Electron.IpcRendererEvent, payload: CapsuleToastPayload | null) => cb(payload);
    ipcRenderer.on('capsule:toast', h);
    return () => ipcRenderer.removeListener('capsule:toast', h);
  },
  exitPeek: (): Promise<void> => ipcRenderer.invoke('capsule:exit-peek'),

  // ---- 暂存篮 CRUD ----
  getBasket: (): Promise<Fragment[]> => ipcRenderer.invoke('basket:list'),
  listBasket: (): Promise<Fragment[]> => ipcRenderer.invoke('basket:list'),
  addManualFragment: (text: string): Promise<Fragment> => ipcRenderer.invoke('basket:add-manual', text),
  dropToBasket: (payload: DropPayload): Promise<Fragment | null> => ipcRenderer.invoke('basket:drop', payload),
  updateFragment: (id: string, patch: Partial<Fragment>): Promise<Fragment | null> =>
    ipcRenderer.invoke('basket:update', id, patch),
  reorderBasket: (orderedIds: string[]): Promise<Fragment[]> => ipcRenderer.invoke('basket:reorder', orderedIds),
  removeFragment: (id: string): Promise<void> => ipcRenderer.invoke('basket:remove', id),
  clearBasket: (): Promise<{ archivedIds: string[] }> => ipcRenderer.invoke('basket:clear'),
  undoClearBasket: (ids: string[]): Promise<void> => ipcRenderer.invoke('basket:undo-clear', ids),
  copyMergedFragments: (ids: string[]): Promise<void> => ipcRenderer.invoke('basket:copy-merged', ids),

  // ---- 碎片广播 ----
  onFragmentAdded: (cb: (f: Fragment) => void): (() => void) => {
    const h = (_e: Electron.IpcRendererEvent, f: Fragment) => cb(f);
    ipcRenderer.on('collector:fragment-added', h);
    return () => ipcRenderer.removeListener('collector:fragment-added', h);
  },
  onFragmentRemoved: (cb: (id: string) => void): (() => void) => {
    const h = (_e: Electron.IpcRendererEvent, id: string) => cb(id);
    ipcRenderer.on('collector:fragment-removed', h);
    return () => ipcRenderer.removeListener('collector:fragment-removed', h);
  },
  onStoreSync: (cb: () => void): (() => void) => {
    const h = () => cb();
    ipcRenderer.on('store:sync', h);
    return () => ipcRenderer.removeListener('store:sync', h);
  },

  // ---- 全能快贴引擎与运行态 ----
  getRuntimeState: (): Promise<PasteRuntimeState> => ipcRenderer.invoke('runtime:get'),
  onRuntimeState: (cb: (state: PasteRuntimeState) => void): (() => void) => {
    const h = (_e: Electron.IpcRendererEvent, state: PasteRuntimeState) => cb(state);
    ipcRenderer.on('runtime:state', h);
    return () => ipcRenderer.removeListener('runtime:state', h);
  },
  pasteById: (id: string, copyOnly = false): Promise<{ ok: boolean; keystrokeSimulated: boolean }> =>
    ipcRenderer.invoke('paste:by-id', id, copyOnly),
  pasteFragment: (id: string): Promise<{ ok: boolean; keystroke: boolean; keystrokeSimulated: boolean }> =>
    ipcRenderer.invoke('paste:fragment', id),
  pasteNext: (): Promise<unknown> => ipcRenderer.invoke('paste:next'),
  startBurst: (): Promise<void> => ipcRenderer.invoke('paste:start-burst'),
  stopBurst: (): Promise<void> => ipcRenderer.invoke('paste:stop-burst'),
  resetConsumed: (): Promise<void> => ipcRenderer.invoke('paste:reset-consumed'),
  clearConsumed: (): Promise<void> => ipcRenderer.invoke('paste:clear-consumed'),
  setCycleCursor: (id: string): Promise<void> => ipcRenderer.invoke('paste:set-cycle-cursor', id),

  // ---- 设置 / 历史 / 权限 ----
  getSettings: (): Promise<UserSettings> => ipcRenderer.invoke('settings:get'),
  setSettings: (partial: Partial<UserSettings>): Promise<UserSettings> => ipcRenderer.invoke('settings:set', partial),
  listHistory: (): Promise<SynthRecord[]> => ipcRenderer.invoke('history:list'),
  setCollectMode: (on: boolean): Promise<void> => ipcRenderer.invoke('mode:collect', on),
  accessStatus: (): Promise<boolean> => ipcRenderer.invoke('access:status'),
  accessRequest: (): Promise<boolean> => ipcRenderer.invoke('access:request'),

  // ---- AI 合成 & 连通性探测 ----
  runSynth: (req: SynthRequest): Promise<SynthResult> => ipcRenderer.invoke('synth:request', req),
  synth: (req: SynthRequest): Promise<SynthResult> => ipcRenderer.invoke('synth:request', req),
  testLlmConnection: (cfg: Partial<UserSettings>): Promise<{ ok: boolean; latencyMs?: number; error?: string }> =>
    ipcRenderer.invoke('llm:test-connection', cfg),
  onSynthChunk: (cb: (chunk: string) => void): (() => void) => {
    const h = (_e: Electron.IpcRendererEvent, c: string) => cb(c);
    ipcRenderer.on('synth:chunk', h);
    return () => ipcRenderer.removeListener('synth:chunk', h);
  },

  // ---- 3x 离屏导出 & 双格式安全剪贴板 ----
  exportCardPng: (
    card: CardDocument,
    theme: ThemeName,
    frags: Fragment[],
    watermark?: boolean,
  ): Promise<{ ok: boolean; filePath: string }> =>
    ipcRenderer.invoke('export:png', card, theme, frags, watermark),
  exportPng: (
    card: CardDocument,
    theme: ThemeName,
    fragments: Fragment[],
    watermark?: boolean,
  ): Promise<{ ok: boolean; filePath: string }> =>
    ipcRenderer.invoke('export:png', card, theme, fragments, watermark),
  copyRichClipboard: (html: string, plain: string): Promise<void> =>
    ipcRenderer.invoke('clipboard:copy-rich', html, plain),
  onExportRender: (
    cb: (data: { card: CardDocument; theme: ThemeName; fragments: Fragment[]; showWatermark?: boolean }) => void,
  ): (() => void) => {
    const h = (
      _e: Electron.IpcRendererEvent,
      d: { card: CardDocument; theme: ThemeName; fragments: Fragment[]; showWatermark?: boolean },
    ) => cb(d);
    ipcRenderer.on('export:render', h);
    return () => ipcRenderer.removeListener('export:render', h);
  },
  exportReady: (height: number): void => ipcRenderer.send('export:ready', height),

  // ---- 区域截图 ----
  snipDone: (rect: { x: number; y: number; w: number; h: number }): void => ipcRenderer.send('snip:done', rect),
  snipCancel: (): void => ipcRenderer.send('snip:cancel'),

  // ---- 窗口与外链 ----
  openStudio: (): Promise<void> => ipcRenderer.invoke('studio:open'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url),
  windowControl: (op: 'min' | 'max' | 'close' | 'quit'): Promise<void> => ipcRenderer.invoke('window:control', op),
};

export type SnapweaveApi = typeof api;
contextBridge.exposeInMainWorld('snapweave', api);
