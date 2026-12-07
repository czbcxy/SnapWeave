import { CheckSquare } from 'lucide-react';
import type { BriefPayload, Fragment } from '../../types/schema';
import { Refs } from './CardFrame';

export function BriefCard({
  payload,
  fragments: _fragments = [],
  onRef,
}: {
  payload: BriefPayload;
  fragments?: Fragment[];
  onRef?: (i: number | null) => void;
}) {
  return (
    <div className="space-y-6">
      {/* 1. 核心结论 Key Takeaways */}
      {payload.points.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between border-b border-line pb-1.5 mb-3">
            <h2 className="text-[12px] font-bold tracking-wider text-ink-1">核心结论</h2>
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-3">
              Key Takeaways
            </span>
          </div>
          <div className="space-y-3">
            {payload.points.map((pt, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 border-l-2 border-accent pl-3.5 py-0.5"
              >
                <span className="font-mono text-xs font-bold text-accent-ink tabular-nums shrink-0 mt-0.5">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <p className="text-[14.5px] leading-[1.65] font-medium text-ink-1 select-text">
                  {pt.text}
                  <Refs refs={pt.refs} onRef={onRef} />
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. 关键数据与事实 Key Metrics（双列紧凑卡） */}
      {payload.data.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between border-b border-line pb-1.5 mb-3">
            <h2 className="text-[12px] font-bold tracking-wider text-ink-1">关键数据</h2>
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-3">
              Key Metrics
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {payload.data.map((item, idx) => (
              <div
                key={idx}
                className="bg-base border border-line rounded-item px-3.5 py-3 flex items-start gap-2.5"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0 mt-2" />
                <p className="text-[13px] leading-[1.6] text-ink-1 tabular-nums select-text">
                  {item.text}
                  <Refs refs={item.refs} onRef={onRef} />
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. 下一步行动项 Next Actions */}
      {payload.next.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between border-b border-line pb-1.5 mb-3">
            <h2 className="text-[12px] font-bold tracking-wider text-ink-1">下一步行动</h2>
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-3">
              Next Actions
            </span>
          </div>
          <ul className="space-y-2">
            {payload.next.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 bg-base/70 border border-line/80 rounded-btn px-3.5 py-2.5 text-[13.5px] leading-[1.6] text-ink-1 select-text"
              >
                <CheckSquare
                  className="w-4 h-4 text-accent-ink shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span>
                  {item.text}
                  <Refs refs={item.refs} onRef={onRef} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
