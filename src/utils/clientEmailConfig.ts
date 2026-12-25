import { useEffect, useState } from 'react';
import {
  auth,
  authorizeGoogleWorkspace,
  clearCachedWorkspaceToken,
  ensureWorkspaceGmailToken,
  getCachedGmailToken,
  isGoogleWorkspaceConnected,
} from '../firebase';
import {
  sendGmailNotification,
  type GmailAttachment,
  type GmailCtaButton,
} from './gmail';

export type ClientEmailChannel = 'gmail_oauth' | 'custom_smtp';

export interface ClientEmailSenderConfig {
  channel: ClientEmailChannel;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  senderEmail: string;
  senderName: string;
  replyTo: string;
  hasPassword: boolean;
  verifiedAt: string;
  updatedAtIso: string;
}

export interface SmtpProviderPreset {
  id: string;
  label: string;
  host: string;
  port: number;
  secure: boolean;
  hint: string;
}

export const ALLOWED_SMTP_PORTS = [587, 465, 2525, 2587, 25, 26] as const;

export const SMTP_PROVIDER_PRESETS: SmtpProviderPreset[] = [
  {
    id: 'microsoft365',
    label: 'Outlook / Microsoft 365',
    host: 'smtp.office365.com',
    port: 587,
    secure: false,
    hint: 'Use o seu e-mail corporativo e uma Palavra-passe de Aplicação (com Authenticated SMTP activo).',
  },
  {
    id: 'cpanel',
    label: 'cPanel / Domínio Próprio',
    host: '',
    port: 465,
    secure: true,
    hint: 'Normalmente mail.seudominio.co.ao na porta 465 (SSL/TLS) ou 587 (STARTTLS).',
  },
  {
    id: 'zoho',
    label: 'Zoho Mail',
    host: 'smtp.zoho.com',
    port: 465,
    secure: true,
    hint: 'Use smtp.zoho.com (ou smtp.zoho.eu) na porta 465 com Palavra-passe de Aplicação Zoho.',
  },
  {
    id: 'fastmail',
    label: 'Fastmail',
    host: 'smtp.fastmail.com',
    port: 465,
    secure: true,
    hint: 'Crie uma App Password com permissão SMTP nas definições de privacidade do Fastmail.',
  },
  {
    id: 'gmail_smtp',
    label: 'Gmail / Google Workspace SMTP',
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    hint: 'Requer Verificação em 2 Passos activa e uma Palavra-passe de Aplicação de 16 caracteres.',
  },
  {
    id: 'yahoo',
    label: 'Yahoo Mail',
    host: 'smtp.mail.yahoo.com',
    port: 465,
    secure: true,
    hint: 'Requer uma Palavra-passe de Aplicação gerada na segurança da conta Yahoo.',
  },
];

export const DEFAULT_CLIENT_EMAIL_CONFIG: ClientEmailSenderConfig = {
  channel: 'gmail_oauth',
  smtpHost: '',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: '',
  senderEmail: '',
  senderName: '',
  replyTo: '',
  hasPassword: false,
  verifiedAt: '',
  updatedAtIso: '',
};

export function parseClientEmailConfigJson(raw?: string | null): ClientEmailSenderConfig {
  if (!raw || typeof raw !== 'string') {
    return { ...DEFAULT_CLIENT_EMAIL_CONFIG };
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const channel: ClientEmailChannel =
      parsed.channel === 'custom_smtp' ? 'custom_smtp' : 'gmail_oauth';
    const rawPort = Number(parsed.smtpPort);
    const smtpPort = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 587;
    const encryptedPass = typeof parsed.encryptedPass === 'string' ? parsed.encryptedPass : '';
    return {
      channel,
      smtpHost: typeof parsed.smtpHost === 'string' ? parsed.smtpHost.trim() : '',
      smtpPort,
      smtpSecure: typeof parsed.smtpSecure === 'boolean' ? parsed.smtpSecure : smtpPort === 465,
      smtpUser: typeof parsed.smtpUser === 'string' ? parsed.smtpUser.trim() : '',
      senderEmail: typeof parsed.senderEmail === 'string' ? parsed.senderEmail.trim().toLowerCase() : '',
      senderName: typeof parsed.senderName === 'string' ? parsed.senderName.trim() : '',
      replyTo: typeof parsed.replyTo === 'string' ? parsed.replyTo.trim().toLowerCase() : '',
      hasPassword: Boolean(encryptedPass) || Boolean(parsed.hasPassword),
      verifiedAt: typeof parsed.verifiedAt === 'string' ? parsed.verifiedAt : '',
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : '',
    };
  } catch {
    return { ...DEFAULT_CLIENT_EMAIL_CONFIG };
  }
}

export function isCustomSmtpReady(config: ClientEmailSenderConfig): boolean {
  return Boolean(
    config.smtpHost &&
      config.smtpPort &&
      config.smtpUser &&
      config.senderEmail &&
      config.hasPassword
  );
}

export interface ActiveClientEmailWorkspaceState {
  workspaceOwnerId: string;
  configJson: string;
  config: ClientEmailSenderConfig;
}

let activeWorkspaceState: ActiveClientEmailWorkspaceState = {
  workspaceOwnerId: '',
  configJson: '',
  config: { ...DEFAULT_CLIENT_EMAIL_CONFIG },
};

const listeners = new Set<() => void>();

export function setActiveClientEmailWorkspace(params: {
  workspaceOwnerId: string;
  configJson?: string | null;
}): void {
  const nextOwner = (params.workspaceOwnerId || '').trim();
  const nextJson = (params.configJson || '').trim();
  if (
    activeWorkspaceState.workspaceOwnerId === nextOwner &&
    activeWorkspaceState.configJson === nextJson
  ) {
    return;
  }
  activeWorkspaceState = {
    workspaceOwnerId: nextOwner,
    configJson: nextJson,
    config: parseClientEmailConfigJson(nextJson),
  };
  listeners.forEach((fn) => fn());
}

export function getActiveClientEmailWorkspace(): ActiveClientEmailWorkspaceState {
  return activeWorkspaceState;
}

export function useActiveClientEmailWorkspace(): ActiveClientEmailWorkspaceState {
  const [state, setState] = useState<ActiveClientEmailWorkspaceState>(() => activeWorkspaceState);
  useEffect(() => {
    setState(activeWorkspaceState);
    const onChange = () => setState(activeWorkspaceState);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);
  return state;
}

export function isCustomSmtpActive(
  state: ActiveClientEmailWorkspaceState = activeWorkspaceState
): boolean {
  return Boolean(
    state.workspaceOwnerId &&
      state.config.channel === 'custom_smtp' &&
      isCustomSmtpReady(state.config)
  );
}

export async function prepareClientEmailConfigOnServer(
  idToken: string,
  payload: {
    workspaceOwnerId: string;
    channel: ClientEmailChannel;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    smtpPassword?: string;
    clearPassword?: boolean;
    senderEmail: string;
    senderName: string;
    replyTo?: string;
    verifiedAt?: string;
  }
): Promise<{
  emailSenderConfigJson: string;
  config: ClientEmailSenderConfig;
  encryptionKeyPersistent: boolean;
}> {
  const resp = await fetch('/api/client-email/prepare-config', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Falha ao validar/cifrar configuração de e-mail (HTTP ${resp.status}).`
    );
  }
  return data as {
    emailSenderConfigJson: string;
    config: ClientEmailSenderConfig;
    encryptionKeyPersistent: boolean;
  };
}

export async function testClientSmtpOnServer(
  idToken: string,
  payload: {
    workspaceOwnerId: string;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    smtpPassword?: string;
    senderEmail: string;
    senderName: string;
    replyTo?: string;
    sendTestTo?: string;
  }
): Promise<{
  ok: boolean;
  verifiedAt: string;
  testEmailSent: boolean;
  message: string;
}> {
  const resp = await fetch('/api/client-email/test', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Falha no teste de ligação SMTP (HTTP ${resp.status}).`
    );
  }
  return data as {
    ok: boolean;
    verifiedAt: string;
    testEmailSent: boolean;
    message: string;
  };
}

export async function sendClientSmtpEmail(
  idToken: string,
  payload: {
    workspaceOwnerId: string;
    to: string[];
    cc?: string[];
    replyTo?: string;
    subject: string;
    bodyText: string;
    companyName: string;
    ctaButtons?: GmailCtaButton[];
    attachments?: GmailAttachment[];
  }
): Promise<{
  id: string;
  senderEmail: string;
  channel: 'custom_smtp';
}> {
  const resp = await fetch('/api/client-email/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Falha ao enviar e-mail via SMTP próprio (HTTP ${resp.status}).`
    );
  }
  return data as {
    id: string;
    senderEmail: string;
    channel: 'custom_smtp';
  };
}

export async function sendCompanyEmail(params: {
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  bodyText: string;
  companyName: string;
  ctaButtons?: GmailCtaButton[];
  attachments?: GmailAttachment[];
  autoAuthorizeGmail?: boolean;
}): Promise<{
  id: string;
  channel: ClientEmailChannel;
  senderLabel: string;
}> {
  const ws = getActiveClientEmailWorkspace();
  if (isCustomSmtpActive(ws)) {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) {
      throw new Error('Sessão expirada. Inicie sessão novamente antes de enviar.');
    }
    const res = await sendClientSmtpEmail(idToken, {
      workspaceOwnerId: ws.workspaceOwnerId,
      to: params.to,
      cc: params.cc,
      replyTo: params.replyTo,
      subject: params.subject,
      bodyText: params.bodyText,
      companyName: params.companyName,
      ctaButtons: params.ctaButtons,
      attachments: params.attachments,
    });
    return {
      id: res.id,
      channel: 'custom_smtp',
      senderLabel: `SMTP Próprio (${res.senderEmail})`,
    };
  }

  const allowInteractiveAuth =
    params.autoAuthorizeGmail === true ||
    (params.autoAuthorizeGmail !== false && isGoogleWorkspaceConnected());

  let token = getCachedGmailToken();
  if (!token && allowInteractiveAuth) {
    token = await ensureWorkspaceGmailToken(auth.currentUser?.email || undefined, true);
  }
  if (!token) {
    throw new Error('Autorize a sua conta Google / Gmail para enviar este e-mail.');
  }

  const sendWithToken = async (accessToken: string) => {
    const res = await sendGmailNotification({
      accessToken,
      to: params.to,
      cc: params.cc,
      replyTo: params.replyTo,
      subject: params.subject,
      bodyText: params.bodyText,
      companyName: params.companyName,
      ctaButtons: params.ctaButtons,
      attachments: params.attachments,
    });
    return {
      id: res.id,
      channel: 'gmail_oauth' as const,
      senderLabel: 'Gmail / Google Workspace',
    };
  };

  try {
    return await sendWithToken(token);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const lower = msg.toLowerCase();
    const isAuthErr =
      lower.includes('401') ||
      lower.includes('403') ||
      lower.includes('invalid credentials') ||
      lower.includes('insufficient');
    if (isAuthErr) {
      clearCachedWorkspaceToken();
      if (allowInteractiveAuth) {
        try {
          const renewed = await authorizeGoogleWorkspace(auth.currentUser?.email || undefined, {
            silentRenewal: true,
          });
          if (renewed.accessToken) {
            return await sendWithToken(renewed.accessToken);
          }
        } catch {
          // fall through to original error if renewal was cancelled or failed
        }
      }
    }
    throw err;
  }
}
