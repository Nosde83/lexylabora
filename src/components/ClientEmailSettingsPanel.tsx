import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Save,
  Send,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleWorkspace,
  disconnectGoogleWorkspace,
  useGoogleWorkspaceConnected,
} from '../firebase';
import { ConfirmActionModal } from './ConfirmActionModal';
import {
  ALLOWED_SMTP_PORTS,
  SMTP_PROVIDER_PRESETS,
  isCustomSmtpReady,
  parseClientEmailConfigJson,
  prepareClientEmailConfigOnServer,
  testClientSmtpOnServer,
  type ClientEmailChannel,
  type SmtpProviderPreset,
} from '../utils/clientEmailConfig';

interface ClientEmailSettingsPanelProps {
  workspaceOwnerId: string;
  isAdmin: boolean;
  companyName: string;
  companyEmail: string;
  currentUserEmail: string;
  configJson?: string;
  onSaveConfigJson: (nextJson: string) => Promise<void>;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

function formatVerifiedDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-AO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ClientEmailSettingsPanel({
  workspaceOwnerId,
  isAdmin,
  companyName,
  companyEmail,
  currentUserEmail,
  configJson,
  onSaveConfigJson,
  onNotifyToast,
}: ClientEmailSettingsPanelProps) {
  const savedConfig = useMemo(() => parseClientEmailConfigJson(configJson), [configJson]);
  const savedSmtpReady = useMemo(() => isCustomSmtpReady(savedConfig), [savedConfig]);

  const [selectedChannel, setSelectedChannel] = useState<ClientEmailChannel>(savedConfig.channel);
  const [senderName, setSenderName] = useState(savedConfig.senderName || companyName || '');
  const [senderEmail, setSenderEmail] = useState(
    savedConfig.senderEmail || companyEmail || currentUserEmail || ''
  );
  const [smtpHost, setSmtpHost] = useState(savedConfig.smtpHost || '');
  const [smtpPort, setSmtpPort] = useState<number>(savedConfig.smtpPort || 587);
  const [smtpSecure, setSmtpSecure] = useState<boolean>(savedConfig.smtpSecure);
  const [smtpUser, setSmtpUser] = useState(
    savedConfig.smtpUser || savedConfig.senderEmail || companyEmail || currentUserEmail || ''
  );
  const [smtpUserTouched, setSmtpUserTouched] = useState<boolean>(
    Boolean(savedConfig.smtpUser && savedConfig.smtpUser !== savedConfig.senderEmail)
  );
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [clearSavedPassword, setClearSavedPassword] = useState(false);
  const [confirmClearSavedPwd, setConfirmClearSavedPwd] = useState(false);
  const [replyTo, setReplyTo] = useState(savedConfig.replyTo || '');
  const [verifiedAt, setVerifiedAt] = useState(savedConfig.verifiedAt || '');
  const [activePresetHint, setActivePresetHint] = useState<string>('');
  const [testRecipient, setTestRecipient] = useState(currentUserEmail || companyEmail || '');

  const gmailConnected = useGoogleWorkspaceConnected();
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [saving, setSaving] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [ephemeralKeyNote, setEphemeralKeyNote] = useState(false);

  // Sync local form when saved config changes from Firestore
  useEffect(() => {
    setSelectedChannel(savedConfig.channel);
    setSenderName(savedConfig.senderName || companyName || '');
    setSenderEmail(savedConfig.senderEmail || companyEmail || currentUserEmail || '');
    setSmtpHost(savedConfig.smtpHost || '');
    setSmtpPort(savedConfig.smtpPort || 587);
    setSmtpSecure(savedConfig.smtpSecure);
    setSmtpUser(
      savedConfig.smtpUser || savedConfig.senderEmail || companyEmail || currentUserEmail || ''
    );
    setSmtpUserTouched(
      Boolean(savedConfig.smtpUser && savedConfig.smtpUser !== savedConfig.senderEmail)
    );
    setReplyTo(savedConfig.replyTo || '');
    setVerifiedAt(savedConfig.verifiedAt || '');
    setClearSavedPassword(false);
  }, [savedConfig, companyName, companyEmail, currentUserEmail]);

  const handleApplyPreset = (preset: SmtpProviderPreset) => {
    setSmtpHost(preset.host);
    setSmtpPort(preset.port);
    setSmtpSecure(preset.secure);
    setActivePresetHint(preset.hint);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handlePortChange = (nextPort: number) => {
    setSmtpPort(nextPort);
    if (nextPort === 465) {
      setSmtpSecure(true);
    } else if (nextPort === 587 || nextPort === 25 || nextPort === 2525 || nextPort === 2587) {
      setSmtpSecure(false);
    }
  };

  const handleSenderEmailChange = (val: string) => {
    setSenderEmail(val);
    if (!smtpUserTouched) {
      setSmtpUser(val);
    }
  };

  const handleConnectGmail = async () => {
    setConnectingGmail(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await authorizeGoogleWorkspace(auth.currentUser?.email || undefined);
      if (res.accessToken) {
        setSuccessMsg('Conta Google / Gmail autorizada e gravada neste navegador.');
        onNotifyToast?.({
          title: 'Gmail autorizado',
          body: 'A ligação com o Gmail / Google Workspace ficou gravada permanentemente.',
          tone: 'success',
        });
      } else {
        setErrorMsg('Não foi possível obter autorização do Gmail. Tente novamente.');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao autorizar Gmail / Google Workspace.');
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleDisconnectGmailSession = () => {
    disconnectGoogleWorkspace();
    setSuccessMsg('Ligação do Gmail desconectada neste navegador.');
  };

  const handleTestSmtp = async () => {
    if (!isAdmin) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!smtpHost.trim() || !smtpUser.trim() || !senderEmail.trim()) {
      setErrorMsg(
        'Preencha o servidor SMTP, o utilizador SMTP e o e-mail remetente antes de testar.'
      );
      return;
    }
    if (!smtpPassword.trim() && (!savedConfig.hasPassword || clearSavedPassword)) {
      setErrorMsg('Introduza a palavra-passe SMTP (ou palavra-passe de aplicação) para testar.');
      return;
    }

    setTestingSmtp(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Sessão expirada. Inicie sessão novamente.');
      }

      const result = await testClientSmtpOnServer(idToken, {
        workspaceOwnerId,
        smtpHost: smtpHost.trim(),
        smtpPort,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        smtpPassword: smtpPassword.trim() || undefined,
        senderEmail: senderEmail.trim().toLowerCase(),
        senderName: (senderName.trim() || companyName || 'Equipa RH').trim(),
        replyTo: replyTo.trim().toLowerCase() || undefined,
        sendTestTo: testRecipient.trim().toLowerCase() || undefined,
      });

      setVerifiedAt(result.verifiedAt);
      setSuccessMsg(result.message);
      onNotifyToast?.({
        title: result.testEmailSent ? 'E-mail de teste enviado' : 'Ligação SMTP verificada',
        body: result.message,
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível testar o servidor SMTP.';
      setErrorMsg(msg);
      onNotifyToast?.({ title: 'Falha no teste SMTP', body: msg, tone: 'critical' });
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleSaveChannelConfig = async (channelToSave: ClientEmailChannel) => {
    if (!isAdmin) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (channelToSave === 'custom_smtp') {
      if (!smtpHost.trim()) {
        setErrorMsg('Indique o endereço do servidor SMTP (ex.: mail.suaempresa.co.ao).');
        return;
      }
      if (!senderEmail.trim() || !senderEmail.includes('@')) {
        setErrorMsg('Indique um endereço de e-mail remetente válido.');
        return;
      }
      if (!smtpUser.trim()) {
        setErrorMsg('Indique o utilizador SMTP (normalmente o próprio endereço de e-mail).');
        return;
      }
      if (!smtpPassword.trim() && (!savedConfig.hasPassword || clearSavedPassword)) {
        setErrorMsg(
          'Introduza a palavra-passe SMTP (ou palavra-passe de aplicação) para activar o envio próprio.'
        );
        return;
      }
    }

    setSaving(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Sessão expirada. Inicie sessão novamente.');
      }

      const prepared = await prepareClientEmailConfigOnServer(idToken, {
        workspaceOwnerId,
        channel: channelToSave,
        smtpHost: smtpHost.trim(),
        smtpPort,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        smtpPassword: smtpPassword.trim() || undefined,
        clearPassword: clearSavedPassword,
        senderEmail: senderEmail.trim().toLowerCase(),
        senderName: (senderName.trim() || companyName || '').trim(),
        replyTo: replyTo.trim().toLowerCase() || undefined,
        verifiedAt: verifiedAt || undefined,
      });

      await onSaveConfigJson(prepared.emailSenderConfigJson);

      setSmtpPassword('');
      setShowPassword(false);
      setClearSavedPassword(false);
      setEphemeralKeyNote(!prepared.encryptionKeyPersistent && channelToSave === 'custom_smtp');

      const msg =
        channelToSave === 'custom_smtp'
          ? `SMTP próprio activado. Os e-mails da empresa serão enviados a partir de ${prepared.config.senderEmail}.`
          : 'Canal Gmail / Google Workspace definido como remetente predefinido da empresa.';
      setSuccessMsg(msg);
      onNotifyToast?.({
        title: 'Canal de e-mail guardado',
        body: msg,
        tone: 'success',
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível guardar a configuração de e-mail.';
      setErrorMsg(msg);
      onNotifyToast?.({ title: 'Erro ao guardar e-mail', body: msg, tone: 'critical' });
    } finally {
      setSaving(false);
    }
  };

  const hasEffectiveSavedPassword = savedConfig.hasPassword && !clearSavedPassword;

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              Canal de Envio &amp; E-mail Remetente da Empresa
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Escolha como a organização envia notificações oficiais, advertências, processos
              disciplinares, recibos e documentos em PDF aos trabalhadores. Pode alternar entre
              Gmail e SMTP próprio sempre que desejar.
            </p>
          </div>
          <div className="shrink-0 text-right">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400 block">
              Canal activo guardado
            </span>
            <span className="text-xs font-semibold text-slate-900">
              {savedConfig.channel === 'custom_smtp' && savedSmtpReady
                ? `SMTP Próprio (${savedConfig.senderEmail})`
                : 'Gmail / Google Workspace'}
            </span>
          </div>
        </div>

        {/* Channel Selector Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Option 1: Gmail OAuth */}
          <button
            type="button"
            disabled={!isAdmin}
            onClick={() => {
              setSelectedChannel('gmail_oauth');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`text-left p-4 rounded-xl border transition-colors ${
              selectedChannel === 'gmail_oauth'
                ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900'
                : 'border-slate-200 bg-white hover:border-slate-300'
            } disabled:opacity-75 disabled:cursor-default`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4 text-blue-900" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Gmail / Google Workspace
                  </p>
                  <p className="text-[11px] text-slate-500">Ligação directa OAuth Google</p>
                </div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                  selectedChannel === 'gmail_oauth'
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {selectedChannel === 'gmail_oauth' && <Check className="w-2.5 h-2.5" />}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-3 leading-relaxed">
              Ideal se a sua empresa usa contas <span className="font-mono">@gmail.com</span> ou
              Google Workspace. Envia com um clique através da conta Google autenticada, com anexos
              PDF incluídos.
            </p>
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
              <span className="text-slate-500">
                {savedConfig.channel === 'gmail_oauth' ? 'Activo como predefinido' : 'Disponível'}
              </span>
              <span
                className={`font-semibold ${
                  gmailConnected ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {gmailConnected ? 'Gmail conectado' : 'Autorização ao enviar'}
              </span>
            </div>
          </button>

          {/* Option 2: Custom SMTP */}
          <button
            type="button"
            disabled={!isAdmin}
            onClick={() => {
              setSelectedChannel('custom_smtp');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            className={`text-left p-4 rounded-xl border transition-colors ${
              selectedChannel === 'custom_smtp'
                ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900'
                : 'border-slate-200 bg-white hover:border-slate-300'
            } disabled:opacity-75 disabled:cursor-default`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                  <Server className="w-4 h-4 text-blue-900" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    SMTP Próprio da Empresa
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Qualquer e-mail (Outlook, cPanel, Zoho, etc.)
                  </p>
                </div>
              </div>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-1 ${
                  selectedChannel === 'custom_smtp'
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-slate-300 bg-white'
                }`}
              >
                {selectedChannel === 'custom_smtp' && <Check className="w-2.5 h-2.5" />}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-3 leading-relaxed">
              Envie directamente em nome do domínio corporativo da sua empresa (ex.:{' '}
              <span className="font-mono">rh@empresa.co.ao</span>) através do seu servidor SMTP, com
              todos os anexos PDF oficiais.
            </p>
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
              <span className="text-slate-500">
                {savedConfig.channel === 'custom_smtp' && savedSmtpReady
                  ? 'Activo como predefinido'
                  : savedSmtpReady
                    ? 'Configurado (em reserva)'
                    : 'Por configurar'}
              </span>
              <span
                className={`font-semibold truncate max-w-[190px] ${
                  savedSmtpReady ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {savedSmtpReady ? savedConfig.senderEmail : 'Sem servidor gravado'}
              </span>
            </div>
          </button>
        </div>

        {/* Inline Feedback Messages */}
        {errorMsg && (
          <div className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span className="leading-relaxed">{successMsg}</span>
          </div>
        )}
        {ephemeralKeyNote && (
          <div className="p-3 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span className="leading-relaxed">
              Nota técnica: a palavra-passe foi cifrada com chave de sessão. Para manter a
              descodificação após reinícios do servidor em produção, defina a variável de ambiente{' '}
              <span className="font-mono font-semibold">SMTP_ENCRYPTION_KEY</span> nas definições do
              servidor.
            </span>
          </div>
        )}
      </div>

      {/* Read-only notice for non-admin team members */}
      {!isAdmin && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
          <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <p>
            Apenas o Administrador da organização pode alterar o canal de envio ou as credenciais
            SMTP da empresa. Os seus envios na plataforma utilizarão automaticamente o canal
            definido acima.
          </p>
        </div>
      )}

      {/* PANEL A: Gmail OAuth Configuration */}
      {selectedChannel === 'gmail_oauth' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Configuração Gmail / Google Workspace
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Utilize a sua conta Google para enviar comunicações e documentos PDF aos
                trabalhadores sem precisar de configurar servidor SMTP.
              </p>
            </div>
            <span
              className={`text-xs font-semibold whitespace-nowrap ${
                gmailConnected ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              {gmailConnected ? 'Gmail conectado permanentemente' : 'Ainda não autorizado'}
            </span>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                Ligação rápida à conta Google ({currentUserEmail || 'conta autenticada'})
              </p>
              <p className="text-slate-600 leading-relaxed">
                Quando enviar um documento, a aplicação envia a partir do seu Gmail com a formatação
                oficial da empresa e o documento PDF anexado.
                {savedSmtpReady
                  ? ' As suas credenciais SMTP anteriores permanecem guardadas caso decida voltar ao SMTP próprio mais tarde.'
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {gmailConnected ? (
                <button
                  type="button"
                  onClick={handleDisconnectGmailSession}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  Desconectar
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connectingGmail}
                  onClick={handleConnectGmail}
                  className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap disabled:opacity-50"
                >
                  {connectingGmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5 text-blue-900" />
                  )}
                  Autorizar Gmail agora
                </button>
              )}
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500">
                {savedConfig.channel === 'gmail_oauth'
                  ? 'Gmail já está guardado como canal predefinido desta empresa.'
                  : 'Clique em guardar para tornar o Gmail o canal predefinido de envio.'}
              </p>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveChannelConfig('gmail_oauth')}
                className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Guardar Preferência (Gmail)
              </button>
            </div>
          )}
        </div>
      )}

      {/* PANEL B: Custom SMTP Configuration */}
      {selectedChannel === 'custom_smtp' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Configuração de SMTP Próprio da Empresa
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Introduza os dados SMTP do seu servidor de e-mail corporativo. Todos os envios
                sairão directamente do seu endereço com os PDFs oficiais em anexo.
              </p>
            </div>
            {verifiedAt && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                <ShieldCheck className="w-4 h-4" />
                Verificado em {formatVerifiedDate(verifiedAt)}
              </span>
            )}
          </div>

          {/* Provider Quick Presets */}
          {isAdmin && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-700">
                Atalhos rápidos de provedor (preenchimento automático)
              </p>
              <div className="flex flex-wrap gap-2">
                {SMTP_PROVIDER_PRESETS.map((preset) => {
                  const isMatch =
                    Boolean(preset.host) &&
                    smtpHost.trim().toLowerCase() === preset.host.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        isMatch
                          ? 'border-blue-900 bg-blue-50 text-blue-950 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              {activePresetHint && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 text-blue-900 shrink-0 mt-0.5" />
                  <span>{activePresetHint}</span>
                </p>
              )}
            </div>
          )}

          {/* Form Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nome do Remetente
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder={companyName || 'Ex.: Recursos Humanos — Sua Empresa, Lda.'}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                E-mail Remetente *
              </label>
              <input
                type="email"
                disabled={!isAdmin}
                value={senderEmail}
                onChange={(e) => handleSenderEmailChange(e.target.value)}
                placeholder="ex.: rh@suaempresa.co.ao"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Servidor SMTP (Host) *
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="ex.: mail.suaempresa.co.ao ou smtp.office365.com"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Porta SMTP *
                </label>
                <select
                  disabled={!isAdmin}
                  value={smtpPort}
                  onChange={(e) => handlePortChange(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
                >
                  {ALLOWED_SMTP_PORTS.map((p) => (
                    <option key={p} value={p}>
                      {p === 587
                        ? '587 (STARTTLS)'
                        : p === 465
                          ? '465 (SSL/TLS)'
                          : `${p}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                    className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                  />
                  <span>SSL/TLS directo</span>
                </label>
                <span className="text-[11px] text-slate-400 mt-0.5">
                  {smtpSecure ? 'Activo (porta 465)' : 'STARTTLS (porta 587)'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Utilizador SMTP *
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={smtpUser}
                onChange={(e) => {
                  setSmtpUserTouched(true);
                  setSmtpUser(e.target.value);
                }}
                placeholder="Normalmente igual ao e-mail remetente"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Palavra-passe SMTP / Aplicação *
                </label>
                {isAdmin && hasEffectiveSavedPassword && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearSavedPwd(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:text-red-800"
                  >
                    <Trash2 className="w-3 h-3" />
                    Limpar guardada
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  disabled={!isAdmin}
                  autoComplete="new-password"
                  value={smtpPassword}
                  onChange={(e) => {
                    setSmtpPassword(e.target.value);
                    if (clearSavedPassword && e.target.value) setClearSavedPassword(false);
                  }}
                  placeholder={
                    hasEffectiveSavedPassword
                      ? '•••••••••••• (guardada cifrada — deixe vazio para manter)'
                      : 'Introduza a palavra-passe SMTP ou de aplicação'
                  }
                  className="w-full h-10 pl-3 pr-10 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
                />
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                )}
              </div>
              {hasEffectiveSavedPassword && !smtpPassword && (
                <p className="text-[11px] text-emerald-700 mt-1 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 shrink-0" />
                  Palavra-passe cifrada guardada no servidor. Deixe em branco para manter a actual.
                </p>
              )}
              {clearSavedPassword && !smtpPassword && (
                <p className="text-[11px] text-amber-700 mt-1">
                  A palavra-passe guardada será removida. Introduza uma nova para activar SMTP.
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                E-mail de Resposta / Reply-To (opcional)
              </label>
              <input
                type="email"
                disabled={!isAdmin}
                value={replyTo}
                onChange={(e) => setReplyTo(e.target.value)}
                placeholder="Deixe vazio para receber respostas no próprio e-mail remetente"
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          {/* Security Assurance Strip */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <span className="font-semibold text-slate-900">Proteção das credenciais:</span> a
              palavra-passe SMTP é cifrada exclusivamente no servidor antes de ser guardada e nunca
              é devolvida em texto simples ao navegador. Todos os envios (incluindo anexos PDF
              oficiais) são autenticados directamente no seu servidor de e-mail.
            </p>
          </div>

          {/* Test & Save Actions */}
          {isAdmin && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1 min-w-0">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    E-mail de destino para teste (opcional)
                  </label>
                  <input
                    type="email"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder="Se vazio, valida apenas a autenticação no servidor SMTP"
                    className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={testingSmtp || saving}
                  onClick={handleTestSmtp}
                  className="inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {testingSmtp ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5 text-blue-900" />
                  )}
                  {testingSmtp ? 'A testar ligação...' : 'Testar Ligação SMTP'}
                </button>
                <button
                  type="button"
                  disabled={saving || testingSmtp}
                  onClick={() => handleSaveChannelConfig('custom_smtp')}
                  className="inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {saving ? 'A cifrar e guardar...' : 'Guardar e Activar SMTP Próprio'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmActionModal
        open={confirmClearSavedPwd}
        title="Limpar Palavra-passe SMTP"
        message="Tem a certeza de que pretende limpar a palavra-passe SMTP guardada? Terá de introduzir uma nova palavra-passe se pretender utilizar o servidor SMTP próprio."
        confirmLabel="Confirmar"
        onCancel={() => setConfirmClearSavedPwd(false)}
        onConfirm={() => {
          setClearSavedPassword(true);
          setSmtpPassword('');
          setConfirmClearSavedPwd(false);
        }}
      />
    </div>
  );
}
