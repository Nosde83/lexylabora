import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  authorizeGoogleWorkspace,
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  getCachedGmailToken,
  useGoogleWorkspaceConnected,
} from '../firebase';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';

interface TwoFactorEmailGateProps {
  user: User;
  onVerified: () => void;
  onSignOut: () => void;
}

export function TwoFactorEmailGate({ user, onVerified, onSignOut }: TwoFactorEmailGateProps) {
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [sentInfo, setSentInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsGmailConnect, setNeedsGmailConnect] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const autoTriggeredRef = useRef(false);
  const gmailConnected = useGoogleWorkspaceConnected();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((c) => (c > 1 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const sendOtpCode = useCallback(
    async (explicitGmailToken?: string | null) => {
      setSending(true);
      setError(null);
      try {
        const idToken = await user.getIdToken();
        const gmailToken = explicitGmailToken ?? getCachedGmailToken();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        };
        if (gmailToken) {
          headers['X-Gmail-Token'] = gmailToken;
        }
        const resp = await fetch('/api/auth/2fa/send', {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          sent?: boolean;
          maskedEmail?: string;
          needsGmailConnect?: boolean;
          error?: string;
        };

        if (!resp.ok) {
          if (data.needsGmailConnect || resp.status === 428) {
            setNeedsGmailConnect(true);
            setError(
              'Autorize a ligação Gmail abaixo para enviarmos o código de 6 dígitos para o seu e-mail.'
            );
            return;
          }
          setError(data.error || 'Não foi possível enviar o código de verificação.');
          return;
        }

        setNeedsGmailConnect(false);
        setSentInfo(
          `Código de 6 dígitos enviado para ${data.maskedEmail || user.email || 'o seu e-mail'}.`
        );
        setCooldown(30);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro de comunicação ao enviar código.');
      } finally {
        setSending(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (autoTriggeredRef.current) return;
    autoTriggeredRef.current = true;
    void sendOtpCode();
  }, [sendOtpCode]);

  const handleConnectGmailAndSend = async () => {
    setSending(true);
    setError(null);
    try {
      const accessToken = gmailConnected
        ? await ensureWorkspaceGmailToken(user.email || undefined, true)
        : (await authorizeGoogleWorkspace(user.email || undefined)).accessToken;
      if (!accessToken) {
        setError('Não foi obtida autorização Gmail. Tente novamente.');
        setSending(false);
        return;
      }
      await sendOtpCode(accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Autorização Gmail cancelada.');
      setSending(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.replace(/\D/g, '');
    if (clean.length !== 6) {
      setError('Introduza os 6 dígitos do código recebido no seu e-mail.');
      return;
    }
    setVerifying(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/auth/2fa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ code: clean }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        verified?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.verified) {
        setError(data.error || 'Código inválido ou expirado.');
        return;
      }
      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na validação do código.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-start justify-center pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xs p-6 sm:p-7 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-[22%] overflow-hidden bg-white shadow-sm ring-1 ring-slate-200 shrink-0 p-0.5 flex items-center justify-center">
            <img
              src={LEXLABORA_LOGO_URL}
              alt="Lexylabora"
              className="w-full h-full object-contain scale-[1.04]"
            />
          </div>
          <div>
            <h1 className="font-display font-bold text-lg text-slate-900">
              Verificação em Dois Passos (2FA)
            </h1>
            <p className="text-xs text-slate-500 font-mono truncate">{user.email}</p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-950 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
          <span>
            Introduza o código de 6 dígitos enviado para o seu endereço de e-mail para aceder à
            plataforma.
          </span>
        </div>

        {sentInfo && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{sentInfo}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {needsGmailConnect && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={sending}
              onClick={handleConnectGmailAndSend}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              {gmailConnected ? 'Enviar Código por Gmail' : 'Autorizar Gmail e Enviar Código'}
            </button>
            {gmailConnected && (
              <div className="flex items-center justify-between px-1 text-[11px] text-slate-600">
                <span className="text-emerald-700 font-semibold">Gmail conectado</span>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => disconnectGoogleWorkspace()}
                  className="text-slate-600 hover:text-slate-900 underline"
                >
                  Desconectar
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Código de Verificação (6 dígitos)
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-full text-center font-mono text-2xl tracking-[0.4em] py-3 px-4 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
          </div>

          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
          >
            {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
            Confirmar Código
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            disabled={sending || cooldown > 0}
            onClick={() => void sendOtpCode()}
            className="inline-flex items-center gap-1.5 font-medium text-blue-900 hover:underline disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {cooldown > 0 ? `Reenviar (${cooldown}s)` : 'Reenviar código'}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 font-medium text-slate-500 hover:text-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            Terminar Sessão
          </button>
        </div>
      </div>
    </div>
  );
}
