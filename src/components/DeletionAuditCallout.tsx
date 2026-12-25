import React from 'react';
import { Trash2 } from 'lucide-react';

interface DeletionAuditCalloutProps {
  deletedAtIso?: string;
  deletedByName?: string;
  deletedByRole?: 'hr' | 'team_manager';
  deletionReason?: string;
  itemLabel?: string;
  compact?: boolean;
}

function formatAuditDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-AO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DeletionAuditCallout: React.FC<DeletionAuditCalloutProps> = ({
  deletedAtIso,
  deletedByName,
  deletedByRole,
  deletionReason,
  itemLabel = 'Registo',
  compact = false,
}) => {
  if (!deletedAtIso) return null;

  const roleLabel =
    deletedByRole === 'team_manager'
      ? 'Superior Hierárquico'
      : deletedByRole === 'hr'
        ? 'Recursos Humanos'
        : 'Superior / RH';

  if (compact) {
    return (
      <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-900">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-rose-800">
          <span className="inline-flex items-center gap-1">
            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
            Apagado por {deletedByName || roleLabel} ({roleLabel})
          </span>
          <span className="font-normal text-rose-600">· {formatAuditDate(deletedAtIso)}</span>
        </div>
        {deletionReason && (
          <p className="mt-1 whitespace-pre-wrap text-rose-900/90">
            <span className="font-semibold">Justificação:</span> {deletionReason}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-950">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-bold text-rose-800">
          <Trash2 className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{itemLabel} Apagado pelo Superior</span>
        </div>
        <span className="rounded-md bg-rose-100 px-2 py-0.5 font-medium text-rose-800">
          {formatAuditDate(deletedAtIso)}
        </span>
      </div>
      <p className="mt-1.5 text-rose-900">
        <span className="font-semibold">Responsável:</span>{' '}
        {deletedByName || roleLabel}{' '}
        <span className="text-rose-700">({roleLabel})</span>
      </p>
      <div className="mt-2 rounded-lg border border-rose-200/80 bg-white/80 px-3 py-2 text-rose-950">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-rose-700">
          Justificação da Eliminação
        </span>
        <p className="mt-0.5 whitespace-pre-wrap leading-relaxed">
          {deletionReason || 'Sem justificação registada.'}
        </p>
      </div>
    </div>
  );
};
