import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AlertCircle,
  AlignLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Minus,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Radio,
  Scan,
  Settings,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useWeaveStore } from '../store/useWeaveStore';
import { serializeCardToHtml, serializeCardToMarkdown } from '../services/serializers';
import {
  extractDomain,
  type BentoPayload,
  type BriefPayload,
  type CardDocument,
  type ComparePayload,
  type Fragment,
  type SynthRecord,
  type SynthRequest,
  type TemplateKind,
  type ThemeName,
  type TracePayload,
} from '../types/schema';
import { CardFrame, getFragmentAssetUrl } from '../components/templates/CardFrame';
import { BentoCard } from '../components/templates/BentoCard';
import { CompareCard } from '../components/templates/CompareCard';
import { BriefCard } from '../components/templates/BriefCard';
import { TraceCard } from '../components/templates/TraceCard';
import { SettingsDrawer } from '../components/controls/SettingsDrawer';

const KIND_ICONS: Record<Fragment['kind'], ReactNode> = {
  text: <AlignLeft className="w-3.5 h-3.5 text-ink-3 shrink-0" strokeWidth={1.75} />,
  rich: <FileText className="w-3.5 h-3.5 text-ink-3 shrink-0" strokeWidth={1.75} />,
  image: <ImageIcon className="w-3.5 h-3.5 text-accent-ink shrink-0" strokeWidth={1.75} />,
  snip: <Scan className="w-3.5 h-3.5 text-accent-ink shrink-0" strokeWidth={1.75} />,
  file: <Paperclip className="w-3.5 h-3.5 text-ink-3 shrink-0" strokeWidth={1.75} />,
};

const TEMPLATES: { key: TemplateKind; label: string; desc: string }[] = [
  { key: 'compare', label: '决策对比表', desc: '比价 · 选型 · 优劣' },
  { key: 'bento', label: 'Bento 便当盒', desc: '多维摘要 · 核心数读' },
  { key: 'brief', label: '一页纸简报', desc: '周报 · 纪要 · 行动' },
  { key: 'trace', label: '溯源脉络卡', desc: '时间线 · 证据链' },
];

const THEMES: { key: ThemeName; label: string; bg: string; accent: string; ring: string }[] = [
  { key: 'paper', label: '暖砂纸感', bg: '#F4F1EA', accent: '#D47424', ring: '#DFD9CC' },
  { key: 'obsidian', label: '曜石暗夜', bg: '#141310', accent: '#E88D38', ring: '#454035' },
  { key: 'swiss', label: '瑞士白', bg: '#FFFFFF', accent: '#DC4C22', ring: '#CCCCC6' },
];

const TWEAK_PRESETS = ['更精炼', '突出数字结论', '犀利客观', '适合发群汇报'] as const;

type ZoomMode = '0.75' | '1' | 'fit';
type CopyFeedbackKey = 'merged' | 'pngClip' | 'pngSave' | 'md' | 'rich';

function TemplateWireframe({ kind, active }: { kind: TemplateKind; active: boolean }) {
  const stroke = active ? 'var(--accent)' : 'var(--ink-3)';
  const soft = active ? 'var(--accent-soft)' : 'var(--bg-sunken)';

  switch (kind) {
    case 'compare':
      return (
        <svg viewBox="0 0 48 32" className="w-11 h-7 shrink-0" fill="none">
          <rect x="1" y="1" width="46" height="30" rx="3" stroke={stroke} strokeWidth="1.25" />
          <rect x="20" y="3" width="12" height="26" rx="1.5" fill={soft} />
          <line x1="5" y1="9" x2="43" y2="9" stroke={stroke} strokeWidth="1.2" />
          <line x1="5" y1="15" x2="43" y2="15" stroke={stroke} strokeWidth="1" strokeOpacity="0.6" />
          <line x1="5" y1="21" x2="43" y2="21" stroke={stroke} strokeWidth="1" strokeOpacity="0.6" />
          <line x1="5" y1="26" x2="43" y2="26" stroke={stroke} strokeWidth="1" strokeOpacity="0.6" />
        </svg>
      );
    case 'bento':
      return (
        <svg viewBox="0 0 48 32" className="w-11 h-7 shrink-0" fill="none">
          <rect x="2" y="2" width="26" height="13" rx="2" fill={soft} stroke={stroke} strokeWidth="1.2" />
          <rect x="31" y="2" width="15" height="13" rx="2" stroke={stroke} strokeWidth="1.2" />
          <rect x="2" y="18" width="15" height="12" rx="2" stroke={stroke} strokeWidth="1.2" />
          <rect x="20" y="18" width="26" height="12" rx="2" fill={soft} stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
    case 'brief':
      return (
        <svg viewBox="0 0 48 32" className="w-11 h-7 shrink-0" fill="none">
          <rect x="1" y="1" width="46" height="30" rx="3" stroke={stroke} strokeWidth="1.25" />
          <line x1="6" y1="7" x2="6" y2="14" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="10" y1="8" x2="38" y2="8" stroke={stroke} strokeWidth="1.4" />
          <line x1="10" y1="13" x2="31" y2="13" stroke={stroke} strokeWidth="1.1" strokeOpacity="0.6" />
          <rect x="6" y="18" width="17" height="5" rx="1" fill={soft} />
          <rect x="25" y="18" width="17" height="5" rx="1" fill={soft} />
          <rect x="6" y="25.5" width="3.5" height="3.5" rx="0.8" stroke={stroke} strokeWidth="1" />
          <line x1="12" y1="27.2" x2="34" y2="27.2" stroke={stroke} strokeWidth="1.1" />
        </svg>
      );
    case 'trace':
      return (
        <svg viewBox="0 0 48 32" className="w-11 h-7 shrink-0" fill="none">
          <line x1="9" y1="4" x2="9" y2="28" stroke={stroke} strokeWidth="1.4" />
          <circle cx="9" cy="7" r="2.2" fill={stroke} />
          <circle cx="9" cy="16" r="2.2" fill={stroke} />
          <circle cx="9" cy="25" r="2.2" fill={stroke} />
          <rect x="15" y="4.5" width="29" height="5" rx="1.5" fill={soft} />
          <rect x="15" y="13.5" width="29" height="5" rx="1.5" stroke={stroke} strokeWidth="1.1" />
          <rect x="15" y="22.5" width="29" height="5" rx="1.5" fill={soft} />
        </svg>
      );
  }
}

export default function StudioApp() {
  const st = useWeaveStore();
  const [template, setTemplate] = useState<TemplateKind>('bento');
  const [tweak, setTweak] = useState('');
  const [historyList, setHistoryList] = useState<SynthRecord[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [fitScale, setFitScale] = useState(1);

  const [showManualInput, setShowManualInput] = useState(false);
  const [manualText, setManualText] = useState('');
  const [addingManual, setAddingManual] = useState(false);

  const [undoIds, setUndoIds] = useState<string[] | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [copiedKey, setCopiedKey] = useState<CopyFeedbackKey | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [savedPngPath, setSavedPngPath] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const canvasViewportRef = useRef<HTMLDivElement>(null);

  const isMac = useMemo(
    () => typeof navigator !== 'undefined' && /mac/i.test(navigator.platform),
    [],
  );

  useEffect(() => {
    void st.hydrate();
    void window.snapweave.listHistory().then((h) => setHistoryList(h));
    const off1 = window.snapweave.onFragmentAdded((f) => st.addFragment(f));
    const off2 = window.snapweave.onSynthChunk((c) => st.appendChunk(c));
    const off3 = window.snapweave.onFragmentRemoved(() => void st.hydrate());
    const off4 = window.snapweave.onStoreSync(() => void st.hydrate());
    return () => {
      off1();
      off2();
      off3();
      off4();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = st.theme;
  }, [st.theme]);

  // 中栏自适应缩放计算
  useEffect(() => {
    const el = canvasViewportRef.current;
    if (!el) return;
    const update = () => {
      const availW = el.clientWidth - 48;
      if (availW > 0) {
        setFitScale(Math.min(1, Math.max(0.55, availW / 720)));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 双向溯源高亮：自动平滑滚动到对应左侧碎片
  useEffect(() => {
    if (st.highlightIndex == null) return;
    listRef.current
      ?.querySelector(`[data-idx="${st.highlightIndex}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [st.highlightIndex]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const live = useMemo(() => st.basket.filter((f) => !f.archived), [st.basket]);
  const selectedLive = useMemo(
    () => (st.selected.size > 0 ? live.filter((f) => st.selected.has(f.id)) : live),
    [live, st.selected],
  );
  const effectiveIds = useMemo(() => selectedLive.map((f) => f.id), [selectedLive]);

  const triggerFeedback = (key: CopyFeedbackKey) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setCopiedKey(key);
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedKey(null);
    }, 1500);
  };

  async function runSynthWithTemplate(targetTemplate = template) {
    if (effectiveIds.length < 2 || effectiveIds.length > 15) {
      st.failSynth(`需要 2–15 条碎片，当前 ${effectiveIds.length} 条`);
      return;
    }
    setSavedPngPath(null);
    st.startSynth();
    const usedFrags = [...selectedLive];
    const req: SynthRequest = {
      fragmentIds: effectiveIds,
      template: targetTemplate,
      theme: st.theme,
      tweak: tweak.trim() || undefined,
      model: st.settings.textModel,
    };
    const res = await window.snapweave.runSynth(req);
    if (res.ok) {
      st.finishSynth(res.card, usedFrags);
      void window.snapweave.listHistory().then((h) => setHistoryList(h));
    } else {
      st.failSynth(res.error || '合成失败');
    }
  }

  const handleTemplateSelect = (nextTpl: TemplateKind) => {
    setTemplate(nextTpl);
    setSavedPngPath(null);
    const hitCache = st.switchCachedTemplate(nextTpl);
    if (!hitCache && st.card && effectiveIds.length >= 2 && effectiveIds.length <= 15 && st.streaming === null) {
      void runSynthWithTemplate(nextTpl);
    }
  };

  const handleTogglePin = async (frag: Fragment) => {
    await st.togglePin(frag.id);
  };

  const handleMoveFragment = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= live.length) return;
    const ids = live.map((f) => f.id);
    const [item] = ids.splice(index, 1);
    ids.splice(target, 0, item);
    await st.reorderBasket(ids);
  };

  const handleClearBasket = async () => {
    if (live.length === 0) return;
    const archivedIds = await st.clearBasket();
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoIds(archivedIds);
    undoTimerRef.current = setTimeout(() => {
      setUndoIds(null);
    }, 5000);
  };

  const handleUndoClear = async () => {
    if (!undoIds || undoIds.length === 0) return;
    const idsToRestore = undoIds;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoIds(null);
    await st.undoClearBasket(idsToRestore);
  };

  const handleAddManualFragment = async () => {
    const text = manualText.trim();
    if (!text || addingManual) return;
    setAddingManual(true);
    try {
      await st.addManualFragment(text);
      setManualText('');
      setShowManualInput(false);
    } finally {
      setAddingManual(false);
    }
  };

  const handleInlineEdit = (patch: Partial<Pick<CardDocument, 'title' | 'subtitle'>>) => {
    if (!st.card) return;
    st.updateCardInline(patch);
  };

  const handleCopyMerged = async () => {
    if (effectiveIds.length === 0) return;
    await window.snapweave.copyMergedFragments(effectiveIds);
    triggerFeedback('merged');
  };

  const handleExportPng = async (mode: 'pngClip' | 'pngSave') => {
    if (!st.card || exportingPng) return;
    setExportingPng(true);
    try {
      const res = await window.snapweave.exportCardPng(
        st.card,
        st.theme,
        st.cardFrags,
        st.settings.showWatermark,
      );
      if (res.ok) {
        setSavedPngPath(res.filePath);
        triggerFeedback(mode);
      }
    } finally {
      setExportingPng(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!st.card) return;
    const md = serializeCardToMarkdown(st.card, st.cardFrags);
    await window.snapweave.copyRichClipboard('', md);
    triggerFeedback('md');
  };

  const handleCopyRichHtml = async () => {
    if (!st.card) return;
    const md = serializeCardToMarkdown(st.card, st.cardFrags);
    const html = serializeCardToHtml(st.card, st.cardFrags);
    await window.snapweave.copyRichClipboard(html, md);
    triggerFeedback('rich');
  };

  const applyTweakPreset = (preset: string) => {
    setTweak((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return preset;
      if (trimmed.includes(preset)) return trimmed;
      return `${trimmed}，${preset}`;
    });
  };

  const activeScale = zoomMode === 'fit' ? fitScale : Number(zoomMode);

  return (
    <div className="h-full flex flex-col bg-base text-ink-1">
      {/* 顶部跨平台通栏 Header (42px) */}
      <header
        className={[
          'h-[42px] shrink-0 flex items-center justify-between pr-3 border-b border-line bg-elevated/90',
          isMac ? 'pl-20' : 'pl-4',
        ].join(' ')}
        style={{ WebkitAppRegion: 'drag' } as CSSProperties}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-tight text-ink-1">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-accent inline-block" />
            <span>拾片</span>
            <span className="font-mono text-[11px] font-normal text-ink-3">SnapWeave</span>
          </div>

          <button
            type="button"
            onClick={() => void st.setCollectMode(!st.settings.collectMode)}
            style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            className={[
              'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-pill text-[11px] font-medium border transition-colors cursor-pointer',
              st.settings.collectMode
                ? 'bg-accent-soft text-accent-ink border-accent/40'
                : 'bg-base text-ink-3 border-line hover:border-line-strong hover:text-ink-2',
            ].join(' ')}
            title="点击切换连采模式"
          >
            <Radio
              className={[
                'w-3 h-3',
                st.settings.collectMode ? 'text-accent animate-pulse' : 'text-ink-3',
              ].join(' ')}
              strokeWidth={1.75}
            />
            <span>{st.settings.collectMode ? '连采模式开启中' : '双击复制采集'}</span>
          </button>
        </div>

        <div
          className="flex items-center gap-1.5"
          style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
        >
          <button
            type="button"
            onClick={() => {
              void window.snapweave.listHistory().then((h) => setHistoryList(h));
              setShowHistory(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-btn text-xs text-ink-2 hover:text-ink-1 hover:bg-hover border border-transparent hover:border-line transition-colors tabular-nums"
          >
            <History className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>历史卡片 ({historyList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-btn text-xs text-ink-2 hover:text-ink-1 hover:bg-hover border border-transparent hover:border-line transition-colors"
          >
            <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>偏好设置</span>
          </button>

          {!isMac && (
            <div className="flex items-center gap-0.5 ml-2 pl-2 border-l border-line">
              <button
                type="button"
                onClick={() => void window.snapweave.windowControl('min')}
                className="p-1.5 rounded-btn text-ink-2 hover:bg-hover hover:text-ink-1 transition-colors"
                title="最小化"
              >
                <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => void window.snapweave.windowControl('max')}
                className="p-1.5 rounded-btn text-ink-2 hover:bg-hover hover:text-ink-1 transition-colors"
                title="最大化"
              >
                <Square className="w-3 h-3" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => void window.snapweave.windowControl('close')}
                className="p-1.5 rounded-btn text-ink-2 hover:bg-danger hover:text-white transition-colors"
                title="关闭窗口"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 三栏主工作台 */}
      <div className="flex-1 flex min-h-0">
        {/* 左栏：碎片与快贴管理池 (300px) */}
        <aside className="w-[300px] shrink-0 border-r border-line flex flex-col bg-base relative">
          {/* 左栏顶部工具条 */}
          <div className="px-3 py-2 border-b border-line flex items-center justify-between gap-1 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-ink-2 tabular-nums">
                已选 {effectiveIds.length}/{live.length} 条
              </span>
              {live.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    st.selected.size === live.length ? st.clearSelection() : st.selectAll()
                  }
                  className="text-accent-ink hover:underline shrink-0"
                >
                  {st.selected.size === live.length ? '取消' : '全选'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowManualInput((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-btn border border-line bg-elevated text-[11px] text-ink-1 hover:border-accent hover:text-accent-ink transition-colors"
                title="手动新建文本碎片"
              >
                <Plus className="w-3 h-3" strokeWidth={1.75} />
                <span>新建</span>
              </button>
              <button
                type="button"
                disabled={live.length === 0}
                onClick={() => void handleClearBasket()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-btn border border-line bg-elevated text-[11px] text-ink-2 hover:border-danger hover:text-danger disabled:opacity-40 transition-colors"
                title="归档清空当前碎片池（5 秒内可撤销）"
              >
                <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                <span>清空</span>
              </button>
            </div>
          </div>

          {/* 内联新建文本碎片输入框 */}
          {showManualInput && (
            <div className="p-2.5 border-b border-line bg-elevated space-y-2">
              <textarea
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddManualFragment();
                  }
                }}
                rows={3}
                placeholder="输入或粘贴文本碎片内容… (Cmd/Ctrl + Enter 添加)"
                className="w-full bg-base border border-line rounded-btn p-2 text-xs text-ink-1 outline-none focus:border-accent resize-none"
                autoFocus
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowManualInput(false);
                    setManualText('');
                  }}
                  className="px-2.5 py-1 rounded-btn text-[11px] text-ink-3 hover:text-ink-1"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!manualText.trim() || addingManual}
                  onClick={() => void handleAddManualFragment()}
                  className="px-2.5 py-1 rounded-btn bg-accent text-white text-[11px] font-medium disabled:opacity-50"
                >
                  {addingManual ? '添加中…' : '添加到篮子'}
                </button>
              </div>
            </div>
          )}

          {/* 碎片卡片列表 */}
          <div ref={listRef} className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {live.length === 0 && (
              <div className="px-4 py-12 text-center space-y-2">
                <Layers className="w-7 h-7 text-ink-3/60 mx-auto" strokeWidth={1.5} />
                <p className="text-xs text-ink-3 leading-relaxed">
                  跨窗口双击复制，或按快捷键截图，碎片会自动出现在这里。
                </p>
              </div>
            )}

            {live.map((f, i) => {
              const isHighlighted = st.highlightIndex === i + 1;
              const isSelected = st.selected.has(f.id);
              const imgUrl =
                (f.kind === 'image' || f.kind === 'snip') && f.imagePath
                  ? getFragmentAssetUrl(f.imagePath)
                  : null;
              const domainLabel = f.source.domain || extractDomain(f.source.url);
              const safeExternalUrl =
                f.source.url && /^https?:\/\//i.test(f.source.url.trim())
                  ? f.source.url.trim()
                  : null;

              return (
                <div
                  key={f.id}
                  data-idx={i + 1}
                  onClick={() => st.toggleSelect(f.id)}
                  onMouseEnter={() => st.card && st.setHighlight(i + 1)}
                  onMouseLeave={() => st.card && st.setHighlight(null)}
                  className={[
                    'group bg-elevated border rounded-item p-2.5 cursor-pointer transition-all duration-200',
                    isHighlighted
                      ? 'border-accent bg-accent-soft/50 ring-2 ring-accent/60 shadow-card animate-pulse'
                      : isSelected
                        ? 'border-accent shadow-card'
                        : 'border-line hover:border-line-strong',
                    f.pastedAt !== null && !f.pinned && !isHighlighted ? 'opacity-80' : '',
                  ].join(' ')}
                >
                  {/* 碎片头部元信息 + 置顶/排序/删除 */}
                  <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
                    <span className="font-mono font-semibold text-accent-ink tabular-nums">
                      [{i + 1}]
                    </span>
                    {KIND_ICONS[f.kind]}
                    <span className="truncate text-ink-2 font-medium">
                      {f.source.appName || '本地记录'}
                    </span>

                    {f.pastedAt !== null && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-pill bg-success-soft text-success text-[10px] font-medium shrink-0">
                        <Check className="w-2.5 h-2.5" strokeWidth={2} />
                        已贴
                      </span>
                    )}

                    <div
                      className="ml-auto flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(f)}
                        title={f.pinned ? '取消置顶' : '置顶固定（消耗模式下免疫置灰）'}
                        className={[
                          'p-1 rounded transition-colors',
                          f.pinned
                            ? 'text-accent-ink bg-accent-soft'
                            : 'text-ink-3 opacity-60 group-hover:opacity-100 hover:bg-hover hover:text-ink-1',
                        ].join(' ')}
                      >
                        <Pin className="w-3 h-3" strokeWidth={1.75} />
                      </button>

                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={() => void handleMoveFragment(i, -1)}
                        title="上移顺序"
                        className="p-0.5 rounded text-ink-3 opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-ink-1 disabled:opacity-20 transition-all"
                      >
                        <ChevronUp className="w-3 h-3" strokeWidth={1.75} />
                      </button>

                      <button
                        type="button"
                        disabled={i === live.length - 1}
                        onClick={() => void handleMoveFragment(i, 1)}
                        title="下移顺序"
                        className="p-0.5 rounded text-ink-3 opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-ink-1 disabled:opacity-20 transition-all"
                      >
                        <ChevronDown className="w-3 h-3" strokeWidth={1.75} />
                      </button>

                      <button
                        type="button"
                        onClick={() => void st.removeFragment(f.id)}
                        title="删除碎片"
                        className="p-0.5 rounded text-ink-3 opacity-60 group-hover:opacity-100 hover:text-danger transition-colors"
                      >
                        <X className="w-3 h-3" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>

                  {/* 截图/图片缩略图 */}
                  {imgUrl && (
                    <img
                      src={imgUrl}
                      alt={f.text || `截图 #${i + 1}`}
                      className="mt-1.5 max-h-28 w-full object-cover rounded border border-line"
                    />
                  )}

                  {/* 文本摘要 */}
                  <p className="text-[12.5px] leading-[1.5] text-ink-1 mt-1.5 line-clamp-2 break-words">
                    {f.text?.trim() || (imgUrl ? `屏幕截图 #${i + 1}` : '空白碎片')}
                  </p>

                  {/* 底部域名胶囊 + 时间 */}
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] text-ink-3">
                    {domainLabel ? (
                      safeExternalUrl ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void window.snapweave.openExternal(safeExternalUrl);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-pill bg-base border border-line text-ink-2 hover:border-accent hover:text-accent-ink truncate max-w-[180px] transition-colors"
                          title={safeExternalUrl}
                        >
                          <span className="truncate">{domainLabel}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" strokeWidth={1.75} />
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-pill bg-base border border-line text-ink-2 truncate max-w-[180px]">
                          {domainLabel}
                        </span>
                      )
                    ) : (
                      <span />
                    )}

                    <span className="font-mono tabular-nums shrink-0">
                      {new Date(f.collectedAt).toLocaleTimeString('zh-CN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 5 秒撤销清空吐司 */}
          {undoIds && undoIds.length > 0 && (
            <div className="mx-2.5 mb-2 px-3 py-2 rounded-item bg-ink-1 text-elevated shadow-pop flex items-center justify-between gap-2 text-xs">
              <span className="truncate tabular-nums">已清空 {undoIds.length} 条碎片</span>
              <button
                type="button"
                onClick={() => void handleUndoClear()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-btn bg-accent text-white font-medium shrink-0 hover:opacity-90"
              >
                <Undo2 className="w-3 h-3" strokeWidth={1.75} />
                <span>撤销清空</span>
              </button>
            </div>
          )}

          {/* 左栏底部合并复制快捷条 */}
          <div className="p-2.5 border-t border-line bg-elevated/60">
            <button
              type="button"
              disabled={effectiveIds.length === 0}
              onClick={() => void handleCopyMerged()}
              className={[
                'w-full py-2 px-3 rounded-btn border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40',
                copiedKey === 'merged'
                  ? 'border-success bg-success-soft text-success'
                  : 'border-line bg-elevated text-ink-1 hover:border-accent hover:text-accent-ink',
              ].join(' ')}
            >
              {copiedKey === 'merged' ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>已复制选中原文</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>合并复制选中原文 ({effectiveIds.length})</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* 中栏：桌垫质感实时画布 */}
        <main
          ref={canvasViewportRef}
          className="flex-1 min-w-0 bg-sunken flex flex-col overflow-hidden"
        >
          {/* 顶部悬浮迷你栏 */}
          <div className="h-10 shrink-0 px-5 border-b border-line/70 bg-sunken/90 flex items-center justify-between gap-4 text-xs">
            <div className="inline-flex items-center rounded-btn border border-line bg-elevated p-0.5">
              {(
                [
                  { id: '0.75', label: '75%' },
                  { id: '1', label: '100%' },
                  { id: 'fit', label: '自适应' },
                ] as { id: ZoomMode; label: string }[]
              ).map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setZoomMode(z.id)}
                  className={[
                    'px-2.5 py-0.5 rounded-[4px] text-[11px] font-medium tabular-nums transition-colors',
                    zoomMode === z.id
                      ? 'bg-accent-soft text-accent-ink'
                      : 'text-ink-2 hover:text-ink-1',
                  ].join(' ')}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1.5 text-[11px] text-ink-3 truncate">
              <Pencil className="w-3 h-3 text-accent-ink shrink-0" strokeWidth={1.75} />
              <span>点击卡片标题或副标题可直接原地微调，无需重新消耗 AI</span>
            </div>
          </div>

          {/* 画布滚动区 */}
          <div className="flex-1 overflow-y-auto overflow-x-auto p-6">
            {st.streaming !== null ? (
              <div
                className="mx-auto bg-elevated rounded-card shadow-card border border-line p-12"
                style={{ width: 720 }}
              >
                <div className="h-1.5 bg-accent rounded-full mb-8" />
                <div className="flex items-center gap-2 text-xs text-accent-ink font-medium mb-5">
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                  <span>正在按「{TEMPLATES.find((t) => t.key === template)?.label}」提炼重组信息…</span>
                </div>
                <div className="space-y-3">
                  {[82, 64, 92, 48].map((w, idx) => (
                    <div
                      key={idx}
                      className="h-4 bg-sunken rounded animate-pulse"
                      style={{ width: `${w}%`, animationDelay: `${idx * 120}ms` }}
                    />
                  ))}
                </div>
                {st.streaming && (
                  <pre className="mt-6 p-3 rounded-item bg-base border border-line font-mono text-[11px] text-ink-3 whitespace-pre-wrap break-all max-h-40 overflow-hidden">
                    {st.streaming}
                  </pre>
                )}
              </div>
            ) : st.card ? (
              <div className="flex justify-center">
                <div
                  style={{
                    width: 720,
                    transform: activeScale !== 1 ? `scale(${activeScale})` : undefined,
                    transformOrigin: 'top center',
                  }}
                >
                  <CardFrame
                    doc={st.card}
                    fragments={st.cardFrags}
                    showWatermark={st.settings.showWatermark}
                    editable
                    onEditTitle={(title) => handleInlineEdit({ title })}
                    onEditSubtitle={(subtitle) => handleInlineEdit({ subtitle })}
                    onRef={st.setHighlight}
                  >
                    {st.card.template === 'bento' && (
                      <BentoCard
                        payload={st.card.payload as BentoPayload}
                        fragments={st.cardFrags}
                        onRef={st.setHighlight}
                      />
                    )}
                    {st.card.template === 'compare' && (
                      <CompareCard
                        payload={st.card.payload as ComparePayload}
                        fragments={st.cardFrags}
                        onRef={st.setHighlight}
                      />
                    )}
                    {st.card.template === 'brief' && (
                      <BriefCard
                        payload={st.card.payload as BriefPayload}
                        fragments={st.cardFrags}
                        onRef={st.setHighlight}
                      />
                    )}
                    {st.card.template === 'trace' && (
                      <TraceCard
                        payload={st.card.payload as TracePayload}
                        fragments={st.cardFrags}
                        onRef={st.setHighlight}
                      />
                    )}
                  </CardFrame>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center">
                <div
                  className="bg-elevated rounded-card shadow-card border border-line p-12 text-center"
                  style={{ width: Math.min(720, Math.round(720 * activeScale)) }}
                >
                  <div className="h-1.5 bg-accent rounded-full mb-8" />
                  <Sparkles className="w-7 h-7 text-accent mx-auto mb-3" strokeWidth={1.75} />
                  <h1 className="font-serif text-[24px] font-bold text-ink-1">
                    选择 2–15 条碎片，点击右侧模板开始合成
                  </h1>
                  <p className="text-sm text-ink-3 mt-2.5 tabular-nums">
                    当前已选 {effectiveIds.length} 条碎片 · 合成过程不会清空左侧碎片池
                  </p>
                  {st.synthError && (
                    <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn bg-danger-soft text-danger text-xs">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{st.synthError}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>

        {/* 右栏：模板视觉选择器与四路复制台 (320px) */}
        <aside className="w-[320px] shrink-0 border-l border-line bg-base flex flex-col overflow-y-auto p-4 space-y-5">
          {/* 1. 2x2 模板视觉选择器 */}
          <section>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-3 mb-2">
              卡片版式模板
            </div>
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATES.map((t) => {
                const active = template === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => handleTemplateSelect(t.key)}
                    className={[
                      'flex flex-col items-start gap-1.5 p-2.5 rounded-item border text-left transition-all',
                      active
                        ? 'border-accent bg-accent-soft/45 shadow-sm'
                        : 'border-line bg-elevated hover:border-line-strong',
                    ].join(' ')}
                  >
                    <TemplateWireframe kind={t.key} active={active} />
                    <div>
                      <div
                        className={[
                          'text-xs font-semibold',
                          active ? 'text-accent-ink' : 'text-ink-1',
                        ].join(' ')}
                      >
                        {t.label}
                      </div>
                      <div className="text-[10.5px] text-ink-3 mt-0.5">{t.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. 纸张主题色圆环 & 品牌角标开关 */}
          <section className="space-y-3 pt-1 border-t border-line">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                纸张主题
              </span>
              <div className="flex items-center gap-2">
                {THEMES.map((t) => {
                  const active = st.theme === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        st.setTheme(t.key);
                        void st.patchSettings({ theme: t.key });
                      }}
                      title={t.label}
                      className={[
                        'inline-flex items-center gap-1.5 px-2 py-1 rounded-pill border text-[11px] transition-all',
                        active
                          ? 'border-accent bg-accent-soft/50 text-accent-ink font-medium'
                          : 'border-line bg-elevated text-ink-2 hover:border-line-strong',
                      ].join(' ')}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border shrink-0 flex items-center justify-center"
                        style={{ backgroundColor: t.bg, borderColor: t.ring }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: t.accent }}
                        />
                      </span>
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-xs text-ink-2 cursor-pointer">
              <span>显示底部「拾片」品牌角标</span>
              <button
                type="button"
                role="switch"
                aria-checked={st.settings.showWatermark}
                onClick={() =>
                  void st.patchSettings({ showWatermark: !st.settings.showWatermark })
                }
                className={[
                  'w-9 h-5 rounded-pill p-0.5 transition-colors shrink-0',
                  st.settings.showWatermark ? 'bg-accent' : 'bg-line-strong',
                ].join(' ')}
              >
                <span
                  className={[
                    'block w-4 h-4 rounded-full bg-white shadow-sm transition-transform',
                    st.settings.showWatermark ? 'translate-x-4' : 'translate-x-0',
                  ].join(' ')}
                />
              </button>
            </label>
          </section>

          {/* 3. AI 意图微调 & 合成触发 */}
          <section className="space-y-2.5 pt-1 border-t border-line">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
              AI 意图微调
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TWEAK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyTweakPreset(preset)}
                  className="px-2 py-0.5 rounded-pill border border-line bg-elevated text-[11px] text-ink-2 hover:border-accent hover:text-accent-ink transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              value={tweak}
              onChange={(e) => setTweak(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runSynthWithTemplate();
              }}
              className="w-full bg-elevated border border-line rounded-btn px-2.5 py-2 text-xs text-ink-1 outline-none focus:border-accent transition-colors"
              placeholder="输入额外微调要求，如：突出报价差异…"
            />

            <button
              type="button"
              onClick={() => void runSynthWithTemplate()}
              disabled={st.streaming !== null}
              className="w-full py-2.5 px-3 rounded-btn bg-accent text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50 transition-opacity shadow-sm"
            >
              {st.streaming !== null ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  <span>正在合成中…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{st.card ? '重新合成当前卡片' : '开始 AI 合成卡片'}</span>
                </>
              )}
            </button>

            {st.synthError && st.card && (
              <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-btn bg-danger-soft text-danger text-[11px]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{st.synthError}</span>
              </div>
            )}
          </section>

          {/* 4. 四路复制与导出交付区 */}
          <section className="space-y-2 pt-1 border-t border-line mt-auto">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
              交付与四路复制
            </div>

            <button
              type="button"
              disabled={!st.card || exportingPng}
              onClick={() => void handleExportPng('pngClip')}
              className={[
                'w-full py-2.5 px-3 rounded-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-40',
                copiedKey === 'pngClip'
                  ? 'bg-success text-white'
                  : 'bg-ink-1 text-elevated hover:opacity-90',
              ].join(' ')}
            >
              {copiedKey === 'pngClip' ? (
                <>
                  <Check className="w-4 h-4" strokeWidth={2} />
                  <span>已复制超清图，去微信粘贴吧！</span>
                </>
              ) : exportingPng ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                  <span>正在渲染 3x 超清图…</span>
                </>
              ) : (
                <>
                  <ImageIcon className="w-4 h-4" strokeWidth={1.75} />
                  <span>复制 3x 超清卡片图</span>
                </>
              )}
            </button>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!st.card || exportingPng}
                onClick={() => void handleExportPng('pngSave')}
                className={[
                  'py-2 px-1.5 rounded-btn border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-40',
                  copiedKey === 'pngSave'
                    ? 'border-success bg-success-soft text-success'
                    : 'border-line bg-elevated text-ink-2 hover:border-accent hover:text-ink-1',
                ].join(' ')}
              >
                {copiedKey === 'pngSave' ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>已存盘</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>存 PNG</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!st.card}
                onClick={() => void handleCopyMarkdown()}
                className={[
                  'py-2 px-1.5 rounded-btn border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-40',
                  copiedKey === 'md'
                    ? 'border-success bg-success-soft text-success'
                    : 'border-line bg-elevated text-ink-2 hover:border-accent hover:text-ink-1',
                ].join(' ')}
              >
                {copiedKey === 'md' ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>已复制</span>
                  </>
                ) : (
                  <>
                    <FileCode className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>复制 MD</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!st.card}
                onClick={() => void handleCopyRichHtml()}
                className={[
                  'py-2 px-1.5 rounded-btn border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors disabled:opacity-40',
                  copiedKey === 'rich'
                    ? 'border-success bg-success-soft text-success'
                    : 'border-line bg-elevated text-ink-2 hover:border-accent hover:text-ink-1',
                ].join(' ')}
              >
                {copiedKey === 'rich' ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>已复制</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>复制富文本</span>
                  </>
                )}
              </button>
            </div>

            {savedPngPath && (
              <div
                className="px-2.5 py-1.5 rounded-btn bg-elevated border border-line text-[10.5px] font-mono text-ink-3 truncate"
                title={savedPngPath}
              >
                已保存：{savedPngPath}
              </div>
            )}

            <div className="text-[11px] text-ink-3 pt-1 flex items-center justify-between">
              <span>
                模型：{st.settings.provider === 'mock' ? 'Mock 演示' : st.settings.textModel}
              </span>
              <span className="font-mono">2160px · 3x</span>
            </div>
          </section>
        </aside>
      </div>

      {/* 右侧滑出历史卡片抽屉 */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="flex-1 bg-ink-1/20 backdrop-blur-[1px]"
            onClick={() => setShowHistory(false)}
          />
          <aside className="w-[380px] max-w-full h-full bg-elevated border-l border-line shadow-pop flex flex-col">
            <div className="h-12 shrink-0 px-5 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-1">
                <History className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
                <span>历史合成快照 ({historyList.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="p-1.5 rounded-btn text-ink-3 hover:text-ink-1 hover:bg-hover transition-colors"
                title="关闭历史抽屉"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {historyList.length === 0 ? (
                <div className="py-14 text-center text-xs text-ink-3">
                  暂无历史合成记录，完成一次合成后会自动保存在这里。
                </div>
              ) : (
                historyList.map((r) => {
                  const tplLabel =
                    TEMPLATES.find((t) => t.key === r.card.template)?.label ?? r.card.template;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        st.loadRecord(r.card, r.fragmentSnapshot);
                        st.setTheme(r.theme);
                        setTemplate(r.card.template);
                        setSavedPngPath(r.exportPath ?? null);
                        setShowHistory(false);
                      }}
                      className="w-full text-left p-3 rounded-item bg-base border border-line hover:border-accent hover:bg-hover/60 transition-all space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-pill bg-accent-soft text-accent-ink text-[10.5px] font-medium">
                          {tplLabel}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-3 tabular-nums">
                          {new Date(r.createdAt).toLocaleString('zh-CN', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-ink-1 line-clamp-2">
                        {r.card.title}
                      </div>
                      <div className="text-[11px] text-ink-3 tabular-nums">
                        快照包含 {r.fragmentSnapshot.length} 条碎片 · 主题 {r.theme}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* 右侧滑出偏好与模型设置抽屉 */}
      <SettingsDrawer open={showSettings} onClose={() => setShowSettings(false)} />
    </div>
  );
}
