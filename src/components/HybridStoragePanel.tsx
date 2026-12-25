import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ensureWorkspaceGmailToken, useGoogleWorkspaceConnected } from '../firebase';
import {
  buildWorkspaceBackupSnapshot,
  computeSha256Hex,
  downloadFullWorkspaceJson,
  parseAndValidateImportedBackupJson,
  type WorkspaceBackupSnapshot,
} from '../utils/backupService';
import {
  clearClientDirectory,
  downloadSnapshotFromGoogleDrive,
  getSavedClientDirectoryName,
  isLocalFolderApiSupported,
  listClientDirectorySnapshots,
  listGoogleDriveHybridSnapshots,
  loadLocalHybridSnapshot,
  pickClientDirectory,
  pullSnapshotFromCustomEndpoint,
  pushSnapshotToCustomEndpoint,
  readLocalHybridStorageConfig,
  readSnapshotFromClientDirectory,
  saveLocalHybridSnapshot,
  syncSnapshotToClientDirectory,
  syncSnapshotToGoogleDriveHybrid,
  testCustomRemoteStorageEndpoint,
  writeLocalHybridStorageConfig,
  type DriveHybridFileItem,
  type HybridLocalCacheMeta,
  type HybridStorageConfig,
  type HybridStorageMode,
  type LocalFolderFileItem,
} from '../utils/hybridStorage';
import { Modal } from './Modal';

interface HybridStoragePanelProps {
  workspaceOwnerId: string;
  actorEmail: string;
  companyName: string;
  isSuperiorAdmin: boolean;
  initialConfig?: HybridStorageConfig;
  collectLiveWorkspaceSource: () => Promise<Parameters<typeof buildWorkspaceBackupSnapshot>[0]>;
  onSaveHybridConfig: (next: HybridStorageConfig) => Promise<void>;
  onRequestRestoreSnapshot: (filename: string, snapshot: WorkspaceBackupSnapshot) => void;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShortDate(isoOrMs: string | number | undefined): string {
  if (!isoOrMs) return 'Nunca sincronizado';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' });
}

const MODE_OPTIONS: Array<{
  id: HybridStorageMode;
  title: string;
  tag: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'hybrid_drive',
    title: 'Google Cloud + Google Drive',
    tag: 'Recomendado',
    desc: 'Dados em tempo real no Google Cloud e cópia-mestre contínua no Google Drive da sua organização.',
    icon: CloudUpload,
  },
  {
    id: 'hybrid_custom',
    title: 'Google Cloud + Armazenamento do Cliente',
    tag: 'Híbrido',
    desc: 'Sincroniza com a nuvem e replica para pasta local/NAS (OneDrive, Dropbox) ou servidor HTTPS/WebDAV próprio.',
    icon: Server,
  },
  {
    id: 'client_only',
    title: 'Prioridade Cliente (Drive / Local / HTTPS)',
    tag: 'Quota Mínima',
    desc: 'Mantém cópia integral no IndexedDB local e no destino escolhido pelo cliente para minimizar uso do Google Cloud.',
    icon: HardDrive,
  },
  {
    id: 'google_cloud',
    title: 'Google Cloud (Firestore)',
    tag: 'Clássico',
    desc: 'Armazenamento centralizado apenas na base de dados Google Cloud com cache local do navegador.',
    icon: Cloud,
  },
];

export const HybridStoragePanel: React.FC<HybridStoragePanelProps> = ({
  workspaceOwnerId,
  actorEmail,
  companyName,
  isSuperiorAdmin,
  initialConfig,
  collectLiveWorkspaceSource,
  onSaveHybridConfig,
  onRequestRestoreSnapshot,
  onNotifyToast,
}) => {
  const workspaceConnected = useGoogleWorkspaceConnected();
  const folderApiSupported = isLocalFolderApiSupported();

  const [cfg, setCfg] = useState<HybridStorageConfig>(() =>
    initialConfig ? initialConfig : readLocalHybridStorageConfig(workspaceOwnerId)
  );
  // Session-only auth header for HTTPS/WebDAV endpoints (NEVER saved in Firestore or localStorage)
  const [customAuthHeader, setCustomAuthHeader] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testingEndpoint, setTestingEndpoint] = useState(false);
  const [endpointTestResult, setEndpointTestResult] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const [localCacheMeta, setLocalCacheMeta] = useState<HybridLocalCacheMeta | null>(null);
  const [savedFolderName, setSavedFolderName] = useState('');
  const [localFiles, setLocalFiles] = useState<LocalFolderFileItem[]>([]);
  const [driveFiles, setDriveFiles] = useState<DriveHybridFileItem[]>([]);
  const [loadingDriveFiles, setLoadingDriveFiles] = useState(false);
  const [loadingLocalFiles, setLoadingLocalFiles] = useState(false);
  const [busyRestoreKey, setBusyRestoreKey] = useState<string | null>(null);

  // Explicit user confirmation modal before overwriting/restoring from Drive or external storage
  const [pendingAction, setPendingAction] = useState<
    | { kind: 'sync_overwrite' }
    | { kind: 'disconnect_folder' }
    | null
  >(null);

  useEffect(() => {
    if (initialConfig) {
      setCfg(initialConfig);
    } else {
      setCfg(readLocalHybridStorageConfig(workspaceOwnerId));
    }
  }, [workspaceOwnerId, initialConfig]);

  const refreshLocalState = useCallback(async () => {
    const [cache, dirName] = await Promise.all([
      loadLocalHybridSnapshot(workspaceOwnerId),
      getSavedClientDirectoryName(workspaceOwnerId),
    ]);
    setLocalCacheMeta(cache?.meta || null);
    setSavedFolderName(dirName);
    if (dirName) {
      setLoadingLocalFiles(true);
      try {
        const files = await listClientDirectorySnapshots(workspaceOwnerId);
        setLocalFiles(files);
      } catch {
        setLocalFiles([]);
      } finally {
        setLoadingLocalFiles(false);
      }
    } else {
      setLocalFiles([]);
    }
  }, [workspaceOwnerId]);

  useEffect(() => {
    void refreshLocalState();
  }, [refreshLocalState]);

  const persistConfig = async (next: HybridStorageConfig, silent = false) => {
    const stamped: HybridStorageConfig = {
      ...next,
      updatedAtIso: new Date().toISOString(),
    };
    setCfg(stamped);
    writeLocalHybridStorageConfig(workspaceOwnerId, stamped);
    setSaving(true);
    try {
      await onSaveHybridConfig(stamped);
      if (!silent) {
        setSavedFlag(true);
        window.setTimeout(() => setSavedFlag(false), 2600);
        onNotifyToast?.({
          title: 'Configuração híbrida guardada',
          body: 'O modo de armazenamento foi actualizado para este espaço de trabalho.',
          tone: 'success',
        });
      }
    } catch (err) {
      if (!silent) {
        onNotifyToast?.({
          title: 'Guardado localmente neste dispositivo',
          body:
            err instanceof Error
              ? `Google Cloud indisponível (${err.message}); preferência mantida localmente.`
              : 'Preferência mantida localmente neste navegador.',
          tone: 'warning',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const executeHybridSync = async (overrideCfg?: HybridStorageConfig) => {
    const targetCfg = overrideCfg || cfg;
    setSyncing(true);
    try {
      const source = await collectLiveWorkspaceSource();
      const built = buildWorkspaceBackupSnapshot(source);
      const checksum = await computeSha256Hex(built.fullPayloadJson);
      const nowIso = new Date().toISOString();

      // Always keep a full lossless copy in IndexedDB local storage
      const cacheMeta = await saveLocalHybridSnapshot(
        workspaceOwnerId,
        built.fullPayloadJson,
        checksum,
        `Snapshot híbrido (${targetCfg.mode})`
      );
      setLocalCacheMeta(cacheMeta);

      const updated: HybridStorageConfig = {
        ...targetCfg,
        lastLocalCacheIso: nowIso,
        ...(targetCfg.mode !== 'client_only' ? { lastCloudSyncIso: nowIso } : {}),
      };
      const summaryParts: string[] = [`Cache local (${formatBytes(built.fullPayloadSizeBytes)})`];
      const warnings: string[] = [];

      // Google Drive mirror
      if (targetCfg.mode === 'hybrid_drive' || (targetCfg.mode === 'client_only' && workspaceConnected)) {
        const token = await ensureWorkspaceGmailToken(actorEmail, targetCfg.mode === 'hybrid_drive');
        if (token) {
          try {
            const driveRes = await syncSnapshotToGoogleDriveHybrid({
              accessToken: token,
              companyName: source.company.companyName || companyName,
              folderName: targetCfg.driveFolderName || 'Dados Híbridos',
              payloadJson: built.fullPayloadJson,
              checksum,
              keepTimestampedCopy: targetCfg.keepTimestampedCopies,
            });
            updated.lastDriveSyncIso = nowIso;
            summaryParts.push(`Google Drive (${driveRes.hybridFolder.name})`);
            await handleLoadDriveFiles(token, targetCfg.driveFolderName);
          } catch (err) {
            warnings.push(
              err instanceof Error ? `Drive: ${err.message}` : 'Falha ao sincronizar com Google Drive.'
            );
          }
        } else if (targetCfg.mode === 'hybrid_drive') {
          warnings.push('Autorize o Google Drive para activar a cópia automática.');
        }
      }

      // Customer-defined storage (Local Folder OR HTTPS/WebDAV endpoint)
      if (targetCfg.mode === 'hybrid_custom' || targetCfg.mode === 'client_only') {
        if (targetCfg.customKind === 'local_folder') {
          const dirName = await getSavedClientDirectoryName(workspaceOwnerId);
          if (dirName) {
            try {
              const dirRes = await syncSnapshotToClientDirectory({
                ownerId: workspaceOwnerId,
                payloadJson: built.fullPayloadJson,
                keepTimestampedCopy: targetCfg.keepTimestampedCopies,
              });
              updated.lastCustomSyncIso = nowIso;
              updated.customFolderLabel = dirRes.folderName;
              summaryParts.push(`Pasta "${dirRes.folderName}"`);
              await refreshLocalState();
            } catch (err) {
              warnings.push(err instanceof Error ? `Pasta: ${err.message}` : 'Falha ao gravar na pasta.');
            }
          } else if (targetCfg.mode === 'hybrid_custom') {
            warnings.push('Escolha uma pasta local (computador, OneDrive, Dropbox ou NAS).');
          }
        } else if (targetCfg.customKind === 'https_endpoint' && targetCfg.customEndpointUrl.trim()) {
          try {
            await pushSnapshotToCustomEndpoint({
              endpointUrl: targetCfg.customEndpointUrl,
              method: targetCfg.customHttpMethod,
              payloadJson: built.fullPayloadJson,
              checksum,
              ownerId: workspaceOwnerId,
              authHeader: customAuthHeader,
            });
            updated.lastCustomSyncIso = nowIso;
            summaryParts.push('Servidor HTTPS/WebDAV');
          } catch (err) {
            warnings.push(err instanceof Error ? `HTTPS: ${err.message}` : 'Falha ao enviar para servidor remoto.');
          }
        }
      }

      await persistConfig(updated, true);

      onNotifyToast?.({
        title: warnings.length === 0 ? 'Sincronização híbrida concluída' : 'Sincronização parcial',
        body: [
          `Actualizado: ${summaryParts.join(' · ')}.`,
          warnings.length > 0 ? warnings.join(' | ') : '',
        ]
          .filter(Boolean)
          .join(' '),
        tone: warnings.length === 0 ? 'success' : 'warning',
      });
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro na sincronização híbrida',
        body: err instanceof Error ? err.message : 'Não foi possível gerar o snapshot.',
        tone: 'critical',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadDriveFiles = async (explicitToken?: string, folderName?: string) => {
    setLoadingDriveFiles(true);
    try {
      const token = explicitToken || (await ensureWorkspaceGmailToken(actorEmail, true));
      if (!token) {
        onNotifyToast?.({
          title: 'Autorização Google Drive necessária',
          body: 'Inicie/autorize a ligação ao Google Workspace para consultar os ficheiros híbridos.',
          tone: 'warning',
        });
        return;
      }
      const list = await listGoogleDriveHybridSnapshots({
        accessToken: token,
        companyName,
        folderName: folderName || cfg.driveFolderName || 'Dados Híbridos',
      });
      setDriveFiles(list);
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao listar Google Drive',
        body: err instanceof Error ? err.message : 'Falha ao consultar a pasta do Drive.',
        tone: 'critical',
      });
    } finally {
      setLoadingDriveFiles(false);
    }
  };

  const handleChooseFolder = async () => {
    try {
      const name = await pickClientDirectory(workspaceOwnerId);
      setSavedFolderName(name);
      const next = { ...cfg, customKind: 'local_folder' as const, customFolderLabel: name };
      setCfg(next);
      writeLocalHybridStorageConfig(workspaceOwnerId, next);
      await refreshLocalState();
      onNotifyToast?.({
        title: 'Pasta seleccionada',
        body: `A pasta "${name}" está pronta para receber cópias híbridas.`,
        tone: 'success',
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      onNotifyToast?.({
        title: 'Pasta não seleccionada',
        body: err instanceof Error ? err.message : 'Não foi possível abrir o selector de pastas.',
        tone: 'warning',
      });
    }
  };

  const handleTestEndpoint = async () => {
    setTestingEndpoint(true);
    setEndpointTestResult(null);
    try {
      const res = await testCustomRemoteStorageEndpoint({
        endpointUrl: cfg.customEndpointUrl,
        method: cfg.customHttpMethod,
        authHeader: customAuthHeader,
      });
      setEndpointTestResult({ ok: res.ok, msg: res.message });
    } catch (err) {
      setEndpointTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Falha ao contactar o endpoint.',
      });
    } finally {
      setTestingEndpoint(false);
    }
  };

  const validateAndTriggerRestore = async (sourceLabel: string, rawJson: string) => {
    const validation = await parseAndValidateImportedBackupJson(rawJson, workspaceOwnerId);
    if (!validation.valid || !validation.snapshot) {
      onNotifyToast?.({
        title: 'Snapshot inválido',
        body: validation.error || 'O ficheiro não corresponde a um backup válido da Lexylabora.',
        tone: 'critical',
      });
      return;
    }
    onRequestRestoreSnapshot(sourceLabel, validation.snapshot);
  };

  const handleRestoreFromDrive = async (item: DriveHybridFileItem) => {
    setBusyRestoreKey(`drive:${item.id}`);
    try {
      const token = await ensureWorkspaceGmailToken(actorEmail, true);
      if (!token) return;
      const json = await downloadSnapshotFromGoogleDrive(token, item.id);
      await validateAndTriggerRestore(`Google Drive: ${item.name}`, json);
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao ler ficheiro do Drive',
        body: err instanceof Error ? err.message : 'Falha ao descarregar snapshot.',
        tone: 'critical',
      });
    } finally {
      setBusyRestoreKey(null);
    }
  };

  const handleRestoreFromLocalFile = async (item: LocalFolderFileItem) => {
    setBusyRestoreKey(`local:${item.name}`);
    try {
      const json = await readSnapshotFromClientDirectory(workspaceOwnerId, item.name);
      await validateAndTriggerRestore(`Pasta local: ${item.name}`, json);
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao ler ficheiro local',
        body: err instanceof Error ? err.message : 'Falha na leitura do ficheiro.',
        tone: 'critical',
      });
    } finally {
      setBusyRestoreKey(null);
    }
  };

  const handleRestoreFromEndpoint = async () => {
    setBusyRestoreKey('endpoint');
    try {
      const json = await pullSnapshotFromCustomEndpoint({
        endpointUrl: cfg.customEndpointUrl,
        authHeader: customAuthHeader,
      });
      await validateAndTriggerRestore(`Servidor remoto: ${cfg.customEndpointUrl}`, json);
    } catch (err) {
      onNotifyToast?.({
        title: 'Erro ao ler servidor remoto',
        body: err instanceof Error ? err.message : 'Não foi possível obter os dados remotos.',
        tone: 'critical',
      });
    } finally {
      setBusyRestoreKey(null);
    }
  };

  const handleRestoreFromIdbCache = async () => {
    setBusyRestoreKey('idb');
    try {
      const cached = await loadLocalHybridSnapshot(workspaceOwnerId);
      if (!cached) {
        onNotifyToast?.({
          title: 'Sem cache local',
          body: 'Sincronize primeiro para gravar uma cópia integral neste navegador.',
          tone: 'warning',
        });
        return;
      }
      await validateAndTriggerRestore('Cache Local (IndexedDB)', cached.payloadJson);
    } finally {
      setBusyRestoreKey(null);
    }
  };

  const handleDownloadIdbCache = async () => {
    const cached = await loadLocalHybridSnapshot(workspaceOwnerId);
    if (!cached) return;
    downloadFullWorkspaceJson(cached.payloadJson, cached.meta.savedAtIso);
  };

  const showDriveCard = cfg.mode === 'hybrid_drive' || cfg.mode === 'client_only';
  const showCustomCard = cfg.mode === 'hybrid_custom' || cfg.mode === 'client_only';

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-slate-900 text-white shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Armazenamento Híbrido (Google Cloud + Drive / Cliente)
            </h3>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
              Combine a velocidade do Google Cloud com soberania total dos seus dados: replique
              automaticamente uma cópia-mestre no <strong>Google Drive</strong>, numa{' '}
              <strong>pasta local / OneDrive / Dropbox / NAS</strong> ou num{' '}
              <strong>servidor HTTPS / WebDAV próprio</strong>.
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
          {savedFlag && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-3.5 h-3.5" />
              Guardado
            </span>
          )}
          <button
            type="button"
            disabled={syncing}
            onClick={() => setPendingAction({ kind: 'sync_overwrite' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Sincronizar Agora
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void persistConfig(cfg)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Guardar Modo
          </button>
        </div>
      </div>

      {/* Mode selector grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = cfg.mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCfg((prev) => ({ ...prev, mode: opt.id }))}
              className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                active
                  ? 'border-blue-900 bg-blue-50/45 ring-1 ring-blue-900/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Icon className={`w-4 h-4 ${active ? 'text-blue-900' : 'text-slate-500'}`} />
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {opt.tag}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-900 leading-snug">{opt.title}</p>
                <p className="text-[11px] text-slate-600 leading-relaxed">{opt.desc}</p>
              </div>
              {active && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-900">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Activo
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Status strip + sync toggles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[11px] font-semibold text-slate-500">Cache Local (IndexedDB)</p>
          <p className="text-xs font-bold text-slate-900 mt-1">
            {localCacheMeta
              ? `${formatShortDate(localCacheMeta.savedAtIso)} · ${formatBytes(localCacheMeta.sizeBytes)}`
              : 'Sem snapshot local'}
          </p>
          {localCacheMeta && (
            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => void handleDownloadIdbCache()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-900 hover:underline"
              >
                <Download className="w-3 h-3" /> Descarregar
              </button>
              {isSuperiorAdmin && (
                <button
                  type="button"
                  disabled={busyRestoreKey === 'idb'}
                  onClick={() => void handleRestoreFromIdbCache()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" /> Restaurar
                </button>
              )}
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[11px] font-semibold text-slate-500">Última Cópia Google Drive</p>
          <p className="text-xs font-bold text-slate-900 mt-1">
            {formatShortDate(cfg.lastDriveSyncIso)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Estado Workspace: {workspaceConnected ? 'Ligado' : 'Autorização sob pedido'}
          </p>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[11px] font-semibold text-slate-500">Última Cópia Armaz. Cliente</p>
          <p className="text-xs font-bold text-slate-900 mt-1">
            {formatShortDate(cfg.lastCustomSyncIso)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            {cfg.customKind === 'local_folder'
              ? savedFolderName || cfg.customFolderLabel || 'Nenhuma pasta seleccionada'
              : cfg.customEndpointUrl || 'Nenhum endpoint configurado'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-6 text-xs text-slate-700">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.autoMirrorOnBackup}
            onChange={(e) => setCfg((prev) => ({ ...prev, autoMirrorOnBackup: e.target.checked }))}
            className="rounded border-slate-300 text-blue-900"
          />
          Espelhar automaticamente em cada backup agendado
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.keepTimestampedCopies}
            onChange={(e) => setCfg((prev) => ({ ...prev, keepTimestampedCopies: e.target.checked }))}
            className="rounded border-slate-300 text-blue-900"
          />
          Manter histórico com data/hora além do ficheiro mestre
        </label>
      </div>

      {/* Google Drive Hybrid Configuration */}
      {showDriveCard && (
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CloudUpload className="w-4 h-4 text-emerald-700" />
                Destino Google Drive da Organização
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Mantém o ficheiro-mestre <span className="font-mono">lexxlabora-master-latest.json</span>{' '}
                na pasta privada da aplicação no seu Google Drive.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingDriveFiles}
              onClick={() => void handleLoadDriveFiles()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
            >
              {loadingDriveFiles ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Listar Ficheiros no Drive
            </button>
          </div>

          <div className="max-w-sm">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Subpasta no Google Drive
            </label>
            <input
              type="text"
              value={cfg.driveFolderName}
              onChange={(e) => setCfg((prev) => ({ ...prev, driveFolderName: e.target.value }))}
              placeholder="Dados Híbridos"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>

          {driveFiles.length > 0 && (
            <div className="border border-slate-200 rounded-lg bg-white divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {driveFiles.map((f) => (
                <div
                  key={f.id}
                  className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{f.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {f.folderLabel} · {formatShortDate(f.modifiedTime)} · {formatBytes(f.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      <ExternalLink className="w-3 h-3" /> Abrir
                    </a>
                    {isSuperiorAdmin && (
                      <button
                        type="button"
                        disabled={busyRestoreKey === `drive:${f.id}`}
                        onClick={() => void handleRestoreFromDrive(f)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md disabled:opacity-50"
                      >
                        {busyRestoreKey === `drive:${f.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3" />
                        )}
                        Restaurar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Client-Defined Storage (Local Folder / NAS / OneDrive / Dropbox OR HTTPS/WebDAV) */}
      {showCustomCard && (
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-900" />
              Armazenamento Definido pelo Cliente
            </h4>
            <div className="flex flex-wrap sm:inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs max-w-full">
              <button
                type="button"
                onClick={() => setCfg((prev) => ({ ...prev, customKind: 'local_folder' }))}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  cfg.customKind === 'local_folder'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pasta Local / OneDrive / NAS
              </button>
              <button
                type="button"
                onClick={() => setCfg((prev) => ({ ...prev, customKind: 'https_endpoint' }))}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  cfg.customKind === 'https_endpoint'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Servidor HTTPS / WebDAV
              </button>
            </div>
          </div>

          {cfg.customKind === 'local_folder' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Seleccione uma pasta no seu computador, rede interna (NAS) ou pasta sincronizada do{' '}
                <strong>OneDrive / Dropbox / Nextcloud</strong>. Os ficheiros ficam sob seu controlo directo.
              </p>
              {!folderApiSupported && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Este navegador não suporta gravação directa em pastas. Utilize Google Chrome / Edge / Brave
                  ou recorra aos botões de exportar/importar JSON abaixo.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!folderApiSupported}
                  onClick={() => void handleChooseFolder()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  {savedFolderName ? `Alterar Pasta (${savedFolderName})` : 'Escolher Pasta'}
                </button>
                {savedFolderName && (
                  <>
                    <button
                      type="button"
                      disabled={loadingLocalFiles}
                      onClick={() => void refreshLocalState()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingLocalFiles ? 'animate-spin' : ''}`} />
                      Actualizar Lista
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingAction({ kind: 'disconnect_folder' })}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Desligar Pasta
                    </button>
                  </>
                )}
              </div>

              {localFiles.length > 0 && (
                <div className="border border-slate-200 rounded-lg bg-white divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {localFiles.map((f) => (
                    <div
                      key={f.name}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{f.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatShortDate(f.lastModified)} · {formatBytes(f.sizeBytes)}
                        </p>
                      </div>
                      {isSuperiorAdmin && (
                        <button
                          type="button"
                          disabled={busyRestoreKey === `local:${f.name}`}
                          onClick={() => void handleRestoreFromLocalFile(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restaurar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    URL Seguro HTTPS (WebDAV, S3 Presigned, Nextcloud ou Webhook)
                  </label>
                  <input
                    type="url"
                    value={cfg.customEndpointUrl}
                    onChange={(e) =>
                      setCfg((prev) => ({ ...prev, customEndpointUrl: e.target.value }))
                    }
                    placeholder="https://storage.suaempresa.ao/lexxlabora/master.json"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Método HTTP</label>
                  <select
                    value={cfg.customHttpMethod}
                    onChange={(e) =>
                      setCfg((prev) => ({
                        ...prev,
                        customHttpMethod: e.target.value === 'POST' ? 'POST' : 'PUT',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="PUT">PUT (WebDAV / S3)</option>
                    <option value="POST">POST (Webhook / API)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cabeçalho Authorization (apenas nesta sessão — nunca guardado na nuvem ou disco)
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  value={customAuthHeader}
                  onChange={(e) => setCustomAuthHeader(e.target.value)}
                  placeholder="Bearer ... ou Basic ... (opcional)"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testingEndpoint || !cfg.customEndpointUrl.trim()}
                  onClick={() => void handleTestEndpoint()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                >
                  {testingEndpoint ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  Testar Ligação
                </button>
                {isSuperiorAdmin && (
                  <button
                    type="button"
                    disabled={busyRestoreKey === 'endpoint' || !cfg.customEndpointUrl.trim()}
                    onClick={() => void handleRestoreFromEndpoint()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg disabled:opacity-50"
                  >
                    {busyRestoreKey === 'endpoint' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    Ler &amp; Restaurar do Servidor
                  </button>
                )}
              </div>

              {endpointTestResult && (
                <p
                  className={`text-xs px-3 py-2 rounded-lg border ${
                    endpointTestResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {endpointTestResult.msg}
                </p>
              )}

              <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                Protecção SSRF activa no servidor: apenas ligações HTTPS públicas são aceites e tokens
                de acesso permanecem exclusivamente em memória.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Confirmation modal for overwriting Drive/external files or disconnecting folder */}
      <Modal
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        title={
          pendingAction?.kind === 'disconnect_folder'
            ? 'Desligar Pasta Local'
            : 'Confirmar Sincronização Híbrida'
        }
        size="sm"
      >
        {pendingAction?.kind === 'sync_overwrite' ? (
          <div className="space-y-4 text-xs text-slate-700">
            <p className="leading-relaxed">
              Esta acção vai recolher todos os dados actuais da organização e{' '}
              <strong>actualizar o ficheiro-mestre</strong> (
              <span className="font-mono">lexxlabora-master-latest.json</span>) na cache local e nos
              destinos configurados para o modo <strong>{cfg.mode}</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingAction(null);
                  void executeHybridSync();
                }}
                className="px-4 py-2 font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                Confirmar Sincronização
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs text-slate-700">
            <p className="leading-relaxed">
              Pretende desligar a pasta <strong>{savedFolderName}</strong> da sincronização? Os
              ficheiros já guardados na pasta não serão eliminados.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  setPendingAction(null);
                  await clearClientDirectory(workspaceOwnerId);
                  setSavedFolderName('');
                  setLocalFiles([]);
                  setCfg((prev) => ({ ...prev, customFolderLabel: '' }));
                }}
                className="px-4 py-2 font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg"
              >
                Desligar Pasta
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
};
