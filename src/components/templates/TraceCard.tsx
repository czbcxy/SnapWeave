import type { TracePayload } from '../../types/schema';
import { Refs } from './CardFrame';

export function TraceCard({
  payload,
  basket,
  onRef,
}: {
  payload: TracePayload;
  basket: { collectedAt: number; source: { appName: string | null; url: string | null } }[];
  onRef?: (i: number | null) => void;
}) {
  return (
    <div>
      <div className="border-l-2 border-line pl-5 space-y-5">
        {payload.timeline.map((t, i) => {
          const frag = basket[t.fragmentRef - 1];
          return (
            <div key={i} className="relative">
              <span className="absolute -left-[26.5px] top-1.5 w-2 h-2 rounded-full bg-accent" />
              <div className="text-xs text-ink-3">
                {frag ? new Date(frag.collectedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : ''}
                {' · '}
                {frag?.source.appName ?? '未知来源'}
              </div>
              <p className="text-sm text-ink-1 mt-0.5">
                {t.note.text}
                <Refs refs={t.note.refs} onRef={onRef} />
              </p>
              {frag?.source.url && <span className="text-xs text-accent-ink underline">{frag.source.url}</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-8 pl-3 border-l-[3px] border-accent">
        <p className="font-serif text-lg leading-7 text-ink-1">
          {payload.conclusion.text}
          <Refs refs={payload.conclusion.refs} onRef={onRef} />
        </p>
      </div>
    </div>
  );
}
