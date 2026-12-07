import type { BentoPayload } from '../../types/schema';
import { Refs } from './CardFrame';

export function BentoCard({ payload, onRef }: { payload: BentoPayload; onRef?: (i: number | null) => void }) {
  return (
    <div className="grid grid-cols-6 gap-3">
      {payload.cells.map((c, i) => (
        <div key={i} className="bg-base border border-line rounded-card p-5" style={{ gridColumn: `span ${c.span}` }}>
          <div className="text-xs uppercase tracking-wider text-ink-3 mb-1.5">{c.heading}</div>
          {c.variant === 'stat' && c.stat ? (
            <div className="font-serif text-xxl text-ink-1">
              {c.stat.value}
              <span className="text-sm text-ink-3 ml-1">{c.stat.unit}</span>
              <Refs refs={c.body.refs} onRef={onRef} />
            </div>
          ) : null}
          <p className="text-md leading-6 text-ink-1">
            {c.body.text}
            <Refs refs={c.body.refs} onRef={onRef} />
          </p>
        </div>
      ))}
    </div>
  );
}
