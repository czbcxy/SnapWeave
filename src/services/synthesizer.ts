import type { CardDocument, SynthRequest } from '../types/schema';

/**
 * Prompt 组装 + 流式 JSON 解析 + 溯源 ID 校验 —— Milestone 2 实现。
 * 校验规则见 03-DATA-AND-PROMPTS.md §3.4：refs ∈ [1,n]；verdict/conclusion refs 非空。
 */
export async function synthesize(req: SynthRequest): Promise<CardDocument> {
  void req;
  throw new Error('synthesizer 未实现（Milestone 2）');
}
