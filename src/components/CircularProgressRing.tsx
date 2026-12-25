import React from 'react';
import { X } from 'lucide-react';

interface CircularProgressRingProps {
  /** Progress percentage between 0 and 100 */
  percent: number;
  /** Diameter in pixels */
  size?: number;
  /** Stroke width in pixels */
  strokeWidth?: number;
  /** Visual tone */
  tone?: 'primary' | 'inverse' | 'emerald';
  /** Show centered numeric percentage inside the ring */
  showPercent?: boolean;
  /** Accessible label */
  ariaLabel?: string;
}

export const CircularProgressRing = React.memo(function CircularProgressRing({
  percent,
  size = 88,
  strokeWidth = 6,
  tone = 'primary',
  showPercent = true,
  ariaLabel,
}: CircularProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const trackClass =
    tone === 'inverse'
      ? 'stroke-white/25'
      : tone === 'emerald'
      ? 'stroke-emerald-100'
      : 'stroke-slate-200';

  const arcClass =
    tone === 'inverse'
      ? 'stroke-white'
      : tone === 'emerald'
      ? 'stroke-emerald-600'
      : 'stroke-blue-900';

  const textClass =
    tone === 'inverse'
      ? 'text-white'
      : tone === 'emerald'
      ? 'text-emerald-900'
      : 'text-slate-900';

  const fontSizeClass =
    size >= 88
      ? 'text-lg font-bold'
      : size >= 56
      ? 'text-xs font-bold'
      : size >= 34
      ? 'text-[10px] font-bold'
      : 'text-[8px] font-bold';

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel || `Progresso ${clamped}%`}
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 block"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClass}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`${arcClass} transition-[stroke-dashoffset] duration-300 ease-out`}
        />
      </svg>
      {showPercent && (
        <span
          className={`absolute inset-0 flex items-center justify-center font-mono tabular-nums leading-none ${fontSizeClass} ${textClass}`}
        >
          {clamped}%
        </span>
      )}
    </div>
  );
});

interface DocumentGenerationProgressProps {
  percent: number;
  title: string;
  stage: string;
  charCount?: number;
  onCancel?: () => void;
  cancelLabel?: string;
}

export const DocumentGenerationProgress = React.memo(function DocumentGenerationProgress({
  percent,
  title,
  stage,
  charCount,
  onCancel,
  cancelLabel = 'Cancelar',
}: DocumentGenerationProgressProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div
      aria-live="polite"
      className="flex flex-col items-center justify-center text-center py-12 px-6 min-h-[340px]"
    >
      <CircularProgressRing
        percent={clamped}
        size={96}
        strokeWidth={7}
        tone="primary"
        ariaLabel={`${title}: ${clamped}%`}
      />

      <h3 className="text-sm font-semibold text-slate-900 mt-5 max-w-sm">{title}</h3>
      <p className="text-xs text-slate-600 mt-1.5 max-w-md">{stage}</p>

      <div className="mt-4 flex items-center gap-4 text-[11px] font-mono text-slate-500 tabular-nums">
        <span>Progresso: {clamped}%</span>
        {typeof charCount === 'number' && charCount > 0 && (
          <>
            <span className="text-slate-300">·</span>
            <span>{charCount.toLocaleString('pt-PT')} caracteres redigidos</span>
          </>
        )}
      </div>

      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="mt-5 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
        >
          <X className="w-3.5 h-3.5" />
          {cancelLabel}
        </button>
      )}
    </div>
  );
});
