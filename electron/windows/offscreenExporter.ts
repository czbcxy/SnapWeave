import { BrowserWindow, clipboard, ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import type { CardDocument, Fragment, ThemeName } from '../../src/types/schema';
import { exportsDir } from '../storage/localStore';

const LOGICAL_WIDTH = 720;
const SCALE = 3;

let win: BrowserWindow | null = null;
let exportQueue: Promise<unknown> = Promise.resolve();

function rendererUrl(page: string): string {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

function ensureWindow(): BrowserWindow {
  if (win && !win.isDestroyed()) return win;
  win = new BrowserWindow({
    width: LOGICAL_WIDTH,
    height: 1200,
    show: false,
    frame: false,
    webPreferences: {
      offscreen: true,
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });
  const url = rendererUrl('export');
  if (url.startsWith('http')) void win.loadURL(url);
  else void win.loadFile(url);

  win.on('closed', () => {
    win = null;
  });
  return win;
}

async function waitForReadyHeight(
  w: BrowserWindow,
  payload: { card: CardDocument; theme: ThemeName; fragments: Fragment[]; showWatermark: boolean },
): Promise<number> {
  return new Promise<number>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      ipcMain.removeListener('export:ready', onReady);
      resolve(1200);
    }, 8000);

    const onReady = (_e: Electron.IpcMainEvent, h: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(typeof h === 'number' && Number.isFinite(h) ? h : 1200);
    };

    ipcMain.once('export:ready', onReady);
    w.webContents.send('export:render', payload);
  });
}

/**
 * 真 3x (2160px) 离屏超清导出：
 * 先在 zoomFactor=1、720px 宽测量逻辑高度 -> 同时放大物理尺寸 (×3) 与 zoomFactor (×3) 保持 CSS 视口恒为 720px ->
 * 等待 80ms 合成刷新 -> capturePage -> 存盘并在 suppress(900) 后写入系统剪贴板。
 */
export function exportPng(
  card: CardDocument,
  theme: ThemeName,
  fragments: Fragment[],
  showWatermark = true,
  onBeforeClipboardWrite?: () => void,
): Promise<string> {
  const run = async (): Promise<string> => {
    const w = ensureWindow();
    if (w.webContents.isLoading()) {
      await new Promise<void>((r) => w.webContents.once('did-finish-load', () => r()));
    }

    w.webContents.setZoomFactor(1);
    w.setContentSize(LOGICAL_WIDTH, 1200);

    const logicalHeight = await waitForReadyHeight(w, {
      card,
      theme,
      fragments,
      showWatermark,
    });

    // 确保字体与全部 weave-asset:// 图片加载完毕
    await w.webContents.executeJavaScript(`
      Promise.all([
        document.fonts.ready,
        ...Array.from(document.images).map(img =>
          img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })
        )
      ]).then(() => 1)
    `);

    const clampedHeight = Math.min(Math.max(Math.ceil(logicalHeight), 240), 4800);

    // 核心修正：同时放大物理窗口尺寸 (×3) 与 ZoomFactor (×3)，保证 CSS 逻辑视口恒等于 720px
    w.setContentSize(LOGICAL_WIDTH * SCALE, clampedHeight * SCALE);
    w.webContents.setZoomFactor(SCALE);

    await new Promise((r) => setTimeout(r, 80));

    const image = await w.webContents.capturePage({
      x: 0,
      y: 0,
      width: LOGICAL_WIDTH * SCALE,
      height: clampedHeight * SCALE,
    });

    w.webContents.setZoomFactor(1);

    const file = path.join(exportsDir(), `${Date.now()}-${card.template}.png`);
    fs.writeFileSync(file, image.toPNG());

    onBeforeClipboardWrite?.();
    clipboard.writeImage(image);
    return file;
  };

  const task = exportQueue.then(run, run);
  exportQueue = task.catch(() => {});
  return task;
}
