import { clipboard } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline';
import { nanoid } from 'nanoid';
import type { Fragment, FragmentKind } from '../../src/types/schema';
import { captureSourceContext } from './activeContext';
import { fragmentsDir } from '../storage/localStore';

const WINDOW_MS = 450;
const POLL_MS = 80;
const TEXT_LIMIT = 4000;

/**
 * 双击复制监听：450ms 内同一内容被复制两次 → 吞入。
 * 不使用键盘 Hook。
 * - macOS：常驻 osascript 轮询 NSPasteboard.changeCount（复制同一内容两次 changeCount 也递增）
 * - Windows：回退为内容指纹变化检测（同内容重复复制不可见，MVP 限制，后续用 UIA/原生模块补）
 */
export class DoubleCopyWatcher extends EventEmitter {
  private seqProc: ChildProcess | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private lastChangeAt = 0;
  private lastContentKey: string | null = null;
  private lastSeq = '';
  private suppressUntil = 0;
  private seqRestarts = 0;
  private stopped = false;
  /** 采集模式：每次复制直接入队，不要求双击 */
  collectAll = false;

  start() {
    if (process.platform === 'darwin') this.startMacSeqFeed();
    else this.startPolling(); // win32 回退轮询
  }

  stop() {
    this.stopped = true;
    this.seqProc?.kill();
    this.seqProc = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  /** 本应用写剪贴板前调用，防止自我吞入 */
  suppress(ms = 500) {
    this.suppressUntil = Date.now() + ms;
  }

  // ---------- macOS：NSPasteboard.changeCount 常驻推流（JXA） ----------
  private startMacSeqFeed() {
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
      this.startPolling();
    });
    // JXA console.log 输出到 stderr
    const rl = readline.createInterface({ input: this.seqProc.stderr! });
    rl.on('line', (line) => {
      if (/^\d+$/.test(line.trim())) this.onSeqChange();
      else if (line.trim()) console.error('[watcher]', line);
    });
    this.seqProc.stdout?.resume();
    this.seqProc.on('exit', () => {
      // 进程意外退出 → 最多重启 3 次，再失败则轮询兜底
      this.seqRestarts = (this.seqRestarts ?? 0) + 1;
      if (this.seqProc && this.seqRestarts <= 3 && !this.stopped) this.startMacSeqFeed();
      else this.startPolling();
    });
  }

  // ---------- 跨平台兜底轮询（内容指纹作为 seq 代理） ----------
  private startPolling() {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      if (Date.now() < this.suppressUntil) return;
      const key = this.contentFingerprint();
      if (key && key !== this.lastSeq) {
        this.lastSeq = key;
        this.onSeqChange();
      }
    }, POLL_MS);
  }

  // ---------- 序列号变化 → 双击判定 ----------
  private async onSeqChange() {
    if (Date.now() < this.suppressUntil) return;
    const key = this.contentFingerprint();
    if (!key) return;
    const now = Date.now();
    if (this.collectAll) {
      // 采集模式：同内容重复复制也去重
      if (key === this.lastContentKey && now - this.lastChangeAt < 1000) {
        this.lastChangeAt = now;
        return;
      }
      this.lastChangeAt = now;
      this.lastContentKey = key;
    } else {
      const isDoubleCopy = now - this.lastChangeAt <= WINDOW_MS && key === this.lastContentKey;
      this.lastChangeAt = now;
      this.lastContentKey = key;
      if (!isDoubleCopy) return;
    }

    // 先采样上下文（用户尚未切窗），再解析内容
    const source = await captureSourceContext();
    const fragment = this.normalize(source);
    if (fragment) this.emit('fragment', fragment);
  }

  /** 内容指纹：文本哈希 / 图片指纹 / 文件路径 */
  private contentFingerprint(): string | null {
    try {
      const text = clipboard.readText();
      if (text) return 't:' + sha1(text);
      const img = clipboard.readImage();
      if (!img.isEmpty()) return 'i:' + sha1(img.toPNG());
      const fileUrl = readFileUrl();
      if (fileUrl) return 'f:' + sha1(fileUrl);
    } catch {
      /* 忽略 */
    }
    return null;
  }

  private normalize(source: Fragment['source']): Fragment | null {
    const now = Date.now();
    const base = { id: nanoid(10), origin: 'doublecopy' as const, source, collectedAt: now, archived: false };

    const img = clipboard.readImage();
    if (!img.isEmpty()) {
      const rel = `fragments/${base.id}.png`;
      fs.writeFileSync(path.join(fragmentsDir(), `${base.id}.png`), img.toPNG());
      return { ...base, kind: 'image', text: '[图片]', imagePath: rel, truncated: false, sha1: sha1(img.toPNG()) };
    }

    const fileUrl = readFileUrl();
    if (fileUrl) {
      return { ...base, kind: 'file' as FragmentKind, text: fileUrl, filePaths: [fileUrl], truncated: false, sha1: sha1(fileUrl) };
    }

    const html = clipboard.readHTML();
    const text = clipboard.readText();
    if (html && html.length > text.length + 50) {
      return { ...base, kind: 'rich', text: truncate(text), html, truncated: text.length > TEXT_LIMIT, sha1: sha1(html) };
    }
    if (text) {
      return { ...base, kind: 'text', text: truncate(text), truncated: text.length > TEXT_LIMIT, sha1: sha1(text) };
    }
    return null;
  }
}

function sha1(s: string | Buffer) {
  return crypto.createHash('sha1').update(s).digest('hex');
}

function truncate(t: string) {
  return t.length > TEXT_LIMIT ? t.slice(0, TEXT_LIMIT) : t;
}

function readFileUrl(): string | null {
  try {
    const formats = clipboard.availableFormats();
    if (formats.some((f) => f.includes('FileName'))) {
      const buf = clipboard.readBuffer(formats.find((f) => f.includes('FileName'))!);
      const s = buf.toString('utf16le').replace(/\0+$/, '');
      if (s) return s;
    }
    if (formats.includes('public.file-url')) {
      const s = clipboard.read('public.file-url');
      if (s?.startsWith('file://')) return decodeURIComponent(new URL(s).pathname);
    }
  } catch {
    /* 非文件剪贴板 */
  }
  return null;
}
