import { useEffect, useRef, useState } from 'react';
import { useWeaveStore } from '../store/useWeaveStore';
import type { Fragment } from '../types/schema';

type CapsuleState = 'idle' | 'flash' | 'peek';

const KIND_ICON: Record<Fragment['kind'], string> = {
  text: '📄', rich: '📄', image: '🖼', file: '📎', snip: '✂',
};

export default function CapsuleApp() {
  const [state, setState] = useState<CapsuleState>('idle');
  const [count, setCount] = useState(0);
  const basket = useWeaveStore((s) => s.basket);
  const theme = useWeaveStore((s) => s.theme);
  const addFragment = useWeaveStore((s) => s.addFragment);
  const hydrate = useWeaveStore((s) => s.hydrate);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    hydrate();
    const off1 = window.snapweave.onCapsuleState((s) => {
      if (s === 'flash') {
        setState('flash');
        setCount((c) => c + 1);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setState('idle'), 1200);
      } else setState(s);
    });
    const off2 = window.snapweave.onFragmentAdded((f) => addFragment(f as Fragment));
    const off3 = window.snapweave.onFragmentRemoved(() => hydrate());
    const off4 = window.snapweave.onStoreSync(() => hydrate());
    return () => { off1(); off2(); off3(); off4(); };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="h-full w-full flex justify-end overflow-hidden">
      {state === 'peek' ? (
        <PeekPanel basket={basket} />
      ) : (
        <div
          className={[
            'h-full flex items-center justify-center bg-accent rounded-l-pill transition-all',
            state === 'flash' ? 'w-10' : 'w-1.5 opacity-60',
          ].join(' ')}
          style={{
            transitionDuration: state === 'flash' ? 'var(--dur-med)' : 'var(--dur-slow)',
            transitionTimingFunction: state === 'flash' ? 'var(--ease-spring)' : 'var(--ease-out)',
            boxShadow: state === 'flash' ? '0 0 24px var(--capsule-glow)' : 'none',
          }}
        >
          {state === 'flash' && <span className="text-white text-sm font-semibold">+{count}</span>}
        </div>
      )}
    </div>
  );
}

function PeekPanel({ basket }: { basket: Fragment[] }) {
  const live = basket.filter((f) => !f.archived);
  const [needAccess, setNeedAccess] = useState(false);
  return (
    <div
      className="h-full w-[220px] bg-elevated border border-line rounded-l-card shadow-pop flex flex-col"
      style={{ animation: 'none' }}
    >
      <div className="px-3 py-2 border-b border-line text-xs text-ink-2 flex justify-between">
        <span>暂存篮 · {live.length}</span>
        <span className="text-ink-3">点击条目即粘贴</span>
      </div>
      {needAccess && (
        <div className="px-3 py-2 bg-accent-soft/60 border-b border-line text-xs text-accent-ink">
          未获辅助功能权限，只能写入剪贴板。
          <button
            className="underline ml-1"
            onClick={() => window.snapweave.accessRequest().then(() => setNeedAccess(false))}
          >
            去授权 →
          </button>
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {live.length === 0 && (
          <div className="px-3 py-6 text-xs text-ink-3 leading-6">
            双击复制，碎片会出现在这里。
          </div>
        )}
        {live.map((f) => (
          <div
            key={f.id}
            className="px-3 py-2 border-b border-line/60 cursor-pointer hover:bg-accent-soft/40 active:bg-accent-soft transition-colors"
            title="点击粘贴到当前窗口"
            onClick={async () => {
              const r = (await window.snapweave.pasteFragment(f.id)) as { ok: boolean; keystroke: boolean };
              if (r.ok && !r.keystroke) setNeedAccess(true);
            }}
          >
            <div className="text-xs text-ink-3 flex gap-1 items-center">
              <span>{KIND_ICON[f.kind]}</span>
              <span className="truncate">{f.source.appName ?? '未知应用'}</span>
              <span className="ml-auto shrink-0">
                {new Date(f.collectedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <div className="text-sm text-ink-1 mt-0.5 leading-5 line-clamp-2">{f.text}</div>
          </div>
        ))}
      </div>
      <button
        className="m-2 py-1.5 rounded-btn bg-accent text-white text-sm hover:opacity-90 transition-opacity"
        onClick={() => window.snapweave.openStudio()}
      >
        合成 ▸
      </button>
    </div>
  );
}
