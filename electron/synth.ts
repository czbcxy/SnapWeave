import { WebContents } from 'electron';
import type { Fragment, SynthRequest } from '../src/types/schema';
import { chatCompletion } from '../src/services/llmClient';
import { SynthValidationError, validateCardDocument } from '../src/services/validate';
import { basket, history, settings } from './storage/localStore';

export type SynthResult =
  | { ok: true; card: ReturnType<typeof validateCardDocument> }
  | { ok: false; error: string; raw?: string };

/**
 * 合成管线：取碎片 → 流式调用 → 校验（失败回喂重试一次）→ 归档+历史。
 */
export async function runSynth(sender: WebContents, req: SynthRequest): Promise<SynthResult> {
  const frags = req.fragmentIds
    .map((id) => basket.list().find((f) => f.id === id))
    .filter((f): f is Fragment => !!f);
  if (frags.length < 2 || frags.length > 15)
    return { ok: false, error: `需要 2–15 条碎片，当前 ${frags.length} 条` };

  const s = settings.get();
  const onChunk = (c: string) => sender.send('synth:stream-chunk', c);

  let raw = '';
  let lastErr = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const effReq: SynthRequest =
      attempt === 0
        ? req
        : { ...req, tweak: `${req.tweak ?? ''}\n[上次输出未通过校验：${lastErr}。请严格输出合法 JSON 并修正。]` };
    try {
      raw = await chatCompletion(s, effReq, frags, attempt === 0 ? onChunk : () => {});
      const card = validateCardDocument(raw, req.template, req.fragmentIds);
      basket.archiveAll();
      history.push(card, req.theme, frags);
      return { ok: true, card };
    } catch (e) {
      lastErr = e instanceof SynthValidationError ? e.message : (e as Error).message;
      if (!(e instanceof SynthValidationError)) return { ok: false, error: lastErr };
    }
  }
  return { ok: false, error: `输出校验失败: ${lastErr}`, raw };
}
