import { z } from 'zod';
import type { CardDocument, TemplateKind } from '../types/schema';

const citedText = z.object({
  text: z.string(),
  refs: z.array(z.number().int().positive()),
});

const bento = z.object({
  cells: z
    .array(
      z.object({
        heading: z.string(),
        body: citedText,
        span: z.union([z.literal(2), z.literal(3), z.literal(6)]),
        variant: z.enum(['text', 'stat']).default('text'),
        stat: z.object({ value: z.string(), unit: z.string() }).optional(),
      }),
    )
    .min(1),
});

const compare = z.object({
  options: z.array(z.string()).min(2).max(4),
  rows: z.array(z.object({ dim: z.string(), cells: z.array(citedText) })).min(1),
  best: z.string(),
  verdict: citedText,
});

const brief = z.object({
  points: z.array(citedText).min(1),
  data: z.array(citedText),
  next: z.array(citedText),
});

const trace = z.object({
  timeline: z.array(z.object({ fragmentRef: z.number().int().positive(), note: citedText })),
  conclusion: citedText,
});

const PAYLOAD: Record<TemplateKind, z.ZodTypeAny> = { bento, compare, brief, trace };

const doc = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  payload: z.unknown(),
});

export class SynthValidationError extends Error {
  constructor(
    message: string,
    public readonly raw: string,
  ) {
    super(message);
  }
}

/** 遍历所有 CitedText，收集 refs */
function collectRefs(payload: unknown, template: TemplateKind): number[] {
  const refs: number[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Record<string, unknown>;
    if (typeof o.text === 'string' && Array.isArray(o.refs)) refs.push(...(o.refs as number[]));
    else Object.values(o).forEach(walk);
  };
  walk(payload);
  if (template === 'trace') {
    for (const t of (payload as { timeline?: { fragmentRef: number }[] }).timeline ?? [])
      refs.push(t.fragmentRef);
  }
  return refs;
}

/**
 * 校验 LLM 输出 → CardDocument。
 * 规则（03 文档 §3.4）：JSON 合法 → schema 合法 → refs ∈ [1,n] → verdict/conclusion refs 非空。
 * 失败抛 SynthValidationError（带原文供修复重试）。
 */
export function validateCardDocument(
  raw: string,
  template: TemplateKind,
  fragmentIds: string[],
): CardDocument {
  let json: unknown;
  try {
    json = JSON.parse(stripFence(raw));
  } catch (e) {
    throw new SynthValidationError(`JSON 解析失败: ${(e as Error).message}`, raw);
  }
  const top = doc.safeParse(json);
  if (!top.success) throw new SynthValidationError(`顶层结构不合法: ${top.error.message}`, raw);
  const payload = PAYLOAD[template].safeParse(top.data.payload);
  if (!payload.success) throw new SynthValidationError(`payload 结构不合法: ${payload.error.message}`, raw);

  const n = fragmentIds.length;
  const refs = collectRefs(payload.data, template);
  const bad = refs.filter((r) => r < 1 || r > n);
  if (bad.length) throw new SynthValidationError(`溯源编号越界: [${bad.join(',')}] ∉ [1,${n}]`, raw);

  // verdict/conclusion 引用不能为空
  const p = payload.data as Record<string, unknown>;
  for (const key of ['verdict', 'conclusion'] as const) {
    const ct = p[key] as { refs?: number[] } | undefined;
    if (ct && Array.isArray(ct.refs) && ct.refs.length === 0)
      throw new SynthValidationError(`${key} 缺少溯源引用`, raw);
  }

  const cited = new Set(refs);
  return {
    template,
    title: top.data.title,
    subtitle: top.data.subtitle,
    payload: payload.data as CardDocument['payload'],
    citedIds: fragmentIds.filter((_, i) => cited.has(i + 1)),
  };
}

function stripFence(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  return (m ? m[1] : s).trim();
}
