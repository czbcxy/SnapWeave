import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import type { Fragment, FragmentKind } from '../../src/types/schema';

export const CAPSULE_WIN_W = 320;
export const CAPSULE_WIN_H = 560;
const WATCHDOG_MS = 250;
const LEAVE_MARGIN_PX = 20;

export interface CapsuleToastPayload {
  id?: string;
  kind: FragmentKind | 'info';
  text: string;
  imagePath?: string;
  appName?: string | null;
  domain?: string | null;
  count?: number;
}

let win: BrowserWindow | null = null;
let watchdogTimer: NodeJS.Timeout | null = null;
let ignoreMouse = true;
let capsulePinned = false;

function rendererUrl(page: string): string {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

function getFixedDockPosition(): { x: number; y: number } {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const wa = display.workArea;
  return {
    x: wa.x + wa.width - CAPSULE_WIN_W,
    y: wa.y + Math.round((wa.height - CAPSULE_WIN_H) / 2),
  };
}

function repositionIfNeeded(): void {
  if (!win || win.isDestroyed()) return;
  const { x, y } = getFixedDockPosition();
  win.setPosition(x, y, false);
}

export function createCapsuleWindow(): BrowserWindow {
  const { x, y } = getFixedDockPosition();

  win = new BrowserWindow({
    x,
    y,
    width: CAPSULE_WIN_W,
    height: CAPSULE_WIN_H,
    frame: false,
    transparent: true,
    hasShadow: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    resizable: false,
    type: process.platform === 'darwin' ? 'panel' : 'toolbar',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });

  const url = rendererUrl('capsule');
  if (url.startsWith('http')) void win.loadURL(url);
  else void win.loadFile(url);

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(true, 'screen-saver');
  } else {
    win.setAlwaysOnTop(true, 'screen-saver');
  }

  setCapsuleMouseIgnore(true);

  const onDisplayChanged = () => repositionIfNeeded();
  screen.on('display-metrics-changed', onDisplayChanged);
  screen.on('display-added', onDisplayChanged);
  screen.on('display-removed', onDisplayChanged);

  watchdogTimer = setInterval(() => {
    if (capsulePinned || ignoreMouse || !win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const outsideWithMargin =
      p.x < b.x - LEAVE_MARGIN_PX ||
      p.x > b.x + b.width + LEAVE_MARGIN_PX ||
      p.y < b.y - LEAVE_MARGIN_PX ||
      p.y > b.y + b.height + LEAVE_MARGIN_PX;

    if (outsideWithMargin) {
      setCapsuleMouseIgnore(true);
      win.webContents.send('capsule:state', 'idle');
    }
  }, WATCHDOG_MS);

  win.on('closed', () => {
    if (watchdogTimer) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
    screen.removeListener('display-metrics-changed', onDisplayChanged);
    screen.removeListener('display-added', onDisplayChanged);
    screen.removeListener('display-removed', onDisplayChanged);
    win = null;
  });

  return win;
}

export function setCapsuleMouseIgnore(ignore: boolean): void {
  ignoreMouse = ignore;
  if (!win || win.isDestroyed()) return;
  if (ignore) {
    win.setIgnoreMouseEvents(true, { forward: true });
  } else {
    win.setIgnoreMouseEvents(false);
  }
}

export function getCapsuleWindow(): BrowserWindow | null {
  return win;
}

function toToastPayload(
  input?: Fragment | CapsuleToastPayload,
  count?: number,
): CapsuleToastPayload | null {
  if (!input) return null;
  if ('source' in input) {
    return {
      id: input.id,
      kind: input.kind,
      text: input.text,
      imagePath: input.imagePath,
      appName: input.source.appName,
      domain: input.source.domain,
      ...(typeof count === 'number' ? { count } : {}),
    };
  }
  return {
    ...input,
    ...(typeof count === 'number' && input.count === undefined ? { count } : {}),
  };
}

/** 吞入反馈：向渲染层发送 capsule:toast (1.4s 吐司预览) 并保持向后兼容 capsule:state */
export function flashCapsule(fragmentSummary?: Fragment | CapsuleToastPayload, count?: number): void {
  if (!win || win.isDestroyed()) return;
  const payload = toToastPayload(fragmentSummary, count);
  win.webContents.send('capsule:toast', payload);
  win.webContents.send('capsule:state', 'flash');
}

export function setCapsulePinned(pinned: boolean): void {
  capsulePinned = pinned;
  if (pinned) {
    setCapsuleMouseIgnore(false);
  } else {
    repositionIfNeeded();
  }
}

export function moveCapsuleBy(dx: number, dy: number): void {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  const display = screen.getDisplayMatching(b);
  const wa = display.workArea;
  const nextX = Math.min(Math.max(Math.round(b.x + dx), wa.x), wa.x + wa.width - b.width);
  const nextY = Math.min(Math.max(Math.round(b.y + dy), wa.y), wa.y + wa.height - b.height);
  win.setPosition(nextX, nextY, false);
}

export function capsuleExitPeek(): void {
  capsulePinned = false;
  repositionIfNeeded();
  setCapsuleMouseIgnore(true);
  if (!win || win.isDestroyed()) return;
  win.webContents.send('capsule:state', 'idle');
}
