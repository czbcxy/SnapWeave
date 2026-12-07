import { clipboard, nativeImage } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { Fragment } from '../../src/types/schema';
import { basket } from '../storage/localStore';

const PASTE_ALL_INTERVAL = 350;
const PASTE_ALL_MAX = 200;

/** 队列：暂存篮中未归档碎片，FIFO（先入先出 = 最旧一条） */
export function queueList(): Fragment[] {
  return basket.list().filter((f) => !f.archived).reverse();
}

export function queueLength(): number {
  return queueList().length;
}

/** 模拟 Cmd/Ctrl+V —— 需要辅助功能权限（macOS）。返回是否成功执行 */
async function simulatePasteKeystroke(): Promise<boolean> {
  if (process.platform === 'darwin') {
    return exec('osascript', [
      '-e',
      'tell application "System Events" to keystroke "v" using command down',
    ]);
  }
  if (process.platform === 'win32') {
    return exec('powershell', [
      '-NoProfile', '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait("^v")',
    ]);
  }
  return false;
}

function exec(file: string, args: string[]) {
  return new Promise<boolean>((resolve) => {
    execFile(file, args, { timeout: 2000 }, (err) => resolve(!err));
  });
}

/** 把碎片内容写入系统剪贴板 */
function writeFragmentToClipboard(f: Fragment, suppress: () => void) {
  suppress();
  if ((f.kind === 'image' || f.kind === 'snip') && f.imagePath) {
    const img = nativeImage.createFromPath(path.join(app.getPath('userData'), f.imagePath));
    if (!img.isEmpty()) return clipboard.writeImage(img);
  }
  clipboard.writeText(f.text);
}

/** 循环游标（cycle 模式使用） */
let cycleIndex = 0;

export function resetCycle() {
  cycleIndex = 0;
}

/**
 * 随意贴：把指定碎片写入剪贴板 + 模拟 Cmd+V，**不出队、不动游标**。
 * 配合胶囊窗 focusable:false，点击碎片时目标窗口保持焦点。
 */
export async function pasteFragmentById(
  id: string,
  suppress: () => void,
): Promise<{ ok: boolean; keystroke: boolean }> {
  const frag = basket.list().find((f) => f.id === id && !f.archived);
  if (!frag) return { ok: false, keystroke: false };
  writeFragmentToClipboard(frag, suppress);
  const keystroke = await simulatePasteKeystroke();
  return { ok: true, keystroke };
}

/**
 * 回贴下一条：写剪贴板 → 模拟 Cmd+V → 出队（consume）或游标+1（cycle）。
 * 返回 null 表示队列已空。
 */
export async function pasteNext(
  suppress: () => void,
  mode: 'consume' | 'cycle' = 'consume',
): Promise<{ pasted: Fragment; index: number; remaining: number; total: number } | null> {
  const q = queueList();
  if (!q.length) {
    cycleIndex = 0;
    return null;
  }
  const frag = mode === 'cycle' ? q[cycleIndex % q.length] : q[0];
  writeFragmentToClipboard(frag, suppress);
  const ok = await simulatePasteKeystroke();
  void ok;
  if (mode === 'cycle') {
    cycleIndex = (cycleIndex + 1) % q.length;
    return { pasted: frag, index: cycleIndex, remaining: q.length, total: q.length };
  }
  basket.remove(frag.id);
  return { pasted: frag, index: 0, remaining: queueLength(), total: queueLength() };
}

/** 连发回贴（consume）：每 350ms 一条直到队空；onTick 可更新胶囊计数 */
export async function pasteAll(
  suppress: () => void,
  onTick?: (remaining: number) => void,
): Promise<number> {
  let n = 0;
  while (queueLength() && n < PASTE_ALL_MAX) {
    const r = await pasteNext(suppress, 'consume');
    if (!r) break;
    n++;
    onTick?.(r.remaining);
    await new Promise((res) => setTimeout(res, PASTE_ALL_INTERVAL));
  }
  return n;
}

// ---------- 循环连发（cycle）：按一次启动，再按一次停止 ----------
let cycleTimer: NodeJS.Timeout | null = null;
let cycleCount = 0;

export function isCycleRunning() {
  return cycleTimer !== null;
}

export function stopCycle() {
  if (cycleTimer) clearInterval(cycleTimer);
  cycleTimer = null;
  const n = cycleCount;
  cycleCount = 0;
  cycleIndex = 0;
  return n;
}

/** 启动循环连发：每 350ms 贴队列下一条（轮询游标，永不消耗）。再按一次停止。 */
export function startCycle(suppress: () => void, onTick?: (count: number) => void) {
  if (cycleTimer || !queueLength()) return false;
  cycleIndex = 0;
  cycleCount = 0;
  cycleTimer = setInterval(async () => {
    const r = await pasteNext(suppress, 'cycle');
    if (!r) return stopCycle();
    cycleCount++;
    onTick?.(cycleCount);
  }, PASTE_ALL_INTERVAL);
  return true;
}
