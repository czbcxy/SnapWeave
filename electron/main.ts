import { app, BrowserWindow, globalShortcut, ipcMain, Menu, shell, Tray } from 'electron';
import path from 'node:path';

import { createCapsuleWindow, capsuleExitPeek, flashCapsule } from './windows/capsuleWindow';
import { showStudio, hideStudio, getStudio } from './windows/studioWindow';
import { DoubleCopyWatcher } from './collectors/doubleCopyWatcher';
import { startSnipSession, finishSnip, cancelSnip } from './collectors/screenSnipper';
import { accessibilityGranted, promptAccessibility } from './collectors/activeContext';
import { pasteNext, pasteAll, queueLength, startCycle, stopCycle, isCycleRunning, pasteFragmentById } from './collectors/paster';
import { basket, history, settings } from './storage/localStore';
import { exportPng } from './windows/offscreenExporter';
import { runSynth } from './synth';
import type { CardDocument, Fragment, SynthRequest, ThemeName } from '../src/types/schema';

const watcher = new DoubleCopyWatcher();
let tray: Tray | null = null;

function broadcast(channel: string, payload?: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

function registerHotkeys() {
  const { summon, snip, pasteNext: hkNext, pasteAll: hkAll, toggleCollect } = settings.get().hotkeys;
  globalShortcut.unregisterAll();
  globalShortcut.register(summon, () => {
    const s = getStudio();
    if (s?.isVisible()) hideStudio();
    else showStudio();
  });
  globalShortcut.register(snip, () => {
    watcher.suppress(1500);
    startSnipSession(); // 弹出区域选区，完成后经 snip:done 入队
  });
  globalShortcut.register(toggleCollect, () => {
    setCollectMode(!settings.get().collectMode);
    flashCapsule();
  });
  const suppress = () => watcher.suppress(800);
  globalShortcut.register(hkNext, async () => {
    const mode = settings.get().pasteMode;
    const r = await pasteNext(suppress, mode);
    if (r) {
      if (mode === 'consume') broadcast('collector:fragment-removed', r.pasted.id);
      flashCapsule();
      refreshTray();
    }
  });
  globalShortcut.register(hkAll, async () => {
    if (settings.get().pasteMode === 'cycle') {
      // 循环连发：按一次启动，再按一次停止
      if (isCycleRunning()) {
        const n = stopCycle();
        console.log(`[paster] 循环粘贴结束，共 ${n} 次`);
      } else {
        startCycle(suppress, () => flashCapsule());
      }
      refreshTray();
      return;
    }
    const done = await pasteAll(suppress, () => flashCapsule());
    broadcast('store:sync');
    refreshTray();
    return done;
  });
}

function setPasteMode(mode: 'consume' | 'cycle') {
  if (mode === 'consume' && isCycleRunning()) stopCycle();
  settings.patch({ pasteMode: mode });
  refreshTray();
}

function setCollectMode(on: boolean) {
  watcher.collectAll = on;
  settings.patch({ collectMode: on });
  refreshTray();
  broadcast('store:sync');
}

function applyLoginItem() {
  // dev 下未签名二进制无法注册登录项，静默跳过
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: settings.get().launchAtLogin });
}

function refreshTray() {
  if (!tray) return;
  const s = settings.get();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开工坊', click: () => showStudio() },
      {
        label: `采集模式（每次复制都入队）`,
        type: 'checkbox',
        checked: s.collectMode,
        click: (item) => setCollectMode(item.checked),
      },
      { label: `暂存篮/粘贴队列（${queueLength()}）`, enabled: false },
      {
        label: `粘贴：消耗式（贴完队列清空）`,
        type: 'radio',
        checked: s.pasteMode === 'consume',
        click: () => setPasteMode('consume'),
      },
      {
        label: `粘贴：循环式（队列轮贴不消耗）`,
        type: 'radio',
        checked: s.pasteMode === 'cycle',
        click: () => setPasteMode('cycle'),
      },
      {
        label: '⏹ 停止循环连发',
        enabled: isCycleRunning(),
        click: () => {
          stopCycle();
          refreshTray();
        },
      },
      { type: 'separator' },
      { label: '退出', click: () => app.quit() },
    ]),
  );
}

function createTray() {
  // 占位图标：16x16 透明模板图（正式图标在 M4 交付）
  tray = new Tray(path.join(__dirname, '../build/trayTemplate.png'));
  tray.setToolTip('SnapWeave 拾片');
  refreshTray();
}

app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock?.hide();
  createCapsuleWindow();
  createTray();
  watcher.collectAll = settings.get().collectMode;
  applyLoginItem();
  // 每次启动检查辅助功能权限：未授权直接跳授权页（粘贴模拟/来源捕获都依赖它）
  if (process.platform === 'darwin' && !accessibilityGranted()) promptAccessibility();
  watcher.start();
  registerHotkeys();

  watcher.on('fragment', (frag) => {
    basket.add(frag);
    broadcast('collector:fragment-added', frag);
    flashCapsule();
  });
});

// ---- IPC ----
ipcMain.handle('basket:list', () => basket.list());
ipcMain.handle('basket:remove', (_e, id: string) => basket.remove(id));
ipcMain.handle('studio:open', () => {
  capsuleExitPeek();
  showStudio();
});
ipcMain.handle('capsule:exit-peek', () => capsuleExitPeek());
ipcMain.handle('paste:fragment', async (_e, id: string) => {
  const r = await pasteFragmentById(id, () => watcher.suppress(800));
  if (r.ok) flashCapsule();
  return r; // {ok, keystroke} —— keystroke=false 表示缺辅助功能权限
});
ipcMain.handle('access:status', () => accessibilityGranted());
ipcMain.handle('access:request', () => {
  promptAccessibility();
  return true;
});
ipcMain.handle('settings:get', () => settings.get());
ipcMain.handle('settings:set', (_e, partial: Partial<ReturnType<typeof settings.get>>) => {
  settings.patch(partial);
  if ('launchAtLogin' in partial) applyLoginItem();
  if (partial.hotkeys) registerHotkeys();
  if ('collectMode' in partial) setCollectMode(!!partial.collectMode);
  broadcast('store:sync');
});
ipcMain.handle('history:list', () => history.list());
ipcMain.handle('mode:collect', (_e, on: boolean) => setCollectMode(on));
ipcMain.on('snip:done', async (_e, rect) => {
  watcher.suppress(800);
  const frag = await finishSnip(rect);
  if (frag) {
    basket.add(frag);
    broadcast('collector:fragment-added', frag);
    flashCapsule();
  }
});
ipcMain.on('snip:cancel', () => cancelSnip());
ipcMain.handle('shell:open-external', (_e, url: string) => shell.openExternal(url));
ipcMain.handle('synth:request', (e, req: SynthRequest) => runSynth(e.sender, req));
ipcMain.handle('export:png', (_e, card: CardDocument, theme: ThemeName, fragments: Fragment[]) => {
  watcher.suppress(800);
  return exportPng(card, theme, fragments ?? []);
});
ipcMain.handle('window:control', (_e, op: 'min' | 'max' | 'close') => {
  const w = BrowserWindow.fromWebContents(_e.sender);
  if (op === 'min') w?.minimize();
  if (op === 'max') (w?.isMaximized() ? w.unmaximize() : w?.maximize());
  if (op === 'close') w?.hide();
});

app.on('will-quit', () => {
  watcher.stop();
  globalShortcut.unregisterAll();
});
app.on('window-all-closed', () => {
  /* 常驻工具：不退出 */
});
