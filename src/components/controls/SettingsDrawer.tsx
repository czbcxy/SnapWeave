import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Keyboard,
  Loader2,
  Sliders,
  Wifi,
  X,
} from 'lucide-react';
import { useWeaveStore } from '../../store/useWeaveStore';
import { PROVIDER_DEFAULTS } from '../../services/llmClient';
import type {
  BurstSeparator,
  LLMProvider,
  PasteFormat,
  PasteMode,
  QueueOrder,
  UserSettings,
} from '../../types/schema';
import { ShortcutRecorder } from './ShortcutRecorder';

export interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
}

const PROVIDERS: { value: LLMProvider; label: string }[] = [
  { value: 'mock', label: 'Mock 离线演示（免 Key 体验）' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'openai-compat', label: 'OpenAI / 兼容中转' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'claude', label: 'Anthropic Claude' },
  { value: 'ollama', label: '本地 Ollama' },
];

const HOTKEY_FIELDS: { key: keyof UserSettings['hotkeys']; label: string; desc: string }[] = [
  { key: 'summon', label: '呼出 / 隐藏工坊', desc: '全局切换主窗口显示' },
  { key: 'snip', label: '区域截图入篮', desc: '框选屏幕并自动存入碎片池' },
  { key: 'toggleCollect', label: '开关连采模式', desc: '单次复制自动入队' },
  { key: 'pasteNext', label: '快贴下一条', desc: '按队列顺序贴出并推进' },
  { key: 'pasteBurst', label: '连发自动粘贴', desc: '批量自动依次贴出（Esc 急停）' },
];

const BURST_SEPARATORS: { value: BurstSeparator; label: string }[] = [
  { value: 'enter', label: '换行 (Enter)' },
  { value: 'tab', label: '跳格 (Tab)' },
  { value: 'none', label: '无分隔' },
  { value: 'merge_lines', label: '合并成行' },
];

export function SettingsDrawer({ open, onClose }: SettingsDrawerProps) {
  const settings = useWeaveStore((s) => s.settings);
  const patchSettings = useWeaveStore((s) => s.patchSettings);

  const [apiBaseUrl, setApiBaseUrl] = useState(settings.apiBaseUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [textModel, setTextModel] = useState(settings.textModel);
  const [visionModel, setVisionModel] = useState(settings.visionModel);
  const [showKey, setShowKey] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs?: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    setApiBaseUrl(settings.apiBaseUrl);
    setApiKey(settings.apiKey);
    setTextModel(settings.textModel);
    setVisionModel(settings.visionModel);
  }, [settings.apiBaseUrl, settings.apiKey, settings.textModel, settings.visionModel, open]);

  if (!open) return null;

  const handleProviderChange = async (nextProvider: LLMProvider) => {
    const defaults = PROVIDER_DEFAULTS[nextProvider];
    setApiBaseUrl(defaults.apiBaseUrl);
    setTextModel(defaults.textModel);
    setVisionModel(defaults.visionModel);
    setTestResult(null);
    await patchSettings({
      provider: nextProvider,
      apiBaseUrl: defaults.apiBaseUrl,
      textModel: defaults.textModel,
      visionModel: defaults.visionModel,
    });
  };

  const commitModelDraft = async () => {
    await patchSettings({
      apiBaseUrl: apiBaseUrl.trim(),
      apiKey,
      textModel: textModel.trim(),
      visionModel: visionModel.trim(),
    });
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      await commitModelDraft();
      const res = await window.snapweave.testLlmConnection({
        ...settings,
        apiBaseUrl: apiBaseUrl.trim(),
        apiKey,
        textModel: textModel.trim(),
        visionModel: visionModel.trim(),
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  // 检测 5 组热键之间是否存在重复冲突
  const hotkeyCounts = new Map<string, number>();
  for (const field of HOTKEY_FIELDS) {
    const norm = (settings.hotkeys[field.key] || '').trim().toLowerCase();
    if (norm) {
      hotkeyCounts.set(norm, (hotkeyCounts.get(norm) ?? 0) + 1);
    }
  }

  const inputCls =
    'w-full bg-base border border-line rounded-btn px-2.5 py-1.5 text-xs text-ink-1 outline-none focus:border-accent transition-colors';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="flex-1 bg-ink-1/20 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="w-[430px] max-w-full h-full bg-elevated border-l border-line shadow-pop flex flex-col">
        {/* 抽屉头部 */}
        <div className="h-12 shrink-0 px-5 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-1">
            <Sliders className="w-4 h-4 text-accent-ink" strokeWidth={1.75} />
            <span>偏好与模型设置</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-btn text-ink-3 hover:text-ink-1 hover:bg-hover transition-colors"
            title="关闭设置"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* 滚动内容区 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* 1. AI 模型配置 */}
          <section className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-3">
              <Cpu className="w-3.5 h-3.5 text-accent-ink" strokeWidth={1.75} />
              <span>AI 模型提供方</span>
            </div>

            <div className="bg-base border border-line rounded-card p-3.5 space-y-3">
              <div>
                <label className="block text-xs text-ink-2 mb-1">服务商预设</label>
                <select
                  className={inputCls}
                  value={settings.provider}
                  onChange={(e) => void handleProviderChange(e.target.value as LLMProvider)}
                >
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              {settings.provider !== 'mock' && (
                <>
                  <div>
                    <label className="block text-xs text-ink-2 mb-1">API Base URL</label>
                    <input
                      className={`${inputCls} font-mono`}
                      value={apiBaseUrl}
                      placeholder="https://api.openai.com/v1"
                      onChange={(e) => setApiBaseUrl(e.target.value)}
                      onBlur={() => void commitModelDraft()}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-ink-2 mb-1">API Key</label>
                    <div className="relative">
                      <input
                        className={`${inputCls} font-mono pr-8`}
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        placeholder={settings.provider === 'ollama' ? '本地 Ollama 可留空' : 'sk-...'}
                        onChange={(e) => setApiKey(e.target.value)}
                        onBlur={() => void commitModelDraft()}
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink-1"
                        title={showKey ? '隐藏 Key' : '显示 Key'}
                      >
                        {showKey ? (
                          <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                        ) : (
                          <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs text-ink-2 mb-1">文本模型</label>
                      <input
                        className={`${inputCls} font-mono`}
                        value={textModel}
                        onChange={(e) => setTextModel(e.target.value)}
                        onBlur={() => void commitModelDraft()}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-ink-2 mb-1">视觉模型（截图用）</label>
                      <input
                        className={`${inputCls} font-mono`}
                        value={visionModel}
                        placeholder="可留空"
                        onChange={(e) => setVisionModel(e.target.value)}
                        onBlur={() => void commitModelDraft()}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="pt-1 flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTestConnection()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn border border-line-strong bg-elevated text-xs font-medium text-ink-1 hover:border-accent hover:text-accent-ink disabled:opacity-50 transition-colors"
                >
                  {testing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <Wifi className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{testing ? '测试中…' : '测试连接'}</span>
                </button>

                {testResult && (
                  <div
                    className={[
                      'flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-1 rounded-btn text-xs tabular-nums',
                      testResult.ok
                        ? 'bg-success-soft text-success'
                        : 'bg-danger-soft text-danger',
                    ].join(' ')}
                  >
                    {testResult.ok ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">连接成功 ({testResult.latencyMs ?? 0} ms)</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="truncate" title={testResult.error}>
                          {testResult.error || '连接失败'}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 2. 全局快捷键录制 */}
          <section className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-3">
              <Keyboard className="w-3.5 h-3.5 text-accent-ink" strokeWidth={1.75} />
              <span>全局快捷键（点击按键录制）</span>
            </div>

            <div className="bg-base border border-line rounded-card divide-y divide-line">
              {HOTKEY_FIELDS.map((field) => {
                const current = settings.hotkeys[field.key];
                const norm = (current || '').trim().toLowerCase();
                const isConflict = norm !== '' && (hotkeyCounts.get(norm) ?? 0) > 1;
                return (
                  <div
                    key={field.key}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink-1">{field.label}</div>
                      <div className="text-[11px] text-ink-3 truncate">{field.desc}</div>
                    </div>
                    <ShortcutRecorder
                      label={field.label}
                      value={current}
                      conflict={isConflict}
                      onChange={(nextAcc) => {
                        void patchSettings({
                          hotkeys: {
                            ...settings.hotkeys,
                            [field.key]: nextAcc,
                          },
                        });
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. 采集与全能快贴偏好 */}
          <section className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-3">
              <Sliders className="w-3.5 h-3.5 text-accent-ink" strokeWidth={1.75} />
              <span>采集与全能快贴偏好</span>
            </div>

            <div className="bg-base border border-line rounded-card p-3.5 space-y-3.5 text-xs">
              {/* 连采模式 */}
              <ToggleRow
                title="连采模式"
                desc="开启后，每次普通复制都会自动进入拾片篮"
                checked={settings.collectMode}
                onChange={(checked) => void patchSettings({ collectMode: checked })}
              />

              {/* 粘贴模式 */}
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-line/70">
                <div>
                  <div className="font-medium text-ink-1">快贴模式</div>
                  <div className="text-[11px] text-ink-3">消耗模式贴后置灰；循环模式轮流贴出</div>
                </div>
                <Segmented<PasteMode>
                  value={settings.pasteMode}
                  options={[
                    { value: 'consume', label: '消耗' },
                    { value: 'cycle', label: '循环' },
                  ]}
                  onChange={(pasteMode) => void patchSettings({ pasteMode })}
                />
              </div>

              {/* 队列顺序 */}
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-line/70">
                <div>
                  <div className="font-medium text-ink-1">队列顺序</div>
                  <div className="text-[11px] text-ink-3">正序先入先贴 / 倒序最新先贴</div>
                </div>
                <Segmented<QueueOrder>
                  value={settings.queueOrder}
                  options={[
                    { value: 'fifo', label: '正序' },
                    { value: 'lifo', label: '倒序' },
                  ]}
                  onChange={(queueOrder) => void patchSettings({ queueOrder })}
                />
              </div>

              {/* 粘贴格式 */}
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-line/70">
                <div>
                  <div className="font-medium text-ink-1">快贴格式</div>
                  <div className="text-[11px] text-ink-3">纯文本去除源排版 / 保留富文本样式</div>
                </div>
                <Segmented<PasteFormat>
                  value={settings.pasteFormat}
                  options={[
                    { value: 'plain', label: '纯文本' },
                    { value: 'rich', label: '富文本' },
                  ]}
                  onChange={(pasteFormat) => void patchSettings({ pasteFormat })}
                />
              </div>

              {/* 连发分隔符 */}
              <div className="pt-1 border-t border-line/70 space-y-1.5">
                <div className="font-medium text-ink-1">连发分隔符</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {BURST_SEPARATORS.map((sep) => (
                    <button
                      key={sep.value}
                      type="button"
                      onClick={() => void patchSettings({ burstSeparator: sep.value })}
                      className={[
                        'py-1.5 px-1 rounded-btn border text-[11px] font-medium transition-colors',
                        settings.burstSeparator === sep.value
                          ? 'border-accent bg-accent-soft/60 text-accent-ink'
                          : 'border-line bg-elevated text-ink-2 hover:border-accent/60',
                      ].join(' ')}
                    >
                      {sep.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 开机自启 & 减弱动效 */}
              <div className="pt-2 border-t border-line/70 space-y-2.5">
                <ToggleRow
                  title="开机自启动"
                  desc="登录系统时自动在后台开启边缘拾片胶囊"
                  checked={settings.launchAtLogin}
                  onChange={(checked) => void patchSettings({ launchAtLogin: checked })}
                />
                <ToggleRow
                  title="减弱动效"
                  desc="关闭胶囊弹窗弹性动画与列表过渡"
                  checked={settings.reduceMotion}
                  onChange={(checked) => void patchSettings({ reduceMotion: checked })}
                />
              </div>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <div className="min-w-0">
        <div className="font-medium text-ink-1">{title}</div>
        <div className="text-[11px] text-ink-3">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={[
          'w-9 h-5 rounded-pill p-0.5 transition-colors shrink-0',
          checked ? 'bg-accent' : 'bg-line-strong',
        ].join(' ')}
      >
        <span
          className={[
            'block w-4 h-4 rounded-full bg-white shadow-sm transition-transform',
            checked ? 'translate-x-4' : 'translate-x-0',
          ].join(' ')}
        />
      </button>
    </label>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-btn border border-line bg-elevated p-0.5 shrink-0">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={[
            'px-2.5 py-1 rounded-[4px] text-[11px] font-medium transition-colors',
            value === opt.value
              ? 'bg-accent-soft text-accent-ink'
              : 'text-ink-2 hover:text-ink-1',
          ].join(' ')}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
