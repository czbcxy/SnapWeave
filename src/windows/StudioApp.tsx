import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useWeaveStore } from '../store/useWeaveStore';
import type { Fragment, SynthRecord, SynthRequest, TemplateKind, ThemeName, CardDocument } from '../types/schema';
import { CardFrame } from '../components/templates/CardFrame';
import { BentoCard } from '../components/templates/BentoCard';
import { CompareCard } from '../components/templates/CompareCard';
import { BriefCard } from '../components/templates/BriefCard';
import { TraceCard } from '../components/templates/TraceCard';

const KIND_ICON: Record<Fragment['kind'], string> = {
  text: '📄', rich: '📄', image: '🖼', file: '📎', snip: '✂',
};
const TEMPLATES: { key: TemplateKind; label: string }[] = [
  { key: 'compare', label: '决策对比表' },
  { key: 'bento', label: 'Bento 便当盒' },
  { key: 'brief', label: '一页简报' },
  { key: 'trace', label: '脉络卡' },
];
const THEMES: { key: ThemeName; label: string }[] = [
  { key: 'paper', label: '纸感' },
  { key: 'obsidian', label: '曜石' },
  { key: 'swiss', label: '瑞士白' },
];

interface SynthResp {
  ok: boolean;
  card?: CardDocument;
  error?: string;
}

export default function StudioApp() {
  const st = useWeaveStore();
  const [template, setTemplate] = useState<TemplateKind>('bento');
  const [tweak, setTweak] = useState('');
  const [history, setHistoryList] = useState<SynthRecord[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    st.hydrate();
    window.snapweave.listHistory().then((h) => setHistoryList(h as SynthRecord[]));
    const off1 = window.snapweave.onFragmentAdded((f) => st.addFragment(f as Fragment));
    const off2 = window.snapweave.onSynthChunk((c) => st.appendChunk(c));
    const off3 = window.snapweave.onFragmentRemoved(() => st.hydrate());
    const off4 = window.snapweave.onStoreSync(() => st.hydrate());
    return () => { off1(); off2(); off3(); off4(); };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = st.theme;
  }, [st.theme]);

  const live = st.basket.filter((f) => !f.archived);
  const ids = (st.selected.size ? live.filter((f) => st.selected.has(f.id)) : live).map((f) => f.id);

  async function run() {
    if (ids.length < 2 || ids.length > 15) {
      st.failSynth(`需要 2–15 条碎片，当前 ${ids.length} 条`);
      return;
    }
    st.startSynth();
    const usedFrags = ids.map((id) => live.find((f) => f.id === id)).filter((f): f is Fragment => !!f);
    const req: SynthRequest = { fragmentIds: ids, template, theme: st.theme, tweak: tweak || undefined, model: st.settings.textModel };
    const res = (await window.snapweave.synth(req)) as SynthResp;
    if (res.ok && res.card) {
      st.finishSynth(res.card, usedFrags);
      window.snapweave.listHistory().then((h) => setHistoryList(h as SynthRecord[]));
      st.clearSelection();
      st.hydrate(); // 归档后刷新碎片池
    } else st.failSynth(res.error ?? '合成失败');
  }

  // 溯源高亮 → 滚动到对应碎片
  useEffect(() => {
    if (st.highlightIndex == null) return;
    listRef.current?.querySelector(`[data-idx="${st.highlightIndex}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [st.highlightIndex]);

  return (
    <div className="h-full flex flex-col bg-base">
      <header className="h-8 shrink-0 flex items-center px-3 border-b border-line text-xs text-ink-2" style={{ WebkitAppRegion: 'drag' } as CSSProperties}>
        <span>SnapWeave · 工坊</span>
        <div className="ml-auto flex gap-1" style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}>
          <button className="px-2 hover:bg-sunken rounded-btn" onClick={() => window.snapweave.windowControl('min')}>—</button>
          <button className="px-2 hover:bg-sunken rounded-btn" onClick={() => window.snapweave.windowControl('max')}>▢</button>
          <button className="px-2 hover:bg-danger hover:text-white rounded-btn" onClick={() => window.snapweave.windowControl('close')}>×</button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* 左栏：碎片池 */}
        <aside className="w-[280px] shrink-0 border-r border-line flex flex-col">
          <div className="px-3 py-2 border-b border-line text-xs text-ink-2 flex items-center gap-2">
            <span>碎片池 · {live.length}</span>
            <button className="text-accent-ink hover:underline" onClick={st.selectAll}>全选</button>
            <button className="text-ink-3 hover:underline" onClick={st.clearSelection}>取消</button>
          </div>
          <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-2">
            {live.length === 0 && (
              <div className="text-xs text-ink-3 px-2 py-8 text-center leading-6">双击复制，碎片会出现在这里。</div>
            )}
            {live.map((f, i) => (
              <div
                key={f.id}
                data-idx={i + 1}
                onClick={() => st.toggleSelect(f.id)}
                className={[
                  'bg-elevated border rounded-item p-2 cursor-pointer transition-all duration-300',
                  st.highlightIndex === i + 1
                    ? 'border-accent bg-accent-soft/40 ring-1 ring-accent animate-pulse'
                    : st.selected.has(f.id)
                      ? 'border-accent shadow-card'
                      : 'border-line',
                ].join(' ')}
              >
                <div className="text-xs text-ink-3 flex items-center gap-1">
                  <span className="text-accent-ink font-mono">[{i + 1}]</span>
                  <span>{KIND_ICON[f.kind]}</span>
                  <span className="truncate">{f.source.appName ?? '未知应用'}</span>
                  <span className="ml-auto shrink-0">
                    {new Date(f.collectedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <button className="hover:text-danger" onClick={(e) => { e.stopPropagation(); st.removeFragment(f.id); }}>×</button>
                </div>
                <div className="text-sm mt-1 leading-5 line-clamp-2">{f.text}</div>
                {f.source.url && (
                  <button
                    className="text-xs text-accent-ink hover:underline mt-0.5 truncate max-w-full"
                    onClick={(e) => { e.stopPropagation(); window.snapweave.openExternal(f.source.url!); }}
                  >
                    {f.source.url} ↗
                  </button>
                )}
              </div>
            ))}
          </div>
        </aside>

        {/* 中栏：成果画布 */}
        <main className="flex-1 overflow-y-auto p-10">
          {st.streaming !== null ? (
            <div className="max-w-[720px] mx-auto bg-elevated rounded-card shadow-card p-12">
              <div className="h-1.5 bg-accent rounded-full mb-8" />
              <div className="space-y-3">
                {[80, 60, 90, 40].map((w, i) => (
                  <div key={i} className="h-4 bg-sunken rounded animate-pulse" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />
                ))}
              </div>
              <pre className="mt-6 text-xs text-ink-3 whitespace-pre-wrap break-all max-h-40 overflow-hidden">{st.streaming}</pre>
            </div>
          ) : st.card ? (
            <div className="max-w-[720px] mx-auto">
              <CardFrame doc={st.card}>
                {st.card.template === 'bento' && <BentoCard payload={st.card.payload as never} onRef={st.setHighlight} />}
                {st.card.template === 'compare' && <CompareCard payload={st.card.payload as never} onRef={st.setHighlight} />}
                {st.card.template === 'brief' && <BriefCard payload={st.card.payload as never} onRef={st.setHighlight} />}
                {st.card.template === 'trace' && <TraceCard payload={st.card.payload as never} basket={st.cardFrags} onRef={st.setHighlight} />}
              </CardFrame>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center">
              <div className="w-full max-w-[720px] bg-elevated rounded-card shadow-card border border-line p-12 text-center">
                <div className="h-1.5 bg-accent rounded-full mb-8" />
                <h1 className="font-serif text-xxl text-ink-1">选择 2–15 条碎片，点击右侧模板开始合成</h1>
                <p className="text-sm text-ink-3 mt-3">已选 {st.selected.size || live.length} 条</p>
                {st.synthError && <p className="text-sm text-danger mt-2">{st.synthError}</p>}
              </div>
            </div>
          )}
        </main>

        {/* 右栏：控制栏 */}
        <aside className="w-[300px] shrink-0 border-l border-line p-4 space-y-4 overflow-y-auto">
          <section>
            <div className="text-xs text-ink-3 mb-2">模板</div>
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTemplate(t.key)}
                  className={`border rounded-btn py-2 text-xs transition-colors ${
                    template === t.key ? 'border-accent text-accent-ink bg-accent-soft/40' : 'border-line text-ink-2 hover:border-accent'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </section>
          <section>
            <div className="text-xs text-ink-3 mb-2">主题</div>
            <div className="flex gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  onClick={() => st.setTheme(t.key)}
                  className={`border rounded-btn px-3 py-1 text-xs ${st.theme === t.key ? 'border-accent text-accent-ink bg-accent-soft/40' : 'border-line text-ink-2'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </section>
          <section>
            <div className="text-xs text-ink-3 mb-2">微调指令</div>
            <input
              value={tweak}
              onChange={(e) => setTweak(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && run()}
              className="w-full bg-elevated border border-line rounded-btn px-2 py-1.5 text-sm outline-none focus:border-accent"
              placeholder="语气更克制一点…"
            />
          </section>
          <section className="space-y-2">
            <button
              onClick={run}
              disabled={st.streaming !== null}
              className="w-full py-2 rounded-btn bg-accent text-white text-sm disabled:opacity-50"
            >
              {st.streaming !== null ? '合成中…' : '开始合成'}
            </button>
            <button
              onClick={() => {
                if (!st.card) return;
                window.snapweave.exportPng(st.card, st.theme, st.cardFrags);
              }}
              disabled={!st.card}
              className="w-full py-2 rounded-btn border border-line text-sm text-ink-2 disabled:opacity-50 hover:border-accent"
            >
              导出高清 PNG
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => st.card && navigator.clipboard.writeText(cardMarkdown(st.card))}
                disabled={!st.card}
                className="py-2 rounded-btn border border-line text-sm text-ink-2 disabled:opacity-50 hover:border-accent"
              >
                复制 MD
              </button>
              <button
                onClick={() => {
                  if (!st.card) return;
                  const html = cardHtml(st.card);
                  navigator.clipboard.write([
                    new ClipboardItem({
                      'text/html': new Blob([html], { type: 'text/html' }),
                      'text/plain': new Blob([cardMarkdown(st.card)], { type: 'text/plain' }),
                    }),
                  ]);
                }}
                disabled={!st.card}
                className="py-2 rounded-btn border border-line text-sm text-ink-2 disabled:opacity-50 hover:border-accent"
              >
                复制富文本
              </button>
            </div>
          </section>
          <section>
            <button className="text-xs text-ink-3 hover:text-ink-1" onClick={() => setShowHistory((v) => !v)}>
              {showHistory ? '▾' : '▸'} 历史记录 · {history.length}
            </button>
            {showHistory && (
              <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                {history.length === 0 && <div className="text-xs text-ink-3">暂无合成记录</div>}
                {history.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => {
                      st.loadRecord(r.card, r.fragmentSnapshot);
                      st.setTheme(r.theme);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-item border border-line hover:border-accent text-xs text-ink-1"
                  >
                    <div className="truncate">{r.card.title}</div>
                    <div className="text-ink-3 mt-0.5">
                      {r.card.template} · {new Date(r.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
          <section>
            <button className="text-xs text-ink-3 hover:text-ink-1" onClick={() => setShowSettings((v) => !v)}>
              {showSettings ? '▾' : '▸'} 设置
            </button>
            {showSettings && <SettingsPanel />}
          </section>
          <div className="text-xs text-ink-3">模型：{st.settings.provider === 'mock' ? 'Mock 演示' : st.settings.textModel}</div>
        </aside>
      </div>
    </div>
  );
}

function cardMarkdown(card: CardDocument): string {
  const lines = [`# ${card.title}`, ''];
  const p = card.payload as unknown as Record<string, unknown>;
  if (card.template === 'bento')
    for (const c of (p.cells as { heading: string; body: { text: string; refs: number[] } }[]))
      lines.push(`## ${c.heading}`, `${c.body.text} ${c.body.refs.map((r) => `[${r}]`).join('')}`, '');
  else if (card.template === 'brief') {
    for (const k of ['points', 'data', 'next'] as const)
      for (const it of (p[k] as { text: string; refs: number[] }[]) ?? [])
        lines.push(`- ${it.text} ${it.refs.map((r) => `[${r}]`).join('')}`);
  } else lines.push('```json', JSON.stringify(p, null, 2), '```');
  lines.push('', `来源 ${card.citedIds.map((_, i) => `[${i + 1}]`).join(' ')} · 拾片合成`);
  return lines.join('\n');
}

/** 极简富文本导出：结构化内容转内联样式 HTML，可直接粘进飞书/微信/Notion */
function cardHtml(card: CardDocument): string {
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  const refs = (r: number[]) => r.map((i) => `<sup>[${i}]</sup>`).join('');
  let body = `<h2>${esc(card.title)}</h2>`;
  const p = card.payload as unknown as Record<string, unknown>;
  if (card.template === 'bento')
    body += (p.cells as { heading: string; body: { text: string; refs: number[] } }[])
      .map((c) => `<p><b>${esc(c.heading)}</b><br>${esc(c.body.text)}${refs(c.body.refs)}</p>`)
      .join('');
  else if (card.template === 'brief')
    body += (['points', 'data', 'next'] as const)
      .flatMap((k) => (p[k] as { text: string; refs: number[] }[]) ?? [])
      .map((it) => `<p>— ${esc(it.text)}${refs(it.refs)}</p>`)
      .join('');
  else body += `<pre>${esc(JSON.stringify(p, null, 2))}</pre>`;
  body += `<hr><p style="color:#8B8578;font-size:12px">来源 ${card.citedIds.map((_, i) => `[${i + 1}]`).join(' ')} · 拾片合成</p>`;
  return `<div style="font-family:'PingFang SC',sans-serif;line-height:1.65;color:#23201B">${body}</div>`;
}

function SettingsPanel() {
  const settings = useWeaveStore((s) => s.settings);
  const patch = useWeaveStore((s) => s.patchSettings);
  const input = 'w-full bg-elevated border border-line rounded-btn px-2 py-1 text-xs outline-none focus:border-accent';
  const label = 'text-xs text-ink-3 mt-2 mb-0.5 block';

  return (
    <div className="mt-2 space-y-1.5 text-xs">
      <span className={label}>模型提供方</span>
      <select
        className={input}
        value={settings.provider}
        onChange={(e) => patch({ provider: e.target.value as typeof settings.provider })}
      >
        <option value="mock">Mock 演示</option>
        <option value="openai-compat">OpenAI 兼容</option>
        <option value="deepseek">DeepSeek</option>
        <option value="claude">Claude</option>
        <option value="gemini">Gemini</option>
      </select>
      <span className={label}>API Base URL</span>
      <input
        className={input}
        defaultValue={settings.apiBaseUrl}
        placeholder="https://api.openai.com/v1"
        onBlur={(e) => patch({ apiBaseUrl: e.target.value })}
      />
      <span className={label}>API Key</span>
      <input
        className={input}
        type="password"
        defaultValue={settings.apiKey}
        onBlur={(e) => patch({ apiKey: e.target.value })}
      />
      <span className={label}>文本 / 视觉模型</span>
      <div className="grid grid-cols-2 gap-1">
        <input className={input} defaultValue={settings.textModel} onBlur={(e) => patch({ textModel: e.target.value })} />
        <input className={input} defaultValue={settings.visionModel} onBlur={(e) => patch({ visionModel: e.target.value })} />
      </div>
      <span className={label}>快捷键（呼出/截图/贴单条/连发/采集）</span>
      {(['summon', 'snip', 'pasteNext', 'pasteAll', 'toggleCollect'] as const).map((k) => (
        <input
          key={k}
          className={`${input} mb-1`}
          defaultValue={settings.hotkeys[k]}
          onBlur={(e) => patch({ hotkeys: { ...settings.hotkeys, [k]: e.target.value } })}
        />
      ))}
      <label className="flex items-center gap-2 text-ink-2 cursor-pointer">
        <input type="checkbox" checked={settings.collectMode} onChange={(e) => patch({ collectMode: e.target.checked })} />
        采集模式（每次复制入队）
      </label>
      <label className="flex items-center gap-2 text-ink-2 cursor-pointer">
        <input
          type="checkbox"
          checked={settings.pasteMode === 'cycle'}
          onChange={(e) => patch({ pasteMode: e.target.checked ? 'cycle' : 'consume' })}
        />
        循环粘贴（队列不消耗）
      </label>
      <label className="flex items-center gap-2 text-ink-2 cursor-pointer">
        <input type="checkbox" checked={settings.launchAtLogin} onChange={(e) => patch({ launchAtLogin: e.target.checked })} />
        开机自启
      </label>
    </div>
  );
}
