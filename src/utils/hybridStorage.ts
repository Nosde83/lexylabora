import {
  ensureDriveFolder,
  getRootDriveFolderName,
  uploadBlobToDrive,
  type DriveFolderInfo,
  type DriveUploadResult,
} from './googleDrive';
import type { WorkspaceBackupSnapshot } from './backupService';

export type HybridStorageMode =
  | 'google_cloud'
  | 'hybrid_drive'
  | 'hybrid_custom'
  | 'client_only';

export type CustomStorageKind = 'local_folder' | 'https_endpoint';
export type CustomHttpMethod = 'PUT' | 'POST';

export interface HybridStorageConfig {
  mode: HybridStorageMode;
  autoMirrorOnBackup: boolean;
  keepTimestampedCopies: boolean;
  driveFolderName: string;
  customKind: CustomStorageKind;
  customEndpointUrl: string;
  customHttpMethod: CustomHttpMethod;
  customFolderLabel: string;
  lastCloudSyncIso: string;
  lastDriveSyncIso: string;
  lastCustomSyncIso: string;
  lastLocalCacheIso: string;
  updatedAtIso: string;
}

export const DEFAULT_HYBRID_STORAGE_CONFIG: HybridStorageConfig = {
  mode: 'google_cloud',
  autoMirrorOnBackup: true,
  keepTimestampedCopies: true,
  driveFolderName: 'Dados Híbridos',
  customKind: 'local_folder',
  customEndpointUrl: '',
  customHttpMethod: 'PUT',
  customFolderLabel: '',
  lastCloudSyncIso: '',
  lastDriveSyncIso: '',
  lastCustomSyncIso: '',
  lastLocalCacheIso: '',
  updatedAtIso: '',
};

export interface DriveHybridFileItem {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes: number;
  webViewLink: string;
  folderLabel: string;
}

export interface LocalFolderFileItem {
  name: string;
  lastModified: number;
  sizeBytes: number;
}

export interface HybridLocalCacheMeta {
  ownerId: string;
  savedAtIso: string;
  sizeBytes: number;
  checksum: string;
  sourceLabel: string;
}

const HYBRID_CFG_LOCAL_PREFIX = 'lexxlabora_hybrid_storage_v1_';
const MASTER_SNAPSHOT_FILENAME = 'lexxlabora-master-latest.json';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

// IndexedDB stores both the full lossless local snapshot cache AND the FileSystemDirectoryHandle
const IDB_NAME = 'lexxlabora_hybrid_storage_db_v1';
const IDB_VERSION = 1;
const IDB_HANDLES_STORE = 'dir_handles';
const IDB_SNAPSHOTS_STORE = 'snapshots';

function openHybridDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_HANDLES_STORE)) {
        idb.createObjectStore(IDB_HANDLES_STORE);
      }
      if (!idb.objectStoreNames.contains(IDB_SNAPSHOTS_STORE)) {
        idb.createObjectStore(IDB_SNAPSHOTS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Erro ao abrir base local IndexedDB.'));
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const idb = await openHybridDb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error || new Error('Erro ao ler dados locais.'));
  });
}

async function idbSet<T>(storeName: string, key: string, value: T): Promise<void> {
  const idb = await openHybridDb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Erro ao gravar dados locais.'));
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const idb = await openHybridDb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Erro ao remover dados locais.'));
  });
}

export function sanitizeHybridStorageConfig(raw: unknown): HybridStorageConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_HYBRID_STORAGE_CONFIG };
  }
  const src = raw as Partial<HybridStorageConfig>;
  const mode: HybridStorageMode =
    src.mode === 'google_cloud' ||
    src.mode === 'hybrid_drive' ||
    src.mode === 'hybrid_custom' ||
    src.mode === 'client_only'
      ? src.mode
      : 'google_cloud';
  const customKind: CustomStorageKind =
    src.customKind === 'https_endpoint' ? 'https_endpoint' : 'local_folder';
  const customHttpMethod: CustomHttpMethod = src.customHttpMethod === 'POST' ? 'POST' : 'PUT';
  const cleanUrl =
    typeof src.customEndpointUrl === 'string' && src.customEndpointUrl.trim().startsWith('https://')
      ? src.customEndpointUrl.trim().slice(0, 320)
      : '';
  const cleanFolderName =
    typeof src.driveFolderName === 'string' && src.driveFolderName.trim()
      ? src.driveFolderName.trim().slice(0, 60)
      : 'Dados Híbridos';

  return {
    mode,
    autoMirrorOnBackup: src.autoMirrorOnBackup !== false,
    keepTimestampedCopies: src.keepTimestampedCopies !== false,
    driveFolderName: cleanFolderName,
    customKind,
    customEndpointUrl: cleanUrl,
    customHttpMethod,
    customFolderLabel:
      typeof src.customFolderLabel === 'string' ? src.customFolderLabel.trim().slice(0, 120) : '',
    lastCloudSyncIso: typeof src.lastCloudSyncIso === 'string' ? src.lastCloudSyncIso : '',
    lastDriveSyncIso: typeof src.lastDriveSyncIso === 'string' ? src.lastDriveSyncIso : '',
    lastCustomSyncIso: typeof src.lastCustomSyncIso === 'string' ? src.lastCustomSyncIso : '',
    lastLocalCacheIso: typeof src.lastLocalCacheIso === 'string' ? src.lastLocalCacheIso : '',
    updatedAtIso: typeof src.updatedAtIso === 'string' ? src.updatedAtIso : '',
  };
}

export function readLocalHybridStorageConfig(ownerId: string): HybridStorageConfig {
  if (!ownerId || typeof window === 'undefined') {
    return { ...DEFAULT_HYBRID_STORAGE_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(`${HYBRID_CFG_LOCAL_PREFIX}${ownerId}`);
    if (raw) {
      return sanitizeHybridStorageConfig(JSON.parse(raw));
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_HYBRID_STORAGE_CONFIG };
}

export function writeLocalHybridStorageConfig(ownerId: string, cfg: HybridStorageConfig): void {
  if (!ownerId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${HYBRID_CFG_LOCAL_PREFIX}${ownerId}`,
      JSON.stringify({ ...cfg, updatedAtIso: cfg.updatedAtIso || new Date().toISOString() })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function isHybridModeUsingDrive(mode: HybridStorageMode): boolean {
  return mode === 'hybrid_drive';
}

export function isHybridModeUsingCustom(mode: HybridStorageMode): boolean {
  return mode === 'hybrid_custom';
}

export function isHybridModeUsingCloud(mode: HybridStorageMode): boolean {
  return mode !== 'client_only';
}

// ---------------------------------------------------------------------------
// 1. IndexedDB Full Lossless Local Snapshot Cache
// ---------------------------------------------------------------------------

export async function saveLocalHybridSnapshot(
  ownerId: string,
  payloadJson: string,
  checksum: string,
  sourceLabel = 'Cópia local Lexylabora'
): Promise<HybridLocalCacheMeta> {
  const savedAtIso = new Date().toISOString();
  const sizeBytes = new TextEncoder().encode(payloadJson).length;
  const meta: HybridLocalCacheMeta = {
    ownerId,
    savedAtIso,
    sizeBytes,
    checksum,
    sourceLabel,
  };
  await idbSet(IDB_SNAPSHOTS_STORE, ownerId, { meta, payloadJson });
  return meta;
}

export async function loadLocalHybridSnapshot(
  ownerId: string
): Promise<{ meta: HybridLocalCacheMeta; payloadJson: string } | null> {
  if (!ownerId) return null;
  try {
    return await idbGet<{ meta: HybridLocalCacheMeta; payloadJson: string }>(
      IDB_SNAPSHOTS_STORE,
      ownerId
    );
  } catch {
    return null;
  }
}

export async function clearLocalHybridSnapshot(ownerId: string): Promise<void> {
  if (!ownerId) return;
  try {
    await idbDelete(IDB_SNAPSHOTS_STORE, ownerId);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// 2. Google Drive Hybrid Mirror (reuses drive.file scope via googleDrive.ts)
// ---------------------------------------------------------------------------

export async function syncSnapshotToGoogleDriveHybrid(params: {
  accessToken: string;
  companyName: string;
  folderName?: string;
  payloadJson: string;
  checksum: string;
  keepTimestampedCopy?: boolean;
}): Promise<{
  rootFolder: DriveFolderInfo;
  hybridFolder: DriveFolderInfo;
  masterFile: DriveUploadResult;
  archiveFile?: DriveUploadResult;
}> {
  const {
    accessToken,
    companyName,
    folderName = 'Dados Híbridos',
    payloadJson,
    checksum,
    keepTimestampedCopy = true,
  } = params;
  const rootName = getRootDriveFolderName(companyName);
  const rootFolder = await ensureDriveFolder(accessToken, rootName);
  const hybridFolder = await ensureDriveFolder(accessToken, folderName || 'Dados Híbridos', rootFolder.id);
  const blob = new Blob([payloadJson], { type: 'application/json;charset=utf-8' });

  const masterFile = await uploadBlobToDrive(accessToken, {
    blob,
    filename: MASTER_SNAPSHOT_FILENAME,
    mimeType: 'application/json',
    folderId: hybridFolder.id,
    description: `Espelho híbrido mestre Lexylabora — SHA-256: ${checksum}`,
  });

  let archiveFile: DriveUploadResult | undefined;
  if (keepTimestampedCopy) {
    const datePart = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    archiveFile = await uploadBlobToDrive(accessToken, {
      blob,
      filename: `lexxlabora-hybrid-${datePart}.json`,
      mimeType: 'application/json',
      folderId: hybridFolder.id,
      description: `Cópia histórica híbrida Lexylabora — SHA-256: ${checksum}`,
    });
  }

  return { rootFolder, hybridFolder, masterFile, archiveFile };
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function listGoogleDriveHybridSnapshots(params: {
  accessToken: string;
  companyName: string;
  folderName?: string;
}): Promise<DriveHybridFileItem[]> {
  const { accessToken, companyName, folderName = 'Dados Híbridos' } = params;
  const rootName = getRootDriveFolderName(companyName);
  const rootFolder = await ensureDriveFolder(accessToken, rootName);

  const foldersToCheck = [
    { name: folderName || 'Dados Híbridos', label: folderName || 'Dados Híbridos' },
    { name: 'Backups Corporativos', label: 'Backups Corporativos' },
  ];

  const items: DriveHybridFileItem[] = [];
  for (const folderMeta of foldersToCheck) {
    const folder = await ensureDriveFolder(accessToken, folderMeta.name, rootFolder.id);
    const q = `'${escapeDriveQuery(folder.id)}' in parents and trashed = false and mimeType = 'application/json'`;
    const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
      q
    )}&orderBy=modifiedTime%20desc&pageSize=25&fields=files(id,name,modifiedTime,size,webViewLink)`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) {
      if (resp.status === 401 || resp.status === 403) {
        throw new Error('AUTH_REQUIRED:Autorização do Google Drive expirada ou insuficiente.');
      }
      continue;
    }
    const data = (await resp.json().catch(() => ({}))) as {
      files?: Array<{
        id: string;
        name: string;
        modifiedTime?: string;
        size?: string;
        webViewLink?: string;
      }>;
    };
    for (const f of data.files || []) {
      items.push({
        id: f.id,
        name: f.name,
        modifiedTime: f.modifiedTime || '',
        sizeBytes: Number(f.size || 0),
        webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
        folderLabel: folderMeta.label,
      });
    }
  }

  return items.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
}

export async function downloadSnapshotFromGoogleDrive(
  accessToken: string,
  fileId: string
): Promise<string> {
  const resp = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('AUTH_REQUIRED:Reautorize o Google Drive para descarregar este ficheiro.');
    }
    throw new Error(`Erro ao ler ficheiro do Google Drive (HTTP ${resp.status}).`);
  }
  return resp.text();
}

// ---------------------------------------------------------------------------
// 3. Client-Defined Local Folder / NAS / OneDrive / Dropbox (File System API)
// ---------------------------------------------------------------------------

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
};

export function isLocalFolderApiSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function';
}

export async function pickClientDirectory(ownerId: string): Promise<string> {
  const w = window as DirectoryPickerWindow;
  if (typeof w.showDirectoryPicker !== 'function') {
    throw new Error(
      'Este navegador não suporta acesso directo a pastas locais (use Google Chrome, Edge ou Brave, ou exporte/importe o ficheiro JSON manualmente).'
    );
  }
  const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
  await idbSet(IDB_HANDLES_STORE, ownerId, handle);
  return handle.name || 'Pasta seleccionada';
}

async function getAuthorizedDirHandle(
  ownerId: string,
  requestPermission = true
): Promise<FileSystemDirectoryHandle | null> {
  const handle = await idbGet<FileSystemDirectoryHandle>(IDB_HANDLES_STORE, ownerId);
  if (!handle) return null;
  const h = handle as FileSystemDirectoryHandle & {
    queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
    requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  };
  if (typeof h.queryPermission === 'function') {
    const current = await h.queryPermission({ mode: 'readwrite' });
    if (current === 'granted') return handle;
    if (requestPermission && typeof h.requestPermission === 'function') {
      const requested = await h.requestPermission({ mode: 'readwrite' });
      if (requested === 'granted') return handle;
    }
    return null;
  }
  return handle;
}

export async function getSavedClientDirectoryName(ownerId: string): Promise<string> {
  try {
    const handle = await idbGet<FileSystemDirectoryHandle>(IDB_HANDLES_STORE, ownerId);
    return handle?.name || '';
  } catch {
    return '';
  }
}

export async function clearClientDirectory(ownerId: string): Promise<void> {
  try {
    await idbDelete(IDB_HANDLES_STORE, ownerId);
  } catch {
    // ignore
  }
}

async function writeTextFileToDir(
  dirHandle: FileSystemDirectoryHandle,
  filename: string,
  content: string
): Promise<void> {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function syncSnapshotToClientDirectory(params: {
  ownerId: string;
  payloadJson: string;
  keepTimestampedCopy?: boolean;
}): Promise<{ folderName: string; filesWritten: string[] }> {
  const dirHandle = await getAuthorizedDirHandle(params.ownerId, true);
  if (!dirHandle) {
    throw new Error(
      'Nenhuma pasta autorizada encontrada. Clique em «Escolher Pasta» (computador, OneDrive, Dropbox ou NAS) antes de sincronizar.'
    );
  }
  const filesWritten: string[] = [];
  await writeTextFileToDir(dirHandle, MASTER_SNAPSHOT_FILENAME, params.payloadJson);
  filesWritten.push(MASTER_SNAPSHOT_FILENAME);

  if (params.keepTimestampedCopy !== false) {
    const datePart = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const histName = `lexxlabora-local-${datePart}.json`;
    await writeTextFileToDir(dirHandle, histName, params.payloadJson);
    filesWritten.push(histName);
  }

  return { folderName: dirHandle.name || 'Pasta do Cliente', filesWritten };
}

export async function listClientDirectorySnapshots(ownerId: string): Promise<LocalFolderFileItem[]> {
  const dirHandle = await getAuthorizedDirHandle(ownerId, false);
  if (!dirHandle) return [];
  const entries: LocalFolderFileItem[] = [];
  const iter = (dirHandle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
  for await (const entry of iter) {
    if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.json')) {
      const file = await (entry as FileSystemFileHandle).getFile();
      entries.push({
        name: file.name,
        lastModified: file.lastModified,
        sizeBytes: file.size,
      });
    }
  }
  return entries.sort((a, b) => b.lastModified - a.lastModified);
}

export async function readSnapshotFromClientDirectory(
  ownerId: string,
  filename: string
): Promise<string> {
  const dirHandle = await getAuthorizedDirHandle(ownerId, true);
  if (!dirHandle) {
    throw new Error('Permissão da pasta local expirada. Volte a seleccionar a pasta.');
  }
  const fileHandle = await dirHandle.getFileHandle(filename);
  const file = await fileHandle.getFile();
  return file.text();
}

// ---------------------------------------------------------------------------
// 4. Customer-Defined HTTPS / WebDAV / Webhook Endpoint (SSRF-Hardened Server Proxy)
// ---------------------------------------------------------------------------

export async function testCustomRemoteStorageEndpoint(params: {
  endpointUrl: string;
  method: CustomHttpMethod;
  authHeader?: string;
}): Promise<{ ok: boolean; status: number; message: string }> {
  const resp = await fetch('/api/storage/custom-sync/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpointUrl: params.endpointUrl.trim(),
      method: params.method,
      authHeader: params.authHeader?.trim() || undefined,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: number;
    message?: string;
    error?: string;
  };
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      message: data.error || data.message || 'Falha ao testar o servidor remoto.',
    };
  }
  return {
    ok: Boolean(data.ok),
    status: data.status ?? resp.status,
    message: data.message || 'Ligação validada com sucesso.',
  };
}

export async function pushSnapshotToCustomEndpoint(params: {
  endpointUrl: string;
  method: CustomHttpMethod;
  payloadJson: string;
  checksum: string;
  ownerId: string;
  authHeader?: string;
}): Promise<{ ok: boolean; status: number; message: string }> {
  const resp = await fetch('/api/storage/custom-sync/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpointUrl: params.endpointUrl.trim(),
      method: params.method,
      payloadJson: params.payloadJson,
      checksum: params.checksum,
      ownerId: params.ownerId,
      authHeader: params.authHeader?.trim() || undefined,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: number;
    message?: string;
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || data.message || `Falha ao enviar para o endpoint (HTTP ${resp.status}).`);
  }
  return {
    ok: true,
    status: data.status ?? resp.status,
    message: data.message || 'Snapshot sincronizado no armazenamento remoto.',
  };
}

export async function pullSnapshotFromCustomEndpoint(params: {
  endpointUrl: string;
  authHeader?: string;
}): Promise<string> {
  const resp = await fetch('/api/storage/custom-sync/pull', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpointUrl: params.endpointUrl.trim(),
      authHeader: params.authHeader?.trim() || undefined,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    payloadJson?: string;
    error?: string;
  };
  if (!resp.ok || typeof data.payloadJson !== 'string') {
    throw new Error(data.error || `Não foi possível ler dados do endpoint (HTTP ${resp.status}).`);
  }
  return data.payloadJson;
}

export function extractSnapshotMetaSummary(snapshot: WorkspaceBackupSnapshot): {
  employees: number;
  processes: number;
  warnings: number;
  hrDocuments: number;
} {
  return {
    employees: snapshot.employees?.length ?? 0,
    processes: snapshot.processes?.length ?? 0,
    warnings: snapshot.warnings?.length ?? 0,
    hrDocuments: snapshot.hrDocuments?.length ?? 0,
  };
}
