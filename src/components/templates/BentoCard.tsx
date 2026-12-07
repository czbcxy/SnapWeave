import { Image as ImageIcon } from 'lucide-react';
import type { BentoPayload, Fragment } from '../../types/schema';
import { getFragmentAssetUrl, getFragmentByRef, Refs } from './CardFrame';

export function BentoCard({
  payload,
  fragments = [],
  onRef,
}: {
  payload: BentoPayload;
  fragments?: Fragment[];
  onRef?: (i: number | null) => void;
}) {
  return (
    <div className="grid grid-cols-6 gap-3.5">
      {payload.cells.map((c, i) => {
        const span = c.span === 2 || c.span === 3 || c.span === 4 || c.span === 6 ? c.span : 3;
        const imgFrag = getFragmentByRef(fragments, c.imageRef);
        const imgUrl = getFragmentAssetUrl(imgFrag?.imagePath);
        const showImage = c.variant === 'image' || Boolean(imgUrl);

        return (
          <div
            key={i}
            className="bg-base border border-line rounded-card flex flex-col justify-between"
            style={{
              gridColumn: `span ${span} / span ${span}`,
              padding: '18px 20px',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  {c.heading}
                </span>
                <Refs refs={c.body.refs} onRef={onRef} />
              </div>

              {c.variant === 'stat' && c.stat ? (
                <div className="mt-1 mb-2 flex items-baseline flex-wrap gap-x-1.5">
                  <span className="text-[32px] font-bold leading-none tracking-tight text-accent-ink tabular-nums">
                    {c.stat.value}
                  </span>
                  {c.stat.unit && (
                    <span className="text-[13px] font-medium text-ink-2">{c.stat.unit}</span>
                  )}
                </div>
              ) : null}

              {showImage && (
                <div className="mt-1.5 mb-2.5">
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={c.heading}
                      onMouseEnter={() => c.imageRef && onRef?.(c.imageRef)}
                      onMouseLeave={() => onRef?.(null)}
                      onClick={() => c.imageRef && onRef?.(c.imageRef)}
                      className="w-full h-36 object-cover rounded-item border border-line cursor-pointer"
                    />
                  ) : (
                    <div className="w-full h-24 rounded-item border border-dashed border-line-strong bg-sunken/50 flex items-center justify-center gap-1.5 text-xs text-ink-3">
                      <ImageIcon className="w-4 h-4" strokeWidth={1.75} />
                      <span>配图 #{c.imageRef ?? '—'}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <p className="text-[13.5px] leading-[1.6] text-ink-1 select-text">
              {c.body.text}
            </p>
          </div>
        );
      })}
    </div>
  );
}
