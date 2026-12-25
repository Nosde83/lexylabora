import releaseNotesData from '../config/release-notes.json';
import type { PwaEnvironment } from './pwaIsolation';

export type ReleaseChangeKind = 'corrigido' | 'actualizado';

export interface ReleaseChangeItem {
  kind: ReleaseChangeKind;
  text: string;
}

export interface AppReleaseNotes {
  releaseId: string;
  versionLabel: string;
  releaseDate: string;
  summary: string;
  adminChanges: ReleaseChangeItem[];
  workerChanges: ReleaseChangeItem[];
}

function normalizeChangeList(raw: unknown): ReleaseChangeItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ReleaseChangeItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim() : '';
    if (!text) continue;
    const kind: ReleaseChangeKind = obj.kind === 'corrigido' ? 'corrigido' : 'actualizado';
    items.push({ kind, text });
  }
  return items;
}

export function normalizeReleaseNotes(
  raw: unknown,
  fallback: AppReleaseNotes = CURRENT_RELEASE_NOTES
): AppReleaseNotes {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const releaseId =
    typeof obj.releaseId === 'string' && obj.releaseId.trim()
      ? obj.releaseId.trim()
      : fallback.releaseId;
  const versionLabel =
    typeof obj.versionLabel === 'string' && obj.versionLabel.trim()
      ? obj.versionLabel.trim()
      : fallback.versionLabel;
  const releaseDate =
    typeof obj.releaseDate === 'string' && obj.releaseDate.trim()
      ? obj.releaseDate.trim()
      : fallback.releaseDate;
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : fallback.summary;
  const adminChanges = normalizeChangeList(obj.adminChanges);
  const workerChanges = normalizeChangeList(obj.workerChanges);

  return {
    releaseId,
    versionLabel,
    releaseDate,
    summary,
    adminChanges: adminChanges.length > 0 ? adminChanges : fallback.adminChanges,
    workerChanges: workerChanges.length > 0 ? workerChanges : fallback.workerChanges,
  };
}

export const CURRENT_RELEASE_NOTES: AppReleaseNotes = {
  releaseId: String(releaseNotesData.releaseId || '2026.12.23.1'),
  versionLabel: String(releaseNotesData.versionLabel || 'v2.12.2'),
  releaseDate: String(releaseNotesData.releaseDate || ''),
  summary: String(releaseNotesData.summary || ''),
  adminChanges: normalizeChangeList(releaseNotesData.adminChanges),
  workerChanges: normalizeChangeList(releaseNotesData.workerChanges),
};

export function getChangesForEnvironment(
  notes: AppReleaseNotes,
  env: PwaEnvironment
): ReleaseChangeItem[] {
  return env === 'worker' ? notes.workerChanges : notes.adminChanges;
}
