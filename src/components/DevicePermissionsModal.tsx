import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Camera,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Loader2,
  Mic,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import {
  isEmbeddedIframe,
  markPermissionsOnboardingCompleted,
  queryAllDevicePermissions,
  requestSingleDevicePermission,
  type DevicePermissionKey,
  type DevicePermissionMap,
  type DevicePermissionState,
} from '../utils/devicePermissions';
import {
  clearPushInviteDismissal,
  dispatchTestBrowserNotification,
  subscribeNotificationPermissionChange,
} from '../utils/notificationEngine';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';
import { Modal } from './Modal';

interface DevicePermissionsModalProps {
  open: boolean;
  language: AppLanguage;
  onClose: () => void;
  onNotificationGranted?: () => void;
}

interface PermissionCopy {
  title: string;
  subtitle: string;
  intro: string;
  allowAllBtn: string;
  requestingAllBtn: string;
  allowOneBtn: string;
  retryBtn: string;
  laterBtn: string;
  doneBtn: string;
  privacyNote: string;
  blockedHint: string;
  statusGranted: string;
  statusPending: string;
  statusDenied: string;
  statusUnsupported: string;
  items: Record<
    DevicePermissionKey,
    {
      title: string;
      desc: string;
    }
  >;
}

const BASE_COPY: Record<Exclude<AppLanguage, 'pt-ao'>, PermissionCopy> = {
  pt: {
    title: 'Permissões do Dispositivo',
    subtitle: 'Configure os acessos recomendados para o melhor funcionamento da Lexylabora.',
    intro:
      'Para utilizar todas as funcionalidades da aplicação sem interrupções, autorize o acesso aos recursos abaixo no seu dispositivo:',
    allowAllBtn: 'Permitir Todas as Permissões',
    requestingAllBtn: 'A solicitar permissões...',
    allowOneBtn: 'Permitir',
    retryBtn: 'Tentar novamente',
    laterBtn: 'Agora não',
    doneBtn: 'Concluir',
    privacyNote:
      'Privacidade garantida: o microfone e a câmara só são ativados quando iniciar manualmente uma gravação ou captura, podendo alterar estas permissões a qualquer momento nas Definições ou no navegador.',
    blockedHint:
      'Alguma permissão foi bloqueada pelo navegador. Pode reativá-la clicando no ícone de cadeado junto ao endereço do site.',
    statusGranted: 'Permitido',
    statusPending: 'Pendente',
    statusDenied: 'Bloqueado',
    statusUnsupported: 'Indisponível',
    items: {
      microphone: {
        title: 'Microfone',
        desc: 'Gravação e transcrição de entrevistas disciplinares, audições e ditado de factos.',
      },
      camera: {
        title: 'Câmara',
        desc: 'Captura direta de documentos assinados, comprovativos, carimbo e logótipo da empresa.',
      },
      notifications: {
        title: 'Notificações do Dispositivo',
        desc: 'Alertas automáticos de prazos legais Conforme Legislação Laboral Vigente (22 dias úteis, convocatórias e 30 dias de decisão).',
      },
      storage: {
        title: 'Armazenamento Offline Persistente',
        desc: 'Mantém o Sistema Offline, modelos jurídicos e dados locais protegidos contra limpeza automática.',
      },
    },
  },
  en: {
    title: 'Device Permissions',
    subtitle: 'Enable recommended permissions for the best Lexylabora experience.',
    intro:
      'To use every feature smoothly without interruptions, please authorize access to the device capabilities below:',
    allowAllBtn: 'Allow All Permissions',
    requestingAllBtn: 'Requesting permissions...',
    allowOneBtn: 'Allow',
    retryBtn: 'Retry',
    laterBtn: 'Not now',
    doneBtn: 'Done',
    privacyNote:
      'Privacy first: your microphone and camera are only active when you explicitly start a recording or document capture. You can adjust permissions anytime in Settings or browser preferences.',
    blockedHint:
      'One or more permissions are blocked by your browser. You can re-enable them via the lock/settings icon in the address bar.',
    statusGranted: 'Allowed',
    statusPending: 'Pending',
    statusDenied: 'Blocked',
    statusUnsupported: 'Unavailable',
    items: {
      microphone: {
        title: 'Microphone',
        desc: 'Record and transcribe disciplinary interviews, hearings, and spoken case facts.',
      },
      camera: {
        title: 'Camera',
        desc: 'Scan or capture signed documents, evidence, company logo, and official stamps.',
      },
      notifications: {
        title: 'Device Notifications',
        desc: 'Timely Conforme Legislação Laboral Vigente statutory deadline alerts, interview reminders, and signature updates.',
      },
      storage: {
        title: 'Persistent Offline Storage',
        desc: 'Keeps the Offline Document System, legal templates, and local PWA cache protected.',
      },
    },
  },
  fr: {
    title: 'Autorisations de l’Appareil',
    subtitle: 'Activez les accès recommandés pour le fonctionnement optimal de Lexylabora.',
    intro:
      'Pour profiter de toutes les fonctionnalités sans interruption, autorisez les accès ci-dessous sur votre appareil :',
    allowAllBtn: 'Autoriser Tout',
    requestingAllBtn: 'Demande en cours...',
    allowOneBtn: 'Autoriser',
    retryBtn: 'Réessayer',
    laterBtn: 'Plus tard',
    doneBtn: 'Terminer',
    privacyNote:
      'Confidentialité garantie : le microphone et la caméra ne sont utilisés que lorsque vous lancez manuellement un enregistrement ou une capture.',
    blockedHint:
      'Certaines autorisations sont bloquées par le navigateur. Vous pouvez les réactiver depuis l’icône de cadenas de la barre d’adresse.',
    statusGranted: 'Autorisé',
    statusPending: 'En attente',
    statusDenied: 'Bloqué',
    statusUnsupported: 'Indisponible',
    items: {
      microphone: {
        title: 'Microphone',
        desc: 'Enregistrement et transcription des entretiens disciplinaires et dictée des faits.',
      },
      camera: {
        title: 'Caméra',
        desc: 'Numérisation de documents signés, justificatifs, cachet et logo de l’entreprise.',
      },
      notifications: {
        title: 'Notifications de l’Appareil',
        desc: 'Alertes automatiques sur les délais légaux Conforme Legislação Laboral Vigente, auditions et signatures.',
      },
      storage: {
        title: 'Stockage Hors Ligne Persistant',
        desc: 'Protège le Système Hors Ligne, les modèles juridiques et le cache local PWA.',
      },
    },
  },
  es: {
    title: 'Permisos del Dispositivo',
    subtitle: 'Configure los accesos recomendados para el mejor funcionamiento de Lexylabora.',
    intro:
      'Para utilizar todas las funciones de la aplicación sin interrupciones, autorice los recursos indicados abajo:',
    allowAllBtn: 'Permitir Todos',
    requestingAllBtn: 'Solicitando permisos...',
    allowOneBtn: 'Permitir',
    retryBtn: 'Reintentar',
    laterBtn: 'Ahora no',
    doneBtn: 'Finalizar',
    privacyNote:
      'Privacidad garantizada: el micrófono y la cámara solo se activan cuando usted inicia manualmente una grabación o captura.',
    blockedHint:
      'Algún permiso fue bloqueado por el navegador. Puede reactivarlo desde el icono de candado en la barra de direcciones.',
    statusGranted: 'Permitido',
    statusPending: 'Pendiente',
    statusDenied: 'Bloqueado',
    statusUnsupported: 'No disponible',
    items: {
      microphone: {
        title: 'Micrófono',
        desc: 'Grabación y transcripción de entrevistas disciplinarias y dictado de hechos.',
      },
      camera: {
        title: 'Cámara',
        desc: 'Captura directa de documentos firmados, comprobantes, sello y logotipo.',
      },
      notifications: {
        title: 'Notificaciones del Dispositivo',
        desc: 'Alertas automáticas de plazos legales Conforme Legislação Laboral Vigente, citaciones y firmas.',
      },
      storage: {
        title: 'Almacenamiento Offline Persistente',
        desc: 'Protege el Sistema Offline, plantillas jurídicas y la caché local de la app.',
      },
    },
  },
};

const PERMISSION_ORDER: DevicePermissionKey[] = [
  'microphone',
  'camera',
  'notifications',
  'storage',
];

const PERMISSION_ICONS: Record<DevicePermissionKey, React.ComponentType<{ className?: string }>> = {
  microphone: Mic,
  camera: Camera,
  notifications: Bell,
  storage: HardDrive,
};

export const DevicePermissionsModal: React.FC<DevicePermissionsModalProps> = ({
  open,
  language,
  onClose,
  onNotificationGranted,
}) => {
  const [states, setStates] = useState<DevicePermissionMap>({
    microphone: 'prompt',
    camera: 'prompt',
    notifications: 'prompt',
    storage: 'prompt',
  });
  const [activeKey, setActiveKey] = useState<DevicePermissionKey | null>(null);
  const [requestingAll, setRequestingAll] = useState(false);
  const [testResult, setTestResult] = useState<'ok' | 'fail' | null>(null);
  const [testingNotif, setTestingNotif] = useState(false);
  const inIframe = useMemo(() => isEmbeddedIframe(), []);

  const copy = useMemo<PermissionCopy>(() => {
    if (language === 'pt-ao') return deepConvertToAngolaPreAO90(BASE_COPY.pt);
    return BASE_COPY[language] || BASE_COPY.pt;
  }, [language]);

  const refreshStates = useCallback(async () => {
    const next = await queryAllDevicePermissions();
    setStates(next);
    if (next.notifications === 'granted') {
      clearPushInviteDismissal('hr');
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshStates();
    const unsub = subscribeNotificationPermissionChange(() => {
      void refreshStates();
    });
    return unsub;
  }, [open, refreshStates]);

  const handleClose = () => {
    markPermissionsOnboardingCompleted();
    onClose();
  };

  const handleRequestOne = async (key: DevicePermissionKey) => {
    setActiveKey(key);
    setTestResult(null);
    try {
      const result = await requestSingleDevicePermission(key);
      setStates((prev) => ({ ...prev, [key]: result }));
      if (key === 'notifications' && result === 'granted') {
        clearPushInviteDismissal('hr');
        onNotificationGranted?.();
        void dispatchTestBrowserNotification('hr');
      }
    } finally {
      setActiveKey(null);
    }
  };

  const handleTestNotification = async () => {
    setTestingNotif(true);
    setTestResult(null);
    try {
      const sent = await dispatchTestBrowserNotification('hr');
      setTestResult(sent ? 'ok' : 'fail');
    } finally {
      setTestingNotif(false);
    }
  };

  const handleRequestAll = async () => {
    setRequestingAll(true);
    try {
      for (const key of PERMISSION_ORDER) {
        if (states[key] === 'granted' || states[key] === 'unsupported') continue;
        setActiveKey(key);
        const result = await requestSingleDevicePermission(key);
        setStates((prev) => ({ ...prev, [key]: result }));
        if (key === 'notifications' && result === 'granted') {
          clearPushInviteDismissal('hr');
          onNotificationGranted?.();
        }
      }
      markPermissionsOnboardingCompleted();
    } finally {
      setActiveKey(null);
      setRequestingAll(false);
    }
  };

  const allActionableGranted = PERMISSION_ORDER.every(
    (k) => states[k] === 'granted' || states[k] === 'unsupported'
  );
  const hasDenied = PERMISSION_ORDER.some((k) => states[k] === 'denied');
  const notifDenied = states.notifications === 'denied';

  const renderStatusLabel = (state: DevicePermissionState) => {
    if (state === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {copy.statusGranted}
        </span>
      );
    }
    if (state === 'denied') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700">
          <ShieldAlert className="w-3.5 h-3.5" />
          {copy.statusDenied}
        </span>
      );
    }
    if (state === 'unsupported') {
      return <span className="text-[11px] text-slate-400">{copy.statusUnsupported}</span>;
    }
    return <span className="text-[11px] font-medium text-amber-700">{copy.statusPending}</span>;
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={copy.title}
      subtitle={copy.subtitle}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            disabled={requestingAll}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
          >
            {allActionableGranted ? copy.doneBtn : copy.laterBtn}
          </button>
          {!allActionableGranted && (
            <button
              type="button"
              onClick={handleRequestAll}
              disabled={requestingAll || activeKey !== null}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              {requestingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              {requestingAll ? copy.requestingAllBtn : copy.allowAllBtn}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-600 leading-relaxed">{copy.intro}</p>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {PERMISSION_ORDER.map((key) => {
            const Icon = PERMISSION_ICONS[key];
            const state = states[key];
            const busy = activeKey === key;
            const info = copy.items[key];

            return (
              <div
                key={key}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50/60 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      state === 'granted'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : state === 'denied'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-blue-50 text-blue-900 border border-blue-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900">{info.title}</h3>
                      {renderStatusLabel(state)}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{info.desc}</p>
                  </div>
                </div>

                {key === 'notifications' && state === 'granted' ? (
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                    {testResult === 'ok' && (
                      <span className="text-[11px] font-medium text-emerald-700">
                        Notificação enviada!
                      </span>
                    )}
                    {testResult === 'fail' && (
                      <span className="text-[11px] font-medium text-amber-700">
                        Verifique o foco do SO
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleTestNotification}
                      disabled={testingNotif}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50 whitespace-nowrap"
                    >
                      {testingNotif ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BellRing className="w-3.5 h-3.5" />
                      )}
                      Testar Notificação
                    </button>
                  </div>
                ) : state !== 'granted' && state !== 'unsupported' ? (
                  <button
                    type="button"
                    onClick={() => handleRequestOne(key)}
                    disabled={requestingAll || activeKey !== null}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {state === 'denied' ? copy.retryBtn : copy.allowOneBtn}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        {hasDenied && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2.5 leading-relaxed">
            <p className="font-semibold">
              {notifDenied && inIframe
                ? 'As notificações estão restritas dentro da janela incorporada:'
                : copy.blockedHint}
            </p>
            {notifDenied && (
              <ol className="list-decimal pl-4 space-y-1 text-[11px] text-amber-900">
                {inIframe ? (
                  <>
                    <li>Os navegadores modernos impedem o pedido de notificações dentro de pré-visualizações em iframe.</li>
                    <li>Abra a aplicação num separador independente ou instale-a como PWA e clique em <strong>Permitir Notificações</strong>.</li>
                  </>
                ) : (
                  <>
                    <li>Clique no ícone de <strong>cadeado / definições do site</strong> à esquerda do endereço na barra do navegador.</li>
                    <li>Em <strong>Notificações</strong>, altere de <em>Bloquear</em> para <strong>Permitir</strong>.</li>
                    <li>Depois clique abaixo em <strong>Actualizar Estado</strong>.</li>
                  </>
                )}
              </ol>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void refreshStates()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-lg"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualizar Estado
              </button>
              {notifDenied && inIframe && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir num Separador Independente
                </a>
              )}
            </div>
          </div>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <span>{copy.privacyNote}</span>
        </p>
      </div>
    </Modal>
  );
};
