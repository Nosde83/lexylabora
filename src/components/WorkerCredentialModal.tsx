import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleWorkspace,
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  useGoogleWorkspaceConnected,
} from '../firebase';
import type { CompanySettings, Employee, WorkerPortalProfile } from '../types';
import { exportDocumentToPdf } from '../utils/documentExport';
import {
  isCustomSmtpActive,
  sendCompanyEmail,
  useActiveClientEmailWorkspace,
} from '../utils/clientEmailConfig';
import { I18N } from '../utils/i18n';
import { isStandalonePwa } from '../utils/pwaIsolation';
import { buildWorkerPortalUrl, buildWorkerResetPortalUrl, normalizeWorkerMec } from '../utils/workerCrypto';
import { provisionWorkerCredential, toggleWorkerPortalActive } from '../utils/workerPortalService';
import { Modal } from './Modal';

export function buildWorkerCredentialEmailContent(params: {
  employeeName: string;
  companyName: string;
  officialPortalUrl: string;
  mecNumber: string;
  plainPassword?: string;
}): { subject: string; bodyText: string } {
  const { employeeName, companyName, officialPortalUrl, mecNumber, plainPassword } = params;
  const hasPassword = Boolean(plainPassword && plainPassword.trim().length > 0);

  const subject = hasPassword
    ? `[${companyName}] Credenciais de Acesso ao Portal do Trabalhador — MEC ${mecNumber}`
    : `[${companyName}] Acesso ao Portal do Trabalhador — MEC ${mecNumber}`;

  const accessLines = hasPassword
    ? [
        '**Dados de Acesso:**',
        `- **Link Directo de Redefinição de Senha:** ${officialPortalUrl}`,
        `- **N.º Mecanográfico (MEC):** ${mecNumber}`,
        `- **Senha Provisória:** ${plainPassword!.trim()}`,
        '',
        'Ao aceder ao link acima e introduzir o seu N.º MEC com a senha provisória, será reencaminhado automaticamente para a página de **Redefinir Senha** (**Nova senha** e **Confirmar nova senha**).',
      ]
    : [
        '**Dados de Acesso:**',
        `- **Link do Portal:** ${officialPortalUrl}`,
        `- **N.º Mecanográfico (MEC):** ${mecNumber}`,
        '- **Senha de Acesso:** Utilize a sua senha já definida (caso não se recorde, solicite aos Recursos Humanos a redefinição da senha).',
      ];

  const bodyText = [
    `Caro(a) ${employeeName},`,
    '',
    `A entidade empregadora **${companyName}** disponibilizou o seu acesso pessoal ao **Portal do Trabalhador Lexylabora**.`,
    '',
    'Através deste portal poderá consultar a **Vitrina** de comunicados, acompanhar **Actividades** da empresa, efectuar **Solicitações** aos Recursos Humanos (recibos, declarações e guias de férias), enviar **Sugestões e Reclamações**, carregar os seus **Documentos Pessoais** e manter os seus dados actualizados.',
    '',
    ...accessLines,
    '',
    'Com os melhores cumprimentos,',
    `Direcção de Recursos Humanos — ${companyName}`,
  ].join('\n');

  return { subject, bodyText };
}

interface WorkerCredentialModalProps {
  open: boolean;
  onClose: () => void;
  workspaceOwnerId: string;
  company: CompanySettings | null;
  employee: Employee | null;
  portal: WorkerPortalProfile | null;
  initialPlainPassword?: string;
  platformDomain?: string;
  onPortalUpdated?: (portal: WorkerPortalProfile) => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

export function WorkerCredentialModal({
  open,
  onClose,
  workspaceOwnerId,
  company,
  employee,
  portal,
  initialPlainPassword = '',
  platformDomain,
  onPortalUpdated,
  onNotifyToast,
}: WorkerCredentialModalProps) {
  const [localPortal, setLocalPortal] = useState<WorkerPortalProfile | null>(portal);
  const [plainPassword, setPlainPassword] = useState<string>(initialPlainPassword);
  const [customPassword, setCustomPassword] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [busy, setBusy] = useState<'provision' | 'toggle' | 'email' | 'connect' | 'print' | 'copy' | null>(
    null
  );
  const [error, setError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const emailWorkspace = useActiveClientEmailWorkspace();
  const smtpActive = isCustomSmtpActive(emailWorkspace);
  const hasGmailToken = useGoogleWorkspaceConnected();
  const [confirmEmailOpen, setConfirmEmailOpen] = useState(false);
  const [sendMode, setSendMode] = useState<'reset_and_send' | 'link_only'>('reset_and_send');
  const lastModalSessionRef = useRef<string>('');

  const officialPortalUrl = buildWorkerPortalUrl(platformDomain);

  // Sync latest portal profile without wiping plainPassword generated during this modal session
  useEffect(() => {
    if (!open) return;
    setLocalPortal(portal);
  }, [open, portal]);

  // Reset modal transient form state only when opening or switching to another employee
  useEffect(() => {
    if (!open) {
      lastModalSessionRef.current = '';
      return;
    }
    const sessionKey = `${employee?.id || ''}`;
    if (lastModalSessionRef.current === sessionKey) {
      if (initialPlainPassword) {
        setPlainPassword(initialPlainPassword);
      }
      return;
    }
    lastModalSessionRef.current = sessionKey;
    setLocalPortal(portal);
    setPlainPassword(initialPlainPassword || '');
    setCustomPassword('');
    setShowCustomInput(false);
    setError('');
    setEmailSuccess('');
    setConfirmEmailOpen(false);
    setSendMode('reset_and_send');
    setEmailInput(employee?.email || portal?.email || '');
  }, [open, employee?.id, employee?.email, portal, initialPlainPassword]);

  if (!employee) return null;

  const normMec = normalizeWorkerMec(employee.mecNumber);
  const companyName = company?.companyName || 'Lexylabora';
  const resetPortalUrl = buildWorkerResetPortalUrl(platformDomain, normMec);
  const isResetAccessLinkActive = Boolean(plainPassword || localPortal?.mustChangePassword);
  const deliveryPortalUrl = isResetAccessLinkActive ? resetPortalUrl : officialPortalUrl;

  const copyToClipboard = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setError('Não foi possível copiar automaticamente. Seleccione e copie o texto manualmente.');
    }
  };

  const handleProvisionOrReset = async () => {
    setError('');
    setEmailSuccess('');
    setBusy('provision');
    try {
      const res = await provisionWorkerCredential({
        ownerId: workspaceOwnerId,
        company,
        employee,
        existingPortal: localPortal,
        customPassword: showCustomInput ? customPassword : undefined,
      });
      setLocalPortal(res.portal);
      setPlainPassword(res.plainPassword);
      setCustomPassword('');
      setShowCustomInput(false);
      onPortalUpdated?.(res.portal);
      onNotifyToast?.({
        title: res.isReset ? 'Senha redefinida' : 'Credencial criada',
        body: `Acesso ao Portal do Trabalhador pronto para ${employee.fullName} (${res.portal.mecNumber}).`,
        tone: 'success',
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível gerar a credencial do trabalhador.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleToggleActive = async () => {
    if (!localPortal) return;
    setError('');
    setBusy('toggle');
    try {
      const nextActive = !localPortal.active;
      await toggleWorkerPortalActive(localPortal, nextActive);
      const updated = { ...localPortal, active: nextActive };
      setLocalPortal(updated);
      onPortalUpdated?.(updated);
      onNotifyToast?.({
        title: nextActive ? 'Acesso reactivado' : 'Acesso suspenso',
        body: nextActive
          ? `${employee.fullName} já pode aceder novamente ao Portal do Trabalhador.`
          : `O acesso de ${employee.fullName} ao Portal do Trabalhador foi suspenso.`,
        tone: nextActive ? 'success' : 'warning',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao actualizar estado do acesso.');
    } finally {
      setBusy(null);
    }
  };

  const handleConnectGmail = async () => {
    setError('');
    setBusy('connect');
    try {
      const authRes = await authorizeGoogleWorkspace(auth.currentUser?.email || undefined);
      if (!authRes.accessToken) {
        setError('Não foi possível obter autorização de envio do Gmail. Tente novamente.');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha ao ligar conta Google para envio via Gmail.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnectGmail = () => {
    disconnectGoogleWorkspace();
    setError('');
    onNotifyToast?.({
      title: 'Gmail desconectado',
      body: 'A autorização de envio pelo Gmail foi removida neste navegador.',
      tone: 'info',
    });
  };

  const handleRequestSendByEmail = () => {
    const targetEmail = emailInput.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setError('Indique um endereço de e-mail válido para enviar as credenciais ao trabalhador.');
      return;
    }
    setError('');
    setEmailSuccess('');
    setConfirmEmailOpen(true);
  };

  const handleConfirmSendByEmail = async () => {
    const targetEmail = emailInput.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setError('Indique um endereço de e-mail válido para enviar as credenciais ao trabalhador.');
      setConfirmEmailOpen(false);
      return;
    }

    setError('');
    setEmailSuccess('');
    setBusy('email');
    try {
      // 1. Ensure Gmail OAuth token BEFORE any password reset only when Gmail channel is active
      if (!smtpActive) {
        const token = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
        if (!token) {
          throw new Error('Autorize a ligação ao Gmail com a sua conta Google para enviar o e-mail.');
        }
      }

      // 2. Determine password to include (auto-reset if encrypted and user selected reset_and_send)
      let passwordToSend = plainPassword;
      let didResetPassword = false;
      if (!passwordToSend && sendMode === 'reset_and_send') {
        const resetRes = await provisionWorkerCredential({
          ownerId: workspaceOwnerId,
          company,
          employee,
          existingPortal: localPortal,
        });
        setLocalPortal(resetRes.portal);
        setPlainPassword(resetRes.plainPassword);
        passwordToSend = resetRes.plainPassword;
        didResetPassword = true;
        onPortalUpdated?.(resetRes.portal);
      }

      const urlToSend =
        passwordToSend || didResetPassword || localPortal?.mustChangePassword
          ? resetPortalUrl
          : officialPortalUrl;

      const { subject, bodyText } = buildWorkerCredentialEmailContent({
        employeeName: employee.fullName,
        companyName,
        officialPortalUrl: urlToSend,
        mecNumber: normMec,
        plainPassword: passwordToSend || undefined,
      });

      const ctaButtons = [
        {
          label:
            passwordToSend || didResetPassword || localPortal?.mustChangePassword
              ? 'Aceder e Redefinir Senha'
              : 'Aceder ao Portal do Trabalhador',
          url: urlToSend,
          variant: 'primary' as const,
        },
      ];

      // 3. Send via configured company email channel (Custom SMTP or Gmail OAuth)
      const sendRes = await sendCompanyEmail({
        to: [targetEmail],
        subject,
        bodyText,
        companyName,
        ctaButtons,
        autoAuthorizeGmail: true,
      });
      const sentVia = sendRes.channel === 'custom_smtp' ? sendRes.senderLabel : 'Gmail';

      setConfirmEmailOpen(false);
      const successMsg = didResetPassword
        ? `Nova senha temporária gerada e credenciais enviadas via ${sentVia} para ${targetEmail}.`
        : passwordToSend
        ? `Credenciais completas enviadas via ${sentVia} para ${targetEmail}.`
        : `Link do portal e N.º MEC enviados via ${sentVia} para ${targetEmail}.`;
      setEmailSuccess(successMsg);

      onNotifyToast?.({
        title: smtpActive ? 'Enviado via SMTP Próprio' : 'Enviado por Gmail',
        body: successMsg,
        tone: 'success',
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha ao enviar credenciais por e-mail.'
      );
    } finally {
      setBusy(null);
    }
  };

  const handlePrintCredentialSlip = async () => {
    setError('');
    setBusy('print');
    try {
      let provisionalPass = plainPassword.trim();
      if (!provisionalPass) {
        const resetRes = await provisionWorkerCredential({
          ownerId: workspaceOwnerId,
          company,
          employee,
          existingPortal: localPortal,
        });
        setLocalPortal(resetRes.portal);
        setPlainPassword(resetRes.plainPassword);
        provisionalPass = resetRes.plainPassword;
        onPortalUpdated?.(resetRes.portal);
        onNotifyToast?.({
          title: 'Senha provisória gerada no Cartão PDF',
          body: `Foi emitida uma nova senha provisória para ${employee.fullName} (${normMec}).`,
          tone: 'success',
        });
      }

      const content = [
        'CARTÃO PRESENCIAL DE CREDENCIAIS — PORTAL DO TRABALHADOR',
        '',
        `Entidade Empregadora: ${companyName}${company?.nif ? ` (NIF: ${company.nif})` : ''}`,
        `Trabalhador(a): ${employee.fullName}`,
        `N.º Mecanográfico (MEC): ${normMec}`,
        `Função / Departamento: ${employee.role || '—'} · ${employee.department || '—'}`,
        '',
        '----------------------------------------------------------------------',
        'DADOS DE ACESSO PROVISÓRIO (REDEFINIÇÃO OBRIGATÓRIA DE SENHA)',
        '----------------------------------------------------------------------',
        `Link de Acesso Directo: ${resetPortalUrl}`,
        `Link Geral do Portal: ${officialPortalUrl}`,
        `Utilizador (N.º MEC): ${normMec}`,
        `Senha Provisória: ${provisionalPass}`,
        '----------------------------------------------------------------------',
        '',
        'INSTRUÇÕES DE ACESSO E REDEFINIÇÃO DE SENHA:',
        '1. Abra o navegador no telemóvel ou computador e aceda ao Link de Acesso Directo indicado acima.',
        '2. Introduza o seu N.º Mecanográfico (MEC) e a Senha Provisória indicada neste cartão.',
        '3. Ao validar a senha provisória, o sistema irá reencaminhá-lo automaticamente para a página de Redefinição de Senha (Nova senha e Confirmar nova senha).',
        '4. Defina a sua senha pessoal definitiva e guarde este comprovativo em local seguro.',
        '',
        'Recebido presencialmente em: ____ / ____ / ________',
        'Assinatura do(a) Trabalhador(a): ___________________________________________',
      ].join('\n');

      const fallbackCompany: CompanySettings = company || {
        ownerId: workspaceOwnerId,
        companyName,
        nif: '',
        address: '',
        city: 'Luanda',
        phone: '',
        email: '',
        website: '',
        legalRepresentative: 'Direcção de Recursos Humanos',
        legalRepresentativeRole: '',
        instructorDefault: '',
        logoDataUrl: '',
        signatureDataUrl: '',
        stampDataUrl: '',
        stampText: companyName,
        warningPrefix: 'ADV',
        pdPrefix: 'PD',
        nextWarningNumber: 1,
        nextPdNumber: 1,
        convocationMinDays: 3,
        decisionMaxDays: 30,
        prescriptionDays: 22,
      };

      await exportDocumentToPdf({
        documentTitle: 'CREDENCIAIS DE ACESSO — PORTAL DO TRABALHADOR',
        referenceCode: `PORTAL-${normMec}`,
        issuedDate: new Date().toISOString().slice(0, 10),
        company: fallbackCompany,
        employeeName: employee.fullName,
        employeeMec: normMec,
        content,
        includeWorkerReceipt: true,
        labels: I18N['pt-ao'].document,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar cartão PDF para entrega presencial.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyCredentials = async () => {
    setError('');
    setBusy('copy');
    try {
      let provisionalPass = plainPassword.trim();
      if (!provisionalPass) {
        const resetRes = await provisionWorkerCredential({
          ownerId: workspaceOwnerId,
          company,
          employee,
          existingPortal: localPortal,
        });
        setLocalPortal(resetRes.portal);
        setPlainPassword(resetRes.plainPassword);
        provisionalPass = resetRes.plainPassword;
        onPortalUpdated?.(resetRes.portal);
        onNotifyToast?.({
          title: 'Senha provisória gerada',
          body: `Foi emitida e copiada uma nova senha provisória para ${employee.fullName} (${normMec}).`,
          tone: 'success',
        });
      }

      const textToCopy = [
        `Portal do Trabalhador — ${companyName}`,
        `Link: ${resetPortalUrl}`,
        `Nº MEC: ${normMec}`,
        `Senha Provisória: ${provisionalPass}`,
      ].join('\n');

      await copyToClipboard('all', textToCopy);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar e copiar as credenciais do trabalhador.'
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Credencial do Portal do Trabalhador"
      subtitle={`${employee.fullName} · MEC ${normMec}`}
      size="lg"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {localPortal && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleToggleActive}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  localPortal.active
                    ? 'border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                    : 'border-emerald-200 text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                }`}
              >
                {busy === 'toggle' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : localPortal.active ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <Unlock className="w-3.5 h-3.5" />
                )}
                {localPortal.active ? 'Suspender Acesso' : 'Reactivar Acesso'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            Fechar
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {emailSuccess && (
          <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{emailSuccess}</span>
          </div>
        )}

        {/* Portal Link Strip */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">
              {isResetAccessLinkActive
                ? 'Link de Redefinição Obrigatória de Senha'
                : 'Link Oficial do Ambiente do Trabalhador'}
            </p>
            <p className="font-mono text-xs sm:text-sm font-semibold text-blue-900 truncate mt-0.5">
              {deliveryPortalUrl}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              onClick={() => copyToClipboard('url', deliveryPortalUrl)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
            >
              {copiedField === 'url' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedField === 'url' ? 'Copiado' : 'Copiar Link'}
            </button>
            {!isStandalonePwa() && (
              <a
                href={isResetAccessLinkActive ? `/worker/?reset=1&mec=${encodeURIComponent(normMec)}` : '/worker/'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir /worker
              </a>
            )}
          </div>
        </div>

        {/* Credential State Card */}
        {!localPortal ? (
          <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5 text-blue-900" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Credencial ainda não emitida
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Gere agora o acesso individual para <strong>{employee.fullName}</strong> entrar em{' '}
                  <span className="font-mono">{officialPortalUrl}</span> com o N.º MEC{' '}
                  <span className="font-mono font-semibold">{normMec}</span> e uma senha segura.
                </p>
              </div>
            </div>

            {showCustomInput && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Senha personalizada (mínimo 6 caracteres — deixe vazio para gerar automaticamente)
                </label>
                <input
                  type="text"
                  value={customPassword}
                  onChange={(e) => setCustomPassword(e.target.value)}
                  placeholder="Ex.: K7M4-P9X2-Q8"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleProvisionOrReset}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
              >
                {busy === 'provision' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                Gerar Credencial Agora
              </button>
              <button
                type="button"
                onClick={() => setShowCustomInput((v) => !v)}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {showCustomInput ? 'Usar senha automática' : 'Definir senha manual'}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`w-5 h-5 ${localPortal.active ? 'text-emerald-600' : 'text-amber-600'}`}
                />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Estado do Portal:{' '}
                    <span className={localPortal.active ? 'text-emerald-700' : 'text-amber-700'}>
                      {localPortal.active ? 'Activo' : 'Suspenso'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {localPortal.lastLoginAtIso
                      ? `Último acesso: ${new Date(localPortal.lastLoginAtIso).toLocaleString('pt-AO')}`
                      : 'Trabalhador ainda não efectuou o primeiro acesso'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleProvisionOrReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                {busy === 'provision' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Redefinir Senha
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/70">
              <div>
                <p className="text-[11px] font-medium text-slate-500">Utilizador (N.º MEC)</p>
                <div className="mt-1 flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg">
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {normMec}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('mec', normMec)}
                    className="text-xs text-slate-500 hover:text-blue-900"
                    title="Copiar Nº MEC"
                  >
                    {copiedField === 'mec' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-slate-500">Senha de Acesso</p>
                <div className="mt-1 flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg">
                  {plainPassword ? (
                    <>
                      <span className="font-mono text-sm font-bold text-blue-900 tabular-nums">
                        {plainPassword}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard('pass', plainPassword)}
                        className="text-xs text-slate-500 hover:text-blue-900"
                        title="Copiar Senha"
                      >
                        {copiedField === 'pass' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-slate-500 font-mono">
                      •••••••••• (encriptada)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {plainPassword && (
              <div className="px-4 py-2.5 bg-amber-50/80 text-[11px] text-amber-900 leading-relaxed">
                <strong>Aviso de segurança:</strong> Por protecção criptográfica (PBKDF2-SHA256), a
                senha temporária só é exibida neste momento. Envie agora por e-mail ou imprima o
                cartão presencial antes de fechar.
              </div>
            )}

            {/* Delivery Channels: Copy, Print A4 Slip, Send Gmail */}
            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">
                  Entrega de Credenciais ao Trabalhador
                </p>
                {!smtpActive && (
                  hasGmailToken ? (
                    <div className="inline-flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Gmail conectado
                      </span>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={handleDisconnectGmail}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-md disabled:opacity-50"
                      >
                        Desconectar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={handleConnectGmail}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      {busy === 'connect' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <svg className="w-3.5 h-3.5" viewBox="0 0 48 48" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                        </svg>
                      )}
                      Autorizar Gmail
                    </button>
                  )
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="E-mail do trabalhador para envio..."
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleRequestSendByEmail}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  {busy === 'email' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" />
                  )}
                  {smtpActive ? 'Enviar por E-mail (SMTP)' : 'Enviar por Gmail'}
                </button>
              </div>

              {/* Explicit Confirmation Panel before sending email */}
              {confirmEmailOpen && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-blue-200 space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-900">
                      Confirmar envio via{' '}
                      {smtpActive
                        ? `SMTP Próprio (${emailWorkspace.config.senderEmail})`
                        : 'Gmail'}{' '}
                      para <span className="font-mono text-blue-900">{emailInput.trim()}</span>
                    </p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {plainPassword
                        ? `Será enviado o link de redefinição (${resetPortalUrl}), o N.º MEC (${normMec}) e a senha provisória actual através ${smtpActive ? 'do servidor SMTP configurado da empresa' : 'da sua conta Gmail'}.`
                        : 'A senha actual encontra-se encriptada (PBKDF2-SHA256). Escolha o que deseja enviar neste e-mail:'}
                    </p>
                  </div>

                  {!plainPassword && (
                    <div className="space-y-2">
                      <label
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          sendMode === 'reset_and_send'
                            ? 'bg-white border-blue-900'
                            : 'bg-white/60 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="worker-gmail-mode"
                          checked={sendMode === 'reset_and_send'}
                          onChange={() => setSendMode('reset_and_send')}
                          className="mt-0.5 accent-blue-900"
                        />
                        <div className="text-[11px] leading-relaxed">
                          <span className="font-semibold text-slate-900 block">
                            Gerar nova senha temporária e enviar credenciais completas (Recomendado)
                          </span>
                          <span className="text-slate-600">
                            Cria automaticamente uma nova senha temporária e envia o link, N.º MEC e
                            a nova senha no e-mail.
                          </span>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          sendMode === 'link_only'
                            ? 'bg-white border-blue-900'
                            : 'bg-white/60 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="worker-gmail-mode"
                          checked={sendMode === 'link_only'}
                          onChange={() => setSendMode('link_only')}
                          className="mt-0.5 accent-blue-900"
                        />
                        <div className="text-[11px] leading-relaxed">
                          <span className="font-semibold text-slate-900 block">
                            Manter senha actual e enviar apenas Link + N.º MEC
                          </span>
                          <span className="text-slate-600">
                            Não altera a senha do trabalhador; envia apenas o lembrete do portal e o
                            N.º MEC.
                          </span>
                        </div>
                      </label>
                    </div>
                  )}

                  {!smtpActive && !hasGmailToken && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                      Ao confirmar, será aberta uma janela segura do Google para autorizar o envio
                      pelo seu Gmail.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy === 'email'}
                      onClick={() => setConfirmEmailOpen(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busy === 'email'}
                      onClick={handleConfirmSendByEmail}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                    >
                      {busy === 'email' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {busy === 'email' ? 'A enviar...' : 'Confirmar e Enviar'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleCopyCredentials()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                >
                  {busy === 'copy' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : copiedField === 'all' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedField === 'all' ? 'Credenciais Copiadas' : 'Copiar Link + Credenciais'}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handlePrintCredentialSlip}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  {busy === 'print' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Printer className="w-3.5 h-3.5" />
                  )}
                  Cartão Presencial (PDF A4)
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

