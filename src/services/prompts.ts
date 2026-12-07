import type { Fragment, TemplateKind } from '../types/schema';

/** 03-DATA-AND-PROMPTS.md §4 原文 */
export const SYSTEM_PREFIX = `你是 SnapWeave（拾片）的合成引擎。用户给你若干编号碎片 [1]..[n]，它们来自用户刚才在浏览器/聊天/文档中复制的内容。
你必须：
1. 只输出一个 JSON 对象，不要任何前后缀、不要 markdown 代码围栏。
2. 每个结论性文字单元都带 refs 数组，值为支撑它的碎片编号。没有碎片支撑的话不许写——宁可少写不可编造。
3. 全部使用中文（除非碎片本身是外文且需保留原文名词）。
4. 语气：克制、杂志编辑感、不用感叹号、不用"太棒了"类口水词。
5. 标题 ≤20 字；每条正文 ≤80 字；总长 ≤600 字。`;

const MODE_PROMPTS: Record<TemplateKind, string> = {
  bento: `${SYSTEM_PREFIX}

模式：BENTO 便当盒。把碎片组织成 4–8 个信息格。每格一个主题，heading ≤6 字。
有明确数字（价格/百分比/日期）的格用 variant:"stat"，stat.value 保留原始数字与单位。
span 布局：核心结论格给 6，两两对比给 3，补充信息给 2。
输出：{"title":…,"payload":{"cells":[…]}}`,
  compare: `${SYSTEM_PREFIX}

模式：COMPARE 决策对比。先归纳用户正在比较的 2–4 个对象作为 options；
提炼 4–6 个真实出现在碎片中的对比维度作为 rows.dim；
best 填最终推荐项名；verdict 一句话给结论，refs 必填。
若碎片信息不足以判定，verdict 写"依据不足，建议补充 XX 信息"并仍给出 refs。
输出：{"title":…,"payload":{"options":[…],"rows":[…],"best":…,"verdict":…}}`,
  brief: `${SYSTEM_PREFIX}

模式：BRIEF 一页纸汇报。points 3–5 条（发生了什么/关键结论），
data 列硬数字（可空数组），next 为可执行的下一步（可据碎片推断，refs 可空）。
每条一行能读完，不超过 40 字。
输出：{"title":…,"payload":{"points":[…],"data":[…],"next":[…]}}`,
  trace: `${SYSTEM_PREFIX}

模式：TRACE 脉络溯源。按碎片收集时间顺序生成 timeline（每条对应一个 fragmentRef），
note 用 ≤30 字概括该碎片贡献了什么信息；conclusion 总结整条信息链指向的结论。
输出：{"title":…,"payload":{"timeline":[…],"conclusion":…}}`,
};

export function systemPrompt(template: TemplateKind): string {
  return MODE_PROMPTS[template];
}

/** 碎片归一化输入格式（03 文档 §6），[n] 与 fragmentIds 顺序一一对应 */
export function buildUserMessage(fragments: Fragment[], tweak?: string): string {
  const lines = fragments.map((f, i) => {
    const src = f.source.appName ?? '未知应用';
    const title = f.source.windowTitle ? `《${f.source.windowTitle}》` : '';
    const time = new Date(f.collectedAt).toLocaleString('zh-CN');
    const head = `[${i + 1}] 来源:${src}${title} ${time}`;
    if (f.kind === 'image' || f.kind === 'snip') return `${head}\n[图片]`;
    if (f.kind === 'file') return `${head}\n[文件] ${f.filePaths?.join(', ') ?? f.text}`;
    return `${head}\n"""${f.text}"""`;
  });
  let msg = `碎片列表（按角标编号）：\n${lines.join('\n')}`;
  if (tweak?.trim()) msg += `\n\n额外要求：${tweak.trim()}`;
  return msg;
}
