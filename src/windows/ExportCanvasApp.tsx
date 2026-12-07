import { useEffect, useRef } from 'react';
import type { CardDocument, Fragment, ThemeName } from '../types/schema';
import { CardFrame } from '../components/templates/CardFrame';
import { BentoCard } from '../components/templates/BentoCard';
import { CompareCard } from '../components/templates/CompareCard';
import { BriefCard } from '../components/templates/BriefCard';
import { TraceCard } from '../components/templates/TraceCard';
import { createRoot } from 'react-dom/client';
import { createElement } from 'react';
import { flushSync } from 'react-dom';

/** 离屏导出画布：收到 export:render → 用与工坊相同的组件渲染卡片 → 回报高度 */
export default function ExportCanvasApp() {
  const ref = useRef<HTMLDivElement>(null);
  const rootRef = useRef<ReturnType<typeof createRoot> | null>(null);

  useEffect(() => {
    if (ref.current && !rootRef.current) rootRef.current = createRoot(ref.current);
    const off = window.snapweave.onExportRender((data) => {
      const { card, theme, fragments } = data as {
        card: CardDocument;
        theme: ThemeName;
        fragments: Fragment[];
      };
      document.documentElement.dataset.theme = theme;
      flushSync(() => {
        rootRef.current!.render(
          createElement(ExportedCard, { card, fragments }),
        );
      });
      document.fonts.ready.then(() => {
        requestAnimationFrame(() => {
          window.snapweave.exportReady(ref.current!.offsetHeight);
        });
      });
    });
    return () => { off(); };
  }, []);

  // 720px 卡宽 + 24px 出血边距（对应 02 文档 §5 通用规格）
  return (
    <div className="w-[720px] bg-base" style={{ padding: 24 }}>
      <div ref={ref} />
    </div>
  );
}

function ExportedCard({ card, fragments }: { card: CardDocument; fragments: Fragment[] }) {
  return (
    <CardFrame doc={card}>
      {card.template === 'bento' && <BentoCard payload={card.payload as never} />}
      {card.template === 'compare' && <CompareCard payload={card.payload as never} />}
      {card.template === 'brief' && <BriefCard payload={card.payload as never} />}
      {card.template === 'trace' && <TraceCard payload={card.payload as never} basket={fragments} />}
    </CardFrame>
  );
}
