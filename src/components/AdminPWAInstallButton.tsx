import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AdminPWAInstallButtonProps {
  onInstalled?: () => void;
  variant?: 'dark' | 'light';
}

function buildAdminPcPwaLauncherHtml(adminUrl: string): string {
  const safeUrl = adminUrl.replace(/[<>"'`]/g, '');
  return `<!doctype html>
<html lang="pt-AO">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="refresh" content="1;url=${safeUrl}" />
    <title>Lexylabora Admin (LexxAdmin) — Instalador PWA para PC</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #0d1629;
        color: #f8fafc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        padding: 24px;
      }
      .card {
        max-width: 480px;
        width: 100%;
        background: #111c33;
        border: 1px solid rgba(148, 163, 184, 0.2);
        border-radius: 16px;
        padding: 28px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      }
      h1 { font-size: 20px; margin: 0 0 8px; }
      p { font-size: 13px; line-height: 1.6; color: #cbd5e1; margin: 0 0 18px; }
      a.btn {
        display: inline-block;
        width: 100%;
        box-sizing: border-box;
        text-align: center;
        padding: 12px 16px;
        border-radius: 10px;
        background: #f59e0b;
        color: #0f172a;
        font-weight: 700;
        font-size: 13px;
        text-decoration: none;
      }
      .hint {
        margin-top: 16px;
        font-size: 12px;
        color: #94a3b8;
        border-top: 1px solid rgba(148, 163, 184, 0.15);
        padding-top: 14px;
      }
      code { color: #e2e8f0; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Lexylabora Admin — PWA para PC</h1>
      <p>
        A abrir a consola administrativa oficial no seu navegador para concluir a instalação da
        aplicação dedicada <strong>LexxAdmin</strong> no ambiente de trabalho.
      </p>
      <a class="btn" href="${safeUrl}">Abrir Lexylabora Admin Agora</a>
      <div class="hint">
        No <strong>Google Chrome</strong> ou <strong>Microsoft Edge</strong>, clique no ícone de
        instalação na barra de endereços (ou <code>⋮ → Instalar Lexylabora Admin</code>) para fixar o
        atalho <strong>LexxAdmin</strong> no seu PC.
      </div>
    </div>
    <script>
      window.location.replace(${JSON.stringify(safeUrl)});
    </script>
  </body>
</html>
`;
}

function triggerPcPwaDownload(adminUrl: string) {
  const htmlContent = buildAdminPcPwaLauncherHtml(adminUrl);
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = 'Lexylabora-Admin-PC.html';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
}

export const AdminPWAInstallButton: React.FC<AdminPWAInstallButtonProps> = ({
  onInstalled,
  variant = 'dark',
}) => {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'pc' | 'mobile' | null>(null);
  const [mobileTab, setMobileTab] = useState<'android' | 'ios'>(isIOS ? 'ios' : 'android');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [pcDownloaded, setPcDownloaded] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const isInIframe = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const isMobileDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return /Android|iPhone|iPad|iPod/i.test(window.navigator.userAgent);
  }, []);

  const isOnAdminPathname =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

  const adminInstallUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/admin/?pwa=admin`
      : 'https://lexlabora.ai.studio/admin/?pwa=admin';

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  // Hide install button when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleSelectPC = async () => {
    setMenuOpen(false);

    // 1. If the desktop browser has a native PWA install prompt ready on /admin, trigger it immediately
    if (!isMobileDevice && isInstallable && isOnAdminPathname) {
      const accepted = await promptInstall();
      if (accepted) {
        onInstalled?.();
        return;
      }
    }

    // 2. Otherwise immediately download the standalone PC PWA installer/launcher package
    triggerPcPwaDownload(adminInstallUrl);
    setPcDownloaded(true);
    setModalMode('pc');
  };

  const handleSelectMobile = async () => {
    setMenuOpen(false);

    // If already on Android mobile Chrome/Edge on /admin with native prompt ready, install immediately
    if (isMobileDevice && !isIOS && isInstallable && isOnAdminPathname) {
      const accepted = await promptInstall();
      if (accepted) {
        onInstalled?.();
        return;
      }
    }

    setMobileTab(isIOS ? 'ios' : 'android');
    setModalMode('mobile');
  };

  const handleCopyAdminUrl = async () => {
    try {
      await navigator.clipboard.writeText(adminInstallUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div ref={menuContainerRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className={
          variant === 'light'
            ? 'inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 border border-slate-300/80 rounded-lg transition-colors whitespace-nowrap'
            : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 rounded-lg transition-colors whitespace-nowrap'
        }
        title="Instalar aplicação dedicada do Backoffice Admin (PC ou Mobile)"
      >
        <Download
          className={`w-3.5 h-3.5 shrink-0 ${variant === 'light' ? 'text-slate-700' : 'text-amber-300'}`}
        />
        <span>Baixar PWA Admin</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Platform Choice Dropdown: PC & Mobile */}
      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-50 text-slate-900"
        >
          <div className="px-3 py-1.5 border-b border-slate-100">
            <p className="text-[11px] font-semibold text-slate-500">
              Escolher dispositivo para instalar LexxAdmin
            </p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleSelectPC()}
            className="w-full text-left px-3 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-300 flex items-center justify-center shrink-0">
              <Monitor className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">PC (Computador)</p>
              <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                {isInstallable && isOnAdminPathname && !isMobileDevice
                  ? 'Instalar aplicação PWA imediatamente no PC'
                  : 'Descarregar instalador PWA para Windows / macOS'}
              </p>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleSelectMobile()}
            className="w-full text-left px-3 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5 border-t border-slate-100"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">Mobile (Android / iOS)</p>
              <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                Instalar atalho dedicado LexxAdmin no telemóvel
              </p>
            </div>
          </button>
        </div>
      )}

      {/* PC Download / Launch Confirmation Modal */}
      {modalMode === 'pc' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden text-slate-900">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl overflow-hidden border border-amber-400/40 shrink-0 bg-[#0d1629]">
                  <img
                    src="/admin-pwa-192x192.png?v=2"
                    alt="Lexylabora Admin"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <Monitor className="w-4 h-4 text-amber-300 shrink-0" />
                    <h3 className="font-display text-sm font-bold tracking-tight">
                      PWA Admin para PC
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Lexylabora Admin · Windows, macOS e Linux
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {pcDownloaded && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    Transferência iniciada: Lexylabora-Admin-PC.html
                  </p>
                  <p className="leading-relaxed text-emerald-800">
                    Abra o ficheiro descarregado no Google Chrome ou Microsoft Edge para instalar o
                    atalho dedicado <strong>LexxAdmin</strong> no ambiente de trabalho.
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-2">
                {isInIframe ? (
                  <a
                    href={adminInstallUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Abrir /admin em Separador Próprio (Instalação Directa)
                  </a>
                ) : !isOnAdminPathname ? (
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = '/admin';
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Abrir /admin para Instalação Directa no PC
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => triggerPcPwaDownload(adminInstallUrl)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descarregar Novamente para PC
                </button>
              </div>

              <ol className="space-y-2 text-xs text-slate-600 pt-1">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-slate-900">1.</span>
                  <span>
                    Abra o ficheiro <strong>Lexylabora-Admin-PC.html</strong> ou clique em abrir{' '}
                    <strong className="font-mono">/admin</strong> no Chrome ou Edge.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-slate-900">2.</span>
                  <span>
                    Clique no ícone de instalação na barra de endereços (ou <strong>⋮ → Instalar Lexylabora Admin</strong>).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-slate-900">3.</span>
                  <span>
                    A app <strong>LexxAdmin</strong> abre em janela própria, separada da app dos clientes.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="w-full py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile PWA Install Modal */}
      {modalMode === 'mobile' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden text-slate-900">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl overflow-hidden border border-amber-400/40 shrink-0 bg-[#0d1629]">
                  <img
                    src="/admin-pwa-192x192.png?v=2"
                    alt="Lexylabora Admin"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                    <h3 className="font-display text-sm font-bold tracking-tight">
                      PWA Admin para Mobile
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Instalação dedicada LexxAdmin em Android e iPhone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Direct Admin Link Copy Box */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <p className="text-[11px] font-semibold text-slate-700">
                  Endereço exclusivo do Backoffice Admin
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={adminInstallUrl}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyAdminUrl()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 transition-colors"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUrl ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>

              {/* Android / iOS Tabs */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setMobileTab('android')}
                  className={`py-1.5 font-semibold rounded-md transition-colors ${
                    mobileTab === 'android'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Android (Chrome)
                </button>
                <button
                  type="button"
                  onClick={() => setMobileTab('ios')}
                  className={`py-1.5 font-semibold rounded-md transition-colors ${
                    mobileTab === 'ios'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  iPhone / iPad (Safari)
                </button>
              </div>

              {mobileTab === 'ios' ? (
                <ol className="space-y-2.5 text-xs text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 font-semibold flex items-center justify-center shrink-0 text-[11px]">
                      1
                    </span>
                    <span className="pt-0.5 flex items-center gap-1.5 flex-wrap">
                      <Share className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      Abra o endereço <strong className="font-mono">/admin</strong> no Safari e toque em <strong>Partilhar</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 font-semibold flex items-center justify-center shrink-0 text-[11px]">
                      2
                    </span>
                    <span className="pt-0.5">
                      Deslize e toque em <strong>Adicionar ao Ecrã Principal</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 font-semibold flex items-center justify-center shrink-0 text-[11px]">
                      3
                    </span>
                    <span className="pt-0.5">
                      Confirme <strong>LexxAdmin</strong> (ícone escudo escuro) e toque em <strong>Adicionar</strong>.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 text-xs text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 font-semibold flex items-center justify-center shrink-0 text-[11px]">
                      1
                    </span>
                    <span className="pt-0.5">
                      Abra <strong className="font-mono">/admin</strong> no <strong>Google Chrome</strong> do telemóvel.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 font-semibold flex items-center justify-center shrink-0 text-[11px]">
                      2
                    </span>
                    <span className="pt-0.5">
                      Toque no menu <strong>⋮</strong> e seleccione <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã inicial</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-amber-300 font-semibold flex items-center justify-center shrink-0 text-[11px]">
                      3
                    </span>
                    <span className="pt-0.5">
                      O ícone <strong>LexxAdmin</strong> ficará instalado separadamente da aplicação dos clientes.
                    </span>
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="w-full py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
