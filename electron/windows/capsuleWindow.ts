import { BrowserWindow, screen } from 'electron';
import path from 'node:path';



const COLLAPSED_W = 6;
const COLLAPSED_H = 120;
const PEEK_W = 220;
const PEEK_H = 480;
const EDGE = 0;
const HOT_ZONE = 24;
const POLL_MS = 30;

let win: BrowserWindow | null = null;
let hoverTimer: NodeJS.Timeout | null = null;
let peek = false;

function rendererUrl(page: string) {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

function rightEdgeBounds(w: number, h: number) {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const wa = display.workArea; // 已避让刘海/Dock
  return {
    x: wa.x + wa.width - w - EDGE,
    y: wa.y + Math.round((wa.height - h) / 2),
    width: w,
    height: h,
  };
}

export function createCapsuleWindow() {
  win = new BrowserWindow({
    ...rightEdgeBounds(COLLAPSED_W, COLLAPSED_H),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });

  const url = rendererUrl('capsule');
  if (url.startsWith('http')) win.loadURL(url);
  else win.loadFile(url);

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(true, 'screen-saver');
  }
  win.setIgnoreMouseEvents(true, { forward: true });
  win.on('closed', () => (win = null));

  // 光标贴近右缘 → 展开 PEEK；离开 → 恢复穿透并收起
  hoverTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(p);
    const wa = display.workArea;
    const nearEdge = p.x >= wa.x + wa.width - HOT_ZONE && p.x <= wa.x + wa.width;
    const b = win.getBounds();
    const inWindow = p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;

    if (!peek && nearEdge) {
      peek = true;
      win.setBounds(rightEdgeBounds(PEEK_W, PEEK_H));
      win.setIgnoreMouseEvents(false);
      win.webContents.send('capsule:state', 'peek');
    } else if (peek && !inWindow && !nearEdge) {
      peek = false;
      win.setIgnoreMouseEvents(true, { forward: true });
      win.setBounds(rightEdgeBounds(COLLAPSED_W, COLLAPSED_H));
      win.webContents.send('capsule:state', 'idle');
    }
  }, POLL_MS);

  return win;
}

/** 吞入反馈：不弹窗、不抢焦，只通知渲染层播微光 */
export function flashCapsule() {
  win?.webContents.send('capsule:state', 'flash');
}

export function capsuleExitPeek() {
  peek = false;
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setBounds(rightEdgeBounds(COLLAPSED_W, COLLAPSED_H));
  win.webContents.send('capsule:state', 'idle');
}
