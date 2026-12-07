import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type {
  BentoPayload,
  BriefPayload,
  CardDocument,
  ComparePayload,
  Fragment,
  TracePayload,
} from '../types/schema';
import { CardFrame } from '../components/templates/CardFrame';
import { BentoCard } from '../components/templates/BentoCard';
import { CompareCard } from '../components/templates/CompareCard';
import { BriefCard } from '../components/templates/BriefCard';
import { TraceCard } from '../components/templates/TraceCard';

const IMAGE_WAIT_TIMEOUT_MS = 2000;

interface ExportRenderState {
  card: CardDocument;
  fragments: Fragment[];
  showWatermark: boolean;
}

function waitForImages(container: HTMLElement, timeoutMs = IMAGE_WAIT_TIMEOUT_MS): Promise<void> {
  const pending = Array.from(container.querySelectorAll('img')).filter((img) => !img.complete);
  if (pending.length === 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let settled = false;
    const cleanups: Array<() => void> = [];

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const cleanup of cleanups) cleanup();
      resolve();
    };

    const timer = setTimeout(finish, timeoutMs);
    let remaining = pending.length;

    const handleSettled = () => {
      remaining -= 1;
      if (remaining <= 0) finish();
    };

    for (const img of pending) {
      img.addEventListener('load', handleSettled, { once: true });
      img.addEventListener('error', handleSettled, { once: true });
      cleanups.push(() => {
        img.removeEventListener('load', handleSettled);
        img.removeEventListener('error', handleSettled);
      });
    }
  });
}

/** 离屏导出画布：收到 export:render → 用与工坊相同的组件渲染卡片 → 等待字体与图片就绪后回报完整高度 */
export default function ExportCanvasApp() {
  const exportRootRef = useRef<HTMLDivElement>(null);
  const renderSeqRef = useRef(0);
  const [renderState, setRenderState] = useState<ExportRenderState | null>(null);

  useEffect(() => {
    let mounted = true;

    const off = window.snapweave.onExportRender((data) => {
      const seq = ++renderSeqRef.current;
      const { card, theme, fragments, showWatermark = true } = data;

      document.documentElement.dataset.theme = theme;
      flushSync(() => {
        setRenderState({ card, fragments, showWatermark });
      });

      void (async () => {
        await document.fonts.ready;
        if (!mounted || seq !== renderSeqRef.current) return;

        const rootEl = exportRootRef.current;
        if (!rootEl) return;

        await waitForImages(rootEl, IMAGE_WAIT_TIMEOUT_MS);
        if (!mounted || seq !== renderSeqRef.current) return;

        requestAnimationFrame(() => {
          if (!mounted || seq !== renderSeqRef.current || !exportRootRef.current) return;
          window.snapweave.exportReady(exportRootRef.current.offsetHeight);
        });
      })();
    });

    return () => {
      mounted = false;
      off();
    };
  }, []);

  // 720px 逻辑宽 + p-6 (24px) 四周出血边距；ref 挂在外层 #export-root 以测量完整导出高度
  return (
    <div id="export-root" ref={exportRootRef} className="w-[720px] bg-base p-6">
      {renderState && (
        <ExportedCard
          card={renderState.card}
          fragments={renderState.fragments}
          showWatermark={renderState.showWatermark}
        />
      )}
    </div>
  );
}

function ExportedCard({
  card,
  fragments,
  showWatermark,
}: {
  card: CardDocument;
  fragments: Fragment[];
  showWatermark: boolean;
}) {
  return (
    <CardFrame doc={card} fragments={fragments} showWatermark={showWatermark}>
      {card.template === 'bento' && <BentoCard payload={card.payload as BentoPayload} fragments={fragments} />}
      {card.template === 'compare' && <CompareCard payload={card.payload as ComparePayload} fragments={fragments} />}
      {card.template === 'brief' && <BriefCard payload={card.payload as BriefPayload} fragments={fragments} />}
      {card.template === 'trace' && <TraceCard payload={card.payload as TracePayload} fragments={fragments} />}
    </CardFrame>
  );
}
