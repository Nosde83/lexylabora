import React, { useEffect, useMemo, useState } from 'react';
import { NumericInput } from './NumericInput';
import { compareSortValues } from './TableControls';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Bell,
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  clampNum,
  clampStr,
  safeEmailKey,
  type AdminBackofficeTab,
  type AdminHierarchyLevel,
  type PlatformAdminMember,
  type PlatformAdminRole,
  type PlatformAdminSettings,
  type PlatformBillingPublicConfig,
} from '../types';
import {
  applyAdminIntegrationSecrets,
  buildAdminSettingsDocPayload,
  fetchAdminIntegrationSecrets,
  OFFICIAL_CORRESPONDENCE_EMAIL,
  resolveOfficialCorrespondenceEmail,
  validateCorrespondenceEmail,
  type AdminIntegrationSecretsStatus,
  type BillingServerStatus,
  type CorrespondenceValidationResult,
  type IntegrationSecretKey,
} from '../utils/adminApi';
import {
  ADMIN_ROLE_META,
  ALL_ADMIN_BACKOFFICE_TABS,
  DEFAULT_TABS_BY_ADMIN_ROLE,
  logAdminAuditAction,
} from '../utils/adminBackofficeService';

const ADMIN_TAB_LABELS: Record<AdminBackofficeTab, string> = {
  clients: 'Clientes',
  plans: 'Planos',
  invoices: 'Facturação',
  payments: 'Pagamentos',
  financial_reports: 'Relatórios Financeiros',
  capacity: 'Capacidade & Consumo',
  automations: 'Automação',
  campaigns: 'Campanhas',
  support: 'Apoio Técnico',
  audit: 'Auditoria',
  settings: 'Definições',
};

const ASSIGNABLE_ADMIN_ROLES: Exclude<PlatformAdminRole, 'owner'>[] = [
  'admin',
  'financeiro',
  'comercial',
  'suporte',
];

const INTEGRATION_SECRET_FIELDS: Array<{
  key: IntegrationSecretKey;
  placeholder: string;
  helper: string;
}> = [
  {
    key: 'PAYPAY_API_URL',
    placeholder: 'https://api.paypay.ao/...',
    helper: 'Endpoint HTTPS oficial do Gateway PayPay AO',
  },
  {
    key: 'PAYPAY_PARTNER_ID',
    placeholder: 'Valor secreto',
    helper: 'Identificador de parceiro / comerciante PayPay',
  },
  {
    key: 'PAYPAY_SALE_PRODUCT_CODE',
    placeholder: 'Valor secreto',
    helper: 'Código do produto de venda PayPay AO',
  },
  {
    key: 'PAYPAY_PRIVATE_KEY',
    placeholder: 'Valor secreto',
    helper: 'Chave privada RSA ou segredo HMAC-SHA256',
  },
  {
    key: 'GMAIL_USER',
    placeholder: 'lexlabora.ao@gmail.com',
    helper: 'Conta Gmail SMTP oficial para correspondência aos clientes e códigos 2FA',
  },
  {
    key: 'GMAIL_APP_PASSWORD',
    placeholder: 'Palavra-passe de aplicação (16 caracteres)',
    helper: 'Palavra-passe de aplicação Gmail da conta lexlabora.ao@gmail.com (16 caracteres)',
  },
];

interface AdminSettingsPanelProps {
  currentUserEmail: string;
  currentUserName?: string;
  currentAdminRole?: PlatformAdminRole;
  isSuperAdmin?: boolean;
  isPlatformOwner?: boolean;
  canPermanentlyDelete?: boolean;
  platformAdmins: PlatformAdminMember[];
  adminSettings: PlatformAdminSettings;
  billingConfig: PlatformBillingPublicConfig;
  billingStatus: BillingServerStatus | null;
  checkingBillingStatus: boolean;
  gmailConnected: boolean;
  connectingGmail: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  pushEnabled: boolean;
  onRefreshBillingStatus: () => void;
  onConnectGmail: () => void;
  onDisconnectGmail?: () => void;
  onToggleExternalPush: () => void;
  onExternalNotify: (title: string, body: string) => void;
}

export const AdminSettingsPanel: React.FC<AdminSettingsPanelProps> = ({
  currentUserEmail,
  currentUserName,
  currentAdminRole = 'admin',
  isSuperAdmin = true,
  isPlatformOwner = false,
  canPermanentlyDelete = true,
  platformAdmins,
  adminSettings,
  billingConfig,
  billingStatus,
  checkingBillingStatus,
  gmailConnected,
  connectingGmail,
  pushPermission,
  pushEnabled,
  onRefreshBillingStatus,
  onConnectGmail,
  onDisconnectGmail,
  onToggleExternalPush,
  onExternalNotify,
}) => {
  const [fiscalForm, setFiscalForm] = useState<PlatformAdminSettings>(adminSettings);
  const [savingFiscal, setSavingFiscal] = useState(false);

  const [billingForm, setBillingForm] = useState<PlatformBillingPublicConfig>(billingConfig);
  const [savingBilling, setSavingBilling] = useState(false);

  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<Exclude<PlatformAdminRole, 'owner'>>('suporte');
  const [newAdminLevel, setNewAdminLevel] = useState<AdminHierarchyLevel>('nivel_2');
  const [newAdminTabs, setNewAdminTabs] = useState<AdminBackofficeTab[]>(
    DEFAULT_TABS_BY_ADMIN_ROLE.suporte
  );
  const [editingAdminId, setEditingAdminId] = useState<string | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [confirmDeleteAdminId, setConfirmDeleteAdminId] = useState<string | null>(null);
  const [adminFormError, setAdminFormError] = useState('');
  const [adminSearch, setAdminSearch] = useState('');
  const [adminFilter, setAdminFilter] = useState<'all' | 'active' | 'inactive' | 'owner'>('all');
  const [adminSort, setAdminSort] = useState<'name_asc' | 'name_desc' | 'email_asc' | 'status'>('name_asc');

  const filteredPlatformAdmins = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    const list = platformAdmins.filter((a) => {
      if (adminFilter === 'owner' && a.role !== 'owner') return false;
      if (adminFilter === 'active' && !a.active) return false;
      if (adminFilter === 'inactive' && a.active) return false;
      if (q) {
        const hay = `${a.name} ${a.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (adminSort === 'name_desc') return compareSortValues(a.name, b.name, 'desc');
      if (adminSort === 'email_asc') return compareSortValues(a.email, b.email, 'asc');
      if (adminSort === 'status') {
        const ra = a.role === 'owner' ? 0 : a.active ? 1 : 2;
        const rb = b.role === 'owner' ? 0 : b.active ? 1 : 2;
        return ra !== rb ? ra - rb : compareSortValues(a.name, b.name, 'asc');
      }
      return compareSortValues(a.name, b.name, 'asc');
    });
  }, [platformAdmins, adminSearch, adminFilter, adminSort]);

  // Server-side integration secrets (PayPay AO & Gmail SMTP)
  const [secretDrafts, setSecretDrafts] = useState<Record<IntegrationSecretKey, string>>({
    PAYPAY_API_URL: '',
    PAYPAY_PARTNER_ID: '',
    PAYPAY_SALE_PRODUCT_CODE: '',
    PAYPAY_PRIVATE_KEY: '',
    GMAIL_USER: '',
    GMAIL_APP_PASSWORD: '',
  });
  const [secretVisibility, setSecretVisibility] = useState<Record<IntegrationSecretKey, boolean>>({
    PAYPAY_API_URL: false,
    PAYPAY_PARTNER_ID: false,
    PAYPAY_SALE_PRODUCT_CODE: false,
    PAYPAY_PRIVATE_KEY: false,
    GMAIL_USER: false,
    GMAIL_APP_PASSWORD: false,
  });
  const [secretsStatus, setSecretsStatus] = useState<AdminIntegrationSecretsStatus | null>(null);
  const [loadingSecrets, setLoadingSecrets] = useState(false);
  const [applyingSecrets, setApplyingSecrets] = useState(false);
  const [secretsError, setSecretsError] = useState('');
  const [secretsFeedback, setSecretsFeedback] = useState('');

  // Official client correspondence email validation state (default: lexlabora.ao@gmail.com)
  const [correspondenceEmailDraft, setCorrespondenceEmailDraft] = useState<string>(() =>
    resolveOfficialCorrespondenceEmail(adminSettings)
  );
  const [testRecipientEmail, setTestRecipientEmail] = useState<string>(currentUserEmail);
  const [syncPublicEmails, setSyncPublicEmails] = useState<boolean>(true);
  const [validatingMode, setValidatingMode] = useState<'none' | 'validate' | 'test'>('none');
  const [validationResult, setValidationResult] = useState<CorrespondenceValidationResult | null>(
    null
  );
  const [validationError, setValidationError] = useState<string>('');

  const loadIntegrationSecretsStatus = async () => {
    setLoadingSecrets(true);
    setSecretsError('');
    try {
      const status = await fetchAdminIntegrationSecrets();
      setSecretsStatus(status);
    } catch (err) {
      setSecretsError(
        err instanceof Error ? err.message : 'Não foi possível verificar o estado das variáveis.'
      );
    } finally {
      setLoadingSecrets(false);
    }
  };

  useEffect(() => {
    void loadIntegrationSecretsStatus();
  }, []);

  const handleApplyIntegrationSecrets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecretsError('');
    setSecretsFeedback('');
    const valuesToApply: Partial<Record<IntegrationSecretKey, string>> = {};
    for (const field of INTEGRATION_SECRET_FIELDS) {
      const trimmed = (secretDrafts[field.key] || '').trim();
      if (trimmed) {
        valuesToApply[field.key] = trimmed;
      }
    }
    if (Object.keys(valuesToApply).length === 0) {
      setSecretsError('Introduza pelo menos um valor secreto antes de clicar em Aplicar.');
      return;
    }
    setApplyingSecrets(true);
    try {
      const updated = await applyAdminIntegrationSecrets({ values: valuesToApply });
      setSecretsStatus(updated);
      // Immediately clear raw secret values from browser memory after server application
      setSecretDrafts({
        PAYPAY_API_URL: '',
        PAYPAY_PARTNER_ID: '',
        PAYPAY_SALE_PRODUCT_CODE: '',
        PAYPAY_PRIVATE_KEY: '',
        GMAIL_USER: '',
        GMAIL_APP_PASSWORD: '',
      });
      setSecretsFeedback(
        `${updated.appliedCount ?? Object.keys(valuesToApply).length} variável(eis) aplicada(s) no servidor com sucesso.`
      );
      onRefreshBillingStatus();
      onExternalNotify(
        'Credenciais de integração aplicadas',
        'As variáveis PayPay AO / Gmail SMTP foram activadas no servidor com segurança.'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao aplicar variáveis de integração.';
      setSecretsError(msg);
      onExternalNotify('Erro nas variáveis de integração', msg);
    } finally {
      setApplyingSecrets(false);
    }
  };

  const handleClearRuntimeSecret = async (key: IntegrationSecretKey) => {
    setSecretsError('');
    setSecretsFeedback('');
    setApplyingSecrets(true);
    try {
      const updated = await applyAdminIntegrationSecrets({ values: {}, clearKeys: [key] });
      setSecretsStatus(updated);
      setSecretsFeedback(`Variável ${key} removida da sessão administrativa.`);
      onRefreshBillingStatus();
    } catch (err) {
      setSecretsError(err instanceof Error ? err.message : 'Erro ao limpar variável.');
    } finally {
      setApplyingSecrets(false);
    }
  };

  useEffect(() => {
    setFiscalForm(adminSettings);
    setCorrespondenceEmailDraft(resolveOfficialCorrespondenceEmail(adminSettings));
  }, [adminSettings]);

  useEffect(() => {
    setBillingForm(billingConfig);
  }, [billingConfig]);

  const handleValidateOfficialCorrespondence = async (sendTest: boolean) => {
    setValidationError('');
    const targetSender = correspondenceEmailDraft.trim().toLowerCase() || OFFICIAL_CORRESPONDENCE_EMAIL;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetSender)) {
      setValidationError('Indique um endereço de e-mail oficial válido.');
      return;
    }
    const targetTestRecipient = testRecipientEmail.trim().toLowerCase();
    if (sendTest && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetTestRecipient)) {
      setValidationError('Indique um endereço de destinatário válido para receber o e-mail de teste.');
      return;
    }

    setValidatingMode(sendTest ? 'test' : 'validate');
    try {
      const result = await validateCorrespondenceEmail({
        senderEmail: targetSender,
        sendTestTo: sendTest ? targetTestRecipient : undefined,
        senderName: fiscalForm.senderName || 'Lexylabora — Correspondência Oficial',
      });
      setValidationResult(result);

      const nextFiscal: PlatformAdminSettings = {
        ...adminSettings,
        ...fiscalForm,
        correspondenceEmail: result.senderEmail,
        correspondenceEmailValidated: result.valid,
        correspondenceEmailValidatedAtIso: result.validatedAtIso,
        correspondenceEmailValidationChannel: result.channel,
        correspondenceEmailValidatedBy: result.validatedBy || currentUserEmail,
        ...(syncPublicEmails ? { issuerEmail: result.senderEmail } : {}),
      };

      await setDoc(
        doc(db, 'platformConfig', 'admin_settings'),
        buildAdminSettingsDocPayload(nextFiscal, serverTimestamp())
      );

      if (syncPublicEmails) {
        const nextBilling: PlatformBillingPublicConfig = {
          ...billingForm,
          supportEmail: result.senderEmail,
          issuerEmail: result.senderEmail,
        };
        setBillingForm(nextBilling);
        await setDoc(
          doc(db, 'platformConfig', 'billing_public'),
          buildPublicBillingPayload(nextBilling, nextFiscal)
        );
      }

      if (result.testEmailSent && result.testRecipient) {
        await addDoc(collection(db, 'adminEmailLogs'), {
          kind: 'validation_test',
          senderEmail: result.senderEmail,
          recipientEmail: result.testRecipient,
          recipientName: currentUserName || currentUserEmail,
          subject: 'Validação Oficial de Correspondência — Lexylabora',
          status: 'sent',
          provider: 'gmail_smtp',
          errorMessage: '',
          relatedClientKey: '',
          relatedCampaignId: '',
          sentAtIso: result.validatedAtIso,
          createdAt: serverTimestamp(),
        });
      }

      void logAdminAuditAction({
        action: 'settings_updated',
        category: 'configuracoes',
        severity: 'warning',
        targetType: 'platformConfig',
        targetId: 'admin_settings',
        targetLabel: `Correspondência Oficial (${result.senderEmail})`,
        summary: result.testEmailSent
          ? `E-mail ${result.senderEmail} validado via SMTP e teste entregue em ${result.testRecipient}`
          : `E-mail de correspondência ${result.senderEmail} validado (${result.channel})`,
        details: result.message,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });

      onRefreshBillingStatus();
      void loadIntegrationSecretsStatus();
      onExternalNotify(
        result.testEmailSent
          ? 'Teste de correspondência enviado'
          : 'E-mail de correspondência validado',
        result.message
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível validar o e-mail de correspondência.';
      setValidationError(msg);
      onExternalNotify('Erro na validação do e-mail', msg);
    } finally {
      setValidatingMode('none');
    }
  };

  const buildPublicBillingPayload = (
    billing: PlatformBillingPublicConfig,
    fiscal: PlatformAdminSettings
  ) => ({
    platformDomain: clampStr(billing.platformDomain, 160) || 'https://lexlabora.ai.studio',
    supportEmail: clampStr(billing.supportEmail, 120),
    supportPhone: clampStr(billing.supportPhone, 40),
    supportWhatsApp: clampStr(billing.supportWhatsApp, 40),
    defaultTrialDays: clampNum(billing.defaultTrialDays, 0, 365, 14),
    gracePeriodDays: clampNum(billing.gracePeriodDays, 0, 30, 0),
    autoBlockExpired: Boolean(billing.autoBlockExpired),
    paypayEnabled: Boolean(billing.paypayEnabled),
    paypayPhone: clampStr(billing.paypayPhone, 40),
    paypayMerchantName: clampStr(billing.paypayMerchantName, 120),
    paypayMerchantId: clampStr(billing.paypayMerchantId, 120),
    multicaixaEnabled: Boolean(billing.multicaixaEnabled),
    bankTransferEnabled: Boolean(billing.bankTransferEnabled),
    multicaixaPhone: clampStr(billing.multicaixaPhone, 40),
    bankName: clampStr(billing.bankName, 120),
    bankIban: clampStr(billing.bankIban, 60),
    bankAccountHolder: clampStr(billing.bankAccountHolder, 160),
    paymentInstructions: clampStr(billing.paymentInstructions, 2000),
    issuerCompanyName: clampStr(fiscal.issuerCompanyName || billing.issuerCompanyName || '', 160),
    issuerNif: clampStr(fiscal.issuerNif || billing.issuerNif || '', 40),
    issuerAddress: clampStr(fiscal.issuerAddress || billing.issuerAddress || '', 240),
    issuerCity: clampStr(fiscal.issuerCity || billing.issuerCity || '', 100),
    issuerPhone: clampStr(fiscal.issuerPhone || billing.issuerPhone || '', 40),
    issuerEmail: clampStr(fiscal.issuerEmail || billing.issuerEmail || '', 120),
    invoiceSeries: clampStr(
      fiscal.invoiceSeries || billing.invoiceSeries || `FT ${new Date().getFullYear()}`,
      24
    ),
    defaultVatRate: clampNum(fiscal.defaultVatRate ?? billing.defaultVatRate ?? 14, 0, 50, 14),
    invoiceFooterNote: clampStr(fiscal.invoiceFooterNote || billing.invoiceFooterNote || '', 600),
    updatedAt: serverTimestamp(),
  });

  const handleSaveFiscalAndExternalSettings = async () => {
    setSavingFiscal(true);
    try {
      await setDoc(
        doc(db, 'platformConfig', 'admin_settings'),
        buildAdminSettingsDocPayload(
          {
            ...adminSettings,
            ...fiscalForm,
            correspondenceEmail:
              correspondenceEmailDraft.trim().toLowerCase() ||
              resolveOfficialCorrespondenceEmail(adminSettings),
          },
          serverTimestamp()
        )
      );
      await setDoc(
        doc(db, 'platformConfig', 'billing_public'),
        buildPublicBillingPayload(billingForm, fiscalForm)
      );
      void logAdminAuditAction({
        action: 'settings_updated',
        category: 'configuracoes',
        severity: 'warning',
        targetType: 'platformConfig',
        targetId: 'admin_settings',
        targetLabel: 'Dados Fiscais & Facturação',
        summary: `Configurações fiscais actualizadas (Série ${fiscalForm.invoiceSeries || 'FT'}, IVA ${fiscalForm.defaultVatRate ?? 14}%)`,
        details: `Entidade: ${fiscalForm.issuerCompanyName || '—'} · NIF: ${fiscalForm.issuerNif || '—'}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      onExternalNotify(
        'Configurações fiscais guardadas',
        'Os dados de facturação, taxas e preferências externas foram actualizados.'
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'platformConfig/admin_settings');
      onExternalNotify('Erro ao guardar configurações fiscais', msg);
    } finally {
      setSavingFiscal(false);
    }
  };

  const handleSaveBillingConfig = async () => {
    setSavingBilling(true);
    try {
      await setDoc(
        doc(db, 'platformConfig', 'billing_public'),
        buildPublicBillingPayload(billingForm, fiscalForm)
      );
      void logAdminAuditAction({
        action: 'settings_updated',
        category: 'configuracoes',
        severity: 'warning',
        targetType: 'platformConfig',
        targetId: 'billing_public',
        targetLabel: 'Políticas & Meios de Pagamento',
        summary: `Políticas de acesso e meios de pagamento actualizados (Trial ${billingForm.defaultTrialDays}d, Carência ${billingForm.gracePeriodDays}d)`,
        details: `Bloqueio automático: ${billingForm.autoBlockExpired ? 'Sim' : 'Não'} · PayPay: ${billingForm.paypayEnabled ? 'Sim' : 'Não'} · IBAN: ${billingForm.bankTransferEnabled ? 'Sim' : 'Não'}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      onExternalNotify(
        'Políticas e meios de pagamento guardados',
        'As regras de acesso e dados de cobrança exibidos aos clientes foram actualizados.'
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'platformConfig/billing_public');
      onExternalNotify('Erro ao guardar políticas', msg);
    } finally {
      setSavingBilling(false);
    }
  };

  const handleSelectAdminRole = (role: Exclude<PlatformAdminRole, 'owner'>) => {
    setNewAdminRole(role);
    setNewAdminTabs([...DEFAULT_TABS_BY_ADMIN_ROLE[role]]);
    if (role !== 'admin') {
      setNewAdminLevel('nivel_2');
    }
  };

  const handleToggleAdminTab = (tab: AdminBackofficeTab) => {
    setNewAdminTabs((prev) =>
      prev.includes(tab) ? prev.filter((t) => t !== tab) : [...prev, tab]
    );
  };

  const handleStartEditAdmin = (member: PlatformAdminMember) => {
    if (member.role === 'owner') return;
    setEditingAdminId(member.id);
    setNewAdminName(member.name);
    setNewAdminEmail(member.email);
    const role: Exclude<PlatformAdminRole, 'owner'> =
      member.role === 'financeiro' ||
      member.role === 'comercial' ||
      member.role === 'suporte' ||
      member.role === 'admin'
        ? member.role
        : 'admin';
    setNewAdminRole(role);
    setNewAdminLevel(
      role === 'admin' && member.adminLevel !== 'nivel_2' ? 'superior' : 'nivel_2'
    );
    setNewAdminTabs(
      member.allowedAdminTabs && member.allowedAdminTabs.length > 0
        ? [...member.allowedAdminTabs]
        : [...DEFAULT_TABS_BY_ADMIN_ROLE[role]]
    );
    setAdminFormError('');
  };

  const handleCancelEditAdmin = () => {
    setEditingAdminId(null);
    setNewAdminName('');
    setNewAdminEmail('');
    setNewAdminRole('suporte');
    setNewAdminLevel('nivel_2');
    setNewAdminTabs([...DEFAULT_TABS_BY_ADMIN_ROLE.suporte]);
    setAdminFormError('');
  };

  const handleAddPlatformAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminFormError('');
    if (!isSuperAdmin) {
      setAdminFormError('Apenas Super Admins podem gerir a equipa do fornecedor.');
      return;
    }
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    const cleanName = clampStr(newAdminName.trim() || cleanEmail.split('@')[0], 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAdminFormError('Indique um endereço de e-mail válido.');
      return;
    }
    const finalTabs: AdminBackofficeTab[] =
      newAdminRole === 'admin'
        ? ALL_ADMIN_BACKOFFICE_TABS.map((t) => t.id)
        : newAdminTabs.length > 0
          ? newAdminTabs
          : [...DEFAULT_TABS_BY_ADMIN_ROLE[newAdminRole]];
    const resolvedAdminLevel: AdminHierarchyLevel =
      newAdminRole === 'admin' && isPlatformOwner ? newAdminLevel : 'nivel_2';

    setSavingAdmin(true);
    try {
      const key = editingAdminId || safeEmailKey(cleanEmail);
      const existing = platformAdmins.find((a) => a.id === key);
      if (existing) {
        await updateDoc(doc(db, 'platformAdmins', key), {
          name: cleanName,
          role: newAdminRole,
          adminLevel: resolvedAdminLevel,
          allowedAdminTabs: finalTabs,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'platformAdmins', key), {
          email: cleanEmail,
          name: cleanName,
          role: newAdminRole,
          adminLevel: resolvedAdminLevel,
          allowedAdminTabs: finalTabs,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      void logAdminAuditAction({
        action: 'admin_member_saved',
        category: 'equipa',
        severity: 'warning',
        targetType: 'platformAdmin',
        targetId: key,
        targetLabel: `${cleanName} (${cleanEmail})`,
        summary: existing
          ? `Perfil do colaborador ${cleanEmail} actualizado para ${ADMIN_ROLE_META[newAdminRole].label}`
          : `Colaborador ${cleanEmail} adicionado com perfil ${ADMIN_ROLE_META[newAdminRole].label}`,
        details: `Menus permitidos (${finalTabs.length}): ${finalTabs.map((t) => ADMIN_TAB_LABELS[t]).join(', ')}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      handleCancelEditAdmin();
      onExternalNotify(
        existing ? 'Perfil de equipa actualizado' : 'Colaborador adicionado à equipa',
        `${cleanEmail} · ${ADMIN_ROLE_META[newAdminRole].label}.`
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.WRITE, 'platformAdmins');
      setAdminFormError(msg);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleTogglePlatformAdmin = async (member: PlatformAdminMember) => {
    if (
      !isSuperAdmin ||
      member.email.toLowerCase() === currentUserEmail.toLowerCase() ||
      member.role === 'owner'
    ) {
      return;
    }
    try {
      await updateDoc(doc(db, 'platformAdmins', member.id), {
        active: !member.active,
        updatedAt: serverTimestamp(),
      });
      void logAdminAuditAction({
        action: 'admin_member_saved',
        category: 'equipa',
        severity: 'warning',
        targetType: 'platformAdmin',
        targetId: member.id,
        targetLabel: `${member.name} (${member.email})`,
        summary: member.active
          ? `Acesso administrativo de ${member.email} suspenso`
          : `Acesso administrativo de ${member.email} reactivado`,
        details: `Perfil: ${ADMIN_ROLE_META[member.role]?.label || member.role}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      onExternalNotify(
        member.active ? 'Colaborador desactivado' : 'Colaborador reactivado',
        `${member.email} foi actualizado.`
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.UPDATE, `platformAdmins/${member.id}`);
      onExternalNotify('Erro ao actualizar colaborador', msg);
    }
  };

  const handleDeletePlatformAdmin = async (member: PlatformAdminMember) => {
    if (
      !isSuperAdmin ||
      !canPermanentlyDelete ||
      member.email.toLowerCase() === currentUserEmail.toLowerCase() ||
      member.role === 'owner'
    ) {
      return;
    }
    try {
      await deleteDoc(doc(db, 'platformAdmins', member.id));
      void logAdminAuditAction({
        action: 'admin_member_removed',
        category: 'equipa',
        severity: 'critical',
        targetType: 'platformAdmin',
        targetId: member.id,
        targetLabel: `${member.name} (${member.email})`,
        summary: `Colaborador ${member.email} removido da equipa do fornecedor`,
        details: `Perfil anterior: ${ADMIN_ROLE_META[member.role]?.label || member.role}`,
        actorName: currentUserName || currentUserEmail,
        actorEmail: currentUserEmail,
        actorRole: currentAdminRole,
      });
      setConfirmDeleteAdminId(null);
      onExternalNotify(
        'Colaborador removido',
        `${member.email} já não tem acesso à consola administrativa.`
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.DELETE, `platformAdmins/${member.id}`);
      onExternalNotify('Erro ao remover colaborador', msg);
    }
  };

  const pushStateLabel =
    pushPermission === 'unsupported'
      ? 'Não suportado neste navegador'
      : pushPermission === 'denied'
      ? 'Bloqueado no navegador'
      : pushPermission === 'granted' && pushEnabled
      ? 'Activo (Sistema Operativo)'
      : 'Desactivado';

  return (
    <div className="space-y-6">
      {/* 1. Fiscal & Invoicing Entity Settings */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-semibold text-slate-900 text-base flex items-center gap-2">
              <Building2 className="w-4 h-4 text-slate-700" />
              Dados Fiscais, Série de Facturação &amp; Parâmetros Financeiros
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Identificação legal impressa nas facturas emitidas e taxas aplicadas nos relatórios de receita bruta e líquida.
            </p>
          </div>
          <button
            type="button"
            disabled={savingFiscal}
            onClick={() => void handleSaveFiscalAndExternalSettings()}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 disabled:opacity-60 transition-colors"
          >
            {savingFiscal ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar Dados Fiscais
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="lg:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">
              Entidade Emissora (Razão Social)
            </label>
            <input
              type="text"
              value={fiscalForm.issuerCompanyName || ''}
              onChange={(e) =>
                setFiscalForm((p) => ({ ...p, issuerCompanyName: e.target.value }))
              }
              placeholder="Ex.: Multimetas, Lda. — Lexylabora"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">NIF da Entidade</label>
            <input
              type="text"
              value={fiscalForm.issuerNif || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, issuerNif: e.target.value }))}
              placeholder="Ex.: 5417000000"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-slate-900"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Morada Fiscal</label>
            <input
              type="text"
              value={fiscalForm.issuerAddress || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, issuerAddress: e.target.value }))}
              placeholder="Rua, Edifício, Bairro"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Cidade / País</label>
            <input
              type="text"
              value={fiscalForm.issuerCity || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, issuerCity: e.target.value }))}
              placeholder="Luanda, Angola"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Telefone Fiscal</label>
            <input
              type="text"
              value={fiscalForm.issuerPhone || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, issuerPhone: e.target.value }))}
              placeholder="+244 923 000 000"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">E-mail de Facturação</label>
            <input
              type="email"
              value={fiscalForm.issuerEmail || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, issuerEmail: e.target.value }))}
              placeholder="lexlabora.ao@gmail.com"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nome do Remetente (E-mail)</label>
            <input
              type="text"
              value={fiscalForm.senderName || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, senderName: e.target.value }))}
              placeholder="Lexylabora"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 text-xs">
          <div className="col-span-2 sm:col-span-1">
            <label className="block font-semibold text-slate-700 mb-1">Série Factura</label>
            <input
              type="text"
              value={fiscalForm.invoiceSeries || ''}
              onChange={(e) => setFiscalForm((p) => ({ ...p, invoiceSeries: e.target.value }))}
              placeholder="FT 2026"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Próximo N.º</label>
            <NumericInput
              min={1}
              max={999999}
              allowDecimals={false}
              value={fiscalForm.nextInvoiceNumber ?? 1}
              onValueChange={(next) =>
                setFiscalForm((p) => ({ ...p, nextInvoiceNumber: Math.max(1, Math.floor(next)) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">IVA Padrão (%)</label>
            <NumericInput
              min={0}
              max={50}
              allowDecimals
              value={fiscalForm.defaultVatRate ?? 14}
              onValueChange={(next) =>
                setFiscalForm((p) => ({ ...p, defaultVatRate: Math.max(0, Math.min(50, next)) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Retenção (%)</label>
            <NumericInput
              min={0}
              max={50}
              allowDecimals
              value={fiscalForm.defaultWithholdingRate ?? 0}
              onValueChange={(next) =>
                setFiscalForm((p) => ({
                  ...p,
                  defaultWithholdingRate: Math.max(0, Math.min(50, next)),
                }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Taxa Gateway (%)</label>
            <NumericInput
              min={0}
              max={30}
              allowDecimals
              value={fiscalForm.gatewayFeePercent ?? 2.5}
              onValueChange={(next) =>
                setFiscalForm((p) => ({ ...p, gatewayFeePercent: Math.max(0, Math.min(30, next)) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">1 USD → AOA</label>
            <NumericInput
              min={1}
              allowDecimals
              value={fiscalForm.usdToAoaRate ?? 920}
              onValueChange={(next) =>
                setFiscalForm((p) => ({ ...p, usdToAoaRate: Math.max(1, next) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">1 EUR → AOA</label>
            <NumericInput
              min={1}
              allowDecimals
              value={fiscalForm.eurToAoaRate ?? 1000}
              onValueChange={(next) =>
                setFiscalForm((p) => ({ ...p, eurToAoaRate: Math.max(1, next) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <div className="text-xs">
          <label className="block font-semibold text-slate-700 mb-1">
            Nota Legal / Rodapé das Facturas
          </label>
          <textarea
            rows={2}
            value={fiscalForm.invoiceFooterNote || ''}
            onChange={(e) => setFiscalForm((p) => ({ ...p, invoiceFooterNote: e.target.value }))}
            placeholder="Processado por computador · Válido como documento de cobrança..."
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-900"
          />
        </div>
      </section>

      {/* 2. External Notifications Only (OS Push & Gmail) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                <Bell className="w-4 h-4 text-slate-700" />
                Notificações Push do Sistema Operativo
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Além dos cartões rápidos de confirmação no ecrã, pode receber alertas externos no sistema operativo quando chegarem novos tickets ou actualizações.
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700">Push do Sistema Operativo / Navegador</span>
              <span
                className={`font-semibold ${
                  pushPermission === 'granted' && pushEnabled
                    ? 'text-emerald-700'
                    : pushPermission === 'denied'
                    ? 'text-rose-700'
                    : 'text-slate-600'
                }`}
              >
                {pushStateLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fiscalForm.externalPushEnabled !== false}
                  onChange={(e) =>
                    setFiscalForm((p) => ({ ...p, externalPushEnabled: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-slate-900"
                />
                <span className="font-medium text-slate-800">
                  Enviar confirmações operacionais via Push externo
                </span>
              </label>

              <button
                type="button"
                disabled={pushPermission === 'unsupported' || pushPermission === 'denied'}
                onClick={onToggleExternalPush}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg disabled:opacity-50 transition-colors"
              >
                <Bell className="w-3.5 h-3.5" />
                {pushPermission === 'granted' && pushEnabled
                  ? 'Pausar Push OS'
                  : 'Activar Push OS'}
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-700" />
              Canal Externo Gmail &amp; Estado de Gateway
            </h3>
            <button
              type="button"
              onClick={onRefreshBillingStatus}
              disabled={checkingBillingStatus}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              title="Actualizar estado"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checkingBillingStatus ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-700">
                  Conta Gmail de Envio{' '}
                  <span
                    className={`ml-1 font-semibold ${
                      gmailConnected ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    · {gmailConnected ? 'Conectada' : 'Pronta a autorizar'}
                  </span>
                </p>
                <p className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                  {currentUserEmail}
                </p>
              </div>
              {gmailConnected ? (
                <button
                  type="button"
                  onClick={() => onDisconnectGmail?.()}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shrink-0"
                >
                  Desconectar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onConnectGmail}
                  disabled={connectingGmail}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg shrink-0 disabled:opacity-60"
                >
                  {connectingGmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" />
                  )}
                  Autorizar Gmail
                </button>
              )}
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="font-medium text-slate-700">PayPay AO (Gateway API)</span>
              <span
                className={`font-semibold ${
                  billingStatus?.paypayGatewayConfigured ? 'text-emerald-700' : 'text-slate-700'
                }`}
              >
                {billingStatus?.paypayGatewayConfigured ? 'Gateway Activo' : 'Conta Directa'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2A. Official Client Correspondence Email Validation */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-semibold text-slate-900 text-base flex items-center gap-2">
              <Mail className="w-4 h-4 text-slate-700" />
              E-mail Oficial de Correspondência aos Clientes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define e valida o endereço remetente utilizado nos avisos de subscrição, facturas, campanhas e comunicações enviadas pelo fornecedor.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs shrink-0">
            {secretsStatus?.gmailSmtpConfigured || billingStatus?.gmailSmtpConfigured ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Validado · SMTP Directo
              </span>
            ) : adminSettings.correspondenceEmailValidated ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <CheckCircle2 className="w-4 h-4" />
                Validado (DNS/MX · Reply-To)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500">
                <AlertCircle className="w-4 h-4" />
                Aguardando validação
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">
                Endereço Remetente Oficial
              </label>
              {correspondenceEmailDraft.trim().toLowerCase() !== OFFICIAL_CORRESPONDENCE_EMAIL && (
                <button
                  type="button"
                  onClick={() => setCorrespondenceEmailDraft(OFFICIAL_CORRESPONDENCE_EMAIL)}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline"
                >
                  Usar {OFFICIAL_CORRESPONDENCE_EMAIL}
                </button>
              )}
            </div>
            <input
              type="email"
              value={correspondenceEmailDraft}
              onChange={(e) => setCorrespondenceEmailDraft(e.target.value)}
              placeholder={OFFICIAL_CORRESPONDENCE_EMAIL}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-slate-900"
            />
            <p className="text-[11px] text-slate-500">
              {adminSettings.correspondenceEmailValidatedAtIso ? (
                <>
                  Última validação:{' '}
                  <span className="font-mono text-slate-700">
                    {new Date(adminSettings.correspondenceEmailValidatedAtIso).toLocaleString(
                      'pt-AO',
                      { dateStyle: 'short', timeStyle: 'short' }
                    )}
                  </span>
                  {adminSettings.correspondenceEmailValidatedBy
                    ? ` por ${adminSettings.correspondenceEmailValidatedBy}`
                    : ''}
                </>
              ) : (
                `Endereço oficial predefinido: ${OFFICIAL_CORRESPONDENCE_EMAIL}`
              )}
            </p>
          </div>

          <div className="lg:col-span-6 space-y-1.5">
            <label className="block font-semibold text-slate-700">
              Destinatário para E-mail de Teste (Opcional)
            </label>
            <input
              type="email"
              value={testRecipientEmail}
              onChange={(e) => setTestRecipientEmail(e.target.value)}
              placeholder={currentUserEmail}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:border-slate-900"
            />
            <p className="text-[11px] text-slate-500">
              Receberá uma mensagem real de confirmação enviada a partir de{' '}
              <span className="font-mono text-slate-700">
                {correspondenceEmailDraft.trim().toLowerCase() || OFFICIAL_CORRESPONDENCE_EMAIL}
              </span>
              .
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={syncPublicEmails}
              onChange={(e) => setSyncPublicEmails(e.target.checked)}
              className="rounded border-slate-300 text-slate-900"
            />
            <span>
              Sincronizar também o e-mail de suporte público e de facturação com este endereço
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <button
              type="button"
              disabled={validatingMode !== 'none'}
              onClick={() => void handleValidateOfficialCorrespondence(false)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg disabled:opacity-60 transition-colors"
            >
              {validatingMode === 'validate' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              Validar E-mail
            </button>
            <button
              type="button"
              disabled={validatingMode !== 'none'}
              onClick={() => void handleValidateOfficialCorrespondence(true)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 transition-colors"
            >
              {validatingMode === 'test' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Validar e Enviar Teste
            </button>
          </div>
        </div>

        {!secretsStatus?.gmailSmtpConfigured && !billingStatus?.gmailSmtpConfigured && (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
            <strong>Envio directo SMTP pendente de Palavra-passe de Aplicação:</strong> o endereço{' '}
            <span className="font-mono font-semibold">{OFFICIAL_CORRESPONDENCE_EMAIL}</span> já está
            activo como remetente oficial (<span className="font-mono">Reply-To</span>). Para
            despachar todos os e-mails directamente em nome de{' '}
            <span className="font-mono font-semibold">{OFFICIAL_CORRESPONDENCE_EMAIL}</span> sem
            depender de OAuth individual, aplique a palavra-passe de aplicação de 16 caracteres em{' '}
            <span className="font-mono font-semibold">GMAIL_APP_PASSWORD</span> na secção abaixo e
            clique em <strong>Validar e Enviar Teste</strong>.
          </div>
        )}

        {validationError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {validationError}
          </div>
        )}

        {validationResult && (
          <div
            className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
              validationResult.fullyAuthenticated
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            <p className="font-semibold">{validationResult.message}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-slate-600">
              <span>Remetente: {validationResult.senderEmail}</span>
              <span>
                DNS/MX: {validationResult.mxVerified ? `OK (${validationResult.mxHosts[0] || 'gmail'})` : 'Falhou'}
              </span>
              <span>
                SMTP: {validationResult.smtpVerified ? 'Autenticado' : validationResult.needsAppPassword ? 'Aguarda GMAIL_APP_PASSWORD' : 'Erro'}
              </span>
              {validationResult.testEmailSent && (
                <span>Teste entregue: {validationResult.testRecipient}</span>
              )}
            </div>
            {validationResult.smtpError && (
              <p className="text-[11px] text-rose-700">Detalhe SMTP: {validationResult.smtpError}</p>
            )}
          </div>
        )}
      </section>

      {/* 2B. Server-Side Integration Secrets (PayPay AO & Gmail SMTP) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-semibold text-slate-900 text-base flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-slate-700" />
              Variáveis de Ambiente &amp; Segredos (PayPay AO e Gmail SMTP)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Os valores aplicados são validados e mantidos exclusivamente no servidor para o Gateway
              PayPay AO, correspondência oficial ao cliente ({OFFICIAL_CORRESPONDENCE_EMAIL}) e códigos 2FA, sem nunca serem expostos em texto simples.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0">
            <span className="text-slate-600">
              PayPay:{' '}
              <strong
                className={
                  secretsStatus?.paypayGatewayConfigured ? 'text-emerald-700' : 'text-slate-500'
                }
              >
                {secretsStatus?.paypayGatewayConfigured ? 'Activo' : 'Inactivo'}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-600">
              Gmail SMTP:{' '}
              <strong
                className={
                  secretsStatus?.gmailSmtpConfigured ? 'text-emerald-700' : 'text-slate-500'
                }
              >
                {secretsStatus?.gmailSmtpConfigured ? 'Activo' : 'Inactivo'}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => void loadIntegrationSecretsStatus()}
              disabled={loadingSecrets}
              title="Actualizar estado das variáveis"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSecrets ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <form onSubmit={handleApplyIntegrationSecrets} className="space-y-3" autoComplete="off">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 px-1 text-xs font-semibold text-slate-600">
            <div className="md:col-span-5">Name</div>
            <div className="md:col-span-7">Value</div>
          </div>

          <div className="space-y-2.5">
            {INTEGRATION_SECRET_FIELDS.map((field) => {
              const item = secretsStatus?.items.find((it) => it.key === field.key);
              const isVisible = secretVisibility[field.key];
              const isConfigured = Boolean(item?.configured);
              return (
                <div
                  key={field.key}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                >
                  <div className="md:col-span-5">
                    <div className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                      <span
                        className="font-mono text-xs font-semibold text-slate-800 truncate"
                        title={field.helper}
                      >
                        {field.key}
                      </span>
                      {isConfigured && (
                        <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                          {item?.source === 'admin' ? 'Admin' : 'Env'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="md:col-span-7 flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type={isVisible ? 'text' : 'password'}
                        value={secretDrafts[field.key]}
                        onChange={(e) =>
                          setSecretDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        autoComplete="new-password"
                        spellCheck={false}
                        placeholder={
                          isConfigured
                            ? `Configurado (${item?.maskedPreview || '••••••'}) — escreva para substituir`
                            : field.placeholder
                        }
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSecretVisibility((prev) => ({
                          ...prev,
                          [field.key]: !prev[field.key],
                        }))
                      }
                      aria-label={isVisible ? `Ocultar ${field.key}` : `Mostrar ${field.key}`}
                      title={isVisible ? 'Ocultar valor' : 'Mostrar valor'}
                      className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 shrink-0 transition-colors"
                    >
                      {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    {item?.source === 'admin' && (
                      <button
                        type="button"
                        disabled={applyingSecrets}
                        onClick={() => void handleClearRuntimeSecret(field.key)}
                        title="Remover valor aplicado no Admin"
                        className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-700 shrink-0 transition-colors disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {(secretsError || secretsFeedback) && (
            <div
              className={`text-xs px-3.5 py-2.5 rounded-lg border ${
                secretsError
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {secretsError || secretsFeedback}
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Deixe em branco os campos já configurados que não pretende alterar. Para persistência
              após republicação do contentor, mantenha também os mesmos valores nos Segredos da
              infraestrutura.
            </p>
            <button
              type="submit"
              disabled={applyingSecrets}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl shrink-0 disabled:opacity-60 transition-colors"
            >
              {applyingSecrets ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Aplicar
            </button>
          </div>
        </form>
      </section>

      {/* 3. Platform Policies & Payment Methods */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-semibold text-slate-900 text-base flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-slate-700" />
              Políticas de Acesso &amp; Meios de Pagamento Públicos
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Regras de bloqueio automático, período experimental e dados bancários apresentados aos clientes na renovação.
            </p>
          </div>
          <button
            type="button"
            disabled={savingBilling}
            onClick={() => void handleSaveBillingConfig()}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shrink-0 disabled:opacity-60 transition-colors"
          >
            {savingBilling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar Políticas
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Domínio Oficial da Plataforma
            </label>
            <input
              type="text"
              value={billingForm.platformDomain}
              onChange={(e) => setBillingForm((p) => ({ ...p, platformDomain: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              E-mail de Suporte / Cobrança
            </label>
            <input
              type="email"
              value={billingForm.supportEmail}
              onChange={(e) => setBillingForm((p) => ({ ...p, supportEmail: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Telefone de Suporte</label>
            <input
              type="text"
              value={billingForm.supportPhone}
              onChange={(e) => setBillingForm((p) => ({ ...p, supportPhone: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">WhatsApp Comercial</label>
            <input
              type="text"
              value={billingForm.supportWhatsApp}
              onChange={(e) => setBillingForm((p) => ({ ...p, supportWhatsApp: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Período Experimental Automático (dias)
            </label>
            <NumericInput
              min={0}
              max={365}
              allowDecimals={false}
              value={billingForm.defaultTrialDays}
              onValueChange={(next) =>
                setBillingForm((p) => ({ ...p, defaultTrialDays: Math.max(0, Math.min(365, Math.floor(next))) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Dias de Carência Após Expiração
            </label>
            <NumericInput
              min={0}
              max={30}
              allowDecimals={false}
              value={billingForm.gracePeriodDays}
              onValueChange={(next) =>
                setBillingForm((p) => ({ ...p, gracePeriodDays: Math.max(0, Math.min(30, Math.floor(next))) }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={billingForm.autoBlockExpired}
              onChange={(e) =>
                setBillingForm((p) => ({ ...p, autoBlockExpired: e.target.checked }))
              }
              className="rounded border-slate-300 text-slate-900"
            />
            <span className="font-semibold text-slate-800">Bloqueio automático</span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={billingForm.paypayEnabled}
              onChange={(e) => setBillingForm((p) => ({ ...p, paypayEnabled: e.target.checked }))}
              className="rounded border-slate-300 text-slate-900"
            />
            <span className="font-semibold text-slate-800">PayPay AO</span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={billingForm.multicaixaEnabled}
              onChange={(e) =>
                setBillingForm((p) => ({ ...p, multicaixaEnabled: e.target.checked }))
              }
              className="rounded border-slate-300 text-slate-900"
            />
            <span className="font-semibold text-slate-800">Multicaixa Express</span>
          </label>
          <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={billingForm.bankTransferEnabled}
              onChange={(e) =>
                setBillingForm((p) => ({ ...p, bankTransferEnabled: e.target.checked }))
              }
              className="rounded border-slate-300 text-slate-900"
            />
            <span className="font-semibold text-slate-800">Transferência IBAN</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">N.º / Conta PayPay AO</label>
            <input
              type="text"
              value={billingForm.paypayPhone}
              onChange={(e) => setBillingForm((p) => ({ ...p, paypayPhone: e.target.value }))}
              placeholder="+244 923 000 000"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Nome Comerciante PayPay</label>
            <input
              type="text"
              value={billingForm.paypayMerchantName}
              onChange={(e) =>
                setBillingForm((p) => ({ ...p, paypayMerchantName: e.target.value }))
              }
              placeholder="Lexylabora — Gestão Laboral"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              ID Comerciante PayPay (opcional)
            </label>
            <input
              type="text"
              value={billingForm.paypayMerchantId}
              onChange={(e) =>
                setBillingForm((p) => ({ ...p, paypayMerchantId: e.target.value }))
              }
              placeholder="Partner / Merchant ID"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">N.º Multicaixa Express</label>
            <input
              type="text"
              value={billingForm.multicaixaPhone}
              onChange={(e) => setBillingForm((p) => ({ ...p, multicaixaPhone: e.target.value }))}
              placeholder="923 000 000"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Banco</label>
            <input
              type="text"
              value={billingForm.bankName}
              onChange={(e) => setBillingForm((p) => ({ ...p, bankName: e.target.value }))}
              placeholder="BAI / BFA"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Titular da Conta</label>
            <input
              type="text"
              value={billingForm.bankAccountHolder}
              onChange={(e) =>
                setBillingForm((p) => ({ ...p, bankAccountHolder: e.target.value }))
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">IBAN</label>
            <input
              type="text"
              value={billingForm.bankIban}
              onChange={(e) => setBillingForm((p) => ({ ...p, bankIban: e.target.value }))}
              placeholder="AO06 0040 0000 ..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
          </div>
        </div>

        <div className="text-xs">
          <label className="block font-semibold text-slate-700 mb-1">
            Instruções de Pagamento (exibidas aos clientes)
          </label>
          <textarea
            rows={2}
            value={billingForm.paymentInstructions}
            onChange={(e) =>
              setBillingForm((p) => ({ ...p, paymentInstructions: e.target.value }))
            }
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
          />
        </div>
      </section>

      {/* 4. Supplier Team by Granular Profiles */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-slate-900 text-base flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
            Equipa do Fornecedor &amp; Perfis de Acesso ({platformAdmins.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Adicione colaboradores com permissões granulares (Super Admin, Financeiro, Comercial ou
            Suporte) e personalize os menus visíveis no Backoffice.
          </p>
        </div>

        {isSuperAdmin ? (
          <form
            onSubmit={handleAddPlatformAdmin}
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                {editingAdminId
                  ? `Editar permissões de ${newAdminEmail}`
                  : 'Adicionar Colaborador da Equipa'}
              </p>
              {editingAdminId && (
                <button
                  type="button"
                  onClick={handleCancelEditAdmin}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Nome do colaborador"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
              <input
                type="email"
                required
                disabled={Boolean(editingAdminId)}
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="colaborador@empresa.ao"
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
              />
              <select
                value={newAdminRole}
                onChange={(e) =>
                  handleSelectAdminRole(e.target.value as Exclude<PlatformAdminRole, 'owner'>)
                }
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-800 focus:outline-none focus:border-slate-900"
              >
                {ASSIGNABLE_ADMIN_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ADMIN_ROLE_META[role].label}
                  </option>
                ))}
              </select>
              {newAdminRole === 'admin' ? (
                <select
                  value={isPlatformOwner ? newAdminLevel : 'nivel_2'}
                  disabled={!isPlatformOwner}
                  onChange={(e) => setNewAdminLevel(e.target.value as AdminHierarchyLevel)}
                  title="Nível hierárquico do administrador"
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-semibold text-slate-800 focus:outline-none focus:border-slate-900 disabled:bg-slate-100"
                >
                  <option value="nivel_2">Admin Nível 2 (Sem eliminação definitiva)</option>
                  {isPlatformOwner && (
                    <option value="superior">Admin Superior (Nível 1)</option>
                  )}
                </select>
              ) : (
                <div className="px-3 py-2 text-[11px] bg-slate-100 border border-slate-200 rounded-lg text-slate-600 flex items-center">
                  Nível Operacional (Sem eliminação definitiva)
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-semibold text-slate-600">
                Menus autorizados no Backoffice{' '}
                {newAdminRole === 'admin'
                  ? '(Super Admin tem acesso total a todos os módulos)'
                  : `(${newAdminTabs.length} seleccionado(s))`}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {ALL_ADMIN_BACKOFFICE_TABS.map((tabMeta) => {
                  const tab = tabMeta.id;
                  const checked = newAdminRole === 'admin' || newAdminTabs.includes(tab);
                  return (
                    <label
                      key={tab}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                        checked
                          ? 'bg-white border-blue-900/40 text-slate-900'
                          : 'bg-slate-100/60 border-slate-200 text-slate-500'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={newAdminRole === 'admin'}
                        checked={checked}
                        onChange={() => handleToggleAdminTab(tab)}
                        className="rounded border-slate-300 text-blue-900"
                      />
                      <span className="truncate">{ADMIN_TAB_LABELS[tab]}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingAdmin}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 transition-colors"
              >
                {savingAdmin ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : editingAdminId ? (
                  <Save className="w-3.5 h-3.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                {editingAdminId ? 'Guardar Permissões' : 'Adicionar Colaborador'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            A gestão de membros da equipa do fornecedor está reservada ao Proprietário e Super
            Admins.
          </div>
        )}

        {adminFormError && <p className="text-xs text-rose-700 font-medium">{adminFormError}</p>}

        {platformAdmins.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative min-w-[180px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={adminSearch}
                    onChange={(e) => setAdminSearch(e.target.value)}
                    placeholder="Pesquisar nome ou e-mail..."
                    className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                  />
                </div>
                <select
                  value={adminFilter}
                  onChange={(e) =>
                    setAdminFilter(e.target.value as 'all' | 'active' | 'inactive' | 'owner')
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="all">Todos ({platformAdmins.length})</option>
                  <option value="owner">Proprietário</option>
                  <option value="active">Activos</option>
                  <option value="inactive">Inactivos</option>
                </select>
              </div>
              <select
                value={adminSort}
                onChange={(e) =>
                  setAdminSort(
                    e.target.value as 'name_asc' | 'name_desc' | 'email_asc' | 'status'
                  )
                }
                aria-label="Ordenar administradores"
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="name_asc">Ordenar: Nome (A→Z)</option>
                <option value="name_desc">Ordenar: Nome (Z→A)</option>
                <option value="email_asc">Ordenar: E-mail (A→Z)</option>
                <option value="status">Ordenar: Estado / Função</option>
              </select>
            </div>

            {filteredPlatformAdmins.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500 border border-slate-200 rounded-xl">
                Nenhum colaborador corresponde aos filtros aplicados.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {filteredPlatformAdmins.map((admin) => {
                  const isSelf = admin.email.toLowerCase() === currentUserEmail.toLowerCase();
                  const isOwner = admin.role === 'owner';
                  const roleMeta = ADMIN_ROLE_META[admin.role] || ADMIN_ROLE_META.admin;
                  const tabCount =
                    isOwner || admin.role === 'admin'
                      ? ALL_ADMIN_BACKOFFICE_TABS.length
                      : admin.allowedAdminTabs && admin.allowedAdminTabs.length > 0
                        ? admin.allowedAdminTabs.length
                        : (DEFAULT_TABS_BY_ADMIN_ROLE[admin.role] || []).length;
                  return (
                    <div
                      key={admin.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-slate-900">{admin.name}</p>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${roleMeta.badgeClass}`}
                          >
                            {roleMeta.shortLabel}
                          </span>
                          {admin.role === 'admin' && (
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                admin.adminLevel === 'nivel_2'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                              }`}
                            >
                              {admin.adminLevel === 'nivel_2' ? 'Nível 2' : 'Superior (Nível 1)'}
                            </span>
                          )}
                          {isSelf && (
                            <span className="text-[11px] font-medium text-slate-500">
                              (Sessão actual)
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-slate-500 mt-0.5">
                          {admin.email} ·{' '}
                          <span className="font-sans text-[11px] text-slate-400">
                            {tabCount} módulo(s)
                          </span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            isOwner
                              ? 'bg-slate-900 text-white border-slate-900'
                              : admin.active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {isOwner ? 'Proprietário' : admin.active ? 'Activo' : 'Inactivo'}
                        </span>
                        {isSuperAdmin && !isOwner && !isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartEditAdmin(admin)}
                              title="Editar perfil e permissões"
                              className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleTogglePlatformAdmin(admin)}
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              {admin.active ? 'Desactivar' : 'Activar'}
                            </button>
                            {canPermanentlyDelete &&
                              (confirmDeleteAdminId === admin.id ? (
                                <span className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-md px-2 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeletePlatformAdmin(admin)}
                                    className="text-[11px] font-semibold text-rose-700 hover:underline"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAdminId(null)}
                                    className="text-[11px] text-slate-500"
                                  >
                                    Não
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAdminId(admin.id)}
                                  title="Remover colaborador"
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
