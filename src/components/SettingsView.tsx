import React, { useEffect, useMemo, useRef, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { NumericInput } from './NumericInput';
import { FloatingActionButton } from './FloatingActionButton';
import { ConfirmActionModal } from './ConfirmActionModal';
import {
  AlertCircle,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Cpu,
  DatabaseBackup,
  ExternalLink,
  FileSignature,
  Globe,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MessageSquareText,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Stamp,
  Trash2,
  Unlink,
  Upload,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  authorizeGoogleWorkspace,
  db,
  disconnectGoogleWorkspace,
  getCachedWorkspaceToken,
  OperationType,
  reportFirestoreError,
  resetPasswordByEmail,
  useGoogleWorkspaceConnection,
} from '../firebase';
import { useSignatories } from '../hooks/SignatoriesContext';
import {
  CLIENT_MENU_CATALOG,
  CLIENT_MENU_IDS,
  DEFAULT_INSTRUCTOR_MENUS,
  clampNum,
  clampStr,
  safeEmailKey,
  type AdminHierarchyLevel,
  type AppLanguage,
  type AttendanceRecord,
  type ClientMenuId,
  type CompanySettings,
  type DisciplinaryProcess,
  type DocumentSignatory,
  type Employee,
  type FinalSettlementRecord,
  type HrDocumentRecord,
  type LegislationSource,
  type MemberRole,
  type ProcessFollowUp,
  type TeamMember,
  type WarningRecord,
  type WorkspaceBackupRecord,
} from '../types';
import { buildAllDriveDocumentJobs, getRootDriveFolderName, type DriveExportFormat } from '../utils/googleDrive';
import {
  appendDriveSyncHistory,
  clearDriveArchiveLedger,
  computeDriveJobFingerprint,
  filterJobsByArchiveConfig,
  getDriveSyncHistory,
  markDriveJobsSynced,
  partitionDriveJobsBySyncStatus,
  resolveDriveArchiveConfig,
  serializeDriveArchiveConfig,
  subscribeDriveArchiveUpdates,
  writeLocalDriveArchiveConfig,
  type DriveArchiveCadenceHours,
  type DriveArchiveConfig,
  type DriveArchiveSyncMode,
  type DriveSyncHistoryItem,
} from '../utils/driveArchiveConfig';
import { I18N, LANGUAGES } from '../utils/i18n';
import { compressImageToDataUrl } from '../utils/lgtData';
import {
  parseLexinaAgentConfigJson,
  serializeLexinaAgentConfig,
  setActiveLexinaAgentConfig,
  type LexinaAgentConfig,
} from '../utils/lexinaAgentConfig';
import type { LexinaEngineConfig } from '../utils/lexinaConfig';
import {
  buildTeamInviteUrl,
  deriveTeamMemberPasswordHash,
  generateProvisionalTeamPassword,
  sanitizeAllowedMenus,
  type WorkspaceHierarchyInfo,
} from '../utils/teamAccess';
import type { ThemeConfig } from '../utils/theme';
import { AutomationSettingsPanel } from './AutomationSettingsPanel';
import { ClientEmailSettingsPanel } from './ClientEmailSettingsPanel';
import { GmailNotifyModal } from './GmailNotifyModal';
import { VerticalTabsLayout } from './VerticalTabsLayout';
import { GoogleDriveSaveModal } from './GoogleDriveSaveModal';
import { TeamMemberAccessFields } from './TeamMemberAccessFields';
import { LegislationSettingsPanel } from './LegislationSettingsPanel';
import { LexinaAgentPanel } from './LexinaAgentPanel';
import { LexinaSettingsPanel } from './LexinaSettingsPanel';
import { Modal } from './Modal';
import { SignaturePadBox } from './SignaturePadBox';
import { ThemeSettingsCard } from './ThemeSelector';
import { SortableTh, sortListBy, toggleSortState, type SortState } from './TableControls';
import { setActiveClientEmailWorkspace } from '../utils/clientEmailConfig';
import { WorkspaceBackupPanel } from './WorkspaceBackupPanel';

export type SettingsTab =
  | 'company'
  | 'identity'
  | 'email'
  | 'team'
  | 'compliance'
  | 'legislation'
  | 'security'
  | 'automation'
  | 'storage'
  | 'backups'
  | 'appearance'
  | 'lexina';

interface SettingsViewProps {
  workspaceOwnerId: string;
  currentUserId: string;
  currentUserEmail: string;
  currentUserName: string;
  isAdmin: boolean;
  hierarchy: WorkspaceHierarchyInfo;
  language: AppLanguage;
  onChangeLanguage: (next: AppLanguage) => void;
  theme: ThemeConfig;
  onChangeTheme: (next: ThemeConfig) => void;
  lexinaConfig: LexinaEngineConfig;
  onChangeLexinaConfig: (next: LexinaEngineConfig) => void;
  initialTab?: SettingsTab;
  onTabChange?: (tab: SettingsTab) => void;
  settings: CompanySettings;
  hasExistingDoc: boolean;
  teamMembers: TeamMember[];
  currentMember: TeamMember | null;
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  hrDocuments?: HrDocumentRecord[];
  employees?: Employee[];
  followUps?: ProcessFollowUp[];
  settlements?: FinalSettlementRecord[];
  attendanceRecords?: AttendanceRecord[];
  backups?: WorkspaceBackupRecord[];
  legislationSources: LegislationSource[];
  twoFactorEmailEnabled: boolean;
  onOpenDevicePermissions?: () => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}



function SettingsViewInner({
  workspaceOwnerId,
  currentUserId,
  currentUserEmail,
  currentUserName,
  isAdmin,
  hierarchy,
  language,
  onChangeLanguage,
  theme,
  onChangeTheme,
  lexinaConfig,
  onChangeLexinaConfig,
  initialTab = 'company',
  onTabChange,
  settings,
  hasExistingDoc,
  teamMembers,
  currentMember,
  warnings,
  processes,
  hrDocuments = [],
  employees = [],
  followUps = [],
  settlements = [],
  attendanceRecords = [],
  backups = [],
  legislationSources,
  twoFactorEmailEnabled,
  onOpenDevicePermissions,
  onNotifyToast,
}: SettingsViewProps) {
  const dict = I18N[language];
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [lexinaSubTab, setLexinaSubTab] = useState<'assistant' | 'agent'>('assistant');
  const [form, setForm] = useState<CompanySettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savingLexinaAvatar, setSavingLexinaAvatar] = useState(false);
  const [lexinaAvatarSaved, setLexinaAvatarSaved] = useState(false);
  const [savingLexinaAgent, setSavingLexinaAgent] = useState(false);
  const [lexinaAgentSaved, setLexinaAgentSaved] = useState(false);
  const [lexinaAgentError, setLexinaAgentError] = useState<string | null>(null);
  const [driveBackupOpen, setDriveBackupOpen] = useState(false);
  const [driveModalScope, setDriveModalScope] = useState<'pending' | 'all'>('all');
  const driveWorkspace = useGoogleWorkspaceConnection();
  const [driveConfig, setDriveConfig] = useState<DriveArchiveConfig>(() =>
    resolveDriveArchiveConfig(workspaceOwnerId, settings.driveArchiveConfigJson)
  );
  const [driveHistory, setDriveHistory] = useState<DriveSyncHistoryItem[]>(() =>
    getDriveSyncHistory(workspaceOwnerId)
  );
  const [driveLedgerVersion, setDriveLedgerVersion] = useState(0);
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [savingDriveConfig, setSavingDriveConfig] = useState(false);
  const [driveConfigSaved, setDriveConfigSaved] = useState(false);
  const [saving2fa, setSaving2fa] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  // Team table & Signatories table filters and sorting
  const [teamSearch, setTeamSearch] = useState('');
  const [teamRoleFilter, setTeamRoleFilter] = useState<'all' | MemberRole>('all');
  const [teamStatusFilter, setTeamStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [teamSort, setTeamSort] = useState<
    SortState<'name' | 'role' | 'title' | 'invite' | 'signature' | 'status'>
  >({ key: 'name', dir: 'asc' });

  const [sigSearch, setSigSearch] = useState('');
  const [sigStatusFilter, setSigStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sigSort, setSigSort] = useState<
    SortState<'name' | 'role' | 'signature' | 'isDefault' | 'status'>
  >({ key: 'name', dir: 'asc' });

  const handleToggle2FA = async () => {
    if (!currentUserId || !currentUserEmail) return;
    setSaving2fa(true);
    setSecurityError(null);
    setSecurityMessage(null);
    const nextVal = !twoFactorEmailEnabled;
    try {
      await setDoc(
        doc(db, 'userSecurity', currentUserId),
        {
          ownerId: currentUserId,
          email: currentUserEmail.trim().toLowerCase(),
          twoFactorEmailEnabled: nextVal,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      const msg = nextVal
        ? 'Autenticação de 2 factores via e-mail activada. No próximo acesso será solicitado um código de 6 dígitos.'
        : 'Autenticação de 2 factores via e-mail desactivada.';
      setSecurityMessage(msg);
      onNotifyToast?.({
        title: nextVal ? 'Verificação em 2 factores activada' : 'Verificação em 2 factores desactivada',
        body: msg,
        tone: 'success',
      });
    } catch (err) {
      const errMsg = reportFirestoreError(err, OperationType.WRITE, `userSecurity/${currentUserId}`);
      setSecurityError(errMsg);
      onNotifyToast?.({ title: 'Erro de segurança', body: errMsg, tone: 'critical' });
    } finally {
      setSaving2fa(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!currentUserEmail) return;
    setSendingReset(true);
    setSecurityError(null);
    setSecurityMessage(null);
    try {
      await resetPasswordByEmail(currentUserEmail);
      const msg = `Link de redefinição de palavra-passe enviado para ${currentUserEmail}.`;
      setSecurityMessage(msg);
      onNotifyToast?.({ title: 'Link de redefinição enviado', body: msg, tone: 'success' });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Não foi possível enviar o e-mail de redefinição.';
      setSecurityError(errMsg);
      onNotifyToast?.({ title: 'Erro ao enviar link', body: errMsg, tone: 'critical' });
    } finally {
      setSendingReset(false);
    }
  };

  const tabCopy = useMemo(() => {
    if (language === 'en') {
      return {
        company: 'Company',
        identity: 'Brand & Signatures',
        email: 'Email & Sender',
        team: 'Team & Investigators',
        compliance: 'LGT Deadlines',
        legislation: 'Legislation',
        security: 'Security & 2FA',
        automation: 'Automation',
        storage: 'Archive & Drive',
        backups: 'Backups & Hybrid',
        appearance: 'Appearance & Language',
        lexina: 'Lexxina',
        lexinaSubAssistant: 'Assistant & Engine',
        lexinaSubAgent: 'Lexxina Agent (LGT)',
        numberingSubheading: 'Automatic Document Numbering',
        deadlinesSubheading: 'Statutory Deadlines (Conforme Legislação Laboral Vigente)',
      };
    }
    if (language === 'fr') {
      return {
        company: 'Entreprise',
        identity: 'Identité & Signatures',
        email: 'E-mail & Expéditeur',
        team: 'Équipe & Instructeurs',
        compliance: 'Délais & Codes',
        legislation: 'Législation',
        security: 'Sécurité & 2FA',
        automation: 'Automatisation',
        storage: 'Archives & Drive',
        backups: 'Sauvegardes & Hybride',
        appearance: 'Apparence & Langue',
        lexina: 'Lexxina',
        lexinaSubAssistant: 'Assistant & Moteur',
        lexinaSubAgent: 'Lexxina Agent (LGT)',
        numberingSubheading: 'Numérotation Automatique des Documents',
        deadlinesSubheading: 'Délais Légaux (Conforme Legislação Laboral Vigente)',
      };
    }
    if (language === 'es') {
      return {
        company: 'Empresa',
        identity: 'Identidad y Firmas',
        email: 'Correo y Remitente',
        team: 'Equipo e Instructores',
        compliance: 'Plazos y Códigos',
        legislation: 'Legislación',
        security: 'Seguridad y 2FA',
        automation: 'Automatización',
        storage: 'Archivo y Drive',
        backups: 'Copias e Híbrido',
        appearance: 'Apariencia e Idioma',
        lexina: 'Lexxina',
        lexinaSubAssistant: 'Asistente y Motor',
        lexinaSubAgent: 'Lexxina Agent (LGT)',
        numberingSubheading: 'Numeración Automática de Documentos',
        deadlinesSubheading: 'Plazos Legales (Conforme Legislação Laboral Vigente)',
      };
    }
    return {
      company: 'Empresa',
      identity: 'Identidade & Assinaturas',
      email: 'E-mail & Remetente',
      team: 'Equipa & Instrutores',
      compliance: 'Prazos & Numeração',
      legislation: 'Legislação',
      security: 'Segurança (2FA)',
      automation: 'Automação',
      storage: 'Arquivo & Drive',
      backups: 'Backups & Híbrido',
      appearance: 'Aparência & Idioma',
      lexina: 'Lexxina',
      lexinaSubAssistant: 'Assistente & Identidade',
      lexinaSubAgent: 'Lexxina Agent (LGT)',
      numberingSubheading: 'Numeração Automática de Documentos',
      deadlinesSubheading: 'Prazos Legais Obrigatórios (Conforme Legislação Laboral Vigente)',
    };
  }, [language]);

  // Compute Google Drive job index lazily only when the Archive & Drive tab or modal is active
  const allDriveJobs = useMemo(() => {
    if (activeTab !== 'storage' && !driveBackupOpen) return [];
    return buildAllDriveDocumentJobs({
      company: settings,
      teamMembers,
      warnings,
      processes,
      hrDocuments,
    });
  }, [activeTab, driveBackupOpen, settings, teamMembers, warnings, processes, hrDocuments]);

  const scopedDriveJobs = useMemo(
    () => filterJobsByArchiveConfig(allDriveJobs, driveConfig),
    [allDriveJobs, driveConfig]
  );

  const drivePartition = useMemo(() => {
    void driveLedgerVersion;
    return partitionDriveJobsBySyncStatus(workspaceOwnerId, scopedDriveJobs, driveConfig.format);
  }, [workspaceOwnerId, scopedDriveJobs, driveConfig.format, driveLedgerVersion]);

  const driveModalJobs = useMemo(() => {
    if (driveModalScope === 'pending') {
      return drivePartition.pending;
    }
    return scopedDriveJobs.length > 0 ? scopedDriveJobs : allDriveJobs;
  }, [driveModalScope, drivePartition.pending, scopedDriveJobs, allDriveJobs]);

  const warningDocsReady = useMemo(() => {
    if (activeTab !== 'storage' && !driveBackupOpen) return 0;
    return warnings.filter((w) => (w.generatedContent || '').trim().length > 0).length;
  }, [activeTab, driveBackupOpen, warnings]);

  const hrDocsReady = useMemo(() => {
    if (activeTab !== 'storage' && !driveBackupOpen) return 0;
    return hrDocuments.filter((d) => (d.content || '').trim().length > 0).length;
  }, [activeTab, driveBackupOpen, hrDocuments]);

  const pdDocsReady = Math.max(0, allDriveJobs.length - warningDocsReady - hrDocsReady);

  const driveCardCopy = useMemo(() => {
    if (language === 'en') {
      return {
        title: 'Google Drive Document Archive',
        subtitle:
          'Save all generated Written Warnings and Disciplinary Process documents organized by folders into your registered Google account Drive.',
        accountLabel: 'Registered Google account',
        folderLabel: 'Destination folder',
        totalDocs: 'Ready documents',
        warningsLabel: 'Warnings',
        pdDocsLabel: 'Process files',
        actionBtn: 'Save All to Google Drive',
      };
    }
    if (language === 'fr') {
      return {
        title: 'Archive de Documents sur Google Drive',
        subtitle:
          'Enregistrez tous les Avertissements Écrits et documents de Procédures Disciplinaires organisés par dossiers dans le Google Drive de votre compte inscrit.',
        accountLabel: 'Compte Google inscrit',
        folderLabel: 'Dossier de destination',
        totalDocs: 'Documents prêts',
        warningsLabel: 'Avertissements',
        pdDocsLabel: 'Actes disciplinaires',
        actionBtn: 'Tout Enregistrer sur Google Drive',
      };
    }
    if (language === 'es') {
      return {
        title: 'Archivo de Documentos en Google Drive',
        subtitle:
          'Guarde todas las Advertencias Escritas y documentos de Procesos Disciplinarios organizados por carpetas en el Google Drive de su correo registrado.',
        accountLabel: 'Cuenta Google registrada',
        folderLabel: 'Carpeta de destino',
        totalDocs: 'Documentos listos',
        warningsLabel: 'Advertencias',
        pdDocsLabel: 'Actas de procesos',
        actionBtn: 'Guardar Todos en Google Drive',
      };
    }
    return {
      title: 'Arquivo de Documentos no Google Drive',
      subtitle:
        'Grave todas as Advertências Escritas e todos os documentos dos Processos Disciplinares, organizados por pastas, no Google Drive do email de cadastro.',
      accountLabel: 'Email de cadastro (Google Drive)',
      folderLabel: 'Pasta de destino',
      totalDocs: 'Documentos prontos',
      warningsLabel: 'Advertências',
      pdDocsLabel: 'Peças de processos',
      actionBtn: 'Gravar Todos no Google Drive',
    };
  }, [language]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSelectTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  // Personal Signature State (for current logged-in user — Admin or Instructor)
  const [myName, setMyName] = useState(currentMember?.name || currentUserName);
  const [myTitle, setMyTitle] = useState(
    currentMember?.title || (isAdmin ? 'Administrador / Instrutor' : 'Instrutor de Processos')
  );
  const [mySignature, setMySignature] = useState(currentMember?.signatureDataUrl || '');
  const [savingMySig, setSavingMySig] = useState(false);
  const [mySigSaved, setMySigSaved] = useState(false);
  const [mySigError, setMySigError] = useState<string | null>(null);

  // Team Member Modal State (Admin only)
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [memberForm, setMemberForm] = useState({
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
  const [savingMember, setSavingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [inviteTarget, setInviteTarget] = useState<TeamMember | null>(null);
  const [inviteProvisionalPassword, setInviteProvisionalPassword] = useState<string | undefined>(undefined);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<TeamMember | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);
  const [deleteMemberError, setDeleteMemberError] = useState<string | null>(null);

  // Reusable Document Signatories (from SignatoriesContext)
  const {
    signatories: documentSignatories,
    saveSignatory,
    deleteSignatory,
  } = useSignatories();
  const [signatoryModalOpen, setSignatoryModalOpen] = useState(false);
  const [editingSignatory, setEditingSignatory] = useState<DocumentSignatory | null>(null);
  const [signatoryForm, setSignatoryForm] = useState({
    name: '',
    role: '',
    department: '',
    signatureDataUrl: '',
    isDefault: false,
    active: true,
  });
  const [savingSignatory, setSavingSignatory] = useState(false);
  const [signatoryError, setSignatoryError] = useState<string | null>(null);
  const [deleteSignatoryTarget, setDeleteSignatoryTarget] = useState<DocumentSignatory | null>(null);
  const [deletingSignatory, setDeletingSignatory] = useState(false);
  const [deleteSignatoryError, setDeleteSignatoryError] = useState<string | null>(null);
  const [confirmClearBrandAsset, setConfirmClearBrandAsset] = useState<'logo' | 'stamp' | null>(null);

  const openAddSignatoryModal = () => {
    setEditingSignatory(null);
    setSignatoryError(null);
    setSignatoryForm({
      name: '',
      role: '',
      department: '',
      signatureDataUrl: '',
      isDefault: false,
      active: true,
    });
    setSignatoryModalOpen(true);
  };

  const openEditSignatoryModal = (sig: DocumentSignatory) => {
    setEditingSignatory(sig);
    setSignatoryError(null);
    setSignatoryForm({
      name: sig.name,
      role: sig.role,
      department: sig.department || '',
      signatureDataUrl: sig.signatureDataUrl || '',
      isDefault: Boolean(sig.isDefault),
      active: sig.active !== false,
    });
    setSignatoryModalOpen(true);
  };

  const handleSaveSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signatoryForm.name.trim() || !signatoryForm.role.trim()) {
      setSignatoryError('Indique o nome completo e o cargo/função do signatário.');
      return;
    }
    setSavingSignatory(true);
    setSignatoryError(null);
    try {
      await saveSignatory({
        id: editingSignatory?.id,
        name: signatoryForm.name,
        role: signatoryForm.role,
        department: signatoryForm.department,
        signatureDataUrl: signatoryForm.signatureDataUrl,
        isDefault: signatoryForm.isDefault,
        active: signatoryForm.active,
      });
      setSignatoryModalOpen(false);
      onNotifyToast?.({
        title: editingSignatory ? 'Signatário actualizado' : 'Signatário guardado',
        body: `${signatoryForm.name.trim()} foi registado com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      setSignatoryError(
        err instanceof Error ? err.message : 'Não foi possível guardar o signatário.'
      );
    } finally {
      setSavingSignatory(false);
    }
  };

  const handleConfirmDeleteSignatory = async () => {
    if (!deleteSignatoryTarget) return;
    setDeletingSignatory(true);
    setDeleteSignatoryError(null);
    try {
      const removedName = deleteSignatoryTarget.name;
      await deleteSignatory(deleteSignatoryTarget.id);
      setDeleteSignatoryTarget(null);
      onNotifyToast?.({
        title: 'Signatário removido',
        body: `${removedName} foi removido da lista de signatários.`,
        tone: 'success',
      });
    } catch (err) {
      setDeleteSignatoryError(
        err instanceof Error ? err.message : 'Não foi possível remover o signatário.'
      );
    } finally {
      setDeletingSignatory(false);
    }
  };

  useEffect(() => {
    setDriveConfig(resolveDriveArchiveConfig(workspaceOwnerId, settings.driveArchiveConfigJson));
  }, [workspaceOwnerId, settings.driveArchiveConfigJson]);

  useEffect(() => {
    setDriveHistory(getDriveSyncHistory(workspaceOwnerId));
    setDriveLedgerVersion((v) => v + 1);
    return subscribeDriveArchiveUpdates(workspaceOwnerId, () => {
      setDriveHistory(getDriveSyncHistory(workspaceOwnerId));
      setDriveLedgerVersion((v) => v + 1);
    });
  }, [workspaceOwnerId]);

  const hydratedKeyRef = useRef<string>('');
  useEffect(() => {
    const syncKey = `${workspaceOwnerId}:${hasExistingDoc ? 'loaded' : 'default'}`;
    if (hydratedKeyRef.current !== syncKey) {
      hydratedKeyRef.current = syncKey;
      setForm(settings);
    } else {
      // Preserve unsaved user edits while keeping auto-incremented counters, Lexina avatar, agent directives & email config fresh
      setForm((prev) => ({
        ...prev,
        nextWarningNumber: settings.nextWarningNumber,
        nextPdNumber: settings.nextPdNumber,
        lexinaAvatarDataUrl: settings.lexinaAvatarDataUrl,
        lexinaAgentConfigJson: settings.lexinaAgentConfigJson,
        emailSenderConfigJson: settings.emailSenderConfigJson,
        driveArchiveConfigJson: settings.driveArchiveConfigJson,
        backupConfigJson: settings.backupConfigJson,
      }));
    }
  }, [settings, workspaceOwnerId, hasExistingDoc]);

  useEffect(() => {
    setMyName(currentMember?.name || currentUserName);
    setMyTitle(
      currentMember?.title || (isAdmin ? 'Administrador / Instrutor' : 'Instrutor de Processos')
    );
    setMySignature(currentMember?.signatureDataUrl || '');
  }, [currentMember, currentUserName, isAdmin]);

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'logoDataUrl' | 'stampDataUrl',
    maxW: number,
    maxH: number
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, maxW, maxH);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Erro ao processar imagem.');
    }
  };

  const handleSaveMySignature = async () => {
    if (!currentUserEmail) return;
    setSavingMySig(true);
    setMySigSaved(false);
    setMySigError(null);
    const normalizedEmail = currentUserEmail.trim().toLowerCase();
    const memberId = currentMember?.id || `${workspaceOwnerId}__${safeEmailKey(normalizedEmail)}`;
    const ref = doc(db, 'teamMembers', memberId);

    try {
      if (currentMember) {
        const updatePayload: Record<string, unknown> = {
          name: clampStr(myName || currentUserName, 120),
          title: clampStr(myTitle, 120),
          signatureDataUrl: clampStr(mySignature, 150000),
          updatedAt: serverTimestamp(),
        };
        if (!isAdmin && currentMember.inviteStatus && currentMember.inviteStatus !== 'Aceite') {
          updatePayload.inviteStatus = 'Aceite';
          updatePayload.inviteAcceptedAt = new Date().toISOString();
        }
        await updateDoc(ref, updatePayload);
      } else if (isAdmin) {
        await setDoc(ref, {
          ownerId: workspaceOwnerId,
          name: clampStr(myName || currentUserName, 120),
          email: normalizedEmail,
          role: 'admin',
          title: clampStr(myTitle || 'Administrador / Instrutor', 120),
          department: 'Direção / Compliance',
          signatureDataUrl: clampStr(mySignature, 150000),
          active: true,
          inviteStatus: 'Aceite',
          inviteSentAt: '',
          inviteAcceptedAt: new Date().toISOString(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        setMySigError(
          'O seu perfil de instrutor ainda não está sincronizado nesta organização. Contacte o Administrador.'
        );
        return;
      }
      setMySigSaved(true);
      window.setTimeout(() => setMySigSaved(false), 3000);
      onNotifyToast?.({
        title: 'Assinatura guardada',
        body: 'A sua assinatura pessoal foi actualizada com sucesso.',
        tone: 'success',
      });
    } catch (err) {
      setMySigError(reportFirestoreError(err, OperationType.WRITE, `teamMembers/${memberId}`));
    } finally {
      setSavingMySig(false);
    }
  };

  const openAddMemberModal = () => {
    setEditingMember(null);
    setMemberError(null);
    setMemberForm({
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
    setMemberModalOpen(true);
  };

  const openEditMemberModal = (m: TeamMember) => {
    setEditingMember(m);
    setMemberError(null);
    const existingMenus = sanitizeAllowedMenus(m.allowedMenus);
    setMemberForm({
      name: m.name,
      email: m.email,
      role: m.role,
      adminLevel: m.adminLevel === 'superior' ? 'superior' : 'nivel_2',
      title: m.title,
      department: m.department,
      signatureDataUrl: m.signatureDataUrl,
      active: m.active,
      allowedMenus: existingMenus.length > 0 ? existingMenus : [...CLIENT_MENU_IDS],
      provisionalPassword: '',
      requirePasswordChange: Boolean(m.mustChangePasswordOnFirstLogin),
      clearExistingPassword: false,
      sendInviteNow: false,
    });
    setMemberModalOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailNorm = memberForm.email.trim().toLowerCase();
    if (!memberForm.name.trim() || !emailNorm.includes('@')) {
      setMemberError('Indique o nome completo e um endereço de e-mail válido.');
      return;
    }

    const safeMenus = sanitizeAllowedMenus(memberForm.allowedMenus);
    if (safeMenus.length === 0) {
      setMemberError('Seleccione pelo menos 1 menu de acesso para o membro.');
      return;
    }

    const provPass = memberForm.provisionalPassword.trim();
    if (provPass && provPass.length < 6) {
      setMemberError('A senha provisória deve ter pelo menos 6 caracteres.');
      return;
    }

    setSavingMember(true);
    setMemberError(null);
    const memberId = editingMember?.id || `${workspaceOwnerId}__${safeEmailKey(emailNorm)}`;
    const existingMatch =
      editingMember || teamMembers.find((m) => m.id === memberId) || null;
    const ref = doc(db, 'teamMembers', memberId);

    try {
      const nowIso = new Date().toISOString();
      const provHash = provPass
        ? await deriveTeamMemberPasswordHash(workspaceOwnerId, emailNorm, provPass)
        : '';

      const resolvedAdminLevel: AdminHierarchyLevel =
        memberForm.role === 'admin'
          ? hierarchy.isOwner
            ? memberForm.adminLevel
            : existingMatch?.adminLevel === 'superior'
            ? 'superior'
            : 'nivel_2'
          : 'nivel_2';

      if (existingMatch) {
        const updatePayload: Record<string, unknown> = {
          name: clampStr(memberForm.name, 120),
          role: memberForm.role,
          adminLevel: resolvedAdminLevel,
          title: clampStr(memberForm.title, 120),
          department: clampStr(memberForm.department, 100),
          signatureDataUrl: clampStr(memberForm.signatureDataUrl, 150000),
          active: Boolean(memberForm.active),
          allowedMenus: safeMenus,
          updatedAt: serverTimestamp(),
        };

        if (provPass) {
          updatePayload.provisionalPasswordHash = provHash;
          updatePayload.mustChangePasswordOnFirstLogin = Boolean(memberForm.requirePasswordChange);
          updatePayload.provisionalPasswordSetAt = nowIso;
        } else if (memberForm.clearExistingPassword) {
          updatePayload.provisionalPasswordHash = '';
          updatePayload.mustChangePasswordOnFirstLogin = false;
          updatePayload.provisionalPasswordSetAt = '';
        } else if (existingMatch.provisionalPasswordHash) {
          updatePayload.mustChangePasswordOnFirstLogin = Boolean(memberForm.requirePasswordChange);
        }

        await updateDoc(ref, updatePayload);
        if (
          memberForm.sendInviteNow &&
          emailNorm !== currentUserEmail.toLowerCase()
        ) {
          setInviteProvisionalPassword(provPass || undefined);
          setInviteTarget({
            ...existingMatch,
            name: clampStr(memberForm.name, 120),
            role: memberForm.role,
            adminLevel: resolvedAdminLevel,
            title: clampStr(memberForm.title, 120),
            department: clampStr(memberForm.department, 100),
            active: Boolean(memberForm.active),
            allowedMenus: safeMenus,
          });
        }
      } else {
        const createdDoc = {
          ownerId: workspaceOwnerId,
          name: clampStr(memberForm.name, 120),
          email: clampStr(emailNorm, 120),
          role: memberForm.role,
          adminLevel: resolvedAdminLevel,
          title: clampStr(memberForm.title, 120),
          department: clampStr(memberForm.department, 100),
          signatureDataUrl: clampStr(memberForm.signatureDataUrl, 150000),
          active: Boolean(memberForm.active),
          allowedMenus: safeMenus,
          provisionalPasswordHash: provHash,
          mustChangePasswordOnFirstLogin: Boolean(provPass && memberForm.requirePasswordChange),
          provisionalPasswordSetAt: provPass ? nowIso : '',
          passwordChangedAt: '',
          inviteStatus: 'Pendente' as const,
          inviteSentAt: '',
          inviteAcceptedAt: '',
        };
        await setDoc(ref, {
          ...createdDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (memberForm.sendInviteNow && emailNorm !== currentUserEmail.toLowerCase()) {
          setInviteProvisionalPassword(provPass || undefined);
          setInviteTarget({ ...createdDoc, id: memberId });
        }
      }
      setMemberModalOpen(false);
      onNotifyToast?.({
        title: existingMatch ? 'Membro da equipa actualizado' : 'Membro adicionado à equipa',
        body: `${memberForm.name.trim()} (${emailNorm}) foi guardado com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      setMemberError(reportFirestoreError(err, OperationType.WRITE, `teamMembers/${memberId}`));
    } finally {
      setSavingMember(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!deleteMemberTarget) return;
    setDeletingMember(true);
    setDeleteMemberError(null);
    try {
      const removedName = deleteMemberTarget.name;
      await deleteDoc(doc(db, 'teamMembers', deleteMemberTarget.id));
      setDeleteMemberTarget(null);
      onNotifyToast?.({
        title: 'Membro removido',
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

  const buildCompanyPayload = (source: CompanySettings) => ({
    ownerId: workspaceOwnerId,
    companyName: clampStr(source.companyName || 'Minha Organização, Lda.', 160),
    nif: clampStr(source.nif, 40),
    address: clampStr(source.address, 300),
    city: clampStr(source.city, 100),
    phone: clampStr(source.phone, 40),
    email: clampStr(source.email, 120),
    website: clampStr(source.website, 160),
    legalRepresentative: clampStr(source.legalRepresentative, 120),
    legalRepresentativeRole: clampStr(source.legalRepresentativeRole, 120),
    instructorDefault: clampStr(source.instructorDefault, 120),
    logoDataUrl: clampStr(source.logoDataUrl, 150000),
    signatureDataUrl: clampStr(source.signatureDataUrl, 150000),
    stampDataUrl: clampStr(source.stampDataUrl, 150000),
    stampText: clampStr(source.stampText, 120),
    lexinaAvatarDataUrl: clampStr(source.lexinaAvatarDataUrl || '', 150000),
    lexinaAgentConfigJson: clampStr(source.lexinaAgentConfigJson || '', 24000),
    emailSenderConfigJson: clampStr(source.emailSenderConfigJson || '', 4000),
    warningPrefix: clampStr(source.warningPrefix || 'ADV', 20),
    pdPrefix: clampStr(source.pdPrefix || 'PD', 20),
    nextWarningNumber: clampNum(source.nextWarningNumber, 1, 999999, 1),
    nextPdNumber: clampNum(source.nextPdNumber, 1, 999999, 1),
    convocationMinDays: clampNum(source.convocationMinDays, 1, 60, 3),
    decisionMaxDays: clampNum(source.decisionMaxDays, 1, 180, 30),
    prescriptionDays: clampNum(source.prescriptionDays, 1, 180, 22),
    ...(source.companySize &&
    ['grande', 'media', 'pequena', 'micro'].includes(source.companySize)
      ? { companySize: source.companySize }
      : {}),
    foundingDate: clampStr(source.foundingDate || '', 20),
  });

  const activeLexinaAgentConfig = useMemo(
    () => parseLexinaAgentConfigJson(form.lexinaAgentConfigJson),
    [form.lexinaAgentConfigJson]
  );

  const handleSaveLexinaAgentConfig = async (nextConfig: LexinaAgentConfig) => {
    if (!isAdmin) return;
    setSavingLexinaAgent(true);
    setLexinaAgentSaved(false);
    setLexinaAgentError(null);
    const serialized = serializeLexinaAgentConfig(nextConfig);
    setActiveLexinaAgentConfig(nextConfig);
    const nextForm = { ...form, lexinaAgentConfigJson: serialized };
    setForm(nextForm);

    const ref = doc(db, 'companySettings', workspaceOwnerId);
    try {
      if (hasExistingDoc) {
        await updateDoc(ref, {
          lexinaAgentConfigJson: serialized,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...buildCompanyPayload(nextForm),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setLexinaAgentSaved(true);
      window.setTimeout(() => setLexinaAgentSaved(false), 3000);
      onNotifyToast?.({
        title: 'Directrizes da Lexxina guardadas',
        body: 'As configurações do assistente foram actualizadas com sucesso.',
        tone: 'success',
      });
    } catch (err) {
      setLexinaAgentError(
        reportFirestoreError(
          err,
          hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
          `companySettings/${workspaceOwnerId}`
        )
      );
    } finally {
      setSavingLexinaAgent(false);
    }
  };

  const handleSaveLexinaAvatar = async (dataUrl: string) => {
    if (!isAdmin) return;
    setSavingLexinaAvatar(true);
    setLexinaAvatarSaved(false);
    const cleaned = clampStr(dataUrl, 150000);
    const nextForm = { ...form, lexinaAvatarDataUrl: cleaned };
    setForm(nextForm);

    const ref = doc(db, 'companySettings', workspaceOwnerId);
    try {
      if (hasExistingDoc) {
        await updateDoc(ref, {
          lexinaAvatarDataUrl: cleaned,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...buildCompanyPayload(nextForm),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setLexinaAvatarSaved(true);
      window.setTimeout(() => setLexinaAvatarSaved(false), 3000);
      onNotifyToast?.({
        title: 'Avatar da Lexxina guardado',
        body: 'A imagem do assistente foi actualizada com sucesso.',
        tone: 'success',
      });
    } catch (err) {
      const msg = reportFirestoreError(
        err,
        hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
        `companySettings/${workspaceOwnerId}`
      );
      setUploadError(msg);
      onNotifyToast?.({ title: 'Erro ao guardar avatar', body: msg, tone: 'critical' });
    } finally {
      setSavingLexinaAvatar(false);
    }
  };

  const handleSaveEmailSenderConfig = async (nextJson: string) => {
    if (!isAdmin) return;
    const cleaned = clampStr(nextJson, 4000);
    setActiveClientEmailWorkspace({ workspaceOwnerId, configJson: cleaned });
    const nextForm = { ...form, emailSenderConfigJson: cleaned };
    setForm(nextForm);

    const ref = doc(db, 'companySettings', workspaceOwnerId);
    try {
      if (hasExistingDoc) {
        await updateDoc(ref, {
          emailSenderConfigJson: cleaned,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...buildCompanyPayload(nextForm),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      const msg = reportFirestoreError(
        err,
        hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
        `companySettings/${workspaceOwnerId}`
      );
      throw new Error(msg);
    }
  };

  const handleSaveDriveArchiveConfig = async (nextConfig: DriveArchiveConfig) => {
    if (!isAdmin) return;
    setSavingDriveConfig(true);
    setDriveConfigSaved(false);
    const stamped: DriveArchiveConfig = {
      ...nextConfig,
      updatedAtIso: new Date().toISOString(),
    };
    setDriveConfig(stamped);
    writeLocalDriveArchiveConfig(workspaceOwnerId, stamped);
    const serialized = clampStr(serializeDriveArchiveConfig(stamped), 4000);
    const nextForm = { ...form, driveArchiveConfigJson: serialized };
    setForm(nextForm);

    if (!hierarchy.isSuperiorAdmin) {
      setSavingDriveConfig(false);
      setDriveConfigSaved(true);
      window.setTimeout(() => setDriveConfigSaved(false), 3000);
      onNotifyToast?.({
        title: 'Preferências guardadas neste dispositivo',
        body: 'As regras globais da empresa são sincronizadas na nuvem pelo Administrador Superior (Nível 1).',
        tone: 'info',
      });
      return;
    }

    const ref = doc(db, 'companySettings', workspaceOwnerId);
    try {
      if (hasExistingDoc) {
        await updateDoc(ref, {
          driveArchiveConfigJson: serialized,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...buildCompanyPayload(nextForm),
          driveArchiveConfigJson: serialized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setDriveConfigSaved(true);
      window.setTimeout(() => setDriveConfigSaved(false), 3000);
      onNotifyToast?.({
        title: 'Gestão do Google Drive guardada',
        body: stamped.autoArchiveEnabled
          ? `Arquivo automático activo (${stamped.syncMode === 'on_issue' ? 'ao emitir' : `a cada ${stamped.cadenceHours}h`}).`
          : 'Arquivo automático desactivado; apenas envio manual.',
        tone: 'success',
      });
    } catch (err) {
      const msg = reportFirestoreError(
        err,
        hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
        `companySettings/${workspaceOwnerId}`
      );
      setUploadError(msg);
      onNotifyToast?.({ title: 'Erro ao guardar gestão Drive', body: msg, tone: 'critical' });
    } finally {
      setSavingDriveConfig(false);
    }
  };

  const handleSaveBackupConfigJson = async (serializedJson: string) => {
    if (!hierarchy.isSuperiorAdmin) return;
    const cleaned = clampStr(serializedJson, 4000);
    const nextForm = { ...form, backupConfigJson: cleaned };
    setForm(nextForm);
    const ref = doc(db, 'companySettings', workspaceOwnerId);
    if (hasExistingDoc) {
      await updateDoc(ref, {
        backupConfigJson: cleaned,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...buildCompanyPayload(nextForm),
        backupConfigJson: cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setSavedNotice(false);
    setUploadError(null);

    const payload = buildCompanyPayload(form);

    const ref = doc(db, 'companySettings', workspaceOwnerId);
    try {
      if (hasExistingDoc) {
        const { ownerId: _ignoredOwner, ...mutablePayload } = payload;
        void _ignoredOwner;
        await updateDoc(ref, { ...mutablePayload, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      void import('../utils/workerPortalService').then(
        async ({ syncCompanyBrandingToWorkerPortal, syncCompanyFoundingEphemeris }) => {
          await Promise.allSettled([
            syncCompanyBrandingToWorkerPortal({
              ownerId: workspaceOwnerId,
              vitrinaKey: settings.workerVitrinaKey,
              company: { ...settings, ...payload },
            }),
            syncCompanyFoundingEphemeris({
              ownerId: workspaceOwnerId,
              companyName: payload.companyName || settings.companyName,
              foundingDate: payload.foundingDate || '',
              actorName: currentUserName,
              actorEmail: currentUserEmail,
            }),
          ]);
        }
      );
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
      onNotifyToast?.({
        title: 'Definições guardadas',
        body: payload.foundingDate
          ? 'Os dados da organização e a efeméride de aniversário da empresa foram actualizados.'
          : 'Os dados e parâmetros da organização foram guardados com sucesso.',
        tone: 'success',
      });
    } catch (err) {
      const errMsg = reportFirestoreError(
        err,
        hasExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
        `companySettings/${workspaceOwnerId}`
      );
      setUploadError(errMsg);
      onNotifyToast?.({ title: 'Erro ao guardar definições', body: errMsg, tone: 'critical' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            {dict.settings.title}
          </h1>
          {dict.settings.subtitle && (
            <p className="text-sm text-slate-500 mt-1">{dict.settings.subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {onOpenDevicePermissions && (
            <button
              type="button"
              onClick={onOpenDevicePermissions}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-blue-900" />
              {language === 'en'
                ? 'Device Permissions'
                : language === 'fr'
                  ? 'Autorisations de l’appareil'
                  : language === 'es'
                    ? 'Permisos del dispositivo'
                    : 'Permissões do Dispositivo'}
            </button>
          )}
          {isAdmin &&
            (activeTab === 'company' || activeTab === 'identity' || activeTab === 'compliance') && (
              <>
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <Check className="w-4 h-4" />
                    {dict.settings.saved}
                  </span>
                )}
                <button
                  type="submit"
                  form="company-settings-form"
                  disabled={saving}
                  className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? dict.common.saving : dict.settings.saveSettings}
                </button>
              </>
            )}
        </div>
      </div>

      {/* Vertical Settings Sub-Navigation */}
      <VerticalTabsLayout
        ariaLabel="Separadores de definições"
        activeTabId={activeTab}
        onSelectTab={(id) => handleSelectTab(id as SettingsTab)}
        tabs={[
          { id: 'company', label: tabCopy.company, icon: Building2 },
          { id: 'identity', label: tabCopy.identity, icon: Stamp },
          { id: 'email', label: tabCopy.email, icon: Mail },
          { id: 'team', label: tabCopy.team, icon: Users },
          { id: 'compliance', label: tabCopy.compliance, icon: ShieldCheck },
          { id: 'legislation', label: tabCopy.legislation, icon: BookOpen },
          { id: 'security', label: tabCopy.security, icon: Lock },
          { id: 'automation', label: tabCopy.automation, icon: Zap },
          { id: 'storage', label: tabCopy.storage, icon: HardDrive },
          { id: 'backups', label: tabCopy.backups, icon: DatabaseBackup },
          { id: 'appearance', label: tabCopy.appearance, icon: Palette },
          { id: 'lexina', label: tabCopy.lexina, icon: MessageSquareText },
        ]}
      >

      {uploadError && (
        <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
          {uploadError}
        </div>
      )}

      {/* TAB: Email & Sender Channel (Gmail OAuth + Encrypted Custom SMTP) */}
      {activeTab === 'email' && (
        <ClientEmailSettingsPanel
          workspaceOwnerId={workspaceOwnerId}
          isAdmin={isAdmin}
          companyName={form.companyName || settings.companyName || ''}
          companyEmail={form.email || settings.email || ''}
          currentUserEmail={currentUserEmail}
          configJson={form.emailSenderConfigJson}
          onSaveConfigJson={handleSaveEmailSenderConfig}
          onNotifyToast={onNotifyToast}
        />
      )}

      {/* TAB: Legislation Library */}
      {activeTab === 'legislation' && (
        <LegislationSettingsPanel
          workspaceOwnerId={workspaceOwnerId}
          currentUserName={currentUserName}
          currentUserEmail={currentUserEmail}
          isAdmin={isAdmin}
          canPermanentlyDelete={hierarchy.canPermanentlyDelete}
          sources={legislationSources}
        />
      )}

      {/* TAB: Security & 2FA via Email */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-2.5 pb-4 border-b border-slate-100">
              <Lock className="w-5 h-5 text-blue-900 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Segurança da Conta & Autenticação de 2 Factores (2FA)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Proteja o acesso à sua conta com código de verificação de 6 dígitos enviado por
                  e-mail.
                </p>
              </div>
            </div>

            {securityError && (
              <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{securityError}</span>
              </div>
            )}
            {securityMessage && (
              <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{securityMessage}</span>
              </div>
            )}

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-900 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900">
                    Autenticação de 2 Factores (Código via E-mail)
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                      twoFactorEmailEnabled
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {twoFactorEmailEnabled ? 'Activada' : 'Desactivada'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Destino do código: <span className="font-mono font-medium">{currentUserEmail}</span>
                </p>
              </div>

              <button
                type="button"
                disabled={saving2fa}
                onClick={() => void handleToggle2FA()}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors shrink-0 disabled:opacity-50 ${
                  twoFactorEmailEnabled
                    ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                    : 'bg-blue-900 text-white hover:bg-blue-800'
                }`}
              >
                {saving2fa && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {twoFactorEmailEnabled ? 'Desactivar 2FA' : 'Activar 2FA via E-mail'}
              </button>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-slate-700 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900">
                    Redefinir Palavra-passe
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Receba um link de recuperação no seu e-mail para alterar a palavra-passe.
                </p>
              </div>

              <button
                type="button"
                disabled={sendingReset}
                onClick={() => void handleSendPasswordReset()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0 disabled:opacity-50"
              >
                {sendingReset && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Enviar Link de Redefinição
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB: Automation (Document Generation Engines & Rules) */}
      {activeTab === 'automation' && <AutomationSettingsPanel language={language} />}

      {/* TAB: Unified Lexina (Assistant + Lexina Agent LGT) */}
      {activeTab === 'lexina' && (
        <div className="space-y-5">
          <div className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => setLexinaSubTab('assistant')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                lexinaSubTab === 'assistant'
                  ? 'bg-white text-blue-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              {tabCopy.lexinaSubAssistant}
            </button>
            <button
              type="button"
              onClick={() => setLexinaSubTab('agent')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                lexinaSubTab === 'agent'
                  ? 'bg-white text-blue-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              {tabCopy.lexinaSubAgent}
            </button>
          </div>

          {lexinaSubTab === 'assistant' ? (
            <LexinaSettingsPanel
              language={language}
              isAdmin={isAdmin}
              config={lexinaConfig}
              onChange={onChangeLexinaConfig}
              lexinaAvatarUrl={form.lexinaAvatarDataUrl || ''}
              savingAvatar={savingLexinaAvatar}
              avatarSaved={lexinaAvatarSaved}
              onSaveLexinaAvatar={handleSaveLexinaAvatar}
            />
          ) : (
            <LexinaAgentPanel
              isAdmin={isAdmin}
              initialConfig={activeLexinaAgentConfig}
              legislationSources={legislationSources}
              saving={savingLexinaAgent}
              saved={lexinaAgentSaved}
              saveError={lexinaAgentError}
              onSaveConfig={handleSaveLexinaAgentConfig}
            />
          )}
        </div>
      )}

      {/* TAB 4: Appearance & Language */}
      {activeTab === 'appearance' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
              <Globe className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {language === 'en'
                    ? 'Platform Language'
                    : language === 'fr'
                      ? 'Langue de la Plateforme'
                      : language === 'es'
                        ? 'Idioma de la Plataforma'
                        : 'Idioma da Plataforma'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === 'en'
                    ? 'Choose the interface and legal document display language.'
                    : language === 'fr'
                      ? 'Choisissez la langue de l’interface et des documents.'
                      : language === 'es'
                        ? 'Seleccione el idioma de la interfaz y de los documentos.'
                        : 'Seleccione o idioma da interface e da norma ortográfica dos documentos.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {LANGUAGES.map((lang) => {
                const active = lang.code === language;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onChangeLanguage(lang.code)}
                    aria-pressed={active}
                    className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-300 text-blue-950'
                        : 'bg-slate-50/50 border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{lang.label}</p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">{lang.short}</p>
                    </div>
                    {active && (
                      <span className="w-6 h-6 rounded-full bg-blue-900 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <ThemeSettingsCard language={language} theme={theme} onChange={onChangeTheme} />
        </div>
      )}

      {/* TAB: Team & Disciplinary Investigators ONLY */}
      {activeTab === 'team' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <Users className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {dict.settings.teamSection}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{dict.settings.teamSubtitle}</p>
            </div>
          </div>
        </div>

        {isAdmin && (
          <FloatingActionButton
            label={dict.settings.addInstructor}
            shortLabel="Membro"
            onClick={openAddMemberModal}
            environment="hr"
          />
        )}

        {teamMembers.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">{dict.settings.noInstructors}</p>
        ) : (() => {
          const tq = teamSearch.trim().toLowerCase();
          const filteredTeam = sortListBy(
            teamMembers.filter((m) => {
              if (teamRoleFilter !== 'all' && m.role !== teamRoleFilter) return false;
              if (teamStatusFilter === 'active' && !m.active) return false;
              if (teamStatusFilter === 'inactive' && m.active) return false;
              if (!tq) return true;
              return (
                m.name.toLowerCase().includes(tq) ||
                m.email.toLowerCase().includes(tq) ||
                (m.title || '').toLowerCase().includes(tq) ||
                (m.department || '').toLowerCase().includes(tq)
              );
            }),
            teamSort,
            (m, key) => {
              const isSelf = m.email.toLowerCase() === currentUserEmail.toLowerCase();
              const inv = isSelf ? 'Aceite' : m.inviteStatus || 'Pendente';
              switch (key) {
                case 'name':
                  return m.name;
                case 'role':
                  return m.role;
                case 'title':
                  return `${m.title || ''} ${m.department || ''}`;
                case 'invite':
                  return inv;
                case 'signature':
                  return m.signatureDataUrl ? 1 : 0;
                case 'status':
                  return m.active ? 1 : 0;
              }
            }
          );
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={teamSearch}
                    onChange={(e) => setTeamSearch(e.target.value)}
                    placeholder="Pesquisar membro, e-mail ou cargo..."
                    className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                  />
                </div>
                <select
                  value={teamRoleFilter}
                  onChange={(e) => setTeamRoleFilter(e.target.value as 'all' | MemberRole)}
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="all">Todos os perfis</option>
                  <option value="admin">{dict.common.adminRole}</option>
                  <option value="instrutor">{dict.common.instructorRole}</option>
                  <option value="membro">{dict.common.teamMemberRole}</option>
                </select>
                <select
                  value={teamStatusFilter}
                  onChange={(e) =>
                    setTeamStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                  }
                  className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="all">Todos os estados</option>
                  <option value="active">Activos</option>
                  <option value="inactive">Inactivos</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <SortableTh
                        label={dict.common.byInstructor}
                        sortKey="name"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 pr-4"
                      />
                      <SortableTh
                        label={dict.settings.lblMemberRole}
                        sortKey="role"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-4"
                      />
                      <SortableTh
                        label={dict.settings.lblMemberTitle}
                        sortKey="title"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-4"
                      />
                      <SortableTh
                        label="Convite"
                        sortKey="invite"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k))}
                        className="py-2.5 px-4"
                      />
                      <SortableTh
                        label={dict.settings.lblMemberSignature}
                        sortKey="signature"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-2.5 px-4"
                      />
                      <SortableTh
                        label={dict.common.status}
                        sortKey="status"
                        activeKey={teamSort.key}
                        direction={teamSort.dir}
                        onSort={(k) => setTeamSort((prev) => toggleSortState(prev, k, 'desc'))}
                        className="py-2.5 px-4"
                      />
                      {isAdmin && <th className="py-2.5 pl-4 text-right">{dict.common.actions}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeam.map((m) => {
                  const isSelf = m.email.toLowerCase() === currentUserEmail.toLowerCase();
                  const inv = isSelf ? 'Aceite' : m.inviteStatus || 'Pendente';
                  return (
                    <tr key={m.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">{m.name}</p>
                        <p className="text-xs font-mono text-slate-500">{m.email}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {m.role === 'admin' ? (
                          <div className="space-y-0.5">
                            <span>{dict.common.adminRole}</span>
                            <p
                              className={`text-[10px] font-semibold ${
                                m.adminLevel === 'superior' ? 'text-blue-900' : 'text-amber-700'
                              }`}
                            >
                              {m.adminLevel === 'superior'
                                ? 'Nível 1 (Superior)'
                                : 'Nível 2 (Subordinado)'}
                            </p>
                          </div>
                        ) : m.role === 'membro' ? (
                          dict.common.teamMemberRole
                        ) : (
                          dict.common.instructorRole
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p>{m.title || '—'}</p>
                        <p className="text-slate-400">{m.department || '—'}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {Array.isArray(m.allowedMenus) &&
                          m.allowedMenus.length > 0 &&
                          m.allowedMenus.length < CLIENT_MENU_IDS.length
                            ? `${m.allowedMenus.length}/${CLIENT_MENU_IDS.length} menus`
                            : 'Todos os menus'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            inv === 'Aceite'
                              ? 'text-emerald-700 font-medium'
                              : inv === 'Enviado'
                              ? 'text-blue-900 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {inv === 'Aceite'
                            ? 'Ativo'
                            : inv === 'Enviado'
                            ? 'Enviado'
                            : 'Por Convidar'}
                        </span>
                        {m.mustChangePasswordOnFirstLogin && m.provisionalPasswordHash && (
                          <p className="text-[11px] text-amber-700 flex items-center gap-1 mt-0.5">
                            <KeyRound className="w-3 h-3 shrink-0" />
                            Senha provisória
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {m.signatureDataUrl ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <UserCheck className="w-3.5 h-3.5" />
                            {dict.settings.hasSignatureLabel}
                          </span>
                        ) : (
                          <span className="text-slate-400">{dict.settings.noSignatureLabel}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={m.active ? 'text-emerald-700' : 'text-slate-400'}>
                          {m.active ? dict.settings.activeLabel : dict.settings.inactiveLabel}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-3 pl-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!isSelf && m.active && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInviteProvisionalPassword(undefined);
                                  setInviteTarget(m);
                                }}
                                title="Enviar convite por e-mail"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 rounded-md"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Convidar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditMemberModal(m)}
                              title={dict.common.edit}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {!isSelf &&
                              hierarchy.canPermanentlyDelete &&
                              !(m.adminLevel === 'superior' && !hierarchy.isOwner) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteMemberError(null);
                                  setDeleteMemberTarget(m);
                                }}
                                title={dict.common.delete}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
            </div>
          );
        })()}
      </section>
        </div>
      )}

      {/* Unified CompanySettings Form covering strictly separated tabs: company, identity (institutional), compliance */}
      {(activeTab === 'company' || activeTab === 'identity' || activeTab === 'compliance') && (
        <form id="company-settings-form" onSubmit={handleSaveCompany} className="space-y-6">
          {activeTab === 'company' && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-900" />
              <h2 className="text-base font-semibold text-slate-900">
                {dict.settings.companySection}
              </h2>
            </div>
            {!isAdmin && (
              <span className="text-xs text-slate-400">{dict.settings.adminOnlyNotice}</span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblCompanyName} *
              </label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblNif}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.nif}
                onChange={(e) => setForm({ ...form, nif: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblAddress}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblCity}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblPhone}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblEmail}
              </label>
              <input
                type="email"
                disabled={!isAdmin}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblWebsite}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblLegalRep}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.legalRepresentative}
                onChange={(e) => setForm({ ...form, legalRepresentative: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblLegalRepRole}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.legalRepresentativeRole}
                onChange={(e) => setForm({ ...form, legalRepresentativeRole: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblDefaultInstructor}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.instructorDefault}
                onChange={(e) => setForm({ ...form, instructorDefault: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data de Constituição da Empresa
              </label>
              <input
                type="date"
                disabled={!isAdmin}
                value={form.foundingDate || ''}
                onChange={(e) => setForm({ ...form, foundingDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                {form.foundingDate && /^\d{4}-\d{2}-\d{2}$/.test(form.foundingDate)
                  ? `Activa a efeméride e os parabéns automáticos de aniversário da empresa (${form.foundingDate.slice(8, 10)}/${form.foundingDate.slice(5, 7)}).`
                  : 'Usada nas Efemérides e no envio automático de parabéns a toda a equipa no aniversário da empresa.'}
              </p>
            </div>
          </div>
            </section>
          )}

          {/* TAB: Document Identity & Signatures (Institutional Branding Assets) */}
          {activeTab === 'identity' && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Stamp className="w-4 h-4 text-blue-900" />
                  <h2 className="text-base font-semibold text-slate-900">
                    {dict.settings.identitySection}
                  </h2>
                </div>
                {!isAdmin && (
                  <span className="text-xs text-slate-400">{dict.settings.adminOnlyNotice}</span>
                )}
              </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Logo */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                  {dict.settings.lblLogo}
                </span>
                {isAdmin && form.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearBrandAsset('logo')}
                    className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> {dict.common.delete}
                  </button>
                )}
              </div>
              <div className="h-32 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-center p-4">
                {form.logoDataUrl ? (
                  <img
                    src={form.logoDataUrl}
                    alt={dict.settings.lblLogo}
                    referrerPolicy="no-referrer"
                    className="max-h-24 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400 text-center">PNG / JPG</span>
                )}
              </div>
              {isAdmin && (
                <label className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {dict.settings.uploadImage}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e, 'logoDataUrl', 360, 160)}
                  />
                </label>
              )}
            </div>

            {/* Institutional Signature */}
            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <FileSignature className="w-3.5 h-3.5 text-slate-400" />
                {dict.settings.lblCorpSignature}
              </span>
              {isAdmin ? (
                <SignaturePadBox
                  value={form.signatureDataUrl}
                  onChange={(url) => setForm((prev) => ({ ...prev, signatureDataUrl: url }))}
                  placeholder={dict.settings.drawHere}
                  uploadLabel={dict.settings.uploadImage}
                  clearLabel={dict.settings.clearSignature}
                />
              ) : (
                <div className="h-32 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-center p-4">
                  {form.signatureDataUrl ? (
                    <img
                      src={form.signatureDataUrl}
                      alt={dict.settings.lblCorpSignature}
                      referrerPolicy="no-referrer"
                      className="max-h-24 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">
                      {dict.settings.noSignatureLabel}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Official Stamp */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Stamp className="w-3.5 h-3.5 text-slate-400" />
                  {dict.settings.lblStamp}
                </span>
                {isAdmin && form.stampDataUrl && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearBrandAsset('stamp')}
                    className="text-xs text-red-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> {dict.settings.clearSignature}
                  </button>
                )}
              </div>
              <div className="h-32 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-center p-4">
                {form.stampDataUrl ? (
                  <img
                    src={form.stampDataUrl}
                    alt={dict.settings.lblStamp}
                    referrerPolicy="no-referrer"
                    className="max-h-24 max-w-full object-contain"
                  />
                ) : (
                  <div className="w-40 border-2 border-blue-900/75 rounded-md px-2.5 py-2 text-center text-blue-900/85 -rotate-2">
                    <p className="text-[9px] font-bold uppercase truncate">
                      {form.companyName || 'EMPRESA'}
                    </p>
                    <div className="my-1 border-t border-blue-900/40" />
                    <p className="text-[8px] font-mono">NIF: {form.nif || '—'}</p>
                    <p className="text-[8px] font-semibold truncate mt-0.5">
                      {form.stampText || 'RECURSOS HUMANOS'}
                    </p>
                  </div>
                )}
              </div>
              {isAdmin && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={form.stampText}
                    onChange={(e) => setForm({ ...form, stampText: e.target.value })}
                    placeholder={dict.settings.lblStampText}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {dict.settings.uploadImage}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, 'stampDataUrl', 240, 240)}
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
            </section>
          )}

          {activeTab === 'compliance' && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-900" />
                  <h2 className="text-base font-semibold text-slate-900">
                    {dict.settings.complianceSection}
                  </h2>
                </div>
                {!isAdmin && (
                  <span className="text-xs text-slate-400">{dict.settings.adminOnlyNotice}</span>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {tabCopy.numberingSubheading}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblWarningPrefix}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.warningPrefix}
                onChange={(e) => setForm({ ...form, warningPrefix: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblNextWarning}
              </label>
              <NumericInput
                min={1}
                max={999999}
                allowDecimals={false}
                disabled={!isAdmin}
                value={form.nextWarningNumber}
                onValueChange={(next) =>
                  setForm({ ...form, nextWarningNumber: Math.max(1, Math.floor(next)) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblPdPrefix}
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.pdPrefix}
                onChange={(e) => setForm({ ...form, pdPrefix: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblNextPd}
              </label>
              <NumericInput
                min={1}
                max={999999}
                allowDecimals={false}
                disabled={!isAdmin}
                value={form.nextPdNumber}
                onValueChange={(next) =>
                  setForm({ ...form, nextPdNumber: Math.max(1, Math.floor(next)) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {tabCopy.deadlinesSubheading}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblPrescriptionDays}
              </label>
              <NumericInput
                min={1}
                max={180}
                allowDecimals={false}
                disabled={!isAdmin}
                value={form.prescriptionDays}
                onValueChange={(next) =>
                  setForm({ ...form, prescriptionDays: Math.max(1, Math.min(180, Math.floor(next))) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
              <p className="text-[11px] text-slate-400 mt-1">Conforme Legislação Laboral Vigente: 22</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblConvocationMinDays}
              </label>
              <NumericInput
                min={1}
                max={60}
                allowDecimals={false}
                disabled={!isAdmin}
                value={form.convocationMinDays}
                onValueChange={(next) =>
                  setForm({ ...form, convocationMinDays: Math.max(1, Math.min(60, Math.floor(next))) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
              <p className="text-[11px] text-slate-400 mt-1">Conforme Legislação Laboral Vigente: 3</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblDecisionMaxDays}
              </label>
              <NumericInput
                min={1}
                max={180}
                allowDecimals={false}
                disabled={!isAdmin}
                value={form.decisionMaxDays}
                onValueChange={(next) =>
                  setForm({ ...form, decisionMaxDays: Math.max(1, Math.min(180, Math.floor(next))) })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
              <p className="text-[11px] text-slate-400 mt-1">Conforme Legislação Laboral Vigente: 30</p>
            </div>
                </div>
              </div>
            </section>
          )}
        </form>
      )}

      {/* Personal Instructor / User Digital Signature grouped cleanly inside Brand & Signatures tab */}
      {activeTab === 'identity' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              <FileSignature className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {dict.settings.mySignatureSection}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{dict.settings.mySignatureSubtitle}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 sm:shrink-0">
              {mySigSaved && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check className="w-4 h-4" />
                  {dict.settings.mySignatureSaved}
                </span>
              )}
              <button
                type="button"
                disabled={savingMySig}
                onClick={handleSaveMySignature}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {savingMySig ? dict.common.saving : dict.settings.saveMySignature}
              </button>
            </div>
          </div>

          {mySigError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mySigError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.settings.lblMyName}
                </label>
                <input
                  type="text"
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {dict.settings.lblMyTitle}
                </label>
                <input
                  type="text"
                  value={myTitle}
                  onChange={(e) => setMyTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
              </div>
              <p className="text-xs text-slate-400 font-mono">{currentUserEmail}</p>
            </div>
            <div className="lg:col-span-7">
              <SignaturePadBox
                value={mySignature}
                onChange={setMySignature}
                placeholder={dict.settings.drawHere}
                uploadLabel={dict.settings.uploadImage}
                clearLabel={dict.settings.clearSignature}
              />
            </div>
          </div>
        </section>
      )}

      {/* Reusable Document Signatories Manager inside Brand & Signatures tab */}
      {activeTab === 'identity' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Signatários de Documentos
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registe directores, chefes de departamento, procuradores ou co-signatários para
                  seleccionar ou acrescentar rapidamente em qualquer documento emitido (PDF, Word e
                  impressão A4).
                </p>
              </div>
            </div>
          </div>

          <FloatingActionButton
            label="Adicionar Signatário"
            shortLabel="Signatário"
            onClick={openAddSignatoryModal}
            environment="hr"
          />

          {documentSignatories.length === 0 ? (
            <div className="py-6 px-4 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50 space-y-2">
              <p className="text-xs text-slate-600">
                Ainda não existem signatários adicionais registados.
              </p>
              <p className="text-[11px] text-slate-500">
                Adicione aqui representantes ou co-signatários da empresa para reutilizar em
                declarações, contratos, advertências, processos disciplinares e fechos de contas.
              </p>
            </div>
          ) : (() => {
            const sq = sigSearch.trim().toLowerCase();
            const filteredSigs = sortListBy(
              documentSignatories.filter((sig) => {
                const isAct = sig.active !== false;
                if (sigStatusFilter === 'active' && !isAct) return false;
                if (sigStatusFilter === 'inactive' && isAct) return false;
                if (!sq) return true;
                return (
                  sig.name.toLowerCase().includes(sq) ||
                  sig.role.toLowerCase().includes(sq) ||
                  (sig.department || '').toLowerCase().includes(sq)
                );
              }),
              sigSort,
              (sig, key) => {
                switch (key) {
                  case 'name':
                    return sig.name;
                  case 'role':
                    return sig.role;
                  case 'signature':
                    return sig.signatureDataUrl ? 1 : 0;
                  case 'isDefault':
                    return sig.isDefault ? 1 : 0;
                  case 'status':
                    return sig.active !== false ? 1 : 0;
                }
              }
            );
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={sigSearch}
                      onChange={(e) => setSigSearch(e.target.value)}
                      placeholder="Pesquisar signatário, cargo ou departamento..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
                    />
                  </div>
                  <select
                    value={sigStatusFilter}
                    onChange={(e) =>
                      setSigStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                    }
                    className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="all">Todos os estados</option>
                    <option value="active">Activos</option>
                    <option value="inactive">Inactivos</option>
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <SortableTh
                          label="Signatário"
                          sortKey="name"
                          activeKey={sigSort.key}
                          direction={sigSort.dir}
                          onSort={(k) => setSigSort((prev) => toggleSortState(prev, k))}
                          className="py-2.5 pr-4"
                        />
                        <SortableTh
                          label="Cargo / Função"
                          sortKey="role"
                          activeKey={sigSort.key}
                          direction={sigSort.dir}
                          onSort={(k) => setSigSort((prev) => toggleSortState(prev, k))}
                          className="py-2.5 px-4"
                        />
                        <SortableTh
                          label="Assinatura Digital"
                          sortKey="signature"
                          activeKey={sigSort.key}
                          direction={sigSort.dir}
                          onSort={(k) => setSigSort((prev) => toggleSortState(prev, k, 'desc'))}
                          className="py-2.5 px-4"
                        />
                        <SortableTh
                          label="Predefinido"
                          sortKey="isDefault"
                          activeKey={sigSort.key}
                          direction={sigSort.dir}
                          onSort={(k) => setSigSort((prev) => toggleSortState(prev, k, 'desc'))}
                          className="py-2.5 px-4"
                        />
                        <SortableTh
                          label="Estado"
                          sortKey="status"
                          activeKey={sigSort.key}
                          direction={sigSort.dir}
                          onSort={(k) => setSigSort((prev) => toggleSortState(prev, k, 'desc'))}
                          className="py-2.5 px-4"
                        />
                        <th className="py-2.5 pl-4 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSigs.map((sig) => (
                    <tr key={sig.id}>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">{sig.name}</p>
                        {sig.department && (
                          <p className="text-xs text-slate-400">{sig.department}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{sig.role}</td>
                      <td className="py-3 px-4 text-xs">
                        {sig.signatureDataUrl ? (
                          <div className="inline-flex items-center gap-2">
                            <img
                              src={sig.signatureDataUrl}
                              alt={sig.name}
                              referrerPolicy="no-referrer"
                              className="h-7 max-w-[90px] object-contain border border-slate-200 rounded bg-white px-1"
                            />
                            <span className="text-emerald-700 font-medium">Digitalizada</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">Linha manual</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {sig.isDefault ? (
                          <span className="text-blue-900 font-semibold">Automático</span>
                        ) : (
                          <span className="text-slate-400">Opcional</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={sig.active !== false ? 'text-emerald-700' : 'text-slate-400'}>
                          {sig.active !== false
                            ? dict.settings.activeLabel
                            : dict.settings.inactiveLabel}
                        </span>
                      </td>
                      <td className="py-3 pl-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditSignatoryModal(sig)}
                            title={dict.common.edit}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {hierarchy.canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteSignatoryError(null);
                                setDeleteSignatoryTarget(sig);
                              }}
                              title={dict.common.delete}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* TAB: Archive & Google Drive ONLY */}
      {activeTab === 'storage' && (
        <div className="space-y-5">
          {/* Header & Manual Actions */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-start gap-2.5">
                <HardDrive className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {driveCardCopy.title}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{driveCardCopy.subtitle}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={drivePartition.pending.length === 0}
                  onClick={() => {
                    setDriveModalScope('pending');
                    setDriveBackupOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Arquivar Pendentes ({drivePartition.pending.length})
                </button>
                <button
                  type="button"
                  disabled={scopedDriveJobs.length === 0}
                  onClick={() => {
                    setDriveModalScope('all');
                    setDriveBackupOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {driveCardCopy.actionBtn}
                </button>
              </div>
            </div>

            {/* Google Workspace OAuth Status Bar */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Estado da Ligação Google Drive
                  </span>
                  {driveWorkspace.connected ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md">
                      <CheckCircle2 className="w-3 h-3" />
                      {getCachedWorkspaceToken() ? 'Activa e Pronta' : 'Ligada (Sessão Persistente)'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-md">
                      Não autorizada
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 truncate">
                  Conta:{' '}
                  <span className="font-mono font-medium text-slate-900">
                    {driveWorkspace.email || currentUserEmail || '—'}
                  </span>{' '}
                  · Pasta:{' '}
                  <span className="font-medium text-slate-800">
                    {getRootDriveFolderName(form.companyName || settings.companyName)}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                {driveWorkspace.connected && getCachedWorkspaceToken() ? (
                  <button
                    type="button"
                    onClick={() => disconnectGoogleWorkspace()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    Desconectar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={driveConnecting}
                    onClick={async () => {
                      setDriveConnecting(true);
                      try {
                        await authorizeGoogleWorkspace(driveWorkspace.email || currentUserEmail);
                      } catch (err) {
                        onNotifyToast?.({
                          title: 'Autorização Google Drive',
                          body:
                            err instanceof Error
                              ? err.message
                              : 'Não foi possível ligar ao Google Drive.',
                          tone: 'warning',
                        });
                      } finally {
                        setDriveConnecting(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shadow-xs disabled:opacity-50"
                  >
                    {driveConnecting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5 text-emerald-700" />
                    )}
                    {driveWorkspace.connected ? 'Renovar Sessão Drive' : 'Ligar Google Drive'}
                  </button>
                )}
              </div>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-2 border-t border-slate-100">
              <div>
                <p className="text-[11px] text-slate-500">Total Elegíveis</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {scopedDriveJobs.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Pendentes</p>
                <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">
                  {drivePartition.pending.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Já Arquivados</p>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                  {drivePartition.synced.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">{driveCardCopy.warningsLabel}</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {warningDocsReady}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">{driveCardCopy.pdDocsLabel}</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {pdDocsReady}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Docs Oficiais RH</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {hrDocsReady}
                </p>
              </div>
            </div>

            {drivePartition.synced.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => clearDriveArchiveLedger(workspaceOwnerId)}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 underline"
                >
                  Repor índice local de sincronização
                </button>
              </div>
            )}
          </section>

          {/* Automatic Archive Policy Configuration */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Gestão Automática de Arquivo no Google Drive
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure a sincronização automática sem repetição (por assinatura de conteúdo) para novos documentos emitidos.
                  </p>
                </div>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  {driveConfigSaved && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="w-3.5 h-3.5" />
                      Guardado
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={savingDriveConfig}
                    onClick={() => void handleSaveDriveArchiveConfig(driveConfig)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    {savingDriveConfig ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Guardar Configuração Drive
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={driveConfig.autoArchiveEnabled}
                  onChange={(e) =>
                    setDriveConfig((prev) => ({
                      ...prev,
                      autoArchiveEnabled: e.target.checked,
                    }))
                  }
                  className="mt-0.5 rounded border-slate-300 text-emerald-700"
                />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Activar Arquivo Automático
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    Envia automaticamente documentos pendentes enquanto a sessão Google estiver ligada.
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Modo de Execução Automática
                </label>
                <select
                  disabled={!isAdmin || !driveConfig.autoArchiveEnabled}
                  value={driveConfig.syncMode}
                  onChange={(e) =>
                    setDriveConfig((prev) => ({
                      ...prev,
                      syncMode: e.target.value as DriveArchiveSyncMode,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="on_issue">Imediato ao emitir ou alterar</option>
                  <option value="periodic">Agendado por intervalo</option>
                </select>
                {driveConfig.syncMode === 'periodic' && (
                  <select
                    disabled={!isAdmin || !driveConfig.autoArchiveEnabled}
                    value={driveConfig.cadenceHours}
                    onChange={(e) =>
                      setDriveConfig((prev) => ({
                        ...prev,
                        cadenceHours: Number(e.target.value) as DriveArchiveCadenceHours,
                      }))
                    }
                    className="w-full mt-2 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value={1}>A cada 1 hora</option>
                    <option value={6}>A cada 6 horas</option>
                    <option value={12}>A cada 12 horas</option>
                    <option value={24}>A cada 24 horas</option>
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Formato de Exportação no Drive
                </label>
                <select
                  disabled={!isAdmin}
                  value={driveConfig.format}
                  onChange={(e) =>
                    setDriveConfig((prev) => ({
                      ...prev,
                      format: e.target.value as DriveExportFormat,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="pdf">PDF (.pdf)</option>
                  <option value="docx">Word (.docx)</option>
                  <option value="both">PDF + Word (Ambos)</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                Âmbito de Documentos a Arquivar
              </p>
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={driveConfig.includeWarnings}
                    onChange={(e) =>
                      setDriveConfig((prev) => ({ ...prev, includeWarnings: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-900"
                  />
                  Advertências Escritas
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={driveConfig.includeProcesses}
                    onChange={(e) =>
                      setDriveConfig((prev) => ({ ...prev, includeProcesses: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-900"
                  />
                  Peças de Processos Disciplinares
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={driveConfig.includeHrDocuments}
                    onChange={(e) =>
                      setDriveConfig((prev) => ({ ...prev, includeHrDocuments: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-blue-900"
                  />
                  Documentos Oficiais de RH
                </label>
              </div>
            </div>
          </section>

          {/* Recent Sync History */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Registo de Sincronizações Google Drive ({driveHistory.length})
              </h3>
            </div>
            {driveHistory.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                Ainda não foram registados envios para o Google Drive neste navegador.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {driveHistory.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            item.mode === 'auto'
                              ? 'bg-blue-50 text-blue-900 border-blue-200'
                              : 'bg-slate-100 text-slate-800 border-slate-200'
                          }`}
                        >
                          {item.mode === 'auto' ? 'Automático' : 'Manual'}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {new Date(item.timestampIso).toLocaleString('pt-AO', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                        <span className="text-emerald-700 font-medium">
                          {item.uploadedCount} enviado(s)
                        </span>
                        {item.failedCount > 0 && (
                          <span className="text-rose-700 font-medium">
                            {item.failedCount} falha(s)
                          </span>
                        )}
                      </div>
                      {item.note && <p className="text-[11px] text-slate-500 truncate">{item.note}</p>}
                    </div>
                    {item.folderLink && (
                      <a
                        href={item.folderLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Abrir Pasta
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: Automatic 6-Hour Workspace Backups */}
      {activeTab === 'backups' && (
        <WorkspaceBackupPanel
          workspaceOwnerId={workspaceOwnerId}
          actorName={currentUserName || currentUserEmail}
          actorEmail={currentUserEmail}
          canPermanentlyDelete={hierarchy.canPermanentlyDelete}
          isSuperiorAdmin={hierarchy.isSuperiorAdmin}
          backups={backups}
          company={settings}
          teamMembers={teamMembers}
          employees={employees}
          warnings={warnings}
          processes={processes}
          followUps={followUps}
          hrDocuments={hrDocuments}
          settlements={settlements}
          attendanceRecords={attendanceRecords}
          onSaveBackupConfigJson={handleSaveBackupConfigJson}
          onNotifyToast={onNotifyToast}
        />
      )}
      </VerticalTabsLayout>

      {/* Modal: Add / Edit Team Member & Instructor Signature */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title={
          editingMember
            ? `${dict.settings.memberModalEdit} — ${editingMember.name}`
            : dict.settings.memberModalAdd
        }
        subtitle={dict.settings.teamSubtitle}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setMemberModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              form="team-member-form"
              disabled={savingMember}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {savingMember ? dict.common.saving : dict.common.save}
            </button>
          </>
        }
      >
        <form id="team-member-form" onSubmit={handleSaveMember} className="space-y-4">
          {memberError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{memberError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberName}
              </label>
              <input
                type="text"
                required
                value={memberForm.name}
                onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberEmail}
              </label>
              <input
                type="email"
                required
                disabled={Boolean(editingMember)}
                value={memberForm.email}
                onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                placeholder="email@gmail.com"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberRole}
              </label>
              <select
                value={memberForm.role}
                onChange={(e) => {
                  const nextRole = e.target.value as MemberRole;
                  setMemberForm((prev) => ({
                    ...prev,
                    role: nextRole,
                    allowedMenus:
                      !editingMember && nextRole === 'admin'
                        ? [...CLIENT_MENU_IDS]
                        : prev.allowedMenus,
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="instrutor">{dict.common.instructorRole}</option>
                <option value="admin">{dict.common.adminRole}</option>
                <option value="membro">{dict.common.teamMemberRole}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberTitle}
              </label>
              <input
                type="text"
                value={memberForm.title}
                onChange={(e) => setMemberForm({ ...memberForm, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.settings.lblMemberDept}
              </label>
              <input
                type="text"
                value={memberForm.department}
                onChange={(e) => setMemberForm({ ...memberForm, department: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {memberForm.role === 'admin' && (
              <div className="sm:col-span-2 p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1.5">
                <label className="block text-xs font-semibold text-blue-950">
                  Nível Hierárquico de Administrador
                </label>
                <select
                  value={memberForm.adminLevel}
                  disabled={!hierarchy.isOwner}
                  onChange={(e) =>
                    setMemberForm({
                      ...memberForm,
                      adminLevel: e.target.value as AdminHierarchyLevel,
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-medium border border-blue-200 rounded-lg bg-white disabled:bg-slate-100"
                >
                  <option value="nivel_2">
                    Admin Nível 2 — Subordinado (sem eliminação permanente; actos sensíveis exigem aprovação superior)
                  </option>
                  {(hierarchy.isOwner || editingMember?.adminLevel === 'superior') && (
                    <option value="superior">
                      Admin Superior — Nível 1 (aprova actos do Nível 2 e pode eliminar permanentemente)
                    </option>
                  )}
                </select>
                {!hierarchy.isOwner && (
                  <p className="text-[11px] text-slate-600">
                    Apenas o proprietário principal da organização pode promover administradores a Superior Hierárquico (Nível 1).
                  </p>
                )}
              </div>
            )}
          </div>

          <TeamMemberAccessFields
            allowedMenus={memberForm.allowedMenus}
            onChangeAllowedMenus={(next) =>
              setMemberForm((prev) => ({ ...prev, allowedMenus: next }))
            }
            provisionalPassword={memberForm.provisionalPassword}
            onChangeProvisionalPassword={(next) =>
              setMemberForm((prev) => ({ ...prev, provisionalPassword: next }))
            }
            requirePasswordChange={memberForm.requirePasswordChange}
            onChangeRequirePasswordChange={(next) =>
              setMemberForm((prev) => ({ ...prev, requirePasswordChange: next }))
            }
            clearExistingPassword={memberForm.clearExistingPassword}
            onChangeClearExistingPassword={(next) =>
              setMemberForm((prev) => ({ ...prev, clearExistingPassword: next }))
            }
            isEditing={Boolean(editingMember)}
            hasExistingProvisionalHash={Boolean(editingMember?.provisionalPasswordHash)}
            existingMustChangePassword={Boolean(editingMember?.mustChangePasswordOnFirstLogin)}
            existingProvisionalSetAt={editingMember?.provisionalPasswordSetAt}
            existingPasswordChangedAt={editingMember?.passwordChangedAt}
          />

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={memberForm.active}
              onChange={(e) => setMemberForm({ ...memberForm, active: e.target.checked })}
              className="rounded border-slate-300 text-blue-900"
            />
            {dict.settings.lblMemberActive}
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={memberForm.sendInviteNow}
              onChange={(e) =>
                setMemberForm({ ...memberForm, sendInviteNow: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-900"
            />
            {editingMember
              ? 'Enviar e-mail actualizado com credenciais / convite após guardar'
              : 'Enviar convite de acesso à app por e-mail após guardar'}
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {dict.settings.lblMemberSignature}
            </label>
            <SignaturePadBox
              value={memberForm.signatureDataUrl}
              onChange={(url) => setMemberForm((prev) => ({ ...prev, signatureDataUrl: url }))}
              placeholder={dict.settings.drawHere}
              uploadLabel={dict.settings.uploadImage}
              clearLabel={dict.settings.clearSignature}
            />
          </div>
        </form>
      </Modal>

      {inviteTarget && (() => {
        const safeInviteMenus = sanitizeAllowedMenus(inviteTarget.allowedMenus);
        const inviteMenuLabels = (
          safeInviteMenus.length > 0
            ? CLIENT_MENU_CATALOG.filter((m) => safeInviteMenus.includes(m.id))
            : CLIENT_MENU_CATALOG
        ).map((m) => m.label);
        const provBlock = inviteProvisionalPassword
          ? `\n**Senha Provisória (1.º Login):** \`${inviteProvisionalPassword}\`\n_Por segurança, deverá validar esta senha provisória e definir a sua senha pessoal no primeiro acesso._\n`
          : '';
        return (
          <GmailNotifyModal
            open={Boolean(inviteTarget)}
            onClose={() => {
              setInviteTarget(null);
              setInviteProvisionalPassword(undefined);
            }}
            language={language}
            companyName={settings.companyName}
            titleOverride={`Convidar ${inviteTarget.name} para a Lexylabora`}
            subtitleOverride="O membro receberá um e-mail com botão direto para aceder à equipa."
            suggestedRecipients={[
              {
                label: `${inviteTarget.name} (${
                  inviteTarget.role === 'admin'
                    ? dict.common.adminRole
                    : inviteTarget.role === 'membro'
                    ? dict.common.teamMemberRole
                    : dict.common.instructorRole
                })`,
                email: inviteTarget.email,
                defaultChecked: true,
              },
            ]}
            defaultSubject={`[Convite Lexylabora] Acesso à Equipa — ${settings.companyName}`}
            defaultBody={`Exmo(a). Sr(a). **${inviteTarget.name}**,\n\nFoi convidado(a) por **${currentUserName}** para integrar a equipa como **${
              inviteTarget.role === 'admin'
                ? dict.common.adminRole
                : inviteTarget.role === 'membro'
                ? dict.common.teamMemberRole
                : 'Instrutor de Processos Disciplinares'
            }** da organização **${settings.companyName}** na plataforma **Lexylabora**.\n\n**Conta / E-mail autorizado:** ${inviteTarget.email}\n**Menus com acesso autorizado (${inviteMenuLabels.length}):** ${inviteMenuLabels.join(', ')}${provBlock}\nClique no botão abaixo e inicie sessão com a sua conta indicada acima para aceder aos menus autorizados.`}
            ctaButtons={[
              {
                label: 'Aceitar Convite e Aceder à Lexylabora',
                url: buildTeamInviteUrl(workspaceOwnerId, inviteTarget.email),
                variant: 'primary',
              },
            ]}
            onSent={async () => {
              try {
                await updateDoc(doc(db, 'teamMembers', inviteTarget.id), {
                  inviteStatus: 'Enviado',
                  inviteSentAt: new Date().toISOString(),
                  updatedAt: serverTimestamp(),
                });
              } catch (err) {
                setUploadError(
                  reportFirestoreError(err, OperationType.UPDATE, `teamMembers/${inviteTarget.id}`)
                );
              }
            }}
          />
        );
      })()}

      {/* Confirm Remove Team Member Modal */}
      <Modal
        open={Boolean(deleteMemberTarget)}
        onClose={() => {
          setDeleteMemberError(null);
          setDeleteMemberTarget(null);
        }}
        title={dict.common.confirmDelete}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDeleteMemberError(null);
                setDeleteMemberTarget(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deletingMember}
              onClick={handleConfirmRemoveMember}
              className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {deletingMember ? dict.common.saving : dict.common.confirmDelete}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteMemberError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{deleteMemberError}</span>
            </div>
          )}
          <p className="text-sm text-slate-600">
            Tem a certeza que pretende remover{' '}
            <strong className="text-slate-900">{deleteMemberTarget?.name}</strong> (
            <span className="font-mono">{deleteMemberTarget?.email}</span>) da equipa de instrutores?
          </p>
        </div>
      </Modal>

      {/* Modal: Add / Edit Document Signatory */}
      <Modal
        open={signatoryModalOpen}
        onClose={() => setSignatoryModalOpen(false)}
        title={
          editingSignatory
            ? `Editar Signatário — ${editingSignatory.name}`
            : 'Adicionar Signatário de Documentos'
        }
        subtitle="O signatário ficará disponível para ser seleccionado ou acrescentado em todos os documentos emitidos na plataforma."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSignatoryModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              form="document-signatory-form"
              disabled={savingSignatory}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {savingSignatory ? dict.common.saving : dict.common.save}
            </button>
          </>
        }
      >
        <form id="document-signatory-form" onSubmit={handleSaveSignatory} className="space-y-4">
          {signatoryError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{signatoryError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome Completo *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={signatoryForm.name}
                onChange={(e) => setSignatoryForm({ ...signatoryForm, name: e.target.value })}
                placeholder="Ex.: Dra. Maria Manuela Fernandes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Cargo / Função *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={signatoryForm.role}
                onChange={(e) => setSignatoryForm({ ...signatoryForm, role: e.target.value })}
                placeholder="Ex.: Directora de Recursos Humanos"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Departamento / Rótulo no Documento (opcional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={signatoryForm.department}
                onChange={(e) => setSignatoryForm({ ...signatoryForm, department: e.target.value })}
                placeholder="Ex.: Direcção Geral, Direcção Financeira, Visto / Aprovação"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={signatoryForm.isDefault}
                onChange={(e) =>
                  setSignatoryForm({ ...signatoryForm, isDefault: e.target.checked })
                }
                className="rounded border-slate-300 text-blue-900"
              />
              Incluir automaticamente como co-signatário predefinido nos documentos emitidos
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={signatoryForm.active}
                onChange={(e) => setSignatoryForm({ ...signatoryForm, active: e.target.checked })}
                className="rounded border-slate-300 text-blue-900"
              />
              Signatário activo (disponível para selecção)
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Assinatura Digitalizada (opcional — deixe em branco para assinatura manual)
            </label>
            <SignaturePadBox
              value={signatoryForm.signatureDataUrl}
              onChange={(url) =>
                setSignatoryForm((prev) => ({ ...prev, signatureDataUrl: url }))
              }
              placeholder={dict.settings.drawHere}
              uploadLabel={dict.settings.uploadImage}
              clearLabel={dict.settings.clearSignature}
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Remove Signatory Modal */}
      <Modal
        open={Boolean(deleteSignatoryTarget)}
        onClose={() => {
          setDeleteSignatoryError(null);
          setDeleteSignatoryTarget(null);
        }}
        title={dict.common.confirmDelete}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDeleteSignatoryError(null);
                setDeleteSignatoryTarget(null);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={deletingSignatory}
              onClick={handleConfirmDeleteSignatory}
              className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {deletingSignatory ? dict.common.saving : dict.common.confirmDelete}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteSignatoryError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{deleteSignatoryError}</span>
            </div>
          )}
          <p className="text-sm text-slate-600">
            Tem a certeza que pretende remover o signatário{' '}
            <strong className="text-slate-900">{deleteSignatoryTarget?.name}</strong> (
            {deleteSignatoryTarget?.role})?
          </p>
        </div>
      </Modal>

      <GoogleDriveSaveModal
        open={driveBackupOpen}
        onClose={() => setDriveBackupOpen(false)}
        language={language}
        companyName={settings.companyName}
        userEmail={currentUserEmail}
        jobs={driveModalJobs}
        mode="bulk"
        defaultFormat={driveConfig.format}
        onArchiveComplete={(savedJobs, res, fmt) => {
          const nowIso = new Date().toISOString();
          const failedSet = new Set(res.failedItems.map((item) => item.label));
          const succeededJobs = savedJobs.filter((job) => !failedSet.has(job.label));
          if (succeededJobs.length > 0) {
            markDriveJobsSynced(
              workspaceOwnerId,
              succeededJobs.map((job) => {
                const refCode = job.exportOptions.referenceCode || '';
                return {
                  jobId: job.id,
                  fingerprint: computeDriveJobFingerprint(job, fmt),
                  archivedAtIso: nowIso,
                  fileNames: refCode
                    ? res.uploadedFiles
                        .filter((f) => f.name.includes(refCode))
                        .map((f) => f.name)
                    : [],
                  webViewLink: res.rootFolder.webViewLink,
                };
              })
            );
          }
          appendDriveSyncHistory(workspaceOwnerId, {
            timestampIso: nowIso,
            mode: 'manual',
            uploadedCount: res.uploadedFiles.length,
            failedCount: res.failedItems.length,
            folderLink: res.rootFolder.webViewLink,
            note: `Envio manual (${fmt.toUpperCase()}) · ${succeededJobs.length} documento(s) gravado(s)`,
          });
        }}
      />

      <ConfirmActionModal
        open={confirmClearBrandAsset !== null}
        title={confirmClearBrandAsset === 'logo' ? 'Remover Logótipo' : 'Remover Carimbo'}
        message={
          confirmClearBrandAsset === 'logo'
            ? 'Tem a certeza de que pretende remover o logótipo institucional da empresa?'
            : 'Tem a certeza de que pretende remover a imagem de carimbo oficial da empresa?'
        }
        confirmLabel="Confirmar"
        onCancel={() => setConfirmClearBrandAsset(null)}
        onConfirm={() => {
          if (confirmClearBrandAsset === 'logo') {
            setForm((prev) => ({ ...prev, logoDataUrl: '' }));
          } else if (confirmClearBrandAsset === 'stamp') {
            setForm((prev) => ({ ...prev, stampDataUrl: '' }));
          }
          setConfirmClearBrandAsset(null);
        }}
      />
    </div>
  );
}

export const SettingsView = React.memo(SettingsViewInner);
