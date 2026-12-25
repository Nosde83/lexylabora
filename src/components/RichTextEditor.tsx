import React, { useMemo, useRef, useState } from 'react';
import {
  Bold,
  Eye,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Quote,
  Underline,
} from 'lucide-react';
import { sanitizeSafeExternalUrl } from '../utils/workerCrypto';
import {
  extractLineAlignment,
  looksLikeRichHtml,
  normalizeHtmlToRichMarkdown,
  type TextAlignment,
} from '../utils/richTextFormat';

// ---------------------------------------------------------------------------
// Safe Rich Text Renderer (zero raw HTML injection — pure React elements)
// Supports BOTH HTML markup (<p>, <strong>, <b>, <em>, <i>, <u>, <br>, <ul>,
// <ol>, <li>, <h1..h4>, <blockquote>, <hr>, <a href>, <code>, <pre>) AND
// Markdown formatting (***, **, *, __, `, #, ##, ###, -, 1., >, ---, links).
// ---------------------------------------------------------------------------

const BLOCK_HTML_TAGS = new Set([
  'P',
  'DIV',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'HR',
  'PRE',
]);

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

const ALIGN_CLASS_MAP: Record<TextAlignment, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex =
    /(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('***') && token.endsWith('***') && token.length > 6) {
      nodes.push(
        <strong key={key} className="font-semibold italic text-slate-900">
          {renderInlineFormatting(token.slice(3, -3), `${key}-bi`)}
        </strong>
      );
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900">
          {renderInlineFormatting(token.slice(2, -2), `${key}-b`)}
        </strong>
      );
    } else if (token.startsWith('__') && token.endsWith('__') && token.length > 4) {
      nodes.push(
        <span key={key} className="underline underline-offset-2 decoration-slate-400">
          {renderInlineFormatting(token.slice(2, -2), `${key}-u`)}
        </span>
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineFormatting(token.slice(1, -1), `${key}-i`)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[0.9em] text-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const mdLink = token.match(/^\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)$/i);
      if (mdLink) {
        const safeHref = sanitizeSafeExternalUrl(mdLink[2]);
        if (safeHref) {
          nodes.push(
            <a
              key={key}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 hover:text-blue-800 underline underline-offset-2"
            >
              {mdLink[1]}
            </a>
          );
        } else {
          nodes.push(mdLink[1]);
        }
      } else {
        nodes.push(token);
      }
    } else if (/^https?:\/\//i.test(token)) {
      const cleaned = token.replace(/[.,;:!?]+$/, '');
      const trailing = token.slice(cleaned.length);
      const safeHref = sanitizeSafeExternalUrl(cleaned);
      if (safeHref) {
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-700 hover:text-blue-800 underline underline-offset-2 break-all"
          >
            {cleaned}
          </a>
        );
      } else {
        nodes.push(cleaned);
      }
      if (trailing) nodes.push(trailing);
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function renderHtmlChildList(nodes: NodeList | Node[], keyPrefix: string): React.ReactNode[] {
  const arr = Array.from(nodes);
  const out: React.ReactNode[] = [];
  arr.forEach((child, idx) => {
    const rendered = renderSafeHtmlNode(child, `${keyPrefix}-${idx}`);
    if (rendered !== null && rendered !== undefined) {
      if (Array.isArray(rendered)) {
        out.push(...rendered);
      } else {
        out.push(rendered);
      }
    }
  });
  return out;
}

function hasRenderableText(nodes: React.ReactNode[]): boolean {
  return nodes.some((n) => {
    if (typeof n === 'string') return n.trim().length > 0;
    return n !== null && n !== undefined;
  });
}

function renderSafeHtmlNode(node: Node, key: string): React.ReactNode {
  if (node.nodeType === 3) {
    const rawText = (node.nodeValue || '').replace(/\u00a0/g, ' ');
    if (!rawText) return null;
    const inline = renderInlineFormatting(rawText, key);
    return inline.length === 1 ? inline[0] : <React.Fragment key={key}>{inline}</React.Fragment>;
  }
  if (node.nodeType !== 1) return null;

  const el = node as Element;
  const tag = el.tagName.toUpperCase();
  if (SKIPPED_HTML_TAGS.has(tag)) return null;

  if (tag === 'BR') return <br key={key} />;
  if (tag === 'HR') return <hr key={key} className="border-slate-200 my-2.5" />;

  if (tag === 'STRONG' || tag === 'B') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!children.length) return null;
    return (
      <strong key={key} className="font-semibold text-slate-900">
        {children}
      </strong>
    );
  }
  if (tag === 'EM' || tag === 'I') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!children.length) return null;
    return (
      <em key={key} className="italic">
        {children}
      </em>
    );
  }
  if (tag === 'U') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!children.length) return null;
    return (
      <span key={key} className="underline underline-offset-2 decoration-slate-400">
        {children}
      </span>
    );
  }
  if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!children.length) return null;
    return (
      <span key={key} className="line-through text-slate-500">
        {children}
      </span>
    );
  }
  if (tag === 'CODE') {
    return (
      <code
        key={key}
        className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[0.9em] text-slate-800"
      >
        {el.textContent || ''}
      </code>
    );
  }
  if (tag === 'PRE') {
    const text = (el.textContent || '').trim();
    if (!text) return null;
    return (
      <pre
        key={key}
        className="p-2.5 rounded-lg bg-slate-100 border border-slate-200 font-mono text-xs text-slate-800 overflow-x-auto whitespace-pre-wrap"
      >
        {text}
      </pre>
    );
  }
  if (tag === 'A') {
    const children = renderHtmlChildList(el.childNodes, key);
    const safeHref = sanitizeSafeExternalUrl(el.getAttribute('href') || '');
    if (safeHref) {
      return (
        <a
          key={key}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-700 hover:text-blue-800 underline underline-offset-2 break-all"
        >
          {children.length ? children : safeHref}
        </a>
      );
    }
    return <React.Fragment key={key}>{children}</React.Fragment>;
  }
  if (tag === 'H1') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!hasRenderableText(children)) return null;
    return (
      <p key={key} className="text-base sm:text-lg font-bold text-slate-900 mt-1">
        {children}
      </p>
    );
  }
  if (tag === 'H2') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!hasRenderableText(children)) return null;
    return (
      <p key={key} className="text-sm sm:text-base font-bold text-slate-900 mt-1">
        {children}
      </p>
    );
  }
  if (tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!hasRenderableText(children)) return null;
    return (
      <p key={key} className="text-xs sm:text-sm font-semibold text-slate-900 mt-1">
        {children}
      </p>
    );
  }
  if (tag === 'BLOCKQUOTE') {
    const children = renderHtmlTopLevelNodes(el.childNodes, key);
    if (!children.length) return null;
    return (
      <blockquote
        key={key}
        className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-slate-700 italic space-y-1"
      >
        {children}
      </blockquote>
    );
  }
  if (tag === 'UL') {
    const items = Array.from(el.childNodes)
      .map((child, idx) => renderSafeHtmlNode(child, `${key}-li-${idx}`))
      .filter(Boolean);
    if (!items.length) return null;
    return (
      <ul key={key} className="list-disc pl-5 space-y-1 text-slate-700">
        {items}
      </ul>
    );
  }
  if (tag === 'OL') {
    const items = Array.from(el.childNodes)
      .map((child, idx) => renderSafeHtmlNode(child, `${key}-li-${idx}`))
      .filter(Boolean);
    if (!items.length) return null;
    return (
      <ol key={key} className="list-decimal pl-5 space-y-1 text-slate-700">
        {items}
      </ol>
    );
  }
  if (tag === 'LI') {
    const children = renderHtmlChildList(el.childNodes, key);
    if (!hasRenderableText(children)) return null;
    return <li key={key}>{children}</li>;
  }
  if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
    const hasChildBlock = Array.from(el.children).some((c) =>
      BLOCK_HTML_TAGS.has(c.tagName.toUpperCase())
    );
    if (hasChildBlock) {
      return renderHtmlTopLevelNodes(el.childNodes, key);
    }
    const children = renderHtmlChildList(el.childNodes, key);
    if (!hasRenderableText(children)) return null;
    return (
      <p key={key} className="leading-relaxed">
        {children}
      </p>
    );
  }

  return renderHtmlChildList(el.childNodes, key);
}

function renderHtmlTopLevelNodes(nodes: NodeList | Node[], keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let inlineBuffer: React.ReactNode[] = [];
  let blockIdx = 0;

  const flushInline = () => {
    if (inlineBuffer.length === 0) return;
    if (hasRenderableText(inlineBuffer)) {
      out.push(
        <p key={`${keyPrefix}-p-${blockIdx++}`} className="leading-relaxed">
          {inlineBuffer}
        </p>
      );
    }
    inlineBuffer = [];
  };

  Array.from(nodes).forEach((node, idx) => {
    const nodeKey = `${keyPrefix}-n-${idx}`;
    if (node.nodeType === 1 && BLOCK_HTML_TAGS.has((node as Element).tagName.toUpperCase())) {
      flushInline();
      const rendered = renderSafeHtmlNode(node, nodeKey);
      if (rendered !== null && rendered !== undefined) {
        if (Array.isArray(rendered)) {
          out.push(...rendered);
        } else {
          out.push(rendered);
        }
      }
      return;
    }

    const rendered = renderSafeHtmlNode(node, nodeKey);
    if (rendered !== null && rendered !== undefined) {
      if (Array.isArray(rendered)) {
        inlineBuffer.push(...rendered);
      } else {
        inlineBuffer.push(rendered);
      }
    }
  });

  flushInline();
  return out;
}

export interface FormattedRichTextProps {
  content: string;
  className?: string;
  compact?: boolean;
}

export const FormattedRichText: React.FC<FormattedRichTextProps> = ({
  content,
  className = '',
  compact = false,
}) => {
  const blocks = useMemo(() => {
    const rawOriginal = String(content || '').replace(/\r\n/g, '\n');
    if (!rawOriginal.trim()) return [];

    // Safe DOM parsing path for HTML posts (legacy ephemerides, congrats, pasted rich HTML)
    if (looksLikeRichHtml(rawOriginal) && typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(rawOriginal, 'text/html');
        const htmlBlocks = renderHtmlTopLevelNodes(doc.body.childNodes, 'html');
        if (htmlBlocks.length > 0) return htmlBlocks;
      } catch {
        // Fallback smoothly to normalized Markdown parser below
      }
    }

    const raw = looksLikeRichHtml(rawOriginal)
      ? normalizeHtmlToRichMarkdown(rawOriginal)
      : rawOriginal;
    if (!raw.trim()) return [];

    const lines = raw.split('\n');
    const out: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      const aligned = extractLineAlignment(trimmed, 'left');
      const alignCls = aligned.explicit ? ` ${ALIGN_CLASS_MAP[aligned.align]}` : '';
      const activeText = aligned.content;

      if (!activeText) {
        i += 1;
        continue;
      }

      // Horizontal rule
      if (/^[-*_]{3,}$/.test(activeText)) {
        out.push(<hr key={`hr-${i}`} className="border-slate-200 my-2.5" />);
        i += 1;
        continue;
      }

      // Headings (#, ##, ###)
      const headingMatch = activeText.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        const headingClass =
          level === 1
            ? 'text-base sm:text-lg font-bold text-slate-900 mt-1'
            : level === 2
              ? 'text-sm sm:text-base font-bold text-slate-900 mt-1'
              : 'text-xs sm:text-sm font-semibold text-slate-900 mt-1';
        out.push(
          <p key={`h-${i}`} className={`${headingClass}${alignCls}`}>
            {renderInlineFormatting(text, `h-${i}`)}
          </p>
        );
        i += 1;
        continue;
      }

      // Blockquote (> ...) — clean neutral surface with hairline border
      if (/^>\s?/.test(activeText)) {
        const quoteLines: string[] = [];
        const startIdx = i;
        while (i < lines.length) {
          const curAligned = extractLineAlignment(lines[i].trim(), 'left').content;
          if (!/^>\s?/.test(curAligned)) break;
          quoteLines.push(curAligned.replace(/^>\s?/, ''));
          i += 1;
        }
        out.push(
          <blockquote
            key={`q-${startIdx}`}
            className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-slate-700 italic space-y-1"
          >
            {quoteLines.map((ql, qIdx) => (
              <p key={`ql-${startIdx}-${qIdx}`}>
                {renderInlineFormatting(ql, `q-${startIdx}-${qIdx}`)}
              </p>
            ))}
          </blockquote>
        );
        continue;
      }

      // Unordered list (-, *, •)
      if (/^[-*•]\s+/.test(activeText)) {
        const items: string[] = [];
        const startIdx = i;
        while (i < lines.length) {
          const curAligned = extractLineAlignment(lines[i].trim(), 'left').content;
          if (!/^[-*•]\s+/.test(curAligned)) break;
          items.push(curAligned.replace(/^[-*•]\s+/, ''));
          i += 1;
        }
        out.push(
          <ul key={`ul-${startIdx}`} className="list-disc pl-5 space-y-1 text-slate-700">
            {items.map((item, idx) => (
              <li key={`uli-${startIdx}-${idx}`}>
                {renderInlineFormatting(item, `ul-${startIdx}-${idx}`)}
              </li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered list (1. ...)
      if (/^\d+[.)]\s+/.test(activeText)) {
        const items: string[] = [];
        const startIdx = i;
        while (i < lines.length) {
          const curAligned = extractLineAlignment(lines[i].trim(), 'left').content;
          if (!/^\d+[.)]\s+/.test(curAligned)) break;
          items.push(curAligned.replace(/^\d+[.)]\s+/, ''));
          i += 1;
        }
        out.push(
          <ol key={`ol-${startIdx}`} className="list-decimal pl-5 space-y-1 text-slate-700">
            {items.map((item, idx) => (
              <li key={`oli-${startIdx}-${idx}`}>
                {renderInlineFormatting(item, `ol-${startIdx}-${idx}`)}
              </li>
            ))}
          </ol>
        );
        continue;
      }

      // Standard paragraph (collect consecutive non-special lines)
      const paraLines: string[] = [];
      const startIdx = i;
      let paraAlignCls = alignCls;
      while (i < lines.length) {
        const curTrimmed = lines[i].trim();
        if (!curTrimmed) break;
        const curAligned = extractLineAlignment(curTrimmed, 'left');
        const cur = curAligned.content;
        if (
          !cur ||
          /^[-*_]{3,}$/.test(cur) ||
          /^#{1,3}\s+/.test(cur) ||
          /^>\s?/.test(cur) ||
          /^[-*•]\s+/.test(cur) ||
          /^\d+[.)]\s+/.test(cur)
        ) {
          break;
        }
        if (curAligned.explicit && !paraAlignCls) {
          paraAlignCls = ` ${ALIGN_CLASS_MAP[curAligned.align]}`;
        }
        paraLines.push(curAligned.explicit ? cur : lines[i]);
        i += 1;
      }
      out.push(
        <p key={`p-${startIdx}`} className={`leading-relaxed${paraAlignCls}`}>
          {paraLines.map((pl, pIdx) => (
            <React.Fragment key={`pl-${startIdx}-${pIdx}`}>
              {pIdx > 0 && <br />}
              {renderInlineFormatting(pl, `p-${startIdx}-${pIdx}`)}
            </React.Fragment>
          ))}
        </p>
      );
    }

    return out;
  }, [content]);

  if (blocks.length === 0) return null;

  return (
    <div
      className={`${
        compact ? 'space-y-1.5 text-xs text-slate-600' : 'space-y-2 text-sm text-slate-700'
      } break-words ${className}`}
    >
      {blocks}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Resizable Formatted Rich Text Editor
// ---------------------------------------------------------------------------

export interface RichTextEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  maxLength?: number;
  rows?: number;
  required?: boolean;
  id?: string;
  minHeightClass?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Escreva a mensagem...',
  maxLength = 12000,
  rows = 6,
  required = false,
  id,
  minHeightClass = 'min-h-[150px]',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mode, setMode] = useState<'write' | 'preview'>('write');

  const applyWrap = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallbackText}${after}`.slice(0, maxLength));
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`.slice(
      0,
      maxLength
    );
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const selStart = start + before.length;
      const selEnd = selStart + selected.length;
      el.setSelectionRange(selStart, selEnd);
    });
  };

  const applyLinePrefix = (prefix: string, numbered = false) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value && !value.endsWith('\n') ? '\n' : ''}${prefix}`.slice(0, maxLength));
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const lineEndIdx = value.indexOf('\n', end);
    const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;

    const block = value.slice(lineStart, lineEnd);
    const blockLines = block.split('\n');
    const transformed = blockLines
      .map((line, idx) => {
        const marker = numbered ? `${idx + 1}. ` : prefix;
        if (!line.trim() && blockLines.length === 1) return marker;
        return `${marker}${line}`;
      })
      .join('\n');

    const next = `${value.slice(0, lineStart)}${transformed}${value.slice(lineEnd)}`.slice(
      0,
      maxLength
    );
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = lineStart + transformed.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const insertDivider = () => {
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? value.length;
    const prefix = pos > 0 && value[pos - 1] !== '\n' ? '\n\n' : '\n';
    const snippet = `${prefix}---\n\n`;
    const next = `${value.slice(0, pos)}${snippet}${value.slice(pos)}`.slice(0, maxLength);
    onChange(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const nextPos = pos + snippet.length;
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyWrap('**', '**', 'texto em negrito');
    } else if (key === 'i') {
      e.preventDefault();
      applyWrap('*', '*', 'texto em itálico');
    } else if (key === 'u') {
      e.preventDefault();
      applyWrap('__', '__', 'texto sublinhado');
    }
  };

  return (
    <div className="rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:border-blue-900 transition-colors">
      {/* Toolbar */}
      <div className="px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyWrap('**', '**', 'negrito')}
            title="Negrito (Ctrl+B)"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyWrap('*', '*', 'itálico')}
            title="Itálico (Ctrl+I)"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyWrap('__', '__', 'sublinhado')}
            title="Sublinhado (Ctrl+U)"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-slate-200 mx-1" aria-hidden="true" />

          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyLinePrefix('## ')}
            title="Título de Secção"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyLinePrefix('- ')}
            title="Lista com Marcas"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyLinePrefix('1. ', true)}
            title="Lista Numerada"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={() => applyLinePrefix('> ')}
            title="Nota / Destaque"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={mode === 'preview'}
            onClick={insertDivider}
            title="Linha Separadora"
            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Write / Preview segmented control */}
        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 shrink-0">
          <button
            type="button"
            onClick={() => setMode('write')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
              mode === 'write'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenLine className="w-3 h-3" />
            Escrever
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
              mode === 'preview'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="w-3 h-3" />
            Pré-visualizar
          </button>
        </div>
      </div>

      {/* Resizable Textarea or Live Formatted Preview */}
      {mode === 'write' ? (
        <textarea
          ref={textareaRef}
          id={id}
          value={value}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          className={`w-full ${minHeightClass} px-3.5 py-2.5 text-sm text-slate-900 bg-white resize-y focus:outline-none block leading-relaxed`}
        />
      ) : (
        <div
          className={`w-full ${minHeightClass} max-h-[380px] overflow-y-auto px-3.5 py-3 bg-white`}
        >
          {value.trim() ? (
            <FormattedRichText content={value} />
          ) : (
            <p className="text-xs text-slate-400 italic">
              Nada para pré-visualizar. Escreva a mensagem no separador Escrever.
            </p>
          )}
        </div>
      )}

      {/* Subtle footer hint */}
      <div className="px-3 py-1.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>Use os botões acima para formatar · Arraste o canto inferior para ajustar a altura</span>
        <span className="font-mono tabular-nums shrink-0">
          {value.length.toLocaleString('pt-PT')}/{maxLength.toLocaleString('pt-PT')}
        </span>
      </div>
    </div>
  );
};
