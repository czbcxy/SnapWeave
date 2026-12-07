import { BrowserWindow } from 'electron';
import path from 'node:path';



let win: BrowserWindow | null = null;

function rendererUrl(page: string) {
  const dev = process.env['VITE_DEV_SERVER_URL'];
  if (dev) return `${dev}/${page}.html`;
  return path.join(__dirname, `../dist/${page}.html`);
}

export function createStudioWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1180,
    minHeight: 760,
    frame: false,
    show: false,
    backgroundColor: '#F4F1EA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false,
      contextIsolation: true,
    },
  });

  const url = rendererUrl('studio');
  if (url.startsWith('http')) win.loadURL(url);
  else win.loadFile(url);
  win.on('closed', () => (win = null));
  return win;
}

export function showStudio() {
  if (!win || win.isDestroyed()) createStudioWindow();
  win!.show();
  win!.focus();
}

export function hideStudio() {
  win?.hide();
}

export function getStudio() {
  return win;
}
