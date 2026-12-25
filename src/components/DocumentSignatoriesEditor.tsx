import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Plus,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useSignatories } from '../hooks/SignatoriesContext';
import type { CompanySettings, DocumentSignatureEntry } from '../types';
import { resolveDistinctSignerLines } from '../utils/documentSignatureSanitizer';
import { compressImageToDataUrl } from '../utils/lgtData';
import { ConfirmActionModal } from './ConfirmActionModal';

export interface PrimarySignerSelection {
  key: string; // 'default' | 'company' | `sig:${id}` | `member:${id}` | 'custom'
  name: string;
  role: string;
  signatureDataUrl?: string;
  isInstructorSigned?: boolean;
}

interface DocumentSignatoriesEditorProps {
  company: CompanySettings;
  defaultPrimaryLabel: string;
  defaultPrimaryName: string;
  defaultPrimaryRole: string;
  primaryKey: string;
  onChangePrimaryKey: (key: string) => void;
  additionalSignatories: DocumentSignatureEntry[];
  onChangeAdditionalSignatories: (next: DocumentSignatureEntry[]) => void;
  includeSignature?: boolean;
  onChangeIncludeSignature?: (include: boolean) => void;
  includeStamp?: boolean;
  onChangeIncludeStamp?: (include: boolean) => void;
  blankSignatureSpace?: boolean;
  onChangeBlankSignatureSpace?: (blank: boolean) => void;
  onClose?: () => void;
}

export function DocumentSignatoriesEditor({
  company,
  defaultPrimaryLabel,
  defaultPrimaryName,
  defaultPrimaryRole,
  primaryKey,
  onChangePrimaryKey,
  additionalSignatories,
  onChangeAdditionalSignatories,
  includeSignature,
  onChangeIncludeSignature,
  includeStamp = true,
  onChangeIncludeStamp,
  blankSignatureSpace,
  onChangeBlankSignatureSpace,
  onClose,
}: DocumentSignatoriesEditorProps) {
  const { activeSignatories, teamMembers, saveSignatory, workspaceOwnerId } = useSignatories();
  const effectiveIncludeSignature =
    includeSignature !== undefined ? includeSignature : !blankSignatureSpace;
  const handleSetIncludeSignature = (next: boolean) => {
    onChangeIncludeSignature?.(next);
    onChangeBlankSignatureSpace?.(!next);
  };

  const [quickPickKey, setQuickPickKey] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newHeaderLabel, setNewHeaderLabel] = useState('');
  const [newSigUrl, setNewSigUrl] = useState('');
  const [newIncludeDateLine, setNewIncludeDateLine] = useState(false);
  const [saveToCompanyList, setSaveToCompanyList] = useState(true);
  const [savingNew, setSavingNew] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [confirmRemoveSigPreview, setConfirmRemoveSigPreview] = useState(false);
  const [removeAdditionalTarget, setRemoveAdditionalTarget] = useState<{
    index: number;
    name: string;
  } | null>(null);

  const activeMembers = useMemo(
    () => teamMembers.filter((m) => m.active !== false),
    [teamMembers]
  );

  // Build available quick-add candidates (saved signatories + active team members + legal rep)
  const quickCandidates = useMemo(() => {
    const list: Array<{ key: string; label: string; entry: DocumentSignatureEntry }> = [];
    for (const s of activeSignatories) {
      const distinct = resolveDistinctSignerLines(s.name, s.role);
      list.push({
        key: `sig:${s.id}`,
        label: `${distinct.primaryLine}${distinct.secondaryLine ? ` — ${distinct.secondaryLine}` : ''}${s.department ? ` (${s.department})` : ''}`,
        entry: {
          id: s.id,
          name: s.name,
          role: s.role,
          headerLabel: s.department || 'Signatário',
          signatureDataUrl: s.signatureDataUrl || undefined,
          includeDateLine: false,
        },
      });
    }
    for (const m of activeMembers) {
      const memberRole = m.title || (m.role === 'admin' ? 'Administrador' : 'Instrutor / RH');
      const distinct = resolveDistinctSignerLines(m.name, memberRole);
      list.push({
        key: `member:${m.id}`,
        label: `${distinct.primaryLine}${distinct.secondaryLine ? ` — ${distinct.secondaryLine}` : ''}`,
        entry: {
          id: `member:${m.id}`,
          name: m.name,
          role: memberRole,
          headerLabel: m.department || 'Signatário',
          signatureDataUrl: m.signatureDataUrl || undefined,
          includeDateLine: false,
        },
      });
    }
    if (company.legalRepresentative) {
      const compRep = resolveDistinctSignerLines(
        company.legalRepresentative,
        company.legalRepresentativeRole || 'Representante Legal'
      );
      list.push({
        key: 'company',
        label: `${compRep.primaryLine}${compRep.secondaryLine ? ` — ${compRep.secondaryLine}` : ''} (Empresa)`,
        entry: {
          id: 'company',
          name: company.legalRepresentative,
          role: company.legalRepresentativeRole || 'Representante Legal',
          headerLabel: 'Pela Administração / Direcção',
          signatureDataUrl: company.signatureDataUrl || undefined,
          includeDateLine: false,
        },
      });
    }
    return list;
  }, [activeSignatories, activeMembers, company]);

  const handleQuickAdd = () => {
    if (!quickPickKey) return;
    const found = quickCandidates.find((c) => c.key === quickPickKey);
    if (!found) return;
    const duplicate = additionalSignatories.some(
      (item) =>
        item.name.trim().toLowerCase() === found.entry.name.trim().toLowerCase() &&
        item.role.trim().toLowerCase() === found.entry.role.trim().toLowerCase()
    );
    if (duplicate) {
      setFormError('Este signatário já foi adicionado a este documento.');
      return;
    }
    setFormError(null);
    onChangeAdditionalSignatories([
      ...additionalSignatories,
      { ...found.entry, id: `${found.key}-${Date.now()}` },
    ]);
    setQuickPickKey('');
  };

  const handleUploadNewSignature = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 360, 140);
      setNewSigUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Formato de imagem inválido.');
    }
  };

  const handleAddInlineSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanRole = newRole.trim();
    if (!cleanName || !cleanRole) {
      setFormError('Indique o nome completo e o cargo/função do signatário.');
      return;
    }

    setSavingNew(true);
    setFormError(null);
    setFormNotice(null);

    try {
      let persistedId: string | undefined;
      if (saveToCompanyList && workspaceOwnerId) {
        const saved = await saveSignatory({
          name: cleanName,
          role: cleanRole,
          department: newHeaderLabel.trim(),
          signatureDataUrl: newSigUrl,
          isDefault: false,
          active: true,
        });
        persistedId = saved.id;
        setFormNotice(`«${cleanName}» guardado na lista de signatários da empresa e adicionado ao documento.`);
      }

      const nextEntry: DocumentSignatureEntry = {
        id: persistedId || `custom-${Date.now()}`,
        name: cleanName,
        role: cleanRole,
        headerLabel: newHeaderLabel.trim() || 'Signatário',
        signatureDataUrl: newSigUrl || undefined,
        includeDateLine: newIncludeDateLine,
      };
      onChangeAdditionalSignatories([...additionalSignatories, nextEntry]);

      setNewName('');
      setNewRole('');
      setNewHeaderLabel('');
      setNewSigUrl('');
      setNewIncludeDateLine(false);
      setShowNewForm(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível adicionar o signatário.'
      );
    } finally {
      setSavingNew(false);
    }
  };

  const handleRemoveAdditional = (index: number) => {
    onChangeAdditionalSignatories(additionalSignatories.filter((_, i) => i !== index));
  };

  const handleToggleDateLine = (index: number) => {
    onChangeAdditionalSignatories(
      additionalSignatories.map((item, i) =>
        i === index ? { ...item, includeDateLine: !item.includeDateLine } : item
      )
    );
  };

  return (
    <div className="no-print w-full max-w-[210mm] bg-slate-50 border-x border-b border-slate-200 px-5 py-4 space-y-4 text-slate-900">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-blue-900 shrink-0" />
          <div>
            <p className="text-xs font-bold text-slate-900">
              Assinatura, Carimbo e Signatários (Impressão A4, PDF e Word)
            </p>
            <p className="text-[11px] text-slate-500">
              Defina se o documento inclui assinatura digital e carimbo oficial (Sim/Não), altere o
              signatário principal ou adicione co-signatários.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel de signatários"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {formError && (
        <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}
      {formNotice && (
        <div className="p-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{formNotice}</span>
        </div>
      )}

      {/* Signature (Sim/Não) & Corporate Stamp (Sim/Não) + Primary Signatory Picker */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-6">
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            Signatário Principal
          </label>
          <select
            value={primaryKey}
            onChange={(e) => onChangePrimaryKey(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
          >
            {(() => {
              const defDistinct = resolveDistinctSignerLines(defaultPrimaryName, defaultPrimaryRole);
              const compDistinct = resolveDistinctSignerLines(
                company.legalRepresentative || 'Representante Legal',
                company.legalRepresentativeRole || 'Direcção Geral'
              );
              return (
                <>
                  <option value="default">
                    {defaultPrimaryLabel}: {defDistinct.primaryLine}
                    {defDistinct.secondaryLine ? ` (${defDistinct.secondaryLine})` : ''}
                  </option>
                  <option value="company">
                    Representante Legal: {compDistinct.primaryLine}
                    {compDistinct.secondaryLine ? ` — ${compDistinct.secondaryLine}` : ''}
                  </option>
                </>
              );
            })()}
            {activeSignatories.length > 0 && (
              <optgroup label="Signatários Guardados da Empresa">
                {activeSignatories.map((s) => {
                  const distinct = resolveDistinctSignerLines(s.name, s.role);
                  return (
                    <option key={s.id} value={`sig:${s.id}`}>
                      {distinct.primaryLine}
                      {distinct.secondaryLine ? ` — ${distinct.secondaryLine}` : ''}
                    </option>
                  );
                })}
              </optgroup>
            )}
            {activeMembers.length > 0 && (
              <optgroup label="Equipa & Instrutores">
                {activeMembers.map((m) => {
                  const mRole = m.title || (m.role === 'admin' ? 'Administrador' : 'Instrutor');
                  const distinct = resolveDistinctSignerLines(m.name, mRole);
                  return (
                    <option key={m.id} value={`member:${m.id}`}>
                      {distinct.primaryLine}
                      {distinct.secondaryLine ? ` — ${distinct.secondaryLine}` : ''}
                    </option>
                  );
                })}
              </optgroup>
            )}
          </select>
        </div>

        <div className="md:col-span-3">
          <span className="block text-[11px] font-semibold text-slate-700 mb-1">
            Assinatura Digital
          </span>
          <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => handleSetIncludeSignature(true)}
              aria-pressed={effectiveIncludeSignature}
              className={`py-1.5 text-xs font-semibold transition-colors ${
                effectiveIncludeSignature
                  ? 'bg-blue-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Sim
            </button>
            <button
              type="button"
              onClick={() => handleSetIncludeSignature(false)}
              aria-pressed={!effectiveIncludeSignature}
              className={`py-1.5 text-xs font-semibold border-l border-slate-300 transition-colors ${
                !effectiveIncludeSignature
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Não
            </button>
          </div>
        </div>

        <div className="md:col-span-3">
          <span className="block text-[11px] font-semibold text-slate-700 mb-1">
            Carimbo Oficial
          </span>
          <div className="grid grid-cols-2 rounded-lg border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeIncludeStamp?.(true)}
              disabled={!onChangeIncludeStamp}
              aria-pressed={includeStamp}
              className={`py-1.5 text-xs font-semibold transition-colors ${
                includeStamp
                  ? 'bg-blue-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Sim
            </button>
            <button
              type="button"
              onClick={() => onChangeIncludeStamp?.(false)}
              disabled={!onChangeIncludeStamp}
              aria-pressed={!includeStamp}
              className={`py-1.5 text-xs font-semibold border-l border-slate-300 transition-colors ${
                !includeStamp
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Não
            </button>
          </div>
        </div>
      </div>

      {/* Additional Signatories / Co-Signatories */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-slate-700">
            Signatários Adicionais / Co-Signatários ({additionalSignatories.length})
          </p>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowNewForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {showNewForm ? 'Cancelar Novo' : 'Criar Novo Signatário'}
          </button>
        </div>

        {/* Quick pick from saved signatories / team */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            value={quickPickKey}
            onChange={(e) => setQuickPickKey(e.target.value)}
            className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
          >
            <option value="">Seleccionar signatário guardado ou membro da equipa...</option>
            {quickCandidates.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!quickPickKey}
            onClick={handleQuickAdd}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar ao Documento
          </button>
        </div>

        {/* Inline New Signatory Creator */}
        {showNewForm && (
          <form
            onSubmit={handleAddInlineSignatory}
            className="p-3.5 bg-white border border-blue-200 rounded-xl space-y-3"
          >
            <p className="text-xs font-semibold text-blue-950">Novo Signatário</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex.: Eng. Carlos Alberto"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Cargo / Função *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Ex.: Director Financeiro"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Rótulo / Cabeçalho (opcional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={newHeaderLabel}
                  onChange={(e) => setNewHeaderLabel(e.target.value)}
                  placeholder="Ex.: Visto / Aprovação"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer">
                  <Upload className="w-3 h-3" />
                  {newSigUrl ? 'Alterar rubrica (PNG)' : 'Carregar rubrica (opcional)'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleUploadNewSignature}
                  />
                </label>
                {newSigUrl && (
                  <div className="inline-flex items-center gap-1.5">
                    <img
                      src={newSigUrl}
                      alt="Pré-visualização assinatura"
                      className="h-6 max-w-[70px] object-contain border border-slate-200 rounded bg-white px-1"
                    />
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveSigPreview(true)}
                      className="text-[11px] text-red-700 hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newIncludeDateLine}
                    onChange={(e) => setNewIncludeDateLine(e.target.checked)}
                    className="rounded border-slate-300 text-blue-900"
                  />
                  Linha de data
                </label>
                {workspaceOwnerId && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveToCompanyList}
                      onChange={(e) => setSaveToCompanyList(e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Guardar na lista da empresa
                  </label>
                )}
                <button
                  type="submit"
                  disabled={savingNew}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {savingNew ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  Adicionar
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Active Additional Signatories List */}
        {additionalSignatories.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {additionalSignatories.map((sig, idx) => {
              const distinct = resolveDistinctSignerLines(sig.name, sig.role);
              const subtitle = [distinct.secondaryLine, sig.headerLabel].filter(Boolean).join(' · ');
              return (
              <div
                key={sig.id || `${sig.name}-${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{distinct.primaryLine}</p>
                  {subtitle && (
                    <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label
                    title="Mostrar linha de data de assinatura"
                    className="inline-flex items-center gap-1 text-[10px] text-slate-500 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(sig.includeDateLine)}
                      onChange={() => handleToggleDateLine(idx)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Data
                  </label>
                  <button
                    type="button"
                    onClick={() => setRemoveAdditionalTarget({ index: idx, name: sig.name })}
                    title="Remover signatário deste documento"
                    className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
            })}
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={confirmRemoveSigPreview}
        title="Remover Rubrica Carregada"
        message="Tem a certeza de que pretende remover a imagem de rubrica carregada?"
        confirmLabel="Confirmar"
        onCancel={() => setConfirmRemoveSigPreview(false)}
        onConfirm={() => {
          setNewSigUrl('');
          setConfirmRemoveSigPreview(false);
        }}
      />

      <ConfirmActionModal
        open={Boolean(removeAdditionalTarget)}
        title="Remover Signatário"
        message={
          removeAdditionalTarget
            ? `Tem a certeza de que pretende remover o signatário «${removeAdditionalTarget.name}» deste documento?`
            : ''
        }
        confirmLabel="Confirmar"
        onCancel={() => setRemoveAdditionalTarget(null)}
        onConfirm={() => {
          if (removeAdditionalTarget) {
            handleRemoveAdditional(removeAdditionalTarget.index);
          }
          setRemoveAdditionalTarget(null);
        }}
      />
    </div>
  );
}
