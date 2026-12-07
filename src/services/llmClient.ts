import type { Fragment, SynthRequest, TemplateKind, UserSettings } from '../types/schema';
import { buildUserMessage, systemPrompt } from './prompts';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

/** 流式回调；返回累计完整文本 */
export type OnChunk = (delta: string) => void;

/** 统一入口：按 provider 分发，返回模型累计输出的完整文本 */
export async function chatCompletion(
  settings: UserSettings,
  req: SynthRequest,
  fragments: Fragment[],
  onChunk: OnChunk,
): Promise<string> {
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(req.template) },
    { role: 'user', content: buildUserMessage(fragments, req.tweak) },
  ];
  if (settings.provider === 'mock') return mockStream(req.template, onChunk);
  switch (settings.provider) {
    case 'claude':
      return claudeStream(settings, req, messages, onChunk);
    case 'gemini':
      return geminiStream(settings, req, messages, onChunk);
    default:
      return openaiCompatStream(settings, req, messages, onChunk); // openai-compat / deepseek
  }
}

// ---------- OpenAI 兼容（openai-compat / deepseek） ----------
async function openaiCompatStream(
  s: UserSettings,
  req: SynthRequest,
  messages: ChatMessage[],
  onChunk: OnChunk,
): Promise<string> {
  const url = `${s.apiBaseUrl.replace(/\/$/, '')}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.apiKey}` },
    body: JSON.stringify({
      model: req.model || s.textModel,
      messages,
      stream: true,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  return readSse(res, (data) => {
    try {
      return JSON.parse(data).choices?.[0]?.delta?.content ?? '';
    } catch {
      return '';
    }
  }, onChunk);
}

// ---------- Claude Messages API ----------
async function claudeStream(
  s: UserSettings,
  req: SynthRequest,
  messages: ChatMessage[],
  onChunk: OnChunk,
): Promise<string> {
  const base = s.apiBaseUrl.replace(/\/$/, '') || 'https://api.anthropic.com';
  const res = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': s.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: req.model || s.textModel,
      max_tokens: 2048,
      system: messages[0].content,
      messages: [{ role: 'user', content: messages[1].content }],
      stream: true,
    }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
  return readSse(res, (data) => {
    try {
      const j = JSON.parse(data);
      return j.type === 'content_block_delta' ? (j.delta?.text ?? '') : '';
    } catch {
      return '';
    }
  }, onChunk);
}

// ---------- Gemini generateContent ----------
async function geminiStream(
  s: UserSettings,
  req: SynthRequest,
  messages: ChatMessage[],
  onChunk: OnChunk,
): Promise<string> {
  const base = s.apiBaseUrl.replace(/\/$/, '') || 'https://generativelanguage.googleapis.com';
  const model = req.model || s.textModel;
  const res = await fetch(
    `${base}/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${s.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: messages[0].content }] },
        contents: [{ role: 'user', parts: [{ text: messages[1].content }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  return readSse(res, (data) => {
    try {
      return JSON.parse(data).candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
    } catch {
      return '';
    }
  }, onChunk);
}

// ---------- SSE 读取 ----------
async function readSse(res: Response, extract: (data: string) => string, onChunk: OnChunk) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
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

// ---------- Mock 演示模式 ----------
const MOCK_DOCS: Record<TemplateKind, object> = {
  bento: {
    title: '碎片信息便当盒',
    payload: {
      cells: [
        { heading: '核心结论', body: { text: '碎片围绕同一主题形成完整信息链，可直接进入决策阶段。', refs: [1, 2] }, span: 6, variant: 'text' },
        { heading: '关键数字', body: { text: '碎片中提取出的核心量化信息', refs: [1] }, span: 3, variant: 'stat', stat: { value: '3', unit: '条来源' } },
        { heading: '来源构成', body: { text: '浏览器与聊天窗口各占一半，信息以产品对比为主。', refs: [1, 2] }, span: 3, variant: 'text' },
        { heading: '补充细节', body: { text: '部分碎片包含规格参数与价格区间，可用于横评。', refs: [2] }, span: 2, variant: 'text' },
        { heading: '注意', body: { text: 'Mock 模式：配置 API Key 后由真实模型生成。', refs: [1] }, span: 6, variant: 'text' },
      ],
    },
  },
  compare: {
    title: '决策对比表',
    payload: {
      options: ['方案 A', '方案 B'],
      rows: [
        { dim: '核心优势', cells: [{ text: '信息完整度更高', refs: [1] }, { text: '来源更权威', refs: [2] }] },
        { dim: '主要短板', cells: [{ text: '缺少价格数据', refs: [1] }, { text: '样本量小', refs: [2] }] },
        { dim: '适用场景', cells: [{ text: '快速决策', refs: [1] }, { text: '深度评估', refs: [2] }] },
      ],
      best: '方案 A',
      verdict: { text: '综合碎片信息，方案 A 信息完整度占优，建议优先采纳。', refs: [1, 2] },
    },
  },
  brief: {
    title: '一页纸汇报纪要',
    payload: {
      points: [
        { text: '本次收集的碎片围绕同一主题，信息链完整', refs: [1] },
        { text: '两条关键来源相互印证，可信度高', refs: [1, 2] },
        { text: '已具备进入下一阶段的信息密度', refs: [2] },
      ],
      data: [{ text: '共收集 2+ 条碎片，覆盖 2 个来源应用', refs: [1, 2] }],
      next: [{ text: '补齐价格维度信息后再次合成对比表', refs: [] }],
    },
  },
  trace: {
    title: '脉络溯源卡',
    payload: {
      timeline: [
        { fragmentRef: 1, note: { text: '起点：第一条碎片给出主题方向', refs: [1] } },
        { fragmentRef: 2, note: { text: '补充：第二条碎片提供佐证信息', refs: [2] } },
      ],
      conclusion: { text: '信息链自第一条碎片逐步收敛到当前结论，路径完整。', refs: [1, 2] },
    },
  },
};

async function mockStream(template: TemplateKind, onChunk: OnChunk): Promise<string> {
  const json = JSON.stringify(MOCK_DOCS[template]);
  // 假流式：每 40ms 吐一段，模拟真实节奏
  const step = 40;
  for (let i = 0; i < json.length; i += step) {
    await new Promise((r) => setTimeout(r, 40));
    onChunk(json.slice(i, i + step));
  }
  return json;
}
