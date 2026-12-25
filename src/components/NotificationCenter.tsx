import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  CalendarHeart,
  Check,
  CheckCheck,
  ClipboardCheck,
  Send,
} from 'lucide-react';
import type { AppLanguage, NavSection } from '../types';
import { I18N } from '../utils/i18n';
import type { ComplianceAlert, PushPermissionState } from '../utils/notificationEngine';

interface NotificationCenterProps {
  language: AppLanguage;
  alerts: ComplianceAlert[];
  readAlertIds: Set<string>;
  pushPermission: PushPermissionState;
  pushEnabled: boolean;
  onTogglePush: () => void;
  onSendTest?: () => void;
  onMarkOneRead?: (alertId: string) => void;
  onMarkAllRead: () => void;
  onOpenAlert: (alert: ComplianceAlert) => void;
}

type FilterMode = 'all' | 'critical' | 'deadlines' | 'followups';

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  language,
  alerts,
  readAlertIds,
  pushPermission,
  pushEnabled,
  onTogglePush,
  onSendTest,
  onMarkOneRead,
  onMarkAllRead,
  onOpenAlert,
}) => {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('all');
  const containerRef = useRef<HTMLDivElement>(null);
  const dict = I18N[language];
  const nd = dict.notifications;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => alerts.filter((a) => !readAlertIds.has(a.id)).length,
    [alerts, readAlertIds]
  );

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === 'critical') return a.severity === 'critical';
      if (filter === 'deadlines') {
        return (
          a.category === 'prescription' ||
          a.category === 'convocation' ||
          a.category === 'interview' ||
          a.category === 'decision'
        );
      }
      if (filter === 'followups') return a.category === 'followup' || a.category === 'assignment';
      return true;
    });
  }, [alerts, filter]);

  const pushActive = pushPermission === 'granted' && pushEnabled;

  const pushStatusText =
    pushPermission === 'unsupported'
      ? nd.pushUnsupported
      : pushPermission === 'denied'
        ? nd.pushBlocked
        : pushActive
          ? nd.pushEnabled
          : nd.pushDisabled;

  const handleSelectAlert = (alert: ComplianceAlert) => {
    onOpenAlert(alert);
    setOpen(false);
  };

  const sectionIcon = (sec: NavSection, sev: ComplianceAlert['severity']) => {
    if (sev === 'critical') {
      return <AlertTriangle className="w-4 h-4 text-red-700" />;
    }
    if (sec === 'portal_trabalhador') {
      return <CalendarHeart className="w-4 h-4 text-rose-600" />;
    }
    if (sec === 'atribuicoes') {
      return <ClipboardCheck className="w-4 h-4 text-amber-700" />;
    }
    return <CalendarClock className="w-4 h-4 text-blue-800" />;
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
        aria-label={nd.centerTitle}
        aria-expanded={open}
      >
        {unreadCount > 0 ? (
          <BellRing className="w-4.5 h-4.5 text-blue-900" />
        ) : pushActive ? (
          <BellRing className="w-4.5 h-4.5 text-slate-700" />
        ) : (
          <Bell className="w-4.5 h-4.5 text-slate-600" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{nd.centerTitle}</h3>
              <p className="text-[11px] text-slate-500">
                {unreadCount > 0
                  ? `${unreadCount} ${nd.unreadCount}`
                  : nd.allCaughtUp}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {nd.markAllRead}
              </button>
            )}
          </div>

          {/* Push Notifications Control Strip */}
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {pushActive ? (
                  <BellRing className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <BellOff className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">{nd.pushTitle}</p>
                  <p className="text-[11px] text-slate-500 truncate">{pushStatusText}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {pushActive && onSendTest && (
                  <button
                    type="button"
                    onClick={onSendTest}
                    title={nd.sendTest}
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3 h-3" />
                    Testar
                  </button>
                )}
                {pushPermission !== 'unsupported' && pushPermission !== 'denied' && (
                  <button
                    type="button"
                    onClick={onTogglePush}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                      pushActive
                        ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                        : 'bg-blue-900 text-white hover:bg-blue-800'
                    }`}
                  >
                    {pushActive ? nd.disablePush : nd.enablePush}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'all', label: nd.filterAll },
                { id: 'critical', label: nd.filterCritical },
                { id: 'deadlines', label: nd.filterDeadlines },
                { id: 'followups', label: nd.filterFollowUps },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Alert List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {filteredAlerts.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-xs font-semibold text-slate-800">{nd.emptyTitle}</p>
                <p className="text-[11px] text-slate-500 mt-1">{nd.emptySub}</p>
              </div>
            ) : (
              filteredAlerts.map((alert) => {
                const isUnread = !readAlertIds.has(alert.id);
                const iconBg =
                  alert.severity === 'critical'
                    ? 'bg-red-50 border-red-200'
                    : alert.severity === 'warning'
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-blue-50 border-blue-200';

                return (
                  <div
                    key={alert.id}
                    className={`flex items-start gap-2.5 px-4 py-3 hover:bg-slate-50 transition-colors ${
                      isUnread ? 'bg-blue-50/35' : 'bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectAlert(alert)}
                      className="flex-1 min-w-0 text-left flex items-start gap-3"
                    >
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}
                      >
                        {sectionIcon(alert.targetSection, alert.severity)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {alert.title}
                          </p>
                          {isUnread && (
                            <span
                              className="w-2 h-2 rounded-full bg-blue-700 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                          {alert.body}
                        </p>
                        <div className="mt-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-mono text-slate-400 tabular-nums">
                            {alert.dateLabel}
                          </span>
                          <span className="font-semibold text-blue-900">{nd.openAction}</span>
                        </div>
                      </div>
                    </button>
                    {isUnread && onMarkOneRead && (
                      <button
                        type="button"
                        onClick={() => onMarkOneRead(alert.id)}
                        title="Marcar como lida"
                        className="p-1 text-blue-800 hover:bg-blue-100 rounded-md shrink-0 mt-0.5"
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
