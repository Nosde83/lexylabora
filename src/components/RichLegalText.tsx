import React from 'react';
import {
  parseRichBlocks,
  type InlineToken,
  type TextAlignment,
} from '../utils/richTextFormat';

interface RichLegalTextProps {
  text: string;
  className?: string;
}

const ALIGN_CLASS: Record<TextAlignment, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};

/**
 * Safely renders parsed inline tokens (**bold**, *italic*, ***bold+italic***, __underline__)
 * into semantic React elements without dangerouslySetInnerHTML.
 */
function renderTokens(tokens: InlineToken[], keyPrefix: string): React.ReactNode[] {
  return tokens.map((tk, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!tk.bold && !tk.italic && !tk.underline) {
      return <React.Fragment key={key}>{tk.text}</React.Fragment>;
    }
    const classes: string[] = [];
    if (tk.bold) classes.push('font-semibold text-slate-950');
    if (tk.italic) classes.push('italic');
    if (tk.underline) classes.push('underline underline-offset-2 decoration-slate-600');
    return (
      <span key={key} className={classes.join(' ')}>
        {tk.text}
      </span>
    );
  });
}

export function RichLegalText({ text, className = '' }: RichLegalTextProps) {
  if (!text.trim()) {
    return null;
  }

  const blocks = parseRichBlocks(text);

  return (
    <div
      className={`space-y-2.5 text-[13.5px] leading-relaxed text-slate-800 font-sans ${className}`}
    >
      {blocks.map((block, idx) => {
        if (block.kind === 'blank') {
          return <div key={`sp-${idx}`} className="h-1.5" />;
        }

        if (block.kind === 'divider') {
          return <hr key={`hr-${idx}`} className="my-3 border-t border-slate-300" />;
        }

        if (block.kind === 'heading') {
          const alignCls = ALIGN_CLASS[block.align];
          if (block.level === 1) {
            return (
              <h2
                key={`h1-${idx}`}
                className={`text-base font-bold text-slate-950 tracking-tight pt-1 pb-1 ${alignCls}`}
              >
                {renderTokens(block.tokens, `h1-${idx}`)}
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3
                key={`h2-${idx}`}
                className={`text-[14px] font-bold text-slate-950 pt-2.5 pb-0.5 tracking-tight ${alignCls}`}
              >
                {renderTokens(block.tokens, `h2-${idx}`)}
              </h3>
            );
          }
          return (
            <h4
              key={`h3-${idx}`}
              className={`text-[13.5px] font-semibold text-slate-900 pt-1.5 pb-0.5 ${alignCls}`}
            >
              {renderTokens(block.tokens, `h3-${idx}`)}
            </h4>
          );
        }

        if (block.kind === 'quote') {
          return (
            <blockquote
              key={`q-${idx}`}
              className={`my-2 px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-[13px] ${ALIGN_CLASS[block.align]}`}
            >
              {renderTokens(block.tokens, `q-${idx}`)}
            </blockquote>
          );
        }

        if (block.kind === 'bullet') {
          return (
            <p key={`li-${idx}`} className={`pl-5 relative ${ALIGN_CLASS[block.align]}`}>
              <span className="absolute left-1 text-slate-500 font-semibold" aria-hidden="true">
                •
              </span>
              {renderTokens(block.tokens, `li-${idx}`)}
            </p>
          );
        }

        if (block.kind === 'numbered') {
          return (
            <p key={`ol-${idx}`} className={`pl-7 relative ${ALIGN_CLASS[block.align]}`}>
              <span className="absolute left-0 text-slate-600 font-medium tabular-nums">
                {block.marker}
              </span>
              {renderTokens(block.tokens, `ol-${idx}`)}
            </p>
          );
        }

        return (
          <p key={`p-${idx}`} className={ALIGN_CLASS[block.align]}>
            {renderTokens(block.tokens, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}
