import { systemPreferences, shell } from 'electron';
import { execFile } from 'node:child_process';
import type { SourceContext } from '../../src/types/schema';

const BROWSERS = /safari|chrome|arc|edge|firefox|brave|vivaldi|opera|orion/i;
const TIMEOUT = 150;

/**
 * 吞入瞬间采样前台应用名 / 窗口标题 / 浏览器 URL。
 * 全部失败静默降级为 null —— 绝不允许抛错打断收集闭环。
 */
export async function captureSourceContext(): Promise<SourceContext> {
  const base: SourceContext = { appName: null, windowTitle: null, url: null, capturedAt: Date.now() };
  try {
    if (process.platform === 'darwin') {
      const info = await macFrontApp();
      Object.assign(base, info);
      if (info.appName && BROWSERS.test(info.appName)) {
        base.url = await macBrowserUrl(info.appName);
      }
    } else if (process.platform === 'win32') {
      const info = await winFrontWindow();
      Object.assign(base, info);
    }
  } catch {
    /* 降级：保留 null 字段 */
  }
  return base;
}

/** 是否已获 macOS 辅助功能权限（用于设置页提示） */
export function accessibilityGranted(): boolean {
  if (process.platform !== 'darwin') return true;
  return systemPreferences.isTrustedAccessibilityClient(false);
}

export function promptAccessibility() {
  if (process.platform !== 'darwin') return;
  // 1) 弹系统授权框（把本应用注册进 TCC 辅助功能列表）
  systemPreferences.isTrustedAccessibilityClient(true);
  // 2) 直达权限设置页（系统会解析到当前版本对应的正确面板，不受改名/挪位影响）
  shell.openExternal(
    'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  );
}

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: TIMEOUT }, (err, stdout) => (err ? reject(err) : resolve(stdout.trim())));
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
  const out = await run('/usr/bin/osascript', ['-e', script]);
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
  };
  const script = scripts[appName];
  if (!script) return null;
  try {
    const url = await run('/usr/bin/osascript', ['-e', script]);
    return url || null;
  } catch {
    return null;
  }
}

async function winFrontWindow(): Promise<{ appName: string | null; windowTitle: string | null }> {
  // MVP：用 PowerShell 单次查询（150ms 超时内完成）。后续换 UIA/原生模块提速。
  const ps = `Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;using System.Diagnostics;
public class FG{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);}
"@;$h=[FG]::GetForegroundWindow();$sb=New-Object Text.StringBuilder 512;[void][FG]::GetWindowText($h,$sb,512);$pid=0;[void][FG]::GetWindowThreadProcessId($h,[ref]$pid);$p=Get-Process -Id $pid;Write-Output ($p.ProcessName+"\`n"+$sb.ToString())`;
  const out = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps]);
  const [appName, windowTitle] = out.split('\n');
  return { appName: appName || null, windowTitle: windowTitle || null };
}
