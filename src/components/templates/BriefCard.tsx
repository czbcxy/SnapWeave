import type { BriefPayload } from '../../types/schema';
import { Refs } from './CardFrame';

function Section({ title, items, marker, onRef }: { title: string; items: { text: string; refs: number[] }[]; marker: string; onRef?: (i: number | null) => void }) {
  if (!items.length) return null;
  return (
    <section className="mb-6">
      <h2 className="text-xs uppercase tracking-wider text-ink-3 mb-3">{title}</h2>
      <ul className="space-y-3">
        {items.map((it, i) => (
          <li key={i} className="text-md leading-6 text-ink-1 flex gap-2">
            <span className="text-ink-3 shrink-0">{marker}</span>
            <span>
              {it.text}
              <Refs refs={it.refs} onRef={onRef} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BriefCard({ payload, onRef }: { payload: BriefPayload; onRef?: (i: number | null) => void }) {
  return (
    <div>
      <Section title="要点" items={payload.points} marker="—" onRef={onRef} />
      <Section title="数据" items={payload.data} marker="·" onRef={onRef} />
      <Section title="下一步" items={payload.next} marker="☐" onRef={onRef} />
    </div>
  );
}
