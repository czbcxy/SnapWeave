import { BrowserWindow, clipboard, ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

import type { CardDocument, Fragment, ThemeName } from '../../src/types/schema';
import { exportsDir } from '../storage/localStore';

let win: BrowserWindow | null = null;

function rendererUrl(page: string) {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

function ensureWindow() {
  if (win && !win.isDestroyed()) return win;
  win = new BrowserWindow({
    width: 720,
    height: 1000,
    show: false,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });
  const url = rendererUrl('export');
  if (url.startsWith('http')) win.loadURL(url);
  else win.loadFile(url);
  return win;
}

/**
 * 3x 超采样导出：隐藏窗渲染纯卡片 → zoomFactor=3 → capturePage → 剪贴板 + 归档。
 * 禁止 html2canvas（字体/emoji 失真）。
 */
export async function exportPng(
  card: CardDocument,
  theme: ThemeName,
  fragments: Fragment[],
): Promise<string> {
  const w = ensureWindow();
  if (w.webContents.isLoading()) {
    await new Promise<void>((r) => w.webContents.once('did-finish-load', () => r()));
  }
  const height = await new Promise<number>((resolve) => {
    ipcMain.once('export:ready', (_e, h: number) => resolve(typeof h === 'number' ? h : 1000));
    w.webContents.send('export:render', { card, theme, fragments });
  });
  w.setContentSize(720, Math.min(Math.max(Math.round(height), 200), 4000));

  await w.webContents.executeJavaScript('document.fonts.ready.then(() => 1)');
  w.webContents.setZoomFactor(3);
  const img = await w.webContents.capturePage();
  w.webContents.setZoomFactor(1);

  const file = path.join(exportsDir(), `${Date.now()}-${card.template}.png`);
  fs.writeFileSync(file, img.toPNG());
  clipboard.writeImage(img);
  return file;
}
