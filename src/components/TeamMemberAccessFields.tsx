import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { CLIENT_MENU_CATALOG, CLIENT_MENU_IDS, type ClientMenuId } from '../types';
import { generateProvisionalTeamPassword, TEAM_MENU_PRESETS } from '../utils/teamAccess';
import { ConfirmActionModal } from './ConfirmActionModal';

interface TeamMemberAccessFieldsProps {
  allowedMenus: ClientMenuId[];
  onChangeAllowedMenus: (next: ClientMenuId[]) => void;
  provisionalPassword: string;
  onChangeProvisionalPassword: (next: string) => void;
  requirePasswordChange: boolean;
  onChangeRequirePasswordChange: (next: boolean) => void;
  clearExistingPassword?: boolean;
  onChangeClearExistingPassword?: (next: boolean) => void;
  isEditing: boolean;
  hasExistingProvisionalHash?: boolean;
  existingMustChangePassword?: boolean;
  existingProvisionalSetAt?: string;
  existingPasswordChangedAt?: string;
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('pt-AO', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export const TeamMemberAccessFields: React.FC<TeamMemberAccessFieldsProps> = ({
  allowedMenus,
  onChangeAllowedMenus,
  provisionalPassword,
  onChangeProvisionalPassword,
  requirePasswordChange,
  onChangeRequirePasswordChange,
  clearExistingPassword = false,
  onChangeClearExistingPassword,
  isEditing,
  hasExistingProvisionalHash = false,
  existingMustChangePassword = false,
  existingProvisionalSetAt,
  existingPasswordChangedAt,
}) => {
  const [showPass, setShowPass] = useState(true);
  const [copied, setCopied] = useState(false);
  const [confirmClearExistingPass, setConfirmClearExistingPass] = useState(false);

  const toggleMenu = (id: ClientMenuId) => {
    if (allowedMenus.includes(id)) {
      onChangeAllowedMenus(allowedMenus.filter((m) => m !== id));
    } else {
      onChangeAllowedMenus([...allowedMenus, id]);
    }
  };

  const handleGeneratePassword = () => {
    const generated = generateProvisionalTeamPassword();
    onChangeProvisionalPassword(generated);
    onChangeRequirePasswordChange(true);
    if (onChangeClearExistingPassword) onChangeClearExistingPassword(false);
    setShowPass(true);
    setCopied(false);
  };

  const handleCopyPassword = async () => {
    if (!provisionalPassword.trim()) return;
    try {
      await navigator.clipboard.writeText(provisionalPassword.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const allSelected = CLIENT_MENU_IDS.every((id) => allowedMenus.includes(id));

  return (
    <div className="space-y-4 pt-2 border-t border-slate-200">
      {/* 1. Menus Permitidos */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <LayoutGrid className="w-4 h-4 text-blue-900 shrink-0" />
            <span className="text-xs font-semibold text-slate-800">
              Menus com Acesso Permitido ({allowedMenus.length}/{CLIENT_MENU_IDS.length})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {TEAM_MENU_PRESETS.map((preset) => {
              const isMatch =
                preset.menus.length === allowedMenus.length &&
                preset.menus.every((id) => allowedMenus.includes(id));
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeAllowedMenus([...preset.menus])}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                    isMatch
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onChangeAllowedMenus(allSelected ? ['inicio'] : [...CLIENT_MENU_IDS])}
              className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
            >
              {allSelected ? 'Mínimo' : 'Marcar Todos'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
          {CLIENT_MENU_CATALOG.map((menu) => {
            const checked = allowedMenus.includes(menu.id);
            return (
              <label
                key={menu.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                  checked
                    ? 'bg-blue-50/60 border-blue-200 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleMenu(menu.id)}
                  className="mt-0.5 rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold leading-tight">{menu.label}</p>
                  <p className="text-[11px] text-slate-500 leading-snug mt-0.5 line-clamp-2">
                    {menu.description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
        {allowedMenus.length === 0 && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
            Seleccione pelo menos 1 menu para o instrutor poder aceder à plataforma.
          </p>
        )}
      </div>

      {/* 2. Senha Provisória para o Primeiro Login */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-blue-900 shrink-0" />
            <span className="text-xs font-semibold text-slate-800">
              {isEditing
                ? 'Senha Provisória para Primeiro Login (Redefinir / Editar)'
                : 'Senha Provisória para o Primeiro Login'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleGeneratePassword}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Gerar Senha
            </button>
            {provisionalPassword.trim().length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyPassword()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    Copiada
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copiar
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Current password status badge when editing */}
        {isEditing && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {clearExistingPassword ? (
              <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                A exigência de senha provisória será removida ao guardar.
              </span>
            ) : existingMustChangePassword && hasExistingProvisionalHash ? (
              <span className="inline-flex items-center gap-1.5 text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-medium">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Senha provisória activa · Aguarda primeiro login
                {existingProvisionalSetAt ? ` (${formatShortDate(existingProvisionalSetAt)})` : ''}
              </span>
            ) : existingPasswordChangedAt ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Primeiro acesso concluído em {formatShortDate(existingPasswordChangedAt)}
              </span>
            ) : (
              <span className="text-slate-500">
                Sem senha provisória definida. Preencha abaixo se pretender definir uma nova.
              </span>
            )}

            {existingMustChangePassword &&
              hasExistingProvisionalHash &&
              !provisionalPassword.trim() &&
              onChangeClearExistingPassword && (
                <button
                  type="button"
                  onClick={() => {
                    if (clearExistingPassword) {
                      onChangeClearExistingPassword(false);
                    } else {
                      setConfirmClearExistingPass(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-red-700"
                >
                  <Trash2 className="w-3 h-3" />
                  {clearExistingPassword ? 'Manter senha actual' : 'Dispensar senha provisória'}
                </button>
              )}
          </div>
        )}

        <div className="relative">
          <input
            type={showPass ? 'text' : 'password'}
            value={provisionalPassword}
            onChange={(e) => {
              const val = e.target.value;
              onChangeProvisionalPassword(val);
              if (val.trim().length > 0) {
                onChangeRequirePasswordChange(true);
                if (onChangeClearExistingPassword) onChangeClearExistingPassword(false);
              }
            }}
            minLength={provisionalPassword.trim() ? 6 : undefined}
            maxLength={64}
            autoComplete="new-password"
            placeholder={
              isEditing
                ? 'Deixe em branco para manter a configuração actual ou digite nova senha (mín. 6 caracteres)'
                : 'Ex.: LX4K-8M2P-Q9 (mín. 6 caracteres) ou clique em Gerar Senha'
            }
            className="w-full pl-3 pr-10 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
          />
          <button
            type="button"
            onClick={() => setShowPass((v) => !v)}
            aria-label={showPass ? 'Ocultar senha provisória' : 'Mostrar senha provisória'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
          >
            {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={requirePasswordChange}
            disabled={!provisionalPassword.trim() && !(isEditing && hasExistingProvisionalHash && !clearExistingPassword)}
            onChange={(e) => onChangeRequirePasswordChange(e.target.checked)}
            className="rounded border-slate-300 text-blue-900 focus:ring-blue-900 disabled:opacity-50"
          />
          Exigir validação da senha provisória e criação de nova senha pessoal no primeiro login
        </label>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          A senha provisória é armazenada apenas sob encriptação PBKDF2-SHA256. Guarde ou copie a
          senha antes de fechar, ou envie-a automaticamente no e-mail de convite.
        </p>
      </div>

      <ConfirmActionModal
        open={confirmClearExistingPass}
        title="Dispensar Senha Provisória"
        message="Tem a certeza de que pretende dispensar a senha provisória actual deste membro da equipa?"
        confirmLabel="Confirmar"
        onCancel={() => setConfirmClearExistingPass(false)}
        onConfirm={() => {
          onChangeClearExistingPassword?.(true);
          setConfirmClearExistingPass(false);
        }}
      />
    </div>
  );
};
