import React from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Mail,
  Plus,
  Scale,
  UserCheck,
} from 'lucide-react';
import type {
  AppLanguage,
  DisciplinaryProcess,
  FollowUpStatus,
  ProcessFollowUp,
  WarningRecord,
} from '../types';
import { I18N, tEnum } from '../utils/i18n';
import { formatDatePt, getPhaseProgress, todayIso } from '../utils/lgtData';
import { Modal } from './Modal';

export type ContenciosoTarget =
  | { kind: 'process'; item: DisciplinaryProcess }
  | { kind: 'warning'; item: WarningRecord };

interface ContenciosoTrackingModalProps {
  target: ContenciosoTarget | null;
  language: AppLanguage;
  isAdmin: boolean;
  followUps: ProcessFollowUp[];
  onClose: () => void;
  onReassignProcess: (proc: DisciplinaryProcess) => void;
  onReassignWarning: (warning: WarningRecord) => void;
  onAddFollowUp: (proc: DisciplinaryProcess) => void;
  onQuickToggleFollowUpStatus: (item: ProcessFollowUp, nextStatus: FollowUpStatus) => void;
  onRemindProcess: (proc: DisciplinaryProcess) => void;
  onOpenFullProcess: (processId: string) => void;
  onOpenFullWarning: (warningId: string) => void;
}

export const ContenciosoTrackingModal: React.FC<ContenciosoTrackingModalProps> = ({
  target,
  language,
  isAdmin,
  followUps,
  onClose,
  onReassignProcess,
  onReassignWarning,
  onAddFollowUp,
  onQuickToggleFollowUpStatus,
  onRemindProcess,
  onOpenFullProcess,
  onOpenFullWarning,
}) => {
  if (!target) return null;

  const dict = I18N[language];
  const today = todayIso();

  if (target.kind === 'process') {
    const proc = target.item;
    const pct = getPhaseProgress(proc.currentPhase);
    const procFollowUps = followUps
      .filter((f) => f.processId === proc.id)
      .sort((a, b) => {
        const aDone = a.status === 'Concluído' ? 1 : 0;
        const bDone = b.status === 'Concluído' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
      });

    const phaseLabel =
      proc.currentPhase === 'concluido'
        ? dict.processes.concludedPhase
        : dict.processes.phases[proc.currentPhase].short;

    return (
      <Modal
        open
        onClose={onClose}
        title={`Acompanhamento de Processo — ${proc.code}`}
        subtitle={`${proc.employeeName} (${proc.employeeMec}) · ${proc.employeeDepartment || '—'}`}
        size="xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && proc.status !== 'Arquivado' && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReassignProcess(proc);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <UserCheck className="w-3.5 h-3.5 text-blue-900" />
                  Alterar / Atribuir Instrutor
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddFollowUp(proc);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Registar Diligência / Follow-Up
              </button>
              <button
                type="button"
                onClick={() => onRemindProcess(proc)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <Mail className="w-3.5 h-3.5" />
                Notificar Instrutor
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullProcess(proc.id);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                Abrir Processo Completo
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                Fechar
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Instructor & Progress Header */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-slate-500 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-blue-900" />
                Instrutor Designado
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1">
                {proc.instructorName || 'Não atribuído'}
              </p>
              <p className="text-[11px] font-mono text-slate-500 truncate">
                {proc.instructorEmail || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-slate-500 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-blue-900" />
                Fase &amp; Estado
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1">
                {phaseLabel} ({pct}%)
              </p>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full bg-blue-900 rounded-full" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-[11px] text-slate-600 mt-1">
                Estado: <strong>{tEnum(language, 'pdStatus', proc.status)}</strong>
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-700" />
                Datas &amp; Prazos Legais
              </p>
              <ul className="mt-1 space-y-0.5 text-[11px] text-slate-700 font-mono">
                <li>Infracção: {proc.infractionDate ? formatDatePt(proc.infractionDate) : '—'}</li>
                <li>
                  Conhecimento: {proc.knowledgeDate ? formatDatePt(proc.knowledgeDate) : '—'}
                </li>
                <li>
                  Entrevista: {proc.interviewDate ? formatDatePt(proc.interviewDate) : 'Por agendar'}
                </li>
              </ul>
            </div>
          </div>

          {/* Case Summary */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-900">
                Enquadramento: {proc.infractionCategory || 'Processo Disciplinar'}
              </p>
              {proc.preventiveSuspension && (
                <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                  Suspensão Preventiva Activa
                </span>
              )}
            </div>
            {proc.factsInput && (
              <p className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                {proc.factsInput}
              </p>
            )}
            {proc.finalMeasure && (
              <p className="pt-1 border-t border-slate-100 text-slate-700">
                <strong>Decisão / Medida Final:</strong> {proc.finalMeasure}
              </p>
            )}
          </div>

          {/* Follow-Ups List */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-blue-900" />
                <h3 className="text-xs font-bold text-slate-900">
                  Histórico de Acompanhamento &amp; Diligências ({procFollowUps.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddFollowUp(proc);
                }}
                className="text-xs font-semibold text-blue-900 hover:underline"
              >
                + Adicionar
              </button>
            </div>

            {procFollowUps.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Nenhuma diligência ou acompanhamento registado ainda para este processo.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {procFollowUps.map((fu) => {
                  const isOverdue = fu.status !== 'Concluído' && Boolean(fu.dueDate) && fu.dueDate < today;
                  const nextStatus: FollowUpStatus =
                    fu.status === 'Pendente'
                      ? 'Em Andamento'
                      : fu.status === 'Em Andamento'
                      ? 'Concluído'
                      : 'Pendente';
                  return (
                    <div
                      key={fu.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{fu.title}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                            {fu.entryType}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              fu.status === 'Concluído'
                                ? 'bg-emerald-50 text-emerald-700'
                                : fu.status === 'Em Andamento'
                                ? 'bg-blue-50 text-blue-800'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {fu.status}
                          </span>
                        </div>
                        {fu.notes && (
                          <p className="text-slate-600 mt-0.5 line-clamp-2">{fu.notes}</p>
                        )}
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Responsável: {fu.assignedToName}
                          {fu.dueDate && (
                            <span
                              className={`ml-2 font-mono ${
                                isOverdue ? 'text-rose-700 font-bold' : ''
                              }`}
                            >
                              · Prazo: {formatDatePt(fu.dueDate)}
                              {isOverdue ? ' (Em atraso)' : ''}
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onQuickToggleFollowUpStatus(fu, nextStatus)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Marcar {nextStatus}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  // Warning Tracking Modal
  const w = target.item;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Acompanhamento de Advertência — ${w.code}`}
      subtitle={`${w.employeeName} (${w.employeeMec}) · ${w.employeeDepartment || '—'}`}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div>
            {isAdmin && w.status !== 'Arquivada' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReassignWarning(w);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <UserCheck className="w-3.5 h-3.5 text-blue-900" />
                Alterar / Atribuir Instrutor
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullWarning(w.id);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              Abrir Advertência Completa
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Fechar
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-blue-900" />
              Instrutor / Responsável
            </p>
            <p className="text-sm font-bold text-slate-900 mt-1">
              {w.assignedToName || w.issuerName || 'Não atribuído'}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {w.assignedToEmail || w.issuerEmail || '—'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-blue-900" />
              Estado &amp; Gravidade
            </p>
            <p className="text-sm font-bold text-slate-900 mt-1">
              {tEnum(language, 'warningStatus', w.status)}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Gravidade: <strong>{tEnum(language, 'warningSeverity', w.severity)}</strong>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-700" />
              Datas
            </p>
            <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-700">
              <li>Infracção: {w.infractionDate ? formatDatePt(w.infractionDate) : '—'}</li>
              <li>Emissão: {w.issuedDate ? formatDatePt(w.issuedDate) : '—'}</li>
            </ul>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 p-4 space-y-2">
          <p className="font-bold text-slate-900">Tipologia: {w.templateType}</p>
          {w.legalBasis && (
            <p className="text-slate-600">
              <strong>Enquadramento Legal:</strong> {w.legalBasis}
            </p>
          )}
          {w.infractionSummary && (
            <p className="text-slate-800 whitespace-pre-wrap leading-relaxed pt-1">
              {w.infractionSummary}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
};
