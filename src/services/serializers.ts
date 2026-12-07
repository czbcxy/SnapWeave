import type {
  BentoPayload,
  BriefPayload,
  CardDocument,
  ComparePayload,
  Fragment,
  TracePayload,
} from '../types/schema';

// ============ 公共格式化辅助 ============

function formatSourceLabel(f: Fragment): string {
  if (f.source.appName && f.source.domain) {
    return `${f.source.appName} (${f.source.domain})`;
  }
  return f.source.appName || f.source.domain || '本地记录';
}

function formatRefsMd(refs: number[]): string {
  if (!refs || refs.length === 0) return '';
  return ` [${refs.join(', ')}]`;
}

function escapeMdTable(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

function formatRefsHtml(refs: number[]): string {
  if (!refs || refs.length === 0) return '';
  return `<sup style="color: #964D10; font-size: 11px; margin-left: 2px;">[${refs.join(',')}]</sup>`;
}

// ============ 1. 全模板 Markdown 导出（GFM） ============

export function serializeCardToMarkdown(card: CardDocument, fragments: Fragment[]): string {
  const lines: string[] = [];
  lines.push(`# ${card.title}`);
  if (card.subtitle) {
    lines.push('');
    lines.push(`> ${card.subtitle}`);
  }
  lines.push('');

  switch (card.template) {
    case 'compare': {
      const payload = card.payload as ComparePayload;
      const headers = payload.options.map(
        (opt) => `${escapeMdTable(opt.name)}${opt.name === payload.best ? ' ★首选' : ''}`,
      );
      lines.push(`| 对比维度 | ${headers.join(' | ')} |`);
      lines.push(`| :--- | ${payload.options.map(() => ':---').join(' | ')} |`);
      for (const row of payload.rows) {
        const rowCells = payload.options.map((_, idx) => {
          const cell = row.cells[idx];
          if (!cell) return '—';
          return escapeMdTable(`${cell.text}${formatRefsMd(cell.refs)}`);
        });
        lines.push(`| **${escapeMdTable(row.dim)}** | ${rowCells.join(' | ')} |`);
      }
      lines.push('');
      lines.push(`> **决策建议**：${payload.verdict.text}${formatRefsMd(payload.verdict.refs)}`);
      break;
    }

    case 'bento': {
      const payload = card.payload as BentoPayload;
      for (const cell of payload.cells) {
        lines.push(`### 【${cell.heading}】`);
        if (cell.variant === 'stat' && cell.stat) {
          const unit = cell.stat.unit ? ` ${cell.stat.unit}` : '';
          lines.push(`**${cell.stat.value}${unit}**`);
        }
        const imgTag =
          cell.imageRef && cell.imageRef >= 1 && cell.imageRef <= fragments.length
            ? ` *(附图 #${cell.imageRef})*`
            : '';
        lines.push(`- ${cell.body.text}${formatRefsMd(cell.body.refs)}${imgTag}`);
        lines.push('');
      }
      break;
    }

    case 'brief': {
      const payload = card.payload as BriefPayload;
      lines.push('## 核心结论');
      payload.points.forEach((p, idx) => {
        lines.push(`${idx + 1}. ${p.text}${formatRefsMd(p.refs)}`);
      });
      if (payload.data.length > 0) {
        lines.push('');
        lines.push('## 关键数据');
        for (const d of payload.data) {
          lines.push(`- ${d.text}${formatRefsMd(d.refs)}`);
        }
      }
      if (payload.next.length > 0) {
        lines.push('');
        lines.push('## 下一步行动');
        for (const n of payload.next) {
          lines.push(`- [ ] ${n.text}${formatRefsMd(n.refs)}`);
        }
      }
      break;
    }

    case 'trace': {
      const payload = card.payload as TracePayload;
      lines.push('## 脉络推演');
      payload.timeline.forEach((item, idx) => {
        const stage = item.stageLabel ? `**[${item.stageLabel}]** ` : '';
        const refTag = item.fragmentRef ? ` *(碎片 #${item.fragmentRef})*` : '';
        lines.push(`${idx + 1}. ${stage}${item.note.text}${formatRefsMd(item.note.refs)}${refTag}`);
      });
      lines.push('');
      lines.push(`> **全局结论**：${payload.conclusion.text}${formatRefsMd(payload.conclusion.refs)}`);
      break;
    }
  }

  if (fragments.length > 0) {
    lines.push('');
    lines.push('---');
    lines.push('## 参考来源');
    fragments.forEach((f, idx) => {
      const label = formatSourceLabel(f);
      if (isSafeHttpUrl(f.source.url)) {
        lines.push(`- [${idx + 1}] ${label}: ${f.source.url}`);
      } else if (f.source.windowTitle) {
        lines.push(`- [${idx + 1}] ${label} — ${f.source.windowTitle}`);
      } else {
        lines.push(`- [${idx + 1}] ${label}`);
      }
    });
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ============ 2. 全模板富文本导出（Inline CSS HTML） ============

export function serializeCardToHtml(card: CardDocument, fragments: Fragment[]): string {
  const parts: string[] = [];
  parts.push(
    '<div style="font-family: -apple-system, BlinkMacSystemFont, \'PingFang SC\', \'Microsoft YaHei\', sans-serif; color: #1F1D18; line-height: 1.65; max-width: 720px; font-size: 14px;">',
  );
  parts.push(
    `<h1 style="font-size: 22px; font-weight: 700; margin: 0 0 6px 0; color: #1F1D18; line-height: 1.3;">${escapeHtml(card.title)}</h1>`,
  );
  if (card.subtitle) {
    parts.push(
      `<p style="font-size: 13px; color: #575248; margin: 0 0 16px 0;">${escapeHtml(card.subtitle)}</p>`,
    );
  }

  switch (card.template) {
    case 'compare': {
      const payload = card.payload as ComparePayload;
      parts.push(
        '<table style="width: 100%; border-collapse: collapse; margin: 12px 0 16px 0; font-size: 13.5px;">',
      );
      parts.push('<thead><tr>');
      parts.push(
        '<th style="text-align: left; padding: 10px 12px; border: 1px solid #DFD9CC; background-color: #F4F1EA; color: #575248; font-weight: 600;">对比维度</th>',
      );
      for (const opt of payload.options) {
        const isBest = opt.name === payload.best;
        const thBg = isBest ? '#F7E5D2' : '#F4F1EA';
        const thColor = isBest ? '#964D10' : '#1F1D18';
        const badge = isBest ? ' <span style="color: #D47424; font-size: 12px;">★ 首选</span>' : '';
        parts.push(
          `<th style="text-align: left; padding: 10px 12px; border: 1px solid #DFD9CC; background-color: ${thBg}; color: ${thColor}; font-weight: 700;">${escapeHtml(opt.name)}${badge}</th>`,
        );
      }
      parts.push('</tr></thead><tbody>');

      for (const row of payload.rows) {
        parts.push('<tr>');
        parts.push(
          `<td style="padding: 9px 12px; border: 1px solid #DFD9CC; background-color: #FBFAF6; color: #575248; font-weight: 600; vertical-align: top; white-space: nowrap;">${escapeHtml(row.dim)}</td>`,
        );
        payload.options.forEach((opt, idx) => {
          const isBest = opt.name === payload.best;
          const tdBg = isBest ? '#FDF7F0' : '#FFFFFF';
          const cell = row.cells[idx];
          const cellHtml = cell
            ? `${escapeHtml(cell.text)}${formatRefsHtml(cell.refs)}`
            : '—';
          parts.push(
            `<td style="padding: 9px 12px; border: 1px solid #DFD9CC; background-color: ${tdBg}; color: #1F1D18; vertical-align: top;">${cellHtml}</td>`,
          );
        });
        parts.push('</tr>');
      }
      parts.push('</tbody></table>');

      parts.push(
        `<blockquote style="margin: 14px 0; padding: 12px 14px; background-color: #F7E5D2; border-left: 3px solid #D47424; border-radius: 4px; color: #1F1D18;"><strong>决策建议：</strong>${escapeHtml(payload.verdict.text)}${formatRefsHtml(payload.verdict.refs)}</blockquote>`,
      );
      break;
    }

    case 'bento': {
      const payload = card.payload as BentoPayload;
      for (const cell of payload.cells) {
        parts.push(
          '<section style="margin: 0 0 12px 0; padding: 10px 14px; border-left: 3px solid #D47424; background-color: #FBFAF6;">',
        );
        parts.push(
          `<div style="font-size: 12px; font-weight: 700; color: #964D10; margin-bottom: 4px;">${escapeHtml(cell.heading)}</div>`,
        );
        if (cell.variant === 'stat' && cell.stat) {
          const unit = cell.stat.unit
            ? `<span style="font-size: 13px; font-weight: 500; color: #575248; margin-left: 4px;">${escapeHtml(cell.stat.unit)}</span>`
            : '';
          parts.push(
            `<div style="font-size: 24px; font-weight: 700; color: #1F1D18; margin-bottom: 4px; line-height: 1.2;">${escapeHtml(cell.stat.value)}${unit}</div>`,
          );
        }
        parts.push(
          `<p style="margin: 0; color: #1F1D18;">${escapeHtml(cell.body.text)}${formatRefsHtml(cell.body.refs)}</p>`,
        );
        parts.push('</section>');
      }
      break;
    }

    case 'brief': {
      const payload = card.payload as BriefPayload;
      parts.push('<section style="margin: 14px 0;">');
      parts.push(
        '<h2 style="font-size: 14px; font-weight: 700; color: #964D10; border-left: 3px solid #D47424; padding-left: 10px; margin: 0 0 8px 0;">核心结论</h2>',
      );
      parts.push('<ol style="margin: 0; padding-left: 20px; color: #1F1D18;">');
      for (const p of payload.points) {
        parts.push(`<li style="margin-bottom: 6px;">${escapeHtml(p.text)}${formatRefsHtml(p.refs)}</li>`);
      }
      parts.push('</ol></section>');

      if (payload.data.length > 0) {
        parts.push('<section style="margin: 14px 0;">');
        parts.push(
          '<h2 style="font-size: 14px; font-weight: 700; color: #964D10; border-left: 3px solid #D47424; padding-left: 10px; margin: 0 0 8px 0;">关键数据</h2>',
        );
        parts.push('<ul style="margin: 0; padding-left: 20px; color: #1F1D18;">');
        for (const d of payload.data) {
          parts.push(`<li style="margin-bottom: 6px;">${escapeHtml(d.text)}${formatRefsHtml(d.refs)}</li>`);
        }
        parts.push('</ul></section>');
      }

      if (payload.next.length > 0) {
        parts.push('<section style="margin: 14px 0;">');
        parts.push(
          '<h2 style="font-size: 14px; font-weight: 700; color: #964D10; border-left: 3px solid #D47424; padding-left: 10px; margin: 0 0 8px 0;">下一步行动</h2>',
        );
        parts.push('<ul style="margin: 0; padding-left: 4px; list-style: none; color: #1F1D18;">');
        for (const n of payload.next) {
          parts.push(`<li style="margin-bottom: 6px;">☐ ${escapeHtml(n.text)}${formatRefsHtml(n.refs)}</li>`);
        }
        parts.push('</ul></section>');
      }
      break;
    }

    case 'trace': {
      const payload = card.payload as TracePayload;
      parts.push('<section style="margin: 12px 0;">');
      payload.timeline.forEach((item, idx) => {
        const stageBadge = item.stageLabel
          ? `<span style="display: inline-block; padding: 1px 6px; margin-right: 6px; border-radius: 4px; background-color: #F7E5D2; color: #964D10; font-size: 11.5px; font-weight: 700;">${escapeHtml(item.stageLabel)}</span>`
          : '';
        parts.push(
          '<div style="margin: 0 0 10px 0; padding: 8px 12px; border-left: 3px solid #D47424; background-color: #FBFAF6;">',
        );
        parts.push(
          `<div style="font-size: 12px; color: #8C8578; margin-bottom: 3px;">${stageBadge}<span>节点 ${idx + 1} · 碎片 #${item.fragmentRef}</span></div>`,
        );
        parts.push(
          `<p style="margin: 0; color: #1F1D18;">${escapeHtml(item.note.text)}${formatRefsHtml(item.note.refs)}</p>`,
        );
        parts.push('</div>');
      });
      parts.push('</section>');
      parts.push(
        `<blockquote style="margin: 14px 0; padding: 12px 14px; background-color: #F7E5D2; border-left: 3px solid #D47424; border-radius: 4px; color: #1F1D18;"><strong>全局结论：</strong>${escapeHtml(payload.conclusion.text)}${formatRefsHtml(payload.conclusion.refs)}</blockquote>`,
      );
      break;
    }
  }

  if (fragments.length > 0) {
    parts.push(
      '<section style="margin-top: 20px; padding-top: 12px; border-top: 1px solid #DFD9CC; font-size: 12px; color: #8C8578;">',
    );
    parts.push('<div style="font-weight: 600; color: #575248; margin-bottom: 6px;">参考来源</div>');
    parts.push('<ul style="margin: 0; padding-left: 16px;">');
    fragments.forEach((f, idx) => {
      const label = escapeHtml(formatSourceLabel(f));
      if (isSafeHttpUrl(f.source.url)) {
        const safeUrl = escapeHtml(f.source.url);
        parts.push(
          `<li style="margin-bottom: 3px;">[${idx + 1}] ${label}: <a href="${safeUrl}" style="color: #964D10; text-decoration: underline;">${safeUrl}</a></li>`,
        );
      } else if (f.source.windowTitle) {
        parts.push(
          `<li style="margin-bottom: 3px;">[${idx + 1}] ${label} — ${escapeHtml(f.source.windowTitle)}</li>`,
        );
      } else {
        parts.push(`<li style="margin-bottom: 3px;">[${idx + 1}] ${label}</li>`);
      }
    });
    parts.push('</ul></section>');
  }

  parts.push('</div>');
  return parts.join('');
}

// ============ 3. 多条碎片按序合并纯文本 ============

export function serializeFragmentsPlain(fragments: Fragment[], includeSource = true): string {
  if (!fragments.length) return '';

  return fragments
    .map((f, idx) => {
      let body = '';
      if (f.kind === 'file' && f.filePaths?.length) {
        body = f.text?.trim() ? `${f.text.trim()}\n${f.filePaths.join('\n')}` : f.filePaths.join('\n');
      } else if (f.kind === 'image' || f.kind === 'snip') {
        body = f.text?.trim() || `[截图 #${idx + 1}]`;
      } else {
        body = f.text.trim();
      }

      if (!includeSource) return body;

      const label = formatSourceLabel(f);
      const urlPart = isSafeHttpUrl(f.source.url) ? ` · ${f.source.url}` : '';
      return `[${idx + 1}] ${label}${urlPart}\n${body}`;
    })
    .filter((chunk) => chunk.trim().length > 0)
    .join('\n\n');
}
