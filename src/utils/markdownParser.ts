export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineToken[] }
  | { type: 'italic'; children: InlineToken[] }
  | { type: 'bold_italic'; children: InlineToken[] }
  | { type: 'strike'; children: InlineToken[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: InlineToken[]; href: string };

export type TableAlign = 'left' | 'center' | 'right';

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; tokens: InlineToken[] }
  | { type: 'paragraph'; tokens: InlineToken[] }
  | { type: 'ul'; items: InlineToken[][] }
  | { type: 'ol'; start: number; items: InlineToken[][] }
  | { type: 'blockquote'; tokens: InlineToken[] }
  | { type: 'codeblock'; lang: string; code: string }
  | { type: 'hr' }
  | {
      type: 'table';
      headers: InlineToken[][];
      aligns: TableAlign[];
      rows: InlineToken[][][];
    };

export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  if (!input) return tokens;

  const pattern =
    /(`([^`]+)`)|(\*\*\*([\s\S]+?)\*\*\*)|(\*\*([\s\S]+?)\*\*)|(__(.+?)__)|(~~([\s\S]+?)~~)|(\*([^*\n]+?)\*)|(\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\))|(<(https?:\/\/[^\s>]+)>)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }

    if (match[1] !== undefined) {
      tokens.push({ type: 'code', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'bold_italic', children: parseInlineTokens(match[4]) });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'bold', children: parseInlineTokens(match[6]) });
    } else if (match[7] !== undefined) {
      tokens.push({ type: 'bold', children: parseInlineTokens(match[8]) });
    } else if (match[9] !== undefined) {
      tokens.push({ type: 'strike', children: parseInlineTokens(match[10]) });
    } else if (match[11] !== undefined) {
      tokens.push({ type: 'italic', children: parseInlineTokens(match[12]) });
    } else if (match[13] !== undefined) {
      tokens.push({
        type: 'link',
        label: parseInlineTokens(match[14]),
        href: match[15],
      });
    } else if (match[16] !== undefined) {
      const url = match[17];
      let hostLabel = url;
      try {
        hostLabel = new URL(url).hostname.replace(/^www\./, '');
      } catch {}
      tokens.push({
        type: 'link',
        label: [{ type: 'text', value: `${hostLabel} ↗` }],
        href: url,
      });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }

  return tokens;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableAlign(cell: string): TableAlign {
  const c = cell.trim();
  if (c.startsWith(':') && c.endsWith(':')) return 'center';
  if (c.endsWith(':')) return 'right';
  return 'left';
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const normalized = String(markdown || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'codeblock', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(---|\*\*\*|___)\s*$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading (# to ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4;
      blocks.push({
        type: 'heading',
        level,
        tokens: parseInlineTokens(headingMatch[2].trim()),
      });
      i++;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headerCells = splitTableRow(trimmed);
      const sepCells = splitTableRow(lines[i + 1]);
      const aligns: TableAlign[] = headerCells.map((_, idx) =>
        parseTableAlign(sepCells[idx] || '---')
      );
      i += 2;
      const rows: InlineToken[][][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        const cells = splitTableRow(lines[i]);
        const normalizedRow = headerCells.map((_, idx) =>
          parseInlineTokens(cells[idx] ?? '')
        );
        rows.push(normalizedRow);
        i++;
      }
      blocks.push({
        type: 'table',
        headers: headerCells.map((h) => parseInlineTokens(h)),
        aligns,
        rows,
      });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({
        type: 'blockquote',
        tokens: parseInlineTokens(quoteLines.join(' ')),
      });
      continue;
    }

    // Unordered list
    if (/^([-*•])\s+/.test(trimmed)) {
      const items: InlineToken[][] = [];
      while (i < lines.length && /^([-*•])\s+/.test(lines[i].trim())) {
        const content = lines[i].trim().replace(/^([-*•])\s+/, '');
        items.push(parseInlineTokens(content));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    const olMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (olMatch) {
      const start = Number(olMatch[1]) || 1;
      const items: InlineToken[][] = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(/^(\d+)[.)]\s+(.+)$/);
        if (!m) break;
        items.push(parseInlineTokens(m[2]));
        i++;
      }
      blocks.push({ type: 'ol', start, items });
      continue;
    }

    // Paragraph (join consecutive plain lines until blank line or block boundary)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const line = lines[i];
      const t = line.trim();
      if (
        !t ||
        /^```/.test(t) ||
        /^(---|\*\*\*|___)\s*$/.test(t) ||
        /^#{1,4}\s+/.test(t) ||
        t.startsWith('>') ||
        /^([-*•])\s+/.test(t) ||
        /^(\d+)[.)]\s+/.test(t) ||
        (t.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(t);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        tokens: parseInlineTokens(paraLines.join(' ')),
      });
    } else {
      i++;
    }
  }

  return blocks;
}
