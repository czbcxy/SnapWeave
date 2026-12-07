import { Award, Star } from 'lucide-react';
import type { CompareOptionHeader, ComparePayload, Fragment } from '../../types/schema';
import { getFragmentAssetUrl, getFragmentByRef, Refs } from './CardFrame';

function normalizeOption(opt: CompareOptionHeader | string): CompareOptionHeader {
  return typeof opt === 'string' ? { name: opt } : opt;
}

export function CompareCard({
  payload,
  fragments = [],
  onRef,
}: {
  payload: ComparePayload;
  fragments?: Fragment[];
  onRef?: (i: number | null) => void;
}) {
  const options = payload.options.map(normalizeOption);

  return (
    <div>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="text-left text-[11px] font-mono uppercase tracking-wider text-ink-3 pb-3 pr-4 align-bottom">
              对比维度
            </th>
            {options.map((opt, idx) => {
              const isBest = opt.name === payload.best;
              const imgFrag = getFragmentByRef(fragments, opt.imageRef);
              const imgUrl = getFragmentAssetUrl(imgFrag?.imagePath);

              return (
                <th
                  key={`${opt.name}-${idx}`}
                  className={[
                    'text-left pb-3 px-3 align-bottom rounded-t-item',
                    isBest ? 'bg-accent-soft/35' : '',
                  ].join(' ')}
                >
                  {imgUrl && (
                    <div className="mb-2.5">
                      <img
                        src={imgUrl}
                        alt={opt.name}
                        onMouseEnter={() => opt.imageRef && onRef?.(opt.imageRef)}
                        onMouseLeave={() => onRef?.(null)}
                        onClick={() => opt.imageRef && onRef?.(opt.imageRef)}
                        className="h-24 w-full object-cover rounded-item border border-line cursor-pointer"
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-serif text-[17px] font-bold text-ink-1 leading-snug">
                      {opt.name}
                    </span>
                    {isBest && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-pill bg-accent text-white text-[10.5px] font-medium tracking-wide">
                        <Star className="w-3 h-3 fill-current" strokeWidth={1.75} />
                        综合首选
                      </span>
                    )}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody>
          {payload.rows.map((r, rIdx) => (
            <tr key={`${r.dim}-${rIdx}`} className="border-t border-line">
              <td className="py-3 pr-4 text-[13px] font-medium text-ink-2 align-top whitespace-nowrap">
                {r.dim}
              </td>
              {options.map((opt, cIdx) => {
                const isBest = opt.name === payload.best;
                const cell = r.cells[cIdx];
                return (
                  <td
                    key={cIdx}
                    className={[
                      'py-3 px-3 align-top text-[13.5px] leading-relaxed text-ink-1 tabular-nums',
                      isBest ? 'bg-accent-soft/25 font-medium' : '',
                    ].join(' ')}
                  >
                    {cell ? (
                      <>
                        {cell.text}
                        <Refs refs={cell.refs} onRef={onRef} />
                      </>
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* 底部独立圆角决策建议框 */}
      <div className="mt-6 rounded-item bg-accent-soft/45 border border-accent/30 p-4">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent-ink mb-1.5">
          <Award className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>最终决策建议 · Verdict</span>
        </div>
        <p className="font-serif text-[15.5px] leading-[1.65] text-ink-1 select-text">
          {payload.verdict.text}
          <Refs refs={payload.verdict.refs} onRef={onRef} />
        </p>
      </div>
    </div>
  );
}
