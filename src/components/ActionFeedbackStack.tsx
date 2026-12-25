import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastItem } from '../utils/notificationEngine';

export function inferFeedbackSeverity(title: string, body = ''): ToastItem['severity'] {
  const hay = `${title} ${body}`.toLowerCase();
  if (
    hay.includes('erro') ||
    hay.includes('falha') ||
    hay.includes('inválid') ||
    hay.includes('bloquead') ||
    hay.includes('negad') ||
    hay.includes('não foi possível') ||
    hay.includes('cancelad')
  ) {
    return 'critical';
  }
  if (hay.includes('atenção') || hay.includes('aviso') || hay.includes('pendente')) {
    return 'warning';
  }
  if (hay.includes('sem avisos') || hay.includes('nenhum')) {
    return 'info';
  }
  return 'success';
}

interface ActionFeedbackCardProps {
  item: ToastItem;
  onDismiss: (id: string) => void;
}

const ActionFeedbackCard: React.FC<ActionFeedbackCardProps> = ({ item, onDismiss }) => {
  const [hovered, setHovered] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (hovered) return;
    const ms = Math.max(2200, item.durationMs ?? (item.severity === 'critical' ? 6000 : 4200));
    const timer = window.setTimeout(() => {
      onDismiss(item.id);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [hovered, item.durationMs, item.id, item.severity, onDismiss]);

  const visual =
    item.severity === 'critical'
      ? {
          icon: AlertCircle,
          iconClass: 'text-rose-600',
          iconWrap: 'bg-rose-50 border-rose-200/80',
          role: 'alert' as const,
        }
      : item.severity === 'warning'
      ? {
          icon: AlertTriangle,
          iconClass: 'text-amber-600',
          iconWrap: 'bg-amber-50 border-amber-200/80',
          role: 'status' as const,
        }
      : item.severity === 'info'
      ? {
          icon: Info,
          iconClass: 'text-slate-700',
          iconWrap: 'bg-slate-100 border-slate-200/80',
          role: 'status' as const,
        }
      : {
          icon: CheckCircle2,
          iconClass: 'text-emerald-600',
          iconWrap: 'bg-emerald-50 border-emerald-200/80',
          role: 'status' as const,
        };

  const Icon = visual.icon;

  return (
    <div
      role={visual.role}
      aria-live={visual.role === 'alert' ? 'assertive' : 'polite'}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`pointer-events-auto w-full bg-white border border-slate-200/95 rounded-xl shadow-[0_12px_28px_-10px_rgba(15,23,42,0.2)] px-3.5 py-3 flex items-start gap-3 transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
      }`}
    >
      <div
        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${visual.iconWrap}`}
        aria-hidden="true"
      >
        <Icon className={`w-4 h-4 ${visual.iconClass}`} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-slate-900 leading-snug break-words">
          {item.title}
        </p>
        {item.body && item.body.trim() !== item.title.trim() && (
          <p className="text-[11.5px] text-slate-600 leading-relaxed mt-0.5 break-words line-clamp-3">
            {item.body}
          </p>
        )}
        {item.actionLabel && item.onAction && (
          <button
            type="button"
            onClick={() => {
              item.onAction?.();
              onDismiss(item.id);
            }}
            className="mt-1.5 inline-flex items-center text-[11.5px] font-semibold text-slate-900 underline underline-offset-2 hover:text-slate-700"
          >
            {item.actionLabel}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Fechar confirmação"
        className="w-6 h-6 -mr-1 -mt-0.5 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

interface ActionFeedbackStackProps {
  items: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ActionFeedbackStack: React.FC<ActionFeedbackStackProps> = ({ items, onDismiss }) => {
  if (items.length === 0) return null;

  return (
    <div
      className="no-print fixed bottom-[144px] right-4 sm:bottom-[152px] sm:right-5 z-[120] pointer-events-none flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-[360px]"
      aria-label="Confirmações de acções"
    >
      {items.map((item) => (
        <ActionFeedbackCard key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
};
