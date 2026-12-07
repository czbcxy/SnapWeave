import { z } from 'zod';
import type {
  BentoCell,
  BentoPayload,
  BriefPayload,
  CardDocument,
  CitedText,
  CompareOptionHeader,
  ComparePayload,
  TemplateKind,
  TracePayload,
} from '../types/schema';

const citedTextSchema = z.object({
  text: z.string(),
  refs: z.array(z.coerce.number().int()).default([]),
});

function snapSpan(val: unknown): 2 | 3 | 4 | 6 {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return 3;
  if (n <= 2) return 2;
  if (n === 3) return 3;
  if (n <= 5) return 4;
  return 6;
}

const bentoSchema = z.object({
  cells: z
    .array(
      z.object({
        heading: z.string(),
        body: citedTextSchema,
        span: z.preprocess(snapSpan, z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(6)])),
        variant: z.enum(['text', 'stat', 'image']).default('text'),
        stat: z
          .object({
            value: z.string(),
            unit: z.string().default(''),
          })
          .optional(),
        imageRef: z.coerce.number().int().optional(),
      }),
    )
    .min(1),
});

const compareOptionSchema = z.union([
  z.string().min(1).transform((name): CompareOptionHeader => ({ name })),
  z.object({
    name: z.string().min(1),
    imageRef: z.coerce.number().int().optional(),
  }),
]);

const compareSchema = z.object({
  options: z.array(compareOptionSchema).min(2).max(4),
  rows: z
    .array(
      z.object({
        dim: z.string(),
        cells: z.array(citedTextSchema),
      }),
    )
    .min(1),
  best: z.string().default(''),
  verdict: citedTextSchema,
});

const briefSchema = z.object({
  points: z.array(citedTextSchema).min(1),
  data: z.array(citedTextSchema).default([]),
  next: z.array(citedTextSchema).default([]),
});

const traceSchema = z.object({
  timeline: z
    .array(
      z.object({
        fragmentRef: z.coerce.number().int(),
        stageLabel: z.string().optional(),
        note: citedTextSchema,
        imageRef: z.coerce.number().int().optional(),
      }),
    )
    .min(1),
  conclusion: citedTextSchema,
});

const PAYLOAD_SCHEMA: Record<TemplateKind, z.ZodTypeAny> = {
  bento: bentoSchema,
  compare: compareSchema,
  brief: briefSchema,
  trace: traceSchema,
};

const topDocSchema = z.object({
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

function stripFence(s: string): string {
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : s).trim();
  if (candidate.startsWith('{') && candidate.endsWith('}')) return candidate;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

function sanitizeRefs(refs: number[], maxRef: number, citedSet: Set<number>): number[] {
  const clean: number[] = [];
  const seen = new Set<number>();
  for (const r of refs) {
    if (Number.isInteger(r) && r >= 1 && r <= maxRef && !seen.has(r)) {
      seen.add(r);
      clean.push(r);
      citedSet.add(r);
    }
  }
  return clean;
}

function sanitizeImageRef(imageRef: number | undefined, maxRef: number, citedSet: Set<number>): number | undefined {
  if (typeof imageRef === 'number' && Number.isInteger(imageRef) && imageRef >= 1 && imageRef <= maxRef) {
    citedSet.add(imageRef);
    return imageRef;
  }
  return undefined;
}

function sanitizeCitedText(ct: CitedText, maxRef: number, citedSet: Set<number>): CitedText {
  return {
    text: ct.text,
    refs: sanitizeRefs(ct.refs, maxRef, citedSet),
  };
}

function ensureFallbackRefs(ct: CitedText, citedSet: Set<number>, maxRef: number): CitedText {
  if (ct.refs.length > 0 || maxRef < 1) return ct;
  const fallback = Array.from(citedSet).slice(0, 2);
  const refs = fallback.length > 0 ? fallback : [1];
  refs.forEach((r) => citedSet.add(r));
  return { ...ct, refs };
}

function sanitizePayload(
  template: TemplateKind,
  rawPayload: unknown,
  maxRef: number,
  citedSet: Set<number>,
): BentoPayload | ComparePayload | BriefPayload | TracePayload {
  switch (template) {
    case 'bento': {
      const parsed = rawPayload as z.infer<typeof bentoSchema>;
      const cells: BentoCell[] = parsed.cells.map((cell) => {
        const cleanImageRef = sanitizeImageRef(cell.imageRef, maxRef, citedSet);
        const variant = cell.variant === 'image' && cleanImageRef === undefined ? 'text' : cell.variant;
        return {
          heading: cell.heading,
          body: sanitizeCitedText(cell.body, maxRef, citedSet),
          span: cell.span,
          variant,
          ...(variant === 'stat' && cell.stat ? { stat: cell.stat } : {}),
          ...(cleanImageRef !== undefined ? { imageRef: cleanImageRef } : {}),
        };
      });
      return { cells };
    }

    case 'compare': {
      const parsed = rawPayload as z.infer<typeof compareSchema>;
      const options: CompareOptionHeader[] = parsed.options.map((opt) => {
        const cleanImageRef = sanitizeImageRef(opt.imageRef, maxRef, citedSet);
        return {
          name: opt.name,
          ...(cleanImageRef !== undefined ? { imageRef: cleanImageRef } : {}),
        };
      });

      const rows = parsed.rows.map((row) => {
        const cells = options.map((_, idx) => {
          const cell = row.cells[idx];
          return cell
            ? sanitizeCitedText(cell, maxRef, citedSet)
            : { text: '—', refs: [] };
        });
        return { dim: row.dim, cells };
      });

      const optionNames = options.map((o) => o.name);
      const best = optionNames.includes(parsed.best) ? parsed.best : optionNames[0];
      const verdict = ensureFallbackRefs(
        sanitizeCitedText(parsed.verdict, maxRef, citedSet),
        citedSet,
        maxRef,
      );
      return { options, rows, best, verdict };
    }

    case 'brief': {
      const parsed = rawPayload as z.infer<typeof briefSchema>;
      return {
        points: parsed.points.map((p) => sanitizeCitedText(p, maxRef, citedSet)),
        data: parsed.data.map((d) => sanitizeCitedText(d, maxRef, citedSet)),
        next: parsed.next.map((n) => sanitizeCitedText(n, maxRef, citedSet)),
      };
    }

    case 'trace': {
      const parsed = rawPayload as z.infer<typeof traceSchema>;
      const timeline = parsed.timeline.map((item) => {
        const note = sanitizeCitedText(item.note, maxRef, citedSet);
        let fragmentRef = item.fragmentRef;
        if (!Number.isInteger(fragmentRef) || fragmentRef < 1 || fragmentRef > maxRef) {
          fragmentRef = note.refs[0] ?? (maxRef >= 1 ? Math.min(Math.max(1, Math.round(fragmentRef || 1)), maxRef) : 1);
        }
        if (fragmentRef >= 1 && fragmentRef <= maxRef) {
          citedSet.add(fragmentRef);
        }
        const cleanImageRef = sanitizeImageRef(item.imageRef, maxRef, citedSet);
        return {
          fragmentRef,
          ...(item.stageLabel ? { stageLabel: item.stageLabel } : {}),
          note,
          ...(cleanImageRef !== undefined ? { imageRef: cleanImageRef } : {}),
        };
      });
      const conclusion = ensureFallbackRefs(
        sanitizeCitedText(parsed.conclusion, maxRef, citedSet),
        citedSet,
        maxRef,
      );
      return { timeline, conclusion };
    }
  }
}

/**
 * 校验并归一化 LLM 输出 → CardDocument。
 * - 自动兼容 compare.options 为 string[] 的输出并归一化为 { name }[]；
 * - 越界的 refs 与 imageRef 自动过滤修正（1..fragmentIds.length），不直接崩掉。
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

  const top = topDocSchema.safeParse(json);
  if (!top.success) {
    throw new SynthValidationError(`顶层结构不合法: ${top.error.message}`, raw);
  }

  const payloadParsed = PAYLOAD_SCHEMA[template].safeParse(top.data.payload);
  if (!payloadParsed.success) {
    throw new SynthValidationError(`payload 结构不合法: ${payloadParsed.error.message}`, raw);
  }

  const citedSet = new Set<number>();
  const cleanPayload = sanitizePayload(template, payloadParsed.data, fragmentIds.length, citedSet);

  return {
    template,
    title: top.data.title.trim(),
    ...(top.data.subtitle?.trim() ? { subtitle: top.data.subtitle.trim() } : {}),
    payload: cleanPayload,
    citedIds: fragmentIds.filter((_, i) => citedSet.has(i + 1)),
  };
}
