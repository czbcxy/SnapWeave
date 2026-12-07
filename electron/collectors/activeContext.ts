import { clipboard, shell, systemPreferences } from 'electron';
import { execFile } from 'node:child_process';
import type { SourceContext } from '../../src/types/schema';
import { extractDomain } from '../../src/types/schema';
import { getForegroundWindowInfo } from './win32Native';

const BROWSERS = /safari|chrome|arc|edge|firefox|brave|vivaldi|opera|orion/i;
const TIMEOUT_MS = 150;

export function extractSourceUrlFromHtml(html?: string | null): string | null {
  if (!html) return null;
  const match = html.match(/SourceURL:(\S+)/i);
  if (!match?.[1]) return null;
  const candidate = match[1].trim();
  return /^https?:\/\//i.test(candidate) ? candidate : null;
}

function readWinCfHtmlSourceUrl(): string | null {
  if (process.platform !== 'win32') return null;
  try {
    const raw = clipboard.readBuffer('HTML Format').toString('utf8');
    return extractSourceUrlFromHtml(raw);
  } catch {
    return null;
  }
}

/**
 * 吞入瞬间采样前台应用名 / 窗口标题 / 浏览器 URL。
 * 全部失败静默降级为 null —— 绝不允许抛错打断收集闭环。
 */
export async function captureSourceContext(clipboardHtml?: string): Promise<SourceContext> {
  const base: SourceContext = {
    appName: null,
    windowTitle: null,
    url: null,
    domain: null,
    capturedAt: Date.now(),
  };

  try {
    // 1. 零权限 0ms：优先从剪贴板 CF_HTML 元数据提取 SourceURL
    base.url = extractSourceUrlFromHtml(clipboardHtml);
    if (!base.url && clipboardHtml !== undefined) {
      base.url = readWinCfHtmlSourceUrl();
    }

    // 2. 毫秒级采集前台窗口信息
    if (process.platform === 'darwin') {
      const info = await macFrontApp();
      base.appName = info.appName;
      base.windowTitle = info.windowTitle;
      if (!base.url && info.appName && BROWSERS.test(info.appName)) {
        base.url = await macBrowserUrl(info.appName);
      }
    } else if (process.platform === 'win32') {
      const nativeInfo = getForegroundWindowInfo();
      if (nativeInfo !== null) {
        base.appName = nativeInfo.appName;
        base.windowTitle = nativeInfo.windowTitle;
      } else {
        // 仅当 koffi 不可用时，降级到短超时非阻塞探测
        const fallback = await winFrontWindowFallback();
        base.appName = fallback.appName;
        base.windowTitle = fallback.windowTitle;
      }
    }
  } catch {
    /* 静默降级 */
  }

  base.domain = extractDomain(base.url);
  return base;
}

/** 是否已获 macOS 辅助功能权限（用于设置页提示） */
export function accessibilityGranted(): boolean {
  if (process.platform !== 'darwin') return true;
  return systemPreferences.isTrustedAccessibilityClient(false);
}

export function promptAccessibility(): void {
  if (process.platform !== 'darwin') return;
  systemPreferences.isTrustedAccessibilityClient(true);
  shell.openExternal(
    'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  );
}

function runCommand(file: string, args: string[], timeout = TIMEOUT_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.trim());
    });
  });
}

async function macFrontApp(): Promise<{ appName: string | null; windowTitle: string | null }> {
  const script = `
tell application "System Events"
  set frontApp to name of first application process whose frontmost is true
  set winTitle to ""
  try
    tell process frontApp to set winTitle to name of front window
  end try
  return frontApp & "\\n" & winTitle
end tell`;
  const out = await runCommand('/usr/bin/osascript', ['-e', script]);
  const [appName, windowTitle] = out.split('\n');
  return { appName: appName || null, windowTitle: windowTitle || null };
}

async function macBrowserUrl(appName: string): Promise<string | null> {
  const scripts: Record<string, string> = {
    'Google Chrome': 'tell application "Google Chrome" to get URL of active tab of front window',
    Safari: 'tell application "Safari" to get URL of front document',
    'Microsoft Edge': 'tell application "Microsoft Edge" to get URL of active tab of front window',
    Arc: 'tell application "Arc" to get URL of active tab of front window',
    'Brave Browser': 'tell application "Brave Browser" to get URL of active tab of front window',
    Opera: 'tell application "Opera" to get URL of active tab of front window',
    Vivaldi: 'tell application "Vivaldi" to get URL of active tab of front window',
    Orion: 'tell application "Orion" to get URL of front document',
  };
  const script = scripts[appName];
  if (!script) return null;
  try {
    const url = await runCommand('/usr/bin/osascript', ['-e', script]);
    return url || null;
  } catch {
    return null;
  }
}

async function winFrontWindowFallback(): Promise<{ appName: string | null; windowTitle: string | null }> {
  const ps =
    '$p=Get-Process | Where-Object {$_.MainWindowHandle -ne 0} | Sort-Object StartTime -Descending | Select-Object -First 1; if($p){Write-Output ($p.ProcessName+"`n"+$p.MainWindowTitle)}';
  try {
    const out = await runCommand('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], TIMEOUT_MS);
    const [appName, windowTitle] = out.split('\n');
    return { appName: appName?.trim() || null, windowTitle: windowTitle?.trim() || null };
  } catch {
    return { appName: null, windowTitle: null };
  }
}
