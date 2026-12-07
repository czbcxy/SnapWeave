import { useEffect, useRef, type ReactNode } from 'react';
import type { CardDocument, Fragment, TemplateKind } from '../../types/schema';

const TEMPLATE_EYEBROW: Record<TemplateKind, string> = {
  compare: 'DECISION MATRIX · 决策横评',
  bento: 'BENTO DIGEST · 多维摘要',
  brief: 'EXECUTIVE BRIEF · 一页简报',
  trace: 'EVIDENCE TRACE · 溯源脉络',
};

/** 将碎片相对图片路径转为安全的 weave-asset:// URL */
export function getFragmentAssetUrl(imagePath?: string): string | null {
  if (!imagePath) return null;
  const clean = imagePath.trim().replace(/^\/+/, '');
  if (!clean) return null;
  return `weave-asset://${clean}`;
}

/** 按 1-based 索引安全查找碎片 */
export function getFragmentByRef(fragments: Fragment[] | undefined, ref: number | undefined): Fragment | undefined {
  if (!fragments || !ref || ref < 1 || ref > fragments.length) return undefined;
  return fragments[ref - 1];
}

function getSourceCapsuleLabel(f: Fragment): string {
  return f.source.domain || f.source.appName || '本地记录';
}

/** 引用角标：superscript 数字，hover/click 触发溯源高亮 */
export function Refs({ refs, onRef }: { refs: number[]; onRef?: (i: number | null) => void }) {
  if (!refs || !refs.length) return null;
  return (
    <sup className="ml-0.5 font-mono text-[10.5px] text-accent-ink tabular-nums select-none">
      {refs.map((r) => (
        <button
          key={r}
          type="button"
          className="hover:bg-accent-soft rounded-sm px-0.5 cursor-pointer transition-colors"
          onMouseEnter={() => onRef?.(r)}
          onMouseLeave={() => onRef?.(null)}
          onClick={(e) => {
            e.stopPropagation();
            onRef?.(r);
          }}
        >
          [{r}]
        </button>
      ))}
    </sup>
  );
}

export interface CardFrameProps {
  doc: CardDocument;
  fragments?: Fragment[];
  showWatermark?: boolean;
  editable?: boolean;
  onEditTitle?: (t: string) => void;
  onEditSubtitle?: (s: string) => void;
  onRef?: (i: number | null) => void;
  children: ReactNode;
}

/** 卡片通用外框：6px 顶部品牌色条 + 杂志元眉 + 真实来源胶囊 + 克制角标 */
export function CardFrame({
  doc,
  fragments,
  showWatermark = true,
  editable = false,
  onEditTitle,
  onEditSubtitle,
  onRef,
  children,
}: CardFrameProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const subtitleRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (titleRef.current && document.activeElement !== titleRef.current) {
      titleRef.current.textContent = doc.title;
    }
  }, [doc.title]);

  useEffect(() => {
    if (subtitleRef.current && document.activeElement !== subtitleRef.current) {
      subtitleRef.current.textContent = doc.subtitle ?? '';
    }
  }, [doc.subtitle]);

  const dateLabel = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const handleTitleBlur = () => {
    if (!editable || !onEditTitle || !titleRef.current) return;
    const next = titleRef.current.textContent?.trim() ?? '';
    if (next && next !== doc.title) {
      onEditTitle(next);
    } else if (!next) {
      titleRef.current.textContent = doc.title;
    }
  };

  const handleSubtitleBlur = () => {
    if (!editable || !onEditSubtitle || !subtitleRef.current) return;
    const next = subtitleRef.current.textContent?.trim() ?? '';
    if (next !== (doc.subtitle ?? '')) {
      onEditSubtitle(next);
    }
  };

  return (
    <div
      className="bg-elevated rounded-card shadow-card overflow-hidden text-left border border-line/70"
      style={{
        backgroundImage:
          'radial-gradient(rgba(140, 133, 120, 0.04) 1px, transparent 0)',
        backgroundSize: '18px 18px',
      }}
    >
      <div className="h-1.5 bg-accent" />
      <div style={{ padding: '44px 48px 36px' }}>
        {/* 杂志顶部元眉 */}
        <div className="flex items-center justify-between text-[11px] font-mono tracking-wider text-ink-3 mb-3">
          <span className="uppercase">{TEMPLATE_EYEBROW[doc.template]}</span>
          <span className="tabular-nums">{dateLabel}</span>
        </div>

        {/* 主标题与副标题（支持原地轻编辑） */}
        <h1
          ref={titleRef}
          contentEditable={editable}
          suppressContentEditableWarning
          onBlur={handleTitleBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              titleRef.current?.blur();
            }
          }}
          title={editable ? '点击原地微调标题' : undefined}
          className={[
            'font-serif text-[28px] font-bold leading-[1.3] text-ink-1 select-text',
            editable
              ? 'outline-none rounded-btn px-1 -mx-1 hover:bg-hover/60 focus:bg-accent-soft/25 focus:ring-1 focus:ring-accent/50 transition-colors cursor-text'
              : '',
          ].join(' ')}
        >
          {doc.title}
        </h1>

        {(doc.subtitle || editable) && (
          <p
            ref={subtitleRef}
            contentEditable={editable}
            suppressContentEditableWarning
            onBlur={handleSubtitleBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                subtitleRef.current?.blur();
              }
            }}
            data-placeholder={editable ? '点击添加副标题…' : undefined}
            title={editable ? '点击原地微调副标题' : undefined}
            className={[
              'text-[14px] leading-relaxed text-ink-2 mt-1.5 select-text',
              editable
                ? 'outline-none rounded-btn px-1 -mx-1 hover:bg-hover/60 focus:bg-accent-soft/25 focus:ring-1 focus:ring-accent/50 transition-colors cursor-text empty:before:content-[attr(data-placeholder)] empty:before:text-ink-3/60'
                : '',
            ].join(' ')}
          >
            {doc.subtitle ?? ''}
          </p>
        )}

        <div className="mt-7">{children}</div>

        {/* 底部真实来源胶囊 + 品牌角标 */}
        <footer className="mt-8 pt-4 border-t border-line flex items-end justify-between gap-4 text-[11px] text-ink-3">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-ink-3 mr-0.5 shrink-0">来源依据：</span>
            {fragments && fragments.length > 0 ? (
              fragments.map((f, idx) => (
                <button
                  key={f.id || idx}
                  type="button"
                  onMouseEnter={() => onRef?.(idx + 1)}
                  onMouseLeave={() => onRef?.(null)}
                  onClick={() => onRef?.(idx + 1)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-pill bg-base border border-line text-[11px] text-ink-2 hover:border-accent hover:text-accent-ink transition-colors tabular-nums"
                >
                  <span className="font-mono text-accent-ink font-medium">[{idx + 1}]</span>
                  <span className="max-w-[130px] truncate">{getSourceCapsuleLabel(f)}</span>
                </button>
              ))
            ) : (
              <span className="tabular-nums">
                {doc.citedIds.length ? doc.citedIds.map((_, i) => `[${i + 1}]`).join(' ') : '—'}
              </span>
            )}
          </div>

          {showWatermark !== false && (
            <span className="shrink-0 flex items-center gap-1.5 pb-0.5">
              <span className="inline-block w-2 h-2 bg-accent rounded-[1px]" />
              <span className="text-ink-2 font-medium">拾片</span>
              <span className="font-mono text-[10.5px] text-ink-3">SnapWeave</span>
            </span>
          )}
        </footer>
      </div>
    </div>
  );
}
