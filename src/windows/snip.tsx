import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import '../styles/global.css';

document.body.classList.add('transparent-window');

interface Rect { x: number; y: number; w: number; h: number }

function SnipApp() {
  const [rect, setRect] = useState<Rect | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && window.snapweave.snipCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const down = (e: React.MouseEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
    setRect({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
  };
  const move = (e: React.MouseEvent) => {
    if (!start.current) return;
    setRect({
      x: Math.min(start.current.x, e.clientX),
      y: Math.min(start.current.y, e.clientY),
      w: Math.abs(e.clientX - start.current.x),
      h: Math.abs(e.clientY - start.current.y),
    });
  };
  const up = () => {
    if (rect && rect.w > 8 && rect.h > 8) window.snapweave.snipDone(rect);
    else window.snapweave.snipCancel();
    start.current = null;
  };

  return (
    <div className="fixed inset-0" onMouseDown={down} onMouseMove={move} onMouseUp={up}>
      {/* 遮罩：选中区挖洞 */}
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,.25)' }}>
        {rect && (
          <div
            className="absolute border-2 border-accent bg-transparent"
            style={{
              left: rect.x, top: rect.y, width: rect.w, height: rect.h,
              boxShadow: '0 0 0 9999px rgba(0,0,0,.25)',
            }}
          />
        )}
      </div>
      <div className="absolute top-6 left-1/2 -translate-x-1/2 text-white text-sm bg-black/50 rounded-pill px-4 py-1.5">
        拖拽框选区域 · Esc 取消
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<SnipApp />);
