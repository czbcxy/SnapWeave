import type { ReactNode } from 'react';
import type { CardDocument } from '../../types/schema';

/** 引用角标：superscript 数字，hover/click 触发溯源高亮 */
export function Refs({ refs, onRef }: { refs: number[]; onRef?: (i: number | null) => void }) {
  if (!refs.length) return null;
  return (
    <sup className="ml-0.5 font-mono text-xs text-accent-ink">
      {refs.map((r) => (
        <button
          key={r}
          className="hover:bg-accent-soft rounded-sm px-0.5 cursor-pointer"
          onMouseEnter={() => onRef?.(r)}
          onMouseLeave={() => onRef?.(null)}
          onClick={() => onRef?.(r)}
        >
          {r}
        </button>
      ))}
    </sup>
  );
}

/** 卡片通用外框：6px 顶部色条 + 右下品牌角标（唯一品牌露出位） */
export function CardFrame({ doc, children }: { doc: CardDocument; children: ReactNode }) {
  return (
    <div className="bg-elevated rounded-card shadow-card overflow-hidden text-left">
      <div className="h-1.5 bg-accent" />
      <div className="px-12 pt-10 pb-8">
        <h1 className="font-serif text-xxl leading-tight text-ink-1">{doc.title}</h1>
        {doc.subtitle && <p className="text-sm text-ink-3 mt-1">{doc.subtitle}</p>}
        <div className="mt-6">{children}</div>
        <footer className="mt-8 pt-4 border-t border-line flex items-center justify-between text-xs text-ink-3">
          <span>
            来源 {doc.citedIds.length ? doc.citedIds.map((_, i) => `${i + 1}`).join(' ') : '—'} · 拾片合成
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 bg-accent" />
            拾片 SnapWeave
          </span>
        </footer>
      </div>
    </div>
  );
}
