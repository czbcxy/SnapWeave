import { app, clipboard, nativeImage, systemPreferences } from 'electron';
import { execFile } from 'node:child_process';
import path from 'node:path';
import type { BurstSeparator, Fragment, PasteRuntimeState } from '../../src/types/schema';
import { basket, settings } from '../storage/localStore';
import { sendInputKeyCombo } from './win32Native';

const PASTE_BURST_MAX = 200;

export interface PasterHooks {
  suppress: (ms?: number) => void;
  onRuntimeChange?: (state: PasteRuntimeState) => void;
  onBurstActiveChange?: (active: boolean) => void;
}

let hooks: PasterHooks = {
  suppress: () => {},
};

let cycleCursorId: string | null = null;
let burstRunning = false;
let burstAbortFlag = false;
let burstProgress: { current: number; total: number } | null = null;
const sessionPinnedPasted = new Set<string>();

let isPastingMutex = false;
let mutexChain: Promise<void> = Promise.resolve();

export function configurePaster(nextHooks: PasterHooks): void {
  hooks = nextHooks;
}

export function isPastingBusy(): boolean {
  return isPastingMutex;
}

async function runWithPasteMutex<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = mutexChain;
  mutexChain = prev.then(() => gate);
  await prev;
  isPastingMutex = true;
  try {
    return await fn();
  } finally {
    isPastingMutex = false;
    release();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sleepAbortable(ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (!burstAbortFlag && Date.now() < end) {
    await sleep(Math.min(25, end - Date.now()));
  }
}

/** 根据 settings.queueOrder ('fifo' | 'lifo') 返回未归档碎片队列 */
export function getOrderedQueue(): Fragment[] {
  const active = basket.list();
  const order = settings.get().queueOrder;
  return order === 'lifo' ? [...active].reverse() : active;
}

function resolveValidCycleCursor(queue: Fragment[]): string | null {
  if (queue.length === 0) {
    cycleCursorId = null;
    return null;
  }
  if (cycleCursorId && queue.some((f) => f.id === cycleCursorId)) {
    return cycleCursorId;
  }
  cycleCursorId = queue[0].id;
  return cycleCursorId;
}

export function getRuntimeState(): PasteRuntimeState {
  const s = settings.get();
  const queue = getOrderedQueue();
  const validCursor = resolveValidCycleCursor(queue);
  return {
    collectMode: s.collectMode,
    pasteMode: s.pasteMode,
    queueOrder: s.queueOrder,
    burstSeparator: s.burstSeparator,
    cycleCursorId: validCursor,
    burstRunning,
    burstProgress,
  };
}

export function emitRuntimeState(): void {
  hooks.onRuntimeChange?.(getRuntimeState());
}

export function setCycleCursor(id: string): void {
  const queue = getOrderedQueue();
  if (queue.some((f) => f.id === id)) {
    cycleCursorId = id;
  } else {
    resolveValidCycleCursor(queue);
  }
  emitRuntimeState();
}

export function resetConsumed(): void {
  basket.resetConsumed();
  sessionPinnedPasted.clear();
  emitRuntimeState();
}

function writeFragmentToClipboard(
  f: Fragment,
  pasteFormat: 'plain' | 'rich',
  appendNewline = false,
): boolean {
  if ((f.kind === 'image' || f.kind === 'snip') && f.imagePath) {
    const absPath = path.join(app.getPath('userData'), f.imagePath);
    const img = nativeImage.createFromPath(absPath);
    if (!img.isEmpty()) {
      clipboard.writeImage(img);
      return false;
    }
  }
  const withNl = (t: string) => (appendNewline && !t.endsWith('\n') ? `${t}\n` : t);
  if (f.kind === 'file' && f.filePaths?.length) {
    clipboard.writeText(withNl(f.filePaths.join('\n')));
    return appendNewline;
  }
  if (f.kind === 'rich' && f.html && pasteFormat === 'rich') {
    const html = appendNewline ? `${f.html}<br>` : f.html;
    clipboard.write({ text: withNl(f.text), html });
    return appendNewline;
  }
  clipboard.writeText(withNl(f.text));
  return appendNewline;
}

function execShort(file: string, args: string[], timeout = 1500): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    execFile(file, args, { timeout }, (err) => resolve(!err));
  });
}

async function simulateKeyAction(action: 'paste' | 'enter' | 'tab'): Promise<boolean> {
  if (process.platform === 'win32') {
    if (sendInputKeyCombo(action)) return true;
    // 仅当 koffi 不可用时降级 SendKeys
    const sendKeyMap: Record<typeof action, string> = {
      paste: '^v',
      enter: '{ENTER}',
      tab: '{TAB}',
    };
    return execShort(
      'powershell',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${sendKeyMap[action]}')`,
      ],
      1200,
    );
  }

  if (process.platform === 'darwin') {
    if (!systemPreferences.isTrustedAccessibilityClient(false)) {
      return false;
    }
    const scriptMap: Record<typeof action, string> = {
      paste: 'tell application "System Events" to keystroke "v" using command down',
      enter: 'tell application "System Events" to key code 36',
      tab: 'tell application "System Events" to key code 48',
    };
    return execShort('/usr/bin/osascript', ['-e', scriptMap[action]], 1500);
  }

  return false;
}

async function executePasteStep(
  frag: Fragment,
  options: { copyOnly?: boolean; separator?: BurstSeparator } = {},
): Promise<{ ok: boolean; keystrokeSimulated: boolean }> {
  const s = settings.get();
  const sep: BurstSeparator =
    options.separator ??
    (s.burstSeparator === 'enter' || s.burstSeparator === 'tab' ? s.burstSeparator : 'none');

  hooks.suppress(900);
  const embeddedNewline = writeFragmentToClipboard(
    frag,
    s.pasteFormat,
    !options.copyOnly && sep === 'enter',
  );

  if (options.copyOnly) {
    return { ok: true, keystrokeSimulated: false };
  }

  await sleep(35);
  const keystrokeSimulated = await simulateKeyAction('paste');
  await sleep(sep === 'tab' ? 90 : 60);

  if (keystrokeSimulated) {
    if (sep === 'tab') {
      await simulateKeyAction('tab');
      await sleep(40);
    } else if (sep === 'enter' && !embeddedNewline) {
      await simulateKeyAction('enter');
      await sleep(40);
    }
  }

  return { ok: true, keystrokeSimulated };
}

/**
 * 胶囊点击粘贴：
 * - copyOnly=true 时仅写入系统剪贴板，不模拟粘贴按键、不消耗；
 * - 若处于 consume 消耗模式且成功模拟贴入（keystrokeSimulated=true），则自动标记软消耗（pinned 免疫）。
 */
export async function pasteById(
  id: string,
  copyOnly = false,
): Promise<{ ok: boolean; keystrokeSimulated: boolean }> {
  const frag = basket.list().find((f) => f.id === id);
  if (!frag) return { ok: false, keystrokeSimulated: false };

  return runWithPasteMutex(async () => {
    const res = await executePasteStep(frag, { copyOnly });
    if (!copyOnly && res.ok && res.keystrokeSimulated && settings.get().pasteMode === 'consume') {
      basket.markPasted(frag.id);
      emitRuntimeState();
    }
    return res;
  });
}

export interface PasteNextResult {
  ok: boolean;
  fragment: Fragment;
  keystrokeSimulated: boolean;
}

/**
 * 顺序单步贴（Alt+V）：
 * - consume：取第一条未贴碎片，贴出后软消耗（pinned 免疫）
 * - cycle：按 cycleCursorId 贴出并推进到下一条
 */
export async function pasteNext(): Promise<PasteNextResult | null> {
  return runWithPasteMutex(async () => {
    const s = settings.get();
    const queue = getOrderedQueue();
    if (queue.length === 0) {
      cycleCursorId = null;
      emitRuntimeState();
      return null;
    }

    if (s.pasteMode === 'cycle') {
      const validId = resolveValidCycleCursor(queue);
      const curIdx = Math.max(
        0,
        queue.findIndex((f) => f.id === validId),
      );
      const frag = queue[curIdx];
      const nextFrag = queue[(curIdx + 1) % queue.length];
      cycleCursorId = nextFrag.id;

      const stepRes = await executePasteStep(frag);
      emitRuntimeState();
      return { ok: stepRes.ok, fragment: frag, keystrokeSimulated: stepRes.keystrokeSimulated };
    }

    // consume 模式
    const frag = queue.find((f) => f.pastedAt === null && !sessionPinnedPasted.has(f.id));
    if (!frag) {
      return null;
    }

    const stepRes = await executePasteStep(frag);
    if (frag.pinned) {
      sessionPinnedPasted.add(frag.id);
    } else {
      basket.markPasted(frag.id);
    }
    emitRuntimeState();
    return { ok: stepRes.ok, fragment: frag, keystrokeSimulated: stepRes.keystrokeSimulated };
  });
}

function markConsumedInMemoryOrStore(frag: Fragment): void {
  if (frag.pinned) {
    sessionPinnedPasted.add(frag.id);
  } else {
    basket.markPasted(frag.id);
  }
}

async function pasteMergedLines(targets: Fragment[]): Promise<void> {
  const merged = targets.map((f) => f.text.trim()).filter(Boolean).join('\n');
  if (!merged) return;

  await runWithPasteMutex(async () => {
    hooks.suppress(900);
    clipboard.writeText(merged);
    await sleep(35);
    await simulateKeyAction('paste');
    await sleep(60);
  });
}

/**
 * 启动智能连发（Alt+Shift+V）：
 * 支持 enter / tab / none / merge_lines 四种分隔动作。
 * 进入连发时注册临时全局 Esc 急停热键并广播运行态。
 */
export async function startBurst(): Promise<void> {
  if (burstRunning) return;

  const s = settings.get();
  const initialQueue = getOrderedQueue();
  if (initialQueue.length === 0) return;

  if (s.pasteMode === 'consume') {
    const targets = initialQueue.filter((f) => f.pastedAt === null && !sessionPinnedPasted.has(f.id));
    if (targets.length === 0) return;

    const allTextLike = targets.every((f) => f.kind !== 'image' && f.kind !== 'snip');
    if (s.burstSeparator === 'merge_lines' && allTextLike) {
      burstRunning = true;
      burstAbortFlag = false;
      burstProgress = { current: 1, total: 1 };
      hooks.onBurstActiveChange?.(true);
      emitRuntimeState();
      try {
        await pasteMergedLines(targets);
        if (!burstAbortFlag) {
          targets.forEach(markConsumedInMemoryOrStore);
        }
      } finally {
        burstRunning = false;
        burstAbortFlag = false;
        burstProgress = null;
        hooks.onBurstActiveChange?.(false);
        emitRuntimeState();
      }
      return;
    }

    const total = Math.min(targets.length, PASTE_BURST_MAX);
    const sep: BurstSeparator = s.burstSeparator === 'merge_lines' ? 'none' : s.burstSeparator;

    burstRunning = true;
    burstAbortFlag = false;
    burstProgress = { current: 0, total };
    hooks.onBurstActiveChange?.(true);
    emitRuntimeState();

    try {
      for (let i = 0; i < total; i++) {
        if (burstAbortFlag) break;
        const frag = targets[i];
        burstProgress = { current: i + 1, total };
        emitRuntimeState();

        await runWithPasteMutex(async () => {
          if (burstAbortFlag) return;
          await executePasteStep(frag, { separator: sep });
        });

        if (burstAbortFlag) break;
        markConsumedInMemoryOrStore(frag);
        emitRuntimeState();

        if (i < total - 1) {
          const waitMs = Math.max(40, s.burstIntervalMs - 100);
          await sleepAbortable(waitMs);
        }
      }
    } finally {
      burstRunning = false;
      burstAbortFlag = false;
      burstProgress = null;
      hooks.onBurstActiveChange?.(false);
      emitRuntimeState();
    }
    return;
  }

  // cycle 模式连发
  const allTextLike = initialQueue.every((f) => f.kind !== 'image' && f.kind !== 'snip');
  if (s.burstSeparator === 'merge_lines' && allTextLike) {
    burstRunning = true;
    burstAbortFlag = false;
    burstProgress = { current: 1, total: 1 };
    hooks.onBurstActiveChange?.(true);
    emitRuntimeState();
    try {
      await pasteMergedLines(initialQueue);
    } finally {
      burstRunning = false;
      burstAbortFlag = false;
      burstProgress = null;
      hooks.onBurstActiveChange?.(false);
      emitRuntimeState();
    }
    return;
  }

  const sep: BurstSeparator = s.burstSeparator === 'merge_lines' ? 'none' : s.burstSeparator;
  burstRunning = true;
  burstAbortFlag = false;
  let count = 0;
  burstProgress = { current: 0, total: initialQueue.length };
  hooks.onBurstActiveChange?.(true);
  emitRuntimeState();

  try {
    while (!burstAbortFlag && count < PASTE_BURST_MAX) {
      const queue = getOrderedQueue();
      if (queue.length === 0) break;

      const validId = resolveValidCycleCursor(queue);
      const curIdx = Math.max(
        0,
        queue.findIndex((f) => f.id === validId),
      );
      const frag = queue[curIdx];
      cycleCursorId = queue[(curIdx + 1) % queue.length].id;

      count += 1;
      burstProgress = { current: count, total: queue.length };
      emitRuntimeState();

      await runWithPasteMutex(async () => {
        if (burstAbortFlag) return;
        await executePasteStep(frag, { separator: sep });
      });

      if (burstAbortFlag) break;
      const waitMs = Math.max(40, s.burstIntervalMs - 100);
      await sleepAbortable(waitMs);
    }
  } finally {
    burstRunning = false;
    burstAbortFlag = false;
    burstProgress = null;
    hooks.onBurstActiveChange?.(false);
    emitRuntimeState();
  }
}

export function stopBurst(): void {
  if (!burstRunning && !burstAbortFlag) return;
  burstAbortFlag = true;
  burstRunning = false;
  burstProgress = null;
  hooks.onBurstActiveChange?.(false);
  emitRuntimeState();
}
