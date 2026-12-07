import { Compass } from 'lucide-react';
import type { Fragment, TracePayload } from '../../types/schema';
import { getFragmentAssetUrl, getFragmentByRef, Refs } from './CardFrame';

export interface TraceBasketFallback {
  collectedAt: number;
  imagePath?: string;
  source: {
    appName: string | null;
    url: string | null;
    domain?: string | null;
  };
}

export function TraceCard({
  payload,
  fragments,
  basket,
  onRef,
}: {
  payload: TracePayload;
  fragments?: Fragment[];
  basket?: TraceBasketFallback[];
  onRef?: (i: number | null) => void;
}) {
  const frags = (fragments ?? basket ?? []) as Fragment[];

  return (
    <div>
      {/* 左侧 2px 垂直脉络轴线 */}
      <div className="border-l-2 border-line-strong pl-6 space-y-4 relative ml-1.5">
        {payload.timeline.map((t, i) => {
          const frag = getFragmentByRef(frags, t.fragmentRef);
          const resolvedImgRef = t.imageRef ?? (frag?.imagePath ? t.fragmentRef : undefined);
          const imgFrag = getFragmentByRef(frags, resolvedImgRef);
          const imgUrl = getFragmentAssetUrl(imgFrag?.imagePath ?? frag?.imagePath);
          const timeLabel = frag?.collectedAt
            ? new Date(frag.collectedAt).toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';
          const appLabel = frag?.source.appName || frag?.source.domain || '采集碎片';

          return (
            <div key={i} className="relative">
              {/* 轴线节点圆点 */}
              <span className="absolute -left-[30px] top-4 w-2.5 h-2.5 rounded-full bg-accent ring-4 ring-elevated" />

              <div className="bg-base border border-line rounded-item px-4 py-3">
                {/* 节点元数据头 */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                  <button
                    type="button"
                    onMouseEnter={() => onRef?.(t.fragmentRef)}
                    onMouseLeave={() => onRef?.(null)}
                    onClick={() => onRef?.(t.fragmentRef)}
                    className="font-mono font-semibold text-accent-ink hover:underline tabular-nums cursor-pointer"
                  >
                    #{String(t.fragmentRef).padStart(2, '0')}
                  </button>

                  {t.stageLabel && (
                    <span className="px-2 py-0.5 rounded-pill bg-accent-soft text-accent-ink text-[10.5px] font-semibold">
                      {t.stageLabel}
                    </span>
                  )}

                  <span className="text-ink-2 font-medium">{appLabel}</span>
                  {frag?.source.domain && frag.source.appName && (
                    <span className="text-ink-3 truncate max-w-[160px]">· {frag.source.domain}</span>
                  )}
                  {timeLabel && <span className="ml-auto font-mono tabular-nums">{timeLabel}</span>}
                </div>

                {/* 正文 + 右侧缩略图混排 */}
                <div className="mt-2 flex items-start gap-3.5">
                  <p className="flex-1 min-w-0 text-[13.5px] leading-[1.65] text-ink-1 select-text">
                    {t.note.text}
                    <Refs refs={t.note.refs} onRef={onRef} />
                  </p>

                  {imgUrl && (
                    <img
                      src={imgUrl}
                      alt={t.stageLabel ?? `节点 #${t.fragmentRef}`}
                      onMouseEnter={() => resolvedImgRef && onRef?.(resolvedImgRef)}
                      onMouseLeave={() => onRef?.(null)}
                      onClick={() => resolvedImgRef && onRef?.(resolvedImgRef)}
                      className="w-24 h-16 shrink-0 object-cover rounded-btn border border-line cursor-pointer"
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 底部全局推演结论框 */}
      <div className="mt-7 rounded-card bg-sunken/85 border border-line-strong border-l-4 border-l-accent p-4">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent-ink mb-1.5">
          <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>全局推演结论 · Conclusion</span>
        </div>
        <p className="font-serif text-[15.5px] leading-[1.65] text-ink-1 select-text">
          {payload.conclusion.text}
          <Refs refs={payload.conclusion.refs} onRef={onRef} />
        </p>
      </div>
    </div>
  );
}
