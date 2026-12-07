import { clipboard, nativeImage } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline';
import { nanoid } from 'nanoid';
import type { Fragment, FragmentKind, FragmentOrigin, SourceContext } from '../../src/types/schema';
import { extractDomain } from '../../src/types/schema';
import { captureSourceContext, extractSourceUrlFromHtml } from './activeContext';
import { getClipboardSequenceNumber } from './win32Native';
import { fragmentsDir } from '../storage/localStore';

const POLL_MS = 60;
const DOUBLE_COPY_MIN_MS = 120;
const DOUBLE_COPY_MAX_MS = 480;
const COLLECT_DEDUP_MS = 800;
const TEXT_LIMIT = 4000;

const SENSITIVE_FORMATS = new Set([
  'org.nspasteboard.concealedtype',
  'org.nspasteboard.transienttype',
  'clipboard viewer ignore',
]);

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);

export interface DropPayload {
  text?: string;
  html?: string;
  filePaths?: string[];
  imageDataUrl?: string;
}

interface ClipboardSnapshot {
  fp: string;
  text: string;
  html: string;
  imgPng: Buffer | null;
  filePaths: string[] | null;
}

export class DoubleCopyWatcher extends EventEmitter {
  private seqProc: ChildProcess | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private lastWinSeq: number | null = null;
  private lastFallbackFp: string | null = null;

  private lastCopyEventAt = 0;
  private lastCopyFingerprint: string | null = null;
  private lastIngestedAt = 0;
  private lastIngestedFp: string | null = null;

  private suppressUntil = 0;
  private seqRestarts = 0;
  private stopped = false;

  /** 连采模式（Alt+Q）：单次复制直接入队 */
  collectMode = false;

  start(): void {
    this.stopped = false;
    if (process.platform === 'darwin') {
      this.startMacSeqFeed();
    } else if (process.platform === 'win32') {
      const initialSeq = getClipboardSequenceNumber();
      if (initialSeq !== null) {
        this.lastWinSeq = initialSeq;
        this.startWinSeqPolling();
      } else {
        this.startFallbackPolling();
      }
    } else {
      this.startFallbackPolling();
    }
  }

  stop(): void {
    this.stopped = true;
    this.seqProc?.kill();
    this.seqProc = null;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /** 本应用写剪贴板前调用，防止自我吞入 */
  suppress(ms = 900): void {
    const target = Date.now() + ms;
    if (target > this.suppressUntil) {
      this.suppressUntil = target;
    }
  }

  // ---------- macOS：NSPasteboard.changeCount 常驻 JXA 管道 ----------
  private startMacSeqFeed(): void {
    const script = `ObjC.import('AppKit');
var pb = $.NSPasteboard.generalPasteboard;
var last = pb.changeCount;
while (true) {
  $.NSThread.sleepForTimeInterval(${POLL_MS / 1000});
  var c = pb.changeCount;
  if (c !== last) { last = c; console.log(String(c)); }
}`;
    this.seqProc = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script]);
    this.seqProc.on('error', (e) => {
      console.error('[watcher] osascript failed, fallback to polling:', e.message);
      this.startFallbackPolling();
    });
    const rl = readline.createInterface({ input: this.seqProc.stderr! });
    rl.on('line', (line) => {
      if (/^\d+$/.test(line.trim())) {
        void this.onSeqChange();
      } else if (line.trim()) {
        console.error('[watcher]', line);
      }
    });
    this.seqProc.stdout?.resume();
    this.seqProc.on('exit', () => {
      this.seqRestarts += 1;
      if (!this.stopped && this.seqRestarts <= 3) {
        this.startMacSeqFeed();
      } else if (!this.stopped) {
        this.startFallbackPolling();
      }
    });
  }

  // ---------- Windows：60ms 原生 GetClipboardSequenceNumber 轮询 ----------
  private startWinSeqPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      const curSeq = getClipboardSequenceNumber();
      if (curSeq === null) {
        if (this.pollTimer) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        this.startFallbackPolling();
        return;
      }
      if (Date.now() < this.suppressUntil) {
        this.lastWinSeq = curSeq;
        return;
      }
      if (curSeq !== this.lastWinSeq) {
        this.lastWinSeq = curSeq;
        void this.onSeqChange();
      }
    }, POLL_MS);
  }

  // ---------- 兜底：60ms 内容指纹轮询 ----------
  private startFallbackPolling(): void {
    if (this.pollTimer) return;
    this.lastFallbackFp = this.readSnapshot()?.fp ?? null;
    this.pollTimer = setInterval(() => {
      if (Date.now() < this.suppressUntil) return;
      if (hasSensitiveClipboardFormat()) return;
      const snap = this.readSnapshot();
      if (snap && snap.fp !== this.lastFallbackFp) {
        this.lastFallbackFp = snap.fp;
        void this.handleSnapshot(snap);
      }
    }, POLL_MS);
  }

  private async onSeqChange(): Promise<void> {
    if (Date.now() < this.suppressUntil) return;
    if (hasSensitiveClipboardFormat()) return;
    const snap = this.readSnapshot();
    if (!snap) return;
    await this.handleSnapshot(snap);
  }

  private async handleSnapshot(snap: ClipboardSnapshot): Promise<void> {
    const now = Date.now();
    let origin: FragmentOrigin;

    if (this.collectMode) {
      if (snap.fp === this.lastIngestedFp && now - this.lastIngestedAt < COLLECT_DEDUP_MS) {
        return;
      }
      this.lastIngestedFp = snap.fp;
      this.lastIngestedAt = now;
      origin = 'collect_mode';
    } else {
      const delta = now - this.lastCopyEventAt;
      const isDoubleCopy =
        this.lastCopyFingerprint === snap.fp &&
        delta >= DOUBLE_COPY_MIN_MS &&
        delta <= DOUBLE_COPY_MAX_MS;

      if (!isDoubleCopy) {
        this.lastCopyEventAt = now;
        this.lastCopyFingerprint = snap.fp;
        return;
      }

      // 触发后立即清零，防止三击复制连发入队
      this.lastCopyEventAt = 0;
      this.lastCopyFingerprint = null;
      this.lastIngestedFp = snap.fp;
      this.lastIngestedAt = now;
      origin = 'doublecopy';
    }

    const source = await captureSourceContext(snap.html);
    const fragment = buildFragmentFromSnapshot(snap, origin, source);
    if (fragment) {
      this.emit('fragment', fragment);
    }
  }

  private readSnapshot(): ClipboardSnapshot | null {
    try {
      const img = clipboard.readImage();
      if (!img.isEmpty()) {
        const imgPng = img.toPNG();
        return {
          fp: `i:${sha1(imgPng)}`,
          text: '',
          html: '',
          imgPng,
          filePaths: null,
        };
      }

      const filePaths = readClipboardFilePaths();
      if (filePaths && filePaths.length > 0) {
        return {
          fp: `f:${sha1(filePaths.join('\n'))}`,
          text: '',
          html: '',
          imgPng: null,
          filePaths,
        };
      }

      const html = clipboard.readHTML() ?? '';
      const text = clipboard.readText() ?? '';
      if (text.trim().length > 0) {
        return {
          fp: `t:${sha1(text)}`,
          text,
          html,
          imgPng: null,
          filePaths: null,
        };
      }
    } catch {
      /* 忽略偶发剪贴板锁 */
    }
    return null;
  }
}

function hasSensitiveClipboardFormat(): boolean {
  try {
    const formats = clipboard.availableFormats();
    return formats.some((fmt) => SENSITIVE_FORMATS.has(fmt.toLowerCase()));
  } catch {
    return false;
  }
}

function buildFragmentFromSnapshot(
  snap: ClipboardSnapshot,
  origin: FragmentOrigin,
  source: SourceContext,
): Fragment | null {
  const id = nanoid(10);
  const now = Date.now();
  const base = {
    id,
    origin,
    source,
    collectedAt: now,
    pinned: false,
    pastedAt: null,
    archived: false,
  };

  if (snap.imgPng) {
    const rel = `fragments/${id}.png`;
    fs.writeFileSync(path.join(fragmentsDir(), `${id}.png`), snap.imgPng);
    return {
      ...base,
      kind: 'image',
      text: '[图片]',
      imagePath: rel,
      truncated: false,
      sha1: sha1(snap.imgPng),
    };
  }

  if (snap.filePaths && snap.filePaths.length > 0) {
    return {
      ...base,
      kind: 'file' as FragmentKind,
      text: snap.filePaths.join('\n'),
      filePaths: snap.filePaths,
      truncated: false,
      sha1: sha1(snap.filePaths.join('\n')),
    };
  }

  if (snap.html && snap.html.length > snap.text.length + 50) {
    return {
      ...base,
      kind: 'rich',
      text: truncate(snap.text),
      html: snap.html,
      truncated: snap.text.length > TEXT_LIMIT,
      sha1: sha1(snap.html),
    };
  }

  if (snap.text) {
    return {
      ...base,
      kind: 'text',
      text: truncate(snap.text),
      truncated: snap.text.length > TEXT_LIMIT,
      sha1: sha1(snap.text),
    };
  }

  return null;
}

/** 工坊手动粘贴 / 新建文本碎片 */
export function ingestManualText(rawText: string): Fragment | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const now = Date.now();
  const text = truncate(trimmed);
  return {
    id: nanoid(10),
    kind: 'text',
    origin: 'manual',
    text,
    truncated: trimmed.length > TEXT_LIMIT,
    sha1: sha1(trimmed),
    source: {
      appName: 'SnapWeave 工坊',
      windowTitle: '手动新建',
      url: null,
      domain: null,
      capturedAt: now,
    },
    collectedAt: now,
    pinned: false,
    pastedAt: null,
    archived: false,
  };
}

/** 胶囊右缘拖拽入篮：支持文本、富文本、图片 DataURL 或本地文件 */
export async function ingestDroppedPayload(payload: DropPayload): Promise<Fragment | null> {
  const id = nanoid(10);
  const now = Date.now();
  const url = extractSourceUrlFromHtml(payload.html);
  const source: SourceContext = {
    appName: '拖拽入篮',
    windowTitle: null,
    url,
    domain: extractDomain(url),
    capturedAt: now,
  };

  if (payload.imageDataUrl) {
    const img = nativeImage.createFromDataURL(payload.imageDataUrl);
    if (!img.isEmpty()) {
      const png = img.toPNG();
      const rel = `fragments/${id}.png`;
      fs.writeFileSync(path.join(fragmentsDir(), `${id}.png`), png);
      return {
        id,
        kind: 'image',
        origin: 'drop',
        text: '[拖入图片]',
        imagePath: rel,
        truncated: false,
        sha1: sha1(png),
        source,
        collectedAt: now,
        pinned: false,
        pastedAt: null,
        archived: false,
      };
    }
  }

  if (payload.filePaths && payload.filePaths.length > 0) {
    const cleanPaths = payload.filePaths.map((p) => p.trim()).filter(Boolean);
    if (cleanPaths.length === 1 && IMAGE_EXTENSIONS.has(path.extname(cleanPaths[0]).toLowerCase())) {
      const img = nativeImage.createFromPath(cleanPaths[0]);
      if (!img.isEmpty()) {
        const png = img.toPNG();
        const rel = `fragments/${id}.png`;
        fs.writeFileSync(path.join(fragmentsDir(), `${id}.png`), png);
        return {
          id,
          kind: 'image',
          origin: 'drop',
          text: path.basename(cleanPaths[0]),
          imagePath: rel,
          truncated: false,
          sha1: sha1(png),
          source,
          collectedAt: now,
          pinned: false,
          pastedAt: null,
          archived: false,
        };
      }
    }
    if (cleanPaths.length > 0) {
      const joined = cleanPaths.join('\n');
      return {
        id,
        kind: 'file',
        origin: 'drop',
        text: cleanPaths.map((p) => path.basename(p)).join(', '),
        filePaths: cleanPaths,
        truncated: false,
        sha1: sha1(joined),
        source,
        collectedAt: now,
        pinned: false,
        pastedAt: null,
        archived: false,
      };
    }
  }

  const rawText = payload.text?.trim() ?? '';
  const rawHtml = payload.html?.trim() ?? '';
  if (!rawText && !rawHtml) return null;

  if (rawHtml && rawHtml.length > rawText.length + 50 && rawText.length > 0) {
    return {
      id,
      kind: 'rich',
      origin: 'drop',
      text: truncate(rawText),
      html: rawHtml,
      truncated: rawText.length > TEXT_LIMIT,
      sha1: sha1(rawHtml),
      source,
      collectedAt: now,
      pinned: false,
      pastedAt: null,
      archived: false,
    };
  }

  const text = rawText || rawHtml;
  return {
    id,
    kind: 'text',
    origin: 'drop',
    text: truncate(text),
    truncated: text.length > TEXT_LIMIT,
    sha1: sha1(text),
    source,
    collectedAt: now,
    pinned: false,
    pastedAt: null,
    archived: false,
  };
}

function sha1(s: string | Buffer): string {
  return crypto.createHash('sha1').update(s).digest('hex');
}

function truncate(t: string): string {
  return t.length > TEXT_LIMIT ? t.slice(0, TEXT_LIMIT) : t;
}

function readClipboardFilePaths(): string[] | null {
  try {
    const formats = clipboard.availableFormats();
    const winFileFmt = formats.find((f) => f.includes('FileNameW') || f.includes('FileName'));
    if (winFileFmt) {
      const buf = clipboard.readBuffer(winFileFmt);
      const decoded = buf.toString(winFileFmt.includes('W') ? 'utf16le' : 'utf8').replace(/\0+$/, '');
      if (decoded) return [decoded];
    }
    if (formats.includes('public.file-url')) {
      const s = clipboard.read('public.file-url');
      if (s?.startsWith('file://')) {
        return [decodeURIComponent(new URL(s).pathname)];
      }
    }
  } catch {
    /* 非文件剪贴板 */
  }
  return null;
}
