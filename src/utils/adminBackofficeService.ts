import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import type {
  AdminAuditAction,
  AdminAuditCategory,
  AdminAuditSeverity,
  AdminBackofficeTab,
  PlatformAdminMember,
  PlatformAdminRole,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../types';

export const ALL_ADMIN_BACKOFFICE_TABS: Array<{
  id: AdminBackofficeTab;
  label: string;
  group: 'Operação & Clientes' | 'Financeiro' | 'Relacionamento' | 'Sistema';
}> = [
  { id: 'clients', label: 'Clientes & Acessos', group: 'Operação & Clientes' },
  { id: 'plans', label: 'Planos', group: 'Operação & Clientes' },
  { id: 'support', label: 'Apoio Técnico', group: 'Operação & Clientes' },
  { id: 'invoices', label: 'Facturação', group: 'Financeiro' },
  { id: 'payments', label: 'Pagamentos', group: 'Financeiro' },
  { id: 'financial_reports', label: 'Relatórios Financeiros', group: 'Financeiro' },
  { id: 'automations', label: 'Automações', group: 'Relacionamento' },
  { id: 'campaigns', label: 'Campanhas', group: 'Relacionamento' },
  { id: 'capacity', label: 'Capacidade & Consumo', group: 'Sistema' },
  { id: 'audit', label: 'Auditoria', group: 'Sistema' },
  { id: 'settings', label: 'Definições', group: 'Sistema' },
];

export const DEFAULT_TABS_BY_ADMIN_ROLE: Record<PlatformAdminRole, AdminBackofficeTab[]> = {
  owner: [
    'clients',
    'plans',
    'support',
    'invoices',
    'payments',
    'financial_reports',
    'automations',
    'campaigns',
    'capacity',
    'audit',
    'settings',
  ],
  admin: [
    'clients',
    'plans',
    'support',
    'invoices',
    'payments',
    'financial_reports',
    'automations',
    'campaigns',
    'capacity',
    'audit',
    'settings',
  ],
  financeiro: ['clients', 'invoices', 'payments', 'financial_reports', 'audit'],
  comercial: ['clients', 'plans', 'automations', 'campaigns', 'support'],
  suporte: ['clients', 'support', 'capacity', 'audit'],
};

export const ADMIN_ROLE_META: Record<
  PlatformAdminRole,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  owner: {
    label: 'Proprietário (Super Admin)',
    shortLabel: 'Proprietário',
    description: 'Controlo integral da plataforma, equipa administrativa, facturação e definições.',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-200',
  },
  admin: {
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    description: 'Acesso total ao backoffice, gestão de equipa do fornecedor e definições globais.',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  },
  financeiro: {
    label: 'Financeiro & Facturação',
    shortLabel: 'Financeiro',
    description: 'Facturas, notas de crédito, pagamentos, relatórios financeiros e auditoria.',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  },
  comercial: {
    label: 'Comercial & Planos',
    shortLabel: 'Comercial',
    description: 'Gestão de clientes, planos comerciais, automações de renovação e campanhas.',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  suporte: {
    label: 'Suporte & Clientes',
    shortLabel: 'Suporte',
    description: 'Atendimento de tickets de clientes, acompanhamento de consumo e acessos.',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
  },
};

export function isSuperAdminMember(
  member: PlatformAdminMember | null | undefined,
  isPlatformOwner: boolean
): boolean {
  if (isPlatformOwner) return true;
  if (!member || !member.active) return false;
  return member.role === 'owner' || (member.role === 'admin' && member.adminLevel !== 'nivel_2');
}

export function resolveAllowedAdminTabs(
  member: PlatformAdminMember | null | undefined,
  isPlatformOwner: boolean
): AdminBackofficeTab[] {
  if (isPlatformOwner) return DEFAULT_TABS_BY_ADMIN_ROLE.owner;
  if (!member || !member.active) return [];
  if (member.role === 'owner' || member.role === 'admin') {
    if (Array.isArray(member.allowedAdminTabs) && member.allowedAdminTabs.length > 0) {
      return member.allowedAdminTabs;
    }
    return DEFAULT_TABS_BY_ADMIN_ROLE.admin;
  }
  if (Array.isArray(member.allowedAdminTabs) && member.allowedAdminTabs.length > 0) {
    return member.allowedAdminTabs;
  }
  return DEFAULT_TABS_BY_ADMIN_ROLE[member.role] || ['clients'];
}

export const ADMIN_AUDIT_CATEGORY_LABELS: Record<AdminAuditCategory, string> = {
  clientes: 'Clientes & Acessos',
  planos: 'Planos',
  facturacao: 'Facturação & NC',
  pagamentos: 'Pagamentos',
  suporte: 'Apoio Técnico',
  equipa: 'Equipa Fornecedor',
  configuracoes: 'Configurações',
  comunicacao: 'Campanhas & Avisos',
};

export const ADMIN_AUDIT_ACTION_LABELS: Record<AdminAuditAction, string> = {
  client_created: 'Cliente registado',
  client_updated: 'Cliente actualizado',
  client_blocked: 'Acesso bloqueado',
  client_unblocked: 'Acesso desbloqueado',
  client_deleted: 'Cliente removido',
  plan_saved: 'Plano guardado',
  plan_deleted: 'Plano eliminado',
  payment_recorded: 'Pagamento registado',
  payment_approved: 'Pagamento aprovado',
  payment_refunded: 'Pagamento reembolsado',
  invoice_created: 'Factura emitida',
  invoice_paid: 'Factura liquidada',
  invoice_annulled: 'Factura anulada',
  credit_note_issued: 'Nota de Crédito emitida',
  adhesion_approved: 'Pedido de adesão aprovado',
  adhesion_rejected: 'Comprovativo de adesão rejeitado',
  invoice_download_released: 'Download da factura liberado',
  invoice_download_locked: 'Download da factura bloqueado',
  expense_saved: 'Despesa registada',
  support_replied: 'Ticket respondido',
  support_closed: 'Ticket concluído',
  admin_member_saved: 'Membro admin guardado',
  admin_member_removed: 'Membro admin removido',
  settings_updated: 'Definições actualizadas',
  campaign_sent: 'Campanha enviada',
};

export const SUPPORT_TICKET_CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  tecnico: 'Suporte Técnico',
  facturacao: 'Facturação & Pagamentos',
  plano_acesso: 'Planos & Acessos',
  duvida_legal: 'Dúvida Operacional / LGT',
  melhoria: 'Sugestão de Melhoria',
  outro: 'Outro Assunto',
};

export const SUPPORT_TICKET_PRIORITY_META: Record<
  SupportTicketPriority,
  { label: string; badgeClass: string }
> = {
  baixa: { label: 'Baixa', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  media: { label: 'Média', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
  alta: { label: 'Alta', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  urgente: { label: 'Urgente', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
};

export const SUPPORT_TICKET_STATUS_META: Record<
  SupportTicketStatus,
  { label: string; badgeClass: string }
> = {
  aberto: { label: 'Aberto', badgeClass: 'bg-rose-50 text-rose-800 border-rose-200' },
  em_analise: { label: 'Em Análise', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  aguarda_cliente: {
    label: 'Aguarda Cliente',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  resolvido: { label: 'Resolvido', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  fechado: { label: 'Fechado', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
};

function clampText(val: string, max: number): string {
  return String(val || '').trim().slice(0, max);
}

/**
 * Records an immutable audit entry in `adminAuditLogs`.
 * Failures are silently captured to console so operational workflows never break.
 */
export async function logAdminAuditAction(params: {
  action: AdminAuditAction;
  category: AdminAuditCategory;
  severity?: AdminAuditSeverity;
  targetType: string;
  targetId?: string;
  targetLabel: string;
  summary: string;
  details?: string;
  actorName: string;
  actorEmail: string;
  actorRole?: string;
}): Promise<void> {
  const emailLower = (params.actorEmail || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailLower)) return;

  try {
    await addDoc(collection(db, 'adminAuditLogs'), {
      action: params.action,
      category: params.category,
      severity: params.severity || 'info',
      targetType: clampText(params.targetType || 'sistema', 60),
      targetId: clampText(params.targetId || '', 128),
      targetLabel: clampText(params.targetLabel || 'Registo', 200),
      summary: clampText(params.summary || params.action, 400),
      details: clampText(params.details || '', 1500),
      actorName: clampText(params.actorName || emailLower, 160),
      actorEmail: emailLower,
      actorRole: clampText(params.actorRole || 'admin', 40),
      createdAtIso: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('[AdminAuditLog] Falha ao gravar registo de auditoria:', err);
  }
}

/**
 * Generates and downloads an Excel-compatible UTF-8 BOM CSV file.
 * Neutralizes spreadsheet formula injection (leading =, +, -, @).
 */
export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const sanitizeCell = (raw: string | number | boolean | null | undefined): string => {
    if (raw === null || raw === undefined) return '""';
    let s = String(raw);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return `"${s.replace(/"/g, '""')}"`;
  };

  const lines = [
    headers.map((h) => sanitizeCell(h)).join(';'),
    ...rows.map((r) => r.map((c) => sanitizeCell(c)).join(';')),
  ];

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
