import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Monitor,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { getEffectiveEnvironment } from '../utils/pwaIsolation';

interface WorkerPWAInstallButtonProps {
  variant?: 'sidebar' | 'topbar' | 'login' | 'card';
  companyName?: string;
  onInstalled?: () => void;
}

export const WorkerPWAInstallButton: React.FC<WorkerPWAInstallButtonProps> = ({
  variant = 'sidebar',
  companyName,
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const workerUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://lexlabora.ai.studio/worker/?pwa=worker';
    return `${window.location.origin}/worker/?pwa=worker`;
  }, []);

  if (getEffectiveEnvironment() !== 'worker') {
    return null;
  }

  const appDisplayName = companyName
    ? `${companyName} · Portal do Trabalhador`
    : 'Lexylabora — Portal do Trabalhador';

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await promptInstall();
      if (accepted) {
        onInstalled?.();
        return;
      }
    }
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(workerUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  // When already running as installed standalone PWA:
  // hide button in sidebar/topbar/login, show clean status in Settings card
  if (isInstalled) {
    if (variant !== 'card') return null;
    return (
      <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-xs text-emerald-900">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <div>
          <p className="font-semibold">Aplicação PWA Instalada</p>
          <p className="text-emerald-800/80 mt-0.5">
            Está a utilizar o Portal do Trabalhador em modo aplicação instalada (standalone).
          </p>
        </div>
      </div>
    );
  }

  let buttonEl: React.ReactNode;
  if (variant === 'card') {
    buttonEl = (
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <img
            src="/worker-pwa-192x192.png?v=3"
            alt="LexxWorker PWA"
            className="w-10 h-10 rounded-xl border border-emerald-200 shadow-xs shrink-0 object-cover"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900">
              Instalar App LexxWorker — Portal do Trabalhador (PWA)
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
              Adicione ao ecrã principal do telemóvel ou computador com o ícone dedicado{' '}
              <strong>LexxWorker</strong> para acesso instantâneo, modo offline e alertas em tempo
              real.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          {isInstallable ? 'Instalar Agora' : isIOS ? 'Instalar no iPhone' : 'Como Instalar'}
        </button>
      </div>
    );
  } else if (variant === 'login') {
    buttonEl = (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors"
      >
        <img
          src="/worker-pwa-192x192.png?v=3"
          alt=""
          aria-hidden="true"
          className="w-4 h-4 rounded-sm shrink-0 object-cover"
        />
        <span>
          {isInstallable
            ? 'Instalar Aplicação LexxWorker (PWA)'
            : isIOS
            ? 'Adicionar LexxWorker ao Ecrã Principal (iPhone / iPad)'
            : 'Instalar Portal do Trabalhador como Aplicação (PWA)'}
        </span>
      </button>
    );
  } else if (variant === 'topbar') {
    buttonEl = (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        title="Instalar LexxWorker — Portal do Trabalhador como aplicação (PWA)"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Instalar App</span>
      </button>
    );
  } else {
    buttonEl = (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 text-white transition-colors"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Instalar LexxWorker</span>
      </button>
    );
  }

  return (
    <>
      {buttonEl}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4 text-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/worker-pwa-192x192.png?v=3"
                  alt="LexxWorker PWA"
                  className="w-11 h-11 rounded-xl border border-emerald-200 shadow-xs shrink-0 object-cover"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                    {isIOS ? 'Instalar LexxWorker no iPhone / iPad' : 'Instalar LexxWorker (Trabalhador)'}
                  </h3>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{appDisplayName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <span className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                    Toque no botão <Share className="w-3.5 h-3.5 text-emerald-700 inline" />{' '}
                    <strong>Partilhar</strong> na barra inferior do Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <span className="pt-0.5">
                    Deslize para baixo e seleccione <strong>Adicionar ao Ecrã Principal</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-700 text-white font-semibold flex items-center justify-center shrink-0 text-[11px]">
                    3
                  </span>
                  <span className="pt-0.5">
                    Confirme em <strong>Adicionar</strong> e abra o ícone verde <strong>LexxWorker</strong>{' '}
                    (exclusivo do trabalhador) para activar notificações no dispositivo.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-700">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
                    Telemóvel (Android · Chrome / Edge)
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Abra o endereço <strong>/worker/</strong> no navegador, toque no menu{' '}
                    <strong>⋮</strong> e seleccione <strong>Instalar aplicação</strong> (ícone verde{' '}
                    <strong>LexxWorker</strong>).
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-emerald-700" />
                    Computador (Windows / macOS)
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    No Chrome ou Edge, clique no ícone de instalação na barra de endereços (ou{' '}
                    <strong>⋮ → Instalar LexxWorker — Portal do Trabalhador</strong>).
                  </p>
                </div>
                {!isInstallable && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                    <strong>Nota para instalações anteriores:</strong> se a barra de endereços ainda
                    mostrar <em>«Abrir na app»</em> com o ícone da app principal, abra e feche a app
                    principal uma vez (ou remova o atalho antigo em{' '}
                    <code className="font-mono font-semibold">chrome://apps</code>) para que o
                    navegador liberte o endereço <code className="font-mono font-semibold">/worker/</code>{' '}
                    e exiba o ícone verde independente do <strong>LexxWorker</strong>.
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <div className="flex-1 px-2.5 py-1.5 bg-slate-100 rounded-lg text-[11px] font-mono text-slate-700 truncate">
                {workerUrl}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const WorkerOfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs font-medium text-amber-900 flex items-center justify-center gap-2"
      role="status"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
      <span>
        Modo Offline — A mostrar os dados em cache. Novas notificações serão sincronizadas assim que
        a ligação regressar.
      </span>
    </div>
  );
};
