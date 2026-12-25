export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

export interface InlineToken {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export type ParsedBlock =
  | { kind: 'blank' }
  | { kind: 'divider' }
  | { kind: 'heading'; level: 1 | 2 | 3; align: TextAlignment; tokens: InlineToken[]; rawText: string }
  | { kind: 'bullet'; align: TextAlignment; tokens: InlineToken[] }
  | { kind: 'numbered'; marker: string; align: TextAlignment; tokens: InlineToken[] }
  | { kind: 'quote'; align: TextAlignment; tokens: InlineToken[] }
  | { kind: 'paragraph'; align: TextAlignment; tokens: InlineToken[] };

const ALIGN_TAG_REGEX = /^\[(left|center|right|justify)\]([\s\S]*)\[\/\1\]$/i;

/**
 * Extracts optional paragraph alignment wrapper: [center]...[/center], [right]...[/right], etc.
 */
export function extractLineAlignment(
  line: string,
  defaultAlign: TextAlignment = 'justify'
): { align: TextAlignment; content: string; explicit: boolean } {
  const trimmed = line.trim();
  const match = trimmed.match(ALIGN_TAG_REGEX);
  if (match) {
    return {
      align: match[1].toLowerCase() as TextAlignment,
      content: match[2].trim(),
      explicit: true,
    };
  }
  return { align: defaultAlign, content: trimmed, explicit: false };
}

/**
 * Recursively parses inline formatting tokens:
 * ***bold italic***, **bold**, *italic*, and __underline__ (supporting combinations).
 */
export function parseInlineTokens(
  text: string,
  inherited: { bold?: boolean; italic?: boolean; underline?: boolean } = {}
): InlineToken[] {
  const baseBold = Boolean(inherited.bold);
  const baseItalic = Boolean(inherited.italic);
  const baseUnderline = Boolean(inherited.underline);

  if (!text) return [];

  const tokens: InlineToken[] = [];
  // Order matters: longest/most-specific delimiters first
  const regex = /(\*\*\*[^*\n]+?\*\*\*|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({
        text: text.slice(lastIdx, match.index),
        bold: baseBold,
        italic: baseItalic,
        underline: baseUnderline,
      });
    }

    const raw = match[0];
    if (raw.startsWith('***') && raw.endsWith('***') && raw.length > 6) {
      tokens.push(
        ...parseInlineTokens(raw.slice(3, -3), {
          bold: true,
          italic: true,
          underline: baseUnderline,
        })
      );
    } else if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push(
        ...parseInlineTokens(raw.slice(2, -2), {
          bold: true,
          italic: baseItalic,
          underline: baseUnderline,
        })
      );
    } else if (raw.startsWith('__') && raw.endsWith('__') && raw.length > 4) {
      tokens.push(
        ...parseInlineTokens(raw.slice(2, -2), {
          bold: baseBold,
          italic: baseItalic,
          underline: true,
        })
      );
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push(
        ...parseInlineTokens(raw.slice(1, -1), {
          bold: baseBold,
          italic: true,
          underline: baseUnderline,
        })
      );
    } else {
      tokens.push({
        text: raw,
        bold: baseBold,
        italic: baseItalic,
        underline: baseUnderline,
      });
    }

    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push({
      text: text.slice(lastIdx),
      bold: baseBold,
      italic: baseItalic,
      underline: baseUnderline,
    });
  }

  return tokens;
}

/**
 * Parses a full rich-text document string into structured blocks for consistent
 * rendering across on-screen previews, A4 printing, Word (.docx), PDF, and Gmail.
 */
export function parseRichBlocks(text: string): ParsedBlock[] {
  if (!text) return [];
  const rawLines = text.replace(/\r\n/g, '\n').split('\n');

  return rawLines.map((rawLine, idx): ParsedBlock => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return { kind: 'blank' };
    }

    const { align, content, explicit } = extractLineAlignment(trimmed, 'justify');
    if (!content) {
      return { kind: 'blank' };
    }

    // Horizontal rule
    if (/^(-{3,}|_{3,}|\*{3,})$/.test(content)) {
      return { kind: 'divider' };
    }

    // Explicit markdown headings (#, ##, ###)
    const headingMatch = content.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      const body = headingMatch[2].trim();
      return {
        kind: 'heading',
        level,
        align: explicit ? align : 'left',
        tokens: parseInlineTokens(body, { bold: true }),
        rawText: stripRichFormatting(body),
      };
    }

    // Backward-compatible full-line **TITLE** / **__TITLE__** / __**TITLE**__
    const isFullBold =
      content.startsWith('**') &&
      content.endsWith('**') &&
      content.indexOf('**', 2) === content.length - 2;
    const isFullUnderlineBold =
      content.startsWith('__**') &&
      content.endsWith('**__') &&
      content.indexOf('**__', 4) === content.length - 4;
    if (isFullBold || isFullUnderlineBold) {
      const inner = isFullUnderlineBold
        ? `__${content.slice(4, -4).trim()}__`
        : content.slice(2, -2).trim();
      const plainInner = stripRichFormatting(inner);
      const isMainTitle = idx <= 2 && plainInner.length <= 120;
      return {
        kind: 'heading',
        level: isMainTitle ? 1 : 2,
        align: explicit ? align : 'left',
        tokens: parseInlineTokens(inner, { bold: true }),
        rawText: plainInner,
      };
    }

    // Blockquote / legal citation (> ...)
    if (/^>\s+/.test(content)) {
      const quoteBody = content.replace(/^>\s+/, '');
      return {
        kind: 'quote',
        align: explicit ? align : 'left',
        tokens: parseInlineTokens(quoteBody, { italic: true }),
      };
    }

    // Bullet list (- item or • item)
    if (/^[-•]\s+/.test(content)) {
      const itemBody = content.replace(/^[-•]\s+/, '');
      return {
        kind: 'bullet',
        align: explicit ? align : 'left',
        tokens: parseInlineTokens(itemBody),
      };
    }

    // Numbered list (1. item, 2. item, 1) item)
    const numMatch = content.match(/^(\d+[.)])\s+(.+)$/);
    if (numMatch) {
      return {
        kind: 'numbered',
        marker: numMatch[1],
        align: explicit ? align : 'left',
        tokens: parseInlineTokens(numMatch[2]),
      };
    }

    return {
      kind: 'paragraph',
      align: explicit ? align : 'justify',
      tokens: parseInlineTokens(content),
    };
  });
}

/**
 * Strips all formatting markup into clean plain text (used for Copy Text & Clear Formatting).
 */
export function stripRichFormatting(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      let s = line;
      s = s.replace(/^\[(left|center|right|justify)\]([\s\S]*)\[\/\1\]$/i, '$2');
      s = s.replace(/^\s*#{1,3}\s+/, '');
      s = s.replace(/^\s*>\s+/, '');
      s = s.replace(/^\s*[-•]\s+/, '');
      s = s.replace(/^\s*\d+[.)]\s+/, '');
      if (/^\s*(-{3,}|_{3,}|\*{3,})\s*$/.test(s)) return '';
      s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '$1');
      s = s.replace(/\*\*([^*\n]+?)\*\*/g, '$1');
      s = s.replace(/__([^_\n]+?)__/g, '$1');
      s = s.replace(/\*([^*\n]+?)\*/g, '$1');
      s = s.replace(/`([^`\n]+?)`/g, '$1');
      s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi, '$1');
      return s;
    })
    .join('\n');
}

const HTML_TAG_DETECT_REGEX =
  /<\/?(?:p|div|br|strong|b|em|i|u|s|del|strike|h[1-6]|ul|ol|li|blockquote|hr|a|span|code|pre|section|article|header|footer|table|tr|td|th)\b(?:\s[^>]*)?\/?>/i;

export function looksLikeRichHtml(raw: string): boolean {
  return HTML_TAG_DETECT_REGEX.test(raw || '');
}

function decodeHtmlEntitiesFallback(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&middot;/gi, '·')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»');
}

function wrapInlineMarkdownPreserveEdges(content: string, marker: string): string {
  if (!content || !content.trim()) return content;
  const leadMatch = content.match(/^\s*/);
  const trailMatch = content.match(/\s*$/);
  const lead = leadMatch ? leadMatch[0] : '';
  const trail = trailMatch ? trailMatch[0] : '';
  const core = content.slice(lead.length, content.length - trail.length);
  if (!core) return content;
  if (core.startsWith(marker) && core.endsWith(marker) && core.length > marker.length * 2) {
    return `${lead}${core}${trail}`;
  }
  return `${lead}${marker}${core}${marker}${trail}`;
}

const SKIPPED_HTML_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'MATH',
  'FORM',
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
]);

function domNodeToMarkdown(node: Node, listContext?: { ordered: boolean; index: number }): string {
  if (node.nodeType === 3) {
    return (node.nodeValue || '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== 1) return '';

  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (SKIPPED_HTML_TAGS.has(tag)) return '';

  if (tag === 'BR') return '\n';
  if (tag === 'HR') return '\n\n---\n\n';

  const renderChildren = (ctx?: { ordered: boolean; index: number }): string => {
    let acc = '';
    let olIdx = 0;
    el.childNodes.forEach((child) => {
      if (child.nodeType === 1 && (child as Element).tagName.toUpperCase() === 'LI') {
        olIdx += 1;
        acc += domNodeToMarkdown(child, ctx ? { ordered: ctx.ordered, index: olIdx } : undefined);
      } else {
        acc += domNodeToMarkdown(child);
      }
    });
    return acc;
  };

  if (tag === 'H1') {
    const inner = renderChildren().replace(/\s+/g, ' ').trim();
    return inner ? `\n\n# ${inner}\n\n` : '';
  }
  if (tag === 'H2') {
    const inner = renderChildren().replace(/\s+/g, ' ').trim();
    return inner ? `\n\n## ${inner}\n\n` : '';
  }
  if (tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
    const inner = renderChildren().replace(/\s+/g, ' ').trim();
    return inner ? `\n\n### ${inner}\n\n` : '';
  }
  if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
    const inner = renderChildren().trim();
    return inner ? `\n\n${inner}\n\n` : '';
  }
  if (tag === 'BLOCKQUOTE') {
    const inner = renderChildren().trim();
    if (!inner) return '';
    const quoted = inner
      .split('\n')
      .map((l) => `> ${l.trim()}`)
      .join('\n');
    return `\n\n${quoted}\n\n`;
  }
  if (tag === 'UL') {
    const inner = renderChildren({ ordered: false, index: 0 }).trim();
    return inner ? `\n\n${inner}\n\n` : '';
  }
  if (tag === 'OL') {
    const inner = renderChildren({ ordered: true, index: 0 }).trim();
    return inner ? `\n\n${inner}\n\n` : '';
  }
  if (tag === 'LI') {
    const inner = renderChildren().replace(/\s+/g, ' ').trim();
    if (!inner) return '';
    const prefix = listContext?.ordered ? `${listContext.index}. ` : '- ';
    return `${prefix}${inner}\n`;
  }
  if (tag === 'PRE') {
    const inner = (el.textContent || '').trim();
    return inner ? `\n\n${inner}\n\n` : '';
  }
  if (tag === 'CODE') {
    const inner = renderChildren();
    return wrapInlineMarkdownPreserveEdges(inner, '`');
  }
  if (tag === 'STRONG' || tag === 'B') {
    return wrapInlineMarkdownPreserveEdges(renderChildren(), '**');
  }
  if (tag === 'EM' || tag === 'I') {
    return wrapInlineMarkdownPreserveEdges(renderChildren(), '*');
  }
  if (tag === 'U') {
    return wrapInlineMarkdownPreserveEdges(renderChildren(), '__');
  }
  if (tag === 'A') {
    const label = renderChildren().trim();
    const href = (el.getAttribute('href') || '').trim();
    const isHttp = /^https?:\/\//i.test(href);
    if (!isHttp) return label || '';
    if (!label || label === href) return href;
    return `${label} (${href})`;
  }
  if (tag === 'TR') {
    const cells = Array.from(el.children)
      .map((c) => domNodeToMarkdown(c).replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    return cells.length ? `${cells.join(' · ')}\n` : '';
  }

  return renderChildren();
}

/**
 * Safely converts rich HTML content into clean Markdown compatible with RichTextEditor
 * and FormattedRichText. Leaves plain/Markdown text untouched.
 */
export function normalizeHtmlToRichMarkdown(raw: string): string {
  const input = String(raw || '').replace(/\r\n/g, '\n');
  if (!input.trim()) return '';
  if (!looksLikeRichHtml(input)) return input;

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(input, 'text/html');
      const md = domNodeToMarkdown(doc.body)
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (md) return md;
    } catch {
      // Fallback below
    }
  }

  return decodeHtmlEntitiesFallback(
    input
      .replace(/<(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
      .replace(/<\/(?:p|div|h[1-6]|blockquote|section|article)>/gi, '\n\n')
      .replace(/<(?:p|div|section|article)[^>]*>/gi, '')
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
      .replace(/<h[3-6][^>]*>([\s\S]*?)<\/h[3-6]>/gi, '\n\n### $1\n\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
      .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**')
      .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*')
      .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Strips both HTML tags and Markdown formatting tokens for crisp plain-text previews
 * (e.g., notifications, search indexing, and alphabetical sorting).
 */
export function stripFormattingToPlainText(raw: string, singleLine = true): string {
  const md = normalizeHtmlToRichMarkdown(raw);
  const plain = stripRichFormatting(md);
  if (singleLine) {
    return plain.replace(/\s+/g, ' ').trim();
  }
  return plain
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

