import React, { useCallback, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CaseLower,
  CaseUpper,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  RemoveFormatting,
  Underline,
  Undo2,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';
import { stripRichFormatting, type TextAlignment } from '../utils/richTextFormat';

interface EditorLabels {
  bold: string;
  italic: string;
  underline: string;
  heading1: string;
  heading2: string;
  heading3: string;
  bulletList: string;
  numberedList: string;
  quote: string;
  divider: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  alignJustify: string;
  uppercase: string;
  lowercase: string;
  clearFormat: string;
  undo: string;
  redo: string;
  sampleText: string;
  words: string;
  chars: string;
  shortcutsHint: string;
}

const BASE_EDITOR_LABELS: Record<Exclude<AppLanguage, 'pt-ao'>, EditorLabels> = {
  pt: {
    bold: 'Negrito (Ctrl+B)',
    italic: 'Itálico (Ctrl+I)',
    underline: 'Sublinhado (Ctrl+U)',
    heading1: 'Título principal',
    heading2: 'Título de secção',
    heading3: 'Subtítulo',
    bulletList: 'Lista com marcadores',
    numberedList: 'Lista numerada',
    quote: 'Citação / Artigo legal',
    divider: 'Linha separadora',
    alignLeft: 'Alinhar à esquerda',
    alignCenter: 'Centrar texto',
    alignRight: 'Alinhar à direita',
    alignJustify: 'Justificar texto',
    uppercase: 'MAIÚSCULAS',
    lowercase: 'minúsculas',
    clearFormat: 'Limpar formatação',
    undo: 'Desfazer (Ctrl+Z)',
    redo: 'Refazer (Ctrl+Y)',
    sampleText: 'texto',
    words: 'palavras',
    chars: 'caracteres',
    shortcutsHint: 'Ctrl+B Negrito · Ctrl+I Itálico · Ctrl+U Sublinhado',
  },
  en: {
    bold: 'Bold (Ctrl+B)',
    italic: 'Italic (Ctrl+I)',
    underline: 'Underline (Ctrl+U)',
    heading1: 'Main title',
    heading2: 'Section heading',
    heading3: 'Subheading',
    bulletList: 'Bulleted list',
    numberedList: 'Numbered list',
    quote: 'Quote / Legal citation',
    divider: 'Horizontal divider',
    alignLeft: 'Align left',
    alignCenter: 'Center text',
    alignRight: 'Align right',
    alignJustify: 'Justify text',
    uppercase: 'UPPERCASE',
    lowercase: 'lowercase',
    clearFormat: 'Clear formatting',
    undo: 'Undo (Ctrl+Z)',
    redo: 'Redo (Ctrl+Y)',
    sampleText: 'text',
    words: 'words',
    chars: 'chars',
    shortcutsHint: 'Ctrl+B Bold · Ctrl+I Italic · Ctrl+U Underline',
  },
  fr: {
    bold: 'Gras (Ctrl+B)',
    italic: 'Italique (Ctrl+I)',
    underline: 'Souligné (Ctrl+U)',
    heading1: 'Titre principal',
    heading2: 'Titre de section',
    heading3: 'Sous-titre',
    bulletList: 'Liste à puces',
    numberedList: 'Liste numérotée',
    quote: 'Citation / Article juridique',
    divider: 'Ligne de séparation',
    alignLeft: 'Aligner à gauche',
    alignCenter: 'Centrer le texte',
    alignRight: 'Aligner à droite',
    alignJustify: 'Justifier le texte',
    uppercase: 'MAJUSCULES',
    lowercase: 'minuscules',
    clearFormat: 'Effacer la mise en forme',
    undo: 'Annuler (Ctrl+Z)',
    redo: 'Rétablir (Ctrl+Y)',
    sampleText: 'texte',
    words: 'mots',
    chars: 'caractères',
    shortcutsHint: 'Ctrl+B Gras · Ctrl+I Italique · Ctrl+U Souligné',
  },
  es: {
    bold: 'Negrita (Ctrl+B)',
    italic: 'Cursiva (Ctrl+I)',
    underline: 'Subrayado (Ctrl+U)',
    heading1: 'Título principal',
    heading2: 'Título de sección',
    heading3: 'Subtítulo',
    bulletList: 'Lista con viñetas',
    numberedList: 'Lista numerada',
    quote: 'Cita / Artículo legal',
    divider: 'Línea divisoria',
    alignLeft: 'Alinear a la izquierda',
    alignCenter: 'Centrar texto',
    alignRight: 'Alinear a la derecha',
    alignJustify: 'Justificar texto',
    uppercase: 'MAYÚSCULAS',
    lowercase: 'minúsculas',
    clearFormat: 'Borrar formato',
    undo: 'Deshacer (Ctrl+Z)',
    redo: 'Rehacer (Ctrl+Y)',
    sampleText: 'texto',
    words: 'palabras',
    chars: 'caracteres',
    shortcutsHint: 'Ctrl+B Negrita · Ctrl+I Cursiva · Ctrl+U Subrayado',
  },
};

const EDITOR_LABELS: Record<AppLanguage, EditorLabels> = {
  'pt-ao': deepConvertToAngolaPreAO90(BASE_EDITOR_LABELS.pt),
  ...BASE_EDITOR_LABELS,
};

export interface RichTextTextareaProps {
  value: string;
  onChange: (nextValue: string) => void;
  language?: AppLanguage;
  variant?: 'full' | 'compact';
  rows?: number;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  id?: string;
  className?: string;
  textareaClassName?: string;
  monospace?: boolean;
}

const ALIGN_WRAP_RE = /^\[(left|center|right|justify)\]([\s\S]*)\[\/\1\]$/i;

export function RichTextTextarea({
  value,
  onChange,
  language = 'pt-ao',
  variant = 'compact',
  rows = 5,
  disabled = false,
  required = false,
  placeholder,
  maxLength,
  id,
  className = '',
  textareaClassName = '',
  monospace = false,
}: RichTextTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const labels = EDITOR_LABELS[language] || EDITOR_LABELS.pt;

  const commitChange = useCallback(
    (nextValue: string, selStart: number, selEnd: number) => {
      if (nextValue !== value) {
        setUndoStack((prev) => [...prev.slice(-39), value]);
        setRedoStack([]);
        onChange(nextValue);
      }
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(
          Math.max(0, Math.min(selStart, nextValue.length)),
          Math.max(0, Math.min(selEnd, nextValue.length))
        );
      });
    },
    [onChange, value]
  );

  const handleUndo = useCallback(() => {
    if (disabled || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s.slice(-39), value]);
    onChange(prev);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }, [disabled, onChange, undoStack, value]);

  const handleRedo = useCallback(() => {
    if (disabled || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s.slice(-39), value]);
    onChange(next);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }, [disabled, onChange, redoStack, value]);

  const applyInlineWrap = useCallback(
    (marker: '**' | '*' | '__') => {
      const el = textareaRef.current;
      if (!el || disabled) return;

      const start = el.selectionStart;
      const end = el.selectionEnd;
      const mLen = marker.length;
      const selected = value.slice(start, end);

      // Case 1: Selected text already includes the markers at its ends -> unwrap
      if (
        selected.length >= mLen * 2 &&
        selected.startsWith(marker) &&
        selected.endsWith(marker) &&
        !(marker === '*' && selected.startsWith('**') && selected.endsWith('**'))
      ) {
        const inner = selected.slice(mLen, -mLen);
        const next = value.slice(0, start) + inner + value.slice(end);
        commitChange(next, start, start + inner.length);
        return;
      }

      // Case 2: Markers sit immediately outside the selection -> unwrap
      const before = value.slice(Math.max(0, start - mLen), start);
      const after = value.slice(end, end + mLen);
      if (
        start >= mLen &&
        before === marker &&
        after === marker &&
        !(
          marker === '*' &&
          value.slice(Math.max(0, start - 2), start) === '**' &&
          value.slice(end, end + 2) === '**'
        )
      ) {
        const next = value.slice(0, start - mLen) + selected + value.slice(end + mLen);
        commitChange(next, start - mLen, end - mLen);
        return;
      }

      // Case 3: Wrap selection (or insert editable placeholder if empty selection)
      const content = selected || labels.sampleText;
      const wrapped = `${marker}${content}${marker}`;
      const next = value.slice(0, start) + wrapped + value.slice(end);
      commitChange(next, start + mLen, start + mLen + content.length);
    },
    [commitChange, disabled, labels.sampleText, value]
  );

  const transformSelectedLines = useCallback(
    (transformer: (lines: string[]) => string[]) => {
      const el = textareaRef.current;
      if (!el || disabled) return;

      const start = el.selectionStart;
      const end = el.selectionEnd;
      const blockStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const endSearch = value.indexOf('\n', end);
      const blockEnd = endSearch === -1 ? value.length : endSearch;

      const block = value.slice(blockStart, blockEnd);
      const lines = block.split('\n');
      const nextLines = transformer(lines);
      const nextBlock = nextLines.join('\n');

      const next = value.slice(0, blockStart) + nextBlock + value.slice(blockEnd);
      commitChange(next, blockStart, blockStart + nextBlock.length);
    },
    [commitChange, disabled, value]
  );

  const applyHeading = useCallback(
    (level: 1 | 2 | 3) => {
      const prefix = `${'#'.repeat(level)} `;
      transformSelectedLines((lines) =>
        lines.map((line) => {
          const alignMatch = line.trim().match(ALIGN_WRAP_RE);
          const alignTag = alignMatch ? alignMatch[1] : null;
          const inner = alignMatch ? alignMatch[2] : line;

          const existingHeading = inner.match(/^\s*(#{1,3})\s+(.*)$/);
          let updated: string;
          if (existingHeading && existingHeading[1].length === level) {
            updated = existingHeading[2];
          } else if (existingHeading) {
            updated = `${prefix}${existingHeading[2]}`;
          } else {
            const clean = inner.trim() || labels.sampleText;
            updated = `${prefix}${clean}`;
          }
          return alignTag ? `[${alignTag}]${updated}[/${alignTag}]` : updated;
        })
      );
    },
    [labels.sampleText, transformSelectedLines]
  );

  const applyBulletList = useCallback(() => {
    transformSelectedLines((lines) => {
      const nonEmpty = lines.filter((l) => l.trim().length > 0);
      const allBulleted =
        nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*[-•]\s+/.test(l));
      return lines.map((line) => {
        if (!line.trim()) return line;
        if (allBulleted) {
          return line.replace(/^\s*[-•]\s+/, '');
        }
        const cleaned = line.replace(/^\s*(\d+[.)]|[-•]|>)\s+/, '');
        return `- ${cleaned}`;
      });
    });
  }, [transformSelectedLines]);

  const applyNumberedList = useCallback(() => {
    transformSelectedLines((lines) => {
      const nonEmpty = lines.filter((l) => l.trim().length > 0);
      const allNumbered =
        nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*\d+[.)]\s+/.test(l));
      let counter = 1;
      return lines.map((line) => {
        if (!line.trim()) return line;
        if (allNumbered) {
          return line.replace(/^\s*\d+[.)]\s+/, '');
        }
        const cleaned = line.replace(/^\s*(\d+[.)]|[-•]|>)\s+/, '');
        return `${counter++}. ${cleaned}`;
      });
    });
  }, [transformSelectedLines]);

  const applyQuote = useCallback(() => {
    transformSelectedLines((lines) => {
      const nonEmpty = lines.filter((l) => l.trim().length > 0);
      const allQuoted = nonEmpty.length > 0 && nonEmpty.every((l) => /^\s*>\s+/.test(l));
      return lines.map((line) => {
        if (!line.trim()) return line;
        if (allQuoted) {
          return line.replace(/^\s*>\s+/, '');
        }
        const cleaned = line.replace(/^\s*>\s+/, '');
        return `> ${cleaned}`;
      });
    });
  }, [transformSelectedLines]);

  const applyAlignment = useCallback(
    (targetAlign: TextAlignment) => {
      transformSelectedLines((lines) => {
        const nonEmpty = lines.filter((l) => l.trim().length > 0);
        const alreadySame =
          nonEmpty.length > 0 &&
          nonEmpty.every((l) => {
            const m = l.trim().match(ALIGN_WRAP_RE);
            return m && m[1].toLowerCase() === targetAlign;
          });

        return lines.map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          const m = trimmed.match(ALIGN_WRAP_RE);
          const inner = m ? m[2].trim() : trimmed;
          if (alreadySame) {
            return inner;
          }
          return `[${targetAlign}]${inner}[/${targetAlign}]`;
        });
      });
    },
    [transformSelectedLines]
  );

  const insertDivider = useCallback(() => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
    const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
    const insertion = `${needsLeadingNewline ? '\n' : ''}---\n${needsTrailingNewline ? '\n' : ''}`;
    const next = before + insertion + after;
    const cursor = start + insertion.length;
    commitChange(next, cursor, cursor);
  }, [commitChange, disabled, value]);

  const applyCaseTransform = useCallback(
    (mode: 'upper' | 'lower') => {
      const el = textareaRef.current;
      if (!el || disabled) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;

      if (start === end) {
        // Transform current line if nothing selected
        transformSelectedLines((lines) =>
          lines.map((l) => (mode === 'upper' ? l.toUpperCase() : l.toLowerCase()))
        );
        return;
      }

      const selected = value.slice(start, end);
      const transformed = mode === 'upper' ? selected.toUpperCase() : selected.toLowerCase();
      const next = value.slice(0, start) + transformed + value.slice(end);
      commitChange(next, start, start + transformed.length);
    },
    [commitChange, disabled, transformSelectedLines, value]
  );

  const applyClearFormatting = useCallback(() => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    if (start === end) {
      transformSelectedLines((lines) => lines.map((l) => stripRichFormatting(l)));
      return;
    }

    const selected = value.slice(start, end);
    const cleaned = stripRichFormatting(selected);
    const next = value.slice(0, start) + cleaned + value.slice(end);
    commitChange(next, start, start + cleaned.length);
  }, [commitChange, disabled, transformSelectedLines, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;

    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyInlineWrap('**');
    } else if (key === 'i') {
      e.preventDefault();
      applyInlineWrap('*');
    } else if (key === 'u') {
      e.preventDefault();
      applyInlineWrap('__');
    } else if (key === 'z' && !e.shiftKey && undoStack.length > 0) {
      e.preventDefault();
      handleUndo();
    } else if ((key === 'y' || (key === 'z' && e.shiftKey)) && redoStack.length > 0) {
      e.preventDefault();
      handleRedo();
    }
  };

  const btnClass =
    'inline-flex items-center justify-center h-7 w-7 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/75 active:bg-slate-200 disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0';
  const sepClass = 'w-px h-4 bg-slate-200 mx-0.5 shrink-0';

  const plainStatsText = value.trim();
  const wordCount = plainStatsText
    ? stripRichFormatting(plainStatsText).trim().split(/\s+/).filter(Boolean).length
    : 0;
  const charCount = value.length;

  return (
    <div
      className={`flex flex-col border border-slate-300 rounded-xl bg-white overflow-hidden focus-within:border-blue-900 transition-colors ${
        disabled ? 'opacity-75 bg-slate-50' : ''
      } ${className}`}
    >
      {/* Formatting Toolbar */}
      <div
        role="toolbar"
        aria-label="Formatação de texto"
        className={`flex flex-wrap items-center gap-0.5 px-2 py-1.5 bg-slate-50 border-b border-slate-200 select-none ${
          disabled ? 'pointer-events-none opacity-60' : ''
        }`}
      >
        {/* Inline styles */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyInlineWrap('**')}
          disabled={disabled}
          title={labels.bold}
          aria-label={labels.bold}
          className={btnClass}
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyInlineWrap('*')}
          disabled={disabled}
          title={labels.italic}
          aria-label={labels.italic}
          className={btnClass}
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyInlineWrap('__')}
          disabled={disabled}
          title={labels.underline}
          aria-label={labels.underline}
          className={btnClass}
        >
          <Underline className="w-3.5 h-3.5" />
        </button>

        {variant === 'full' && (
          <>
            <span className={sepClass} aria-hidden="true" />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyHeading(1)}
              disabled={disabled}
              title={labels.heading1}
              aria-label={labels.heading1}
              className={btnClass}
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyHeading(2)}
              disabled={disabled}
              title={labels.heading2}
              aria-label={labels.heading2}
              className={btnClass}
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyHeading(3)}
              disabled={disabled}
              title={labels.heading3}
              aria-label={labels.heading3}
              className={btnClass}
            >
              <Heading3 className="w-3.5 h-3.5" />
            </button>
          </>
        )}

        <span className={sepClass} aria-hidden="true" />

        {/* Lists & Block structure */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={applyBulletList}
          disabled={disabled}
          title={labels.bulletList}
          aria-label={labels.bulletList}
          className={btnClass}
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={applyNumberedList}
          disabled={disabled}
          title={labels.numberedList}
          aria-label={labels.numberedList}
          className={btnClass}
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>

        {variant === 'full' && (
          <>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={applyQuote}
              disabled={disabled}
              title={labels.quote}
              aria-label={labels.quote}
              className={btnClass}
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertDivider}
              disabled={disabled}
              title={labels.divider}
              aria-label={labels.divider}
              className={btnClass}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <span className={sepClass} aria-hidden="true" />

            {/* Alignment */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignment('left')}
              disabled={disabled}
              title={labels.alignLeft}
              aria-label={labels.alignLeft}
              className={btnClass}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignment('center')}
              disabled={disabled}
              title={labels.alignCenter}
              aria-label={labels.alignCenter}
              className={btnClass}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignment('right')}
              disabled={disabled}
              title={labels.alignRight}
              aria-label={labels.alignRight}
              className={btnClass}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyAlignment('justify')}
              disabled={disabled}
              title={labels.alignJustify}
              aria-label={labels.alignJustify}
              className={btnClass}
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>
          </>
        )}

        <span className={sepClass} aria-hidden="true" />

        {/* Case transforms & Clear Formatting */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyCaseTransform('upper')}
          disabled={disabled}
          title={labels.uppercase}
          aria-label={labels.uppercase}
          className={btnClass}
        >
          <CaseUpper className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyCaseTransform('lower')}
          disabled={disabled}
          title={labels.lowercase}
          aria-label={labels.lowercase}
          className={btnClass}
        >
          <CaseLower className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={applyClearFormatting}
          disabled={disabled}
          title={labels.clearFormat}
          aria-label={labels.clearFormat}
          className={btnClass}
        >
          <RemoveFormatting className="w-3.5 h-3.5" />
        </button>

        <span className={sepClass} aria-hidden="true" />

        {/* Undo / Redo */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleUndo}
          disabled={disabled || undoStack.length === 0}
          title={labels.undo}
          aria-label={labels.undo}
          className={btnClass}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        {variant === 'full' && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleRedo}
            disabled={disabled || redoStack.length === 0}
            title={labels.redo}
            aria-label={labels.redo}
            className={btnClass}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Textarea Surface */}
      <textarea
        ref={textareaRef}
        id={id}
        rows={rows}
        disabled={disabled}
        required={required}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={`w-full flex-1 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 bg-white border-0 focus:outline-none focus:ring-0 resize-y ${
          monospace ? 'font-mono text-[13px]' : 'font-sans'
        } ${textareaClassName}`}
      />

      {/* Quiet Editorial Metadata Footer for Document Editors */}
      {variant === 'full' && (
        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate">{labels.shortcutsHint}</span>
          <span className="font-mono tabular-nums shrink-0">
            {wordCount} {labels.words} · {charCount} {labels.chars}
          </span>
        </div>
      )}
    </div>
  );
}
