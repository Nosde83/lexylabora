import {
  auth,
  clearCachedWorkspaceToken,
  ensureWorkspaceGmailToken,
  getCachedGmailToken,
} from '../firebase';
import type {
  BillingCurrency,
  ClientSubscription,
  PaymentMethodKind,
  PlatformAdminSettings,
  PlatformBillingPublicConfig,
  SubscriptionPlan,
} from '../types';
import { sendGmailNotification, type GmailAttachment } from './gmail';

export const DEFAULT_PLATFORM_DOMAIN = 'https://lexlabora.ai.studio';
export const OFFICIAL_CORRESPONDENCE_EMAIL = 'lexlabora.ao@gmail.com';

export function resolveOfficialCorrespondenceEmail(
  settings?: Partial<PlatformAdminSettings> | null
): string {
  const configured = (settings?.correspondenceEmail || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) {
    return configured;
  }
  return OFFICIAL_CORRESPONDENCE_EMAIL;
}

export function buildAdminSettingsDocPayload(
  source: Partial<PlatformAdminSettings>,
  updatedAt: unknown
): Record<string, unknown> {
  const defaults = defaultAdminSettings();
  const cleanCorrespondence = resolveOfficialCorrespondenceEmail(source);
  const rawChannel = source.correspondenceEmailValidationChannel || '';
  const validChannel: 'gmail_smtp' | 'gmail_oauth' | 'dns_mx' | '' =
    rawChannel === 'gmail_smtp' || rawChannel === 'gmail_oauth' || rawChannel === 'dns_mx'
      ? rawChannel
      : '';

  return {
    autoNotify5Days: Boolean(source.autoNotify5Days),
    autoNotifyExpiryDay: Boolean(source.autoNotifyExpiryDay),
    senderName: (source.senderName || '').trim().slice(0, 120) || defaults.senderName,
    correspondenceEmail: cleanCorrespondence.slice(0, 120),
    correspondenceEmailValidated:
      typeof source.correspondenceEmailValidated === 'boolean'
        ? source.correspondenceEmailValidated
        : cleanCorrespondence === OFFICIAL_CORRESPONDENCE_EMAIL,
    correspondenceEmailValidatedAtIso: (source.correspondenceEmailValidatedAtIso || '')
      .trim()
      .slice(0, 40),
    correspondenceEmailValidationChannel: validChannel,
    correspondenceEmailValidatedBy: (source.correspondenceEmailValidatedBy || '')
      .trim()
      .toLowerCase()
      .slice(0, 120),
    expiry5DaysSubject:
      (source.expiry5DaysSubject || '').trim().slice(0, 200) || defaults.expiry5DaysSubject,
    expiry5DaysBody:
      (source.expiry5DaysBody || '').trim().slice(0, 25000) || defaults.expiry5DaysBody,
    expiryDaySubject:
      (source.expiryDaySubject || '').trim().slice(0, 200) || defaults.expiryDaySubject,
    expiryDayBody:
      (source.expiryDayBody || '').trim().slice(0, 25000) || defaults.expiryDayBody,
    issuerCompanyName: (source.issuerCompanyName || '').trim().slice(0, 160),
    issuerNif: (source.issuerNif || '').trim().slice(0, 40),
    issuerAddress: (source.issuerAddress || '').trim().slice(0, 240),
    issuerCity: (source.issuerCity || '').trim().slice(0, 100),
    issuerPhone: (source.issuerPhone || '').trim().slice(0, 40),
    issuerEmail: (source.issuerEmail || cleanCorrespondence).trim().slice(0, 120),
    invoiceSeries:
      (source.invoiceSeries || `FT ${new Date().getFullYear()}`).trim().slice(0, 24) ||
      `FT ${new Date().getFullYear()}`,
    nextInvoiceNumber: Math.max(
      1,
      Math.min(999999, Math.floor(Number(source.nextInvoiceNumber) || 1))
    ),
    defaultVatRate: Math.max(0, Math.min(50, Number(source.defaultVatRate ?? 14))),
    defaultWithholdingRate: Math.max(0, Math.min(50, Number(source.defaultWithholdingRate ?? 0))),
    gatewayFeePercent: Math.max(0, Math.min(30, Number(source.gatewayFeePercent ?? 2.5))),
    usdToAoaRate: Math.max(1, Math.min(100000, Number(source.usdToAoaRate ?? 920))),
    eurToAoaRate: Math.max(1, Math.min(100000, Number(source.eurToAoaRate ?? 1000))),
    invoiceFooterNote: (source.invoiceFooterNote || '').trim().slice(0, 600),
    externalPushEnabled: source.externalPushEnabled !== false,
    updatedAt,
  };
}

export function todayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIso(baseIso: string, days: number): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso : todayLocalIso();
  const [y, m, d] = safeBase.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function daysUntilExpiry(expiresAtIso: string, referenceIso = todayLocalIso()): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresAtIso)) return -1;
  const [ey, em, ed] = expiresAtIso.split('-').map(Number);
  const [ry, rm, rd] = referenceIso.split('-').map(Number);
  const expUtc = Date.UTC(ey, em - 1, ed);
  const refUtc = Date.UTC(ry, rm - 1, rd);
  return Math.round((expUtc - refUtc) / 86_400_000);
}

export function formatIsoDatePt(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatMoney(amount: number, currency: BillingCurrency = 'AOA'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'AOA') {
    return `${safe.toLocaleString('pt-AO', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })} Kz`;
  }
  if (currency === 'USD') {
    return `$${safe.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `€${safe.toLocaleString('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getPaymentMethodLabel(method: PaymentMethodKind): string {
  switch (method) {
    case 'paypay':
      return 'PayPay AO';
    case 'multicaixa_express':
      return 'Multicaixa Express';
    case 'referencia_bancaria':
      return 'Referência Bancária';
    case 'transferencia_iban':
      return 'Transferência IBAN';
    default:
      return 'Registo Manual';
  }
}

export function getEffectiveClientAccess(
  sub: ClientSubscription | null,
  billingConfig?: PlatformBillingPublicConfig | null
): {
  blocked: boolean;
  expired: boolean;
  daysLeft: number;
  effectiveStatus: 'trial' | 'active' | 'expired' | 'blocked';
  reason: string;
} {
  if (!sub) {
    return {
      blocked: false,
      expired: false,
      daysLeft: 999,
      effectiveStatus: 'active',
      reason: '',
    };
  }

  let effectiveExpiresAt = sub.expiresAt;
  if (sub.selfRegistered && sub.expiresAtTs && typeof sub.expiresAtTs === 'object') {
    const maybeTs = sub.expiresAtTs as { toDate?: () => Date };
    if (typeof maybeTs.toDate === 'function') {
      const tsDate = maybeTs.toDate();
      const tsIso = `${tsDate.getUTCFullYear()}-${String(tsDate.getUTCMonth() + 1).padStart(
        2,
        '0'
      )}-${String(tsDate.getUTCDate()).padStart(2, '0')}`;
      if (tsIso < effectiveExpiresAt) {
        effectiveExpiresAt = tsIso;
      }
    }
  }

  const daysLeft = daysUntilExpiry(effectiveExpiresAt);
  const graceDays = Math.max(0, billingConfig?.gracePeriodDays ?? 0);
  const autoBlock = billingConfig?.autoBlockExpired ?? true;

  if (sub.status === 'blocked') {
    return {
      blocked: true,
      expired: daysLeft < 0,
      daysLeft,
      effectiveStatus: 'blocked',
      reason:
        sub.blockReason ||
        'O acesso à sua conta foi suspenso pela administração da Lexylabora.',
    };
  }

  if (sub.status === 'expired' || daysLeft < -graceDays) {
    return {
      blocked: autoBlock || sub.status === 'expired',
      expired: true,
      daysLeft,
      effectiveStatus: 'expired',
      reason:
        sub.blockReason ||
        `O seu período de subscrição (${sub.planName}) terminou em ${formatIsoDatePt(
          effectiveExpiresAt
        )}.`,
    };
  }

  return {
    blocked: false,
    expired: daysLeft < 0,
    daysLeft,
    effectiveStatus: sub.status === 'trial' ? 'trial' : 'active',
    reason: '',
  };
}

export function defaultBillingPublicConfig(
  supportEmail = OFFICIAL_CORRESPONDENCE_EMAIL
): PlatformBillingPublicConfig {
  const effectiveSupportEmail = (supportEmail || OFFICIAL_CORRESPONDENCE_EMAIL).trim();
  return {
    id: 'billing_public',
    platformDomain: DEFAULT_PLATFORM_DOMAIN,
    supportEmail: effectiveSupportEmail,
    supportPhone: '+244 900 000 000',
    supportWhatsApp: '+244 900 000 000',
    defaultTrialDays: 15,
    gracePeriodDays: 0,
    autoBlockExpired: true,
    paypayEnabled: true,
    paypayPhone: '',
    paypayMerchantName: 'Lexylabora — Gestão Laboral',
    paypayMerchantId: '',
    multicaixaEnabled: true,
    bankTransferEnabled: true,
    multicaixaPhone: '',
    bankName: 'BAI / BFA',
    bankIban: '',
    bankAccountHolder: 'Lexylabora — Gestão Laboral',
    paymentInstructions:
      'Efectue o pagamento via PayPay AO, Multicaixa Express ou Transferência IBAN e envie o comprovativo para o nosso suporte indicando o e-mail da conta para activação imediata.',
    issuerCompanyName: 'Multimetas, Lda. — Lexylabora',
    issuerNif: '5000000000',
    issuerAddress: 'Luanda, República de Angola',
    issuerCity: 'Luanda',
    issuerPhone: '+244 900 000 000',
    issuerEmail: effectiveSupportEmail,
    invoiceSeries: `FT ${new Date().getFullYear()}`,
    defaultVatRate: 14,
    invoiceFooterNote:
      'Processado por sistema informático Lexylabora · Documento válido para efeitos de facturação e controlo de subscrição.',
  };
}

export function defaultAdminSettings(): PlatformAdminSettings {
  return {
    id: 'admin_settings',
    autoNotify5Days: true,
    autoNotifyExpiryDay: true,
    senderName: 'Lexylabora — Gestão de Subscrições',
    correspondenceEmail: OFFICIAL_CORRESPONDENCE_EMAIL,
    correspondenceEmailValidated: true,
    correspondenceEmailValidatedAtIso: '',
    correspondenceEmailValidationChannel: 'dns_mx',
    correspondenceEmailValidatedBy: '',
    expiry5DaysSubject: 'Aviso Lexylabora: O seu plano {{plano}} expira em {{dias_restantes}} dia(s)',
    expiry5DaysBody: [
      'Exmo.(a) Sr.(a) {{nome}},',
      '',
      'Informamos que o período contratado do plano {{plano}} da conta {{empresa}} na plataforma Lexylabora termina no dia {{expira_em}} (faltam {{dias_restantes}} dia(s)).',
      '',
      'Para evitar qualquer interrupção no acesso aos seus processos disciplinares, advertências e cálculos de fecho de contas, recomendamos que proceda à renovação antes da data de expiração.',
      '',
      'Aceda directamente em: {{dominio}}',
      '',
      'Com os melhores cumprimentos,',
      'Equipa Lexylabora',
    ].join('\n'),
    expiryDaySubject: 'Lexylabora: O seu plano {{plano}} expira hoje ({{expira_em}})',
    expiryDayBody: [
      'Exmo.(a) Sr.(a) {{nome}},',
      '',
      'O período pago do seu plano {{plano}} ({{empresa}}) na plataforma Lexylabora expira hoje, dia {{expira_em}}.',
      '',
      'Após o término do dia de hoje, o acesso à conta será bloqueado automaticamente até que a renovação seja confirmada. Todos os seus dados e processos permanecem guardados em segurança.',
      '',
      'Renove já em: {{dominio}}',
      '',
      'Com os melhores cumprimentos,',
      'Equipa Lexylabora',
    ].join('\n'),
    issuerCompanyName: 'Multimetas, Lda — Lexylabora',
    issuerNif: '5000000000',
    issuerAddress: 'Luanda, República de Angola',
    issuerCity: 'Luanda',
    issuerPhone: '+244 900 000 000',
    issuerEmail: OFFICIAL_CORRESPONDENCE_EMAIL,
    invoiceSeries: `FT ${new Date().getFullYear()}`,
    nextInvoiceNumber: 1,
    defaultVatRate: 14,
    defaultWithholdingRate: 0,
    gatewayFeePercent: 2.5,
    usdToAoaRate: 920,
    eurToAoaRate: 1000,
    invoiceFooterNote:
      'Processado por sistema informático Lexylabora · Documento válido para efeitos de controlo de subscrição SaaS.',
    externalPushEnabled: true,
  };
}

export function defaultStarterPlans(): Omit<SubscriptionPlan, 'id' | 'createdAt' | 'updatedAt'>[] {
  return [
    {
      name: 'Profissional Mensal',
      description: 'Ideal para PMEs e departamentos de Recursos Humanos em crescimento.',
      priceAmount: 35000,
      currency: 'AOA',
      durationDays: 30,
      maxEmployees: 150,
      paypayProductCode: '',
      features: [
        'Base de dados até 150 trabalhadores',
        'Processos disciplinares e advertências (Conforme Legislação Laboral Vigente)',
        'Assinatura electrónica de advertências e convocatórias',
        'Fecho de contas A4 com rascunhos automáticos',
      ],
      allowedMenus: [
        'inicio',
        'base_dados',
        'portal_trabalhador',
        'documentos',
        'advertencias',
        'processos',
        'fecho_contas',
        'definicoes',
      ],
      allowedAiEngines: ['offline', 'gemini'],
      allowLexinaChatbot: true,
      active: true,
      highlight: false,
    },
    {
      name: 'Empresarial Trimestral',
      description: 'Acesso completo por 90 dias com poupança e suporte prioritário.',
      priceAmount: 95000,
      currency: 'AOA',
      durationDays: 90,
      maxEmployees: 500,
      paypayProductCode: '',
      features: [
        'Até 500 trabalhadores e múltiplos instrutores',
        'Todos os módulos jurídicos Conforme Legislação Laboral Vigente',
        'Emissão de 32 documentos de RH com entrada por voz',
        'Sistema Offline Inteligente com leitura de áudio, texto e Legislação',
        'Suporte prioritário por e-mail e WhatsApp',
      ],
      allowedMenus: [
        'inicio',
        'base_dados',
        'portal_trabalhador',
        'documentos',
        'advertencias',
        'processos',
        'fecho_contas',
        'atribuicoes',
        'relatorios',
        'definicoes',
      ],
      allowedAiEngines: ['offline', 'gemini', 'other_external'],
      allowLexinaChatbot: true,
      active: true,
      highlight: true,
    },
    {
      name: 'Corporativo Anual',
      description: 'Licença anual completa para grandes empresas e grupos económicos.',
      priceAmount: 340000,
      currency: 'AOA',
      durationDays: 365,
      maxEmployees: 0,
      paypayProductCode: '',
      features: [
        'Trabalhadores e instrutores ilimitados',
        'Emissão ilimitada de documentos de RH e processos disciplinares',
        'Relatórios de compliance e auditoria avançada',
        'Acompanhamento dedicado na implementação',
        'Desconto anual garantido',
      ],
      allowedMenus: [
        'inicio',
        'base_dados',
        'portal_trabalhador',
        'documentos',
        'advertencias',
        'processos',
        'fecho_contas',
        'atribuicoes',
        'relatorios',
        'definicoes',
      ],
      allowedAiEngines: ['offline', 'gemini', 'other_external'],
      allowLexinaChatbot: true,
      active: true,
      highlight: false,
    },
  ];
}

export function interpolateClientTemplate(
  template: string,
  client: Pick<ClientSubscription, 'clientName' | 'companyName' | 'email' | 'planName' | 'expiresAt'>,
  domain = DEFAULT_PLATFORM_DOMAIN
): string {
  const daysLeft = Math.max(0, daysUntilExpiry(client.expiresAt));
  return template
    .replace(/\{\{\s*nome\s*\}\}/gi, client.clientName || client.email)
    .replace(/\{\{\s*empresa\s*\}\}/gi, client.companyName || client.clientName || 'a sua organização')
    .replace(/\{\{\s*email\s*\}\}/gi, client.email)
    .replace(/\{\{\s*plano\s*\}\}/gi, client.planName || 'Lexylabora')
    .replace(/\{\{\s*expira_em\s*\}\}/gi, formatIsoDatePt(client.expiresAt))
    .replace(/\{\{\s*dias_restantes\s*\}\}/gi, String(daysLeft))
    .replace(/\{\{\s*dominio\s*\}\}/gi, domain || DEFAULT_PLATFORM_DOMAIN);
}

async function getBearerIdToken(): Promise<string> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Sessão não autenticada.');
  }
  return current.getIdToken();
}

export interface BillingServerStatus {
  paypayGatewayConfigured: boolean;
  gmailSmtpConfigured?: boolean;
  officialCorrespondenceEmail?: string;
  effectiveGmailUser?: string;
  appUrl: string;
}

export type IntegrationSecretKey =
  | 'PAYPAY_API_URL'
  | 'PAYPAY_PARTNER_ID'
  | 'PAYPAY_SALE_PRODUCT_CODE'
  | 'PAYPAY_PRIVATE_KEY'
  | 'GMAIL_USER'
  | 'GMAIL_APP_PASSWORD';

export interface AdminIntegrationSecretItem {
  key: IntegrationSecretKey;
  configured: boolean;
  source: 'admin' | 'env' | 'none';
  maskedPreview: string;
}

export interface AdminIntegrationSecretsStatus {
  items: AdminIntegrationSecretItem[];
  paypayGatewayConfigured: boolean;
  gmailSmtpConfigured: boolean;
  officialCorrespondenceEmail?: string;
  effectiveGmailUser?: string;
  appliedCount?: number;
  clearedCount?: number;
}

export interface CorrespondenceEmailStatus {
  officialSenderEmail: string;
  configuredGmailUser: string;
  gmailSmtpConfigured: boolean;
  matchesOfficialEmail: boolean;
}

export interface CorrespondenceValidationResult {
  valid: boolean;
  fullyAuthenticated: boolean;
  senderEmail: string;
  mxVerified: boolean;
  mxHosts: string[];
  smtpVerified: boolean;
  smtpError: string;
  oauthVerified: boolean;
  oauthAccountEmail: string;
  needsAppPassword: boolean;
  channel: 'gmail_smtp' | 'gmail_oauth' | 'dns_mx';
  testEmailSent: boolean;
  testRecipient: string;
  messageId: string;
  validatedAtIso: string;
  validatedBy: string;
  message: string;
}

export async function fetchBillingStatus(): Promise<BillingServerStatus> {
  const idToken = await getBearerIdToken();
  const resp = await fetch('/api/billing/status', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Não foi possível verificar o estado de facturação.');
  }
  return data as BillingServerStatus;
}

export async function fetchAdminIntegrationSecrets(): Promise<AdminIntegrationSecretsStatus> {
  const idToken = await getBearerIdToken();
  const resp = await fetch('/api/admin/integrations/secrets', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Não foi possível carregar o estado das variáveis de integração.');
  }
  return data as AdminIntegrationSecretsStatus;
}

export async function applyAdminIntegrationSecrets(params: {
  values: Partial<Record<IntegrationSecretKey, string>>;
  clearKeys?: IntegrationSecretKey[];
}): Promise<AdminIntegrationSecretsStatus> {
  const idToken = await getBearerIdToken();
  const resp = await fetch('/api/admin/integrations/secrets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Não foi possível aplicar as variáveis de integração.');
  }
  return data as AdminIntegrationSecretsStatus;
}

export async function fetchCorrespondenceEmailStatus(): Promise<CorrespondenceEmailStatus> {
  const idToken = await getBearerIdToken();
  const resp = await fetch('/api/admin/correspondence/status', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Não foi possível consultar o estado do e-mail de correspondência.');
  }
  return data as CorrespondenceEmailStatus;
}

export async function validateCorrespondenceEmail(params?: {
  senderEmail?: string;
  sendTestTo?: string;
  senderName?: string;
  gmailAccessToken?: string | null;
}): Promise<CorrespondenceValidationResult> {
  const idToken = await getBearerIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };
  const gmailToken = params?.gmailAccessToken || getCachedGmailToken();
  if (gmailToken) {
    headers['X-Gmail-Token'] = gmailToken;
  }

  const resp = await fetch('/api/admin/correspondence/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      senderEmail: (params?.senderEmail || OFFICIAL_CORRESPONDENCE_EMAIL).trim().toLowerCase(),
      sendTestTo: (params?.sendTestTo || '').trim().toLowerCase(),
      senderName: params?.senderName || 'Lexylabora — Correspondência Oficial',
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || 'Falha ao validar o e-mail de correspondência.');
  }
  return data as CorrespondenceValidationResult;
}

export async function ensureAdminGmailToken(
  adminEmail?: string,
  interactive = true
): Promise<string | null> {
  return ensureWorkspaceGmailToken(adminEmail || auth.currentUser?.email || undefined, interactive);
}

export async function sendAdminGmail(params: {
  to: string;
  subject: string;
  bodyText: string;
  senderName?: string;
  senderEmail?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  adminEmail?: string;
  accessToken?: string;
  interactive?: boolean;
  preferSmtp?: boolean;
  attachments?: GmailAttachment[];
}): Promise<{ provider: 'gmail' | 'gmail_smtp'; messageId: string; senderEmail: string }> {
  const officialSender = (params.senderEmail || OFFICIAL_CORRESPONDENCE_EMAIL).trim().toLowerCase();

  // 1. Prefer server-side Gmail SMTP so every client email is dispatched directly From: lexlabora.ao@gmail.com
  if (params.preferSmtp !== false && auth.currentUser) {
    try {
      const idToken = await getBearerIdToken();
      const smtpResp = await fetch('/api/admin/correspondence/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: params.to,
          subject: params.subject,
          bodyText: params.bodyText,
          senderName: params.senderName || 'Lexylabora',
          replyTo: officialSender,
          ctaLabel: params.ctaLabel,
          ctaUrl: params.ctaUrl,
          attachments: params.attachments,
        }),
      });
      const smtpData = await smtpResp.json().catch(() => ({}));
      if (smtpResp.ok && smtpData?.sent) {
        return {
          provider: 'gmail_smtp',
          messageId: String(smtpData.messageId || 'sent'),
          senderEmail: String(smtpData.senderEmail || officialSender).toLowerCase(),
        };
      }
      // If SMTP is configured but rejected credentials/delivery and no OAuth token is cached, surface the clear SMTP error
      if (smtpResp.status !== 428 && !params.accessToken && !getCachedGmailToken() && !params.interactive) {
        throw new Error(
          smtpData?.error || 'Falha ao enviar correspondência via servidor Gmail SMTP.'
        );
      }
    } catch (err) {
      if (!params.accessToken && !getCachedGmailToken() && !params.interactive) {
        throw err;
      }
      // Fall through to Gmail OAuth fallback when SMTP is not yet configured or interactive fallback is permitted
    }
  }

  // 2. Fallback to authorized Gmail OAuth session, always preserving Reply-To: lexlabora.ao@gmail.com
  const gmailToken =
    params.accessToken ||
    (await ensureAdminGmailToken(params.adminEmail, params.interactive ?? true));

  if (!gmailToken) {
    throw new Error(
      `Configure GMAIL_APP_PASSWORD para ${officialSender} ou autorize a conta Gmail para enviar correspondência aos clientes.`
    );
  }

  const dispatchWithToken = async (token: string) =>
    sendGmailNotification({
      accessToken: token,
      to: [params.to],
      replyTo: officialSender,
      subject: params.subject,
      bodyText: params.bodyText,
      companyName: params.senderName || 'Lexylabora',
      ctaButtons:
        params.ctaLabel && params.ctaUrl
          ? [{ label: params.ctaLabel, url: params.ctaUrl, variant: 'primary' }]
          : undefined,
      attachments: params.attachments,
    });

  let res: { id: string };
  try {
    res = await dispatchWithToken(gmailToken);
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
      if (!params.accessToken && (params.interactive ?? true)) {
        const renewed = await ensureAdminGmailToken(params.adminEmail, true);
        if (renewed) {
          res = await dispatchWithToken(renewed);
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  return {
    provider: 'gmail',
    messageId: res.id,
    senderEmail: officialSender,
  };
}

export interface PayPayPaymentSession {
  mode: 'gateway' | 'direct';
  orderNo: string;
  paymentUrl?: string;
  qrCode?: string;
}

export async function createPayPayPaymentSession(params: {
  planName: string;
  amount: number;
  currency: BillingCurrency;
  paypayProductCode?: string;
}): Promise<PayPayPaymentSession> {
  const idToken = await getBearerIdToken();
  const resp = await fetch('/api/billing/paypay/create-payment', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.orderNo) {
    throw new Error(data?.error || 'Não foi possível iniciar o pagamento PayPay AO.');
  }
  return data as PayPayPaymentSession;
}
