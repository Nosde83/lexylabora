import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmActionModalProps {
  open: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm: (reason?: string) => void | Promise<void>;
  title?: string;
  message: React.ReactNode;
  detail?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  tone?: 'danger' | 'warning';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  reasonMinLength?: number;
  reasonMaxLength?: number;
}

/**
 * Standard confirmation modal for all destructive / delete actions across
 * HR Admin, Worker Portal, and SuperAdmin Backoffice.
 * Enforces an explicit "Confirmar" action (and optional mandatory justification)
 * before anything is erased.
 */
export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  onClose,
  onCancel,
  onConfirm,
  title = 'Confirmar Eliminação',
  message,
  detail,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  busy = false,
  tone = 'danger',
  requireReason = false,
  reasonLabel = 'Justificação da Eliminação *',
  reasonPlaceholder = 'Descreva objectivamente o motivo pelo qual está a apagar este registo...',
  reasonMinLength = 5,
  reasonMaxLength = 1500,
}) => {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setTouched(false);
    }
  }, [open]);

  const isDanger = tone === 'danger';
  const trimmedReason = reason.trim();
  const reasonInvalid = requireReason && trimmedReason.length < reasonMinLength;

  const handleClose = () => {
    if (!busy) (onClose || onCancel)?.();
  };

  const handleConfirmClick = () => {
    if (requireReason && reasonInvalid) {
      setTouched(true);
      return;
    }
    void onConfirm(requireReason ? trimmedReason : undefined);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy || reasonInvalid}
            onClick={handleConfirmClick}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed ${
              isDanger
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div
          className={`flex items-start gap-3 p-3.5 rounded-xl border text-xs leading-relaxed ${
            isDanger
              ? 'bg-rose-50/80 border-rose-200 text-rose-950'
              : 'bg-amber-50/80 border-amber-200 text-amber-950'
          }`}
        >
          <AlertTriangle
            className={`w-4 h-4 shrink-0 mt-0.5 ${isDanger ? 'text-rose-700' : 'text-amber-700'}`}
          />
          <div className="space-y-1 min-w-0">
            <div className="font-semibold">{message}</div>
            {detail && <div className="text-[11px] opacity-90">{detail}</div>}
          </div>
        </div>

        {requireReason && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {reasonLabel}
            </label>
            <textarea
              rows={3}
              required
              minLength={reasonMinLength}
              maxLength={reasonMaxLength}
              disabled={busy}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (!touched) setTouched(true);
              }}
              placeholder={reasonPlaceholder}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50"
            />
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className={touched && reasonInvalid ? 'text-rose-700 font-medium' : 'text-slate-500'}>
                {touched && reasonInvalid
                  ? `Indique pelo menos ${reasonMinLength} caracteres de justificação.`
                  : 'O registo e esta justificação ficam gravados na auditoria (Admin e Portal do Trabalhador).'}
              </span>
              <span className="font-mono text-slate-400 tabular-nums shrink-0">
                {trimmedReason.length}/{reasonMaxLength}
              </span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
