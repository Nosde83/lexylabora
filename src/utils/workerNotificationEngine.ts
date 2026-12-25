import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  isContenciosoDeliveryCategory,
  SALES_TARGET_OUTCOME_LABELS,
  WORKER_DELIVERY_CATEGORY_LABELS,
  WORKER_MURAL_CATEGORY_LABELS,
  WORKER_VITRINA_CATEGORY_LABELS,
  type SalesTargetRecord,
  type WorkerActivityRecord,
  type WorkerDeliveryRecord,
  type WorkerFeedbackRecord,
  type WorkerGamificationProfile,
  type WorkerMuralComment,
  type WorkerMuralPost,
  type WorkerPersonalDocRecord,
  type WorkerPortalProfile,
  type WorkerRequestRecord,
  type WorkerSupportTicket,
  type WorkerTaskRecord,
  type WorkerVitrinaNotice,
  WORKER_SUPPORT_STATUS_LABELS,
} from '../types';
import { formatDatePt } from './lgtData';
import { claimOsNotificationSlot, type PushPermissionState } from './notificationEngine';
import { formatStarsPt, GAMIFICATION_TIER_META } from './workerGamification';
import {
  computeTaskDeadlineStatus,
  getLocalTodayIso,
  type TaskDeadlineStatus,
} from './workerNotificationHelpers';
import { stripFormattingToPlainText } from './richTextFormat';
export { computeTaskDeadlineStatus, type TaskDeadlineStatus };

export type WorkerNotificationTab =
  | 'mural'
  | 'tarefas'
  | 'equipa'
  | 'vitrina'
  | 'contencioso'
  | 'gamificacao'
  | 'actividades'
  | 'solicitacoes'
  | 'sugestoes'
  | 'suporte'
  | 'documentos'
  | 'definicoes';

export type WorkerNotificationCategory =
  | 'mural_post'
  | 'mural_hr_comment'
  | 'task_assigned'
  | 'task_evaluated'
  | 'task_approval_update'
  | 'task_deadline_warning'
  | 'task_deadline_overdue'
  | 'task_manager_reminder'
  | 'team_task_approval'
  | 'team_task_completed'
  | 'vitrina_notice'
  | 'official_delivery'
  | 'contencioso_act'
  | 'gamification_update'
  | 'activity_new'
  | 'activity_status'
  | 'request_update'
  | 'feedback_reply'
  | 'support_reply'
  | 'personal_doc_review'
  | 'sales_target_assigned'
  | 'sales_target_evaluated'
  | 'item_deleted_by_manager';



export interface WorkerNotificationItem {
  id: string;
  tab: WorkerNotificationTab;
  category: WorkerNotificationCategory;
  itemId: string;
  title: string;
  body: string;
  createdAtIso: string;
  priority: 'urgent' | 'normal';
  /**
   * When true, simply opening the tab does NOT mark the item as read —
   * the worker must open the document or explicitly click "Marcar como lida".
   */
  requiresExplicitOpen?: boolean;
  /**
   * True if the underlying Firestore document already proves it was read/confirmed.
   */
  inherentlyRead?: boolean;
}

export interface WorkerPersistedNotificationState {
  readIds: string[];
  dispatchedIds: string[];
  baselineIso: string;
  pushEnabled: boolean;
}

export const WORKER_NOTIFICATION_TAB_LABELS: Record<WorkerNotificationTab, string> = {
  mural: 'Mural da Empresa',
  tarefas: 'Minhas Tarefas',
  equipa: 'Minha Equipa',
  vitrina: 'Vitrina & Documentos',
  contencioso: 'Contencioso',
  gamificacao: 'Classificação & Estrelas',
  actividades: 'Actividades',
  solicitacoes: 'Solicitações',
  sugestoes: 'Sugestões & Reclamações',
  suporte: 'Apoio Técnico',
  documentos: 'Documentos Pessoais',
  definicoes: 'Definições',
};

const MAX_TRACKED_IDS = 400;
const STORAGE_PREFIX = 'lexlabora_worker_notif_state_v1_';
const FIRST_LOGIN_RECENT_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours

function extractTimestampIso(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? '' : val.toISOString();
  }
  if (typeof val === 'object' && val !== null) {
    const maybe = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      try {
        const d = maybe.toDate();
        return Number.isNaN(d.getTime()) ? '' : d.toISOString();
      } catch {
        return '';
      }
    }
    if (typeof maybe.seconds === 'number') {
      return new Date(maybe.seconds * 1000).toISOString();
    }
  }
  return '';
}

function normalizeIsoTimestamp(iso: string): string {
  if (!iso) return '';
  const trimmed = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T08:00:00.000Z`;
  }
  return trimmed;
}

function sanitizeIdList(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 160);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out.length > MAX_TRACKED_IDS ? out.slice(-MAX_TRACKED_IDS) : out;
}

function matchesDepartment(targetDepartment: string, workerDepartment: string): boolean {
  const target = (targetDepartment || '').trim().toLowerCase();
  if (!target) return true;
  const worker = (workerDepartment || '').trim().toLowerCase();
  if (!worker) return true;
  return target === worker;
}

function truncateText(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function buildDefaultWorkerNotificationState(): WorkerPersistedNotificationState {
  return {
    readIds: [],
    dispatchedIds: [],
    baselineIso: '',
    pushEnabled: true,
  };
}

export function readLocalWorkerNotificationState(
  portalKey: string
): WorkerPersistedNotificationState {
  if (typeof window === 'undefined' || !portalKey) {
    return buildDefaultWorkerNotificationState();
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${portalKey}`);
    if (!raw) return buildDefaultWorkerNotificationState();
    const parsed = JSON.parse(raw) as Partial<WorkerPersistedNotificationState>;
    return {
      readIds: sanitizeIdList(parsed.readIds),
      dispatchedIds: sanitizeIdList(parsed.dispatchedIds),
      baselineIso: typeof parsed.baselineIso === 'string' ? parsed.baselineIso.slice(0, 40) : '',
      pushEnabled: typeof parsed.pushEnabled === 'boolean' ? parsed.pushEnabled : true,
    };
  } catch {
    return buildDefaultWorkerNotificationState();
  }
}

export function writeLocalWorkerNotificationState(
  portalKey: string,
  state: WorkerPersistedNotificationState
): void {
  if (typeof window === 'undefined' || !portalKey) return;
  try {
    const payload: WorkerPersistedNotificationState = {
      readIds: sanitizeIdList(state.readIds),
      dispatchedIds: sanitizeIdList(state.dispatchedIds),
      baselineIso: state.baselineIso || '',
      pushEnabled: Boolean(state.pushEnabled),
    };
    window.localStorage.setItem(`${STORAGE_PREFIX}${portalKey}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function mergeWorkerNotificationStates(
  base: WorkerPersistedNotificationState,
  incoming: Partial<WorkerPersistedNotificationState>,
  preferIncomingPushEnabled = false
): WorkerPersistedNotificationState {
  const mergedRead = sanitizeIdList([...base.readIds, ...(incoming.readIds || [])]);
  const mergedDispatched = sanitizeIdList([
    ...base.dispatchedIds,
    ...(incoming.dispatchedIds || []),
  ]);

  let baselineIso = base.baselineIso || '';
  const incBase = typeof incoming.baselineIso === 'string' ? incoming.baselineIso : '';
  if (!baselineIso) {
    baselineIso = incBase;
  } else if (incBase && incBase < baselineIso) {
    baselineIso = incBase;
  }

  const pushEnabled =
    preferIncomingPushEnabled && typeof incoming.pushEnabled === 'boolean'
      ? incoming.pushEnabled
      : base.pushEnabled;

  return {
    readIds: mergedRead,
    dispatchedIds: mergedDispatched,
    baselineIso,
    pushEnabled,
  };
}

export function statesEqual(
  a: WorkerPersistedNotificationState,
  b: WorkerPersistedNotificationState
): boolean {
  if (a.baselineIso !== b.baselineIso || a.pushEnabled !== b.pushEnabled) return false;
  if (a.readIds.length !== b.readIds.length) return false;
  if (a.dispatchedIds.length !== b.dispatchedIds.length) return false;
  for (let i = 0; i < a.readIds.length; i++) {
    if (a.readIds[i] !== b.readIds[i]) return false;
  }
  for (let i = 0; i < a.dispatchedIds.length; i++) {
    if (a.dispatchedIds[i] !== b.dispatchedIds[i]) return false;
  }
  return true;
}

/**
 * Persists the worker's read/dispatched notification state to Firestore so notifications
 * read on one device never repeat on another device or after reopening the PWA.
 */
export async function saveWorkerNotificationStateToFirestore(
  profile: WorkerPortalProfile,
  state: WorkerPersistedNotificationState
): Promise<void> {
  if (!profile?.portalKey || !profile?.ownerId || !profile?.employeeId) return;
  try {
    const safeBaseline =
      state.baselineIso && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(state.baselineIso)
        ? state.baselineIso.slice(0, 40)
        : '';
    await setDoc(doc(db, 'workerPortals', profile.portalKey, 'notificationState', 'readState'), {
      ownerId: profile.ownerId,
      employeeId: profile.employeeId,
      portalKey: profile.portalKey,
      readIds: sanitizeIdList(state.readIds),
      dispatchedIds: sanitizeIdList(state.dispatchedIds),
      baselineIso: safeBaseline,
      pushEnabled: Boolean(state.pushEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Offline or temporarily unavailable — localStorage preserves state seamlessly
  }
}

/**
 * Computes the complete, deterministic feed of company-published novelties across ALL
 * menus of the Worker Portal. Every item has an immutable ID so once read or dispatched,
 * it will never repeat.
 */
export function buildWorkerNotifications(params: {
  profile: WorkerPortalProfile;
  muralPosts: WorkerMuralPost[];
  muralComments: WorkerMuralComment[];
  tasks?: WorkerTaskRecord[];
  teamTasks?: WorkerTaskRecord[];
  notices: WorkerVitrinaNotice[];
  deliveries: WorkerDeliveryRecord[];
  activities: WorkerActivityRecord[];
  requests: WorkerRequestRecord[];
  feedbacks: WorkerFeedbackRecord[];
  supportTickets?: WorkerSupportTicket[];
  personalDocs: WorkerPersonalDocRecord[];
  salesTargets?: SalesTargetRecord[];
  gamificationProfile?: WorkerGamificationProfile | null;
}): WorkerNotificationItem[] {
  const {
    profile,
    muralPosts,
    muralComments,
    tasks = [],
    teamTasks = [],
    notices,
    deliveries,
    activities,
    requests,
    feedbacks,
    supportTickets = [],
    personalDocs,
    salesTargets = [],
    gamificationProfile,
  } = params;

  const items: WorkerNotificationItem[] = [];
  const visiblePostIds = new Set<string>();

  // 1. MURAL DA EMPRESA — Published posts + official HR replies
  for (const post of muralPosts) {
    if (!post.published) continue;
    if (!matchesDepartment(post.targetDepartment, profile.department)) continue;
    visiblePostIds.add(post.id);

    const catLabel = WORKER_MURAL_CATEGORY_LABELS[post.category] || 'Mural';
    const cleanBodyPreview = stripFormattingToPlainText(post.body);
    items.push({
      id: `mural-post:${post.id}`,
      tab: 'mural',
      category: 'mural_post',
      itemId: post.id,
      title: `Mural · ${catLabel}`,
      body: truncateText(
        post.title || cleanBodyPreview || 'Nova publicação da empresa no Mural.',
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        post.publishedAtIso || extractTimestampIso(post.createdAt)
      ),
      priority: post.pinned ? 'urgent' : 'normal',
    });
  }

  for (const comment of muralComments) {
    if (comment.authorType !== 'hr') continue;
    if (!visiblePostIds.has(comment.postId)) continue;
    items.push({
      id: `mural-hr-comment:${comment.id}`,
      tab: 'mural',
      category: 'mural_hr_comment',
      itemId: comment.postId,
      title: 'Comentário do RH no Mural',
      body: truncateText(
        `${comment.authorName || 'Recursos Humanos'}: ${stripFormattingToPlainText(comment.body)}`,
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        comment.createdAtIso || extractTimestampIso(comment.createdAt)
      ),
      priority: 'normal',
    });
  }

  // 2. VITRINA & DOCUMENTOS — Public company notices + private HR official deliveries
  for (const notice of notices) {
    if (!notice.published) continue;
    const catLabel = WORKER_VITRINA_CATEGORY_LABELS[notice.category] || 'Comunicado';
    const cleanNoticeBody = stripFormattingToPlainText(notice.body);
    items.push({
      id: `vitrina-notice:${notice.id}`,
      tab: 'vitrina',
      category: 'vitrina_notice',
      itemId: notice.id,
      title: `Vitrina · ${catLabel}`,
      body: truncateText(
        notice.title + (cleanNoticeBody ? ` — ${cleanNoticeBody}` : ''),
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        notice.publishedAtIso || extractTimestampIso(notice.createdAt)
      ),
      priority: notice.pinned ? 'urgent' : 'normal',
    });
  }

  for (const del of deliveries) {
    const catLabel = WORKER_DELIVERY_CATEGORY_LABELS[del.category] || 'Documento Oficial';
    const isContencioso = isContenciosoDeliveryCategory(del.category);
    const isUrgent = del.requiresAcknowledgement || isContencioso;
    const inherentlyRead =
      del.status === 'confirmado' ||
      (del.status === 'lido' && !del.requiresAcknowledgement);

    items.push({
      id: `delivery:${del.id}`,
      tab: isContencioso ? 'contencioso' : 'vitrina',
      category: isContencioso ? 'contencioso_act' : 'official_delivery',
      itemId: del.id,
      title: isContencioso
        ? `Contencioso · ${catLabel}`
        : `Documento do RH · ${catLabel}`,
      body: truncateText(
        del.title +
          (del.requiresAcknowledgement && del.status !== 'confirmado'
            ? ' (Requer confirmação de recepção)'
            : ''),
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        del.sentAtIso || extractTimestampIso(del.createdAt)
      ),
      priority: isUrgent ? 'urgent' : 'normal',
      requiresExplicitOpen: true,
      inherentlyRead,
    });
  }

  // 3. ACTIVIDADES — Published company activities + cancellations
  for (const act of activities) {
    if (!act.published) continue;
    if (!matchesDepartment(act.targetDepartment, profile.department)) continue;

    if (act.status === 'cancelada') {
      items.push({
        id: `activity-status:${act.id}:cancelada`,
        tab: 'actividades',
        category: 'activity_status',
        itemId: act.id,
        title: 'Actividade Cancelada',
        body: truncateText(
          `${act.title}${act.dateIso ? ` (${formatDatePt(act.dateIso)})` : ''} foi cancelada pela empresa.`,
          130
        ),
        createdAtIso: normalizeIsoTimestamp(
          extractTimestampIso(act.updatedAt) ||
            extractTimestampIso(act.createdAt) ||
            act.dateIso
        ),
        priority: 'urgent',
      });
    } else if (act.status === 'agendada') {
      const dateStr = act.dateIso ? formatDatePt(act.dateIso) : '';
      items.push({
        id: `activity:${act.id}`,
        tab: 'actividades',
        category: 'activity_new',
        itemId: act.id,
        title: `${act.mandatory ? 'Actividade Obrigatória' : 'Nova Actividade'}${
          dateStr ? ` · ${dateStr}` : ''
        }`,
        body: truncateText(
          `${act.title}${act.startTime ? ` às ${act.startTime}` : ''}${
            act.location ? ` · ${act.location}` : ''
          }`,
          130
        ),
        createdAtIso: normalizeIsoTimestamp(
          extractTimestampIso(act.createdAt) || act.dateIso
        ),
        priority: act.mandatory ? 'urgent' : 'normal',
      });
    }
  }

  // 4. SOLICITAÇÕES — HR updates/completions/rejections/deletions on worker requests
  for (const req of requests) {
    if (req.deletedAtIso) {
      items.push({
        id: `request-deleted:${req.id}:${req.deletedAtIso}`,
        tab: 'solicitacoes',
        category: 'item_deleted_by_manager',
        itemId: req.id,
        title: `Solicitação Apagada · ${truncateText(req.subject, 55)}`,
        body: truncateText(
          `${req.deletedByName || 'Superior Hierárquico'}: ${
            req.deletionReason || 'Registo apagado com justificação.'
          }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(req.deletedAtIso),
        priority: 'urgent',
      });
      continue;
    }
    if (req.status === 'pendente' || req.status === 'cancelado') continue;
    const versionKey = req.handledAtIso || req.responseDeliveryId || 'v1';
    const statusLabel =
      req.status === 'concluido'
        ? 'Solicitação Concluída'
        : req.status === 'recusado'
        ? 'Solicitação Recusada'
        : 'Solicitação em Tratamento';
    const defaultBody =
      req.status === 'concluido'
        ? req.responseDeliveryId
          ? 'O documento solicitado já foi emitido e está disponível para abrir.'
          : 'O seu pedido foi concluído pelos Recursos Humanos.'
        : req.status === 'recusado'
        ? 'Os Recursos Humanos responderam à sua solicitação.'
        : 'A sua solicitação encontra-se em tratamento pelos Recursos Humanos.';

    items.push({
      id: `request:${req.id}:${req.status}:${versionKey}`,
      tab: 'solicitacoes',
      category: 'request_update',
      itemId: req.id,
      title: `${statusLabel} · ${truncateText(req.subject, 60)}`,
      body: truncateText(req.hrResponseNote || defaultBody, 130),
      createdAtIso: normalizeIsoTimestamp(
        req.handledAtIso || extractTimestampIso(req.updatedAt) || req.createdAtIso
      ),
      priority: req.status === 'concluido' || req.status === 'recusado' ? 'urgent' : 'normal',
    });
  }

  // 5. SUGESTÕES & RECLAMAÇÕES — HR reply, status progression, or deletion
  for (const fb of feedbacks) {
    if (fb.deletedAtIso) {
      items.push({
        id: `feedback-deleted:${fb.id}:${fb.deletedAtIso}`,
        tab: 'sugestoes',
        category: 'item_deleted_by_manager',
        itemId: fb.id,
        title: `Comunicação Apagada · ${truncateText(fb.subject, 55)}`,
        body: truncateText(
          `${fb.deletedByName || 'Superior Hierárquico'}: ${
            fb.deletionReason || 'Registo apagado com justificação.'
          }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(fb.deletedAtIso),
        priority: 'urgent',
      });
      continue;
    }
    if (fb.status === 'recebida' && !fb.hrResponse.trim()) continue;
    const versionKey = fb.handledAtIso || (fb.hrResponse.trim() ? 'reply' : 'v1');
    items.push({
      id: `feedback:${fb.id}:${fb.status}:${versionKey}`,
      tab: 'sugestoes',
      category: 'feedback_reply',
      itemId: fb.id,
      title: `Resposta do RH · ${truncateText(fb.subject, 60)}`,
      body: truncateText(
        fb.hrResponse ||
          'O estado da sua sugestão/reclamação foi actualizado pelos Recursos Humanos.',
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        fb.handledAtIso || extractTimestampIso(fb.updatedAt) || fb.createdAtIso
      ),
      priority: fb.hrResponse.trim() ? 'urgent' : 'normal',
    });
  }

  // 5b. SUPORTE TÉCNICO — HR/Supplier Sync replies, updates, or deletion
  for (const ticket of supportTickets) {
    if (ticket.deletedAtIso) {
      items.push({
        id: `support-deleted:${ticket.id}:${ticket.deletedAtIso}`,
        tab: 'suporte',
        category: 'item_deleted_by_manager',
        itemId: ticket.id,
        title: `Ticket Apagado (${ticket.ticketNumber})`,
        body: truncateText(
          `${ticket.deletedByName || 'Superior Hierárquico'}: ${
            ticket.deletionReason || 'Ticket apagado com justificação.'
          }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(ticket.deletedAtIso),
        priority: 'urgent',
      });
      continue;
    }
    const msgs = ticket.messages || [];
    const lastNonWorker = [...msgs]
      .reverse()
      .find((m) => m.senderType === 'hr' || m.senderType === 'supplier_sync');
    if (!lastNonWorker && ticket.status === 'aberto') continue;
    const statusLabel = WORKER_SUPPORT_STATUS_LABELS[ticket.status] || ticket.status;
    const versionKey = lastNonWorker?.id || ticket.resolvedAtIso || ticket.escalatedAtIso || 'v1';
    items.push({
      id: `support:${ticket.id}:${ticket.status}:${versionKey}`,
      tab: 'suporte',
      category: 'support_reply',
      itemId: ticket.id,
      title: `Suporte ${ticket.ticketNumber} · ${statusLabel}`,
      body: truncateText(
        lastNonWorker?.body || `O estado do ticket "${ticket.subject}" foi actualizado.`,
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        lastNonWorker?.sentAtIso ||
          ticket.lastMessageAtIso ||
          extractTimestampIso(ticket.updatedAt) ||
          ticket.createdAtIso
      ),
      priority:
        ticket.status === 'aguarda_trabalhador' || ticket.status === 'resolvido'
          ? 'urgent'
          : 'normal',
    });
  }

  // 6. DOCUMENTOS PESSOAIS — HR validation or rejection
  for (const pdoc of personalDocs) {
    if (pdoc.status !== 'validado' && pdoc.status !== 'rejeitado') continue;
    const versionKey = pdoc.reviewedAtIso || 'v1';
    items.push({
      id: `pdoc:${pdoc.id}:${pdoc.status}:${versionKey}`,
      tab: 'documentos',
      category: 'personal_doc_review',
      itemId: pdoc.id,
      title:
        pdoc.status === 'validado'
          ? 'Documento Pessoal Validado'
          : 'Documento Pessoal Rejeitado',
      body: truncateText(
        `${pdoc.title}${pdoc.reviewNote ? ` — ${pdoc.reviewNote}` : ''}`,
        130
      ),
      createdAtIso: normalizeIsoTimestamp(
        pdoc.reviewedAtIso || extractTimestampIso(pdoc.updatedAt) || pdoc.uploadedAtIso
      ),
      priority: pdoc.status === 'rejeitado' ? 'urgent' : 'normal',
    });
  }

  // 7. CLASSIFICAÇÃO & ESTRELAS — Deterministic milestone notification when synced tier/star/disciplinary standing updates
  if (gamificationProfile && gamificationProfile.computedAtIso) {
    const tierMeta = GAMIFICATION_TIER_META[gamificationProfile.tier];
    const halfStarBucket = Math.round(gamificationProfile.stars * 2);
    const disciplinaryCount =
      (gamificationProfile.warningsTotalCount || 0) +
      (gamificationProfile.processesTotalCount || 0);
    items.push({
      id: `gamification:${gamificationProfile.tier}:${halfStarBucket}:${gamificationProfile.badges.length}:${disciplinaryCount}`,
      tab: 'gamificacao',
      category: 'gamification_update',
      itemId: 'current',
      title: `Classificação Actualizada · ${formatStarsPt(gamificationProfile.stars)} ★ (${tierMeta.shortLabel})`,
      body: truncateText(
        `${gamificationProfile.totalScore}/100 pts · ${gamificationProfile.statusNote}`,
        130
      ),
      createdAtIso: normalizeIsoTimestamp(gamificationProfile.computedAtIso),
      priority: gamificationProfile.tier === 'acompanhamento' ? 'urgent' : 'normal',
    });
  }

  // 8. MINHAS TAREFAS — Assigned tasks (24h response), Approval Decisions, Automatic Deadline Thresholds, Manager Reminders & Evaluations
  const nowForDeadlines = new Date();
  const todayStr = getLocalTodayIso(nowForDeadlines);

  for (const task of tasks) {
    if (task.deletedAtIso) {
      items.push({
        id: `task-deleted:${task.id}:${task.deletedAtIso}`,
        tab: 'tarefas',
        category: 'item_deleted_by_manager',
        itemId: task.id,
        title: `Tarefa Apagada (${task.code})`,
        body: truncateText(
          `${task.deletedByName || 'Superior Hierárquico'}: ${
            task.deletionReason || 'Tarefa apagada com justificação.'
          }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(task.deletedAtIso),
        priority: 'urgent',
      });
      continue;
    }
    if (task.status === 'cancelada') continue;
    const isSelfTask = task.origin === 'worker_self';

    // 8a. HR-assigned task notification (24h acceptance window)
    if (!isSelfTask) {
      items.push({
        id: `task-assigned:${task.id}`,
        tab: 'tarefas',
        category: 'task_assigned',
        itemId: task.id,
        title: `Nova Tarefa (${task.code}) · Responder em 24h`,
        body: truncateText(
          `${task.title} — Prazo: ${formatDatePt(task.dueDate)} · Atribuída por ${task.assignedByName}`,
          130
        ),
        createdAtIso: normalizeIsoTimestamp(
          task.assignedAtIso || extractTimestampIso(task.createdAt)
        ),
        priority: task.priority === 'Urgente' || task.status === 'aguarda_aceitacao' ? 'urgent' : 'normal',
        requiresExplicitOpen: task.status === 'aguarda_aceitacao',
        inherentlyRead: task.status !== 'aguarda_aceitacao',
      });
    }

    // 8b. Manager approval decision for worker self-created tasks
    if (
      isSelfTask &&
      task.requiresManagerApproval &&
      (task.approvalStatus === 'aprovada' || task.approvalStatus === 'rejeitada')
    ) {
      const approved = task.approvalStatus === 'aprovada';
      items.push({
        id: `task-approval:${task.id}:${task.approvalStatus}:${task.approvedAtIso || 'v1'}`,
        tab: 'tarefas',
        category: 'task_approval_update',
        itemId: task.id,
        title: approved
          ? `Tarefa Aprovada (${task.code}) · Conta p/ Gamificação`
          : `Aprovação Recusada (${task.code}) · Tarefa Pessoal`,
        body: truncateText(
          approved
            ? `"${task.title}" foi aprovada por ${task.approvedByName || 'Superior Hierárquico'} e contará para avaliação e gamificação.`
            : `"${task.title}" não foi aprovada para avaliação${
                task.approvalRejectionReason ? `: ${task.approvalRejectionReason}` : ' (mantém-se como tarefa pessoal).'
              }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(
          task.approvedAtIso || extractTimestampIso(task.updatedAt) || task.assignedAtIso
        ),
        priority: 'urgent',
      });
    }

    // 8c. Automatic deadline threshold alert — applies to ALL active tasks using milestone IDs (zero daily spam)
    const deadlineInfo = computeTaskDeadlineStatus(task, nowForDeadlines);
    if (deadlineInfo.state === 'overdue' && deadlineInfo.daysLeft !== null) {
      const overdueDays = Math.abs(deadlineInfo.daysLeft);
      const milestone =
        overdueDays <= 1 ? 'd1' : overdueDays <= 3 ? 'd3' : overdueDays <= 7 ? 'w1' : 'late';
      items.push({
        id: `task-deadline-overdue:${task.id}:${task.dueDate}:${milestone}`,
        tab: 'tarefas',
        category: 'task_deadline_overdue',
        itemId: task.id,
        title: `Prazo Ultrapassado (${task.code}) · ${overdueDays} dia${overdueDays === 1 ? '' : 's'} em atraso`,
        body: truncateText(
          `${task.title} — Prazo expirou em ${formatDatePt(task.dueDate)}${
            isSelfTask && !task.countsForGamification ? ' (Tarefa Pessoal)' : ''
          }.`,
          135
        ),
        createdAtIso: `${todayStr}T08:30:00.000Z`,
        priority: 'urgent',
      });
    } else if (deadlineInfo.state === 'due_today') {
      items.push({
        id: `task-deadline-today:${task.id}:${task.dueDate}`,
        tab: 'tarefas',
        category: 'task_deadline_warning',
        itemId: task.id,
        title: `Prazo Termina Hoje (${task.code})`,
        body: truncateText(
          `${task.title} vence hoje (${formatDatePt(task.dueDate)}). Conclua atempadamente.`,
          135
        ),
        createdAtIso: `${todayStr}T08:00:00.000Z`,
        priority: 'urgent',
      });
    } else if (deadlineInfo.state === 'within_threshold' && deadlineInfo.daysLeft !== null) {
      items.push({
        id: `task-deadline-soon:${task.id}:${task.dueDate}`,
        tab: 'tarefas',
        category: 'task_deadline_warning',
        itemId: task.id,
        title: `Limiar de Prazo (${task.code}) · Falta${deadlineInfo.daysLeft === 1 ? '' : 'm'} ${deadlineInfo.daysLeft} dia${deadlineInfo.daysLeft === 1 ? '' : 's'}`,
        body: truncateText(
          `${task.title} — Prazo em ${formatDatePt(task.dueDate)} (alerta configurado para ${deadlineInfo.thresholdDays} dia${deadlineInfo.thresholdDays === 1 ? '' : 's'} antes).`,
          135
        ),
        createdAtIso: `${todayStr}T07:30:00.000Z`,
        priority: deadlineInfo.daysLeft <= 1 || task.priority === 'Urgente' ? 'urgent' : 'normal',
      });
    }

    // 8d. Manual deadline reminder sent directly by the Manager / Superior
    if (task.lastManagerReminderAtIso) {
      items.push({
        id: `task-manager-reminder:${task.id}:${task.lastManagerReminderAtIso}`,
        tab: 'tarefas',
        category: 'task_manager_reminder',
        itemId: task.id,
        title: `Aviso de Prazo do Gestor (${task.code})`,
        body: truncateText(
          `${task.lastManagerReminderByName || 'Gestor'}: ${
            task.lastManagerReminderMessage ||
            `Lembrete sobre o prazo da tarefa "${task.title}" (${formatDatePt(task.dueDate)}).`
          }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(task.lastManagerReminderAtIso),
        priority: 'urgent',
      });
    }

    // 8e. Task evaluation notification (includes mandatory LGT response & disobedience alerts)
    if (task.status === 'avaliada' && typeof task.evaluationStars === 'number' && task.evaluationStars > 0) {
      const respStatus = task.workerEvalResponseStatus || 'pendente';
      const needsResponse = respStatus === 'pendente';
      const isDisobedience = respStatus === 'desobediencia_registada';
      items.push({
        id: `task-evaluated:${task.id}:${task.evaluatedAtIso || task.evaluationStars}:${respStatus}`,
        tab: 'tarefas',
        category: 'task_evaluated',
        itemId: task.id,
        title: isDisobedience
          ? `Desobediência Registada LGT (${task.code})`
          : needsResponse
          ? `Avaliação Obriga Resposta (${task.code}) · ${task.evaluationStars}/5 ★`
          : `Tarefa Avaliada (${task.code}) · ${task.evaluationStars}/5 ★`,
        body: truncateText(
          isDisobedience
            ? `Falta de resposta à avaliação de "${task.title}" registada nos termos da LGT.`
            : needsResponse
            ? `${task.title} — Deve obrigatoriamente «Aceitar» ou «Pedir reavaliação» (omissão punível nos termos da LGT vigente).`
            : `${task.title}${task.evaluationNote ? ` — "${task.evaluationNote}"` : ''}`,
          155
        ),
        createdAtIso: normalizeIsoTimestamp(
          (isDisobedience ? task.disobedienceRecordedAtIso : '') ||
            task.evaluatedAtIso ||
            extractTimestampIso(task.updatedAt) ||
            task.assignedAtIso
        ),
        priority: isDisobedience || needsResponse ? 'urgent' : 'normal',
        requiresExplicitOpen: needsResponse || isDisobedience,
        inherentlyRead: respStatus === 'aceite' || respStatus === 'reavaliacao_pedida',
      });
    }
  }

  // 9. MINHA EQUIPA (Exclusive to Workers defined as Gestor de Equipa)
  if (profile.isTeamManager && teamTasks.length > 0) {
    for (const task of teamTasks) {
      if (task.deletedAtIso) continue;
      if (task.status === 'aguarda_aprovacao') {
        items.push({
          id: `team-approval:${task.id}`,
          tab: 'equipa',
          category: 'team_task_approval',
          itemId: task.id,
          title: `Pedido de Aprovação da Equipa (${task.code})`,
          body: truncateText(
            `${task.assigneeName} submeteu "${task.title}" para aprovação e avaliação.`,
            140
          ),
          createdAtIso: normalizeIsoTimestamp(
            task.assignedAtIso || extractTimestampIso(task.createdAt)
          ),
          priority: 'urgent',
        });
      } else if (task.status === 'concluida') {
        items.push({
          id: `team-completed:${task.id}:${task.completedAtIso || 'v1'}`,
          tab: 'equipa',
          category: 'team_task_completed',
          itemId: task.id,
          title: `Tarefa Concluída para Avaliar (${task.code})`,
          body: truncateText(
            `${task.assigneeName} concluiu "${task.title}". Avalie o desempenho em Minha Equipa.`,
            140
          ),
          createdAtIso: normalizeIsoTimestamp(
            task.completedAtIso || extractTimestampIso(task.updatedAt) || task.assignedAtIso
          ),
          priority: 'urgent',
        });
      } else if (task.status === 'avaliada' && task.workerEvalResponseStatus === 'reavaliacao_pedida') {
        items.push({
          id: `team-reeval:${task.id}:${task.workerEvalRespondedAtIso || 'v1'}`,
          tab: 'equipa',
          category: 'team_task_completed',
          itemId: task.id,
          title: `Pedido de Reavaliação da Equipa (${task.code})`,
          body: truncateText(
            `${task.assigneeName} pediu reavaliação em "${task.title}"${
              task.workerEvalResponseNote ? `: "${task.workerEvalResponseNote}"` : '.'
            }`,
            145
          ),
          createdAtIso: normalizeIsoTimestamp(
            task.workerEvalRespondedAtIso || extractTimestampIso(task.updatedAt) || task.evaluatedAtIso
          ),
          priority: 'urgent',
        });
      }
    }
  }

  // 10. METAS DE VENDA PERIÓDICAS (Assigned, Evaluated & Soft-Deleted)
  for (const target of salesTargets) {
    if (target.deletedAtIso) {
      items.push({
        id: `sales-deleted:${target.id}:${target.deletedAtIso}`,
        tab: 'gamificacao',
        category: 'item_deleted_by_manager',
        itemId: target.id,
        title: `Meta de Venda Apagada (${target.code})`,
        body: truncateText(
          `${target.deletedByName || 'Superior Hierárquico'}: ${
            target.deletionReason || 'Meta apagada com justificação.'
          }`,
          140
        ),
        createdAtIso: normalizeIsoTimestamp(target.deletedAtIso),
        priority: 'urgent',
      });
      continue;
    }
    if (target.status === 'cancelada') continue;
    if (target.status === 'avaliada' && target.evaluatedAtIso) {
      const outcomeLabel = SALES_TARGET_OUTCOME_LABELS[target.outcome] || 'Avaliada';
      const respStatus = target.workerEvalResponseStatus || 'pendente';
      const needsResponse = respStatus === 'pendente';
      const isDisobedience = respStatus === 'desobediencia_registada';
      items.push({
        id: `sales-target-evaluated:${target.id}:${target.evaluatedAtIso}:${respStatus}`,
        tab: 'gamificacao',
        category: 'sales_target_evaluated',
        itemId: target.id,
        title: isDisobedience
          ? `Desobediência Registada LGT (${target.code})`
          : needsResponse
          ? `Meta Avaliada Obriga Resposta (${target.code}) · ${Math.round(target.achievementPercent)}%`
          : `Meta Avaliada (${target.code}) · ${Math.round(target.achievementPercent)}%`,
        body: truncateText(
          isDisobedience
            ? `Falta de resposta à avaliação da meta "${target.title}" registada nos termos da LGT.`
            : needsResponse
            ? `${target.title} (${outcomeLabel}) — Deve obrigatoriamente «Aceitar» ou «Pedir reavaliação» (LGT).`
            : `${target.title} (${target.periodLabel}) — ${outcomeLabel}${
                target.evaluationNote ? `: ${target.evaluationNote}` : ''
              }`,
          155
        ),
        createdAtIso: normalizeIsoTimestamp(
          (isDisobedience ? target.disobedienceRecordedAtIso : '') ||
            target.evaluatedAtIso ||
            extractTimestampIso(target.updatedAt) ||
            target.assignedAtIso
        ),
        priority:
          isDisobedience || needsResponse || target.outcome === 'nao_atingida' || target.outcome === 'superada'
            ? 'urgent'
            : 'normal',
        requiresExplicitOpen: needsResponse || isDisobedience,
        inherentlyRead: respStatus === 'aceite' || respStatus === 'reavaliacao_pedida',
      });
    } else if (target.status === 'em_curso' || target.status === 'aguarda_avaliacao') {
      items.push({
        id: `sales-target-assigned:${target.id}`,
        tab: 'gamificacao',
        category: 'sales_target_assigned',
        itemId: target.id,
        title: `Nova Meta de Venda (${target.code}) · ${target.periodLabel}`,
        body: truncateText(
          `${target.title} — Objectivo: ${target.targetAmount.toLocaleString('pt-AO')} ${target.currency} (${formatDatePt(target.startDate)} a ${formatDatePt(target.endDate)}).`,
          135
        ),
        createdAtIso: normalizeIsoTimestamp(
          target.assignedAtIso || extractTimestampIso(target.createdAt)
        ),
        priority: 'normal',
      });
    }
  }

  // Deduplicate by ID and sort newest first
  const byId = new Map<string, WorkerNotificationItem>();
  for (const item of items) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
  );
}

/**
 * Determines whether a notification is considered unread for the worker.
 * Accounts for explicit readIds, inherently read domain docs (e.g., already opened deliveries),
 * and the worker's initial baseline so historical pre-existing posts don't flood as unread.
 */
export function isWorkerNotificationUnread(
  item: WorkerNotificationItem,
  readIds: Set<string>,
  baselineIso: string
): boolean {
  if (item.inherentlyRead) return false;
  if (readIds.has(item.id)) return false;

  // For deliveries that still require action (unread / unconfirmed), ALWAYS show unread
  if (item.requiresExplicitOpen) {
    return true;
  }

  // If baseline is established, items strictly older than (baseline - 48h) that pre-date
  // first-ever portal initialization are treated as historical unless still unread within window.
  if (baselineIso && item.createdAtIso) {
    const baseMs = Date.parse(baselineIso);
    const itemMs = Date.parse(item.createdAtIso);
    if (!Number.isNaN(baseMs) && !Number.isNaN(itemMs)) {
      if (itemMs < baseMs - FIRST_LOGIN_RECENT_WINDOW_MS) {
        return false;
      }
    }
  }

  return true;
}

export function getWorkerPushPermission(): PushPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestWorkerPushPermission(): Promise<PushPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Dispatches an OS-level notification through the active Service Worker (or direct Notification API fallback).
 * Uses a deterministic tag + renotify:false so the OS never duplicates the same alert.
 */
export async function dispatchWorkerOsNotification(params: {
  notificationId: string;
  title: string;
  body: string;
  tab: WorkerNotificationTab;
  itemId?: string | null;
  companyName?: string;
  cooldownMs?: number;
  renotify?: boolean;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const deterministicTag = `llw-${params.notificationId.replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 96)}`;
  if (!claimOsNotificationSlot(`worker:${deterministicTag}`, params.cooldownMs)) {
    return false;
  }

  const fullTitle = params.companyName
    ? `${params.companyName} · ${params.title}`
    : params.title;

  const notifData = {
    portal: 'worker',
    workerTab: params.tab,
    itemId: params.itemId || null,
    notificationId: params.notificationId,
  };

  const options: NotificationOptions = {
    body: params.body,
    icon: '/worker-pwa-192x192.png?v=2',
    badge: '/worker-pwa-192x192.png?v=2',
    tag: deterministicTag,
    requireInteraction: false,
    data: notifData,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(fullTitle, {
          ...options,
          // Explicit renotify: false (unless manual test) guarantees OS will not buzz/duplicate the same tag
          ...({ renotify: Boolean(params.renotify) } as Record<string, unknown>),
        });
        return true;
      }
    }
  } catch {
    // Fall through to direct Notification API
  }

  try {
    const n = new Notification(fullTitle, options);
    n.onclick = () => {
      window.focus();
      window.dispatchEvent(
        new CustomEvent('lexlabora-worker-open-notification', {
          detail: {
            tab: params.tab,
            itemId: params.itemId || null,
            notificationId: params.notificationId,
          },
        })
      );
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Updates the installed PWA icon badge (Android, Windows, macOS, iOS 16.4+ Home Screen PWA)
 * with the current unread notification count. Safe no-op on unsupported browsers.
 */
export function updateWorkerAppBadge(unreadCount: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
      nav.setAppBadge(unreadCount).catch(() => {});
    } else if (unreadCount <= 0 && typeof nav.clearAppBadge === 'function') {
      nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported Badging API errors
  }
}
