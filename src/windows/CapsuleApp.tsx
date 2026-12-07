import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlignLeft,
  ArrowUpRight,
  Check,
  Copy,
  CornerDownLeft,
  FileText,
  GripHorizontal,
  Image as ImageIcon,
  ListChecks,
  OctagonX,
  Paperclip,
  Pin,
  PinOff,
  Play,
  Repeat,
  RotateCcw,
  Scan,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { CapsuleToastPayload } from '../../electron/windows/capsuleWindow';
import type { DropPayload } from '../../electron/collectors/doubleCopyWatcher';
import { useWeaveStore } from '../store/useWeaveStore';
import type { BurstSeparator, Fragment, PasteRuntimeState } from '../types/schema';

type FeedbackKind = 'pasted' | 'copied_need_access' | 'copied';

interface ItemFeedback {
  id: string;
  kind: FeedbackKind;
}

const TOAST_DURATION_MS = 1400;
const PEEK_LEAVE_DELAY_MS = 280;
const FEEDBACK_DURATION_MS = 1200;

const SEPARATOR_OPTIONS: { key: BurstSeparator; label: string; shortLabel: string }[] = [
  { key: 'enter', label: '换行', shortLabel: 'Enter' },
  { key: 'tab', label: '跳格', shortLabel: 'Tab' },
  { key: 'none', label: '无', shortLabel: '无' },
  { key: 'merge_lines', label: '合并', shortLabel: '合并' },
];

function assetUrl(imagePath?: string): string | undefined {
  if (!imagePath) return undefined;
  return imagePath.startsWith('fragments/')
    ? `weave-asset://${imagePath}`
    : `weave-asset://fragments/${imagePath}`;
}

function KindIcon({ kind, className = 'w-3.5 h-3.5' }: { kind: Fragment['kind']; className?: string }) {
  switch (kind) {
    case 'text':
      return <AlignLeft className={className} strokeWidth={1.75} />;
    case 'rich':
      return <FileText className={className} strokeWidth={1.75} />;
    case 'image':
      return <ImageIcon className={className} strokeWidth={1.75} />;
    case 'snip':
      return <Scan className={className} strokeWidth={1.75} />;
    case 'file':
      return <Paperclip className={className} strokeWidth={1.75} />;
  }
}

function readFileAsDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

async function extractDropPayload(dt: DataTransfer): Promise<DropPayload | null> {
  const files = Array.from(dt.files);
  const filePaths = files
    .map((file) => (file as File & { path?: string }).path)
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0);

  if (filePaths.length > 0) {
    return { filePaths };
  }

  const imageFile = files.find((f) => f.type.startsWith('image/'));
  if (imageFile) {
    const imageDataUrl = await readFileAsDataUrl(imageFile);
    if (imageDataUrl) return { imageDataUrl };
  }

  const html = dt.getData('text/html');
  const text = dt.getData('text/plain') || dt.getData('text/uri-list');
  if (!text && !html) return null;
  return { text: text || undefined, html: html || undefined };
}

export default function CapsuleApp() {
  const basket = useWeaveStore((s) => s.basket);
  const theme = useWeaveStore((s) => s.theme);
  const runtime = useWeaveStore((s) => s.runtime);
  const hydrate = useWeaveStore((s) => s.hydrate);
  const addFragment = useWeaveStore((s) => s.addFragment);

  const [peekOpen, setPeekOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [dragHover, setDragHover] = useState(false);
  const [toast, setToast] = useState<CapsuleToastPayload | null>(null);
  const [toastVisible, setToastVisible] = useState(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastAnimRef = useRef<number | null>(null);
  const peekLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    void hydrate();

    const offState = window.snapweave.onCapsuleState((nextState) => {
      if (nextState === 'peek') {
        if (peekLeaveTimerRef.current) {
          clearTimeout(peekLeaveTimerRef.current);
          peekLeaveTimerRef.current = null;
        }
        setPeekOpen(true);
      } else if (nextState === 'idle') {
        if (peekLeaveTimerRef.current) {
          clearTimeout(peekLeaveTimerRef.current);
          peekLeaveTimerRef.current = null;
        }
        setPinnedOpen(false);
        setPeekOpen(false);
        window.snapweave.setCapsuleMouseIgnore(true);
      }
    });

    const offToast = window.snapweave.onCapsuleToast((payload) => {
      if (!payload) return;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (toastAnimRef.current) cancelAnimationFrame(toastAnimRef.current);

      setToast(payload);
      setToastVisible(false);
      toastAnimRef.current = requestAnimationFrame(() => {
        setToastVisible(true);
      });

      toastTimerRef.current = setTimeout(() => {
        setToastVisible(false);
        setToast(null);
      }, TOAST_DURATION_MS);
    });

    const offAdded = window.snapweave.onFragmentAdded((f) => addFragment(f));
    const offRemoved = window.snapweave.onFragmentRemoved(() => void hydrate());
    const offSync = window.snapweave.onStoreSync(() => void hydrate());

    return () => {
      offState();
      offToast();
      offAdded();
      offRemoved();
      offSync();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (toastAnimRef.current) cancelAnimationFrame(toastAnimRef.current);
      if (peekLeaveTimerRef.current) clearTimeout(peekLeaveTimerRef.current);
    };
  }, [hydrate, addFragment]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (runtime.burstRunning) {
      setPeekOpen(false);
      setDragHover(false);
    }
  }, [runtime.burstRunning]);

  const live = useMemo(() => basket.filter((f) => !f.archived), [basket]);

  const clearPeekLeaveTimer = () => {
    if (peekLeaveTimerRef.current) {
      clearTimeout(peekLeaveTimerRef.current);
      peekLeaveTimerRef.current = null;
    }
  };

  const handleOpenPeek = () => {
    clearPeekLeaveTimer();
    window.snapweave.setCapsuleMouseIgnore(false);
    setPeekOpen(true);
  };

  const handlePeekMouseEnter = () => {
    clearPeekLeaveTimer();
    window.snapweave.setCapsuleMouseIgnore(false);
  };

  const handlePeekMouseLeave = () => {
    if (pinnedOpen) return;
    window.snapweave.setCapsuleMouseIgnore(true);
    clearPeekLeaveTimer();
    peekLeaveTimerRef.current = setTimeout(() => {
      setPeekOpen(false);
    }, PEEK_LEAVE_DELAY_MS);
  };

  const handleTogglePinned = () => {
    clearPeekLeaveTimer();
    const next = !pinnedOpen;
    setPinnedOpen(next);
    window.snapweave.setCapsulePinned(next);
    if (next) {
      setPeekOpen(true);
      window.snapweave.setCapsuleMouseIgnore(false);
    }
  };

  const handleClosePeek = () => {
    clearPeekLeaveTimer();
    setPinnedOpen(false);
    setPeekOpen(false);
    window.snapweave.setCapsulePinned(false);
    window.snapweave.setCapsuleMouseIgnore(true);
    void window.snapweave.exitPeek();
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragHover(true);
    window.snapweave.setCapsuleMouseIgnore(false);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragHover(false);
      if (!peekOpen && !runtime.burstRunning) {
        window.snapweave.setCapsuleMouseIgnore(true);
      }
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragHover(false);
    if (!peekOpen && !runtime.burstRunning) {
      window.snapweave.setCapsuleMouseIgnore(true);
    }
    const payload = await extractDropPayload(e.dataTransfer);
    if (payload) {
      await window.snapweave.dropToBasket(payload);
    }
  };

  return (
    <div
      className="h-full w-full flex justify-end items-center overflow-hidden bg-transparent relative"
      onMouseDown={(e) => e.preventDefault()}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={(e) => void handleDrop(e)}
    >
      {/* 状态 4：BURST_ACTIVE 连发急停控制台（最高安全优先级） */}
      {runtime.burstRunning ? (
        <BurstActiveBar runtime={runtime} />
      ) : dragHover ? (
        /* 状态 5：DRAG_HOVER 磁吸拖拽入篮区 */
        <DragHoverZone />
      ) : peekOpen || pinnedOpen ? (
        /* 状态 6：PEEK_CONSOLE 304×520 全能快贴控制台 */
        <PeekConsole
          live={live}
          runtime={runtime}
          pinnedOpen={pinnedOpen}
          onTogglePinned={handleTogglePinned}
          onMouseEnter={handlePeekMouseEnter}
          onMouseLeave={handlePeekMouseLeave}
          onClose={handleClosePeek}
        />
      ) : (
        /* 状态 1 / 2 / 3：IDLE / COLLECT_ON + FLASH_TOAST */
        <div className="flex items-center justify-end gap-2">
          {toast && <FlashToastCard payload={toast} visible={toastVisible} fallbackCount={live.length} />}
          {runtime.collectMode ? (
            <CollectOnStrip count={live.length} onMouseEnter={handleOpenPeek} />
          ) : (
            <IdleEdgeStrip count={live.length} onMouseEnter={handleOpenPeek} />
          )}
        </div>
      )}
    </div>
  );
}

function IdleEdgeStrip({ count, onMouseEnter }: { count: number; onMouseEnter: () => void }) {
  const hasItems = count > 0;
  return (
    <div
      role="button"
      aria-label="展开拾片篮"
      onMouseEnter={onMouseEnter}
      onMouseLeave={() => window.snapweave.setCapsuleMouseIgnore(true)}
      className={[
        'w-[6px] h-[104px] rounded-l-full transition-all flex flex-col items-center pt-1.5 cursor-pointer shrink-0',
        hasItems ? 'bg-accent/75 hover:bg-accent' : 'bg-ink-3/30 hover:bg-ink-3/50',
      ].join(' ')}
      style={{
        transitionDuration: 'var(--dur-med)',
        transitionTimingFunction: 'var(--ease-out)',
        boxShadow: hasItems ? '0 0 12px var(--capsule-glow)' : 'none',
      }}
    >
      {hasItems && <span className="w-1 h-1 rounded-full bg-white/95" />}
    </div>
  );
}

function CollectOnStrip({ count, onMouseEnter }: { count: number; onMouseEnter: () => void }) {
  return (
    <div
      role="button"
      aria-label="连采模式已开启，悬停展开拾片篮"
      onMouseEnter={onMouseEnter}
      onMouseLeave={() => window.snapweave.setCapsuleMouseIgnore(true)}
      className="w-[22px] h-[116px] rounded-l-full bg-accent text-white shadow-pop flex flex-col items-center justify-between py-2.5 cursor-pointer shrink-0 select-none"
    >
      <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
      <span
        className="text-[11px] font-medium leading-none tracking-widest"
        style={{ writingMode: 'vertical-rl' }}
      >
        连采
      </span>
      <span className="text-[10px] font-mono font-semibold tabular-nums leading-none">{count}</span>
    </div>
  );
}

function FlashToastCard({
  payload,
  visible,
  fallbackCount,
}: {
  payload: CapsuleToastPayload;
  visible: boolean;
  fallbackCount: number;
}) {
  const isImage = (payload.kind === 'image' || payload.kind === 'snip') && Boolean(payload.imagePath);
  const badgeText =
    payload.kind === 'info'
      ? '模式提示'
      : `+#${payload.count ?? fallbackCount} 已入篮`;
  const sourceLabel = payload.appName ?? payload.domain ?? '系统剪贴板';

  return (
    <div
      className="pointer-events-none w-[236px] h-[62px] bg-elevated border border-line-strong rounded-card shadow-pop px-3 py-2 flex flex-col justify-between transition-transform"
      style={{
        transform: visible ? 'translateX(0)' : 'translateX(110%)',
        transitionDuration: 'var(--dur-med)',
        transitionTimingFunction: 'var(--ease-spring)',
      }}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] leading-none">
        <span className="px-1.5 py-0.5 rounded bg-accent-soft text-accent-ink font-semibold tabular-nums shrink-0">
          {badgeText}
        </span>
        <span className="text-ink-3 truncate">{sourceLabel}</span>
      </div>
      {isImage ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-1 truncate">{payload.text || '截图碎片'}</span>
          <img
            src={assetUrl(payload.imagePath)}
            alt="缩略图"
            className="w-9 h-9 rounded object-cover border border-line shrink-0 -mt-1"
          />
        </div>
      ) : (
        <div className="text-xs text-ink-1 truncate">{payload.text}</div>
      )}
    </div>
  );
}

function BurstActiveBar({ runtime }: { runtime: PasteRuntimeState }) {
  const current = runtime.burstProgress?.current ?? 0;
  const total = runtime.burstProgress?.total ?? 0;
  const sepShort =
    SEPARATOR_OPTIONS.find((item) => item.key === runtime.burstSeparator)?.shortLabel ?? '';

  return (
    <div
      onMouseEnter={() => window.snapweave.setCapsuleMouseIgnore(false)}
      onMouseLeave={() => window.snapweave.setCapsuleMouseIgnore(true)}
      className="w-[256px] h-[56px] bg-elevated border-2 border-danger shadow-pop rounded-l-card px-3 flex items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Zap className="w-4 h-4 text-danger animate-pulse shrink-0" strokeWidth={1.75} />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-ink-1 tabular-nums truncate">
            连发中 · {current}/{total}
          </div>
          {sepShort && (
            <div className="text-[10px] text-ink-3 leading-tight">分隔: {sepShort}</div>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => void window.snapweave.stopBurst()}
        className="shrink-0 px-2.5 py-1.5 rounded-btn bg-danger text-white text-xs font-medium flex items-center gap-1 hover:opacity-90 transition-opacity"
      >
        <OctagonX className="w-3.5 h-3.5" strokeWidth={1.75} />
        <span>停止 Esc</span>
      </button>
    </div>
  );
}

function DragHoverZone() {
  return (
    <div
      onMouseEnter={() => window.snapweave.setCapsuleMouseIgnore(false)}
      onMouseLeave={() => window.snapweave.setCapsuleMouseIgnore(true)}
      className="w-[160px] h-[220px] rounded-l-card border-2 border-dashed border-accent bg-accent-soft/95 shadow-pop flex flex-col items-center justify-center gap-2.5 px-4 text-center text-accent-ink"
    >
      <div className="w-9 h-9 rounded-full bg-elevated border border-accent/40 flex items-center justify-center">
        <Paperclip className="w-4 h-4 text-accent" strokeWidth={1.75} />
      </div>
      <div className="text-xs font-semibold leading-5">松手收入拾片篮</div>
      <div className="text-[10px] text-accent-ink/80">支持文本 · 图片 · 文件</div>
    </div>
  );
}

function PeekConsole({
  live,
  runtime,
  pinnedOpen,
  onTogglePinned,
  onMouseEnter,
  onMouseLeave,
  onClose,
}: {
  live: Fragment[];
  runtime: PasteRuntimeState;
  pinnedOpen: boolean;
  onTogglePinned: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose: () => void;
}) {
  const togglePin = useWeaveStore((s) => s.togglePin);
  const removeFragment = useWeaveStore((s) => s.removeFragment);
  const clearBasket = useWeaveStore((s) => s.clearBasket);
  const undoClearBasket = useWeaveStore((s) => s.undoClearBasket);
  const patchSettings = useWeaveStore((s) => s.patchSettings);
  const setCollectMode = useWeaveStore((s) => s.setCollectMode);

  const [needAccess, setNeedAccess] = useState(false);
  const [itemFeedback, setItemFeedback] = useState<ItemFeedback | null>(null);
  const [mergedCopied, setMergedCopied] = useState(false);
  const [undoIds, setUndoIds] = useState<string[] | null>(null);

  const itemFbTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mergedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (itemFbTimerRef.current) clearTimeout(itemFbTimerRef.current);
      if (mergedTimerRef.current) clearTimeout(mergedTimerRef.current);
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const ordered = useMemo(() => {
    const base = runtime.queueOrder === 'lifo' ? [...live].reverse() : live;
    if (runtime.pasteMode === 'consume') {
      return base.filter((f) => f.pastedAt === null || f.pinned);
    }
    return base;
  }, [live, runtime.queueOrder, runtime.pasteMode]);

  const consumedCount = useMemo(
    () => live.filter((f) => f.pastedAt !== null && !f.pinned).length,
    [live],
  );

  const showItemFeedback = (id: string, kind: FeedbackKind) => {
    if (itemFbTimerRef.current) clearTimeout(itemFbTimerRef.current);
    setItemFeedback({ id, kind });
    itemFbTimerRef.current = setTimeout(() => setItemFeedback(null), FEEDBACK_DURATION_MS);
  };

  const handlePasteCard = async (f: Fragment) => {
    const res = await window.snapweave.pasteById(f.id, false);
    if (res.ok) {
      if (res.keystrokeSimulated) {
        showItemFeedback(f.id, 'pasted');
      } else {
        showItemFeedback(f.id, 'copied_need_access');
        setNeedAccess(true);
      }
    }
  };

  const handleStartDragWindow = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinnedOpen || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    let lastX = e.screenX;
    let lastY = e.screenY;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.screenX - lastX;
      const dy = ev.screenY - lastY;
      lastX = ev.screenX;
      lastY = ev.screenY;
      if (dx !== 0 || dy !== 0) {
        window.snapweave.moveCapsuleBy(dx, dy);
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCopyOnly = async (f: Fragment) => {
    const res = await window.snapweave.pasteById(f.id, true);
    if (res.ok) {
      showItemFeedback(f.id, 'copied');
    }
  };

  const handleCopyMerged = async () => {
    if (ordered.length === 0) return;
    await window.snapweave.copyMergedFragments(ordered.map((f) => f.id));
    if (mergedTimerRef.current) clearTimeout(mergedTimerRef.current);
    setMergedCopied(true);
    mergedTimerRef.current = setTimeout(() => setMergedCopied(false), 1500);
  };

  const handleOpenStudio = () => {
    onClose();
    void window.snapweave.openStudio();
  };

  const handleClearAll = async () => {
    if (live.length === 0) return;
    const ids = await clearBasket();
    if (ids.length > 0) {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      setUndoIds(ids);
      undoTimerRef.current = setTimeout(() => setUndoIds(null), 4000);
    }
  };

  const handleUndoClear = async () => {
    if (!undoIds?.length) return;
    const ids = undoIds;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoIds(null);
    await undoClearBasket(ids);
  };

  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={[
        'w-[304px] h-[520px] bg-elevated border shadow-pop flex flex-col overflow-hidden',
        pinnedOpen ? 'border-accent/70 rounded-card' : 'border-line rounded-l-card',
      ].join(' ')}
    >
      {/* 顶部栏（固定悬停时支持按住拖拽位置） */}
      <div
        onMouseDown={handleStartDragWindow}
        title={pinnedOpen ? '按住可拖动悬停面板位置' : undefined}
        className={[
          'px-3 py-2 border-b border-line flex items-center gap-1.5 shrink-0 select-none',
          pinnedOpen ? 'cursor-grab active:cursor-grabbing bg-accent-soft/25' : '',
        ].join(' ')}
      >
        {pinnedOpen && <GripHorizontal className="w-3.5 h-3.5 text-ink-3 shrink-0" strokeWidth={1.75} />}
        <span className="text-xs font-semibold text-ink-1">
          拾片篮 <span className="text-ink-3 font-mono tabular-nums">({ordered.length})</span>
        </span>
        <button
          type="button"
          onClick={() => void setCollectMode(!runtime.collectMode)}
          title="切换 Alt+Q 连采模式"
          className={[
            'ml-auto px-2 py-0.5 rounded-pill text-[11px] font-medium flex items-center gap-1 transition-colors',
            runtime.collectMode
              ? 'bg-accent text-white'
              : 'bg-sunken text-ink-2 border border-line hover:border-accent',
          ].join(' ')}
        >
          <span
            className={[
              'w-1.5 h-1.5 rounded-full',
              runtime.collectMode ? 'bg-white animate-pulse' : 'bg-ink-3',
            ].join(' ')}
          />
          <span>{runtime.collectMode ? '连采中' : '连采'}</span>
        </button>
        <button
          type="button"
          onClick={onTogglePinned}
          title={pinnedOpen ? '取消固定（鼠标移开自动收起）' : '固定在最顶层（常驻悬停且可拖动）'}
          className={[
            'p-1 rounded-btn border transition-colors',
            pinnedOpen
              ? 'border-accent bg-accent text-white'
              : 'border-line text-ink-2 hover:text-accent-ink hover:border-accent',
          ].join(' ')}
        >
          {pinnedOpen ? (
            <PinOff className="w-3 h-3" strokeWidth={1.75} />
          ) : (
            <Pin className="w-3 h-3" strokeWidth={1.75} />
          )}
        </button>
        <button
          type="button"
          onClick={handleOpenStudio}
          className="px-2 py-0.5 rounded-btn border border-line text-[11px] text-ink-2 hover:text-accent-ink hover:border-accent flex items-center gap-0.5 transition-colors"
        >
          <span>工坊</span>
          <ArrowUpRight className="w-3 h-3" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="收起胶囊"
          onClick={onClose}
          className="p-1 rounded-btn text-ink-3 hover:text-ink-1 hover:bg-hover transition-colors"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {/* 辅助功能权限温和提示 */}
      {needAccess && (
        <div className="px-3 py-1.5 bg-accent-soft/70 border-b border-line text-[11px] text-accent-ink flex items-center gap-1.5 shrink-0">
          <span className="truncate">未获辅助功能权限，仅写入剪贴板</span>
          <button
            type="button"
            className="underline font-medium shrink-0"
            onClick={() => void window.snapweave.accessRequest().then(() => setNeedAccess(false))}
          >
            去授权
          </button>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setNeedAccess(false)}
            className="ml-auto p-0.5 hover:text-ink-1 shrink-0"
          >
            <X className="w-3 h-3" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* 快贴控制两行 */}
      <div className="px-3 py-2 border-b border-line bg-base/60 space-y-1.5 shrink-0">
        {/* 第一行：消耗贴 | 循环贴 + 正序 | 倒序 */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-btn bg-sunken p-0.5 border border-line/70">
            <button
              type="button"
              onClick={() => void patchSettings({ pasteMode: 'consume' })}
              className={[
                'px-2 py-0.5 rounded-[4px] text-[11px] flex items-center gap-1 transition-colors',
                runtime.pasteMode === 'consume'
                  ? 'bg-elevated text-accent-ink font-medium shadow-sm'
                  : 'text-ink-2 hover:text-ink-1',
              ].join(' ')}
            >
              <ListChecks className="w-3 h-3" strokeWidth={1.75} />
              <span>消耗贴</span>
            </button>
            <button
              type="button"
              onClick={() => void patchSettings({ pasteMode: 'cycle' })}
              className={[
                'px-2 py-0.5 rounded-[4px] text-[11px] flex items-center gap-1 transition-colors',
                runtime.pasteMode === 'cycle'
                  ? 'bg-elevated text-accent-ink font-medium shadow-sm'
                  : 'text-ink-2 hover:text-ink-1',
              ].join(' ')}
            >
              <Repeat className="w-3 h-3" strokeWidth={1.75} />
              <span>循环贴</span>
            </button>
          </div>

          <div className="inline-flex rounded-btn bg-sunken p-0.5 border border-line/70">
            <button
              type="button"
              onClick={() => void patchSettings({ queueOrder: 'fifo' })}
              className={[
                'px-1.5 py-0.5 rounded-[4px] text-[11px] transition-colors',
                runtime.queueOrder === 'fifo'
                  ? 'bg-elevated text-ink-1 font-medium shadow-sm'
                  : 'text-ink-3 hover:text-ink-1',
              ].join(' ')}
            >
              正序
            </button>
            <button
              type="button"
              onClick={() => void patchSettings({ queueOrder: 'lifo' })}
              className={[
                'px-1.5 py-0.5 rounded-[4px] text-[11px] transition-colors',
                runtime.queueOrder === 'lifo'
                  ? 'bg-elevated text-ink-1 font-medium shadow-sm'
                  : 'text-ink-3 hover:text-ink-1',
              ].join(' ')}
            >
              倒序
            </button>
          </div>
        </div>

        {/* 第二行：连发分隔符 + 连发贴按钮 */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            {SEPARATOR_OPTIONS.map((opt) => {
              const active = runtime.burstSeparator === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => void patchSettings({ burstSeparator: opt.key })}
                  className={[
                    'px-1.5 py-0.5 rounded-btn text-[11px] border transition-colors',
                    active
                      ? 'border-accent bg-accent-soft text-accent-ink font-medium'
                      : 'border-line bg-elevated text-ink-2 hover:border-line-strong',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={ordered.length === 0}
            onClick={() => void window.snapweave.startBurst()}
            className="px-2 py-0.5 rounded-btn bg-accent text-white text-[11px] font-medium flex items-center gap-1 hover:opacity-90 disabled:opacity-40 transition-opacity shrink-0"
          >
            <Zap className="w-3 h-3" strokeWidth={1.75} />
            <span>连发贴</span>
          </button>
        </div>
      </div>

      {/* 队列列表 */}
      <div className="flex-1 overflow-y-auto divide-y divide-line/60">
        {ordered.length === 0 ? (
          <div className="px-4 py-12 text-center space-y-1.5">
            <div className="text-xs font-medium text-ink-2">拾片篮暂无碎片</div>
            <div className="text-[11px] text-ink-3 leading-5">
              双击复制、开启连采，或拖入文件/文字到屏幕右缘即可入队。
            </div>
          </div>
        ) : (
          ordered.map((f, idx) => {
            const isCycleActive = runtime.pasteMode === 'cycle' && runtime.cycleCursorId === f.id;
            const isSoftConsumed =
              runtime.pasteMode === 'consume' && f.pastedAt !== null && !f.pinned;
            const isImage = (f.kind === 'image' || f.kind === 'snip') && Boolean(f.imagePath);
            const feedback = itemFeedback?.id === f.id ? itemFeedback.kind : null;
            const indexBadge = `#${String(idx + 1).padStart(2, '0')}`;

            return (
              <div
                key={f.id}
                onClick={() => void handlePasteCard(f)}
                title="左键点击立即粘贴到当前焦点窗口"
                className={[
                  'group relative px-3 py-2 cursor-pointer transition-colors',
                  isCycleActive
                    ? 'bg-accent-soft/45 hover:bg-accent-soft/65'
                    : 'hover:bg-hover',
                  isSoftConsumed ? 'opacity-55' : '',
                ].join(' ')}
              >
                {/* 顶部元信息行 */}
                <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
                  <button
                    type="button"
                    title="点击设为此循环游标起点"
                    onClick={(e) => {
                      e.stopPropagation();
                      void window.snapweave.setCycleCursor(f.id);
                    }}
                    className={[
                      'inline-flex items-center gap-0.5 font-mono tabular-nums rounded px-1 py-0.5 -ml-1 transition-colors',
                      isCycleActive
                        ? 'bg-accent text-white font-semibold'
                        : 'text-accent-ink hover:bg-accent-soft',
                    ].join(' ')}
                  >
                    {isCycleActive && <Play className="w-2.5 h-2.5 fill-current" strokeWidth={1.75} />}
                    <span>{indexBadge}</span>
                  </button>

                  <KindIcon kind={f.kind} className="w-3 h-3 text-ink-3 shrink-0" />
                  <span className="truncate text-ink-2">{f.source.appName ?? '未知应用'}</span>
                  {f.source.domain && (
                    <span className="truncate text-ink-3 max-w-[72px]">· {f.source.domain}</span>
                  )}

                  {feedback ? (
                    <span
                      className={[
                        'ml-auto inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-medium shrink-0',
                        feedback === 'copied_need_access'
                          ? 'bg-accent-soft text-accent-ink'
                          : 'bg-success-soft text-success',
                      ].join(' ')}
                    >
                      {feedback === 'copied_need_access' ? (
                        <Copy className="w-3 h-3" strokeWidth={1.75} />
                      ) : (
                        <Check className="w-3 h-3" strokeWidth={1.75} />
                      )}
                      <span>
                        {feedback === 'pasted'
                          ? '已贴入'
                          : feedback === 'copied_need_access'
                            ? '已复制(需授权直贴)'
                            : '已复制'}
                      </span>
                    </span>
                  ) : isSoftConsumed ? (
                    <span className="ml-auto inline-flex items-center gap-0.5 text-success shrink-0">
                      <Check className="w-3 h-3" strokeWidth={1.75} />
                      <span>已贴</span>
                    </span>
                  ) : null}

                  {/* 右侧悬浮小按钮组 */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={[
                      'flex items-center gap-0.5 shrink-0',
                      feedback || isSoftConsumed ? 'ml-1' : 'ml-auto',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      title={f.pinned ? '取消置顶' : '置顶（免疫消耗）'}
                      onClick={() => void togglePin(f.id)}
                      className={[
                        'p-1 rounded-btn transition-all',
                        f.pinned
                          ? 'text-accent-ink bg-accent-soft opacity-100'
                          : 'text-ink-3 hover:text-ink-1 hover:bg-sunken opacity-0 group-hover:opacity-100',
                      ].join(' ')}
                    >
                      <Pin className="w-3 h-3" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      title="仅复制到剪贴板"
                      onClick={() => void handleCopyOnly(f)}
                      className="p-1 rounded-btn text-ink-3 hover:text-ink-1 hover:bg-sunken opacity-0 group-hover:opacity-100 transition-all"
                    >
                      <Copy className="w-3 h-3" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      title="移除碎片"
                      onClick={() => void removeFragment(f.id)}
                      className="p-1 rounded-btn text-ink-3 hover:text-danger hover:bg-danger-soft opacity-0 group-hover:opacity-100 transition-all"
                    >
                      <X className="w-3 h-3" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>

                {/* 内容行：图文缩略图或 2 行摘要 */}
                {isImage ? (
                  <div className="mt-1.5 flex items-center gap-2">
                    <img
                      src={assetUrl(f.imagePath)}
                      alt={f.text || '截图'}
                      className="w-[44px] h-[32px] rounded object-cover border border-line shrink-0"
                    />
                    <div className="text-xs text-ink-1 leading-4 line-clamp-2 flex-1">
                      {f.text || '截图碎片'}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 flex items-start justify-between gap-1.5">
                    <div className="text-xs text-ink-1 leading-4 line-clamp-2 flex-1">{f.text}</div>
                    <CornerDownLeft
                      className="w-3 h-3 text-ink-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 底部操作区 */}
      <div className="p-2.5 border-t border-line bg-base/50 space-y-1.5 shrink-0">
        {undoIds && undoIds.length > 0 && (
          <div className="px-2.5 py-1 rounded-btn bg-ink-1 text-bg-elevated text-[11px] flex items-center justify-between">
            <span className="tabular-nums">已清空 {undoIds.length} 条碎片</span>
            <button
              type="button"
              onClick={() => void handleUndoClear()}
              className="text-accent font-medium hover:underline flex items-center gap-0.5"
            >
              <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
              <span>撤销</span>
            </button>
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={consumedCount === 0}
            onClick={() => void window.snapweave.resetConsumed()}
            className="flex-1 py-1 px-1.5 rounded-btn border border-line bg-elevated text-[11px] text-ink-2 hover:border-accent hover:text-ink-1 disabled:opacity-40 flex items-center justify-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
            <span className="tabular-nums truncate">
              重置已贴{consumedCount > 0 ? `(${consumedCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            disabled={ordered.length === 0}
            onClick={() => void handleCopyMerged()}
            className={[
              'flex-1 py-1 px-1.5 rounded-btn border text-[11px] flex items-center justify-center gap-1 transition-colors disabled:opacity-40',
              mergedCopied
                ? 'border-success bg-success-soft text-success font-medium'
                : 'border-line bg-elevated text-ink-2 hover:border-accent hover:text-ink-1',
            ].join(' ')}
          >
            {mergedCopied ? (
              <>
                <Check className="w-3 h-3" strokeWidth={1.75} />
                <span className="truncate">已复制</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" strokeWidth={1.75} />
                <span className="truncate">合并复制</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={live.length === 0}
            onClick={() => void handleClearAll()}
            title="一键清空拾片篮（支持 4 秒内撤销）"
            className="py-1 px-2 rounded-btn border border-line bg-elevated text-[11px] text-ink-2 hover:border-danger hover:text-danger hover:bg-danger-soft/50 disabled:opacity-40 flex items-center justify-center gap-1 transition-colors shrink-0"
          >
            <Trash2 className="w-3 h-3" strokeWidth={1.75} />
            <span>清空</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenStudio}
          className="w-full py-2 rounded-btn bg-accent text-white text-xs font-medium hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span className="tabular-nums">
            一键 AI 合成卡片 {live.length > 0 ? `(${live.length})` : ''} ▸
          </span>
        </button>
      </div>
    </div>
  );
}
