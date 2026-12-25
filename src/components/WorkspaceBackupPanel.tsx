import React, { useEffect, useMemo, useRef, useState } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  DatabaseBackup,
  Download,
  Eye,
  FileDown,
  FileUp,
  History,
  Loader2,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  db,
  ensureWorkspaceGmailToken,
  getCachedWorkspaceToken,
  OperationType,
  reportFirestoreError,
  useGoogleWorkspaceConnected,
} from '../firebase';
import type {
  AttendanceRecord,
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  FinalSettlementRecord,
  HrDocumentRecord,
  ProcessFollowUp,
  TeamMember,
  WarningRecord,
  WorkspaceBackupRecord,
} from '../types';
import {
  buildWorkspaceBackupSnapshot,
  collectFullWorkspaceBackupSource,
  downloadFullWorkspaceJson,
  downloadWorkspaceBackupJson,
  formatBackupTriggerLabel,
  getBackupCadenceIntervalMs,
  getLastBackupTimestampMs,
  getTotalSnapshotRecords,
  getTriggerModeForCadence,
  parseAndValidateImportedBackupJson,
  pruneExcessWorkspaceBackups,
  resolveBackupConfig,
  restoreWorkspaceFromBackup,
  saveBackupSnapshotToGoogleDrive,
  saveImportedWorkspaceBackup,
  saveWorkspaceBackup,
  serializeBackupConfig,
  verifyBackupChecksum,
  writeLocalBackupConfig,
  type BackupCadenceHours,
  type BackupConfig,
  type BackupRetentionLimit,
  type RestoreCollectionKey,
  type WorkspaceBackupSnapshot,
} from '../utils/backupService';
import { Modal } from './Modal';
import { HybridStoragePanel } from './HybridStoragePanel';
import {
  readLocalHybridStorageConfig,
  writeLocalHybridStorageConfig,
  type HybridStorageConfig,
} from '../utils/hybridStorage';

interface WorkspaceBackupPanelProps {
  workspaceOwnerId: string;
  actorName: string;
  actorEmail: string;
  canPermanentlyDelete: boolean;
  isSuperiorAdmin: boolean;
  backups: WorkspaceBackupRecord[];
  company: CompanySettings;
  teamMembers: TeamMember[];
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  hrDocuments: HrDocumentRecord[];
  settlements: FinalSettlementRecord[];
  attendanceRecords: AttendanceRecord[];
  onSaveBackupConfigJson?: (serializedJson: string) => Promise<void>;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

const RESTORE_COLLECTION_CATALOG: Array<{
  key: RestoreCollectionKey;
  label: string;
  getCount?: (counts: Record<string, number>) => number;
}> = [
  {
    key: 'employees',
    label: 'Base de Trabalhadores',
    getCount: (c) => c.employees ?? 0,
  },
  {
    key: 'employeeAttachments',
    label: 'Anexos das Fichas de Trabalhadores',
    getCount: (c) => c.employeeAttachments ?? 0,
  },
  {
    key: 'attendanceRecords',
    label: 'Assiduidade, Faltas & Férias',
    getCount: (c) => c.attendanceRecords ?? 0,
  },
  {
    key: 'warnings',
    label: 'Advertências Escritas',
    getCount: (c) => c.warnings ?? 0,
  },
  {
    key: 'processes',
    label: 'Processos Disciplinares',
    getCount: (c) => c.processes ?? 0,
  },
  {
    key: 'hrDocuments',
    label: 'Documentos Oficiais de RH',
    getCount: (c) => c.hrDocuments ?? 0,
  },
  {
    key: 'followUps',
    label: 'Atribuições & Follow-Up',
    getCount: (c) => c.followUps ?? 0,
  },
  {
    key: 'settlements',
    label: 'Fechos de Contas',
    getCount: (c) => c.settlements ?? 0,
  },
  {
    key: 'companySettings',
    label: 'Definições & Identidade da Empresa',
  },
  {
    key: 'teamMembers',
    label: 'Equipa & Permissões',
    getCount: (c) => c.teamMembers ?? 0,
  },
  {
    key: 'documentSignatories',
    label: 'Signatários de Documentos',
    getCount: (c) => c.documentSignatories ?? 0,
  },
  {
    key: 'legislationSources',
    label: 'Biblioteca de Legislação',
    getCount: (c) => c.legislationSources ?? 0,
  },
  {
    key: 'workerPortals',
    label: 'Perfis do Portal do Trabalhador',
    getCount: (c) => c.workerPortals ?? 0,
  },
  {
    key: 'workerTasks',
    label: 'Tarefas do Portal',
    getCount: (c) => c.workerTasks ?? 0,
  },
  {
    key: 'salesTargets',
    label: 'Metas de Vendas',
    getCount: (c) => c.salesTargets ?? 0,
  },
  {
    key: 'ephemerides',
    label: 'Efemérides & Datas Comemorativas',
    getCount: (c) => c.ephemerides ?? 0,
  },
  {
    key: 'workerDeliveries',
    label: 'Solicitações, Entregas & Docs Pessoais',
    getCount: (c) =>
      (c.workerRequests ?? 0) +
      (c.workerDeliveries ?? 0) +
      (c.workerPersonalDocs ?? 0) +
      (c.workerFeedbacks ?? 0) +
      (c.workerSupportTickets ?? 0) +
      (c.workerActivityRsvps ?? 0),
  },
  {
    key: 'vitrinaContent',
    label: 'Vitrina, Mural & Actividades',
    getCount: (c) =>
      (c.vitrinaNotices ?? 0) +
      (c.vitrinaActivities ?? 0) +
      (c.muralPosts ?? 0) +
      (c.muralComments ?? 0) +
      (c.muralReactions ?? 0),
  },
];

const ALL_RESTORE_KEYS: RestoreCollectionKey[] = RESTORE_COLLECTION_CATALOG.map((c) => c.key);

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Pronto a executar';
  const totalSec = Math.floor(msRemaining / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseCounts(json: string): Record<string, number> {
  try {
    return JSON.parse(json || '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function computeSnapshotCounts(s: WorkspaceBackupSnapshot): Record<string, number> {
  return {
    employees: s.employees?.length ?? 0,
    employeeAttachments: s.employeeAttachments?.length ?? 0,
    teamMembers: s.teamMembers?.length ?? 0,
    documentSignatories: s.documentSignatories?.length ?? 0,
    legislationSources: s.legislationSources?.length ?? 0,
    warnings: s.warnings?.length ?? 0,
    warningSignatures: s.warningSignatures?.length ?? 0,
    processes: s.processes?.length ?? 0,
    convocationSignatures: s.convocationSignatures?.length ?? 0,
    followUps: s.followUps?.length ?? 0,
    hrDocuments: s.hrDocuments?.length ?? 0,
    settlements: s.settlements?.length ?? 0,
    attendanceRecords: s.attendanceRecords?.length ?? 0,
    sensitiveApprovals: s.sensitiveApprovals?.length ?? 0,
    supportTickets: s.supportTickets?.length ?? 0,
    workerPortals: s.workerPortals?.length ?? 0,
    workerTasks: s.workerTasks?.length ?? 0,
    salesTargets: s.salesTargets?.length ?? 0,
    ephemerides: s.ephemeridesRaw?.length ?? 0,
    workerRequests: s.workerRequests?.length ?? 0,
    workerDeliveries: s.workerDeliveries?.length ?? 0,
    workerPersonalDocs: s.workerPersonalDocs?.length ?? 0,
    workerFeedbacks: s.workerFeedbacks?.length ?? 0,
    workerSupportTickets: s.workerSupportTickets?.length ?? 0,
    workerActivityRsvps: s.workerActivityRsvps?.length ?? 0,
    vitrinaNotices: s.vitrinaNotices?.length ?? 0,
    vitrinaActivities: s.vitrinaActivities?.length ?? 0,
    muralPosts: s.muralPosts?.length ?? 0,
    muralComments: s.muralComments?.length ?? 0,
    muralReactions: s.muralReactions?.length ?? 0,
  };
}

export const WorkspaceBackupPanel: React.FC<WorkspaceBackupPanelProps> = ({
  workspaceOwnerId,
  actorName,
  actorEmail,
  canPermanentlyDelete,
  isSuperiorAdmin,
  backups,
  company,
  teamMembers,
  employees,
  warnings,
  processes,
  followUps,
  hrDocuments,
  settlements,
  attendanceRecords,
  onSaveBackupConfigJson,
  onNotifyToast,
}) => {
  const [config, setConfig] = useState<BackupConfig>(() =>
    resolveBackupConfig(workspaceOwnerId, company.backupConfigJson)
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSaved, setConfigSaved] = useState(false);
  const [runningManual, setRunningManual] = useState(false);
  const [exportingFull, setExportingFull] = useState(false);
  const [pruningExcess, setPruningExcess] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const workspaceConnected = useGoogleWorkspaceConnected();

  // In-memory lossless full payload cache keyed by backup ID for the active session
  const fullPayloadCacheRef = useRef<Map<string, string>>(new Map());

  // Inspect & SHA-256 Validation modal
  const [inspectTarget, setInspectTarget] = useState<WorkspaceBackupRecord | null>(null);
  const [inspectVerified, setInspectVerified] = useState<boolean | null>(null);
  const [inspectVerifying, setInspectVerifying] = useState(false);

  // Import JSON backup
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importCandidate, setImportCandidate] = useState<{
    filename: string;
    snapshot: WorkspaceBackupSnapshot;
    recordCounts: Record<string, number>;
    checksum: string;
    payloadJson: string;
    payloadSizeBytes: number;
    fullPayloadJson: string;
    fullPayloadSizeBytes: number;
    canSaveToCloudHistory: boolean;
    sourceOwnerId?: string;
    isCrossWorkspaceImport?: boolean;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  // Upload snapshot to Google Drive
  const [uploadingDriveId, setUploadingDriveId] = useState<string | null>(null);

  // Selective Restore modal (supports cloud record OR direct full snapshot from file)
  const [restoreTarget, setRestoreTarget] = useState<WorkspaceBackupRecord | null>(null);
  const [restoreDirectSnapshot, setRestoreDirectSnapshot] = useState<{
    filename: string;
    snapshot: WorkspaceBackupSnapshot;
  } | null>(null);
  const [restoreSelection, setRestoreSelection] = useState<RestoreCollectionKey[]>(ALL_RESTORE_KEYS);
  const [restoring, setRestoring] = useState(false);

  // Permanent Delete modal
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceBackupRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setConfig(resolveBackupConfig(workspaceOwnerId, company.backupConfigJson));
  }, [workspaceOwnerId, company.backupConfigJson]);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const sortedBackups = useMemo(
    () =>
      [...backups].sort((a, b) =>
        String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
      ),
    [backups]
  );

  const lastBackupMs = useMemo(
    () => getLastBackupTimestampMs(workspaceOwnerId, sortedBackups),
    [workspaceOwnerId, sortedBackups]
  );

  const intervalMs = getBackupCadenceIntervalMs(config.cadenceHours);
  const autoEnabled = config.cadenceHours > 0;
  const nextBackupMs = autoEnabled && lastBackupMs > 0 ? lastBackupMs + intervalMs : 0;
  const remainingMs = nextBackupMs > 0 ? Math.max(0, nextBackupMs - nowMs) : 0;
  const excessCount = Math.max(0, sortedBackups.length - config.maxRetainedBackups);

  const collectLiveWorkspaceSource = () =>
    collectFullWorkspaceBackupSource(workspaceOwnerId, {
      company,
      teamMembers,
      employees,
      warnings,
      processes,
      followUps,
      hrDocuments,
      settlements,
      attendanceRecords,
    });

  const handleSavePolicy = async (nextConfig: BackupConfig) => {
    setSavingConfig(true);
    setConfigSaved(false);
    const stamped: BackupConfig = {
      ...nextConfig,
      updatedAtIso: new Date().toISOString(),
    };
    setConfig(stamped);
    writeLocalBackupConfig(workspaceOwnerId, stamped);

    if (isSuperiorAdmin && onSaveBackupConfigJson) {
      try {
        await onSaveBackupConfigJson(serializeBackupConfig(stamped));
        setConfigSaved(true);
        window.setTimeout(() => setConfigSaved(false), 3000);
        onNotifyToast?.({
          title: 'Política de backups guardada',
          body:
            stamped.cadenceHours > 0
              ? `Backups automáticos configurados de ${stamped.cadenceHours} em ${stamped.cadenceHours} horas (retenção máx. ${stamped.maxRetainedBackups}).`
              : `Backups automáticos pausados (modo manual · retenção máx. ${stamped.maxRetainedBackups}).`,
          tone: 'success',
        });
      } catch (err) {
        onNotifyToast?.({
          title: 'Erro ao guardar política de backups',
          body: err instanceof Error ? err.message : 'Não foi possível guardar na nuvem.',
          tone: 'critical',
        });
      } finally {
        setSavingConfig(false);
      }
      return;
    }

    setSavingConfig(false);
    setConfigSaved(true);
    window.setTimeout(() => setConfigSaved(false), 3000);
    onNotifyToast?.({
      title: 'Preferência guardada neste dispositivo',
      body: 'A política global de backups da organização é sincronizada pelo Administrador Superior (Nível 1).',
      tone: 'info',
    });
  };

  const handleExportFullJson = async () => {
    setExportingFull(true);
    try {
      const fullSource = await collectLiveWorkspaceSource();
      const built = buildWorkspaceBackupSnapshot(fullSource);
      downloadFullWorkspaceJson(built.fullPayloadJson, built.fullSnapshot.exportedAtIso);
      const totalItems = getTotalSnapshotRecords(built.recordCounts);
      onNotifyToast?.({
        title: 'Exportação integral concluída',
        body: `Ficheiro .JSON integral transferido com ${totalItems} registo(s) de todos os menus (${formatBytes(built.fullPayloadSizeBytes)}).`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro na exportação integral',
        body: err instanceof Error ? err.message : 'Não foi possível recolher todos os dados da aplicação.',
        tone: 'critical',
      });
    } finally {
      setExportingFull(false);
    }
  };

  const handleRunManualBackup = async () => {
    setRunningManual(true);
    try {
      const fullSource = await collectLiveWorkspaceSource();
      const { record, fullPayloadJson, fullPayloadSizeBytes, isCompactedInCloud } =
        await saveWorkspaceBackup({
          ...fullSource,
          triggerMode: 'manual',
          actorName,
          actorEmail,
        });

      fullPayloadCacheRef.current.set(record.id, fullPayloadJson);

      let driveNote = '';
      if (config.autoUploadToDrive) {
        const cachedToken = getCachedWorkspaceToken();
        if (cachedToken) {
          try {
            await saveBackupSnapshotToGoogleDrive(
              cachedToken,
              fullSource.company.companyName || company.companyName,
              record,
              fullPayloadJson
            );
            driveNote = ' · Cópia integral enviada ao Google Drive';
          } catch {
            driveNote = ' · Falha ao enviar ao Google Drive';
          }
        }
      }

      if (canPermanentlyDelete && backups.length + 1 > config.maxRetainedBackups) {
        await pruneExcessWorkspaceBackups([record, ...backups], config.maxRetainedBackups);
      }

      setNowMs(Date.now());
      const counts = parseCounts(record.recordCountsJson);
      const totalItems = getTotalSnapshotRecords(counts);
      const compactNote = isCompactedInCloud
        ? ` · Nuvem compactada (${formatBytes(record.payloadSizeBytes)}) · Integral (${formatBytes(fullPayloadSizeBytes)}) disponível para JSON/Drive nesta sessão`
        : '';

      onNotifyToast?.({
        title: 'Backup integral executado com sucesso',
        body: `${totalItems} registo(s) de todos os menus gravado(s) (${formatBytes(record.payloadSizeBytes)} · SHA-256 verificado${compactNote}${driveNote}).`,
        tone: 'success',
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.CREATE, 'workspaceBackups');
      onNotifyToast?.({
        title: 'Erro ao criar backup',
        body: msg,
        tone: 'critical',
      });
    } finally {
      setRunningManual(false);
    }
  };

  const handlePruneExcess = async () => {
    if (!canPermanentlyDelete || excessCount <= 0) return;
    setPruningExcess(true);
    try {
      const removed = await pruneExcessWorkspaceBackups(sortedBackups, config.maxRetainedBackups);
      onNotifyToast?.({
        title: 'Retenção aplicada',
        body: `Foram removida(s) ${removed} cópia(s) excedente(s), mantendo os ${config.maxRetainedBackups} backups mais recentes.`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao limpar excedentes',
        body: err instanceof Error ? err.message : 'Não foi possível aplicar a retenção.',
        tone: 'critical',
      });
    } finally {
      setPruningExcess(false);
    }
  };

  const handleInspectBackup = async (backup: WorkspaceBackupRecord) => {
    setInspectTarget(backup);
    setInspectVerified(null);
    setInspectVerifying(true);
    try {
      const ok = await verifyBackupChecksum(backup);
      setInspectVerified(ok);
    } finally {
      setInspectVerifying(false);
    }
  };

  const handleUploadBackupToDrive = async (backup: WorkspaceBackupRecord) => {
    setUploadingDriveId(backup.id);
    try {
      const token = await ensureWorkspaceGmailToken(actorEmail, true);
      if (!token) {
        onNotifyToast?.({
          title: 'Autorização necessária',
          body: 'Autorize a ligação Google Workspace para gravar a cópia no Google Drive.',
          tone: 'warning',
        });
        return;
      }
      const cachedFullPayload = fullPayloadCacheRef.current.get(backup.id);
      const res = await saveBackupSnapshotToGoogleDrive(
        token,
        company.companyName,
        backup,
        cachedFullPayload
      );
      onNotifyToast?.({
        title: 'Backup guardado no Google Drive',
        body: `Ficheiro "${res.name}" gravado na pasta Backups Corporativos.`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao enviar backup para Drive',
        body: err instanceof Error ? err.message : 'Não foi possível enviar para o Google Drive.',
        tone: 'critical',
      });
    } finally {
      setUploadingDriveId(null);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validation = await parseAndValidateImportedBackupJson(text, workspaceOwnerId);
      if (
        !validation.valid ||
        !validation.snapshot ||
        !validation.recordCounts ||
        !validation.checksum ||
        !validation.payloadJson ||
        !validation.payloadSizeBytes ||
        !validation.fullPayloadJson ||
        !validation.fullPayloadSizeBytes
      ) {
        onNotifyToast?.({
          title: 'Ficheiro de backup inválido',
          body: validation.error || 'Não foi possível validar o ficheiro JSON.',
          tone: 'critical',
        });
        return;
      }
      setImportCandidate({
        filename: file.name,
        snapshot: validation.snapshot,
        recordCounts: validation.recordCounts,
        checksum: validation.checksum,
        payloadJson: validation.payloadJson,
        payloadSizeBytes: validation.payloadSizeBytes,
        fullPayloadJson: validation.fullPayloadJson,
        fullPayloadSizeBytes: validation.fullPayloadSizeBytes,
        canSaveToCloudHistory: Boolean(validation.canSaveToCloudHistory),
        sourceOwnerId: validation.sourceOwnerId,
        isCrossWorkspaceImport: validation.isCrossWorkspaceImport,
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao ler ficheiro JSON',
        body: err instanceof Error ? err.message : 'Falha na leitura do ficheiro seleccionado.',
        tone: 'critical',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!importCandidate || !importCandidate.canSaveToCloudHistory) return;
    setImporting(true);
    try {
      const saved = await saveImportedWorkspaceBackup({
        ownerId: workspaceOwnerId,
        actorName,
        actorEmail,
        payloadJson: importCandidate.payloadJson,
        payloadSizeBytes: importCandidate.payloadSizeBytes,
        checksum: importCandidate.checksum,
        recordCounts: importCandidate.recordCounts,
      });
      fullPayloadCacheRef.current.set(saved.id, importCandidate.fullPayloadJson);
      setImportCandidate(null);
      onNotifyToast?.({
        title: 'Backup importado com sucesso',
        body: 'O snapshot externo foi verificado e registado no histórico da empresa.',
        tone: 'success',
      });
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.CREATE, 'workspaceBackups');
      onNotifyToast?.({ title: 'Erro ao importar backup', body: msg, tone: 'critical' });
    } finally {
      setImporting(false);
    }
  };

  const handleRestoreDirectlyFromImport = () => {
    if (!importCandidate || !isSuperiorAdmin) return;
    const { filename, snapshot } = importCandidate;
    setImportCandidate(null);
    setRestoreTarget(null);
    setRestoreDirectSnapshot({ filename, snapshot });
    setRestoreSelection(ALL_RESTORE_KEYS);
  };

  const openRestoreModal = (backup: WorkspaceBackupRecord) => {
    setRestoreDirectSnapshot(null);
    setRestoreTarget(backup);
    setRestoreSelection(ALL_RESTORE_KEYS);
  };

  const toggleRestoreCollection = (key: RestoreCollectionKey) => {
    setRestoreSelection((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const closeRestoreModal = () => {
    if (restoring) return;
    setRestoreTarget(null);
    setRestoreDirectSnapshot(null);
  };

  const handleConfirmRestore = async () => {
    if (
      (!restoreTarget && !restoreDirectSnapshot) ||
      !isSuperiorAdmin ||
      restoreSelection.length === 0
    ) {
      return;
    }
    setRestoring(true);
    try {
      const cachedFullPayload = restoreTarget
        ? fullPayloadCacheRef.current.get(restoreTarget.id)
        : undefined;
      let parsedFromCache: WorkspaceBackupSnapshot | undefined;
      if (cachedFullPayload) {
        try {
          parsedFromCache = JSON.parse(cachedFullPayload) as WorkspaceBackupSnapshot;
        } catch {
          parsedFromCache = undefined;
        }
      }

      const res = await restoreWorkspaceFromBackup({
        ownerId: workspaceOwnerId,
        actorEmail,
        actorName,
        ...(restoreDirectSnapshot
          ? { snapshot: restoreDirectSnapshot.snapshot }
          : parsedFromCache
            ? { snapshot: parsedFromCache }
            : { backup: restoreTarget! }),
        collections: restoreSelection,
      });

      setRestoreTarget(null);
      setRestoreDirectSnapshot(null);

      const skippedNote =
        res.skippedCount > 0
          ? ` (${res.skippedCount} registo(s) inválido(s) ou sem permissão ignorado(s))`
          : '';
      onNotifyToast?.({
        title: 'Restauro selectivo concluído',
        body: `${res.totalRestored} registo(s) restaurado(s) (${res.restoredEmployees} trab. · ${res.restoredEmployeeAttachments} anexos · ${res.restoredProcesses} proc. · ${res.restoredWarnings} adv. · ${res.restoredHrDocuments} docs · ${res.restoredWorkerTasks} tarefas · ${res.restoredVitrinaItems} mural/vitrina)${skippedNote}.`,
        tone: 'success',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Falha no restauro',
        body: err instanceof Error ? err.message : 'Não foi possível restaurar o backup.',
        tone: 'critical',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canPermanentlyDelete) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'workspaceBackups', deleteTarget.id));
      fullPayloadCacheRef.current.delete(deleteTarget.id);
      setDeleteTarget(null);
      onNotifyToast?.({
        title: 'Backup eliminado',
        body: 'A cópia de segurança seleccionada foi removida permanentemente.',
        tone: 'success',
      });
    } catch (err) {
      const msg = reportFirestoreError(
        err,
        OperationType.DELETE,
        `workspaceBackups/${deleteTarget.id}`
      );
      onNotifyToast?.({ title: 'Sem permissão', body: msg, tone: 'critical' });
    } finally {
      setDeleting(false);
    }
  };

  const inspectParsed = useMemo<WorkspaceBackupSnapshot | null>(() => {
    if (!inspectTarget) return null;
    try {
      const cached = fullPayloadCacheRef.current.get(inspectTarget.id);
      return JSON.parse(cached || inspectTarget.payloadJson) as WorkspaceBackupSnapshot;
    } catch {
      return null;
    }
  }, [inspectTarget]);

  const activeRestoreCounts = useMemo(() => {
    if (restoreDirectSnapshot) {
      return computeSnapshotCounts(restoreDirectSnapshot.snapshot);
    }
    if (restoreTarget) {
      return parseCounts(restoreTarget.recordCountsJson);
    }
    return {};
  }, [restoreTarget, restoreDirectSnapshot]);

  const isRestoreModalOpen = Boolean(restoreTarget || restoreDirectSnapshot);

  const handleSaveHybridConfig = async (nextHybrid: HybridStorageConfig) => {
    const merged: BackupConfig = {
      ...config,
      hybrid: nextHybrid,
      updatedAtIso: new Date().toISOString(),
    };
    setConfig(merged);
    writeLocalBackupConfig(workspaceOwnerId, merged);
    writeLocalHybridStorageConfig(workspaceOwnerId, nextHybrid);
    if (isSuperiorAdmin && onSaveBackupConfigJson) {
      await onSaveBackupConfigJson(serializeBackupConfig(merged));
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportFileChange(e)}
      />

      <HybridStoragePanel
        workspaceOwnerId={workspaceOwnerId}
        actorEmail={actorEmail}
        companyName={company.companyName}
        isSuperiorAdmin={isSuperiorAdmin}
        initialConfig={config.hybrid || readLocalHybridStorageConfig(workspaceOwnerId)}
        collectLiveWorkspaceSource={collectLiveWorkspaceSource}
        onSaveHybridConfig={handleSaveHybridConfig}
        onRequestRestoreSnapshot={(sourceLabel, snapshot) => {
          setRestoreTarget(null);
          setRestoreDirectSnapshot({ filename: sourceLabel, snapshot });
          setRestoreSelection(ALL_RESTORE_KEYS);
        }}
        onNotifyToast={onNotifyToast}
      />

      {/* Overview & Manual Actions */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 shrink-0">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Gestão Integral, Manual & Automática de Backups da Empresa
              </h3>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
                Gere snapshots completos de todos os menus da aplicação (trabalhadores, anexos de
                fichas, equipa, signatários, legislação, advertências, processos, documentos RH,
                follow-ups, fechos de contas, assiduidade, Portal do Trabalhador, tarefas, metas,
                efemérides, solicitações, entregas, documentos pessoais, Vitrina & Mural e apoio
                técnico) com verificação SHA-256, exportação JSON integral sem perdas e restauro
                selectivo.
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <FileUp className="w-4 h-4 text-blue-900" />
              Importar Backup (.JSON)
            </button>
            <button
              type="button"
              disabled={exportingFull}
              onClick={() => void handleExportFullJson()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg disabled:opacity-60 transition-colors"
            >
              {exportingFull ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              Exportar Tudo (.JSON Integral)
            </button>
            <button
              type="button"
              onClick={() => void handleRunManualBackup()}
              disabled={runningManual}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg shadow-sm disabled:opacity-60 transition-colors"
            >
              {runningManual ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <DatabaseBackup className="w-4 h-4" />
              )}
              Executar Backup Agora
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Agendamento Automático
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                  autoEnabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-200 text-slate-700 border-slate-300'
                }`}
              >
                {autoEnabled
                  ? `Activo (${config.cadenceHours}h/${config.cadenceHours}h)`
                  : 'Manual apenas'}
              </span>
            </div>
            <p className="text-sm font-bold text-slate-900 mt-1.5 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-blue-900" />
              {autoEnabled
                ? lastBackupMs > 0
                  ? `Próximo em ${formatCountdown(remainingMs)}`
                  : 'Agendado no acesso actual'
                : 'Execução automática suspensa'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Último Backup Registado
            </span>
            <p className="text-sm font-bold text-slate-900 mt-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              {sortedBackups[0]?.createdAtIso
                ? new Date(sortedBackups[0].createdAtIso).toLocaleString('pt-AO', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })
                : 'Nenhum backup ainda'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Protecção Hierárquica
            </span>
            <p className="text-xs font-semibold text-slate-800 mt-1.5 flex items-center gap-1.5">
              {canPermanentlyDelete ? (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  Nível 1: Pode restaurar e eliminar cópias antigas
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  Nível 2: Pode criar, importar e descarregar; restauro/eliminação restritos
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Automatic Policy Configuration */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Política de Backups Automáticos & Retenção
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina a frequência automática, limite máximo de cópias na nuvem e envio opcional
              para Google Drive.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canPermanentlyDelete && excessCount > 0 && (
              <button
                type="button"
                disabled={pruningExcess}
                onClick={() => void handlePruneExcess()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg disabled:opacity-50"
              >
                {pruningExcess ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Limpar Excedentes ({excessCount})
              </button>
            )}
            {configSaved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                Guardado
              </span>
            )}
            <button
              type="button"
              disabled={savingConfig}
              onClick={() => void handleSavePolicy(config)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {savingConfig ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Guardar Política
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cadência do Backup Automático
            </label>
            <select
              value={config.cadenceHours}
              onChange={(e) => {
                const nextHours = Number(e.target.value) as BackupCadenceHours;
                setConfig((prev) => ({
                  ...prev,
                  cadenceHours: nextHours,
                }));
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value={3}>A cada 3 horas (Intensivo)</option>
              <option value={6}>A cada 6 horas (Predefinido)</option>
              <option value={12}>A cada 12 horas</option>
              <option value={24}>A cada 24 horas (Diário)</option>
              <option value={0}>Desligado (Manual apenas)</option>
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Modo gravado: {getTriggerModeForCadence(config.cadenceHours)}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Política de Retenção na Nuvem
            </label>
            <select
              value={config.maxRetainedBackups}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  maxRetainedBackups: Number(e.target.value) as BackupRetentionLimit,
                }))
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value={10}>Manter últimos 10 backups</option>
              <option value={20}>Manter últimos 20 backups (Predefinido)</option>
              <option value={30}>Manter últimos 30 backups</option>
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Actualmente: {sortedBackups.length} cópia(s) armazenada(s)
            </p>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={config.autoUploadToDrive}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, autoUploadToDrive: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300 text-blue-900"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Enviar cópia para Google Drive
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Sempre que houver sessão Google Workspace activa, grava também o JSON integral na
                pasta Backups Corporativos.
                {!workspaceConnected && ' (Autorize em Arquivo & Drive)'}
              </p>
            </div>
          </label>
        </div>
      </div>

      {/* History List */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-900" />
            <h4 className="text-sm font-bold text-slate-900">
              Histórico de Cópias de Segurança ({sortedBackups.length})
            </h4>
          </div>
          <span className="text-[11px] text-slate-500">
            Valide o hash SHA-256, exporte JSON, guarde no Drive ou efectue restauro selectivo
          </span>
        </div>

        {sortedBackups.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Ainda não existem cópias de segurança registadas. Clique em{' '}
            <strong>Executar Backup Agora</strong>, <strong>Exportar Tudo</strong> ou importe um
            ficheiro JSON externo.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 px-4">Data & Hora</th>
                  <th className="py-2.5 px-4">Origem</th>
                  <th className="py-2.5 px-4">Conteúdo Incluído (Todos os Menus)</th>
                  <th className="py-2.5 px-4">Tamanho</th>
                  <th className="py-2.5 px-4 text-right">Acções</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {sortedBackups.map((b) => {
                  const counts = parseCounts(b.recordCountsJson);
                  const totalItems = getTotalSnapshotRecords(counts);
                  const portalItems =
                    (counts.workerTasks ?? 0) +
                    (counts.salesTargets ?? 0) +
                    (counts.ephemerides ?? 0) +
                    (counts.workerRequests ?? 0) +
                    (counts.workerDeliveries ?? 0) +
                    (counts.workerPersonalDocs ?? 0);
                  const vitrinaItems =
                    (counts.vitrinaNotices ?? 0) +
                    (counts.vitrinaActivities ?? 0) +
                    (counts.muralPosts ?? 0);
                  const isAuto = b.triggerMode.startsWith('automatico_');
                  const isImported = b.triggerMode === 'importado';
                  const hasCachedFull = fullPayloadCacheRef.current.has(b.id);
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        <div>
                          {new Date(b.createdAtIso).toLocaleString('pt-AO', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </div>
                        <div className="text-[11px] font-normal text-slate-500">
                          Por {b.createdByName || b.createdByEmail}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            isAuto
                              ? 'bg-blue-50 text-blue-900 border-blue-200'
                              : isImported
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                : 'bg-slate-100 text-slate-800 border-slate-200'
                          }`}
                        >
                          {formatBackupTriggerLabel(b.triggerMode)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 leading-relaxed">
                        <span className="font-semibold text-slate-800 mr-1.5">
                          [{totalItems} itens]
                        </span>
                        {counts.employees ?? 0} trab. ({counts.employeeAttachments ?? 0} anex.) ·{' '}
                        {counts.processes ?? 0} proc. · {counts.warnings ?? 0} adv. ·{' '}
                        {counts.hrDocuments ?? 0} docs · {counts.attendanceRecords ?? 0} assid. ·{' '}
                        {counts.settlements ?? 0} fechos
                        {(portalItems > 0 || vitrinaItems > 0 || (counts.legislationSources ?? 0) > 0) && (
                          <span className="text-slate-500">
                            {' '}
                            · {portalItems} portal · {vitrinaItems} mural/vitrina ·{' '}
                            {counts.legislationSources ?? 0} legis.
                          </span>
                        )}
                        {!b.includesMedia && (
                          <span className="ml-1.5 text-[10px] text-amber-700 font-medium">
                            {hasCachedFull
                              ? '(nuvem compactada · integral em sessão)'
                              : '(nuvem compactada sem binários)'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {formatBytes(b.payloadSizeBytes)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleInspectBackup(b)}
                            title="Inspeccionar e Validar SHA-256"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            SHA-256
                          </button>
                          <button
                            type="button"
                            disabled={uploadingDriveId === b.id}
                            onClick={() => void handleUploadBackupToDrive(b)}
                            title="Guardar cópia no Google Drive"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md disabled:opacity-50"
                          >
                            {uploadingDriveId === b.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CloudUpload className="w-3.5 h-3.5" />
                            )}
                            Drive
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadWorkspaceBackupJson(b, fullPayloadCacheRef.current.get(b.id))
                            }
                            title="Descarregar JSON"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                          >
                            <Download className="w-3.5 h-3.5" />
                            JSON
                          </button>
                          {isSuperiorAdmin && (
                            <button
                              type="button"
                              onClick={() => openRestoreModal(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restaurar
                            </button>
                          )}
                          {canPermanentlyDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(b)}
                              title="Eliminar cópia de segurança"
                              className="inline-flex items-center p-1.5 text-red-700 hover:bg-red-50 border border-red-200 rounded-md"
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

      {/* Inspect & Verify SHA-256 Modal */}
      <Modal
        open={Boolean(inspectTarget)}
        onClose={() => setInspectTarget(null)}
        title="Auditoria & Integridade SHA-256 do Backup"
        size="lg"
      >
        {inspectTarget && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  Estado da Assinatura Criptográfica (SHA-256)
                </span>
                {inspectVerifying ? (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    A verificar integridade...
                  </span>
                ) : inspectVerified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Integridade Confirmada (Hash Válido)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-md">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Divergência de Checksum Detectada
                  </span>
                )}
              </div>
              <p className="font-mono text-[11px] text-slate-600 break-all bg-white p-2 rounded border border-slate-200">
                {inspectTarget.checksum}
              </p>
            </div>

            {inspectParsed && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Trabalhadores</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.employees?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Anexos de Fichas</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.employeeAttachments?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Processos Disc.</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.processes?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Advertências</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.warnings?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Docs Oficiais RH</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.hrDocuments?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Assiduidade</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.attendanceRecords?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Follow-Ups</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.followUps?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Fechos de Contas</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.settlements?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Equipa & Signatários</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {(inspectParsed.teamMembers?.length ?? 0) +
                      (inspectParsed.documentSignatories?.length ?? 0)}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Legislação</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.legislationSources?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Perfis / Tarefas Portal</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.workerPortals?.length ?? 0} /{' '}
                    {inspectParsed.workerTasks?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Metas / Efemérides</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.salesTargets?.length ?? 0} /{' '}
                    {inspectParsed.ephemeridesRaw?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Solicitações / Entregas</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.workerRequests?.length ?? 0} /{' '}
                    {inspectParsed.workerDeliveries?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Docs Pessoais / Sugestões</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {inspectParsed.workerPersonalDocs?.length ?? 0} /{' '}
                    {inspectParsed.workerFeedbacks?.length ?? 0}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Vitrina, Mural & Activ.</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {(inspectParsed.vitrinaNotices?.length ?? 0) +
                      (inspectParsed.vitrinaActivities?.length ?? 0) +
                      (inspectParsed.muralPosts?.length ?? 0)}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Apoio Técnico (Admin/Portal)</p>
                  <p className="text-base font-bold font-mono text-slate-900">
                    {(inspectParsed.supportTickets?.length ?? 0) +
                      (inspectParsed.workerSupportTickets?.length ?? 0)}
                  </p>
                </div>
              </div>
            )}

            {inspectParsed?.employees && inspectParsed.employees.length > 0 && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/60">
                <p className="font-semibold text-slate-700 mb-1">
                  Amostra de Trabalhadores no Snapshot:
                </p>
                <p className="text-slate-600 leading-relaxed">
                  {inspectParsed.employees
                    .slice(0, 8)
                    .map((emp) => `${emp.fullName} (${emp.mecNumber || '—'})`)
                    .join(' · ')}
                  {inspectParsed.employees.length > 8
                    ? ` · (+${inspectParsed.employees.length - 8} mais)`
                    : ''}
                </p>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Fechar Auditoria
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Import Backup JSON Modal */}
      <Modal
        open={Boolean(importCandidate)}
        onClose={() => !importing && setImportCandidate(null)}
        title="Confirmar Importação de Backup Externo (.JSON)"
        size="lg"
      >
        {importCandidate && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                {importCandidate.isCrossWorkspaceImport
                  ? 'Snapshot Externo Adaptado para a Organização Activa'
                  : 'Snapshot Validado para a Organização Activa'}
              </p>
              <p className="text-[11px] text-emerald-800">
                Ficheiro: <span className="font-mono">{importCandidate.filename}</span> · Tamanho
                integral: {formatBytes(importCandidate.fullPayloadSizeBytes)} · Nuvem:{' '}
                {formatBytes(importCandidate.payloadSizeBytes)}
              </p>
              {importCandidate.isCrossWorkspaceImport && (
                <p className="text-[11px] text-blue-900 bg-blue-50 border border-blue-200 rounded-md px-2 py-1 mt-1.5">
                  Este backup foi exportado noutro domínio/conta e será automaticamente adaptado para
                  esta empresa antes do restauro selectivo.
                </p>
              )}
              {!importCandidate.canSaveToCloudHistory && (
                <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 mt-1.5">
                  Este ficheiro excede o limite de armazenamento do histórico na nuvem (645 KB), mas
                  pode executar o <strong>Restauro Directo do Ficheiro</strong> com 100% dos
                  registos e anexos preservados.
                </p>
              )}
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5 text-slate-700">
              <p>
                <strong>Trabalhadores:</strong> {importCandidate.recordCounts.employees ?? 0} ·{' '}
                <strong>Anexos:</strong> {importCandidate.recordCounts.employeeAttachments ?? 0} ·{' '}
                <strong>Processos:</strong> {importCandidate.recordCounts.processes ?? 0} ·{' '}
                <strong>Advertências:</strong> {importCandidate.recordCounts.warnings ?? 0}
              </p>
              <p>
                <strong>Documentos RH:</strong> {importCandidate.recordCounts.hrDocuments ?? 0} ·{' '}
                <strong>Assiduidade:</strong> {importCandidate.recordCounts.attendanceRecords ?? 0} ·{' '}
                <strong>Follow-Ups:</strong> {importCandidate.recordCounts.followUps ?? 0} ·{' '}
                <strong>Fechos:</strong> {importCandidate.recordCounts.settlements ?? 0}
              </p>
              <p>
                <strong>Equipa:</strong> {importCandidate.recordCounts.teamMembers ?? 0} ·{' '}
                <strong>Signatários:</strong>{' '}
                {importCandidate.recordCounts.documentSignatories ?? 0} ·{' '}
                <strong>Legislação:</strong> {importCandidate.recordCounts.legislationSources ?? 0} ·{' '}
                <strong>Portal/Tarefas:</strong> {importCandidate.recordCounts.workerPortals ?? 0}/
                {importCandidate.recordCounts.workerTasks ?? 0}
              </p>
              <p>
                <strong>Metas:</strong> {importCandidate.recordCounts.salesTargets ?? 0} ·{' '}
                <strong>Efemérides:</strong> {importCandidate.recordCounts.ephemerides ?? 0} ·{' '}
                <strong>Entregas/Solic.:</strong>{' '}
                {(importCandidate.recordCounts.workerDeliveries ?? 0) +
                  (importCandidate.recordCounts.workerRequests ?? 0)}{' '}
                · <strong>Vitrina/Mural:</strong>{' '}
                {(importCandidate.recordCounts.vitrinaNotices ?? 0) +
                  (importCandidate.recordCounts.vitrinaActivities ?? 0) +
                  (importCandidate.recordCounts.muralPosts ?? 0)}
              </p>
              <p className="font-mono text-[10px] text-slate-500 pt-1 break-all">
                SHA-256: {importCandidate.checksum}
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => setImportCandidate(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              {isSuperiorAdmin && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleRestoreDirectlyFromImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar Directamente do Ficheiro
                </button>
              )}
              {importCandidate.canSaveToCloudHistory && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleConfirmImport()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Registar Backup no Histórico
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Selective Restore Modal */}
      <Modal
        open={isRestoreModalOpen}
        onClose={closeRestoreModal}
        title="Restauro Selectivo ou Integral de Cópia de Segurança"
        size="lg"
      >
        {isRestoreModalOpen && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-700 leading-relaxed max-w-xl">
                {restoreDirectSnapshot ? (
                  <>
                    A restaurar directamente do ficheiro{' '}
                    <strong className="font-mono">{restoreDirectSnapshot.filename}</strong> (100%
                    integral). Seleccione os módulos a gravar/actualizar:
                  </>
                ) : (
                  <>
                    Seleccione os módulos a restaurar do backup de{' '}
                    <strong>
                      {restoreTarget?.createdAtIso
                        ? new Date(restoreTarget.createdAtIso).toLocaleString('pt-AO', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </strong>
                    .
                  </>
                )}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRestoreSelection(ALL_RESTORE_KEYS)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                >
                  Seleccionar Tudo
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreSelection([])}
                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md"
                >
                  Limpar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[55vh] overflow-y-auto pr-1">
              {RESTORE_COLLECTION_CATALOG.map((item) => {
                const checked = restoreSelection.includes(item.key);
                const count = item.getCount ? item.getCount(activeRestoreCounts) : undefined;
                return (
                  <label
                    key={item.key}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-amber-50/70 border-amber-300 text-amber-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRestoreCollection(item.key)}
                        className="rounded border-slate-300 text-amber-700"
                      />
                      {item.label}
                    </span>
                    {typeof count === 'number' && (
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                        {count}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={restoring}
                onClick={closeRestoreModal}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restoring || restoreSelection.length === 0}
                onClick={() => void handleConfirmRestore()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-60"
              >
                {restoring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Restaurar Colecções Seleccionadas ({restoreSelection.length})
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Delete Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Eliminar Cópia de Segurança"
        size="sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Esta acção elimina permanentemente a cópia de segurança seleccionada da nuvem.
              Recomenda-se descarregar o ficheiro JSON antes de eliminar.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Eliminar Permanentemente
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
