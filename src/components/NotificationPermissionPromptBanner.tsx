import React, { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, Loader2, ShieldCheck, Smartphone, X } from 'lucide-react';
import type { AppLanguage } from '../types';
import {
  clearPushInviteDismissal,
  dispatchBrowserPushNotification,
  dismissPushInvite,
  getAccessPushPromptKind,
  requestBrowserPushPermission,
  writePushPreference,
  type PushPermissionState,
  type PwaEnvironmentKind,
} from '../utils/notificationEngine';
import { dispatchWorkerOsNotification } from '../utils/workerNotificationEngine';

interface NotificationPermissionPromptBannerProps {
  environment: PwaEnvironmentKind;
  pushPermission: PushPermissionState;
  isIOS: boolean;
  isInstalled: boolean;
  language?: AppLanguage;
  companyName?: string;
  onPermissionGranted: () => void;
  onPermissionDenied?: () => void;
  onOpenDevicePermissions?: () => void;
  className?: string;
}

const ENV_COPY: Record<
  PwaEnvironmentKind,
  {
    badge: string;
    title: string;
    body: string;
    allowBtn: string;
    welcomeTitle: string;
    welcomeBody: string;
    iosTitle: string;
    iosBody: string;
  }
> = {
  hr: {
    badge: 'Alertas Nativos & PWA',
    title: 'Active as notificações para prazos, tarefas e assinaturas',
    body: 'Receba avisos imediatos e sem repetições sobre prescrições, convocatórias, novas tarefas da equipa e confirmações de assinatura electrónicas mesmo com o separador minimizado.',
    allowBtn: 'Permitir Notificações',
    welcomeTitle: 'Notificações Activas · Lexylabora',
    welcomeBody: 'Receberá lembretes inteligentes e únicos de prazos legais, tarefas e assinaturas.',
    iosTitle: 'Notificações no iPhone / iPad',
    iosBody: 'Para receber notificações nativas no iOS, toque em Partilhar e seleccione "Adicionar ao Ecrã Principal".',
  },
  worker: {
    badge: 'Portal do Trabalhador · Alertas',
    title: 'Receba notificações de novas tarefas, prazos e documentos do RH',
    body: 'Autorize as notificações do navegador para ser avisado imediatamente quando receber uma tarefa (prazo de resposta 24h), documento oficial para confirmar ou comunicado no Mural.',
    allowBtn: 'Permitir Notificações',
    welcomeTitle: 'Notificações Activas · Portal do Trabalhador',
    welcomeBody: 'Os seus alertas de tarefas, documentos oficiais e comunicados estão activos sem repetições.',
    iosTitle: 'Active as notificações no iPhone / iPad',
    iosBody: 'No Safari do iOS, adicione o Portal ao Ecrã Principal (Partilhar → Adicionar ao Ecrã Principal) para activar os alertas nativos.',
  },
  admin: {
    badge: 'LexxAdmin · Monitorização',
    title: 'Active os alertas nativos da Consola Administrativa',
    body: 'Receba notificações instantâneas e únicas de novos tickets de suporte, pedidos de renovação e subscrições de clientes a expirar em ≤ 5 dias.',
    allowBtn: 'Permitir Notificações',
    welcomeTitle: 'Alertas Activos · LexxAdmin',
    welcomeBody: 'Monitorização nativa activada para suporte técnico e expiração de clientes.',
    iosTitle: 'LexxAdmin no iPhone / iPad',
    iosBody: 'Adicione a consola ao Ecrã Principal no Safari para activar notificações nativas no dispositivo.',
  },
};

export const NotificationPermissionPromptBanner: React.FC<
  NotificationPermissionPromptBannerProps
> = ({
  environment,
  pushPermission,
  isIOS,
  isInstalled,
  language = 'pt-ao',
  companyName,
  onPermissionGranted,
  onPermissionDenied,
  onOpenDevicePermissions,
  className = '',
}) => {
  const [dismissNonce, setDismissNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const promptKind = useMemo(() => {
    void dismissNonce;
    return getAccessPushPromptKind({
      env: environment,
      pushPermission,
      isIOS,
      isInstalled,
    });
  }, [environment, pushPermission, isIOS, isInstalled, dismissNonce]);

  if (!promptKind) return null;

  const isEn = language === 'en';
  const copy = ENV_COPY[environment];

  const handleAllowClick = async () => {
    setBusy(true);
    try {
      const result = await requestBrowserPushPermission();
      if (result === 'granted') {
        clearPushInviteDismissal(environment);
        writePushPreference(true);
        onPermissionGranted();
        if (environment === 'worker') {
          void dispatchWorkerOsNotification({
            notificationId: 'welcome-push-enabled',
            title: copy.welcomeTitle,
            body: copy.welcomeBody,
            tab: 'tarefas',
            companyName,
            cooldownMs: 60 * 60 * 1000,
          });
        } else {
          void dispatchBrowserPushNotification({
            title: copy.welcomeTitle,
            body: copy.welcomeBody,
            tag: `lex-welcome-${environment}`,
            dedupKey: `welcome:${environment}`,
            cooldownMs: 60 * 60 * 1000,
            portal: environment === 'admin' ? 'admin' : 'hr',
            section: 'inicio',
            adminTab: 'clients',
          });
        }
        setDismissNonce((n) => n + 1);
      } else if (result === 'denied') {
        dismissPushInvite(environment, 'later');
        onPermissionDenied?.();
        onOpenDevicePermissions?.();
        setDismissNonce((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = (mode: 'later' | 'never') => {
    dismissPushInvite(environment, mode);
    setDismissNonce((n) => n + 1);
  };

  const accentContainer =
    environment === 'worker'
      ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
      : environment === 'admin'
      ? 'bg-slate-900 border-slate-700 text-white'
      : 'bg-blue-50/90 border-blue-200 text-slate-900';

  const iconBox =
    environment === 'worker'
      ? 'bg-emerald-700 text-white'
      : environment === 'admin'
      ? 'bg-amber-400 text-slate-950'
      : 'bg-blue-900 text-white';

  const primaryBtn =
    environment === 'worker'
      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
      : environment === 'admin'
      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
      : 'bg-blue-900 hover:bg-blue-800 text-white';

  const subText =
    environment === 'admin'
      ? 'text-slate-300'
      : environment === 'worker'
      ? 'text-emerald-900/80'
      : 'text-slate-600';

  const badgeClass =
    environment === 'admin'
      ? 'bg-white/10 text-amber-300 border-white/15'
      : environment === 'worker'
      ? 'bg-white text-emerald-800 border-emerald-200'
      : 'bg-white text-blue-900 border-blue-200';

  const secondaryBtn =
    environment === 'admin'
      ? 'text-slate-300 hover:text-white bg-white/10 hover:bg-white/15 border-white/15'
      : 'text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border-slate-300';

  if (promptKind === 'ios_install') {
    return (
      <>
        <div
          role="region"
          aria-label={copy.iosTitle}
          className={`no-print rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${accentContainer} ${className}`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBox}`}>
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold">{copy.iosTitle}</p>
              <p className={`text-[11px] mt-0.5 leading-relaxed ${subText}`}>{copy.iosBody}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg transition-colors ${primaryBtn}`}
            >
              Ver Instruções
            </button>
            <button
              type="button"
              onClick={() => handleDismiss('later')}
              className={`h-8 px-2.5 text-xs font-medium rounded-lg border transition-colors ${secondaryBtn}`}
            >
              Agora não
            </button>
          </div>
        </div>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4 text-slate-900">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold">{copy.iosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-xs text-slate-600 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>Toque no ícone de <strong>Partilhar</strong> na barra do Safari.</li>
                <li>Desça e seleccione <strong>Adicionar ao Ecrã Principal</strong>.</li>
                <li>Abra a aplicação instalada a partir do Ecrã Principal e permita as notificações.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div
      role="region"
      aria-label={copy.title}
      className={`no-print rounded-xl border p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 ${accentContainer} ${className}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${iconBox}`}
        >
          <BellRing className="w-4.5 h-4.5" />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded border ${badgeClass}`}
            >
              <CheckCircle2 className="w-3 h-3" />
              {copy.badge}
            </span>
          </div>
          <p className="text-xs sm:text-sm font-bold leading-snug">
            {isEn ? 'Enable native browser & PWA notifications' : copy.title}
          </p>
          <p className={`text-[11px] sm:text-xs leading-relaxed ${subText}`}>
            {isEn
              ? 'Get timely, non-repetitive reminders for deadlines, assigned tasks, signatures, and official updates even when the tab is in the background.'
              : copy.body}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleAllowClick()}
          className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg transition-colors shadow-xs disabled:opacity-60 ${primaryBtn}`}
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
          {isEn ? 'Allow Notifications' : copy.allowBtn}
        </button>

        {onOpenDevicePermissions && (
          <button
            type="button"
            onClick={onOpenDevicePermissions}
            className={`inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border transition-colors ${secondaryBtn}`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {isEn ? 'All Permissions' : 'Todas as Permissões'}
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => handleDismiss('later')}
          className={`h-9 px-3 text-xs font-medium rounded-lg border transition-colors ${secondaryBtn}`}
        >
          {isEn ? 'Not now' : 'Agora não'}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => handleDismiss('never')}
          title="Não voltar a mostrar este convite neste navegador"
          className={`h-9 px-2 text-[11px] font-medium opacity-75 hover:opacity-100 underline underline-offset-2 ${
            environment === 'admin' ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          {isEn ? "Don't ask again" : 'Não perguntar mais'}
        </button>
      </div>
    </div>
  );
};
