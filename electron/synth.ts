import type { WebContents } from 'electron';
import type { Fragment, SynthRequest, SynthResult } from '../src/types/schema';
import { chatCompletion } from '../src/services/llmClient';
import { SynthValidationError, validateCardDocument } from '../src/services/validate';
import { basket, history, settings } from './storage/localStore';

/**
 * 合成管线（无损只读）：
 * 取碎片 → 流式调用 → 校验（失败回喂重试一次）→ 记录历史。
 * 绝不归档或清空暂存篮！
 */
export async function runSynth(sender: WebContents, req: SynthRequest): Promise<SynthResult> {
  const active = basket.list();
  const frags = req.fragmentIds
    .map((id) => active.find((f) => f.id === id))
    .filter((f): f is Fragment => !!f);

  if (frags.length < 2 || frags.length > 15) {
    return { ok: false, error: `需要 2–15 条碎片，当前 ${frags.length} 条` };
  }

  const s = settings.get();
  const onChunk = (c: string) => {
    if (!sender.isDestroyed()) {
      sender.send('synth:chunk', c);
    }
  };

  const orderedIds = frags.map((f) => f.id);
  let raw = '';
  let lastErr = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    const effReq: SynthRequest =
      attempt === 0
        ? req
        : {
            ...req,
            tweak: `${req.tweak ?? ''}\n[上次输出未通过校验：${lastErr}。请严格输出合法 JSON 并修正。]`,
          };
    try {
      raw = await chatCompletion(s, effReq, frags, attempt === 0 ? onChunk : () => {});
      const card = validateCardDocument(raw, req.template, orderedIds);
      history.push(card, req.theme, s.showWatermark, frags);
      return { ok: true, card };
    } catch (e) {
      lastErr = e instanceof SynthValidationError ? e.message : (e as Error).message;
      if (!(e instanceof SynthValidationError)) {
        return { ok: false, error: lastErr };
      }
    }
  }

  return { ok: false, error: `输出校验失败: ${lastErr}`, raw };
}
