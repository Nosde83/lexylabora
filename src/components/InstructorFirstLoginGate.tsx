import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import {
  applyNewPersonalPassword,
  db,
  OperationType,
  reportFirestoreError,
} from '../firebase';
import { CLIENT_MENU_CATALOG, type TeamMember } from '../types';
import { verifyTeamMemberProvisionalPassword } from '../utils/teamAccess';

interface InstructorFirstLoginGateProps {
  user: User;
  member: TeamMember;
  companyName: string;
  onCompleted: () => void;
  onSwitchToOwnWorkspace?: () => void;
  onSignOut: () => void;
}

export const InstructorFirstLoginGate: React.FC<InstructorFirstLoginGateProps> = ({
  user,
  member,
  companyName,
  onCompleted,
  onSwitchToOwnWorkspace,
  onSignOut,
}) => {
  const [provisionalPassword, setProvisionalPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showProvisional, setShowProvisional] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);

  const grantedMenuLabels = (
    Array.isArray(member.allowedMenus) && member.allowedMenus.length > 0
      ? CLIENT_MENU_CATALOG.filter((m) => member.allowedMenus!.includes(m.id))
      : CLIENT_MENU_CATALOG
  ).map((m) => m.label);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (failedAttempts >= 6) {
      setError(
        'Demasiadas tentativas incorrectas nesta sessão. Confirme a senha provisória com o Administrador ou termine sessão e tente novamente.'
      );
      return;
    }

    const provClean = provisionalPassword.trim();
    if (provClean.length < 6) {
      setError('Introduza a senha provisória fornecida pelo Administrador da empresa.');
      return;
    }

    if (newPassword.length < 6) {
      setError('A nova senha pessoal deve ter pelo menos 6 caracteres.');
      return;
    }

    if (newPassword === provClean) {
      setError('A nova senha pessoal deve ser diferente da senha provisória.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não coincide.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await verifyTeamMemberProvisionalPassword(
        member.ownerId,
        member.email,
        provClean,
        member.provisionalPasswordHash || ''
      );

      if (!ok) {
        setFailedAttempts((n) => n + 1);
        setError(
          'Senha provisória incorrecta. Verifique maiúsculas/minúsculas ou solicite uma nova senha ao Administrador.'
        );
        return;
      }

      // Apply personal password to Firebase Auth when supported (Email/Password or linking)
      await applyNewPersonalPassword(user, newPassword);

      const nowIso = new Date().toISOString();
      const updatePayload: Record<string, unknown> = {
        mustChangePasswordOnFirstLogin: false,
        provisionalPasswordHash: '',
        passwordChangedAt: nowIso,
        inviteStatus: 'Aceite',
        updatedAt: serverTimestamp(),
      };
      if (!member.inviteAcceptedAt) {
        updatePayload.inviteAcceptedAt = nowIso;
      }

      await updateDoc(doc(db, 'teamMembers', member.id), updatePayload);
      onCompleted();
    } catch (err) {
      setError(
        reportFirestoreError(err, OperationType.UPDATE, `teamMembers/${member.id}`)
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-start justify-center pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xs p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-900 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 leading-snug">
              Activação de Primeiro Acesso — Instrutor
            </h1>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Valide a <strong>senha provisória</strong> fornecida por{' '}
              <strong>{companyName || 'a sua organização'}</strong> e defina a sua nova senha
              pessoal para entrar na plataforma.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900">{member.name}</p>
              <p className="font-mono text-slate-500">{member.email}</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 border border-blue-200 font-semibold text-[11px]">
              {member.role === 'admin' ? 'Administrador' : 'Instrutor'}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200/80">
            <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1 mb-1">
              <LayoutGrid className="w-3.5 h-3.5 text-slate-400" />
              Menus autorizados ({grantedMenuLabels.length}):
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {grantedMenuLabels.join(' · ')}
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha Provisória (fornecida pelo Administrador) *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showProvisional ? 'text' : 'password'}
                required
                autoComplete="one-time-code"
                value={provisionalPassword}
                onChange={(e) => setProvisionalPassword(e.target.value)}
                placeholder="Introduza a senha provisória"
                className="w-full pl-9 pr-10 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
              <button
                type="button"
                onClick={() => setShowProvisional((v) => !v)}
                aria-label={showProvisional ? 'Ocultar senha provisória' : 'Mostrar senha provisória'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showProvisional ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nova Senha Pessoal *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full pl-9 pr-10 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Ocultar nova senha' : 'Mostrar nova senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirmar Nova Senha *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full pl-9 pr-10 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg shadow-sm transition-colors disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {submitting ? 'A validar e activar acesso...' : 'Confirmar e Entrar na Plataforma'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          {onSwitchToOwnWorkspace && (
            <button
              type="button"
              onClick={onSwitchToOwnWorkspace}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-900 hover:underline"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Ir para o meu ambiente pessoal
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 ml-auto"
          >
            <LogOut className="w-3.5 h-3.5" />
            Terminar sessão
          </button>
        </div>
      </div>
    </div>
  );
};
