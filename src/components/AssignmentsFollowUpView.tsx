import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Ban,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileSignature,
  FileText,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Scale,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import { VerticalTabsLayout } from './VerticalTabsLayout';
import {
  DateRangeFilter,
  SortableTh,
  matchesDateRange,
  sortListBy,
  toggleSortState,
  type SortState,
} from './TableControls';
import {
  CLIENT_MENU_CATALOG,
  CLIENT_MENU_IDS,
  DEFAULT_INSTRUCTOR_MENUS,
  FOLLOWUP_ENTRY_TYPES,
  FOLLOWUP_PRIORITIES,
  FOLLOWUP_STATUSES,
  PD_STATUSES,
  clampStr,
  safeEmailKey,
  type AdminHierarchyLevel,
  type AppLanguage,
  type ClientMenuId,
  type CompanySettings,
  type DisciplinaryProcess,
  type Employee,
  type FollowUpEntryType,
  type FollowUpPriority,
  type FollowUpStatus,
  type MemberRole,
  type PdStatus,
  type ProcessFollowUp,
  type SensitiveApprovalEntityType,
  type SensitiveApprovalRecord,
  type TeamMember,
  type WarningRecord,
  type WorkerPortalProfile,
  type WorkerTaskRecord,
} from '../types';
import type { GmailCtaButton } from '../utils/gmail';
import { I18N, tEnum } from '../utils/i18n';
import { formatDatePt, getPhaseProgress, todayIso } from '../utils/lgtData';
import {
  buildTeamInviteUrl,
  deriveTeamMemberPasswordHash,
  generateProvisionalTeamPassword,
  sanitizeAllowedMenus,
  type WorkspaceHierarchyInfo,
} from '../utils/teamAccess';
import {
  approveSensitiveApprovalRequest,
  rejectSensitiveApprovalRequest,
} from '../utils/approvalWorkflow';
import { ContenciosoTrackingModal, type ContenciosoTarget } from './ContenciosoTrackingModal';
import { GmailNotifyModal, type GmailSuggestedRecipient } from './GmailNotifyModal';
import { Modal } from './Modal';
import {
  FollowUpFormModal,
  ReassignInstructorModal,
  type InstructorOption,
} from './ProcessFollowUpModals';
import { SignaturePadBox } from './SignaturePadBox';
import { TaskManagementSection } from './TaskManagementSection';
import { TeamMemberAccessFields } from './TeamMemberAccessFields';
import { FloatingActionButton } from './FloatingActionButton';

interface AssignmentsFollowUpViewProps {
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  hierarchy: WorkspaceHierarchyInfo;
  currentMemberRole?: MemberRole;
  language: AppLanguage;
  company: CompanySettings;
  employees: Employee[];
  workerPortals: WorkerPortalProfile[];
  tasks: WorkerTaskRecord[];
  teamMembers: TeamMember[];
  processes: DisciplinaryProcess[];
  warnings: WarningRecord[];
  followUps: ProcessFollowUp[];
  sensitiveApprovals?: SensitiveApprovalRecord[];
  loading: boolean;
  onOpenProcess: (processId: string) => void;
  onOpenWarning: (warningId: string) => void;
  onTriggerGamificationSync?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

type ActiveTab = 'tarefas' | 'contencioso' | 'aprovacoes' | 'resumo' | 'team';
type ContenciosoSubTab = 'processes' | 'warnings' | 'agenda';

export const AssignmentsFollowUpView = React.memo(function AssignmentsFollowUpView({
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin,
  hierarchy,
  currentMemberRole = 'instrutor',
  language,
  company,
  employees,
  workerPortals,
  tasks,
  teamMembers,
  processes,
  warnings,
  followUps,
  sensitiveApprovals = [],
  loading,
  onOpenProcess,
  onOpenWarning,
  onTriggerGamificationSync,
  onNotifyToast,
}: AssignmentsFollowUpViewProps) {
  const dict = I18N[language];
  const today = todayIso();
  const normalizedUserEmail = currentUserEmail.trim().toLowerCase();

  const [activeTab, setActiveTab] = useState<ActiveTab>('tarefas');
  const [contenciosoSubTab, setContenciosoSubTab] = useState<ContenciosoSubTab>('processes');
  const [approvalFilter, setApprovalFilter] = useState<'all' | SensitiveApprovalRecord['status']>('pendente');
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<SensitiveApprovalRecord | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [trackingTargetRef, setTrackingTargetRef] = useState<{
    kind: 'process' | 'warning';
    id: string;
  } | null>(null);
  const [selectedInstructorEmail, setSelectedInstructorEmail] = useState<string>('all');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [pdStatusFilter, setPdStatusFilter] = useState<'Todos' | PdStatus>('Todos');
  const [pdDateFrom, setPdDateFrom] = useState('');
  const [pdDateTo, setPdDateTo] = useState('');
  const [pdSort, setPdSort] = useState<SortState<'process' | 'instructor' | 'phase' | 'followup'>>({
    key: 'process',
    dir: 'desc',
  });

  // Warnings assignment filters & sort
  const [warnDateFrom, setWarnDateFrom] = useState('');
  const [warnDateTo, setWarnDateTo] = useState('');
  const [warnSeverityFilter, setWarnSeverityFilter] = useState<string>('Todos');
  const [warnStatusFilter, setWarnStatusFilter] = useState<string>('Todos');
  const [warnSort, setWarnSort] = useState<
    SortState<'warning' | 'instructor' | 'severity' | 'status'>
  >({ key: 'warning', dir: 'desc' });

  // Agenda filters
  const [fuStatusFilter, setFuStatusFilter] = useState<'Todos' | FollowUpStatus>('Todos');
  const [fuTypeFilter, setFuTypeFilter] = useState<'Todos' | FollowUpEntryType>('Todos');
  const [fuPriorityFilter, setFuPriorityFilter] = useState<'Todos' | FollowUpPriority>('Todos');
  const [fuDateFrom, setFuDateFrom] = useState('');
  const [fuDateTo, setFuDateTo] = useState('');

  // Team directory filters & sort
  const [teamSearch, setTeamSearch] = useState('');
  const [teamRoleFilter, setTeamRoleFilter] = useState<'all' | MemberRole>('all');
  const [teamStatusFilter, setTeamStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [teamInviteFilter, setTeamInviteFilter] = useState<'all' | 'Aceite' | 'Enviado' | 'Pendente'>('all');
  const [teamSort, setTeamSort] = useState<
    SortState<'instructor' | 'dept' | 'status' | 'invite' | 'cases' | 'followups' | 'signature'>
  >({ key: 'cases', dir: 'desc' });
  const [togglingMemberId, setTogglingMemberId] = useState<string | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<TeamMember | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);
  const [deleteMemberError, setDeleteMemberError] = useState<string | null>(null);

  // Modals
  const [reassignTarget, setReassignTarget] = useState<DisciplinaryProcess | null>(null);
  const [reassignWarningTarget, setReassignWarningTarget] = useState<WarningRecord | null>(null);
  const [warningAssigneeEmail, setWarningAssigneeEmail] = useState('');
  const [warningNotifyOnAssign, setWarningNotifyOnAssign] = useState(true);
  const [savingWarningAssign, setSavingWarningAssign] = useState(false);
  const [reassignWarningError, setReassignWarningError] = useState<string | null>(null);

  const [followUpModalOpen, setFollowUpModalOpen] = useState(false);
  const [followUpLockedProcess, setFollowUpLockedProcess] = useState<DisciplinaryProcess | null>(null);
  const [editingFollowUp, setEditingFollowUp] = useState<ProcessFollowUp | null>(null);
  const [defaultEntryType, setDefaultEntryType] = useState<FollowUpEntryType>('Acompanhamento');
  const [deleteTarget, setDeleteTarget] = useState<ProcessFollowUp | null>(null);
  const [deletingFollowUp, setDeletingFollowUp] = useState(false);
  const [deleteFollowUpError, setDeleteFollowUpError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add / Edit Team Member Modal (Admin)
  const [nominateOpen, setNominateOpen] = useState(false);
  const [editingInstructor, setEditingInstructor] = useState<TeamMember | null>(null);
  const [editingSelfProfile, setEditingSelfProfile] = useState(false);
  const [selectedEmployeePresetId, setSelectedEmployeePresetId] = useState('');
  const [nominateForm, setNominateForm] = useState({
    name: '',
    email: '',
    role: 'instrutor' as MemberRole,
    adminLevel: 'nivel_2' as AdminHierarchyLevel,
    title: 'Instrutor de Processos Disciplinares',
    department: 'Jurídico & Recursos Humanos',
    signatureDataUrl: '',
    active: true,
    allowedMenus: [...DEFAULT_INSTRUCTOR_MENUS] as ClientMenuId[],
    provisionalPassword: '',
    requirePasswordChange: true,
    clearExistingPassword: false,
    sendInviteNow: true,
  });
  const [nominating, setNominating] = useState(false);
  const [nominateError, setNominateError] = useState<string | null>(null);

  const openNominateAddModal = () => {
    setEditingInstructor(null);
    setEditingSelfProfile(false);
    setSelectedEmployeePresetId('');
    setNominateError(null);
    setNominateForm({
      name: '',
      email: '',
      role: 'instrutor',
      adminLevel: 'nivel_2',
      title: 'Instrutor de Processos Disciplinares',
      department: 'Jurídico & Recursos Humanos',
      signatureDataUrl: '',
      active: true,
      allowedMenus: [...DEFAULT_INSTRUCTOR_MENUS],
      provisionalPassword: generateProvisionalTeamPassword(),
      requirePasswordChange: true,
      clearExistingPassword: false,
      sendInviteNow: true,
    });
    setNominateOpen(true);
  };

  const openNominateEditModal = (member: TeamMember) => {
    const isSelfMember = member.email.trim().toLowerCase() === normalizedUserEmail;
    setEditingInstructor(member);
    setEditingSelfProfile(isSelfMember);
    setSelectedEmployeePresetId('');
    setNominateError(null);
    const existingMenus = sanitizeAllowedMenus(member.allowedMenus);
    setNominateForm({
      name: member.name,
      email: member.email,
      role: member.role,
      adminLevel: member.adminLevel === 'superior' ? 'superior' : 'nivel_2',
      title: member.title || '',
      department: member.department || '',
      signatureDataUrl: member.signatureDataUrl || '',
      active: isSelfMember ? true : member.active !== false,
      allowedMenus: existingMenus.length > 0 ? existingMenus : [...CLIENT_MENU_IDS],
      provisionalPassword: '',
      requirePasswordChange: Boolean(member.mustChangePasswordOnFirstLogin),
      clearExistingPassword: false,
      sendInviteNow: false,
    });
    setNominateOpen(true);
  };

  const openEditSelfProfileModal = () => {
    setEditingInstructor(null);
    setEditingSelfProfile(true);
    setSelectedEmployeePresetId('');
    setNominateError(null);
    setNominateForm({
      name: currentUserName || normalizedUserEmail,
      email: normalizedUserEmail,
      role: isAdmin ? 'admin' : 'instrutor',
      adminLevel: hierarchy.isSuperiorAdmin ? 'superior' : 'nivel_2',
      title: isAdmin ? 'Director de Recursos Humanos' : 'Instrutor',
      department: 'Direcção RH',
      signatureDataUrl: isAdmin ? company.signatureDataUrl || '' : '',
      active: true,
      allowedMenus: [...CLIENT_MENU_IDS],
      provisionalPassword: '',
      requirePasswordChange: false,
      clearExistingPassword: false,
      sendInviteNow: false,
    });
    setNominateOpen(true);
  };

  const handleSelectEmployeePreset = (empId: string) => {
    setSelectedEmployeePresetId(empId);
    if (!empId) return;
    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;
    setNominateForm((prev) => ({
      ...prev,
      name: emp.fullName || prev.name,
      email: (emp.email || '').trim().toLowerCase() || prev.email,
      title: emp.role || prev.title,
      department: emp.department || prev.department,
    }));
  };

  // Gmail Notification Modal (with optional CTA button & onSent hook)
  const [gmailModal, setGmailModal] = useState<{
    recipients: GmailSuggestedRecipient[];
    subject: string;
    body: string;
    ctaButtons?: GmailCtaButton[];
    titleOverride?: string;
    subtitleOverride?: string;
    onSent?: () => Promise<void> | void;
  } | null>(null);

  const getRoleLabel = (role: MemberRole) =>
    role === 'admin'
      ? dict.common.adminRole
      : role === 'membro'
      ? dict.common.teamMemberRole
      : dict.common.instructorRole;

  // Build unified instructor directory (Current User + Active Team Members + any historical assignees)
  const instructorOptions = useMemo<InstructorOption[]>(() => {
    const map = new Map<string, InstructorOption>();
    if (normalizedUserEmail) {
      const selfMember = teamMembers.find(
        (m) => m.email.trim().toLowerCase() === normalizedUserEmail
      );
      const selfRole: MemberRole = selfMember?.role || (isAdmin ? 'admin' : 'instrutor');
      map.set(normalizedUserEmail, {
        name: selfMember?.name || currentUserName || normalizedUserEmail,
        email: normalizedUserEmail,
        roleLabel:
          selfRole === 'admin'
            ? dict.common.adminRole
            : selfRole === 'membro'
            ? dict.common.teamMemberRole
            : dict.common.instructorRole,
        department: selfMember?.department || '',
        title: selfMember?.title || '',
        signatureDataUrl: selfMember?.signatureDataUrl || (isAdmin ? company.signatureDataUrl : ''),
      });
    }
    for (const m of teamMembers) {
      if (!m.active) continue;
      const key = m.email.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: m.name,
          email: key,
          roleLabel:
            m.role === 'admin'
              ? dict.common.adminRole
              : m.role === 'membro'
              ? dict.common.teamMemberRole
              : dict.common.instructorRole,
          department: m.department || '',
          title: m.title || '',
          signatureDataUrl: m.signatureDataUrl || '',
        });
      }
    }
    return Array.from(map.values());
  }, [
    teamMembers,
    normalizedUserEmail,
    currentUserName,
    isAdmin,
    company.signatureDataUrl,
    dict.common.adminRole,
    dict.common.instructorRole,
    dict.common.teamMemberRole,
  ]);

  // Workload summary per active instructor (for Resumo tab & assignment metrics)
  const instructorWorkloads = useMemo(() => {
    return instructorOptions.map((inst) => {
      const assignedProcesses = processes.filter(
        (p) => (p.instructorEmail || '').trim().toLowerCase() === inst.email
      );
      const activeCases = assignedProcesses.filter(
        (p) => p.status === 'Em Curso' || p.status === 'Suspenso'
      );
      const completedCases = assignedProcesses.filter(
        (p) => p.status === 'Concluído' || p.status === 'Arquivado'
      );
      const assignedWarnings = warnings.filter(
        (w) => ((w.assignedToEmail || w.issuerEmail || '').trim().toLowerCase()) === inst.email
      );
      const instFollowUps = followUps.filter(
        (f) => (f.assignedToEmail || '').trim().toLowerCase() === inst.email
      );
      const pendingFollowUps = instFollowUps.filter((f) => f.status !== 'Concluído');
      const overdueFollowUps = pendingFollowUps.filter(
        (f) => Boolean(f.dueDate) && f.dueDate < today
      );
      const memberDoc = teamMembers.find(
        (m) => m.email.trim().toLowerCase() === inst.email
      );

      return {
        ...inst,
        memberId: memberDoc?.id,
        inviteStatus: memberDoc?.inviteStatus,
        inviteSentAt: memberDoc?.inviteSentAt,
        totalCases: assignedProcesses.length,
        activeCasesCount: activeCases.length,
        completedCasesCount: completedCases.length,
        warningsCount: assignedWarnings.length,
        pendingFollowUpsCount: pendingFollowUps.length,
        overdueFollowUpsCount: overdueFollowUps.length,
      };
    });
  }, [instructorOptions, processes, warnings, followUps, teamMembers, today]);

  // Complete Team Directory (Current User + ALL Team Members, including suspended/inactive)
  const teamDirectoryRows = useMemo(() => {
    const entries: Array<{
      name: string;
      email: string;
      role: MemberRole;
      roleLabel: string;
      department: string;
      title: string;
      signatureDataUrl: string;
      active: boolean;
      isSelf: boolean;
      memberRecord?: TeamMember;
    }> = [];
    const seen = new Set<string>();

    if (normalizedUserEmail) {
      const selfMember = teamMembers.find(
        (m) => m.email.trim().toLowerCase() === normalizedUserEmail
      );
      seen.add(normalizedUserEmail);
      const selfRole: MemberRole = selfMember?.role || (isAdmin ? 'admin' : 'instrutor');
      entries.push({
        name: selfMember?.name || currentUserName || normalizedUserEmail,
        email: normalizedUserEmail,
        role: selfRole,
        roleLabel:
          selfRole === 'admin'
            ? dict.common.adminRole
            : selfRole === 'membro'
            ? dict.common.teamMemberRole
            : dict.common.instructorRole,
        department: selfMember?.department || '',
        title: selfMember?.title || '',
        signatureDataUrl: selfMember?.signatureDataUrl || (isAdmin ? company.signatureDataUrl || '' : ''),
        active: true,
        isSelf: true,
        memberRecord: selfMember,
      });
    }

    for (const m of teamMembers) {
      const key = m.email.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      entries.push({
        name: m.name,
        email: key,
        role: m.role,
        roleLabel:
          m.role === 'admin'
            ? dict.common.adminRole
            : m.role === 'membro'
            ? dict.common.teamMemberRole
            : dict.common.instructorRole,
        department: m.department || '',
        title: m.title || '',
        signatureDataUrl: m.signatureDataUrl || '',
        active: m.active !== false,
        isSelf: false,
        memberRecord: m,
      });
    }

    return entries.map((entry) => {
      const assignedProcesses = processes.filter(
        (p) => (p.instructorEmail || '').trim().toLowerCase() === entry.email
      );
      const activeCases = assignedProcesses.filter(
        (p) => p.status === 'Em Curso' || p.status === 'Suspenso'
      );
      const completedCases = assignedProcesses.filter(
        (p) => p.status === 'Concluído' || p.status === 'Arquivado'
      );
      const assignedWarnings = warnings.filter(
        (w) => ((w.assignedToEmail || w.issuerEmail || '').trim().toLowerCase()) === entry.email
      );
      const instFollowUps = followUps.filter(
        (f) => (f.assignedToEmail || '').trim().toLowerCase() === entry.email
      );
      const pendingFollowUps = instFollowUps.filter((f) => f.status !== 'Concluído');
      const overdueFollowUps = pendingFollowUps.filter(
        (f) => Boolean(f.dueDate) && f.dueDate < today
      );
      const inviteStatus: 'Aceite' | 'Enviado' | 'Pendente' = entry.isSelf
        ? 'Aceite'
        : entry.memberRecord?.inviteStatus || 'Pendente';

      return {
        ...entry,
        inviteStatus,
        inviteSentAt: entry.memberRecord?.inviteSentAt,
        totalCases: assignedProcesses.length,
        activeCasesCount: activeCases.length,
        completedCasesCount: completedCases.length,
        warningsCount: assignedWarnings.length,
        pendingFollowUpsCount: pendingFollowUps.length,
        overdueFollowUpsCount: overdueFollowUps.length,
      };
    });
  }, [
    teamMembers,
    normalizedUserEmail,
    currentUserName,
    isAdmin,
    company.signatureDataUrl,
    dict.common.adminRole,
    dict.common.instructorRole,
    dict.common.teamMemberRole,
    processes,
    warnings,
    followUps,
    today,
  ]);

  const teamKpis = useMemo(() => {
    const activeCount = teamDirectoryRows.filter((r) => r.active).length;
    const inactiveCount = teamDirectoryRows.length - activeCount;
    const adminsCount = teamDirectoryRows.filter((r) => r.role === 'admin').length;
    const instructorsCount = teamDirectoryRows.filter((r) => r.role === 'instrutor').length;
    const membersCount = teamDirectoryRows.filter((r) => r.role === 'membro').length;
    const acceptedCount = teamDirectoryRows.filter((r) => r.inviteStatus === 'Aceite').length;
    const pendingInvitesCount = teamDirectoryRows.filter(
      (r) => r.active && r.inviteStatus !== 'Aceite'
    ).length;
    const withSignatureCount = teamDirectoryRows.filter((r) => Boolean(r.signatureDataUrl)).length;
    return {
      totalCount: teamDirectoryRows.length,
      activeCount,
      inactiveCount,
      adminsCount,
      instructorsCount,
      membersCount,
      acceptedCount,
      pendingInvitesCount,
      withSignatureCount,
    };
  }, [teamDirectoryRows]);

  // Active employees available for quick-fill when adding a new team member
  const activeEmployeesForPreset = useMemo(() => {
    const existingEmails = new Set(
      teamDirectoryRows.map((r) => r.email.trim().toLowerCase())
    );
    return employees
      .filter((e) => e.status === 'Ativo')
      .filter((e) => {
        const em = (e.email || '').trim().toLowerCase();
        return !em || !existingEmails.has(em);
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt'));
  }, [employees, teamDirectoryRows]);

  // KPI metrics
  const kpis = useMemo(() => {
    const activeCases = processes.filter(
      (p) => p.status === 'Em Curso' || p.status === 'Suspenso'
    );
    const pendingFollowUps = followUps.filter((f) => f.status !== 'Concluído');
    const overdueFollowUps = pendingFollowUps.filter(
      (f) => Boolean(f.dueDate) && f.dueDate < today
    );
    const completedFollowUps = followUps.filter((f) => f.status === 'Concluído');
    const completionRate =
      followUps.length === 0
        ? 100
        : Math.round((completedFollowUps.length / followUps.length) * 100);

    const activeTasks = tasks.filter(
      (t) =>
        t.status === 'aguarda_aprovacao' ||
        t.status === 'aguarda_aceitacao' ||
        t.status === 'em_curso' ||
        t.status === 'concluida'
    );
    const awaitingEvaluationTasks = tasks.filter(
      (t) => t.status === 'concluida' && !(t.origin === 'worker_self' && !t.countsForGamification)
    );
    const overdueTasks = tasks.filter(
      (t) =>
        (t.status === 'aguarda_aprovacao' ||
          t.status === 'aguarda_aceitacao' ||
          t.status === 'em_curso') &&
        Boolean(t.dueDate) &&
        t.dueDate < today
    );

    return {
      activeInstructors: instructorOptions.length,
      activeCasesCount: activeCases.length,
      pendingCount: pendingFollowUps.length,
      overdueCount: overdueFollowUps.length,
      completedCount: completedFollowUps.length,
      completionRate,
      activeTasksCount: activeTasks.length,
      awaitingEvaluationCount: awaitingEvaluationTasks.length,
      overdueTasksCount: overdueTasks.length,
      totalTasksCount: tasks.length,
    };
  }, [instructorOptions.length, processes, followUps, tasks, today]);

  const resolvedTrackingTarget = useMemo<ContenciosoTarget | null>(() => {
    if (!trackingTargetRef) return null;
    if (trackingTargetRef.kind === 'process') {
      const found = processes.find((p) => p.id === trackingTargetRef.id);
      return found ? { kind: 'process', item: found } : null;
    }
    const found = warnings.find((w) => w.id === trackingTargetRef.id);
    return found ? { kind: 'warning', item: found } : null;
  }, [trackingTargetRef, processes, warnings]);

  // Helper: find next pending or latest follow-up for a process
  const getProcessFollowUpSnapshot = (processId: string) => {
    const items = followUps.filter((f) => f.processId === processId);
    const pending = items
      .filter((f) => f.status !== 'Concluído')
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'));
    if (pending.length > 0) {
      return { item: pending[0], pendingCount: pending.length, totalCount: items.length };
    }
    return { item: items[0] || null, pendingCount: 0, totalCount: items.length };
  };

  // Filtered processes for Portfolio tab
  const filteredProcesses = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = processes.filter((p) => {
      if (pdStatusFilter !== 'Todos' && p.status !== pdStatusFilter) return false;
      if (!matchesDateRange(p.knowledgeDate || p.infractionDate, pdDateFrom, pdDateTo)) return false;
      const pEmail = (p.instructorEmail || '').trim().toLowerCase();
      if (selectedInstructorEmail !== 'all' && pEmail !== selectedInstructorEmail) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.employeeName.toLowerCase().includes(q) ||
        p.employeeMec.toLowerCase().includes(q) ||
        p.instructorName.toLowerCase().includes(q) ||
        p.infractionCategory.toLowerCase().includes(q)
      );
    });
    return sortListBy(list, pdSort, (p, key) => {
      switch (key) {
        case 'process':
          return p.code;
        case 'instructor':
          return p.instructorName || '';
        case 'phase':
          return getPhaseProgress(p.currentPhase);
        case 'followup': {
          const snap = getProcessFollowUpSnapshot(p.id);
          return snap.item?.dueDate || '';
        }
      }
    });
  }, [
    processes,
    pdStatusFilter,
    pdDateFrom,
    pdDateTo,
    selectedInstructorEmail,
    deferredSearch,
    pdSort,
    followUps,
  ]);

  // Filtered warnings for Warnings Assignment tab
  const filteredWarnings = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = warnings.filter((w) => {
      const wEmail = (w.assignedToEmail || w.issuerEmail || '').trim().toLowerCase();
      if (selectedInstructorEmail !== 'all' && wEmail !== selectedInstructorEmail) return false;
      if (warnSeverityFilter !== 'Todos' && w.severity !== warnSeverityFilter) return false;
      if (warnStatusFilter !== 'Todos' && w.status !== warnStatusFilter) return false;
      if (!matchesDateRange(w.infractionDate || w.issuedDate, warnDateFrom, warnDateTo)) return false;
      if (!q) return true;
      return (
        w.code.toLowerCase().includes(q) ||
        w.employeeName.toLowerCase().includes(q) ||
        w.employeeMec.toLowerCase().includes(q) ||
        w.templateType.toLowerCase().includes(q) ||
        (w.assignedToName || w.issuerName || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, warnSort, (w, key) => {
      switch (key) {
        case 'warning':
          return w.code;
        case 'instructor':
          return w.assignedToName || w.issuerName || '';
        case 'severity': {
          const rank: Record<string, number> = { Leve: 1, Moderada: 2, Média: 2, Grave: 3 };
          return rank[w.severity] ?? 0;
        }
        case 'status':
          return w.status;
      }
    });
  }, [
    warnings,
    selectedInstructorEmail,
    warnSeverityFilter,
    warnStatusFilter,
    warnDateFrom,
    warnDateTo,
    deferredSearch,
    warnSort,
  ]);

  // Filtered follow-ups for Agenda tab
  const filteredFollowUps = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return followUps
      .filter((f) => {
        if (fuStatusFilter !== 'Todos' && f.status !== fuStatusFilter) return false;
        if (fuTypeFilter !== 'Todos' && f.entryType !== fuTypeFilter) return false;
        if (fuPriorityFilter !== 'Todos' && f.priority !== fuPriorityFilter) return false;
        if (!matchesDateRange(f.dueDate, fuDateFrom, fuDateTo)) return false;
        if (
          selectedInstructorEmail !== 'all' &&
          (f.assignedToEmail || '').trim().toLowerCase() !== selectedInstructorEmail
        ) {
          return false;
        }
        if (!q) return true;
        return (
          f.processCode.toLowerCase().includes(q) ||
          f.employeeName.toLowerCase().includes(q) ||
          f.title.toLowerCase().includes(q) ||
          f.notes.toLowerCase().includes(q) ||
          f.assignedToName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Pending/In Progress first, overdue at top, then due date ascending
        const aDone = a.status === 'Concluído' ? 1 : 0;
        const bDone = b.status === 'Concluído' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
      });
  }, [
    followUps,
    fuStatusFilter,
    fuTypeFilter,
    fuPriorityFilter,
    fuDateFrom,
    fuDateTo,
    selectedInstructorEmail,
    deferredSearch,
  ]);

  const filteredTeamWorkloads = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    const list = teamDirectoryRows.filter((inst) => {
      if (teamRoleFilter !== 'all' && inst.role !== teamRoleFilter) return false;
      if (teamStatusFilter === 'active' && !inst.active) return false;
      if (teamStatusFilter === 'inactive' && inst.active) return false;
      if (teamInviteFilter !== 'all' && inst.inviteStatus !== teamInviteFilter) return false;
      if (!q) return true;
      return (
        inst.name.toLowerCase().includes(q) ||
        inst.email.toLowerCase().includes(q) ||
        (inst.department || '').toLowerCase().includes(q) ||
        (inst.title || '').toLowerCase().includes(q)
      );
    });
    return sortListBy(list, teamSort, (inst, key) => {
      switch (key) {
        case 'instructor':
          return inst.name;
        case 'dept':
          return `${inst.roleLabel} ${inst.department || ''}`;
        case 'status':
          return inst.active ? 1 : 0;
        case 'invite':
          return inst.inviteStatus;
        case 'cases':
          return inst.activeCasesCount + inst.warningsCount;
        case 'followups':
          return inst.pendingFollowUpsCount;
        case 'signature':
          return inst.signatureDataUrl ? 1 : 0;
      }
    });
  }, [
    teamDirectoryRows,
    teamSearch,
    teamRoleFilter,
    teamStatusFilter,
    teamInviteFilter,
    teamSort,
  ]);

  const canModifyFollowUp = (item: ProcessFollowUp) => {
    if (isAdmin) return true;
    if (item.status === 'Concluído') return false;
    const myEmail = normalizedUserEmail;
    return (
      (item.assignedToEmail || '').trim().toLowerCase() === myEmail ||
      (item.authorEmail || '').trim().toLowerCase() === myEmail
    );
  };

  const handleQuickStatusChange = async (item: ProcessFollowUp, nextStatus: FollowUpStatus) => {
    if (!canModifyFollowUp(item)) return;
    setActionError(null);
    try {
      const nextCompletedAt = nextStatus === 'Concluído' ? todayIso() : '';
      await updateDoc(doc(db, 'processFollowUps', item.id), {
        status: nextStatus,
        completedAt: nextCompletedAt,
        updatedAt: serverTimestamp(),
      });
      onNotifyToast?.({
        title: 'Estado actualizado',
        body: `Registo «${item.title}» marcado como ${nextStatus}.`,
        tone: 'success',
      });
    } catch (err) {
      setActionError(
        reportFirestoreError(err, OperationType.UPDATE, `processFollowUps/${item.id}`)
      );
    }
  };

  const handleDeleteFollowUp = async () => {
    if (!deleteTarget) return;
    setDeletingFollowUp(true);
    setDeleteFollowUpError(null);
    try {
      const removedTitle = deleteTarget.title;
      await deleteDoc(doc(db, 'processFollowUps', deleteTarget.id));
      setDeleteTarget(null);
      onNotifyToast?.({
        title: 'Diligência eliminada',
        body: `O registo «${removedTitle}» foi removido com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      setDeleteFollowUpError(
        reportFirestoreError(err, OperationType.DELETE, `processFollowUps/${deleteTarget.id}`)
      );
    } finally {
      setDeletingFollowUp(false);
    }
  };

  const openInviteGmailForMember = (member: {
    id: string;
    name: string;
    email: string;
    role: MemberRole;
    title?: string;
    department?: string;
    allowedMenus?: ClientMenuId[];
    provisionalPassword?: string;
  }) => {
    const inviteUrl = buildTeamInviteUrl(workspaceOwnerId, member.email);
    const roleText =
      member.role === 'admin'
        ? dict.common.adminRole
        : member.role === 'membro'
        ? dict.common.teamMemberRole
        : 'Instrutor de Processos Disciplinares';
    const safeMenus = sanitizeAllowedMenus(member.allowedMenus);
    const menuLabels = (
      safeMenus.length > 0
        ? CLIENT_MENU_CATALOG.filter((m) => safeMenus.includes(m.id))
        : CLIENT_MENU_CATALOG
    ).map((m) => m.label);
    const provLines = member.provisionalPassword
      ? [
          `**Senha Provisória (1.º Login):** \`${member.provisionalPassword}\``,
          '_Por segurança, deverá validar esta senha provisória e definir a sua senha pessoal logo no primeiro acesso._',
        ]
      : [];
    setGmailModal({
      titleOverride: `Convidar ${member.name} para a Lexylabora`,
      subtitleOverride: 'Envio oficial de convite para a equipa com botão de acesso directo.',
      recipients: [
        {
          label: `${member.name} (${getRoleLabel(member.role)})`,
          email: member.email,
          defaultChecked: true,
        },
      ],
      subject: `[Convite Lexylabora] Acesso à Equipa — ${company.companyName}`,
      body: [
        `Exmo(a). Sr(a). **${member.name}**,`,
        '',
        `Foi convidado(a) por **${currentUserName}** para integrar a equipa de **${roleText}** da organização **${company.companyName}** na plataforma **Lexylabora** (Compliance Laboral · Conforme Legislação Laboral Vigente).`,
        '',
        `**Cargo / Departamento:** ${[member.title, member.department].filter(Boolean).join(' · ') || roleText}`,
        `**Conta / E-mail autorizado:** ${member.email}`,
        `**Menus com acesso autorizado (${menuLabels.length}):** ${menuLabels.join(', ')}`,
        ...provLines,
        '',
        'Clique no botão abaixo e inicie sessão com a sua conta indicada acima para aceder aos menus autorizados e conduzir as tarefas que lhe forem atribuídas.',
      ].join('\n'),
      ctaButtons: [
        {
          label: 'Aceitar Convite e Aceder à Lexylabora',
          url: inviteUrl,
          variant: 'primary',
        },
      ],
      onSent: async () => {
        try {
          await updateDoc(doc(db, 'teamMembers', member.id), {
            inviteStatus: 'Enviado',
            inviteSentAt: new Date().toISOString(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          setActionError(
            reportFirestoreError(err, OperationType.UPDATE, `teamMembers/${member.id}`)
          );
        }
      },
    });
  };

  const handleReassignWarning = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignWarningTarget || !warningAssigneeEmail) return;
    if (reassignWarningTarget.status === 'Arquivada') {
      setReassignWarningError('Advertências arquivadas não podem ser reatribuídas.');
      return;
    }
    const targetInst = instructorOptions.find((i) => i.email === warningAssigneeEmail);
    if (!targetInst) return;

    setSavingWarningAssign(true);
    setReassignWarningError(null);
    try {
      await updateDoc(doc(db, 'warnings', reassignWarningTarget.id), {
        assignedToName: clampStr(targetInst.name, 120),
        assignedToEmail: clampStr(targetInst.email, 120),
        updatedAt: serverTimestamp(),
      });
      const updatedWarning = reassignWarningTarget;
      setReassignWarningTarget(null);
      onNotifyToast?.({
        title: 'Advertência reatribuída',
        body: `${updatedWarning.code} atribuída a ${targetInst.name}.`,
        tone: 'success',
      });

      if (warningNotifyOnAssign) {
        const appUrl = `${window.location.origin}/?invite=${encodeURIComponent(workspaceOwnerId)}`;
        setGmailModal({
          titleOverride: `Notificar Atribuição — ${updatedWarning.code}`,
          recipients: [
            {
              label: `${targetInst.name} (${targetInst.roleLabel})`,
              email: targetInst.email,
              defaultChecked: true,
            },
          ],
          subject: `[ATRIBUIÇÃO ${updatedWarning.code}] Advertência Escrita — ${updatedWarning.employeeName}`,
          body: `Exmo(a). Sr(a). **${targetInst.name}**,\n\nFoi-lhe atribuída a responsabilidade pela Advertência Escrita **${updatedWarning.code}** referente ao(à) trabalhador(a) **${updatedWarning.employeeName}** (${updatedWarning.employeeMec}).\n\n**Tipologia:** ${updatedWarning.templateType}\n**Gravidade:** ${updatedWarning.severity}\n**Estado:** ${updatedWarning.status}\n\nAceda à plataforma **Lexylabora** para acompanhar a emissão e assinatura eletrónica.`,
          ctaButtons: [
            {
              label: 'Abrir Lexylabora',
              url: appUrl,
              variant: 'primary',
            },
          ],
        });
      }
    } catch (err) {
      setReassignWarningError(
        reportFirestoreError(err, OperationType.UPDATE, `warnings/${reassignWarningTarget.id}`)
      );
    } finally {
      setSavingWarningAssign(false);
    }
  };

  const handleNominateInstructor = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailClean = nominateForm.email.trim().toLowerCase();
    if (!nominateForm.name.trim() || !emailClean || !emailClean.includes('@')) {
      setNominateError('Preencha o nome completo e um e-mail válido.');
      return;
    }

    const safeMenus = sanitizeAllowedMenus(nominateForm.allowedMenus);
    if (safeMenus.length === 0) {
      setNominateError('Seleccione pelo menos 1 menu de acesso para o membro.');
      return;
    }

    const provPass = nominateForm.provisionalPassword.trim();
    if (provPass && provPass.length < 6) {
      setNominateError('A senha provisória deve ter pelo menos 6 caracteres.');
      return;
    }

    setNominating(true);
    setNominateError(null);
    const isSelfEmail = emailClean === normalizedUserEmail;
    const effectiveActive = isSelfEmail ? true : Boolean(nominateForm.active);
    const safeSignature = clampStr(nominateForm.signatureDataUrl || '', 150000);
    const docId = editingInstructor?.id || `${workspaceOwnerId}__${safeEmailKey(emailClean)}`;
    const existing = editingInstructor || teamMembers.find((m) => m.id === docId);

    try {
      const nowIso = new Date().toISOString();
      const provHash = provPass
        ? await deriveTeamMemberPasswordHash(workspaceOwnerId, emailClean, provPass)
        : '';

      const resolvedAdminLevel: AdminHierarchyLevel =
        nominateForm.role === 'admin'
          ? hierarchy.isOwner
            ? nominateForm.adminLevel
            : existing?.adminLevel === 'superior'
            ? 'superior'
            : 'nivel_2'
          : 'nivel_2';

      if (existing) {
        const updatePayload: Record<string, unknown> = {
          name: clampStr(nominateForm.name, 120),
          role: nominateForm.role,
          adminLevel: resolvedAdminLevel,
          title: clampStr(nominateForm.title, 120),
          department: clampStr(nominateForm.department, 100),
          signatureDataUrl: safeSignature,
          allowedMenus: safeMenus,
          active: effectiveActive,
          updatedAt: serverTimestamp(),
        };

        if (provPass) {
          updatePayload.provisionalPasswordHash = provHash;
          updatePayload.mustChangePasswordOnFirstLogin = Boolean(nominateForm.requirePasswordChange);
          updatePayload.provisionalPasswordSetAt = nowIso;
        } else if (nominateForm.clearExistingPassword) {
          updatePayload.provisionalPasswordHash = '';
          updatePayload.mustChangePasswordOnFirstLogin = false;
          updatePayload.provisionalPasswordSetAt = '';
        } else if (existing.provisionalPasswordHash) {
          updatePayload.mustChangePasswordOnFirstLogin = Boolean(nominateForm.requirePasswordChange);
        }

        await updateDoc(doc(db, 'teamMembers', docId), updatePayload);
      } else {
        await setDoc(doc(db, 'teamMembers', docId), {
          ownerId: workspaceOwnerId,
          name: clampStr(nominateForm.name, 120),
          email: clampStr(emailClean, 120),
          role: nominateForm.role,
          adminLevel: resolvedAdminLevel,
          title: clampStr(nominateForm.title, 120),
          department: clampStr(nominateForm.department, 100),
          signatureDataUrl: safeSignature,
          active: effectiveActive,
          allowedMenus: safeMenus,
          provisionalPasswordHash: provHash,
          mustChangePasswordOnFirstLogin: Boolean(provPass && nominateForm.requirePasswordChange),
          provisionalPasswordSetAt: provPass ? nowIso : '',
          passwordChangedAt: '',
          inviteStatus: isSelfEmail ? 'Aceite' : 'Pendente',
          inviteSentAt: '',
          inviteAcceptedAt: isSelfEmail ? nowIso : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const savedMember = {
        id: docId,
        name: nominateForm.name.trim(),
        email: emailClean,
        role: nominateForm.role,
        title: nominateForm.title.trim(),
        department: nominateForm.department.trim(),
        allowedMenus: safeMenus,
        provisionalPassword: provPass || undefined,
      };
      const shouldInvite = nominateForm.sendInviteNow && !isSelfEmail;

      setNominateOpen(false);
      setEditingInstructor(null);
      setEditingSelfProfile(false);
      setSelectedEmployeePresetId('');
      onNotifyToast?.({
        title: existing ? 'Membro de equipa actualizado' : 'Membro de equipa adicionado',
        body: existing
          ? `Os dados de ${savedMember.name} foram guardados com sucesso.`
          : `${savedMember.name} (${savedMember.email}) foi adicionado à equipa com sucesso.`,
        tone: 'success',
      });
      setNominateForm({
        name: '',
        email: '',
        role: 'instrutor',
        adminLevel: 'nivel_2',
        title: 'Instrutor de Processos Disciplinares',
        department: 'Jurídico & Recursos Humanos',
        signatureDataUrl: '',
        active: true,
        allowedMenus: [...DEFAULT_INSTRUCTOR_MENUS],
        provisionalPassword: '',
        requirePasswordChange: true,
        clearExistingPassword: false,
        sendInviteNow: true,
      });

      if (shouldInvite) {
        openInviteGmailForMember(savedMember);
      }
    } catch (err) {
      setNominateError(reportFirestoreError(err, OperationType.WRITE, `teamMembers/${docId}`));
    } finally {
      setNominating(false);
    }
  };

  const handleToggleMemberActive = async (member: TeamMember) => {
    if (!isAdmin || member.email.trim().toLowerCase() === normalizedUserEmail) return;
    setTogglingMemberId(member.id);
    setActionError(null);
    const nextActive = !member.active;
    try {
      await updateDoc(doc(db, 'teamMembers', member.id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      onNotifyToast?.({
        title: nextActive ? 'Membro reactivado' : 'Acesso suspenso',
        body: nextActive
          ? `${member.name} voltou a ter acesso activo à plataforma.`
          : `O acesso de ${member.name} foi suspenso. Pode reactivá-lo a qualquer momento.`,
        tone: 'success',
      });
    } catch (err) {
      setActionError(
        reportFirestoreError(err, OperationType.UPDATE, `teamMembers/${member.id}`)
      );
    } finally {
      setTogglingMemberId(null);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!isAdmin || !deleteMemberTarget) return;
    setDeletingMember(true);
    setDeleteMemberError(null);
    try {
      const removedName = deleteMemberTarget.name;
      await deleteDoc(doc(db, 'teamMembers', deleteMemberTarget.id));
      setDeleteMemberTarget(null);
      onNotifyToast?.({
        title: 'Membro removido da equipa',
        body: `${removedName} foi removido da equipa com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      setDeleteMemberError(
        reportFirestoreError(err, OperationType.DELETE, `teamMembers/${deleteMemberTarget.id}`)
      );
    } finally {
      setDeletingMember(false);
    }
  };

  const openReminderGmailForProcess = (proc: DisciplinaryProcess) => {
    const snap = getProcessFollowUpSnapshot(proc.id);
    const recipients: GmailSuggestedRecipient[] = [];
    if (proc.instructorEmail) {
      recipients.push({
        label: `${proc.instructorName} (${dict.common.instructorRole})`,
        email: proc.instructorEmail,
        defaultChecked: true,
      });
    }
    if (company.email && company.email.toLowerCase() !== (proc.instructorEmail || '').toLowerCase()) {
      recipients.push({
        label: `${company.companyName} (Compliance / Admin)`,
        email: company.email,
        defaultChecked: false,
      });
    }
    const phaseName =
      proc.currentPhase === 'concluido'
        ? dict.processes.concludedPhase
        : dict.processes.phases[proc.currentPhase].short;

    setGmailModal({
      recipients,
      subject: `[FOLLOW-UP ${proc.code}] Ponto de Situação — ${proc.employeeName}`,
      body: `Exmo(a). Sr(a). ${proc.instructorName},\n\nSolicita-se ponto de situação atualizado relativamente ao Processo Disciplinar **${proc.code}** (*${proc.employeeName} — ${proc.employeeMec}*).\n\n**Fase Atual:** ${phaseName} (${getPhaseProgress(proc.currentPhase)}%)\n**Estado:** ${proc.status}\n${snap.item ? `**Último / Próximo Follow-Up:** ${snap.item.title}${snap.item.dueDate ? ` (Prazo: ${formatDatePt(snap.item.dueDate)})` : ''}\n` : ''}\nPor favor, atualize o andamento na plataforma **Lexylabora** para garantir o cumprimento integral dos prazos da *Conforme Legislação Laboral Vigente*.`,
    });
  };

  const openReminderGmailForFollowUp = (item: ProcessFollowUp) => {
    const recipients: GmailSuggestedRecipient[] = [];
    if (item.assignedToEmail) {
      recipients.push({
        label: `${item.assignedToName} (${dict.common.instructorRole})`,
        email: item.assignedToEmail,
        defaultChecked: true,
      });
    }
    if (company.email && company.email.toLowerCase() !== item.assignedToEmail.toLowerCase()) {
      recipients.push({
        label: `${company.companyName} (Administração / Compliance)`,
        email: company.email,
        defaultChecked: false,
      });
    }

    setGmailModal({
      recipients,
      subject: `[FOLLOW-UP ${item.processCode}] ${item.title}`,
      body: `Exmo(a). Sr(a). ${item.assignedToName},\n\nSegue notificação de acompanhamento referente ao Processo Disciplinar **${item.processCode}** (*${item.employeeName}*).\n\n**Tipo:** ${item.entryType}\n**Diligência / Assunto:** ${item.title}\n**Prioridade:** ${item.priority}\n**Prazo:** ${item.dueDate ? formatDatePt(item.dueDate) : 'Sem prazo definido'}\n${item.notes ? `\n**Observações:**\n${item.notes}\n` : ''}\nPor favor, registe o avanço diretamente na secção *Atribuição & Follow-Up* da plataforma **Lexylabora**.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">
            {company.companyName}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight mt-0.5">
            {dict.assignments.title}
          </h1>
          {dict.assignments.subtitle && (
            <p className="text-sm text-slate-500 mt-1">{dict.assignments.subtitle}</p>
          )}
        </div>
      </div>

      {activeTab !== 'tarefas' && (
        activeTab === 'team' ? (
          isAdmin ? (
            <FloatingActionButton
              label={dict.assignments.nominateInstructor}
              shortLabel="Membro"
              onClick={openNominateAddModal}
              environment="hr"
            />
          ) : null
        ) : isAdmin ? (
          <FloatingActionButton
            label="Adicionar Novo"
            shortLabel="Novo"
            environment="hr"
            actions={[
              {
                id: 'new-followup',
                label: dict.assignments.newFollowUp,
                shortLabel: 'Acompanhamento',
                disabled: processes.length === 0,
                onClick: () => {
                  setEditingFollowUp(null);
                  setFollowUpLockedProcess(null);
                  setDefaultEntryType('Acompanhamento');
                  setFollowUpModalOpen(true);
                },
              },
              {
                id: 'nominate-instructor',
                label: dict.assignments.nominateInstructor,
                shortLabel: 'Membro',
                icon: <UserPlus className="w-3.5 h-3.5" />,
                onClick: openNominateAddModal,
              },
            ]}
          />
        ) : (
          <FloatingActionButton
            label={dict.assignments.newFollowUp}
            shortLabel="Novo Registo"
            disabled={processes.length === 0}
            onClick={() => {
              setEditingFollowUp(null);
              setFollowUpLockedProcess(null);
              setDefaultEntryType('Acompanhamento');
              setFollowUpModalOpen(true);
            }}
            environment="hr"
          />
        )
      )}

      {actionError && (
        <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {actionError}
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:underline font-medium shrink-0"
          >
            {dict.common.close}
          </button>
        </div>
      )}

      {/* Horizontal View Tabs */}
      <VerticalTabsLayout
        orientation="horizontal"
        ariaLabel="Separadores de atribuições, gestão de tarefas e contencioso"
        activeTabId={activeTab}
        onSelectTab={(id) => setActiveTab(id as ActiveTab)}
        tabs={[
          {
            id: 'tarefas',
            label: 'Gestão de Tarefas',
            icon: ClipboardList,
            count: kpis.activeTasksCount,
          },
          {
            id: 'contencioso',
            label: 'Contencioso',
            icon: Scale,
            count: processes.length + warnings.length,
          },
          ...(isAdmin
            ? [
                {
                  id: 'aprovacoes',
                  label: 'Aprovações Superiores',
                  icon: ShieldCheck,
                  count: sensitiveApprovals.filter((a) => a.status === 'pendente').length,
                },
              ]
            : []),
          {
            id: 'resumo',
            label: 'Resumo',
            icon: BarChart3,
          },
          {
            id: 'team',
            label: 'Equipa & Instrutores',
            icon: Users,
            count: teamDirectoryRows.length,
          },
        ]}
        sidebarFooter={
          selectedInstructorEmail !== 'all' && activeTab === 'contencioso' ? (
            <button
              type="button"
              onClick={() => setSelectedInstructorEmail('all')}
              className="w-full text-left px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs font-medium text-blue-900 hover:bg-blue-100/70 transition-colors"
            >
              {dict.assignments.workloadAllInstructors}
            </button>
          ) : null
        }
      >

      {/* ==================== TAB 1: GESTÃO DE TAREFAS ==================== */}
      {activeTab === 'tarefas' && (
        <TaskManagementSection
          workspaceOwnerId={workspaceOwnerId}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          isAdmin={isAdmin}
          currentMemberRole={isAdmin ? 'admin' : currentMemberRole}
          company={company}
          employees={employees}
          workerPortals={workerPortals}
          tasks={tasks}
          loading={loading}
          onTriggerGamificationSync={onTriggerGamificationSync}
          onOpenGmail={(cfg) =>
            setGmailModal({
              recipients: cfg.recipients,
              subject: cfg.subject,
              body: cfg.body,
              titleOverride: cfg.titleOverride,
              subtitleOverride: cfg.subtitleOverride,
            })
          }
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* ==================== TAB 3: RESUMO ==================== */}
      {activeTab === 'resumo' && (
        <div className="space-y-6">
          {/* 4-Column KPI Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            <button
              type="button"
              onClick={() => setActiveTab('tarefas')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Tarefas Activas</span>
                <ClipboardList className="w-4 h-4 text-blue-900" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : kpis.activeTasksCount}
              </p>
              <p
                className={`text-xs mt-1 tabular-nums ${
                  kpis.overdueTasksCount > 0
                    ? 'text-red-700 font-medium'
                    : kpis.awaitingEvaluationCount > 0
                    ? 'text-amber-700 font-medium'
                    : 'text-slate-500'
                }`}
              >
                {kpis.overdueTasksCount > 0
                  ? `${kpis.overdueTasksCount} em atraso · ${kpis.awaitingEvaluationCount} p/ avaliar`
                  : kpis.awaitingEvaluationCount > 0
                  ? `${kpis.awaitingEvaluationCount} concluída(s) p/ avaliar`
                  : `${kpis.totalTasksCount} tarefa(s) no total`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('contencioso');
                setContenciosoSubTab('processes');
              }}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.assignments.kpiAssignedCases}</span>
                <Scale className="w-4 h-4 text-blue-900" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : kpis.activeCasesCount}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {warnings.length} advertência(s) registada(s)
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('contencioso');
                setContenciosoSubTab('agenda');
              }}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.assignments.kpiPendingFollowUps}</span>
                <CalendarClock className="w-4 h-4 text-amber-700" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 mt-2 tabular-nums">
                {loading ? '—' : kpis.pendingCount}
              </p>
              <p
                className={`text-xs mt-1 tabular-nums ${
                  kpis.overdueCount > 0 ? 'text-red-700 font-medium' : 'text-slate-500'
                }`}
              >
                {kpis.overdueCount > 0
                  ? `${kpis.overdueCount} ${dict.assignments.kpiOverdueCount}`
                  : dict.assignments.kpiNoOverdue}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('team')}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{dict.assignments.kpiInstructors}</span>
                <Users className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-bold font-mono text-emerald-700 mt-2 tabular-nums">
                {loading ? '—' : kpis.activeInstructors}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {kpis.completionRate}% diligências concluídas
              </p>
            </button>
          </section>

          {/* Compact Executive Workload Overview */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {dict.assignments.workloadTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{dict.assignments.workloadSub}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('contencioso');
                  setContenciosoSubTab('processes');
                }}
                className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
              >
                Abrir Contencioso →
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {instructorWorkloads.map((inst) => (
                <div
                  key={inst.email}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{inst.name}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {inst.roleLabel} · {inst.email}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                    <span className="text-slate-600">
                      <strong className="text-slate-900 font-mono">{inst.activeCasesCount}</strong> processos activos
                    </span>
                    <span className="text-slate-600">
                      <strong className="text-slate-900 font-mono">{inst.warningsCount}</strong> advertências
                    </span>
                    <span
                      className={
                        inst.overdueFollowUpsCount > 0 ? 'text-red-700 font-semibold' : 'text-slate-600'
                      }
                    >
                      <strong className="font-mono">{inst.pendingFollowUpsCount}</strong> pendentes
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInstructorEmail(inst.email);
                        setActiveTab('contencioso');
                        setContenciosoSubTab('processes');
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                    >
                      Filtrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 2: CONTENCIOSO (PROCESSOS, ADVERTÊNCIAS & AGENDA) ==================== */}
      {activeTab === 'contencioso' && (
        <div className="space-y-5">
          {/* Sub-navigation bar inside Contencioso */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setContenciosoSubTab('processes')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  contenciosoSubTab === 'processes'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scale className="w-3.5 h-3.5 text-blue-900" />
                Processos Disciplinares
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  ({processes.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setContenciosoSubTab('warnings')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  contenciosoSubTab === 'warnings'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-amber-700" />
                Advertências Escritas
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  ({warnings.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setContenciosoSubTab('agenda')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  contenciosoSubTab === 'agenda'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5 text-slate-600" />
                Agenda de Diligências
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  ({kpis.pendingCount})
                </span>
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Clique em qualquer linha da lista para abrir o acompanhamento detalhado do processo ou advertência.
            </p>
          </div>

          {contenciosoSubTab === 'processes' && (
        <div className="space-y-6">
          {/* Instructor Workload Strip */}
          <section className="space-y-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {dict.assignments.workloadTitle}
              </h2>
              <p className="text-xs text-slate-500">{dict.assignments.workloadSub}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {instructorWorkloads.map((inst) => {
                const isSelected = selectedInstructorEmail === inst.email;
                return (
                  <button
                    key={inst.email}
                    type="button"
                    onClick={() =>
                      setSelectedInstructorEmail(isSelected ? 'all' : inst.email)
                    }
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      isSelected
                        ? 'bg-blue-900/5 border-blue-900 ring-1 ring-blue-900/30'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {inst.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {inst.roleLabel}
                          {inst.department ? ` · ${inst.department}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-base font-bold text-blue-900 tabular-nums shrink-0">
                        {inst.activeCasesCount}
                      </span>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>
                        {inst.activeCasesCount} PD · {inst.warningsCount} Adv.
                      </span>
                      <span
                        className={
                          inst.overdueFollowUpsCount > 0
                            ? 'text-red-700 font-semibold'
                            : inst.pendingFollowUpsCount > 0
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-500'
                        }
                      >
                        {inst.overdueFollowUpsCount > 0
                          ? `${inst.overdueFollowUpsCount} ${dict.assignments.overdueShort}`
                          : `${inst.pendingFollowUpsCount} ${dict.assignments.pendingShort}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Search, Date & Status Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={dict.processes.searchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(['Todos', ...PD_STATUSES] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPdStatusFilter(st)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      pdStatusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'Todos' ? dict.common.all : tEnum(language, 'pdStatus', st)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <DateRangeFilter
                label="Data:"
                from={pdDateFrom}
                to={pdDateTo}
                onFromChange={setPdDateFrom}
                onToChange={setPdDateTo}
                onClear={() => {
                  setPdDateFrom('');
                  setPdDateTo('');
                }}
              />
              {(search.trim() || pdStatusFilter !== 'Todos' || pdDateFrom || pdDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPdStatusFilter('Todos');
                    setPdDateFrom('');
                    setPdDateTo('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpar
                </button>
              )}
            </div>
          </div>

          {/* Process Assignment & Follow-Up Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-8 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
                ))}
              </div>
            ) : filteredProcesses.length === 0 ? (
              <div className="px-6 py-14 text-center max-w-md mx-auto">
                <UserCheck className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-slate-900">
                  {dict.assignments.emptyPortfolioTitle}
                </h3>
                <p className="text-sm text-slate-500 mt-1">{dict.assignments.emptyPortfolioSub}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                      <SortableTh
                        label={dict.assignments.colProcessWorker}
                        sortKey="process"
                        activeKey={pdSort.key}
                        direction={pdSort.dir}
                        onSort={(k) => setPdSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label={dict.assignments.colAssignedInstructor}
                        sortKey="instructor"
                        activeKey={pdSort.key}
                        direction={pdSort.dir}
                        onSort={(k) => setPdSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label={dict.assignments.colPhaseProgress}
                        sortKey="phase"
                        activeKey={pdSort.key}
                        direction={pdSort.dir}
                        onSort={(k) => setPdSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label={dict.assignments.colNextFollowUp}
                        sortKey="followup"
                        activeKey={pdSort.key}
                        direction={pdSort.dir}
                        onSort={(k) => setPdSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        {dict.common.actions}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredProcesses.map((proc) => {
                      const pct = getPhaseProgress(proc.currentPhase);
                      const snap = getProcessFollowUpSnapshot(proc.id);
                      const isOverdue = Boolean(
                        snap.item &&
                          snap.item.status !== 'Concluído' &&
                          snap.item.dueDate &&
                          snap.item.dueDate < today
                      );
                      const isDueToday = Boolean(
                        snap.item &&
                          snap.item.status !== 'Concluído' &&
                          snap.item.dueDate === today
                      );

                      return (
                        <tr
                          key={proc.id}
                          onClick={() => setTrackingTargetRef({ kind: 'process', id: proc.id })}
                          className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTrackingTargetRef({ kind: 'process', id: proc.id });
                                }}
                                className="font-mono font-semibold text-blue-900 hover:underline tabular-nums"
                              >
                                {proc.code}
                              </button>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span
                                className={
                                  proc.status === 'Concluído'
                                    ? 'text-emerald-700 font-medium'
                                    : proc.status === 'Suspenso'
                                    ? 'text-amber-700 font-medium'
                                    : 'text-slate-600'
                                }
                              >
                                {tEnum(language, 'pdStatus', proc.status)}
                              </span>
                            </div>
                            <p className="font-medium text-slate-900 mt-0.5">{proc.employeeName}</p>
                            <p className="text-xs text-slate-500">
                              {proc.employeeMec} · {proc.employeeDepartment || '—'}
                            </p>
                          </td>

                          <td className="py-3.5 px-4">
                            <p className="text-sm font-medium text-slate-900">
                              {proc.instructorName}
                            </p>
                            <p className="text-xs text-slate-500 truncate max-w-[200px]">
                              {proc.instructorEmail || '—'}
                            </p>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="text-xs font-medium text-slate-800">
                              {proc.currentPhase === 'concluido'
                                ? dict.processes.concludedPhase
                                : dict.processes.phases[proc.currentPhase].short}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-900 rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-xs font-mono text-slate-500 tabular-nums">
                                {pct}%
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 max-w-[260px]">
                            {snap.item ? (
                              <div className="space-y-0.5">
                                <p className="text-xs font-medium text-slate-800 truncate">
                                  {snap.item.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                  <span>{tEnum(language, 'followUpType', snap.item.entryType)}</span>
                                  {snap.item.dueDate && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span
                                        className={`font-mono tabular-nums ${
                                          isOverdue
                                            ? 'text-red-700 font-semibold'
                                            : isDueToday
                                            ? 'text-amber-700 font-semibold'
                                            : 'text-slate-500'
                                        }`}
                                      >
                                        {formatDatePt(snap.item.dueDate)}
                                        {isOverdue
                                          ? ` (${dict.assignments.overdueTag})`
                                          : isDueToday
                                          ? ` (${dict.assignments.dueTodayTag})`
                                          : ''}
                                      </span>
                                    </>
                                  )}
                                  {snap.pendingCount > 1 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono text-blue-900 tabular-nums">
                                        +{snap.pendingCount - 1}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                {dict.assignments.noFollowUpYet}
                              </span>
                            )}
                          </td>

                          <td
                            className="py-3.5 px-4 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {isAdmin && proc.status !== 'Arquivado' && (
                                <button
                                  type="button"
                                  onClick={() => setReassignTarget(proc)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                                >
                                  {dict.assignments.reassignAction}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFollowUp(null);
                                  setFollowUpLockedProcess(proc);
                                  setDefaultEntryType('Acompanhamento');
                                  setFollowUpModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                              >
                                + {dict.assignments.logFollowUp}
                              </button>
                              <button
                                type="button"
                                onClick={() => openReminderGmailForProcess(proc)}
                                title={dict.assignments.remindGmail}
                                aria-label={dict.assignments.remindGmail}
                                className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                              >
                                <Mail className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setTrackingTargetRef({ kind: 'process', id: proc.id })}
                                title="Acompanhar Processo"
                                aria-label="Acompanhar Processo"
                                className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB: ASSIGNED WRITTEN WARNINGS */}
      {contenciosoSubTab === 'warnings' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar advertência, trabalhador ou instrutor..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedInstructorEmail}
                  onChange={(e) => setSelectedInstructorEmail(e.target.value)}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                >
                  <option value="all">{dict.assignments.workloadAllInstructors}</option>
                  {instructorOptions.map((opt) => (
                    <option key={opt.email} value={opt.email}>
                      {opt.name}
                    </option>
                  ))}
                </select>
                <select
                  value={warnSeverityFilter}
                  onChange={(e) => setWarnSeverityFilter(e.target.value)}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                >
                  <option value="Todos">Todas as gravidades</option>
                  <option value="Leve">Leve</option>
                  <option value="Moderada">Moderada</option>
                  <option value="Grave">Grave</option>
                </select>
                <select
                  value={warnStatusFilter}
                  onChange={(e) => setWarnStatusFilter(e.target.value)}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                >
                  <option value="Todos">Todos os estados</option>
                  <option value="Rascunho">Rascunho</option>
                  <option value="Emitida">Emitida</option>
                  <option value="Assinada">Assinada</option>
                  <option value="Arquivada">Arquivada</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <DateRangeFilter
                label="Data:"
                from={warnDateFrom}
                to={warnDateTo}
                onFromChange={setWarnDateFrom}
                onToChange={setWarnDateTo}
                onClear={() => {
                  setWarnDateFrom('');
                  setWarnDateTo('');
                }}
              />
              {(search.trim() ||
                warnSeverityFilter !== 'Todos' ||
                warnStatusFilter !== 'Todos' ||
                warnDateFrom ||
                warnDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setWarnSeverityFilter('Todos');
                    setWarnStatusFilter('Todos');
                    setWarnDateFrom('');
                    setWarnDateTo('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded-md hover:bg-slate-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpar
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredWarnings.length === 0 ? (
              <div className="px-6 py-14 text-center max-w-md mx-auto">
                <FileText className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-slate-900">
                  Nenhuma advertência encontrada
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  As advertências emitidas e atribuídas aos instrutores aparecerão aqui.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                      <SortableTh
                        label="Advertência & Trabalhador"
                        sortKey="warning"
                        activeKey={warnSort.key}
                        direction={warnSort.dir}
                        onSort={(k) => setWarnSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label="Instrutor / Responsável"
                        sortKey="instructor"
                        activeKey={warnSort.key}
                        direction={warnSort.dir}
                        onSort={(k) => setWarnSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label="Gravidade"
                        sortKey="severity"
                        activeKey={warnSort.key}
                        direction={warnSort.dir}
                        onSort={(k) => setWarnSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label="Estado"
                        sortKey="status"
                        activeKey={warnSort.key}
                        direction={warnSort.dir}
                        onSort={(k) => setWarnSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        {dict.common.actions}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredWarnings.map((w) => (
                      <tr
                        key={w.id}
                        onClick={() => setTrackingTargetRef({ kind: 'warning', id: w.id })}
                        className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTrackingTargetRef({ kind: 'warning', id: w.id });
                              }}
                              className="font-mono font-semibold text-blue-900 hover:underline tabular-nums"
                            >
                              {w.code}
                            </button>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-600">{w.templateType}</span>
                          </div>
                          <p className="font-medium text-slate-900 mt-0.5">{w.employeeName}</p>
                          <p className="text-xs text-slate-500">
                            {w.employeeMec} · {w.employeeDepartment || '—'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-sm font-medium text-slate-900">
                            {w.assignedToName || w.issuerName || '—'}
                          </p>
                          <p className="text-xs font-mono text-slate-500 truncate max-w-[200px]">
                            {w.assignedToEmail || w.issuerEmail || '—'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              w.severity === 'Grave'
                                ? 'text-red-700'
                                : w.severity === 'Moderada'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                            }
                          >
                            {tEnum(language, 'warningSeverity', w.severity)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              w.status === 'Assinada'
                                ? 'text-emerald-700'
                                : w.status === 'Emitida'
                                ? 'text-blue-900'
                                : 'text-amber-700'
                            }
                          >
                            {tEnum(language, 'warningStatus', w.status)}
                          </span>
                        </td>
                        <td
                          className="py-3.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {isAdmin && w.status !== 'Arquivada' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReassignWarningError(null);
                                  setReassignWarningTarget(w);
                                  setWarningAssigneeEmail(
                                    (w.assignedToEmail || w.issuerEmail || normalizedUserEmail).toLowerCase()
                                  );
                                  setWarningNotifyOnAssign(true);
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                              >
                                {dict.assignments.reassignAction}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setTrackingTargetRef({ kind: 'warning', id: w.id })}
                              title="Acompanhar Advertência"
                              className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB: FOLLOW-UP AGENDA / QUEUE */}
      {contenciosoSubTab === 'agenda' && (
        <div className="space-y-4">
          {/* Agenda Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={dict.common.search + '...'}
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedInstructorEmail}
                onChange={(e) => setSelectedInstructorEmail(e.target.value)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              >
                <option value="all">{dict.assignments.workloadAllInstructors}</option>
                {instructorOptions.map((opt) => (
                  <option key={opt.email} value={opt.email}>
                    {opt.name}
                  </option>
                ))}
              </select>

              <select
                value={fuTypeFilter}
                onChange={(e) =>
                  setFuTypeFilter(e.target.value as 'Todos' | FollowUpEntryType)
                }
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              >
                <option value="Todos">{dict.assignments.filterAllTypes}</option>
                {FOLLOWUP_ENTRY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {tEnum(language, 'followUpType', t)}
                  </option>
                ))}
              </select>

              <select
                value={fuPriorityFilter}
                onChange={(e) =>
                  setFuPriorityFilter(e.target.value as 'Todos' | FollowUpPriority)
                }
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
              >
                <option value="Todos">{dict.assignments.filterAllPriorities}</option>
                {FOLLOWUP_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {tEnum(language, 'followUpPriority', p)}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['Todos', ...FOLLOWUP_STATUSES] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFuStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      fuStatusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'Todos' ? dict.common.all : tEnum(language, 'followUpStatus', st)}
                  </button>
                ))}
              </div>
              <DateRangeFilter
                label="Prazo:"
                from={fuDateFrom}
                to={fuDateTo}
                onFromChange={setFuDateFrom}
                onToChange={setFuDateTo}
                onClear={() => {
                  setFuDateFrom('');
                  setFuDateTo('');
                }}
              />
            </div>
          </div>

          {/* Follow-Up List */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredFollowUps.length === 0 ? (
              <div className="px-6 py-14 text-center max-w-md mx-auto">
                <ClipboardCheck className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-slate-900">
                  {dict.assignments.emptyAgendaTitle}
                </h3>
                <p className="text-sm text-slate-500 mt-1 mb-5">
                  {dict.assignments.emptyAgendaSub}
                </p>
                {processes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFollowUp(null);
                      setFollowUpLockedProcess(null);
                      setDefaultEntryType('Acompanhamento');
                      setFollowUpModalOpen(true);
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
                  >
                    {dict.assignments.newFollowUp}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredFollowUps.map((item) => {
                  const isOverdue =
                    item.status !== 'Concluído' && Boolean(item.dueDate) && item.dueDate < today;
                  const canEdit = canModifyFollowUp(item);

                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <button
                            type="button"
                            onClick={() => onOpenProcess(item.processId)}
                            className="font-mono font-semibold text-blue-900 hover:underline tabular-nums"
                          >
                            {item.processCode}
                          </button>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-800">{item.employeeName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">
                            {tEnum(language, 'followUpType', item.entryType)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.priority === 'Urgente'
                                ? 'text-red-700 font-semibold'
                                : item.priority === 'Alta'
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-500'
                            }
                          >
                            {tEnum(language, 'followUpPriority', item.priority)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              item.status === 'Concluído'
                                ? 'text-emerald-700 font-semibold'
                                : item.status === 'Em Andamento'
                                ? 'text-blue-900 font-semibold'
                                : 'text-amber-700 font-medium'
                            }
                          >
                            {tEnum(language, 'followUpStatus', item.status)}
                          </span>
                        </div>

                        <p
                          className={`text-sm font-semibold ${
                            item.status === 'Concluído'
                              ? 'text-slate-500 line-through'
                              : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>

                        {item.notes && (
                          <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                            {item.notes}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-1">
                          <span>
                            {dict.assignments.lblResponsible}:{' '}
                            <strong className="text-slate-700">{item.assignedToName}</strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {dict.assignments.recordedBy}: {item.authorName}
                          </span>
                          {item.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                                  isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {dict.assignments.dueLabel}: {formatDatePt(item.dueDate)}
                                {isOverdue ? ` (${dict.assignments.overdueTag})` : ''}
                              </span>
                            </>
                          )}
                          {item.completedAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-mono tabular-nums">
                                {dict.assignments.completedLabel}: {formatDatePt(item.completedAt)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                        {canEdit && item.status === 'Pendente' && (
                          <button
                            type="button"
                            onClick={() => handleQuickStatusChange(item, 'Em Andamento')}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                          >
                            {dict.assignments.markInProgress}
                          </button>
                        )}
                        {canEdit && item.status !== 'Concluído' && (
                          <button
                            type="button"
                            onClick={() => handleQuickStatusChange(item, 'Concluído')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {dict.assignments.markCompleted}
                          </button>
                        )}
                        {isAdmin && item.status === 'Concluído' && (
                          <button
                            type="button"
                            onClick={() => handleQuickStatusChange(item, 'Pendente')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {dict.assignments.reopenTask}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openReminderGmailForFollowUp(item)}
                          title={dict.assignments.remindGmail}
                          aria-label={dict.assignments.remindGmail}
                          className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                        >
                          <Mail className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFollowUp(item);
                              setFollowUpLockedProcess(null);
                              setFollowUpModalOpen(true);
                            }}
                            title={dict.common.edit}
                            aria-label={dict.common.edit}
                            className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {isAdmin && hierarchy.canPermanentlyDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title={dict.common.delete}
                            aria-label={dict.common.delete}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
        </div>
      )}

      {/* ==================== TAB 4: TEAM & INSTRUCTOR MANAGEMENT ==================== */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          {/* 4-Column Executive KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() =>
                setTeamStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'))
              }
              className={`text-left bg-white border rounded-xl p-4 transition-colors ${
                teamStatusFilter === 'active'
                  ? 'border-blue-900 ring-1 ring-blue-900/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Membros Activos</span>
                <Users className="w-4 h-4 text-blue-900 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {teamKpis.activeCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {teamKpis.inactiveCount > 0
                  ? `${teamKpis.inactiveCount} suspenso${teamKpis.inactiveCount > 1 ? 's' : ''} · ${teamKpis.totalCount} total`
                  : 'Todos os membros operacionais'}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setTeamRoleFilter((prev) =>
                  prev === 'all'
                    ? 'admin'
                    : prev === 'admin'
                    ? 'instrutor'
                    : prev === 'instrutor'
                    ? 'membro'
                    : 'all'
                )
              }
              className={`text-left bg-white border rounded-xl p-4 transition-colors ${
                teamRoleFilter !== 'all'
                  ? 'border-blue-900 ring-1 ring-blue-900/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Perfis de Acesso</span>
                <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {teamKpis.adminsCount}
                <span className="text-sm font-sans font-normal text-slate-400 mx-1">/</span>
                {teamKpis.instructorsCount}
                <span className="text-sm font-sans font-normal text-slate-400 mx-1">/</span>
                {teamKpis.membersCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Admin · Instrutor · Equipa
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setTeamInviteFilter((prev) =>
                  prev === 'all' ? 'Pendente' : prev === 'Pendente' ? 'Enviado' : 'all'
                )
              }
              className={`text-left bg-white border rounded-xl p-4 transition-colors ${
                teamInviteFilter !== 'all'
                  ? 'border-blue-900 ring-1 ring-blue-900/15'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Acessos Confirmados</span>
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {teamKpis.acceptedCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {teamKpis.pendingInvitesCount > 0
                  ? `${teamKpis.pendingInvitesCount} por concluir activação`
                  : 'Todos os acessos activos'}
              </p>
            </button>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Assinaturas Digitais</span>
                <FileSignature className="w-4 h-4 text-emerald-700 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {teamKpis.withSignatureCount}
                <span className="text-sm font-normal text-slate-400">/{teamKpis.totalCount}</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Prontas para emissão de actos
              </p>
            </div>
          </div>

          {/* Team Directory Card */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {dict.assignments.teamDirectoryTitle}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {dict.assignments.teamDirectorySub}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                {filteredTeamWorkloads.length} de {teamDirectoryRows.length} membro
                {teamDirectoryRows.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="px-5 py-3 bg-slate-50/60 border-b border-slate-200 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  placeholder="Pesquisar membro, e-mail, cargo ou departamento..."
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <select
                value={teamRoleFilter}
                onChange={(e) => setTeamRoleFilter(e.target.value as 'all' | MemberRole)}
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-900"
              >
                <option value="all">Perfil: Todos</option>
                <option value="admin">{dict.common.adminRole}</option>
                <option value="instrutor">{dict.common.instructorRole}</option>
                <option value="membro">{dict.common.teamMemberRole}</option>
              </select>
              <select
                value={teamStatusFilter}
                onChange={(e) =>
                  setTeamStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                }
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-900"
              >
                <option value="all">Estado: Todos</option>
                <option value="active">Activos</option>
                <option value="inactive">Suspensos</option>
              </select>
              <select
                value={teamInviteFilter}
                onChange={(e) =>
                  setTeamInviteFilter(e.target.value as 'all' | 'Aceite' | 'Enviado' | 'Pendente')
                }
                className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-900"
              >
                <option value="all">Convite: Todos</option>
                <option value="Aceite">Acesso Activo</option>
                <option value="Enviado">Convite Enviado</option>
                <option value="Pendente">Por Convidar</option>
              </select>
              {(teamSearch ||
                teamRoleFilter !== 'all' ||
                teamStatusFilter !== 'all' ||
                teamInviteFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setTeamSearch('');
                    setTeamRoleFilter('all');
                    setTeamStatusFilter('all');
                    setTeamInviteFilter('all');
                  }}
                  className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpar
                </button>
              )}
            </div>

            {filteredTeamWorkloads.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  Nenhum membro encontrado com os filtros actuais.
                </p>
                <p className="text-xs text-slate-500">
                  Ajuste os filtros acima ou utilize o botão «+ Membro de Equipa» para adicionar um novo membro.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                      <SortableTh
                        label="Membro / E-mail"
                        sortKey="instructor"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label={dict.assignments.colDeptRole}
                        sortKey="dept"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4"
                      />
                      <SortableTh
                        label="Estado & Acesso"
                        sortKey="invite"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label="Processos / Adv."
                        sortKey="cases"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k, 'desc'))}
                        align="right"
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label={dict.assignments.colFollowUps}
                        sortKey="followups"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k, 'desc'))}
                        align="right"
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <SortableTh
                        label={dict.assignments.colSignature}
                        sortKey="signature"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-3 px-4 whitespace-nowrap"
                      />
                      <th className="py-3 px-4 text-right whitespace-nowrap">
                        {dict.common.actions}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredTeamWorkloads.map((inst) => {
                      const { isSelf, memberRecord, inviteStatus } = inst;
                      const isToggling = Boolean(memberRecord && togglingMemberId === memberRecord.id);
                      return (
                        <tr
                          key={inst.email}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            !inst.active ? 'bg-slate-50/40 opacity-75' : ''
                          }`}
                        >
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-slate-900">
                              {inst.name}
                              {isSelf && (
                                <span className="ml-1.5 text-[11px] font-medium text-blue-900">
                                  · Você
                                </span>
                              )}
                            </p>
                            <p className="text-xs font-mono text-slate-500">{inst.email}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            <p className="font-medium text-slate-800">{inst.roleLabel}</p>
                            <p className="text-slate-500">
                              {[inst.title, inst.department].filter(Boolean).join(' · ') || '—'}
                            </p>
                            {memberRecord && (
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {Array.isArray(memberRecord.allowedMenus) &&
                                memberRecord.allowedMenus.length > 0 &&
                                memberRecord.allowedMenus.length < CLIENT_MENU_IDS.length
                                  ? `${memberRecord.allowedMenus.length}/${CLIENT_MENU_IDS.length} menus`
                                  : 'Todos os menus'}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                            {!inst.active ? (
                              <span className="text-red-700 font-medium">Suspenso</span>
                            ) : (
                              <span
                                className={
                                  inviteStatus === 'Aceite'
                                    ? 'text-emerald-700 font-medium'
                                    : inviteStatus === 'Enviado'
                                    ? 'text-blue-900 font-medium'
                                    : 'text-amber-700 font-medium'
                                }
                              >
                                {inviteStatus === 'Aceite'
                                  ? 'Acesso Activo'
                                  : inviteStatus === 'Enviado'
                                  ? 'Convite Enviado'
                                  : 'Por Convidar'}
                              </span>
                            )}
                            {inst.active &&
                              memberRecord?.mustChangePasswordOnFirstLogin &&
                              memberRecord?.provisionalPasswordHash && (
                                <p className="text-[11px] text-amber-700 flex items-center gap-1 mt-0.5">
                                  <KeyRound className="w-3 h-3 shrink-0" />
                                  Senha provisória activa
                                </p>
                              )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-slate-900">
                              {inst.activeCasesCount} PD
                            </span>
                            <span className="text-slate-400"> · {inst.warningsCount} Adv.</span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                            <span
                              className={
                                inst.overdueFollowUpsCount > 0
                                  ? 'text-red-700 font-semibold'
                                  : 'text-slate-700 font-medium'
                              }
                            >
                              {inst.pendingFollowUpsCount}
                            </span>
                            {inst.overdueFollowUpsCount > 0 && (
                              <span className="text-red-600 ml-1">
                                ({inst.overdueFollowUpsCount} {dict.assignments.overdueShort})
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                            <span
                              className={
                                inst.signatureDataUrl
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-slate-400'
                              }
                            >
                              {inst.signatureDataUrl
                                ? dict.settings.hasSignatureLabel
                                : dict.settings.noSignatureLabel}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isAdmin && (memberRecord || isSelf) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    memberRecord
                                      ? openNominateEditModal(memberRecord)
                                      : openEditSelfProfileModal()
                                  }
                                  title="Editar perfil, menus permitidos, assinatura e senha provisória"
                                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                                >
                                  <Pencil className="w-3 h-3 shrink-0" />
                                  {dict.common.edit}
                                </button>
                              )}
                              {isAdmin && memberRecord && !isSelf && inst.active && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInviteGmailForMember({
                                      id: memberRecord.id,
                                      name: memberRecord.name,
                                      email: memberRecord.email,
                                      role: memberRecord.role,
                                      title: memberRecord.title,
                                      department: memberRecord.department,
                                      allowedMenus: memberRecord.allowedMenus,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md whitespace-nowrap"
                                >
                                  <Send className="w-3 h-3 shrink-0" />
                                  {inviteStatus === 'Enviado' ? 'Reenviar' : 'Convidar'}
                                </button>
                              )}
                              {isAdmin && memberRecord && !isSelf && (
                                <button
                                  type="button"
                                  disabled={isToggling}
                                  onClick={() => handleToggleMemberActive(memberRecord)}
                                  title={
                                    inst.active
                                      ? 'Suspender acesso deste membro'
                                      : 'Reactivar acesso deste membro'
                                  }
                                  className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap disabled:opacity-50 ${
                                    inst.active
                                      ? 'text-amber-800 bg-amber-50 hover:bg-amber-100'
                                      : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                                  }`}
                                >
                                  <Power className="w-3 h-3 shrink-0" />
                                  {inst.active ? 'Suspender' : 'Reactivar'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedInstructorEmail(inst.email);
                                  setActiveTab('contencioso');
                                  setContenciosoSubTab('processes');
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                              >
                                Casos
                              </button>
                              {isAdmin &&
                                hierarchy.canPermanentlyDelete &&
                                memberRecord &&
                                !isSelf &&
                                !(memberRecord.adminLevel === 'superior' && !hierarchy.isOwner) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteMemberError(null);
                                    setDeleteMemberTarget(memberRecord);
                                  }}
                                  title="Remover membro da equipa"
                                  aria-label={`Remover ${inst.name} da equipa`}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
      {/* ==================== TAB: APROVAÇÕES SUPERIORES ==================== */}
      {activeTab === 'aprovacoes' && isAdmin && (() => {
        const entityLabels: Record<SensitiveApprovalEntityType, string> = {
          employee_edit: 'Alteração de Trabalhador',
          hr_document: 'Documento de RH',
          warning: 'Advertência Escrita',
          disciplinary_process: 'Processo Disciplinar',
          final_settlement: 'Fecho de Contas',
        };
        const sortedApprovals = [...sensitiveApprovals]
          .filter((a) => approvalFilter === 'all' || a.status === approvalFilter)
          .sort((a, b) =>
            String(b.requestedAtIso || '').localeCompare(String(a.requestedAtIso || ''))
          );
        const pendingTotal = sensitiveApprovals.filter((a) => a.status === 'pendente').length;
        const approvedTotal = sensitiveApprovals.filter((a) => a.status === 'aprovado').length;
        const rejectedTotal = sensitiveApprovals.filter((a) => a.status === 'rejeitado').length;

        const handleApproveItem = async (apr: SensitiveApprovalRecord) => {
          if (!hierarchy.isSuperiorAdmin) return;
          setProcessingApprovalId(apr.id);
          try {
            await approveSensitiveApprovalRequest({
              approval: apr,
              reviewerName: currentUserName || normalizedUserEmail,
              reviewerEmail: currentUserEmail,
            });
            onNotifyToast?.({
              title: 'Registo aprovado e libertado',
              body: `${apr.entityTitle || apr.entityCode} foi validado e libertado para emissão/execução.`,
              tone: 'success',
            });
          } catch (err) {
            setActionError(reportFirestoreError(err, OperationType.WRITE, `sensitiveApprovals/${apr.id}`));
          } finally {
            setProcessingApprovalId(null);
          }
        };

        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Fila de Aprovações Superiores (Actos & Dados Sensíveis)
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                    Todos os documentos sensíveis emitidos e alterações contratuais/salariais efectuadas por
                    Administradores Nível 2 aguardam aqui validação do Administrador Superior Hierárquico antes de
                    serem libertados para exportação final ou envio.
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border shrink-0 ${
                  hierarchy.isSuperiorAdmin
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {hierarchy.isSuperiorAdmin ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                {hierarchy.levelLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'pendente', label: `Pendentes (${pendingTotal})` },
                  { id: 'aprovado', label: `Aprovados (${approvedTotal})` },
                  { id: 'rejeitado', label: `Rejeitados (${rejectedTotal})` },
                  { id: 'all', label: `Todos (${sensitiveApprovals.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setApprovalFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    approvalFilter === tab.id
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {sortedApprovals.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Não existem pedidos de aprovação nesta vista.
              </div>
            ) : (
              <div className="space-y-3">
                {sortedApprovals.map((apr) => {
                  const busy = processingApprovalId === apr.id;
                  return (
                    <div
                      key={apr.id}
                      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-blue-50 text-blue-900 border border-blue-200">
                              {entityLabels[apr.entityType] || apr.entityType}
                            </span>
                            {apr.entityCode && (
                              <span className="text-xs font-mono font-bold text-slate-800">
                                {apr.entityCode}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                                apr.status === 'aprovado'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : apr.status === 'rejeitado'
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {apr.status === 'aprovado'
                                ? 'Aprovado'
                                : apr.status === 'rejeitado'
                                ? 'Rejeitado'
                                : 'Pendente de Aprovação'}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900">
                            {apr.entityTitle || apr.actionKind}
                          </h3>
                          <p className="text-xs text-slate-600">
                            Trabalhador: <strong className="text-slate-900">{apr.targetName || '—'}</strong>
                            {apr.targetMec ? ` (${apr.targetMec})` : ''} · Submetido por{' '}
                            <strong className="text-slate-900">{apr.requestedByName}</strong> (
                            {apr.requestedByEmail}) em{' '}
                            {apr.requestedAtIso
                              ? new Date(apr.requestedAtIso).toLocaleString('pt-AO', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })
                              : '—'}
                          </p>
                        </div>

                        {hierarchy.isSuperiorAdmin && apr.status === 'pendente' && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApproveItem(apr)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Aprovar e Libertar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejectTarget(apr);
                                setRejectNote('');
                                setRejectError(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg disabled:opacity-50"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Rejeitar
                            </button>
                          </div>
                        )}
                      </div>

                      {apr.summary && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap">
                          {apr.summary}
                        </div>
                      )}

                      {apr.details && apr.details !== apr.summary && (
                        <details className="text-xs text-slate-600">
                          <summary className="cursor-pointer font-semibold text-blue-900 hover:underline">
                            Ver detalhe completo / minuta submetida
                          </summary>
                          <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 whitespace-pre-wrap font-mono text-[11px] max-h-60 overflow-y-auto">
                            {apr.details}
                          </div>
                        </details>
                      )}

                      {apr.status !== 'pendente' && apr.reviewedByName && (
                        <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                          Decisão por <strong>{apr.reviewedByName}</strong> em{' '}
                          {apr.reviewedAtIso
                            ? new Date(apr.reviewedAtIso).toLocaleString('pt-AO', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}
                          {apr.reviewNote ? ` · Nota: «${apr.reviewNote}»` : ''}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
      </VerticalTabsLayout>

      {/* Modal: Reassign Instructor */}
      <ReassignInstructorModal
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        workspaceOwnerId={workspaceOwnerId}
        currentUserName={currentUserName}
        currentUserEmail={currentUserEmail}
        language={language}
        process={reassignTarget}
        instructorOptions={instructorOptions}
        onReassigned={({ process: updatedProc, newInstructor, handoffNotes, dueDate, openGmail }) => {
          if (!openGmail) return;
          const recipients: GmailSuggestedRecipient[] = [
            {
              label: `${newInstructor.name} (${newInstructor.roleLabel})`,
              email: newInstructor.email,
              defaultChecked: true,
            },
          ];
          if (company.email && company.email.toLowerCase() !== newInstructor.email.toLowerCase()) {
            recipients.push({
              label: `${company.companyName} (Compliance / Admin)`,
              email: company.email,
              defaultChecked: false,
            });
          }
          setGmailModal({
            recipients,
            subject: `[ATRIBUIÇÃO ${updatedProc.code}] Designação como Instrutor — ${updatedProc.employeeName}`,
            body: `Exmo(a). Sr(a). ${newInstructor.name},\n\nFoi designado(a) como **Instrutor do Processo Disciplinar ${updatedProc.code}** referente ao trabalhador **${updatedProc.employeeName}** (${updatedProc.employeeMec}).\n\n**Orientações / Notas de Atribuição:**\n${handoffNotes}\n${dueDate ? `\n**Próximo Follow-Up Definido:** ${formatDatePt(dueDate)}\n` : ''}\nAceda à plataforma **Lexylabora** para conduzir as fases processuais em conformidade com a *Conforme Legislação Laboral Vigente*.`,
          });
        }}
      />

      {/* Modal: Create / Edit Follow-Up */}
      <FollowUpFormModal
        open={followUpModalOpen}
        onClose={() => {
          setFollowUpModalOpen(false);
          setEditingFollowUp(null);
          setFollowUpLockedProcess(null);
        }}
        workspaceOwnerId={workspaceOwnerId}
        currentUserName={currentUserName}
        currentUserEmail={currentUserEmail}
        isAdmin={isAdmin}
        language={language}
        processes={processes}
        instructorOptions={instructorOptions}
        lockedProcess={followUpLockedProcess}
        editingFollowUp={editingFollowUp}
        defaultEntryType={defaultEntryType}
      />

      {/* Modal: Add / Edit Team Member (Admin) */}
      <Modal
        open={nominateOpen}
        onClose={() => {
          setNominateOpen(false);
          setEditingInstructor(null);
          setEditingSelfProfile(false);
          setSelectedEmployeePresetId('');
        }}
        title={
          editingInstructor || editingSelfProfile
            ? `${dict.settings.memberModalEdit} — ${editingInstructor?.name || nominateForm.name}`
            : dict.settings.memberModalAdd
        }
        subtitle="Configure os dados, perfil de acesso, menus autorizados, assinatura digital e credenciais do membro da equipa."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setNominateOpen(false);
                setEditingInstructor(null);
                setEditingSelfProfile(false);
                setSelectedEmployeePresetId('');
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              form="quick-nominate-form"
              disabled={nominating}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {nominating
                ? dict.common.saving
                : editingInstructor || editingSelfProfile
                ? dict.common.save
                : 'Adicionar Membro'}
            </button>
          </>
        }
      >
        <form id="quick-nominate-form" onSubmit={handleNominateInstructor} className="space-y-4">
          {nominateError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {nominateError}
            </div>
          )}

          {!editingInstructor && !editingSelfProfile && activeEmployeesForPreset.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Importar dados de um Trabalhador da Base de Dados (opcional)
              </label>
              <select
                value={selectedEmployeePresetId}
                onChange={(e) => handleSelectEmployeePreset(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-blue-900"
              >
                <option value="">Preencher manualmente (membro interno ou externo)...</option>
                {activeEmployeesForPreset.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} · {emp.mecNumber}
                    {emp.department ? ` · ${emp.department}` : ''}
                    {emp.email ? ` (${emp.email})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberName}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={nominateForm.name}
                onChange={(e) => setNominateForm({ ...nominateForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberEmail}
              </label>
              <input
                type="email"
                required
                maxLength={120}
                disabled={Boolean(editingInstructor || editingSelfProfile)}
                value={nominateForm.email}
                onChange={(e) => setNominateForm({ ...nominateForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberRole}
              </label>
              <select
                value={nominateForm.role}
                disabled={editingSelfProfile}
                onChange={(e) => {
                  const nextRole = e.target.value as MemberRole;
                  setNominateForm((prev) => ({
                    ...prev,
                    role: nextRole,
                    title:
                      !editingInstructor &&
                      (prev.title === 'Instrutor de Processos Disciplinares' ||
                        prev.title === 'Membro de Equipa' ||
                        prev.title === 'Administrador')
                        ? nextRole === 'admin'
                          ? 'Administrador'
                          : nextRole === 'membro'
                          ? 'Membro de Equipa'
                          : 'Instrutor de Processos Disciplinares'
                        : prev.title,
                    allowedMenus:
                      !editingInstructor && nextRole === 'admin'
                        ? [...CLIENT_MENU_IDS]
                        : prev.allowedMenus,
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="instrutor">{dict.common.instructorRole}</option>
                <option value="admin">{dict.common.adminRole}</option>
                <option value="membro">{dict.common.teamMemberRole}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberDept}
              </label>
              <input
                type="text"
                maxLength={100}
                value={nominateForm.department}
                onChange={(e) => setNominateForm({ ...nominateForm, department: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.settings.lblMemberTitle}
            </label>
            <input
              type="text"
              maxLength={120}
              value={nominateForm.title}
              onChange={(e) => setNominateForm({ ...nominateForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {nominateForm.role === 'admin' && !editingSelfProfile && (
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1.5">
              <label className="block text-xs font-semibold text-blue-950">
                Nível Hierárquico de Administrador
              </label>
              <select
                value={nominateForm.adminLevel}
                disabled={!hierarchy.isOwner}
                onChange={(e) =>
                  setNominateForm({
                    ...nominateForm,
                    adminLevel: e.target.value as AdminHierarchyLevel,
                  })
                }
                className="w-full px-3 py-2 text-xs font-medium border border-blue-200 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="nivel_2">
                  Admin Nível 2 — Subordinado (sem eliminação permanente; actos sensíveis exigem aprovação superior)
                </option>
                {(hierarchy.isOwner || editingInstructor?.adminLevel === 'superior') && (
                  <option value="superior">
                    Admin Superior — Nível 1 (aprova actos do Nível 2 e pode eliminar permanentemente)
                  </option>
                )}
              </select>
            </div>
          )}

          <TeamMemberAccessFields
            allowedMenus={nominateForm.allowedMenus}
            onChangeAllowedMenus={(next) =>
              setNominateForm((prev) => ({ ...prev, allowedMenus: next }))
            }
            provisionalPassword={nominateForm.provisionalPassword}
            onChangeProvisionalPassword={(next) =>
              setNominateForm((prev) => ({ ...prev, provisionalPassword: next }))
            }
            requirePasswordChange={nominateForm.requirePasswordChange}
            onChangeRequirePasswordChange={(next) =>
              setNominateForm((prev) => ({ ...prev, requirePasswordChange: next }))
            }
            clearExistingPassword={nominateForm.clearExistingPassword}
            onChangeClearExistingPassword={(next) =>
              setNominateForm((prev) => ({ ...prev, clearExistingPassword: next }))
            }
            isEditing={Boolean(editingInstructor || editingSelfProfile)}
            hasExistingProvisionalHash={Boolean(editingInstructor?.provisionalPasswordHash)}
            existingMustChangePassword={Boolean(editingInstructor?.mustChangePasswordOnFirstLogin)}
            existingProvisionalSetAt={editingInstructor?.provisionalPasswordSetAt}
            existingPasswordChangedAt={editingInstructor?.passwordChangedAt}
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Assinatura Digital do Membro (opcional — usada em processos e documentos instruídos)
            </label>
            <SignaturePadBox
              value={nominateForm.signatureDataUrl}
              onChange={(url) =>
                setNominateForm((prev) => ({ ...prev, signatureDataUrl: url }))
              }
              placeholder={dict.settings.drawHere}
              uploadLabel={dict.settings.uploadImage}
              clearLabel={dict.settings.clearSignature}
            />
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-100">
            {!editingSelfProfile && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nominateForm.active}
                  onChange={(e) =>
                    setNominateForm({ ...nominateForm, active: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                />
                Membro activo (autorizado a aceder à plataforma e receber atribuições)
              </label>
            )}
            {!editingSelfProfile && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nominateForm.sendInviteNow}
                  onChange={(e) =>
                    setNominateForm({ ...nominateForm, sendInviteNow: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                />
                {editingInstructor
                  ? 'Enviar e-mail actualizado com credenciais / convite imediatamente após guardar'
                  : 'Enviar convite de acesso à app por e-mail imediatamente após guardar'}
              </label>
            )}
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Remove Team Member */}
      <Modal
        open={Boolean(deleteMemberTarget)}
        onClose={() => {
          if (deletingMember) return;
          setDeleteMemberTarget(null);
          setDeleteMemberError(null);
        }}
        title="Remover Membro de Equipa"
        subtitle={deleteMemberTarget ? `${deleteMemberTarget.name} · ${deleteMemberTarget.email}` : ''}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deletingMember}
              onClick={() => {
                setDeleteMemberTarget(null);
                setDeleteMemberError(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deletingMember}
              onClick={handleConfirmRemoveMember}
              className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {deletingMember ? dict.common.saving : 'Remover Membro'}
            </button>
          </>
        }
      >
        {(() => {
          const targetEmail = (deleteMemberTarget?.email || '').trim().toLowerCase();
          const rowStats = teamDirectoryRows.find((r) => r.email === targetEmail);
          const hasAssignedWork = Boolean(
            rowStats &&
              (rowStats.activeCasesCount > 0 ||
                rowStats.warningsCount > 0 ||
                rowStats.pendingFollowUpsCount > 0)
          );
          return (
            <div className="space-y-3">
              {deleteMemberError && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {deleteMemberError}
                </div>
              )}
              <p className="text-sm text-slate-600">
                Tem a certeza que pretende remover{' '}
                <strong className="text-slate-900">{deleteMemberTarget?.name}</strong> da equipa da
                aplicação? O acesso desta conta ao espaço da empresa será revogado de imediato.
              </p>
              {hasAssignedWork && rowStats && (
                <div className="p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                  Este membro tem actualmente{' '}
                  <strong className="font-mono tabular-nums">
                    {rowStats.activeCasesCount} PD · {rowStats.warningsCount} Adv. ·{' '}
                    {rowStats.pendingFollowUpsCount} Follow-Up(s)
                  </strong>{' '}
                  associados. Os registos históricos serão preservados e poderão ser reatribuídos a
                  outro membro a qualquer momento. Se preferir revogar temporariamente o acesso,
                  utilize a opção <strong>Suspender</strong>.
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Modal: Reassign Written Warning to Instructor */}
      <Modal
        open={Boolean(reassignWarningTarget)}
        onClose={() => {
          setReassignWarningTarget(null);
          setReassignWarningError(null);
        }}
        title={`Atribuir Advertência — ${reassignWarningTarget?.code || ''}`}
        subtitle={reassignWarningTarget ? `${reassignWarningTarget.employeeName} · ${reassignWarningTarget.templateType}` : ''}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setReassignWarningTarget(null);
                setReassignWarningError(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              form="reassign-warning-form"
              disabled={savingWarningAssign || !warningAssigneeEmail}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {savingWarningAssign ? dict.common.saving : 'Confirmar Atribuição'}
            </button>
          </>
        }
      >
        <form id="reassign-warning-form" onSubmit={handleReassignWarning} className="space-y-4">
          {reassignWarningError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {reassignWarningError}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Instrutor / Responsável *
            </label>
            <select
              value={warningAssigneeEmail}
              onChange={(e) => setWarningAssigneeEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {instructorOptions.map((opt) => (
                <option key={opt.email} value={opt.email}>
                  {opt.name} ({opt.roleLabel} — {opt.email})
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={warningNotifyOnAssign}
              onChange={(e) => setWarningNotifyOnAssign(e.target.checked)}
              className="rounded border-slate-300 text-blue-900"
            />
            Notificar o instrutor atribuído por e-mail (Gmail)
          </label>
        </form>
      </Modal>

      {/* Delete Follow-Up Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deletingFollowUp) return;
          setDeleteTarget(null);
          setDeleteFollowUpError(null);
        }}
        title={dict.common.confirmDelete}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deletingFollowUp}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteFollowUpError(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deletingFollowUp}
              onClick={handleDeleteFollowUp}
              className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {deletingFollowUp ? dict.common.saving : dict.common.confirmDelete}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteFollowUpError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {deleteFollowUpError}
            </div>
          )}
          <p className="text-sm text-slate-600">
            {dict.assignments.deleteFollowUpConfirm}{' '}
            <strong className="text-slate-900">{deleteTarget?.title}</strong>
          </p>
        </div>
      </Modal>

      {/* Contencioso Tracking Modal (opened by clicking any Process or Warning row) */}
      <ContenciosoTrackingModal
        target={resolvedTrackingTarget}
        language={language}
        isAdmin={isAdmin}
        followUps={followUps}
        onClose={() => setTrackingTargetRef(null)}
        onReassignProcess={(proc) => setReassignTarget(proc)}
        onReassignWarning={(w) => {
          setReassignWarningError(null);
          setReassignWarningTarget(w);
          setWarningAssigneeEmail(
            (w.assignedToEmail || w.issuerEmail || normalizedUserEmail).toLowerCase()
          );
          setWarningNotifyOnAssign(true);
        }}
        onAddFollowUp={(proc) => {
          setEditingFollowUp(null);
          setFollowUpLockedProcess(proc);
          setDefaultEntryType('Acompanhamento');
          setFollowUpModalOpen(true);
        }}
        onQuickToggleFollowUpStatus={(item, nextStatus) =>
          handleQuickStatusChange(item, nextStatus)
        }
        onRemindProcess={(proc) => openReminderGmailForProcess(proc)}
        onOpenFullProcess={(processId) => {
          setTrackingTargetRef(null);
          onOpenProcess(processId);
        }}
        onOpenFullWarning={(warningId) => {
          setTrackingTargetRef(null);
          onOpenWarning(warningId);
        }}
      />

      {/* Reject Sensitive Approval Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => {
          if (processingApprovalId) return;
          setRejectTarget(null);
          setRejectError(null);
        }}
        title="Rejeitar Pedido / Acto Sensível"
        subtitle={rejectTarget ? `${rejectTarget.entityTitle} · ${rejectTarget.targetName}` : ''}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={Boolean(processingApprovalId)}
              onClick={() => setRejectTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={Boolean(processingApprovalId)}
              onClick={async () => {
                if (!rejectTarget) return;
                if (!rejectNote.trim()) {
                  setRejectError('Indique o motivo da rejeição para o administrador subordinado.');
                  return;
                }
                setProcessingApprovalId(rejectTarget.id);
                setRejectError(null);
                try {
                  await rejectSensitiveApprovalRequest({
                    approval: rejectTarget,
                    reviewerName: currentUserName || normalizedUserEmail,
                    reviewerEmail: currentUserEmail,
                    note: rejectNote.trim(),
                  });
                  onNotifyToast?.({
                    title: 'Pedido rejeitado',
                    body: 'O administrador de Nível 2 poderá rever o registo conforme a nota registada.',
                    tone: 'warning',
                  });
                  setRejectTarget(null);
                } catch (err) {
                  setRejectError(
                    reportFirestoreError(
                      err,
                      OperationType.WRITE,
                      `sensitiveApprovals/${rejectTarget.id}`
                    )
                  );
                } finally {
                  setProcessingApprovalId(null);
                }
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              Confirmar Rejeição
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {rejectError && (
            <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {rejectError}
            </div>
          )}
          <label className="block text-xs font-semibold text-slate-700">
            Motivo / Instrução de Correcção *
          </label>
          <textarea
            rows={4}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Descreva o motivo da rejeição ou as alterações necessárias..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
          />
        </div>
      </Modal>

      {/* Gmail Modal */}
      {gmailModal && (
        <GmailNotifyModal
          open={Boolean(gmailModal)}
          onClose={() => setGmailModal(null)}
          language={language}
          companyName={company.companyName}
          suggestedRecipients={gmailModal.recipients}
          defaultSubject={gmailModal.subject}
          defaultBody={gmailModal.body}
          ctaButtons={gmailModal.ctaButtons}
          titleOverride={gmailModal.titleOverride}
          subtitleOverride={gmailModal.subtitleOverride}
          onSent={gmailModal.onSent}
        />
      )}
    </div>
  );
});
