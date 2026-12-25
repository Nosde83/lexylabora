import type {
  CompanySettings,
  DisciplinaryProcess,
  HrDocumentRecord,
  TeamMember,
  WarningRecord,
} from '../types';
import {
  generateDocxBlob,
  generatePdfBlob,
  type ExportDocumentOptions,
} from './documentExport';
import { getHrDocumentMeta } from './hrDocumentsTemplates';
import { I18N } from './i18n';
import { PD_PHASES, todayIso } from './lgtData';

export type DriveExportFormat = 'pdf' | 'docx' | 'both';

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink: string;
  updated: boolean;
}

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink: string;
}

export interface DriveDocumentJob {
  id: string;
  label: string;
  subFolderPath: string[];
  exportOptions: ExportDocumentOptions;
}

export interface DriveBackupSummary {
  rootFolder: DriveFolderInfo;
  uploadedFiles: DriveUploadResult[];
  failedItems: { label: string; error: string }[];
}

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const PDF_MIME = 'application/pdf';
const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function cleanFolderSegment(name: string, fallback: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

async function parseDriveError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string; status?: string; code?: number };
    };
    const msg = data?.error?.message || `Erro Google Drive (HTTP ${res.status})`;
    if (
      res.status === 401 ||
      res.status === 403 ||
      msg.toLowerCase().includes('insufficient') ||
      msg.toLowerCase().includes('invalid credentials')
    ) {
      return `AUTH_REQUIRED:${msg}`;
    }
    return msg;
  } catch {
    if (res.status === 401 || res.status === 403) {
      return `AUTH_REQUIRED:Autorização do Google Drive necessária (HTTP ${res.status}).`;
    }
    return `Erro Google Drive (HTTP ${res.status}).`;
  }
}

/**
 * Finds or creates an app-managed folder in Google Drive (compatible with drive.file scope).
 */
export async function ensureDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<DriveFolderInfo> {
  const safeName = cleanFolderSegment(folderName, 'Lexylabora');
  const qParts = [
    `name = '${escapeDriveQueryValue(safeName)}'`,
    `mimeType = '${FOLDER_MIME}'`,
    'trashed = false',
  ];
  if (parentId) {
    qParts.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
  } else {
    qParts.push(`'root' in parents`);
  }

  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
    qParts.join(' and ')
  )}&fields=files(id,name,webViewLink)&pageSize=1`;

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!searchRes.ok) {
    throw new Error(await parseDriveError(searchRes));
  }
  const searchData = (await searchRes.json()) as {
    files?: Array<{ id: string; name: string; webViewLink?: string }>;
  };

  const existing = searchData.files?.[0];
  if (existing?.id) {
    return {
      id: existing.id,
      name: existing.name,
      webViewLink:
        existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
  }

  const metadata: Record<string, unknown> = {
    name: safeName,
    mimeType: FOLDER_MIME,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const createRes = await fetch(
    `${DRIVE_API_BASE}/files?fields=id,name,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!createRes.ok) {
    throw new Error(await parseDriveError(createRes));
  }

  const created = (await createRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };
  return {
    id: created.id,
    name: created.name,
    webViewLink:
      created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

/**
 * Ensures a nested folder path starting from the root "Lexylabora — <Empresa>" folder,
 * caching resolved folder IDs during a session/batch.
 */
async function ensureFolderPath(
  accessToken: string,
  segments: string[],
  cache: Map<string, DriveFolderInfo>
): Promise<DriveFolderInfo> {
  let parent: DriveFolderInfo | undefined;
  let pathKey = '';

  for (const seg of segments) {
    const cleanSeg = cleanFolderSegment(seg, 'Documentos');
    pathKey = pathKey ? `${pathKey}/${cleanSeg}` : cleanSeg;
    const cached = cache.get(pathKey);
    if (cached) {
      parent = cached;
      continue;
    }
    const resolved = await ensureDriveFolder(accessToken, cleanSeg, parent?.id);
    cache.set(pathKey, resolved);
    parent = resolved;
  }

  if (!parent) {
    throw new Error('Caminho de pasta do Google Drive inválido.');
  }
  return parent;
}

/**
 * Uploads a Blob to Google Drive inside target folderId. If an app-created file with the
 * exact same filename already exists in that folder, updates it in-place to avoid duplicates.
 */
export async function uploadBlobToDrive(
  accessToken: string,
  params: {
    blob: Blob;
    filename: string;
    mimeType: string;
    folderId: string;
    description?: string;
  }
): Promise<DriveUploadResult> {
  const { blob, filename, mimeType, folderId, description } = params;

  // Check if file already exists in target folder
  const q = `name = '${escapeDriveQueryValue(filename)}' and '${escapeDriveQueryValue(
    folderId
  )}' in parents and trashed = false`;
  const checkRes = await fetch(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!checkRes.ok) {
    throw new Error(await parseDriveError(checkRes));
  }
  const checkData = (await checkRes.json()) as {
    files?: Array<{ id: string; name: string; webViewLink?: string }>;
  };
  const existingId = checkData.files?.[0]?.id;

  const metadata: Record<string, unknown> = existingId
    ? {
        name: filename,
        mimeType,
        ...(description ? { description } : {}),
      }
    : {
        name: filename,
        mimeType,
        parents: [folderId],
        ...(description ? { description } : {}),
      };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', blob, filename);

  const uploadUrl = existingId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(
        existingId
      )}?uploadType=multipart&fields=id,name,webViewLink`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,webViewLink`;

  const uploadRes = await fetch(uploadUrl, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  if (!uploadRes.ok) {
    throw new Error(await parseDriveError(uploadRes));
  }

  const uploaded = (await uploadRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };
  return {
    id: uploaded.id,
    name: uploaded.name || filename,
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    updated: Boolean(existingId),
  };
}

export function getRootDriveFolderName(companyName?: string): string {
  const cleanCompany = cleanFolderSegment(companyName || '', '');
  return cleanCompany ? `Lexylabora — ${cleanCompany}` : 'Lexylabora — Documentos';
}

const HR_CATEGORY_FOLDER_LABELS: Record<string, string> = {
  comunicacao: 'Comunicação Interna',
  declaracoes: 'Declarações e Certificados',
  carreira: 'Férias e Carreira',
  contratual: 'Contratos e Cadastro',
  disciplinar_rh: 'Cessação e Registos',
};

export function buildHrDocumentDriveJobs(params: {
  company: CompanySettings;
  teamMembers?: TeamMember[];
  hrDocuments: HrDocumentRecord[];
  issuerEmail?: string;
}): DriveDocumentJob[] {
  const { company, hrDocuments } = params;
  const docLabels = I18N.pt.document;
  const jobs: DriveDocumentJob[] = [];

  for (const item of hrDocuments) {
    if (!item.content?.trim()) continue;
    const meta = getHrDocumentMeta(item.docType);
    const catFolder = HR_CATEGORY_FOLDER_LABELS[item.docCategory] || 'Documentos Gerais';
    const targetName = item.employeeName || item.recipientName || 'Geral';
    jobs.push({
      id: `hrdoc-${item.id}`,
      label: `${item.code} — ${item.title} (${targetName})`,
      subFolderPath: ['Documentos de RH', catFolder],
      exportOptions: {
        documentTitle: item.title || meta.title,
        referenceCode: item.code,
        issuedDate: item.issueDate || todayIso(),
        content: item.content,
        company,
        employeeName: item.employeeName || item.recipientName,
        employeeMec: item.employeeMec,
        signerName: company.legalRepresentative || 'Representante Legal',
        signerRole: company.legalRepresentativeRole || 'Direcção Geral',
        signerSignatureUrl: company.signatureDataUrl,
        isInstructorSigned: false,
        includeWorkerReceipt: meta.includeWorkerReceipt,
        issuerEmail: company.email,
        labels: docLabels,
      },
    });
  }

  return jobs;
}

/**
 * Builds the complete list of exportable official documents across Warnings,
 * Disciplinary Processes (all generated phases), HR Documents, and optional Executive Report.
 */
export function buildAllDriveDocumentJobs(params: {
  company: CompanySettings;
  teamMembers: TeamMember[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  hrDocuments?: HrDocumentRecord[];
  executiveReport?: { title: string; content: string; referenceCode?: string } | null;
}): DriveDocumentJob[] {
  const { company, teamMembers, warnings, processes, hrDocuments = [], executiveReport } = params;
  const docLabels = I18N.pt.document;
  const jobs: DriveDocumentJob[] = [];

  const findMember = (email?: string, name?: string) => {
    const normEmail = (email || '').trim().toLowerCase();
    const normName = (name || '').trim().toLowerCase();
    return teamMembers.find(
      (m) =>
        (normEmail && m.email.trim().toLowerCase() === normEmail) ||
        (normName && m.name.trim().toLowerCase() === normName)
    );
  };

  // 1. Written Warnings
  for (const w of warnings) {
    if (!w.generatedContent?.trim()) continue;
    const issuerMember = findMember(w.issuerEmail, w.issuerName);
    jobs.push({
      id: `warn-${w.id}`,
      label: `${w.code} — Advertência (${w.employeeName})`,
      subFolderPath: ['Advertências Escritas'],
      exportOptions: {
        documentTitle: `Advertência Escrita — ${w.employeeName}`,
        referenceCode: w.code,
        issuedDate: w.issuedDate || w.infractionDate || todayIso(),
        content: w.generatedContent,
        company,
        employeeName: w.employeeName,
        employeeMec: w.employeeMec,
        signerName: issuerMember?.name || w.issuerName || company.legalRepresentative,
        signerRole: issuerMember?.title || company.legalRepresentativeRole,
        signerSignatureUrl: issuerMember?.signatureDataUrl || company.signatureDataUrl,
        isInstructorSigned: Boolean(issuerMember),
        includeWorkerReceipt: true,
        labels: docLabels,
      },
    });
  }

  // 2. Disciplinary Processes (all 6 LGT phases with content)
  for (const pd of processes) {
    const instructorMember = findMember(pd.instructorEmail, pd.instructorName);
    const pdFolder = cleanFolderSegment(`${pd.code} — ${pd.employeeName}`, pd.code);

    for (const phase of PD_PHASES) {
      const text = pd[phase.docField];
      if (!text || !text.trim()) continue;
      const phaseTitle = I18N.pt.processes.phases[phase.key].short;
      const isAbertura = phase.key === 'abertura';
      const isDecisao = phase.key === 'decisao';

      jobs.push({
        id: `pd-${pd.id}-${phase.key}`,
        label: `${pd.code}/F0${phase.step} — ${phaseTitle} (${pd.employeeName})`,
        subFolderPath: ['Processos Disciplinares', pdFolder],
        exportOptions: {
          documentTitle: `${phaseTitle} — ${pd.employeeName}`,
          referenceCode: `${pd.code}/F0${phase.step}`,
          issuedDate: isDecisao
            ? pd.decisionDate || todayIso()
            : phase.key === 'convocatoria'
            ? pd.convocationDate || todayIso()
            : pd.infractionDate || todayIso(),
          content: text,
          company,
          employeeName: pd.employeeName,
          employeeMec: pd.employeeMec,
          signerName: isAbertura
            ? company.legalRepresentative || 'Representante Legal'
            : isDecisao
            ? company.legalRepresentative || pd.instructorName
            : instructorMember?.name || pd.instructorName,
          signerRole: isAbertura
            ? company.legalRepresentativeRole || 'Representante Legal'
            : isDecisao
            ? company.legalRepresentativeRole || 'Direção Geral'
            : instructorMember?.title || 'Instrutor do Processo',
          signerSignatureUrl: isAbertura
            ? undefined
            : isDecisao
            ? company.signatureDataUrl || instructorMember?.signatureDataUrl
            : instructorMember?.signatureDataUrl,
          isInstructorSigned: !isAbertura && !isDecisao,
          includeWorkerReceipt:
            phase.key === 'convocatoria' || phase.key === 'acta' || phase.key === 'decisao',
          blankSignatureSpace: isAbertura,
          labels: docLabels,
        },
      });
    }
  }

  // 3. Official HR Documents (Comunicados, Declarações, Certificados, Contratos, etc.)
  if (hrDocuments.length > 0) {
    jobs.push(...buildHrDocumentDriveJobs({ company, teamMembers, hrDocuments }));
  }

  // 4. Executive Compliance Report (if generated)
  if (executiveReport?.content?.trim()) {
    jobs.push({
      id: 'exec-report',
      label: executiveReport.title,
      subFolderPath: ['Relatórios Executivos'],
      exportOptions: {
        documentTitle: executiveReport.title,
        referenceCode: executiveReport.referenceCode || `REL-COMP-${todayIso().replace(/-/g, '')}`,
        issuedDate: todayIso(),
        content: executiveReport.content,
        company,
        includeWorkerReceipt: false,
        labels: docLabels,
      },
    });
  }

  return jobs;
}

/**
 * Executes a batch (1 or many) of document uploads to Google Drive with live progress callbacks.
 */
export async function saveDocumentsToDrive(params: {
  accessToken: string;
  companyName: string;
  jobs: DriveDocumentJob[];
  format: DriveExportFormat;
  onProgress?: (info: { current: number; total: number; label: string }) => void;
}): Promise<DriveBackupSummary> {
  const { accessToken, companyName, jobs, format, onProgress } = params;
  const folderCache = new Map<string, DriveFolderInfo>();
  const rootName = getRootDriveFolderName(companyName);
  const rootFolder = await ensureFolderPath(accessToken, [rootName], folderCache);

  const formatsPerJob = format === 'both' ? 2 : 1;
  const totalUploads = jobs.length * formatsPerJob;
  let completed = 0;

  const uploadedFiles: DriveUploadResult[] = [];
  const failedItems: { label: string; error: string }[] = [];

  for (const job of jobs) {
    try {
      const targetFolder = await ensureFolderPath(
        accessToken,
        [rootName, ...job.subFolderPath],
        folderCache
      );

      if (format === 'pdf' || format === 'both') {
        completed += 1;
        onProgress?.({ current: completed, total: totalUploads, label: `${job.label} (PDF)` });
        const { blob, filename } = await generatePdfBlob(job.exportOptions);
        const result = await uploadBlobToDrive(accessToken, {
          blob,
          filename,
          mimeType: PDF_MIME,
          folderId: targetFolder.id,
          description: `Documento oficial Lexylabora — ${job.label}`,
        });
        uploadedFiles.push(result);
      }

      if (format === 'docx' || format === 'both') {
        completed += 1;
        onProgress?.({ current: completed, total: totalUploads, label: `${job.label} (Word)` });
        const { blob, filename } = await generateDocxBlob(job.exportOptions);
        const result = await uploadBlobToDrive(accessToken, {
          blob,
          filename,
          mimeType: DOCX_MIME,
          folderId: targetFolder.id,
          description: `Documento oficial Lexylabora — ${job.label}`,
        });
        uploadedFiles.push(result);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao gravar ficheiro no Google Drive.';
      // Propagate auth failures immediately so user can re-authorize cleanly
      if (msg.startsWith('AUTH_REQUIRED:')) {
        throw new Error(msg);
      }
      failedItems.push({ label: job.label, error: msg });
    }
  }

  return { rootFolder, uploadedFiles, failedItems };
}
