import { BrowserWindow } from 'electron';
import path from 'node:path';

let win: BrowserWindow | null = null;

function rendererUrl(page: string): string {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

export function createStudioWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin';

  win = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    ...(isMac ? { titleBarStyle: 'hiddenInset' as const } : { frame: false }),
    show: false,
    backgroundColor: '#F4F1EA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });

  const url = rendererUrl('studio');
  if (url.startsWith('http')) void win.loadURL(url);
  else void win.loadFile(url);

  win.on('closed', () => {
    win = null;
  });
  return win;
}

export function showStudio(): void {
  if (!win || win.isDestroyed()) createStudioWindow();
  win!.show();
  win!.focus();
}

export function hideStudio(): void {
  win?.hide();
}

export function getStudio(): BrowserWindow | null {
  return win;
}
