import type {
  BentoCell,
  CompareOptionHeader,
  Fragment,
  LLMProvider,
  SynthRequest,
  TemplateKind,
  UserSettings,
} from '../types/schema';
import { normalizeSettings } from '../types/schema';
import { formatFragmentPromptText, systemPrompt } from './prompts';

export const PROVIDER_DEFAULTS: Record<LLMProvider, { apiBaseUrl: string; textModel: string; visionModel: string }> = {
  mock: { apiBaseUrl: '', textModel: 'mock-preview', visionModel: 'mock-vision' },
  deepseek: { apiBaseUrl: 'https://api.deepseek.com/v1', textModel: 'deepseek-chat', visionModel: '' },
  'openai-compat': { apiBaseUrl: 'https://api.openai.com/v1', textModel: 'gpt-4o-mini', visionModel: 'gpt-4o-mini' },
  gemini: {
    apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    textModel: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash',
  },
  claude: { apiBaseUrl: 'https://api.anthropic.com', textModel: 'claude-3-5-sonnet-latest', visionModel: 'claude-3-5-sonnet-latest' },
  ollama: { apiBaseUrl: 'http://localhost:11434/v1', textModel: 'qwen2.5:7b', visionModel: 'llava' },
};

/** 流式回调；接收增量文本块 */
export type OnChunk = (delta: string) => void;

interface LoadedImage {
  mimeType: 'image/jpeg' | 'image/png';
  base64: string;
}

interface PromptSegment {
  text: string;
  image: LoadedImage | null;
}

const dynamicImport = new Function('specifier', 'return import(specifier);') as <T>(
  specifier: string,
) => Promise<T>;

/** 读取 userData/${imagePath} 并压缩长边 <= 1280px 转为 Base64；非 Electron 或读盘失败时静默返回 null */
async function loadLocalImageAsBase64(relPath: string): Promise<LoadedImage | null> {
  try {
    const proc = (globalThis as { process?: { versions?: { electron?: string } } }).process;
    if (!proc?.versions?.electron) return null;

    const [electronRaw, fsMod, pathMod] = await Promise.all([
      dynamicImport<{
        default?: {
          app?: { getPath: (name: string) => string };
          nativeImage?: {
            createFromBuffer: (buf: Uint8Array) => {
              isEmpty: () => boolean;
              getSize: () => { width: number; height: number };
              resize: (opts: { width?: number; height?: number }) => { toJPEG: (q: number) => Uint8Array };
              toJPEG: (q: number) => Uint8Array;
            };
          };
        };
        app?: { getPath: (name: string) => string };
        nativeImage?: {
          createFromBuffer: (buf: Uint8Array) => {
            isEmpty: () => boolean;
            getSize: () => { width: number; height: number };
            resize: (opts: { width?: number; height?: number }) => { toJPEG: (q: number) => Uint8Array };
            toJPEG: (q: number) => Uint8Array;
          };
        };
      }>('electron'),
      dynamicImport<{ readFile: (p: string) => Promise<Uint8Array & { toString: (enc: string) => string }> }>(
        'node:fs/promises',
      ),
      dynamicImport<{ resolve: (...paths: string[]) => string; sep: string }>('node:path'),
    ]);

    const electronApi = electronRaw.default ?? electronRaw;
    const userDataDir = electronApi.app?.getPath('userData');
    if (!userDataDir) return null;

    const baseDir = pathMod.resolve(userDataDir);
    const targetPath = pathMod.resolve(baseDir, relPath);
    if (!targetPath.startsWith(baseDir + pathMod.sep)) return null;

    const buf = await fsMod.readFile(targetPath);
    const ni = electronApi.nativeImage;
    if (ni) {
      const img = ni.createFromBuffer(buf);
      if (!img.isEmpty()) {
        const { width, height } = img.getSize();
        const processed =
          Math.max(width, height) > 1280
            ? img.resize(width >= height ? { width: 1280 } : { height: 1280 })
            : img;
        const jpeg = processed.toJPEG(85);
        return { mimeType: 'image/jpeg', base64: toBase64(jpeg) };
      }
    }

    const mimeType = relPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    return { mimeType, base64: toBase64(buf) };
  } catch {
    return null;
  }
}

function toBase64(bytes: Uint8Array): string {
  const maybeBuf = bytes as Uint8Array & { toString?: (enc: string) => string };
  if (typeof maybeBuf.toString === 'function') {
    const encoded = maybeBuf.toString('base64');
    if (encoded && !encoded.includes(',')) return encoded;
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function assemblePromptSegments(
  settings: UserSettings,
  fragments: Fragment[],
  tweak?: string,
): Promise<{ segments: PromptSegment[]; hasVisionImages: boolean }> {
  const visionEnabled = Boolean(settings.visionModel?.trim());
  const segments: PromptSegment[] = [];
  let hasVisionImages = false;

  for (let i = 0; i < fragments.length; i++) {
    const f = fragments[i];
    let loaded: LoadedImage | null = null;
    if (visionEnabled && (f.kind === 'image' || f.kind === 'snip') && f.imagePath) {
      loaded = await loadLocalImageAsBase64(f.imagePath);
      if (loaded) hasVisionImages = true;
    }
    const text = formatFragmentPromptText(f, i + 1, loaded !== null);
    segments.push({ text, image: loaded });
  }

  if (tweak?.trim()) {
    segments.push({ text: `【用户微调要求】：${tweak.trim()}`, image: null });
  }

  return { segments, hasVisionImages };
}

function resolveBaseUrl(s: UserSettings): string {
  const trimmed = s.apiBaseUrl.trim().replace(/\/+$/, '');
  if (trimmed) return trimmed;
  return PROVIDER_DEFAULTS[s.provider].apiBaseUrl.replace(/\/+$/, '');
}

/** 统一入口：按 provider 分发，返回模型累计输出的完整文本 */
export async function chatCompletion(
  settings: UserSettings,
  req: SynthRequest,
  fragments: Fragment[],
  onChunk: OnChunk,
): Promise<string> {
  if (settings.provider === 'mock') {
    return mockStream(req.template, fragments, req.tweak, onChunk);
  }

  const sys = systemPrompt(req.template);
  const { segments, hasVisionImages } = await assemblePromptSegments(settings, fragments, req.tweak);
  const model =
    (hasVisionImages && settings.visionModel.trim()) ||
    req.model?.trim() ||
    settings.textModel.trim() ||
    PROVIDER_DEFAULTS[settings.provider].textModel;

  switch (settings.provider) {
    case 'claude':
      return claudeStream(settings, model, sys, segments, onChunk);
    case 'gemini': {
      const base = resolveBaseUrl(settings);
      if (base.includes('/openai')) {
        return openaiCompatStream(settings, base, model, sys, segments, onChunk);
      }
      return geminiNativeStream(settings, base, model, sys, segments, onChunk);
    }
    case 'deepseek':
    case 'openai-compat':
    case 'ollama':
    default: {
      const base = resolveBaseUrl(settings);
      return openaiCompatStream(settings, base, model, sys, segments, onChunk);
    }
  }
}

/** 一键测试模型 API 连通性（发送 max_tokens: 8 极简探测请求） */
export async function testConnection(
  cfg: Partial<UserSettings>,
): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const s = normalizeSettings(cfg);
  if (s.provider === 'mock') {
    return { ok: true, latencyMs: 1 };
  }

  const base = resolveBaseUrl(s);
  if (!base) {
    return { ok: false, error: '请填写 API Base URL' };
  }
  if (s.provider !== 'ollama' && !s.apiKey.trim()) {
    return { ok: false, error: '请先填写 API Key' };
  }

  const model = s.textModel.trim() || PROVIDER_DEFAULTS[s.provider].textModel;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const startedAt = Date.now();

  try {
    let res: Response;
    if (s.provider === 'claude') {
      res = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': s.apiKey.trim(),
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'ping' }],
          stream: false,
        }),
      });
    } else if (s.provider === 'gemini' && !base.includes('/openai')) {
      res = await fetch(
        `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(s.apiKey.trim())}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
            generationConfig: { maxOutputTokens: 8 },
          }),
        },
      );
    } else {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (s.apiKey.trim()) {
        headers.Authorization = `Bearer ${s.apiKey.trim()}`;
      }
      res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify({
          model,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'ping' }],
          stream: false,
        }),
      });
    }

    const latencyMs = Date.now() - startedAt;
    if (!res.ok) {
      const rawErr = (await res.text()).slice(0, 240);
      return { ok: false, latencyMs, error: `HTTP ${res.status}: ${rawErr || res.statusText}` };
    }
    return { ok: true, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error && err.name === 'AbortError'
      ? '连接超时 (15s)'
      : err instanceof Error
        ? err.message
        : String(err);
    return { ok: false, latencyMs, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- OpenAI 兼容流式（openai-compat / deepseek / ollama / gemini-openai） ----------
type OpenAIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

async function openaiCompatStream(
  s: UserSettings,
  base: string,
  model: string,
  systemText: string,
  segments: PromptSegment[],
  onChunk: OnChunk,
): Promise<string> {
  const hasImages = segments.some((seg) => seg.image !== null);
  const userContent: string | OpenAIContentPart[] = hasImages
    ? segments.flatMap((seg): OpenAIContentPart[] => {
        const parts: OpenAIContentPart[] = [{ type: 'text', text: seg.text }];
        if (seg.image) {
          parts.push({
            type: 'image_url',
            image_url: { url: `data:${seg.image.mimeType};base64,${seg.image.base64}` },
          });
        }
        return parts;
      })
    : segments.map((seg) => seg.text).join('\n\n');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (s.apiKey.trim()) {
    headers.Authorization = `Bearer ${s.apiKey.trim()}`;
  }

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemText },
      { role: 'user', content: userContent },
    ],
    stream: true,
  };
  if (s.provider !== 'ollama' && !hasImages) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  return readSse(
    res,
    (data) => {
      try {
        return JSON.parse(data).choices?.[0]?.delta?.content ?? '';
      } catch {
        return '';
      }
    },
    onChunk,
  );
}

// ---------- Claude Messages API ----------
type ClaudeContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg' | 'image/png'; data: string } };

async function claudeStream(
  s: UserSettings,
  model: string,
  systemText: string,
  segments: PromptSegment[],
  onChunk: OnChunk,
): Promise<string> {
  const base = resolveBaseUrl(s) || 'https://api.anthropic.com';
  const hasImages = segments.some((seg) => seg.image !== null);
  const userContent: string | ClaudeContentPart[] = hasImages
    ? segments.flatMap((seg): ClaudeContentPart[] => {
        const parts: ClaudeContentPart[] = [{ type: 'text', text: seg.text }];
        if (seg.image) {
          parts.push({
            type: 'image',
            source: { type: 'base64', media_type: seg.image.mimeType, data: seg.image.base64 },
          });
        }
        return parts;
      })
    : segments.map((seg) => seg.text).join('\n\n');

  const res = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': s.apiKey.trim(),
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system: systemText,
      messages: [{ role: 'user', content: userContent }],
      stream: true,
    }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
  return readSse(
    res,
    (data) => {
      try {
        const j = JSON.parse(data);
        return j.type === 'content_block_delta' ? (j.delta?.text ?? '') : '';
      } catch {
        return '';
      }
    },
    onChunk,
  );
}

// ---------- Gemini 原生 generateContent ----------
type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

async function geminiNativeStream(
  s: UserSettings,
  base: string,
  model: string,
  systemText: string,
  segments: PromptSegment[],
  onChunk: OnChunk,
): Promise<string> {
  const parts: GeminiPart[] = segments.flatMap((seg): GeminiPart[] => {
    const out: GeminiPart[] = [{ text: seg.text }];
    if (seg.image) {
      out.push({ inlineData: { mimeType: seg.image.mimeType, data: seg.image.base64 } });
    }
    return out;
  });

  const res = await fetch(
    `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(s.apiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  return readSse(
    res,
    (data) => {
      try {
        return (
          JSON.parse(data)
            .candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '')
            .join('') ?? ''
        );
      } catch {
        return '';
      }
    },
    onChunk,
  );
}

// ---------- SSE 读取 ----------
async function readSse(res: Response, extract: (data: string) => string, onChunk: OnChunk): Promise<string> {
  if (!res.body) throw new Error('响应体为空');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return full;
      const delta = extract(data);
      if (delta) {
        full += delta;
        onChunk(delta);
      }
    }
  }
  return full;
}

// ---------- Mock 智能演示模式（感知真实碎片与图片配图） ----------
function clipText(text: string, maxLen: number): string {
  const single = text.replace(/\s+/g, ' ').trim();
  if (!single) return '';
  return single.length > maxLen ? `${single.slice(0, maxLen - 1)}…` : single;
}

function fragmentSummary(f: Fragment, idx1Based: number, maxLen = 44): string {
  if (f.kind === 'image' || f.kind === 'snip') {
    const caption = clipText(f.text, maxLen);
    return caption || `${f.source.domain || f.source.appName || '屏幕'}截图 #${idx1Based}`;
  }
  if (f.kind === 'file') {
    return clipText(f.filePaths?.join(', ') || f.text, maxLen) || `文件碎片 #${idx1Based}`;
  }
  return clipText(f.text, maxLen) || `碎片 #${idx1Based}`;
}

function sourceName(f: Fragment): string {
  return f.source.domain || f.source.appName || '本地记录';
}

function extractHighlightMetric(fragments: Fragment[]): { value: string; unit: string; ref: number } | null {
  for (let i = 0; i < fragments.length; i++) {
    const m = fragments[i].text.match(/(\d+(?:\.\d+)?)\s*(%|小时|分钟|元|万|GB|TB|ms|秒|天|折|倍)/i);
    if (m) {
      return { value: m[1], unit: m[2], ref: i + 1 };
    }
  }
  return null;
}

function buildMockDoc(template: TemplateKind, fragments: Fragment[], tweak?: string): object {
  const n = Math.max(1, fragments.length);
  const allRefs = Array.from({ length: n }, (_, i) => i + 1);
  const imageRefs = fragments
    .map((f, idx) => (f.kind === 'image' || f.kind === 'snip' ? idx + 1 : -1))
    .filter((ref) => ref > 0);
  const firstTextIdx = fragments.findIndex((f) => f.kind !== 'image' && f.kind !== 'snip');
  const leadRef = firstTextIdx >= 0 ? firstTextIdx + 1 : 1;
  const leadText = fragmentSummary(fragments[leadRef - 1], leadRef, 48);
  const secondRef = n >= 2 ? (leadRef === 1 ? 2 : 1) : 1;
  const secondText = fragmentSummary(fragments[secondRef - 1], secondRef, 48);
  const uniqueSources = Array.from(new Set(fragments.map(sourceName)));
  const metric = extractHighlightMetric(fragments);
  const tweakTag = tweak?.trim() ? `（按“${clipText(tweak, 12)}”微调）` : '';

  switch (template) {
    case 'bento': {
      const cells: BentoCell[] = [];
      if (imageRefs.length > 0) {
        const imgRef = imageRefs[0];
        cells.push({
          heading: '核心结论',
          body: { text: `${leadText}，结合截图依据完成交叉印证${tweakTag}。`, refs: Array.from(new Set([leadRef, secondRef])) },
          span: 4,
          variant: 'text',
        });
        cells.push({
          heading: '实景截图',
          body: { text: fragmentSummary(fragments[imgRef - 1], imgRef, 28), refs: [imgRef] },
          span: 2,
          variant: 'image',
          imageRef: imgRef,
        });
      } else {
        cells.push({
          heading: '核心结论',
          body: { text: `${leadText}${tweakTag}。`, refs: Array.from(new Set([leadRef, secondRef])) },
          span: 6,
          variant: 'text',
        });
      }

      cells.push({
        heading: metric ? '核心指标' : '碎片总量',
        body: {
          text: metric ? `提取自 [${metric.ref}] 号来源的关键量化指标` : `共汇聚 ${uniqueSources.length} 个来源窗口信息`,
          refs: [metric ? metric.ref : 1],
        },
        span: 2,
        variant: 'stat',
        stat: metric ? { value: metric.value, unit: metric.unit } : { value: String(n), unit: '条碎片' },
      });

      cells.push({
        heading: '补充事实',
        body: { text: secondText, refs: [secondRef] },
        span: 4,
        variant: 'text',
      });

      if (n >= 3) {
        cells.push({
          heading: '来源分布',
          body: { text: `覆盖 ${uniqueSources.slice(0, 3).join(' / ')}，证据链可回溯核验。`, refs: allRefs.slice(0, 4) },
          span: 3,
          variant: 'text',
        });
        cells.push({
          heading: '核验提示',
          body: { text: `${fragmentSummary(fragments[n - 1], n, 36)}（Mock 演示预览）`, refs: [n] },
          span: 3,
          variant: 'text',
        });
      }

      return {
        title: `${clipText(leadText, 16) || '多源碎片结构化汇总'}`,
        subtitle: `基于 ${n} 条采集碎片 · Mock 智能预览`,
        payload: { cells },
      };
    }

    case 'compare': {
      const optAName = sourceName(fragments[0]) === sourceName(fragments[secondRef - 1])
        ? '方案 A'
        : `${sourceName(fragments[0])} 方案`;
      const optBName = sourceName(fragments[0]) === sourceName(fragments[secondRef - 1])
        ? '方案 B'
        : `${sourceName(fragments[secondRef - 1])} 方案`;

      const options: CompareOptionHeader[] = [
        { name: optAName, ...(imageRefs[0] ? { imageRef: imageRefs[0] } : {}) },
        { name: optBName, ...(imageRefs[1] ? { imageRef: imageRefs[1] } : {}) },
      ];

      return {
        title: `${optAName} vs ${optBName} 核心横评`,
        subtitle: `提炼自 ${n} 条实时采集碎片${tweakTag}`,
        payload: {
          options,
          rows: [
            {
              dim: '核心信息',
              cells: [
                { text: fragmentSummary(fragments[0], 1, 36), refs: [1] },
                { text: fragmentSummary(fragments[secondRef - 1], secondRef, 36), refs: [secondRef] },
              ],
            },
            {
              dim: '来源可信度',
              cells: [
                { text: `源自 ${sourceName(fragments[0])}`, refs: [1] },
                { text: `源自 ${sourceName(fragments[secondRef - 1])}`, refs: [secondRef] },
              ],
            },
            {
              dim: '关键指标',
              cells: [
                { text: metric ? `${metric.value} ${metric.unit}` : '信息完整度较高', refs: [metric ? metric.ref : 1] },
                { text: imageRefs.length > 0 ? '含原始截图实证' : '纯文本描述为主', refs: [imageRefs[0] ?? secondRef] },
              ],
            },
            {
              dim: '适用倾向',
              cells: [
                { text: '适合作为主力参照基准', refs: [1] },
                { text: '适合用于交叉比对补充', refs: [secondRef] },
              ],
            },
          ],
          best: optAName,
          verdict: {
            text: `综合当前 ${n} 条碎片依据，优先参考 ${optAName}，并结合 ${optBName} 细节作最终决策。`,
            refs: Array.from(new Set([1, secondRef])),
          },
        },
      };
    }

    case 'brief': {
      const points = fragments.slice(0, 3).map((f, idx) => ({
        text: `${fragmentSummary(f, idx + 1, 40)}（${sourceName(f)}）`,
        refs: [idx + 1],
      }));
      const data = [
        {
          text: metric
            ? `关键量化指标：${metric.value}${metric.unit}（源自碎片 #${metric.ref}）`
            : `本次共汇总 ${n} 条碎片，覆盖 ${uniqueSources.length} 个信息源`,
          refs: [metric ? metric.ref : 1],
        },
        ...(imageRefs.length > 0
          ? [{ text: `包含 ${imageRefs.length} 张原始截图依据，可点击溯源角标核对原图`, refs: imageRefs.slice(0, 3) }]
          : []),
      ];
      const next = [
        { text: `核验 ${sourceName(fragments[0])} 原文上下文并确认关键细节`, refs: [1] },
        { text: `配置真实大模型 API Key 以生成深度定制结论${tweakTag}`, refs: [secondRef] },
      ];
      return {
        title: `${clipText(leadText, 16) || '一页纸汇报纪要'}`,
        subtitle: `覆盖 ${uniqueSources.slice(0, 3).join(' · ')}`,
        payload: { points, data, next },
      };
    }

    case 'trace': {
      const labels = ['采集', '佐证', '实测', '补充', '核验', '汇总'];
      const timeline = fragments.slice(0, 6).map((f, idx) => {
        const ref = idx + 1;
        const isImg = f.kind === 'image' || f.kind === 'snip';
        return {
          fragmentRef: ref,
          stageLabel: labels[idx] ?? `节点${ref}`,
          note: { text: fragmentSummary(f, ref, 42), refs: [ref] },
          ...(isImg ? { imageRef: ref } : {}),
        };
      });
      return {
        title: `证据链脉络：${clipText(leadText, 12) || '跨窗信息追踪'}`,
        subtitle: `按采集顺序串联 ${timeline.length} 个关键节点`,
        payload: {
          timeline,
          conclusion: {
            text: `信息链自 #1（${sourceName(fragments[0])}）起逐步印证至 #${n}，脉络闭环完整${tweakTag}。`,
            refs: allRefs.slice(0, 4),
          },
        },
      };
    }
  }
}

async function mockStream(
  template: TemplateKind,
  fragments: Fragment[],
  tweak: string | undefined,
  onChunk: OnChunk,
): Promise<string> {
  const json = JSON.stringify(buildMockDoc(template, fragments, tweak));
  const step = 48;
  for (let i = 0; i < json.length; i += step) {
    await new Promise((r) => setTimeout(r, 32));
    onChunk(json.slice(i, i + step));
  }
  return json;
}
