import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  FolderOpen,
  Inbox,
  Megaphone,
  MessageSquareText,
  Newspaper,
  Scale,
  Send,
  Star,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { PushPermissionState } from '../utils/notificationEngine';
import {
  WORKER_NOTIFICATION_TAB_LABELS,
  type WorkerNotificationItem,
  type WorkerNotificationTab,
} from '../utils/workerNotificationEngine';

interface WorkerNotificationCenterProps {
  items: WorkerNotificationItem[];
  unreadIds: Set<string>;
  pushPermission: PushPermissionState;
  pushEnabled: boolean;
  isIOS: boolean;
  isInstalled: boolean;
  onEnablePush: () => Promise<void>;
  onTogglePushEnabled: (enabled: boolean) => void;
  onSendTest?: () => void;
  onOpenNotification: (item: WorkerNotificationItem) => void;
  onMarkOneRead: (id: string) => void;
  onMarkAllRead: () => void;
}

function formatRelativeTimePt(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Agora mesmo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `Há ${diffHrs} h`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 7) return `Há ${diffDays} dias`;
  try {
    return new Date(ts).toLocaleDateString('pt-AO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function renderCategoryIcon(item: WorkerNotificationItem) {
  switch (item.category) {
    case 'mural_post':
    case 'mural_hr_comment':
      return <Newspaper className="w-4 h-4 text-blue-700" />;
    case 'task_assigned':
      return <ClipboardList className="w-4 h-4 text-amber-700" />;
    case 'task_approval_update':
      return <CheckCircle2 className="w-4 h-4 text-emerald-700" />;
    case 'task_deadline_warning':
      return <Clock className="w-4 h-4 text-amber-600" />;
    case 'task_deadline_overdue':
      return <AlertTriangle className="w-4 h-4 text-rose-600" />;
    case 'task_manager_reminder':
      return <BellRing className="w-4 h-4 text-rose-700" />;
    case 'task_evaluated':
      return <Star className="w-4 h-4 text-amber-500 fill-amber-400" />;
    case 'team_task_approval':
      return <Users className="w-4 h-4 text-indigo-700" />;
    case 'team_task_completed':
      return <Award className="w-4 h-4 text-emerald-700" />;
    case 'vitrina_notice':
      return <Megaphone className="w-4 h-4 text-indigo-700" />;
    case 'official_delivery':
      return <FileText className="w-4 h-4 text-amber-700" />;
    case 'contencioso_act':
      return <Scale className="w-4 h-4 text-rose-700" />;
    case 'gamification_update':
      return <Trophy className="w-4 h-4 text-amber-600" />;
    case 'activity_new':
    case 'activity_status':
      return <CalendarDays className="w-4 h-4 text-emerald-700" />;
    case 'request_update':
      return <Inbox className="w-4 h-4 text-sky-700" />;
    case 'feedback_reply':
    case 'support_reply':
      return <MessageSquareText className="w-4 h-4 text-violet-700" />;
    case 'personal_doc_review':
      return <FolderOpen className="w-4 h-4 text-teal-700" />;
  }
}

export const WorkerNotificationCenter: React.FC<WorkerNotificationCenterProps> = ({
  items,
  unreadIds,
  pushPermission,
  pushEnabled,
  isIOS,
  isInstalled,
  onEnablePush,
  onTogglePushEnabled,
  onSendTest,
  onOpenNotification,
  onMarkOneRead,
  onMarkAllRead,
}) => {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'unread' | 'all' | WorkerNotificationTab>('all');
  const [busyPush, setBusyPush] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = unreadIds.size;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const availableTabs = useMemo(() => {
    const present = new Set<WorkerNotificationTab>();
    for (const item of items) {
      present.add(item.tab);
    }
    const ordered: WorkerNotificationTab[] = [
      'tarefas',
      'mural',
      'vitrina',
      'contencioso',
      'actividades',
      'solicitacoes',
      'sugestoes',
      'suporte',
      'documentos',
      'gamificacao',
    ];
    return ordered.filter((t) => present.has(t));
  }, [items]);

  const visibleItems = useMemo(() => {
    const list = items.filter((item) => {
      if (filterMode === 'unread') return unreadIds.has(item.id);
      if (filterMode === 'all') return true;
      return item.tab === filterMode;
    });
    return list.slice(0, 60);
  }, [items, unreadIds, filterMode]);

  const handleEnablePushClick = async () => {
    setBusyPush(true);
    try {
      await onEnablePush();
    } finally {
      setBusyPush(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notificações (${unreadCount} por ler)`}
        aria-expanded={open}
        className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
      >
        {unreadCount > 0 ? (
          <BellRing className="w-5 h-5 text-blue-900" />
        ) : (
          <Bell className="w-5 h-5" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center leading-none shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px] max-h-[82vh] bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Notificações do Portal
              </h3>
              <p className="text-[11px] text-slate-500">
                {unreadCount > 0
                  ? `${unreadCount} novidade${unreadCount === 1 ? '' : 's'} por ler`
                  : 'Todas as notificações estão lidas'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Ler tudo
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Fechar painel de notificações"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* OS Push Notification Control Strip */}
          <div className="px-4 py-2.5 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
            {pushPermission === 'granted' ? (
              <>
                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                  {pushEnabled ? (
                    <BellRing className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span>
                    Alertas no dispositivo:{' '}
                    <strong className={pushEnabled ? 'text-emerald-700' : 'text-slate-500'}>
                      {pushEnabled ? 'Activos' : 'Pausados'}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {pushEnabled && onSendTest && (
                    <button
                      type="button"
                      onClick={onSendTest}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                    >
                      <Send className="w-3 h-3" />
                      Testar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onTogglePushEnabled(!pushEnabled)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                      pushEnabled
                        ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                        : 'text-white bg-blue-900 hover:bg-blue-800'
                    }`}
                  >
                    {pushEnabled ? 'Pausar' : 'Activar'}
                  </button>
                </div>
              </>
            ) : pushPermission === 'denied' ? (
              <p className="text-[11px] text-amber-800 leading-snug">
                As notificações estão bloqueadas nas definições do navegador. Active a permissão de
                notificações para receber alertas da empresa.
              </p>
            ) : pushPermission === 'unsupported' ? (
              <p className="text-[11px] text-slate-500 leading-snug">
                {isIOS && !isInstalled
                  ? 'No iPhone/iPad, instale a app no Ecrã Principal para activar notificações do sistema.'
                  : 'Este navegador não suporta notificações do sistema; todas as novidades continuam visíveis aqui.'}
              </p>
            ) : (
              <div className="w-full flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-600">
                  Receba alertas instantâneos de qualquer novidade publicada pela empresa.
                </span>
                <button
                  type="button"
                  disabled={busyPush}
                  onClick={() => void handleEnablePushClick()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg shrink-0 disabled:opacity-50"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Activar
                </button>
              </div>
            )}
          </div>

          {/* Filter Bar */}
          {items.length > 0 && (
            <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto bg-slate-50/40">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                  filterMode === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Todas ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unread')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors ${
                  filterMode === 'unread'
                    ? 'bg-blue-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Por ler ({unreadCount})
              </button>
              {availableTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterMode(tab)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors ${
                    filterMode === tab
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {WORKER_NOTIFICATION_TAB_LABELS[tab].split(' ')[0]}
                </button>
              ))}
            </div>
          )}

          {/* Items Feed */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {visibleItems.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-800">
                  {filterMode === 'unread'
                    ? 'Tudo em dia — sem notificações por ler'
                    : 'Sem notificações nesta secção'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Novas publicações no Mural, Vitrina, Documentos, Actividades ou respostas do RH
                  aparecem aqui automaticamente.
                </p>
              </div>
            ) : (
              visibleItems.map((item) => {
                const isUnread = unreadIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`group flex items-start gap-3 px-4 py-3 transition-colors ${
                      isUnread ? 'bg-blue-50/45 hover:bg-blue-50/80' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenNotification(item);
                        setOpen(false);
                      }}
                      className="flex-1 min-w-0 flex items-start gap-3 text-left"
                    >
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                        {renderCategoryIcon(item)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
                            {WORKER_NOTIFICATION_TAB_LABELS[item.tab]}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                            {formatRelativeTimePt(item.createdAtIso)}
                          </span>
                        </div>
                        <p
                          className={`text-xs mt-0.5 leading-snug ${
                            isUnread ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-relaxed">
                          {item.body}
                        </p>
                      </div>
                    </button>

                    {isUnread && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkOneRead(item.id);
                        }}
                        title="Marcar como lida"
                        className="p-1 text-blue-700 hover:bg-blue-100 rounded-md shrink-0 mt-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
