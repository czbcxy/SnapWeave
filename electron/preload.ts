import { contextBridge, ipcRenderer } from 'electron';

const api = {
  // 暂存篮
  listBasket: () => ipcRenderer.invoke('basket:list'),
  removeFragment: (id: string) => ipcRenderer.invoke('basket:remove', id),
  // 碎片事件（吞入广播）
  onFragmentAdded: (cb: (f: unknown) => void) => {
    const h = (_e: Electron.IpcRendererEvent, f: unknown) => cb(f);
    ipcRenderer.on('collector:fragment-added', h);
    return () => ipcRenderer.removeListener('collector:fragment-added', h);
  },
  onFragmentRemoved: (cb: (id: string) => void) => {
    const h = (_e: Electron.IpcRendererEvent, id: string) => cb(id);
    ipcRenderer.on('collector:fragment-removed', h);
    return () => ipcRenderer.removeListener('collector:fragment-removed', h);
  },
  onStoreSync: (cb: () => void) => {
    const h = () => cb();
    ipcRenderer.on('store:sync', h);
    return () => ipcRenderer.removeListener('store:sync', h);
  },
  // 胶囊
  onCapsuleState: (cb: (s: 'idle' | 'flash' | 'peek') => void) => {
    const h = (_e: Electron.IpcRendererEvent, s: 'idle' | 'flash' | 'peek') => cb(s);
    ipcRenderer.on('capsule:state', h);
    return () => ipcRenderer.removeListener('capsule:state', h);
  },
  openStudio: () => ipcRenderer.invoke('studio:open'),
  pasteFragment: (id: string) => ipcRenderer.invoke('paste:fragment', id),
  accessStatus: () => ipcRenderer.invoke('access:status'),
  accessRequest: () => ipcRenderer.invoke('access:request'),
  exitPeek: () => ipcRenderer.invoke('capsule:exit-peek'),
  // 设置
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (partial: unknown) => ipcRenderer.invoke('settings:set', partial),
  listHistory: () => ipcRenderer.invoke('history:list'),
  setCollectMode: (on: boolean) => ipcRenderer.invoke('mode:collect', on),
  // 合成（M2）
  synth: (req: unknown) => ipcRenderer.invoke('synth:request', req),
  onSynthChunk: (cb: (chunk: string) => void) => {
    const h = (_e: Electron.IpcRendererEvent, c: string) => cb(c);
    ipcRenderer.on('synth:stream-chunk', h);
    return () => ipcRenderer.removeListener('synth:stream-chunk', h);
  },
  // 导出
  exportPng: (card: unknown, theme: string, fragments: unknown[]) =>
    ipcRenderer.invoke('export:png', card, theme, fragments),
  onExportRender: (cb: (data: unknown) => void) => {
    const h = (_e: Electron.IpcRendererEvent, d: unknown) => cb(d);
    ipcRenderer.on('export:render', h);
    return () => ipcRenderer.removeListener('export:render', h);
  },
  exportReady: (height: number) => ipcRenderer.send('export:ready', height),
  // 区域截图
  snipDone: (rect: { x: number; y: number; w: number; h: number }) =>
    ipcRenderer.send('snip:done', rect),
  snipCancel: () => ipcRenderer.send('snip:cancel'),
  // 外部链接
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),
  // 窗口控制（自定义标题栏）
  windowControl: (op: 'min' | 'max' | 'close') => ipcRenderer.invoke('window:control', op),
};

export type SnapweaveApi = typeof api;
contextBridge.exposeInMainWorld('snapweave', api);
