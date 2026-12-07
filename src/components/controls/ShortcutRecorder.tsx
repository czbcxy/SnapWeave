import { useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';

export interface ShortcutRecorderProps {
  value: string;
  onChange: (nextAccelerator: string) => void;
  conflict?: boolean;
  label?: string;
}

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'CapsLock',
]);

const CODE_KEY_MAP: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Return',
  NumpadEnter: 'Return',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec',
};

function resolveMainKey(e: KeyboardEvent): string | null {
  if (MODIFIER_CODES.has(e.code)) return null;

  if (/^Key([A-Z])$/.test(e.code)) {
    return e.code.slice(3);
  }
  if (/^Digit([0-9])$/.test(e.code)) {
    return e.code.slice(5);
  }
  if (/^Numpad([0-9])$/.test(e.code)) {
    return `num${e.code.slice(6)}`;
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) {
    return e.code;
  }
  if (CODE_KEY_MAP[e.code]) {
    return CODE_KEY_MAP[e.code];
  }

  const key = e.key;
  if (!key || key === 'Dead' || key === 'Process' || key === 'Unidentified') return null;
  if (key.length === 1 && /^[a-zA-Z0-9]$/.test(key)) {
    return key.toUpperCase();
  }
  return null;
}

function collectModifiers(e: KeyboardEvent): string[] {
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  const mods: string[] = [];
  if (e.metaKey) mods.push('CmdOrCtrl');
  if (e.ctrlKey) {
    const token = isMac ? 'Control' : 'CmdOrCtrl';
    if (!mods.includes(token)) mods.push(token);
  }
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  return mods;
}

function formatKeyParts(accelerator: string): string[] {
  if (!accelerator.trim()) return [];
  return accelerator
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
}

export function ShortcutRecorder({ value, onChange, conflict = false, label }: ShortcutRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [liveMods, setLiveMods] = useState<string[]>([]);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape' || e.key === 'Escape') {
        setRecording(false);
        setLiveMods([]);
        setHint(null);
        return;
      }

      const mods = collectModifiers(e);
      setLiveMods(mods);

      const mainKey = resolveMainKey(e);
      if (!mainKey) {
        return;
      }

      if (mods.length === 0) {
        setHint('需配合 Alt / Ctrl / Cmd / Shift');
        return;
      }

      const accelerator = [...mods, mainKey].join('+');
      setRecording(false);
      setLiveMods([]);
      setHint(null);
      onChange(accelerator);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setLiveMods(collectModifiers(e));
    };

    const handleBlur = () => {
      setRecording(false);
      setLiveMods([]);
      setHint(null);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [recording, onChange]);

  const parts = formatKeyParts(value);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label={label ? `录制快捷键：${label}` : '录制快捷键'}
        onClick={() => {
          setHint(null);
          setLiveMods([]);
          setRecording((prev) => !prev);
        }}
        className={[
          'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-btn border text-xs transition-all cursor-pointer',
          recording
            ? 'border-accent bg-accent-soft/60 text-accent-ink ring-2 ring-accent/30'
            : conflict
              ? 'border-danger bg-danger-soft/50 text-danger hover:border-danger'
              : 'border-line bg-base text-ink-1 hover:border-accent hover:bg-hover',
        ].join(' ')}
      >
        {recording ? (
          <span className="flex items-center gap-1.5 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
            {liveMods.length > 0
              ? `${liveMods.join(' + ')} + … (Esc 取消)`
              : '请按下组合键… (Esc 取消)'}
          </span>
        ) : parts.length > 0 ? (
          <span className="inline-flex items-center gap-1">
            {parts.map((part, idx) => (
              <span key={`${part}-${idx}`} className="inline-flex items-center gap-1">
                {idx > 0 && <span className="text-ink-3 text-[10px]">+</span>}
                <kbd className="px-1.5 py-0.5 rounded bg-elevated border border-line-strong/80 font-mono text-[11px] font-medium text-ink-1 shadow-[0_1px_0_var(--line-strong)]">
                  {part}
                </kbd>
              </span>
            ))}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-ink-3">
            <Keyboard className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>点击录制</span>
          </span>
        )}
      </button>

      {hint && <span className="text-[10.5px] text-danger">{hint}</span>}
      {!recording && conflict && (
        <span className="text-[10.5px] text-danger">快捷键冲突，请更换组合</span>
      )}
    </div>
  );
}
