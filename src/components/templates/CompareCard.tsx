import type { ComparePayload } from '../../types/schema';
import { Refs } from './CardFrame';

export function CompareCard({ payload, onRef }: { payload: ComparePayload; onRef?: (i: number | null) => void }) {
  return (
    <div>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="text-left font-serif text-lg text-ink-1 pb-3" />
            {payload.options.map((o) => (
              <th key={o} className="text-left font-serif text-lg text-ink-1 pb-3 pr-4">
                {o}
                {o === payload.best && <span className="text-accent ml-1 text-sm">★</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {payload.rows.map((r) => (
            <tr key={r.dim} className="border-t border-line">
              <td className="py-3 pr-4 text-sm text-ink-2 align-top whitespace-nowrap">{r.dim}</td>
              {r.cells.map((c, i) => (
                <td
                  key={i}
                  className={`py-3 pr-4 align-top text-sm ${payload.options[i] === payload.best ? 'bg-accent-soft/50' : ''}`}
                >
                  {c.text}
                  <Refs refs={c.refs} onRef={onRef} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-6 pl-3 border-l-[3px] border-accent">
        <p className="font-serif text-lg leading-7 text-ink-1">
          {payload.verdict.text}
          <Refs refs={payload.verdict.refs} onRef={onRef} />
        </p>
      </div>
    </div>
  );
}
