import type { DriveDocumentJob, DriveExportFormat } from './googleDrive';

export type DriveArchiveSyncMode = 'on_issue' | 'periodic';
export type DriveArchiveCadenceHours = 1 | 6 | 12 | 24;

export interface DriveArchiveConfig {
  autoArchiveEnabled: boolean;
  syncMode: DriveArchiveSyncMode;
  cadenceHours: DriveArchiveCadenceHours;
  format: DriveExportFormat;
  includeWarnings: boolean;
  includeProcesses: boolean;
  includeHrDocuments: boolean;
  lastAutoArchiveAtIso: string;
  updatedAtIso: string;
}

export interface DriveSyncedJobEntry {
  jobId: string;
  fingerprint: string;
  archivedAtIso: string;
  fileNames: string[];
  webViewLink?: string;
}

export interface DriveSyncHistoryItem {
  id: string;
  timestampIso: string;
  mode: 'manual' | 'auto';
  uploadedCount: number;
  failedCount: number;
  folderLink?: string;
  note: string;
}

export const DEFAULT_DRIVE_ARCHIVE_CONFIG: DriveArchiveConfig = {
  autoArchiveEnabled: false,
  syncMode: 'on_issue',
  cadenceHours: 6,
  format: 'pdf',
  includeWarnings: true,
  includeProcesses: true,
  includeHrDocuments: true,
  lastAutoArchiveAtIso: '',
  updatedAtIso: '',
};

const DRIVE_CONFIG_STORAGE_PREFIX = 'lexlabora_drive_cfg_v1_';
const DRIVE_LEDGER_STORAGE_PREFIX = 'lexlabora_drive_ledger_v1_';
const DRIVE_HISTORY_STORAGE_PREFIX = 'lexlabora_drive_history_v1_';
const DRIVE_ARCHIVE_UPDATED_EVENT = 'lexlabora:drive-archive-updated';

function emitDriveArchiveUpdated(ownerId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(DRIVE_ARCHIVE_UPDATED_EVENT, { detail: { ownerId } }));
  } catch {
    // ignore dispatch errors
  }
}

export function subscribeDriveArchiveUpdates(
  ownerId: string,
  callback: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<{ ownerId?: string }>).detail;
    if (!detail?.ownerId || detail.ownerId === ownerId) {
      callback();
    }
  };
  window.addEventListener(DRIVE_ARCHIVE_UPDATED_EVENT, handler);
  return () => window.removeEventListener(DRIVE_ARCHIVE_UPDATED_EVENT, handler);
}

export function parseDriveArchiveConfigJson(raw?: string | null): DriveArchiveConfig {
  if (!raw || typeof raw !== 'string') {
    return { ...DEFAULT_DRIVE_ARCHIVE_CONFIG };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<DriveArchiveConfig>;
    const cadence: DriveArchiveCadenceHours =
      parsed.cadenceHours === 1 ||
      parsed.cadenceHours === 6 ||
      parsed.cadenceHours === 12 ||
      parsed.cadenceHours === 24
        ? parsed.cadenceHours
        : 6;
    const format: DriveExportFormat =
      parsed.format === 'pdf' || parsed.format === 'docx' || parsed.format === 'both'
        ? parsed.format
        : 'pdf';
    const syncMode: DriveArchiveSyncMode =
      parsed.syncMode === 'periodic' ? 'periodic' : 'on_issue';
    return {
      autoArchiveEnabled: Boolean(parsed.autoArchiveEnabled),
      syncMode,
      cadenceHours: cadence,
      format,
      includeWarnings: parsed.includeWarnings !== false,
      includeProcesses: parsed.includeProcesses !== false,
      includeHrDocuments: parsed.includeHrDocuments !== false,
      lastAutoArchiveAtIso:
        typeof parsed.lastAutoArchiveAtIso === 'string' ? parsed.lastAutoArchiveAtIso : '',
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : '',
    };
  } catch {
    return { ...DEFAULT_DRIVE_ARCHIVE_CONFIG };
  }
}

export function serializeDriveArchiveConfig(cfg: DriveArchiveConfig): string {
  return JSON.stringify({
    ...cfg,
    updatedAtIso: cfg.updatedAtIso || new Date().toISOString(),
  });
}

export function readLocalDriveArchiveConfig(ownerId: string): DriveArchiveConfig {
  if (!ownerId || typeof window === 'undefined') {
    return { ...DEFAULT_DRIVE_ARCHIVE_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(`${DRIVE_CONFIG_STORAGE_PREFIX}${ownerId}`);
    return parseDriveArchiveConfigJson(raw);
  } catch {
    return { ...DEFAULT_DRIVE_ARCHIVE_CONFIG };
  }
}

export function writeLocalDriveArchiveConfig(ownerId: string, cfg: DriveArchiveConfig): void {
  if (!ownerId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${DRIVE_CONFIG_STORAGE_PREFIX}${ownerId}`,
      serializeDriveArchiveConfig(cfg)
    );
    emitDriveArchiveUpdated(ownerId);
  } catch {
    // ignore quota errors
  }
}

export function resolveDriveArchiveConfig(
  ownerId: string,
  settingsJson?: string | null
): DriveArchiveConfig {
  if (settingsJson && settingsJson.trim()) {
    return parseDriveArchiveConfigJson(settingsJson);
  }
  return readLocalDriveArchiveConfig(ownerId);
}

function hashStringFnv1a(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeDriveJobFingerprint(
  job: DriveDocumentJob,
  format: DriveExportFormat
): string {
  const opts = job.exportOptions;
  const content = opts.content || '';
  const sample = `${content.length}:${content.slice(0, 240)}|${content.slice(-240)}`;
  const raw = [
    job.id,
    format,
    opts.documentTitle || '',
    opts.referenceCode || '',
    opts.issuedDate || '',
    opts.employeeName || '',
    sample,
  ].join('::');
  return `${content.length}_${hashStringFnv1a(raw)}`;
}

export function filterJobsByArchiveConfig(
  jobs: DriveDocumentJob[],
  config: Pick<DriveArchiveConfig, 'includeWarnings' | 'includeProcesses' | 'includeHrDocuments'>
): DriveDocumentJob[] {
  return jobs.filter((job) => {
    if (job.id.startsWith('warn-')) return config.includeWarnings;
    if (job.id.startsWith('pd-')) return config.includeProcesses;
    if (job.id.startsWith('hrdoc-')) return config.includeHrDocuments;
    return true;
  });
}

export function getDriveArchiveLedger(ownerId: string): Record<string, DriveSyncedJobEntry> {
  if (!ownerId || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${DRIVE_LEDGER_STORAGE_PREFIX}${ownerId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DriveSyncedJobEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markDriveJobsSynced(ownerId: string, entries: DriveSyncedJobEntry[]): void {
  if (!ownerId || typeof window === 'undefined' || entries.length === 0) return;
  try {
    const ledger = getDriveArchiveLedger(ownerId);
    for (const entry of entries) {
      ledger[entry.jobId] = entry;
    }
    window.localStorage.setItem(`${DRIVE_LEDGER_STORAGE_PREFIX}${ownerId}`, JSON.stringify(ledger));
    emitDriveArchiveUpdated(ownerId);
  } catch {
    // ignore quota errors
  }
}

export function clearDriveArchiveLedger(ownerId: string): void {
  if (!ownerId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${DRIVE_LEDGER_STORAGE_PREFIX}${ownerId}`);
    emitDriveArchiveUpdated(ownerId);
  } catch {
    // ignore storage errors
  }
}

export function partitionDriveJobsBySyncStatus(
  ownerId: string,
  jobs: DriveDocumentJob[],
  format: DriveExportFormat
): { pending: DriveDocumentJob[]; synced: DriveDocumentJob[] } {
  const ledger = getDriveArchiveLedger(ownerId);
  const pending: DriveDocumentJob[] = [];
  const synced: DriveDocumentJob[] = [];
  for (const job of jobs) {
    const fp = computeDriveJobFingerprint(job, format);
    const existing = ledger[job.id];
    if (existing && existing.fingerprint === fp) {
      synced.push(job);
    } else {
      pending.push(job);
    }
  }
  return { pending, synced };
}

export function getDriveSyncHistory(ownerId: string): DriveSyncHistoryItem[] {
  if (!ownerId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${DRIVE_HISTORY_STORAGE_PREFIX}${ownerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DriveSyncHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export function appendDriveSyncHistory(
  ownerId: string,
  item: Omit<DriveSyncHistoryItem, 'id'>
): DriveSyncHistoryItem[] {
  if (!ownerId || typeof window === 'undefined') return [];
  const existing = getDriveSyncHistory(ownerId);
  const entry: DriveSyncHistoryItem = {
    id: `drv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ...item,
  };
  const next = [entry, ...existing].slice(0, 25);
  try {
    window.localStorage.setItem(`${DRIVE_HISTORY_STORAGE_PREFIX}${ownerId}`, JSON.stringify(next));
    emitDriveArchiveUpdated(ownerId);
  } catch {
    // ignore quota errors
  }
  return next;
}

export function getLastAutoDriveTimestampMs(
  ownerId: string,
  config: DriveArchiveConfig
): number {
  const fromCfg = config.lastAutoArchiveAtIso ? Date.parse(config.lastAutoArchiveAtIso) : 0;
  const history = getDriveSyncHistory(ownerId);
  const fromHist = history[0]?.timestampIso ? Date.parse(history[0].timestampIso) : 0;
  return Math.max(Number.isFinite(fromCfg) ? fromCfg : 0, Number.isFinite(fromHist) ? fromHist : 0);
}
