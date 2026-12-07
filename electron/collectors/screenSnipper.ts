import { BrowserWindow, screen, desktopCapturer, clipboard, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { nanoid } from 'nanoid';
import type { Fragment } from '../../src/types/schema';
import { captureSourceContext } from './activeContext';
import { fragmentsDir } from '../storage/localStore';

let snipWin: BrowserWindow | null = null;
let pendingImage: Electron.NativeImage | null = null;
let pendingScale = 1;

function rendererUrl(page: string) {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

/** 按热键：捕获光标所在屏 → 盖全屏选区窗 */
export async function startSnipSession(): Promise<boolean> {
  if (snipWin) return false;
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const sf = display.scaleFactor;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: display.size.width * sf, height: display.size.height * sf },
  });
  const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  if (!src || src.thumbnail.isEmpty()) return false;
  pendingImage = src.thumbnail;
  pendingScale = sf;

  snipWin = new BrowserWindow({
    ...display.bounds,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });
  if (process.platform === 'darwin') {
    snipWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    snipWin.setAlwaysOnTop(true, 'screen-saver');
  }
  const url = rendererUrl('snip');
  if (url.startsWith('http')) await snipWin.loadURL(url);
  else await snipWin.loadFile(url);
  snipWin.on('closed', () => {
    snipWin = null;
    pendingImage = null;
  });
  return true;
}

/** 选区完成：裁剪（DIP→物理像素）→ 存碎片 */
export async function finishSnip(rect: { x: number; y: number; w: number; h: number }): Promise<Fragment | null> {
  const img = pendingImage;
  closeSnip();
  if (!img) return null;
  const sf = pendingScale;
  const crop = img.crop({
    x: Math.round(rect.x * sf),
    y: Math.round(rect.y * sf),
    width: Math.round(rect.w * sf),
    height: Math.round(rect.h * sf),
  });
  const pngBuffer = crop.toPNG();
  const id = nanoid(10);
  fs.writeFileSync(path.join(fragmentsDir(), `${id}.png`), pngBuffer);
  const source = await captureSourceContext();
  return {
    id,
    kind: 'snip',
    origin: 'snip',
    text: `[截图 ${Math.round(rect.w)}×${Math.round(rect.h)}]`,
    imagePath: `fragments/${id}.png`,
    truncated: false,
    sha1: crypto.createHash('sha1').update(pngBuffer).digest('hex'),
    source,
    collectedAt: Date.now(),
    pinned: false,
    pastedAt: null,
    archived: false,
  };
}

export function cancelSnip() {
  closeSnip();
}

function closeSnip() {
  if (snipWin && !snipWin.isDestroyed()) snipWin.close();
  snipWin = null;
  pendingImage = null;
}

/** 整屏捕获（备用） */
export async function captureScreenFragment(): Promise<Fragment | null> {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const sf = display.scaleFactor;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: display.size.width * sf, height: display.size.height * sf },
  });
  const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  if (!src) return null;
  const img = src.thumbnail;
  if (img.isEmpty()) return null;

  const pngBuffer = img.toPNG();
  const id = nanoid(10);
  fs.writeFileSync(path.join(fragmentsDir(), `${id}.png`), pngBuffer);
  clipboard.writeImage(nativeImage.createFromBuffer(pngBuffer));

  const source = await captureSourceContext();
  return {
    id,
    kind: 'snip',
    origin: 'snip',
    text: `[屏幕截图 ${display.size.width}×${display.size.height}]`,
    imagePath: `fragments/${id}.png`,
    truncated: false,
    sha1: crypto.createHash('sha1').update(pngBuffer).digest('hex'),
    source,
    collectedAt: Date.now(),
    pinned: false,
    pastedAt: null,
    archived: false,
  };
}
