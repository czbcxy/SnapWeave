import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  shell,
  Tray,
} from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  capsuleExitPeek,
  createCapsuleWindow,
  flashCapsule,
  moveCapsuleBy,
  setCapsuleMouseIgnore,
  setCapsulePinned,
} from './windows/capsuleWindow';
import { getStudio, hideStudio, showStudio } from './windows/studioWindow';
import { exportPng } from './windows/offscreenExporter';
import {
  DoubleCopyWatcher,
  ingestDroppedPayload,
  ingestManualText,
  type DropPayload,
} from './collectors/doubleCopyWatcher';
import { cancelSnip, finishSnip, startSnipSession } from './collectors/screenSnipper';
import { accessibilityGranted, promptAccessibility } from './collectors/activeContext';
import {
  configurePaster,
  emitRuntimeState,
  getOrderedQueue,
  getRuntimeState,
  pasteById,
  pasteNext,
  resetConsumed,
  setCycleCursor,
  startBurst,
  stopBurst,
} from './collectors/paster';
import { basket, fragmentsDir, history, settings } from './storage/localStore';
import { runSynth } from './synth';
import { testConnection } from '../src/services/llmClient';
import { serializeFragmentsPlain } from '../src/services/serializers';
import type {
  CardDocument,
  Fragment,
  PasteMode,
  SynthRequest,
  ThemeName,
  UserSettings,
} from '../src/types/schema';

// 必须在 app.whenReady() 前注册 weave-asset:// 为特权协议
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'weave-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const watcher = new DoubleCopyWatcher();
let tray: Tray | null = null;
let burstEscapeRegistered = false;

function broadcast(channel: string, payload?: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) {
      w.webContents.send(channel, payload);
    }
  }
}

function safeRegisterShortcut(accelerator: string, handler: () => void): void {
  const trimmed = accelerator.trim();
  if (!trimmed) return;
  try {
    globalShortcut.register(trimmed, handler);
  } catch (err) {
    console.warn(`[hotkey] 注册失败 (${trimmed}):`, err);
  }
}

function setBurstEscapeHotkey(active: boolean): void {
  if (active && !burstEscapeRegistered) {
    try {
      burstEscapeRegistered = globalShortcut.register('Escape', () => {
        stopBurst();
      });
    } catch {
      burstEscapeRegistered = false;
    }
  } else if (!active && burstEscapeRegistered) {
    try {
      globalShortcut.unregister('Escape');
    } catch {
      /* 忽略 */
    }
    burstEscapeRegistered = false;
  }
}

function registerHotkeys(): void {
  const { summon, snip, toggleCollect, pasteNext: hkNext, pasteBurst: hkBurst } = settings.get().hotkeys;
  globalShortcut.unregisterAll();
  burstEscapeRegistered = false;

  safeRegisterShortcut(summon, () => {
    const s = getStudio();
    if (s?.isVisible()) hideStudio();
    else showStudio();
  });

  safeRegisterShortcut(snip, () => {
    watcher.suppress(1500);
    void startSnipSession();
  });

  safeRegisterShortcut(toggleCollect, () => {
    const next = !settings.get().collectMode;
    setCollectMode(next);
    flashCapsule({
      kind: 'info',
      text: next ? '连采模式已开启：单次复制自动入队' : '连采模式已关闭：恢复双击复制',
      appName: 'SnapWeave',
      count: basket.list().length,
    });
  });

  safeRegisterShortcut(hkNext, async () => {
    const res = await pasteNext();
    if (res) {
      broadcast('store:sync');
      refreshTray();
    }
  });

  safeRegisterShortcut(hkBurst, () => {
    if (getRuntimeState().burstRunning) {
      stopBurst();
    } else {
      void startBurst().then(() => {
        broadcast('store:sync');
        refreshTray();
      });
    }
  });

  if (getRuntimeState().burstRunning) {
    setBurstEscapeHotkey(true);
  }
}

function setPasteMode(mode: PasteMode): void {
  if (getRuntimeState().burstRunning) {
    stopBurst();
  }
  settings.patch({ pasteMode: mode });
  emitRuntimeState();
  broadcast('store:sync');
  refreshTray();
}

function setCollectMode(on: boolean): void {
  watcher.collectMode = on;
  settings.patch({ collectMode: on });
  emitRuntimeState();
  broadcast('store:sync');
  refreshTray();
}

function applyLoginItem(): void {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: settings.get().launchAtLogin });
}

function refreshTray(): void {
  if (!tray) return;
  const s = settings.get();
  const runtime = getRuntimeState();
  const queueCount = getOrderedQueue().length;

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '打开合成工坊', click: () => showStudio() },
      {
        label: '连采模式（单次复制直接入队）',
        type: 'checkbox',
        checked: s.collectMode,
        click: (item) => setCollectMode(item.checked),
      },
      { label: `暂存篮队列（${queueCount}）`, enabled: false },
      {
        label: '粘贴模式：消耗式（软标记已贴）',
        type: 'radio',
        checked: s.pasteMode === 'consume',
        click: () => setPasteMode('consume'),
      },
      {
        label: '粘贴模式：循环式（游标轮贴不消耗）',
        type: 'radio',
        checked: s.pasteMode === 'cycle',
        click: () => setPasteMode('cycle'),
      },
      {
        label: '停止连发粘贴 (Esc)',
        enabled: runtime.burstRunning,
        click: () => {
          stopBurst();
          refreshTray();
        },
      },
      { type: 'separator' },
      { label: '退出 SnapWeave', click: () => app.quit() },
    ]),
  );
}

function createTray(): void {
  let img = nativeImage.createFromPath(path.join(__dirname, '../build/trayTemplate.png'));
  if (img.isEmpty()) img = nativeImage.createFromPath(path.join(__dirname, '../build/icon.png'));
  tray = new Tray(img);
  tray.setToolTip('SnapWeave 拾片');
  tray.setTitle(' 拾 ');
  (tray as unknown as { setDisplayHighlightMode?: (m: string) => void }).setDisplayHighlightMode?.('always');
  refreshTray();
}

function registerWeaveAssetProtocol(): void {
  protocol.handle('weave-asset', (request) => {
    try {
      const url = new URL(request.url);
      const rawJoined =
        url.hostname === 'fragments'
          ? url.pathname.replace(/^\/+/, '')
          : `${url.hostname}${url.pathname}`.replace(/^\/+/, '');
      const decoded = decodeURIComponent(rawJoined);
      const normalized = path.posix.normalize(decoded);
      const cleanRel = normalized.startsWith('fragments/')
        ? normalized.slice('fragments/'.length)
        : normalized;

      if (!cleanRel || cleanRel.includes('..') || path.isAbsolute(cleanRel)) {
        return new Response('Forbidden', { status: 403 });
      }

      const baseDir = path.resolve(fragmentsDir());
      const targetPath = path.resolve(baseDir, cleanRel);
      if (!targetPath.startsWith(baseDir + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }

      return net.fetch(pathToFileURL(targetPath).toString());
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
  });
}

function ingestAndBroadcast(frag: Fragment): void {
  const activeList = basket.add(frag);
  broadcast('collector:fragment-added', frag);
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
  flashCapsule(frag, activeList.length);
}

app.whenReady().then(() => {
  registerWeaveAssetProtocol();

  if (process.platform === 'darwin') app.dock?.hide();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [{ label: '退出 SnapWeave', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }],
      },
      { role: 'editMenu' },
    ]),
  );

  configurePaster({
    suppress: (ms = 900) => watcher.suppress(ms),
    onRuntimeChange: (state) => {
      broadcast('runtime:state', state);
      refreshTray();
    },
    onBurstActiveChange: (active) => {
      setBurstEscapeHotkey(active);
      refreshTray();
    },
  });

  createCapsuleWindow();
  createTray();

  watcher.collectMode = settings.get().collectMode;
  applyLoginItem();
  if (process.platform === 'darwin' && !accessibilityGranted()) {
    promptAccessibility();
  }

  watcher.start();
  registerHotkeys();

  watcher.on('fragment', (frag: Fragment) => {
    ingestAndBroadcast(frag);
  });
});

// ---- IPC 通信层（严格对齐 03-DATA-AND-PROMPTS.md §2） ----

ipcMain.on('capsule:mouse-ignore', (_e, ignore: boolean) => {
  setCapsuleMouseIgnore(Boolean(ignore));
});

ipcMain.on('capsule:set-pinned', (_e, pinned: boolean) => {
  setCapsulePinned(Boolean(pinned));
});

ipcMain.on('capsule:move-by', (_e, dx: number, dy: number) => {
  moveCapsuleBy(Number(dx) || 0, Number(dy) || 0);
});

ipcMain.handle('capsule:exit-peek', () => capsuleExitPeek());

ipcMain.handle('studio:open', () => {
  capsuleExitPeek();
  showStudio();
});

ipcMain.handle('basket:list', () => basket.list());

ipcMain.handle('basket:add-manual', (_e, text: string) => {
  const frag = ingestManualText(text);
  if (!frag) throw new Error('请输入有效的碎片文本');
  ingestAndBroadcast(frag);
  return frag;
});

ipcMain.handle('basket:drop', async (_e, payload: DropPayload) => {
  const frag = await ingestDroppedPayload(payload);
  if (frag) ingestAndBroadcast(frag);
  return frag;
});

ipcMain.handle('basket:update', (_e, id: string, patch: Partial<Fragment>) => {
  const updated = basket.update(id, patch);
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
  return updated;
});

ipcMain.handle('basket:reorder', (_e, orderedIds: string[]) => {
  const next = basket.reorder(orderedIds);
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
  return next;
});

ipcMain.handle('basket:remove', (_e, id: string) => {
  basket.remove(id);
  broadcast('collector:fragment-removed', id);
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
});

ipcMain.handle('basket:clear', () => {
  const archivedIds = basket.clearActive();
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
  return { archivedIds };
});

ipcMain.handle('basket:undo-clear', (_e, ids: string[]) => {
  basket.undoClear(ids);
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
});

ipcMain.handle('basket:copy-merged', (_e, ids: string[]) => {
  const active = getOrderedQueue();
  const selected =
    Array.isArray(ids) && ids.length > 0
      ? ids.map((id) => active.find((f) => f.id === id)).filter((f): f is Fragment => !!f)
      : active;
  const merged = serializeFragmentsPlain(selected, true);
  watcher.suppress(900);
  clipboard.writeText(merged);
});

ipcMain.handle('paste:by-id', async (_e, id: string, copyOnly = false) => {
  const res = await pasteById(id, copyOnly);
  if (!copyOnly && res.ok && res.keystrokeSimulated) {
    broadcast('store:sync');
    refreshTray();
  }
  return res;
});

ipcMain.handle('paste:fragment', async (_e, id: string) => {
  const res = await pasteById(id, false);
  if (res.ok && res.keystrokeSimulated) {
    broadcast('store:sync');
    refreshTray();
  }
  return { ok: res.ok, keystroke: res.keystrokeSimulated, keystrokeSimulated: res.keystrokeSimulated };
});

ipcMain.handle('paste:next', async () => {
  const res = await pasteNext();
  broadcast('store:sync');
  refreshTray();
  return res;
});

ipcMain.handle('paste:start-burst', () => {
  void startBurst().then(() => {
    broadcast('store:sync');
    refreshTray();
  });
});

ipcMain.handle('paste:stop-burst', () => {
  stopBurst();
  refreshTray();
});

ipcMain.handle('paste:reset-consumed', () => {
  resetConsumed();
  broadcast('store:sync');
  refreshTray();
});

ipcMain.handle('paste:clear-consumed', () => {
  basket.clearConsumed();
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
});

ipcMain.handle('paste:set-cycle-cursor', (_e, id: string) => {
  setCycleCursor(id);
});

ipcMain.handle('runtime:get', () => getRuntimeState());

ipcMain.handle('access:status', () => accessibilityGranted());
ipcMain.handle('access:request', () => {
  promptAccessibility();
  return true;
});

ipcMain.handle('settings:get', () => settings.get());
ipcMain.handle('settings:set', (_e, partial: Partial<UserSettings>) => {
  const next = settings.patch(partial);
  if ('launchAtLogin' in partial) applyLoginItem();
  if (partial.hotkeys) registerHotkeys();
  if ('collectMode' in partial) watcher.collectMode = next.collectMode;
  broadcast('store:sync');
  emitRuntimeState();
  refreshTray();
  return next;
});

ipcMain.handle('history:list', () => history.list());
ipcMain.handle('mode:collect', (_e, on: boolean) => setCollectMode(Boolean(on)));

ipcMain.handle('synth:request', (e, req: SynthRequest) => runSynth(e.sender, req));
ipcMain.handle('llm:test-connection', (_e, cfg: Partial<UserSettings>) => testConnection(cfg));

ipcMain.handle(
  'export:png',
  async (_e, card: CardDocument, theme: ThemeName, fragments: Fragment[], watermark?: boolean) => {
    const showWatermark = typeof watermark === 'boolean' ? watermark : settings.get().showWatermark;
    const filePath = await exportPng(card, theme, fragments ?? [], showWatermark, () => {
      watcher.suppress(900);
    });
    return { ok: true, filePath };
  },
);

ipcMain.handle('clipboard:copy-rich', (_e, html: string, plain: string) => {
  watcher.suppress(900);
  if (html && html.trim().length > 0) {
    clipboard.write({ html, text: plain });
  } else {
    clipboard.writeText(plain);
  }
});

ipcMain.on('snip:done', async (_e, rect: { x: number; y: number; w: number; h: number }) => {
  watcher.suppress(900);
  const frag = await finishSnip(rect);
  if (frag) {
    ingestAndBroadcast(frag);
  }
});

ipcMain.on('snip:cancel', () => cancelSnip());

ipcMain.handle('shell:open-external', (_e, url: string) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
    return shell.openExternal(url.trim());
  }
  return undefined;
});

ipcMain.handle('window:control', (e, op: 'min' | 'max' | 'close' | 'quit') => {
  if (op === 'quit') {
    app.quit();
    return;
  }
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || w.isDestroyed()) return;
  if (op === 'min') w.minimize();
  else if (op === 'max') w.isMaximized() ? w.unmaximize() : w.maximize();
  else if (op === 'close') w.hide();
});

app.on('will-quit', () => {
  stopBurst();
  watcher.stop();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  /* 常驻工具：不退出 */
});
