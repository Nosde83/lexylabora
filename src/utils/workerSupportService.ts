import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { triggerWorkspaceBackgroundPush } from './notificationEngine';
import {
  clampStr,
  safeEmailKey,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketMessage,
  type SupportTicketOrigin,
  type SupportTicketPriority,
  type SupportTicketStatus,
  type WorkerPortalProfile,
  type WorkerSupportTicket,
  type WorkerSupportTicketCategory,
  type WorkerSupportTicketMessage,
  type WorkerSupportTicketPriority,
  type WorkerSupportTicketStatus,
} from '../types';

export function generateWorkerTicketNumber(): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `TRB-${year}-${suffix}`;
}

export function generateSupplierTicketNumber(): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `SUP-${year}-${suffix}`;
}

export function detectDeviceContext(envLabel: string): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return clampStr(envLabel, 240);
  }
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ua = navigator.userAgent || '';
  const platform = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web';
  const mode = isStandalone ? 'PWA Instalada' : 'Navegador Web';
  return clampStr(`${envLabel} · ${mode} · ${platform}`, 240);
}

function makeMessageId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Returns visible thread messages for a Client ↔ Supplier ticket,
 * deduplicating legacy tickets where messages[0] repeated `description`.
 */
export function getDeduplicatedSupplierMessages(ticket: SupportTicket): SupportTicketMessage[] {
  const msgs = ticket.messages || [];
  if (msgs.length === 0) return [];
  const descNorm = (ticket.description || '').trim();
  const firstNorm = (msgs[0]?.body || '').trim();
  if (descNorm && firstNorm && descNorm === firstNorm) {
    return msgs.slice(1);
  }
  return msgs;
}

/**
 * Client/Company creates a new support ticket to the Supplier (/admin).
 */
export async function createClientSupportTicket(params: {
  ownerId: string;
  clientEmail: string;
  clientName: string;
  companyName: string;
  planName: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  description: string;
  originEnvironment?: SupportTicketOrigin;
  envLabel?: string;
}): Promise<{ id: string; ticketNumber: string }> {
  const emailLower = (params.clientEmail || '').trim().toLowerCase();
  const cleanSubject = clampStr(params.subject.trim(), 180);
  const cleanDesc = clampStr(params.description.trim(), 3000);
  if (!emailLower) {
    throw new Error('Não foi possível identificar o e-mail da conta autenticada.');
  }
  if (!params.ownerId) {
    throw new Error('Não foi possível identificar o espaço de trabalho da empresa.');
  }
  if (!cleanSubject || !cleanDesc) {
    throw new Error('Preencha o assunto e a descrição detalhada do pedido.');
  }

  const nowIso = new Date().toISOString();
  const ticketNumber = generateSupplierTicketNumber();
  const origin = params.originEnvironment || 'client_hr';
  const envLabel =
    params.envLabel ||
    (origin === 'blocked_gate'
      ? 'Ecrã de Conta Suspensa/Expirada'
      : 'App Empresa / RH (/)');

  const ref = await addDoc(collection(db, 'supportTickets'), {
    ticketNumber,
    clientKey: safeEmailKey(emailLower),
    ownerId: params.ownerId,
    clientEmail: emailLower,
    clientName: clampStr(params.clientName || emailLower, 160),
    companyName: clampStr(params.companyName || params.clientName || 'Empresa Cliente', 160),
    planName: clampStr(params.planName || '', 120),
    category: params.category,
    priority: params.priority,
    status: 'aberto' as SupportTicketStatus,
    subject: cleanSubject,
    description: cleanDesc,
    messages: [],
    assignedAdminEmail: '',
    assignedAdminName: '',
    lastMessageAtIso: nowIso,
    resolvedAtIso: '',
    originEnvironment: origin,
    originContext: detectDeviceContext(envLabel),
    firstResponseAtIso: '',
    clientLastReadAtIso: nowIso,
    adminLastReadAtIso: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { id: ref.id, ticketNumber };
}

/**
 * Client/Company sends a reply on a Supplier ticket.
 */
export async function replyClientSupportTicket(params: {
  ticket: SupportTicket;
  senderName: string;
  senderEmail: string;
  body: string;
}): Promise<void> {
  const { ticket, senderName, senderEmail, body } = params;
  const cleanBody = clampStr(body.trim(), 2500);
  if (!cleanBody) {
    throw new Error('Escreva uma mensagem antes de enviar.');
  }
  if ((ticket.messages?.length ?? 0) >= 40) {
    throw new Error('Este ticket atingiu o limite de 40 mensagens. Abra um novo pedido de suporte.');
  }

  const nowIso = new Date().toISOString();
  const emailLower = (senderEmail || '').trim().toLowerCase();
  const msg: SupportTicketMessage = {
    id: makeMessageId('msg'),
    senderType: 'client',
    senderName: clampStr(senderName || emailLower || 'Cliente', 160),
    senderEmail: clampStr(emailLower, 120),
    body: cleanBody,
    sentAtIso: nowIso,
  };
  const nextMessages = [...(ticket.messages || []), msg].slice(-40);
  const reopening =
    ticket.status === 'aguarda_cliente' ||
    ticket.status === 'resolvido' ||
    ticket.status === 'fechado';
  const nextStatus: SupportTicketStatus = reopening ? 'aberto' : ticket.status;

  await updateDoc(doc(db, 'supportTickets', ticket.id), {
    messages: nextMessages,
    status: nextStatus,
    lastMessageAtIso: nowIso,
    resolvedAtIso: reopening ? '' : ticket.resolvedAtIso || '',
    clientLastReadAtIso: nowIso,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Client/Company closes (confirms resolved) or reopens a Supplier ticket.
 */
export async function setClientSupportTicketClosed(params: {
  ticket: SupportTicket;
  closed: boolean;
  senderName: string;
  senderEmail: string;
}): Promise<void> {
  const { ticket, closed, senderName, senderEmail } = params;
  const nowIso = new Date().toISOString();
  const emailLower = (senderEmail || '').trim().toLowerCase();
  const existingMsgs = ticket.messages || [];

  const canAppendNote = existingMsgs.length < 40;
  const statusMsg: SupportTicketMessage = {
    id: makeMessageId('msg'),
    senderType: 'client',
    senderName: clampStr(senderName || emailLower || 'Cliente', 160),
    senderEmail: clampStr(emailLower, 120),
    body: closed
      ? 'Confirmamos a resolução e encerramos este ticket. Obrigado pelo apoio.'
      : 'Reabrimos este ticket para acompanhamento adicional.',
    sentAtIso: nowIso,
  };

  const patch: Record<string, unknown> = {
    status: (closed ? 'fechado' : 'aberto') as SupportTicketStatus,
    lastMessageAtIso: nowIso,
    resolvedAtIso: closed ? ticket.resolvedAtIso || nowIso : '',
    clientLastReadAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };
  if (canAppendNote) {
    patch.messages = [...existingMsgs, statusMsg].slice(-40);
  }

  await updateDoc(doc(db, 'supportTickets', ticket.id), patch);
}

/**
 * Marks a Supplier ticket as read by the Client (updates clientLastReadAtIso).
 */
export async function markClientSupportTicketRead(ticket: SupportTicket): Promise<void> {
  const nowIso = new Date().toISOString();
  if (ticket.clientLastReadAtIso && ticket.clientLastReadAtIso >= (ticket.lastMessageAtIso || '')) {
    return;
  }
  await updateDoc(doc(db, 'supportTickets', ticket.id), {
    clientLastReadAtIso: nowIso,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Worker creates a new technical support ticket in /worker.
 * Atomically writes to both workerPortals/{portalKey}/supportTickets/{id}
 * and hrPortalEvents/{ownerId}/supportTickets/{id}.
 */
export async function createWorkerSupportTicket(params: {
  profile: WorkerPortalProfile;
  category: WorkerSupportTicketCategory;
  priority: WorkerSupportTicketPriority;
  subject: string;
  description: string;
}): Promise<WorkerSupportTicket> {
  const { profile, category, priority, subject, description } = params;
  const cleanSubject = clampStr(subject.trim(), 180);
  const cleanDesc = clampStr(description.trim(), 2500);
  if (!cleanSubject || !cleanDesc) {
    throw new Error('Indique o assunto e a descrição detalhada do problema técnico.');
  }

  const nowIso = new Date().toISOString();
  const ticketRef = doc(collection(db, 'workerPortals', profile.portalKey, 'supportTickets'));
  const ticketId = ticketRef.id;
  const ticketNumber = generateWorkerTicketNumber();

  const initialMsg: WorkerSupportTicketMessage = {
    id: makeMessageId('wmsg'),
    senderType: 'worker',
    senderName: clampStr(profile.fullName || 'Trabalhador', 160),
    body: cleanDesc,
    sentAtIso: nowIso,
  };

  const payload = {
    ticketNumber,
    ownerId: profile.ownerId,
    employeeId: profile.employeeId,
    portalKey: profile.portalKey,
    employeeName: clampStr(profile.fullName || 'Trabalhador', 160),
    employeeMec: clampStr(profile.mecNumber || '', 40),
    department: clampStr(profile.department || '', 120),
    category,
    priority,
    status: 'aberto' as WorkerSupportTicketStatus,
    subject: cleanSubject,
    description: cleanDesc,
    deviceContext: detectDeviceContext('Portal do Trabalhador (/worker)'),
    messages: [initialMsg],
    assignedHrName: '',
    assignedHrEmail: '',
    escalatedTicketId: '',
    escalatedTicketNumber: '',
    escalatedAtIso: '',
    lastMessageAtIso: nowIso,
    resolvedAtIso: '',
    createdAtIso: nowIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'workerPortals', profile.portalKey, 'supportTickets', ticketId), payload);
  batch.set(doc(db, 'hrPortalEvents', profile.ownerId, 'supportTickets', ticketId), payload);
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: profile.ownerId,
    portalKey: profile.portalKey,
    title: `Apoio Técnico (${ticketNumber}) · ${profile.fullName}`,
    body: `${cleanSubject}${profile.mecNumber ? ` (${profile.mecNumber})` : ''}`,
    tag: `portal-sup-${ticketId}`,
    section: 'portal_trabalhador',
    hubTab: 'support',
    targetRoles: ['admin', 'superior'],
  });

  return { id: ticketId, ...payload };
}

/**
 * Worker sends a follow-up message on their ticket.
 */
export async function replyWorkerSupportTicketAsWorker(params: {
  ticket: WorkerSupportTicket;
  body: string;
}): Promise<void> {
  const { ticket, body } = params;
  const cleanBody = clampStr(body.trim(), 2500);
  if (!cleanBody) {
    throw new Error('Escreva a sua mensagem antes de enviar.');
  }
  if ((ticket.messages?.length ?? 0) >= 40) {
    throw new Error('Este ticket atingiu o limite de 40 mensagens. Abra um novo ticket técnico.');
  }

  const nowIso = new Date().toISOString();
  const newMsg: WorkerSupportTicketMessage = {
    id: makeMessageId('wmsg'),
    senderType: 'worker',
    senderName: clampStr(ticket.employeeName || 'Trabalhador', 160),
    body: cleanBody,
    sentAtIso: nowIso,
  };

  const nextMessages = [...(ticket.messages || []), newMsg].slice(-40);
  const nextStatus: WorkerSupportTicketStatus =
    ticket.status === 'aguarda_trabalhador'
      ? 'em_analise'
      : ticket.status === 'resolvido' || ticket.status === 'fechado'
        ? 'aberto'
        : ticket.status;

  const patch = {
    messages: nextMessages,
    status: nextStatus,
    lastMessageAtIso: nowIso,
    resolvedAtIso: nextStatus === 'aberto' ? '' : ticket.resolvedAtIso || '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', ticket.portalKey, 'supportTickets', ticket.id), patch);
  batch.update(doc(db, 'hrPortalEvents', ticket.ownerId, 'supportTickets', ticket.id), patch);
  await batch.commit();

  triggerWorkspaceBackgroundPush({
    ownerId: ticket.ownerId,
    portalKey: ticket.portalKey,
    title: `Resposta em Apoio Técnico (${ticket.ticketNumber || 'Ticket'})`,
    body: `${ticket.employeeName} — ${cleanBody.slice(0, 120)}`,
    tag: `portal-sup-reply-${ticket.id}-${Date.now()}`,
    section: 'portal_trabalhador',
    hubTab: 'support',
    targetRoles: ['admin', 'superior'],
  });
}

/**
 * Worker closes (confirms solved) or reopens a ticket.
 */
export async function setWorkerSupportTicketClosedByWorker(params: {
  ticket: WorkerSupportTicket;
  closed: boolean;
}): Promise<void> {
  const { ticket, closed } = params;
  const nowIso = new Date().toISOString();
  const existingMsgs = ticket.messages || [];
  const statusMsg: WorkerSupportTicketMessage = {
    id: makeMessageId('wmsg'),
    senderType: 'worker',
    senderName: clampStr(ticket.employeeName || 'Trabalhador', 160),
    body: closed
      ? 'Confirmo que o problema técnico foi resolvido. Ticket encerrado.'
      : 'Reabri este ticket porque o problema ainda persiste.',
    sentAtIso: nowIso,
  };

  const nextMessages =
    existingMsgs.length < 40 ? [...existingMsgs, statusMsg] : existingMsgs;
  const patch = {
    messages: nextMessages,
    status: (closed ? 'fechado' : 'aberto') as WorkerSupportTicketStatus,
    lastMessageAtIso: nowIso,
    resolvedAtIso: closed ? ticket.resolvedAtIso || nowIso : '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', ticket.portalKey, 'supportTickets', ticket.id), patch);
  batch.update(doc(db, 'hrPortalEvents', ticket.ownerId, 'supportTickets', ticket.id), patch);
  await batch.commit();
}

/**
 * HR replies to a worker technical ticket (and optionally updates status/priority).
 */
export async function replyWorkerSupportTicketAsHr(params: {
  ticket: WorkerSupportTicket;
  body: string;
  nextStatus: WorkerSupportTicketStatus;
  hrName: string;
  hrEmail: string;
  senderType?: 'hr' | 'supplier_sync';
}): Promise<void> {
  const { ticket, body, nextStatus, hrName, hrEmail, senderType = 'hr' } = params;
  const cleanBody = clampStr(body.trim(), 2500);
  if (!cleanBody) {
    throw new Error('Escreva uma resposta para o trabalhador.');
  }
  if ((ticket.messages?.length ?? 0) >= 40) {
    throw new Error('Este ticket atingiu o limite de 40 mensagens. Encerre-o e peça ao trabalhador para abrir um novo se necessário.');
  }

  const nowIso = new Date().toISOString();
  const newMsg: WorkerSupportTicketMessage = {
    id: makeMessageId(senderType === 'supplier_sync' ? 'smsg' : 'hmsg'),
    senderType,
    senderName: clampStr(
      senderType === 'supplier_sync'
        ? 'Suporte Técnico (via RH)'
        : hrName || 'Recursos Humanos',
      160
    ),
    body: cleanBody,
    sentAtIso: nowIso,
  };

  const nextMessages = [...(ticket.messages || []), newMsg].slice(-40);
  const resolvedAtIso =
    nextStatus === 'resolvido' || nextStatus === 'fechado'
      ? ticket.resolvedAtIso || nowIso
      : '';

  const patch = {
    messages: nextMessages,
    status: nextStatus,
    assignedHrName: clampStr(hrName || ticket.assignedHrName || 'RH', 160),
    assignedHrEmail: clampStr((hrEmail || ticket.assignedHrEmail || '').toLowerCase(), 120),
    lastMessageAtIso: nowIso,
    resolvedAtIso,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', ticket.portalKey, 'supportTickets', ticket.id), patch);
  batch.update(doc(db, 'hrPortalEvents', ticket.ownerId, 'supportTickets', ticket.id), patch);
  await batch.commit();
}

/**
 * HR updates ticket metadata (status, priority, category) without sending a new message.
 */
export async function updateWorkerSupportTicketMetaAsHr(params: {
  ticket: WorkerSupportTicket;
  status?: WorkerSupportTicketStatus;
  priority?: WorkerSupportTicketPriority;
  category?: WorkerSupportTicketCategory;
  hrName: string;
  hrEmail: string;
}): Promise<void> {
  const { ticket, status, priority, category, hrName, hrEmail } = params;
  const nowIso = new Date().toISOString();
  const nextStatus = status ?? ticket.status;
  const patch: Record<string, unknown> = {
    status: nextStatus,
    priority: priority ?? ticket.priority,
    category: category ?? ticket.category,
    assignedHrName: clampStr(ticket.assignedHrName || hrName || 'RH', 160),
    assignedHrEmail: clampStr((ticket.assignedHrEmail || hrEmail || '').toLowerCase(), 120),
    resolvedAtIso:
      nextStatus === 'resolvido' || nextStatus === 'fechado'
        ? ticket.resolvedAtIso || nowIso
        : '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', ticket.portalKey, 'supportTickets', ticket.id), patch);
  batch.update(doc(db, 'hrPortalEvents', ticket.ownerId, 'supportTickets', ticket.id), patch);
  await batch.commit();
}

/**
 * Atomically escalates a Worker technical ticket from Company HR (Level 1)
 * to the Supplier Backoffice /admin (Level 2) in a single 3-document writeBatch.
 */
export async function escalateWorkerTicketToSupplier(params: {
  workerTicket: WorkerSupportTicket;
  workspaceOwnerId: string;
  hrName: string;
  hrEmail: string;
  companyName: string;
  planName: string;
  hrNote?: string;
}): Promise<{ supplierTicketId: string; supplierTicketNumber: string }> {
  const {
    workerTicket,
    workspaceOwnerId,
    hrName,
    hrEmail,
    companyName,
    planName,
    hrNote,
  } = params;

  if (workerTicket.escalatedTicketId) {
    return {
      supplierTicketId: workerTicket.escalatedTicketId,
      supplierTicketNumber: workerTicket.escalatedTicketNumber,
    };
  }

  const normalizedHrEmail = (hrEmail || '').trim().toLowerCase();
  if (!normalizedHrEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedHrEmail)) {
    throw new Error('E-mail do gestor de RH inválido para escalamento ao fornecedor.');
  }

  const nowIso = new Date().toISOString();
  const supplierRef = doc(collection(db, 'supportTickets'));
  const supplierTicketId = supplierRef.id;
  const supplierTicketNumber = generateSupplierTicketNumber();

  const mappedCategory: SupportTicketCategory =
    workerTicket.category === 'acesso_senha' ? 'plano_acesso' : 'tecnico';

  const contextLines = [
    `[Escalado do Portal do Trabalhador · Ticket ${workerTicket.ticketNumber}]`,
    `Trabalhador: ${workerTicket.employeeName}${workerTicket.employeeMec ? ` (MEC ${workerTicket.employeeMec})` : ''}${workerTicket.department ? ` · ${workerTicket.department}` : ''}`,
    workerTicket.deviceContext ? `Ambiente: ${workerTicket.deviceContext}` : '',
    '',
    'Descrição reportada pelo trabalhador:',
    workerTicket.description,
    hrNote?.trim() ? `\nNota técnica do RH (${hrName || 'RH'}):\n${hrNote.trim()}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .trim();

  const cleanDescription = clampStr(contextLines, 3000);

  const supplierPayload = {
    ticketNumber: supplierTicketNumber,
    clientKey: safeEmailKey(normalizedHrEmail),
    ownerId: workspaceOwnerId,
    clientEmail: normalizedHrEmail,
    clientName: clampStr(hrName || companyName || normalizedHrEmail, 160),
    companyName: clampStr(companyName || '', 160),
    planName: clampStr(planName || '', 120),
    category: mappedCategory,
    priority: workerTicket.priority,
    status: 'aberto',
    subject: clampStr(`[Portal /worker] ${workerTicket.subject}`, 180),
    description: cleanDescription,
    messages: [],
    assignedAdminEmail: '',
    assignedAdminName: '',
    lastMessageAtIso: nowIso,
    resolvedAtIso: '',
    originEnvironment: 'worker_escalated',
    originContext: clampStr(workerTicket.deviceContext || 'Portal do Trabalhador (/worker)', 240),
    linkedWorkerTicketId: workerTicket.id,
    linkedWorkerTicketNumber: clampStr(workerTicket.ticketNumber, 40),
    linkedWorkerName: clampStr(workerTicket.employeeName, 160),
    linkedWorkerMec: clampStr(workerTicket.employeeMec || '', 40),
    linkedWorkerPortalKey: workerTicket.portalKey,
    firstResponseAtIso: '',
    clientLastReadAtIso: nowIso,
    adminLastReadAtIso: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const escalationWorkerMsg: WorkerSupportTicketMessage = {
    id: makeMessageId('hmsg'),
    senderType: 'hr',
    senderName: clampStr(hrName || 'Recursos Humanos', 160),
    body: clampStr(
      `O seu pedido técnico foi escalado pela equipa de RH para o Suporte Técnico Especializado (Ref. ${supplierTicketNumber}). Assim que houver retorno técnico, será actualizado neste ticket.${hrNote?.trim() ? `\n\nNota do RH: ${hrNote.trim()}` : ''}`,
      2500
    ),
    sentAtIso: nowIso,
  };

  const existingWorkerMsgs = workerTicket.messages || [];
  const nextWorkerMessages =
    existingWorkerMsgs.length < 40
      ? [...existingWorkerMsgs, escalationWorkerMsg]
      : existingWorkerMsgs;

  const workerPatch = {
    status: 'escalado_fornecedor' as WorkerSupportTicketStatus,
    messages: nextWorkerMessages,
    assignedHrName: clampStr(hrName || workerTicket.assignedHrName || 'RH', 160),
    assignedHrEmail: clampStr(normalizedHrEmail || workerTicket.assignedHrEmail || '', 120),
    escalatedTicketId: supplierTicketId,
    escalatedTicketNumber: supplierTicketNumber,
    escalatedAtIso: nowIso,
    lastMessageAtIso: nowIso,
    resolvedAtIso: '',
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(supplierRef, supplierPayload);
  batch.update(
    doc(db, 'workerPortals', workerTicket.portalKey, 'supportTickets', workerTicket.id),
    workerPatch
  );
  batch.update(
    doc(db, 'hrPortalEvents', workerTicket.ownerId, 'supportTickets', workerTicket.id),
    workerPatch
  );
  await batch.commit();

  return { supplierTicketId, supplierTicketNumber };
}

/**
 * Soft-deletes a worker technical support ticket atomically on both sides (HR only) with justification.
 */
export async function deleteWorkerSupportTicket(params: {
  ticket: WorkerSupportTicket;
  deletionReason: string;
  deletedByName: string;
  deletedByEmail: string;
}): Promise<void> {
  const { ticket } = params;
  const cleanReason = params.deletionReason.trim().slice(0, 1500);
  if (cleanReason.length < 5) {
    throw new Error('Indique uma justificação com pelo menos 5 caracteres para apagar o ticket.');
  }
  const nowIso = new Date().toISOString();
  const patch = {
    deletedAtIso: nowIso,
    deletedByName: params.deletedByName.trim().slice(0, 120) || 'Recursos Humanos',
    deletedByEmail: (params.deletedByEmail || '').trim().toLowerCase().slice(0, 120),
    deletedByRole: 'hr' as const,
    deletionReason: cleanReason,
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', ticket.portalKey, 'supportTickets', ticket.id), patch);
  batch.update(doc(db, 'hrPortalEvents', ticket.ownerId, 'supportTickets', ticket.id), patch);
  await batch.commit();
}

/**
 * Archives or restores a worker technical support ticket atomically on both sides.
 */
export async function archiveWorkerSupportTicket(
  ticket: WorkerSupportTicket,
  archived: boolean
): Promise<void> {
  const nowIso = new Date().toISOString();
  const patch = {
    archived,
    archivedAtIso: archived ? nowIso : '',
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'workerPortals', ticket.portalKey, 'supportTickets', ticket.id), patch);
  batch.update(doc(db, 'hrPortalEvents', ticket.ownerId, 'supportTickets', ticket.id), patch);
  await batch.commit();
}

/**
 * Checks whether a Client ↔ Supplier ticket has an unread reply or proactive opening from the Supplier Admin.
 * Clears cleanly as soon as clientLastReadAtIso >= latest supplier activity timestamp.
 */
export function hasUnreadSupplierReply(ticket: SupportTicket): boolean {
  if (ticket.status === 'fechado') return false;
  const msgs = ticket.messages || [];
  const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
  const isAdminLast =
    lastMsg?.senderType === 'admin' ||
    (msgs.length === 0 && ticket.originEnvironment === 'admin_proactive');
  if (!isAdminLast && ticket.status !== 'aguarda_cliente') return false;
  const latestIso = lastMsg?.sentAtIso || ticket.lastMessageAtIso || '';
  if (!ticket.clientLastReadAtIso) return true;
  return latestIso > ticket.clientLastReadAtIso;
}

/**
 * Checks whether a Client ↔ Supplier ticket has a fresh client message waiting for Admin attention.
 */
export function hasUnreadClientReplyForAdmin(ticket: SupportTicket): boolean {
  if (ticket.status === 'fechado' || ticket.status === 'resolvido') return false;
  if (ticket.status === 'aberto') return true;
  const msgs = ticket.messages || [];
  const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
  if (!lastMsg || lastMsg.senderType !== 'client') return false;
  if (!ticket.adminLastReadAtIso) return true;
  return (lastMsg.sentAtIso || '') > ticket.adminLastReadAtIso;
}

/**
 * Checks whether a Worker support ticket is waiting for worker attention or was updated by HR.
 */
export function isWorkerTicketAwaitingWorker(ticket: WorkerSupportTicket): boolean {
  if (ticket.status === 'aguarda_trabalhador') return true;
  const msgs = ticket.messages || [];
  const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
  return Boolean(
    lastMsg &&
      (lastMsg.senderType === 'hr' || lastMsg.senderType === 'supplier_sync') &&
      ticket.status !== 'fechado'
  );
}
