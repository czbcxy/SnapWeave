import type { Fragment, TemplateKind } from '../types/schema';

/** 03-DATA-AND-PROMPTS.md §3.2 通用系统提示词底座 */
export const SYSTEM_PROMPT_BASE = `你是 SnapWeave（拾片）的首席信息架构师与杂志视觉编辑。
你的任务是将用户跨窗口收集的 [1] 至 [N] 号零散信息碎片，提炼重组为一张逻辑严密、极高可读性的结构化卡片 JSON。

【绝对铁律】：
1. 只输出合法、纯净的单个 JSON 对象，严禁包裹 \`\`\`json 代码块，严禁输出任何解释性前后缀。
2. 零幻觉与强制溯源：所有事实、数据、观点必须源自给定碎片；每个 CitedText 对象的 "refs" 数组必须准确填入支撑该句结论的碎片编号（1 到 N 的整数，如 [1, 3]），严禁越界捏造编号。
3. 精炼杂志文风：拒绝正确的废话与套话（如“综上所述”、“值得注意的是”），多用短句、精确数字与鲜明对比词。标题控制在 10–22 字以内，直击核心结论。
4. 图文联动：当输入碎片中包含图片/截图（标注了可用配图编号 k）时，优先在合适的卡片槽位填入 "imageRef": k，让最终生成的卡片具备精美的图文混排效果。`;

export const SYSTEM_PREFIX = SYSTEM_PROMPT_BASE;

const MODE_PROMPTS: Record<TemplateKind, string> = {
  compare: `${SYSTEM_PROMPT_BASE}

【模板模式：COMPARE 决策对比表】
1. "options": 提取 2–4 个对比主体，格式为 [{"name": "方案名", "imageRef": 可选1-based图片碎片编号}]。
2. "rows": 提取 4–7 个最关键的决策对比维度，格式为 [{"dim": "维度名(如价格/续航/优缺点)", "cells": [{"text": "...", "refs": [1]}]}]，每行的 "cells" 长度必须严格等于 "options" 长度。
3. "best": 综合胜出的某一个 options[i].name（必须与 options 中的 name 完全一致）。
4. "verdict": 一锤定音的差异化选购/决策建议（如“预算有限选 A，重度出差选 B”；若信息尚缺也需指明欠缺维度），"refs" 必填。
输出格式：
{"title":"10-22字结论型标题","subtitle":"可选副标题","payload":{"options":[{"name":"方案A","imageRef":1},{"name":"方案B"}],"rows":[{"dim":"维度","cells":[{"text":"...","refs":[1]},{"text":"...","refs":[2]}]}],"best":"方案A","verdict":{"text":"...","refs":[1,2]}}}`,

  bento: `${SYSTEM_PROMPT_BASE}

【模板模式：BENTO 信息便当盒】
1. "cells": 生成 4–6 个网格单元，每个单元含 "heading"（≤8字）、"body"（CitedText）、"span"（仅允许 2 | 3 | 4 | 6）、"variant"（"text" | "stat" | "image"）。
2. 网格排版：每行单元格的 "span" 之和尽量拼满 6（如 4+2、3+3、2+2+2、6）。
3. 突出数字：只要碎片中包含核心百分比、金额、时长等亮眼量化数据，至少生成 1–2 个 variant: "stat" 单元，并填好 "stat": {"value": "纯数字或简短数值", "unit": "单位"}。
4. 图文混排：若碎片中包含图片/截图（标注了可用配图编号 imageRef: k），优先生成 1 个 variant: "image" 且带 "imageRef": k 的视觉单元（"body" 写精炼图注）。
输出格式：
{"title":"10-22字结论型标题","subtitle":"可选副标题","payload":{"cells":[{"heading":"核心结论","body":{"text":"...","refs":[1]},"span":4,"variant":"text"},{"heading":"关键指标","body":{"text":"...","refs":[2]},"span":2,"variant":"stat","stat":{"value":"14h","unit":"续航"}}]}}`,

  brief: `${SYSTEM_PROMPT_BASE}

【模板模式：BRIEF 一页纸汇报纪要】
1. "points": 2–4 条最核心的执行结论（CitedText[]），每条精炼直击重点。
2. "data": 2–6 条关键事实或量化指标（CitedText[]），无硬数字时可为空数组 []。
3. "next": 2–4 条具体可落地的待办行动建议（CitedText[]）。
输出格式：
{"title":"10-22字结论型标题","subtitle":"可选副标题","payload":{"points":[{"text":"...","refs":[1]}],"data":[{"text":"...","refs":[2]}],"next":[{"text":"...","refs":[1,2]}]}}`,

  trace: `${SYSTEM_PROMPT_BASE}

【模板模式：TRACE 溯源脉络卡】
1. "timeline": 按时间先后或因果推演顺序排列关键节点，每条含：
   - "fragmentRef": 对应的 1-based 碎片编号；
   - "stageLabel": 2–4 字阶段短标签（如 "起因"、"实测"、"报价"、"转折"、"实锤"）；
   - "note": CitedText，精炼概括该节点贡献的事实或观点；
   - "imageRef": 可选，若该节点对应图片碎片则填入其 1-based 编号。
2. "conclusion": 综合全证据链条得出的最终定论（CitedText，"refs" 必填）。
输出格式：
{"title":"10-22字结论型标题","subtitle":"可选副标题","payload":{"timeline":[{"fragmentRef":1,"stageLabel":"起因","note":{"text":"...","refs":[1]},"imageRef":1}],"conclusion":{"text":"...","refs":[1,2]}}}`,
};

export function systemPrompt(template: TemplateKind): string {
  return MODE_PROMPTS[template];
}

function formatSourceSummary(f: Fragment): string {
  const parts: string[] = [];
  if (f.source.appName) parts.push(f.source.appName);
  if (f.source.domain) parts.push(f.source.domain);
  return parts.length > 0 ? parts.join(' · ') : '本地来源';
}

/** 格式化单条碎片的提示词文本段（支持多模态图文与纯文本降级共用） */
export function formatFragmentPromptText(
  f: Fragment,
  index1Based: number,
  hasAttachedImage: boolean,
): string {
  const sourceLabel = formatSourceSummary(f);
  const titlePart = f.source.windowTitle ? ` | 标题: ${f.source.windowTitle}` : '';

  if (f.kind === 'image' || f.kind === 'snip') {
    const header = `=== 碎片 [${index1Based}] (类型: 截图 | 来源: ${sourceLabel}${titlePart} | 可用配图编号 imageRef: ${index1Based}) ===`;
    const note = f.text?.trim() ? f.text.trim() : '（无文字备注）';
    if (hasAttachedImage) {
      return `${header}\n附图见下方图片内容，用户备注：${note}`;
    }
    return `${header}\n${note}\n(图片碎片 #${index1Based}，可在卡片需要配图处使用 imageRef: ${index1Based} 引用)`;
  }

  if (f.kind === 'file') {
    const header = `=== 碎片 [${index1Based}] (类型: 文件 | 来源: ${sourceLabel}${titlePart}) ===`;
    const files = f.filePaths?.length ? f.filePaths.join(', ') : f.text;
    return `${header}\n[文件] ${files}`;
  }

  const kindLabel = f.kind === 'rich' ? '富文本' : '文本';
  const header = `=== 碎片 [${index1Based}] (类型: ${kindLabel} | 来源: ${sourceLabel}${titlePart}) ===`;
  return `${header}\n${f.text}`;
}

/** 碎片归一化用户消息（03-DATA-AND-PROMPTS.md §3.1），[1]..[N] 与 fragmentIds 顺序严格一致 */
export function buildUserMessage(fragments: Fragment[], tweak?: string): string {
  const sections = fragments.map((f, idx) => formatFragmentPromptText(f, idx + 1, false));
  let msg = `以下是按 [1]..[${fragments.length}] 编号收集的碎片：\n\n${sections.join('\n\n')}`;
  if (tweak?.trim()) {
    msg += `\n\n【用户微调要求】：${tweak.trim()}`;
  }
  return msg;
}
