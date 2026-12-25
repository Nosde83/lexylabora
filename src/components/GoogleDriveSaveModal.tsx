import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleWorkspace,
  clearCachedWorkspaceToken,
  disconnectGoogleWorkspace,
  ensureWorkspaceGmailToken,
  useGoogleWorkspaceConnected,
} from '../firebase';
import type { AppLanguage } from '../types';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';
import {
  getRootDriveFolderName,
  saveDocumentsToDrive,
  type DriveBackupSummary,
  type DriveDocumentJob,
  type DriveExportFormat,
} from '../utils/googleDrive';
import { Modal } from './Modal';

interface DriveModalText {
  titleSingle: string;
  titleBulk: string;
  subtitle: string;
  accountLabel: string;
  folderLabel: string;
  formatLabel: string;
  formatPdf: string;
  formatDocx: string;
  formatBoth: string;
  documentsToSave: string;
  moreItems: string;
  connectNotice: string;
  connectButton: string;
  connecting: string;
  confirmNotice: string;
  confirmBtn: string;
  savingBtn: string;
  cancelBtn: string;
  closeBtn: string;
  successTitle: string;
  successSummary: string;
  openDriveFolder: string;
  openDriveFile: string;
  emptyDocs: string;
  uploadingStep: string;
  reauthNeeded: string;
}

const BASE_DRIVE_UI: Record<Exclude<AppLanguage, 'pt-ao'>, DriveModalText> = {
  pt: {
    titleSingle: 'Gravar Documento no Google Drive',
    titleBulk: 'Gravar Todos os Documentos no Google Drive',
    subtitle: 'Os documentos são organizados automaticamente em pastas da sua empresa no Google Drive.',
    accountLabel: 'Conta Google de Destino (e-mail de cadastro)',
    folderLabel: 'Pasta de Destino no Google Drive',
    formatLabel: 'Formato dos Ficheiros',
    formatPdf: 'PDF (.pdf)',
    formatDocx: 'Word (.docx)',
    formatBoth: 'PDF + Word (Ambos)',
    documentsToSave: 'Documentos a gravar / atualizar',
    moreItems: 'outros documentos',
    connectNotice: 'Autorize o acesso ao Google Drive na sua conta Google para gravar e atualizar os documentos gerados.',
    connectButton: 'Ligar com Google Drive',
    connecting: 'A autorizar...',
    confirmNotice: 'Confirmação obrigatória: os ficheiros listados acima serão criados ou atualizados na sua conta Google Drive.',
    confirmBtn: 'Confirmar e Gravar no Drive',
    savingBtn: 'A gravar no Google Drive...',
    cancelBtn: 'Cancelar',
    closeBtn: 'Fechar',
    successTitle: 'Documentos gravados no Google Drive',
    successSummary: 'ficheiro(s) guardado(s) com sucesso na pasta organizada.',
    openDriveFolder: 'Abrir Pasta no Google Drive',
    openDriveFile: 'Abrir Ficheiro',
    emptyDocs: 'Ainda não existem documentos gerados (advertências ou peças de processos disciplinares) para gravar.',
    uploadingStep: 'A enviar',
    reauthNeeded: 'A autorização do Google Drive expirou ou ainda não foi concedida. Clique em "Ligar com Google Drive" para continuar.',
  },
  en: {
    titleSingle: 'Save Document to Google Drive',
    titleBulk: 'Save All Documents to Google Drive',
    subtitle: 'Documents are automatically organized into company folders in your Google Drive.',
    accountLabel: 'Target Google Account (registered email)',
    folderLabel: 'Destination Folder in Google Drive',
    formatLabel: 'File Format',
    formatPdf: 'PDF (.pdf)',
    formatDocx: 'Word (.docx)',
    formatBoth: 'PDF + Word (Both)',
    documentsToSave: 'Documents to save / update',
    moreItems: 'more documents',
    connectNotice: 'Authorize Google Drive access on your Google account to save and update generated documents.',
    connectButton: 'Connect Google Drive',
    connecting: 'Authorizing...',
    confirmNotice: 'Confirmation required: the files listed above will be created or updated in your Google Drive.',
    confirmBtn: 'Confirm & Save to Drive',
    savingBtn: 'Saving to Google Drive...',
    cancelBtn: 'Cancel',
    closeBtn: 'Close',
    successTitle: 'Saved to Google Drive',
    successSummary: 'file(s) saved successfully in your organized folder.',
    openDriveFolder: 'Open Folder in Google Drive',
    openDriveFile: 'Open File',
    emptyDocs: 'There are no generated documents (warnings or disciplinary process documents) to save yet.',
    uploadingStep: 'Uploading',
    reauthNeeded: 'Google Drive permission is missing or expired. Click "Connect Google Drive" to authorize.',
  },
  fr: {
    titleSingle: 'Enregistrer sur Google Drive',
    titleBulk: 'Enregistrer tous les documents sur Google Drive',
    subtitle: 'Les documents sont classés automatiquement dans des dossiers dédiés sur votre Google Drive.',
    accountLabel: 'Compte Google cible (e-mail inscrit)',
    folderLabel: 'Dossier de destination Google Drive',
    formatLabel: 'Format des fichiers',
    formatPdf: 'PDF (.pdf)',
    formatDocx: 'Word (.docx)',
    formatBoth: 'PDF + Word (Les deux)',
    documentsToSave: 'Documents à enregistrer / mettre à jour',
    moreItems: 'autres documents',
    connectNotice: 'Autorisez l’accès à Google Drive sur votre compte Google pour enregistrer les documents générés.',
    connectButton: 'Connecter Google Drive',
    connecting: 'Autorisation...',
    confirmNotice: 'Confirmation requise : les fichiers ci-dessus seront créés ou mis à jour dans votre Google Drive.',
    confirmBtn: 'Confirmer et Enregistrer',
    savingBtn: 'Enregistrement sur Drive...',
    cancelBtn: 'Annuler',
    closeBtn: 'Fermer',
    successTitle: 'Enregistré sur Google Drive',
    successSummary: 'fichier(s) enregistré(s) avec succès.',
    openDriveFolder: 'Ouvrir le dossier dans Google Drive',
    openDriveFile: 'Ouvrir le fichier',
    emptyDocs: 'Aucun document généré à enregistrer pour le moment.',
    uploadingStep: 'Envoi',
    reauthNeeded: 'L’autorisation Google Drive a expiré. Cliquez sur « Connecter Google Drive ».',
  },
  es: {
    titleSingle: 'Guardar Documento en Google Drive',
    titleBulk: 'Guardar Todos los Documentos en Google Drive',
    subtitle: 'Los documentos se organizan automáticamente en carpetas de su empresa en Google Drive.',
    accountLabel: 'Cuenta Google de destino (correo registrado)',
    folderLabel: 'Carpeta de destino en Google Drive',
    formatLabel: 'Formato de archivos',
    formatPdf: 'PDF (.pdf)',
    formatDocx: 'Word (.docx)',
    formatBoth: 'PDF + Word (Ambos)',
    documentsToSave: 'Documentos a guardar / actualizar',
    moreItems: 'otros documentos',
    connectNotice: 'Autorice el acceso a Google Drive en su cuenta Google para guardar los documentos generados.',
    connectButton: 'Conectar Google Drive',
    connecting: 'Autorizando...',
    confirmNotice: 'Confirmación obligatoria: los archivos listados arriba serán creados o actualizados en su Google Drive.',
    confirmBtn: 'Confirmar y Guardar en Drive',
    savingBtn: 'Guardando en Google Drive...',
    cancelBtn: 'Cancelar',
    closeBtn: 'Cerrar',
    successTitle: 'Documentos guardados en Google Drive',
    successSummary: 'archivo(s) guardado(s) correctamente.',
    openDriveFolder: 'Abrir Carpeta en Google Drive',
    openDriveFile: 'Abrir Archivo',
    emptyDocs: 'Aún no hay documentos generados para guardar.',
    uploadingStep: 'Subiendo',
    reauthNeeded: 'La autorización de Google Drive expiró. Haga clic en «Conectar Google Drive».',
  },
};

const DRIVE_UI: Record<AppLanguage, DriveModalText> = {
  'pt-ao': deepConvertToAngolaPreAO90(BASE_DRIVE_UI.pt),
  ...BASE_DRIVE_UI,
};

interface GoogleDriveSaveModalProps {
  open: boolean;
  onClose: () => void;
  language: AppLanguage;
  companyName: string;
  userEmail?: string;
  jobs: DriveDocumentJob[];
  mode?: 'single' | 'bulk';
  defaultFormat?: DriveExportFormat;
  onArchiveComplete?: (
    jobsSaved: DriveDocumentJob[],
    result: DriveBackupSummary,
    formatUsed: DriveExportFormat
  ) => void;
}

export function GoogleDriveSaveModal({
  open,
  onClose,
  language,
  companyName,
  userEmail,
  jobs,
  mode = 'single',
  defaultFormat = 'pdf',
  onArchiveComplete,
}: GoogleDriveSaveModalProps) {
  const ui = DRIVE_UI[language] || DRIVE_UI.pt;
  const resolvedEmail = userEmail || auth.currentUser?.email || '';

  const [format, setFormat] = useState<DriveExportFormat>(defaultFormat);
  const hasToken = useGoogleWorkspaceConnected();
  const [connecting, setConnecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; label: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<DriveBackupSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormat(defaultFormat);
    setConnecting(false);
    setUploading(false);
    setProgress(null);
    setError(null);
    setSummary(null);
  }, [open, defaultFormat]);

  const handleConnectDrive = async () => {
    setConnecting(true);
    setError(null);
    try {
      const res = await authorizeGoogleWorkspace(resolvedEmail);
      if (!res.accessToken) {
        setError(ui.reauthNeeded);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : ui.reauthNeeded);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectWorkspace = () => {
    disconnectGoogleWorkspace();
    setError(null);
  };

  const handleConfirmUpload = async () => {
    if (jobs.length === 0) {
      setError(ui.emptyDocs);
      return;
    }

    let token: string | null = null;
    try {
      token = await ensureWorkspaceGmailToken(resolvedEmail, true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : ui.reauthNeeded);
      return;
    }
    if (!token) {
      setError(ui.reauthNeeded);
      return;
    }

    setUploading(true);
    setError(null);
    setProgress({ current: 0, total: jobs.length * (format === 'both' ? 2 : 1), label: '' });

    const runSave = (accessToken: string) =>
      saveDocumentsToDrive({
        accessToken,
        companyName,
        jobs,
        format,
        onProgress: (info) => setProgress(info),
      });

    try {
      const result = await runSave(token);
      setSummary(result);
      onArchiveComplete?.(jobs, result, format);
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : 'Erro ao gravar no Google Drive.';
      if (rawMsg.startsWith('AUTH_REQUIRED:')) {
        clearCachedWorkspaceToken();
        try {
          const renewed = await authorizeGoogleWorkspace(resolvedEmail, { silentRenewal: true });
          if (renewed.accessToken) {
            const retried = await runSave(renewed.accessToken);
            setSummary(retried);
            onArchiveComplete?.(jobs, retried, format);
            return;
          }
        } catch {
          // surface reauth message below if silent renewal failed
        }
        setError(ui.reauthNeeded);
      } else {
        setError(rawMsg);
      }
    } finally {
      setUploading(false);
    }
  };

  const rootFolderName = getRootDriveFolderName(companyName);
  const totalFilesPlanned = jobs.length * (format === 'both' ? 2 : 1);
  const previewJobs = jobs.slice(0, 8);
  const remainingCount = Math.max(0, jobs.length - previewJobs.length);

  return (
    <Modal
      open={open}
      onClose={uploading ? () => {} : onClose}
      title={mode === 'bulk' ? ui.titleBulk : ui.titleSingle}
      subtitle={ui.subtitle}
      size="lg"
      footer={
        summary ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <a
              href={summary.rootFolder.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
            >
              <FolderOpen className="w-4 h-4" />
              {ui.openDriveFolder}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              {ui.closeBtn}
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={uploading}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50"
            >
              {ui.cancelBtn}
            </button>
            <button
              type="button"
              disabled={!hasToken || uploading || jobs.length === 0}
              onClick={handleConfirmUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              {uploading ? ui.savingBtn : ui.confirmBtn}
            </button>
          </>
        )
      }
    >
      {summary ? (
        <div className="py-4 space-y-4">
          <div className="text-center space-y-2">
            <CheckCircle2 className="w-11 h-11 text-emerald-600 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">{ui.successTitle}</h3>
            <p className="text-xs text-slate-600">
              <strong className="font-mono tabular-nums text-slate-900">
                {summary.uploadedFiles.length}
              </strong>{' '}
              {ui.successSummary}
            </p>
            <p className="text-xs font-mono text-slate-500">
              {resolvedEmail} · {summary.rootFolder.name}
            </p>
          </div>

          {summary.uploadedFiles.length > 0 && (
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {summary.uploadedFiles.map((file) => (
                <div
                  key={file.id}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="flex items-center gap-2 min-w-0 text-slate-800">
                    <FileText className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                    <span className="truncate">{file.name}</span>
                  </span>
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-900 hover:underline font-medium shrink-0 whitespace-nowrap"
                  >
                    {ui.openDriveFile}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          )}

          {summary.failedItems.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
              {summary.failedItems.map((f, idx) => (
                <p key={idx}>
                  {f.label}: {f.error}
                </p>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Google Drive Authorization Banner (Official Sign-In with Google Style) */}
          {hasToken ? (
            <div className="px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Google Workspace conectado</span>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={handleDisconnectWorkspace}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Desconectar
              </button>
            </div>
          ) : (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-slate-700">
                <HardDrive className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
                <p>{ui.connectNotice}</p>
              </div>
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectDrive}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shadow-xs whitespace-nowrap shrink-0"
              >
                {connecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                {connecting ? ui.connecting : ui.connectButton}
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Account & Destination Folder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-slate-500 mb-0.5">{ui.accountLabel}</p>
              <p className="font-mono font-semibold text-slate-900 truncate">
                {resolvedEmail || '—'}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-slate-500 mb-0.5">{ui.folderLabel}</p>
              <p className="font-medium text-slate-900 truncate flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                <span className="truncate">
                  {rootFolderName}
                  {mode === 'single' && jobs[0]?.subFolderPath?.length
                    ? ` / ${jobs[0].subFolderPath.join(' / ')}`
                    : ''}
                </span>
              </p>
            </div>
          </div>

          {/* Export Format Selector */}
          <div>
            <p className="text-xs font-medium text-slate-700 mb-1.5">{ui.formatLabel}</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'pdf', label: ui.formatPdf },
                  { id: 'docx', label: ui.formatDocx },
                  { id: 'both', label: ui.formatBoth },
                ] as { id: DriveExportFormat; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={uploading}
                  onClick={() => setFormat(opt.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    format === opt.id
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Document Preview List */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">{ui.documentsToSave}</span>
              <span className="font-mono tabular-nums text-slate-500">
                {jobs.length} doc · {totalFilesPlanned} ficheiro(s)
              </span>
            </div>
            {jobs.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg text-center">
                {ui.emptyDocs}
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                {previewJobs.map((job) => (
                  <div
                    key={job.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 bg-white"
                  >
                    <span className="flex items-center gap-2 min-w-0 text-slate-800">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{job.label}</span>
                    </span>
                    <span className="text-[11px] text-slate-500 truncate shrink-0">
                      {job.subFolderPath.join(' / ')}
                    </span>
                  </div>
                ))}
                {remainingCount > 0 && (
                  <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 text-center">
                    + {remainingCount} {ui.moreItems}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Upload Progress */}
          {uploading && progress && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs text-blue-900 font-medium">
                <span className="truncate">
                  {ui.uploadingStep}: {progress.label || '...'}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {progress.current}/{progress.total}
                </span>
              </div>
              <div className="w-full h-1.5 bg-blue-200/70 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-900 transition-all duration-150"
                  style={{
                    width: `${
                      progress.total > 0
                        ? Math.min(100, Math.round((progress.current / progress.total) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Mandatory Explicit Confirmation Notice */}
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="font-medium">{ui.confirmNotice}</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
