import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  UnderlineType,
  VerticalPositionAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import type {
  AdminInvoice,
  AppLanguage,
  CompanySettings,
  DocumentSignatureEntry,
  PlatformBillingPublicConfig,
} from '../types';
import {
  resolveDistinctSignerLines,
  stripTrailingDuplicateSignatureBlock,
} from './documentSignatureSanitizer';
import { formatDatePt } from './lgtData';
import { deepConvertToAngolaPreAO90 } from './ptAngolaOrthography';
import {
  parseRichBlocks,
  type InlineToken,
  type TextAlignment,
} from './richTextFormat';

export interface WorkerSignatureWitnessInfo {
  roleLabel: string;
  name: string;
  email: string;
  signedAtIso?: string;
  signatureDataUrl?: string;
}

export interface WorkerSignatureReceiptInfo {
  status: 'signed' | 'refused';
  signedAtIso?: string;
  signatureDataUrl?: string;
  signerNote?: string;
  signerName?: string;
  documentKind?: 'warning' | 'convocation';
  verificationCode?: string;
  witnesses?: WorkerSignatureWitnessInfo[];
}

export interface ExportDocumentOptions {
  documentTitle: string;
  referenceCode?: string;
  issuedDate?: string;
  content: string;
  company: CompanySettings;
  employeeName?: string;
  employeeMec?: string;
  signerName?: string;
  signerRole?: string;
  signerSignatureUrl?: string;
  isInstructorSigned?: boolean;
  includeWorkerReceipt?: boolean;
  includeSignature?: boolean;
  includeStamp?: boolean;
  blankSignatureSpace?: boolean;
  issuerEmail?: string;
  workerSignatureInfo?: WorkerSignatureReceiptInfo;
  additionalSignatories?: DocumentSignatureEntry[];
  labels: {
    reference: string;
    date: string;
    employerSign: string;
    instructorSign: string;
    workerReceipt: string;
    receivedCopyOn: string;
    legalFooter: string;
  };
}

export function formatSignDateParts(iso?: string): { dateStr: string; timeStr: string } | null {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return { dateStr, timeStr };
  } catch {
    return null;
  }
}

export function formatSignDateTimeWithSeconds(iso?: string): string {
  const parts = formatSignDateParts(iso);
  if (!parts) return iso || '—';
  return `${parts.dateStr} às ${parts.timeStr}`;
}

export function formatElectronicSignatureDeclaration(fullName: string, iso?: string): string {
  const cleanName = (fullName || 'Trabalhador').trim();
  const parts = formatSignDateParts(iso);
  if (!parts) {
    return `Assinado electronicamente por "${cleanName}"`;
  }
  return `Assinado electronicamente por "${cleanName}" no dia ${parts.dateStr} às ${parts.timeStr}`;
}

function formatSignTimestampPt(iso?: string): string {
  return formatSignDateTimeWithSeconds(iso);
}

function toDocxAlignment(align: TextAlignment) {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'left':
      return AlignmentType.LEFT;
    default:
      return AlignmentType.JUSTIFIED;
  }
}

function buildDocxRuns(
  tokens: InlineToken[],
  size: number,
  defaultColor = '1E293B',
  boldColor = '0F172A'
): TextRun[] {
  return tokens.map(
    (tk) =>
      new TextRun({
        text: tk.text,
        bold: tk.bold,
        italics: tk.italic,
        underline: tk.underline ? { type: UnderlineType.SINGLE } : undefined,
        size,
        color: tk.bold ? boldColor : defaultColor,
        font: 'Calibri',
      })
  );
}

interface NormalizedImage {
  dataUrl: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

async function normalizeImageForExport(
  dataUrl?: string,
  opacity = 1
): Promise<NormalizedImage | null> {
  if (
    !dataUrl ||
    (!dataUrl.startsWith('data:image') &&
      !dataUrl.startsWith('/') &&
      !dataUrl.startsWith('https://'))
  ) {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 200;
        const h = img.naturalHeight || 80;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.globalAlpha = Math.max(0.05, Math.min(1, opacity));
        ctx.drawImage(img, 0, 0, w, h);
        ctx.globalAlpha = 1;
        const pngDataUrl = canvas.toDataURL('image/png');
        const base64 = pngDataUrl.split(',')[1] || '';
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        resolve({ dataUrl: pngDataUrl, bytes, width: w, height: h });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function fitDimensions(
  naturalW: number,
  naturalH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const ratio = Math.min(maxW / naturalW, maxH / naturalH, 1);
  return {
    w: Math.max(10, Math.round(naturalW * ratio)),
    h: Math.max(10, Math.round(naturalH * ratio)),
  };
}

function sanitizeFilename(base: string, maxLen = 80): string {
  return (
    base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxLen) || 'Documento_Lexylabora'
  );
}

/**
 * Extracts only the worker's first and last name sanitized for filenames (e.g. "João Carlos Silva" -> "Joao_Silva").
 */
export function extractFirstAndLastName(fullName?: string): string {
  const cleaned = (fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 0) return '';
  const firstLast =
    parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1]}`;
  const sanitized = firstLast
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
  return sanitized;
}

/**
 * Builds a clean, collision-safe filename base that ALWAYS appends the worker's
 * first and last name when an employee name is provided (without duplicating it).
 */
export function buildWorkerDocumentFilenameBase(
  base: string,
  employeeName?: string
): string {
  const workerTag = extractFirstAndLastName(employeeName);
  const cleanBase = sanitizeFilename(base, workerTag ? 66 : 80);
  if (!workerTag) return cleanBase;
  const baseLower = cleanBase.toLowerCase();
  const workerLower = workerTag.toLowerCase();
  if (baseLower.includes(workerLower)) {
    return cleanBase;
  }
  return `${cleanBase}_${workerTag}`;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

export function isCertificateDocumentLayout(opts: {
  includeWorkerReceipt?: boolean;
  referenceCode?: string;
  documentTitle?: string;
}): boolean {
  if (opts.includeWorkerReceipt) return false;
  const ref = (opts.referenceCode || '').trim().toUpperCase();
  const title = (opts.documentTitle || '').trim();
  return ref.startsWith('CTR') || /certificado\s+de\s+trabalho/i.test(title);
}

export function isServiceDeclarationLayout(opts: {
  referenceCode?: string;
  documentTitle?: string;
}): boolean {
  const ref = (opts.referenceCode || '').trim().toUpperCase();
  const title = (opts.documentTitle || '').trim();
  return (
    ref.startsWith('DTR') ||
    /declara[çc][ãa]o\s+de\s+(trabalho|servi[çc]o)/i.test(title)
  );
}

export function buildCompanyDocumentFooterLine(company: CompanySettings): string {
  const companyName = (company.companyName || '').trim();
  const nif = (company.nif || '').trim();
  const address = (company.address || '').trim();
  const city = (company.city || '').trim();
  const addressWithCity =
    address && city && !address.toLowerCase().includes(city.toLowerCase())
      ? `${address}, ${city}`
      : address || city;
  const phone = (company.phone || '').trim();
  const email = (company.email || '').trim();
  const website = (company.website || '').trim();

  const parts = [
    companyName,
    nif ? `NIF: ${nif}` : '',
    addressWithCity,
    phone ? `Tel: ${phone}` : '',
    email,
    website,
  ].filter(Boolean);

  return parts.join(' · ') || 'Documento Oficial';
}

export function buildServiceDeclarationFooterLine(
  company: CompanySettings,
  _ignoredIssuerEmail?: string
): string {
  void _ignoredIssuerEmail;
  const address = (company.address || '').trim();
  const city = (company.city || '').trim();
  const addressWithCity =
    address && city && !address.toLowerCase().includes(city.toLowerCase())
      ? `${address}, ${city}`
      : address || city;
  const phone = (company.phone || '').trim();
  const email = (company.email || '').trim();
  const website = (company.website || '').trim();
  const contactParts = [
    phone ? `Telef: ${phone}` : '',
    email ? `Email: ${email}` : '',
    website ? `Web: ${website}` : '',
  ].filter(Boolean);
  const contactStr = contactParts.join(' / ');
  const full = [addressWithCity, contactStr].filter(Boolean).join(' ');
  if (full) return full;
  return [
    (company.companyName || '').trim(),
    company.nif ? `NIF: ${company.nif.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Generates a richly formatted .docx (Word OpenXML) Blob preserving exact emitted
 * content, rich typography, company logo, signature (or blank signing space), and stamp.
 */
export async function generateDocxBlob(
  opts: ExportDocumentOptions
): Promise<{ blob: Blob; filename: string }> {
  const {
    documentTitle,
    referenceCode,
    issuedDate,
    content,
    company,
    employeeName,
    employeeMec,
    signerName,
    signerRole,
    signerSignatureUrl,
    isInstructorSigned = false,
    includeWorkerReceipt = true,
    includeSignature,
    includeStamp = true,
    blankSignatureSpace = false,
    workerSignatureInfo,
    additionalSignatories = [],
    labels,
  } = opts;

  const effectiveIncludeSignature =
    includeSignature !== undefined ? includeSignature : !blankSignatureSpace;
  const effectiveIncludeStamp = includeStamp !== false;
  const isServiceDecl = isServiceDeclarationLayout({
    referenceCode,
    documentTitle,
  });
  const effectiveIncludeWorkerReceipt = isServiceDecl ? false : includeWorkerReceipt;
  const isCertificateLayout =
    !isServiceDecl &&
    isCertificateDocumentLayout({
      includeWorkerReceipt: effectiveIncludeWorkerReceipt,
      referenceCode,
      documentTitle,
    });

  const [logoImg, logoWatermarkImg, sigImg, stampImg, workerSigImg] = await Promise.all([
    normalizeImageForExport(company.logoDataUrl),
    isServiceDecl
      ? normalizeImageForExport(company.logoDataUrl, 0.14)
      : Promise.resolve(null),
    effectiveIncludeSignature
      ? normalizeImageForExport(signerSignatureUrl || company.signatureDataUrl)
      : Promise.resolve(null),
    effectiveIncludeStamp ? normalizeImageForExport(company.stampDataUrl) : Promise.resolve(null),
    workerSignatureInfo?.status === 'signed'
      ? normalizeImageForExport(workerSignatureInfo.signatureDataUrl)
      : Promise.resolve(null),
  ]);

  const witnessSigImgs = await Promise.all(
    (workerSignatureInfo?.witnesses || []).map((w) =>
      normalizeImageForExport(w.signatureDataUrl)
    )
  );

  const extraSignatoryImgs = await Promise.all(
    additionalSignatories.map((s) =>
      effectiveIncludeSignature
        ? normalizeImageForExport(s.signatureDataUrl)
        : Promise.resolve(null)
    )
  );

  const effectiveSignerName =
    signerName || company.legalRepresentative || 'Representante Legal';
  const effectiveSignerRole =
    signerRole ||
    (isInstructorSigned
      ? labels.instructorSign
      : company.legalRepresentativeRole || 'Representante Legal');
  const formattedDate = formatDatePt(issuedDate || new Date().toISOString().slice(0, 10));

  // Header left cell paragraphs (logo + company details)
  const headerLeftParagraphs: Paragraph[] = [];
  if (logoImg) {
    const dim = fitDimensions(logoImg.width, logoImg.height, 130, 52);
    headerLeftParagraphs.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new ImageRun({
            data: logoImg.bytes,
            transformation: { width: dim.w, height: dim.h },
            type: 'png',
          }),
        ],
      })
    );
  }
  headerLeftParagraphs.push(
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: company.companyName || 'Entidade Empregadora',
          bold: true,
          size: 24,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    })
  );
  const metaLine1 = [company.nif ? `NIF: ${company.nif}` : '', company.city || '']
    .filter(Boolean)
    .join(' · ');
  if (metaLine1) {
    headerLeftParagraphs.push(
      new Paragraph({
        spacing: { after: 20 },
        children: [new TextRun({ text: metaLine1, size: 18, color: '475569', font: 'Calibri' })],
      })
    );
  }
  if (company.address) {
    headerLeftParagraphs.push(
      new Paragraph({
        spacing: { after: 20 },
        children: [
          new TextRun({ text: company.address, size: 17, color: '64748B', font: 'Calibri' }),
        ],
      })
    );
  }
  const contacts = [company.phone, company.email].filter(Boolean).join(' · ');
  if (contacts) {
    headerLeftParagraphs.push(
      new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: contacts, size: 17, color: '64748B', font: 'Calibri' })],
      })
    );
  }

  // Header right cell paragraphs (reference & date)
  const headerRightParagraphs: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [new TextRun({ text: labels.reference, size: 17, color: '64748B', font: 'Calibri' })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: referenceCode || 'DOC-OFICIAL',
          bold: true,
          size: 20,
          color: '0F172A',
          font: 'Consolas',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [
        new TextRun({
          text: `${labels.date}: ${formattedDate}`,
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  const serviceDeclHeaderParagraphs: Paragraph[] = [];
  if (isServiceDecl) {
    if (logoImg) {
      const dim = fitDimensions(logoImg.width, logoImg.height, 140, 62);
      serviceDeclHeaderParagraphs.push(
        new Paragraph({
          spacing: { after: 120 },
          children: [
            new ImageRun({
              data: logoImg.bytes,
              transformation: { width: dim.w, height: dim.h },
              type: 'png',
            }),
          ],
        })
      );
    }
    serviceDeclHeaderParagraphs.push(
      new Paragraph({
        spacing: { after: 220 },
        children: [
          new TextRun({
            text: `NIF:${company.nif || '—'}`,
            size: 19,
            color: '0F172A',
            font: 'Times New Roman',
          }),
        ],
      })
    );
  }

  const letterheadTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: isCertificateLayout
      ? NO_BORDERS
      : {
          ...NO_BORDERS,
          bottom: { style: BorderStyle.SINGLE, size: 12, color: '0F172A' },
        },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 68, type: WidthType.PERCENTAGE },
            margins: { bottom: isCertificateLayout ? 220 : 140 },
            borders: NO_BORDERS,
            children: headerLeftParagraphs,
          }),
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            margins: { bottom: isCertificateLayout ? 220 : 140 },
            borders: NO_BORDERS,
            children: headerRightParagraphs,
          }),
        ],
      }),
    ],
  });

  // Document Body Paragraphs (verbatim emitted content with rich formatting, deduplicated signature footer)
  const cleanBodyContent = stripTrailingDuplicateSignatureBlock(content, {
    signerName,
    signerRole,
    companyName: company.companyName,
    companyLegalRep: company.legalRepresentative,
    companyLegalRepRole: company.legalRepresentativeRole,
    employeeName,
  });
  const bodyParagraphs: Paragraph[] = [];
  const blocks = parseRichBlocks(cleanBodyContent);

  blocks.forEach((block) => {
    if (block.kind === 'blank') {
      bodyParagraphs.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
      return;
    }

    if (block.kind === 'divider') {
      bodyParagraphs.push(
        new Paragraph({
          spacing: { before: 120, after: 140 },
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 4 } },
          children: [],
        })
      );
      return;
    }

    if (block.kind === 'heading') {
      const size = block.level === 1 ? 26 : block.level === 2 ? 23 : 21;
      bodyParagraphs.push(
        new Paragraph({
          alignment: toDocxAlignment(block.align),
          spacing: { before: block.level === 1 ? 200 : 160, after: 90 },
          children: buildDocxRuns(block.tokens, size, '0F172A', '0F172A'),
        })
      );
      return;
    }

    if (block.kind === 'quote') {
      bodyParagraphs.push(
        new Paragraph({
          alignment: toDocxAlignment(block.align),
          indent: { left: 420, right: 240 },
          spacing: { before: 80, after: 120, line: 276 },
          shading: { fill: 'F8FAFC' },
          border: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0', space: 4 },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0', space: 4 },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0', space: 8 },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0', space: 8 },
          },
          children: buildDocxRuns(block.tokens, 20, '334155', '0F172A'),
        })
      );
      return;
    }

    if (block.kind === 'bullet') {
      bodyParagraphs.push(
        new Paragraph({
          alignment: toDocxAlignment(block.align),
          indent: { left: 320, hanging: 180 },
          spacing: { after: 100, line: 276 },
          children: [
            new TextRun({ text: '•  ', bold: true, size: 21, color: '334155', font: 'Calibri' }),
            ...buildDocxRuns(block.tokens, 21),
          ],
        })
      );
      return;
    }

    if (block.kind === 'numbered') {
      bodyParagraphs.push(
        new Paragraph({
          alignment: toDocxAlignment(block.align),
          indent: { left: 380, hanging: 240 },
          spacing: { after: 100, line: 276 },
          children: [
            new TextRun({
              text: `${block.marker}  `,
              bold: true,
              size: 21,
              color: '334155',
              font: 'Calibri',
            }),
            ...buildDocxRuns(block.tokens, 21),
          ],
        })
      );
      return;
    }

    bodyParagraphs.push(
      new Paragraph({
        alignment: toDocxAlignment(block.align),
        spacing: { after: 110, line: 276 },
        children: buildDocxRuns(block.tokens, 21),
      })
    );
  });

  // Signature + Stamp Table
  const leftSignChildren: Paragraph[] = [
    new Paragraph({
      spacing: { before: 120, after: 80 },
      children: [
        new TextRun({
          text: isInstructorSigned ? labels.instructorSign : labels.employerSign,
          bold: true,
          size: 19,
          color: '334155',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  const signImageRuns: (ImageRun | TextRun)[] = [];
  if (sigImg) {
    const sDim = fitDimensions(sigImg.width, sigImg.height, 140, 48);
    signImageRuns.push(
      new ImageRun({
        data: sigImg.bytes,
        transformation: { width: sDim.w, height: sDim.h },
        type: 'png',
      })
    );
  }
  if (!isCertificateLayout && effectiveIncludeStamp && stampImg) {
    if (signImageRuns.length > 0) {
      signImageRuns.push(new TextRun({ text: '     ' }));
    }
    const stDim = fitDimensions(stampImg.width, stampImg.height, 68, 68);
    signImageRuns.push(
      new ImageRun({
        data: stampImg.bytes,
        transformation: { width: stDim.w, height: stDim.h },
        type: 'png',
      })
    );
  }
  if (signImageRuns.length > 0) {
    leftSignChildren.push(new Paragraph({ spacing: { after: 60 }, children: signImageRuns }));
  } else {
    leftSignChildren.push(
      new Paragraph({ spacing: { after: !effectiveIncludeSignature ? 440 : 280 }, children: [] })
    );
  }

  const distinctDocxPrimary = resolveDistinctSignerLines(
    effectiveSignerName,
    effectiveSignerRole
  );
  leftSignChildren.push(
    new Paragraph({
      spacing: { after: 20 },
      children: [
        new TextRun({ text: '________________________________________', size: 18, color: '94A3B8' }),
      ],
    }),
    new Paragraph({
      spacing: { after: 20 },
      children: [
        new TextRun({
          text: distinctDocxPrimary.primaryLine,
          bold: true,
          size: 19,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    ...(distinctDocxPrimary.secondaryLine
      ? [
          new Paragraph({
            children: [
              new TextRun({
                text: distinctDocxPrimary.secondaryLine,
                size: 17,
                color: '64748B',
                font: 'Calibri',
              }),
            ],
          }),
        ]
      : [])
  );

  if (!isCertificateLayout && effectiveIncludeStamp && !stampImg) {
    leftSignChildren.push(
      new Paragraph({
        spacing: { before: 100 },
        children: [
          new TextRun({
            text: `[ ${company.companyName || 'ENTIDADE EMPREGADORA'} · NIF ${company.nif || '—'} · ${company.stampText || 'RH & COMPLIANCE'} ]`,
            bold: true,
            size: 15,
            color: '1E3A8A',
            font: 'Consolas',
          }),
        ],
      })
    );
  }

  const certificateStampParagraphs: Paragraph[] =
    isCertificateLayout && effectiveIncludeStamp
      ? stampImg
        ? [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 80, after: 40 },
              children: [
                new ImageRun({
                  data: stampImg.bytes,
                  transformation: (() => {
                    const stDim = fitDimensions(stampImg.width, stampImg.height, 128, 128);
                    return { width: stDim.w, height: stDim.h };
                  })(),
                  type: 'png',
                }),
              ],
            }),
          ]
        : [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 240 },
              children: [
                new TextRun({
                  text: `[ ${company.companyName || 'ENTIDADE EMPREGADORA'} · NIF ${company.nif || '—'} · ${company.stampText || 'RH & COMPLIANCE'} ]`,
                  bold: true,
                  size: 16,
                  color: '1E3A8A',
                  font: 'Consolas',
                }),
              ],
            }),
          ]
      : [new Paragraph({ children: [] })];

  const rightSignChildren: Paragraph[] = effectiveIncludeWorkerReceipt
    ? [
        new Paragraph({
          spacing: { before: 120, after: 80 },
          children: [
            new TextRun({
              text: labels.workerReceipt,
              bold: true,
              size: 19,
              color: '334155',
              font: 'Calibri',
            }),
          ],
        }),
        ...(workerSignatureInfo?.status === 'signed' && workerSigImg
          ? [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new ImageRun({
                    data: workerSigImg.bytes,
                    transformation: (() => {
                      const d = fitDimensions(workerSigImg.width, workerSigImg.height, 140, 46);
                      return { width: d.w, height: d.h };
                    })(),
                    type: 'png',
                  }),
                ],
              }),
            ]
          : workerSignatureInfo?.status === 'refused'
          ? [
              new Paragraph({
                spacing: { after: 120 },
                children: [
                  new TextRun({
                    text: 'RECUSOU-SE A ASSINAR',
                    bold: true,
                    size: 19,
                    color: 'B91C1C',
                    font: 'Calibri',
                  }),
                ],
              }),
            ]
          : [new Paragraph({ spacing: { after: 280 }, children: [] })]),
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({
              text: '________________________________________',
              size: 18,
              color: '94A3B8',
            }),
          ],
        }),
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({
              text: `${employeeName || 'Trabalhador'}${employeeMec ? ` (Nº Mec. ${employeeMec})` : ''}`,
              bold: true,
              size: 19,
              color: '0F172A',
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({
              text:
                workerSignatureInfo?.status === 'signed'
                  ? formatElectronicSignatureDeclaration(
                      workerSignatureInfo.signerName || employeeName || 'Trabalhador',
                      workerSignatureInfo.signedAtIso
                    )
                  : workerSignatureInfo?.status === 'refused'
                  ? `Recusa registada em ${formatSignTimestampPt(workerSignatureInfo.signedAtIso)} (confirmada por testemunhas)`
                  : labels.receivedCopyOn,
              size: 16,
              bold: workerSignatureInfo?.status === 'signed',
              color:
                workerSignatureInfo?.status === 'signed'
                  ? '047857'
                  : workerSignatureInfo?.status === 'refused'
                  ? 'B91C1C'
                  : '64748B',
              font: 'Calibri',
            }),
          ],
        }),
      ]
    : certificateStampParagraphs;

  const serviceDeclSignatureParagraphs: Paragraph[] = [];
  if (isServiceDecl) {
    serviceDeclSignatureParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 80 },
        children: [
          new TextRun({
            text: 'A DIRECÇÃO',
            bold: true,
            size: 21,
            color: '0F172A',
            font: 'Times New Roman',
          }),
        ],
      })
    );

    const sdVisualRuns: (ImageRun | TextRun)[] = [];
    if (sigImg) {
      const sDim = fitDimensions(sigImg.width, sigImg.height, 140, 48);
      sdVisualRuns.push(
        new ImageRun({
          data: sigImg.bytes,
          transformation: { width: sDim.w, height: sDim.h },
          type: 'png',
        })
      );
    }
    if (effectiveIncludeStamp && stampImg) {
      if (sdVisualRuns.length > 0) {
        sdVisualRuns.push(new TextRun({ text: '     ' }));
      }
      const stDim = fitDimensions(stampImg.width, stampImg.height, 84, 84);
      sdVisualRuns.push(
        new ImageRun({
          data: stampImg.bytes,
          transformation: { width: stDim.w, height: stDim.h },
          type: 'png',
        })
      );
    }
    if (sdVisualRuns.length > 0) {
      serviceDeclSignatureParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: sdVisualRuns,
        })
      );
    } else {
      serviceDeclSignatureParagraphs.push(
        new Paragraph({ spacing: { after: 560 }, children: [] })
      );
    }

    serviceDeclSignatureParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: '______________________________',
            size: 20,
            color: '0F172A',
          }),
        ],
      })
    );
  }

  const signatureTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: isCertificateLayout
      ? NO_BORDERS
      : {
          ...NO_BORDERS,
          top: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' },
        },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 52, type: WidthType.PERCENTAGE },
            margins: { top: isCertificateLayout ? 220 : 160, right: 160 },
            borders: NO_BORDERS,
            children: leftSignChildren,
          }),
          new TableCell({
            width: { size: 48, type: WidthType.PERCENTAGE },
            margins: { top: isCertificateLayout ? 140 : 160, left: 160 },
            borders: NO_BORDERS,
            children: rightSignChildren,
          }),
        ],
      }),
    ],
  });

  // Additional Signatories Table (2 columns per row)
  const additionalSignatoryTables: (Paragraph | Table)[] = [];
  if (additionalSignatories.length > 0) {
    const extraRows: TableRow[] = [];
    for (let i = 0; i < additionalSignatories.length; i += 2) {
      const pair = additionalSignatories.slice(i, i + 2);
      const cells = pair.map((sig, pairIdx) => {
        const img = extraSignatoryImgs[i + pairIdx];
        const cellChildren: Paragraph[] = [
          new Paragraph({
            spacing: { before: 140, after: 60 },
            children: [
              new TextRun({
                text: sig.headerLabel || 'Signatário',
                bold: true,
                size: 18,
                color: '334155',
                font: 'Calibri',
              }),
            ],
          }),
        ];
        if (img) {
          const d = fitDimensions(img.width, img.height, 136, 44);
          cellChildren.push(
            new Paragraph({
              spacing: { after: 50 },
              children: [
                new ImageRun({
                  data: img.bytes,
                  transformation: { width: d.w, height: d.h },
                  type: 'png',
                }),
              ],
            })
          );
        } else {
          cellChildren.push(
            new Paragraph({ spacing: { after: blankSignatureSpace ? 400 : 260 }, children: [] })
          );
        }
        const distinctDocxExtra = resolveDistinctSignerLines(sig.name, sig.role);
        cellChildren.push(
          new Paragraph({
            spacing: { after: 20 },
            children: [
              new TextRun({ text: '________________________________________', size: 17, color: '94A3B8' }),
            ],
          }),
          new Paragraph({
            spacing: { after: 20 },
            children: [
              new TextRun({
                text: distinctDocxExtra.primaryLine,
                bold: true,
                size: 19,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          ...(distinctDocxExtra.secondaryLine
            ? [
                new Paragraph({
                  spacing: { after: sig.includeDateLine ? 20 : 0 },
                  children: [
                    new TextRun({
                      text: distinctDocxExtra.secondaryLine,
                      size: 17,
                      color: '64748B',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ]
            : [])
        );
        if (sig.includeDateLine) {
          cellChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: 'Data: ____ / ____ / ________',
                  size: 16,
                  color: '64748B',
                  font: 'Calibri',
                }),
              ],
            })
          );
        }
        return new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          margins: { top: 80, right: pairIdx === 0 ? 160 : 0, left: pairIdx === 1 ? 160 : 0 },
          borders: NO_BORDERS,
          children: cellChildren,
        });
      });
      if (cells.length === 1) {
        cells.push(
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            margins: { top: 80, left: 160 },
            borders: NO_BORDERS,
            children: [new Paragraph({ children: [] })],
          })
        );
      }
      extraRows.push(new TableRow({ children: cells }));
    }
    additionalSignatoryTables.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: extraRows,
      })
    );
  }

  const docxCompanyFooter = buildCompanyDocumentFooterLine(company);
  const footerParagraph = new Paragraph({
    spacing: { before: 320 },
    border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0', space: 6 } },
    children: [
      new TextRun({
        text: `${docxCompanyFooter}${referenceCode ? `   |   ${referenceCode}` : ''}`,
        size: 15,
        color: '64748B',
        font: 'Calibri',
      }),
    ],
  });

  const witnessSectionBlocks: (Paragraph | Table)[] = [];
  if (
    workerSignatureInfo?.status === 'refused' &&
    workerSignatureInfo.witnesses &&
    workerSignatureInfo.witnesses.length > 0
  ) {
    witnessSectionBlocks.push(
      new Paragraph({
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: 'DECLARAÇÃO DE TESTEMUNHAS — RECUSA DE ASSINATURA',
            bold: true,
            size: 19,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: `As testemunhas abaixo assinadas declaram que o(a) trabalhador(a) ${employeeName || 'Trabalhador'} recebeu a presente ${
              workerSignatureInfo?.documentKind === 'convocation'
                ? 'Convocatória'
                : 'Advertência Escrita'
            }, tendo-se recusado a assiná-la.`,
            italics: true,
            size: 18,
            color: '334155',
            font: 'Calibri',
          }),
        ],
      })
    );

    const witnessCells = workerSignatureInfo.witnesses.slice(0, 2).map((w, idx) => {
      const wImg = witnessSigImgs[idx];
      const cellParagraphs: Paragraph[] = [
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: w.roleLabel,
              bold: true,
              size: 18,
              color: '334155',
              font: 'Calibri',
            }),
          ],
        }),
      ];
      if (wImg) {
        const dim = fitDimensions(wImg.width, wImg.height, 130, 42);
        cellParagraphs.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new ImageRun({
                data: wImg.bytes,
                transformation: { width: dim.w, height: dim.h },
                type: 'png',
              }),
            ],
          })
        );
      } else {
        cellParagraphs.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
      }
      cellParagraphs.push(
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({ text: '__________________________________', size: 17, color: '94A3B8' }),
          ],
        }),
        new Paragraph({
          spacing: { after: 20 },
          children: [
            new TextRun({ text: w.name, bold: true, size: 18, color: '0F172A', font: 'Calibri' }),
          ],
        }),
        new Paragraph({
          children: [
            new TextRun({
              text: w.signedAtIso
                ? formatElectronicSignatureDeclaration(w.name, w.signedAtIso)
                : 'Aguardando assinatura electrónica',
              size: 16,
              color: w.signedAtIso ? '047857' : '64748B',
              font: 'Calibri',
            }),
          ],
        })
      );
      return new TableCell({
        width: { size: 50, type: WidthType.PERCENTAGE },
        margins: { top: 80, right: idx === 0 ? 140 : 0, left: idx === 1 ? 140 : 0 },
        borders: NO_BORDERS,
        children: cellParagraphs,
      });
    });

    witnessSectionBlocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [new TableRow({ children: witnessCells })],
      })
    );
  }

  const serviceDeclFooterText = isServiceDecl
    ? buildServiceDeclarationFooterLine(company)
    : '';

  const watermarkHeader =
    isServiceDecl && logoWatermarkImg
      ? new Header({
          children: [
            new Paragraph({
              children: [
                new ImageRun({
                  data: logoWatermarkImg.bytes,
                  transformation: (() => {
                    const wDim = fitDimensions(
                      logoWatermarkImg.width,
                      logoWatermarkImg.height,
                      430,
                      310
                    );
                    return { width: wDim.w, height: wDim.h };
                  })(),
                  type: 'png',
                  floating: {
                    horizontalPosition: {
                      relative: HorizontalPositionRelativeFrom.PAGE,
                      align: HorizontalPositionAlign.CENTER,
                    },
                    verticalPosition: {
                      relative: VerticalPositionRelativeFrom.PAGE,
                      align: VerticalPositionAlign.CENTER,
                    },
                    behindDocument: true,
                    allowOverlap: true,
                    wrap: {
                      type: TextWrappingType.NONE,
                    },
                  },
                }),
              ],
            }),
          ],
        })
      : undefined;

  const serviceDeclPageFooter = isServiceDecl
    ? new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: serviceDeclFooterText,
                size: 16,
                color: '334155',
                font: 'Times New Roman',
              }),
            ],
          }),
        ],
      })
    : undefined;

  const docFile = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1020, bottom: 1020, left: 1134, right: 1134 },
          },
        },
        ...(watermarkHeader ? { headers: { default: watermarkHeader } } : {}),
        ...(serviceDeclPageFooter ? { footers: { default: serviceDeclPageFooter } } : {}),
        children: isServiceDecl
          ? [
              ...serviceDeclHeaderParagraphs,
              new Paragraph({ spacing: { after: 120 }, children: [] }),
              ...bodyParagraphs,
              ...serviceDeclSignatureParagraphs,
              ...additionalSignatoryTables,
            ]
          : [
              letterheadTable,
              new Paragraph({ spacing: { after: 140 }, children: [] }),
              ...bodyParagraphs,
              new Paragraph({ spacing: { before: 220 }, children: [] }),
              signatureTable,
              ...additionalSignatoryTables,
              ...witnessSectionBlocks,
              footerParagraph,
            ],
      },
    ],
  });

  const blob = await Packer.toBlob(docFile);
  const rawBase = referenceCode ? `${referenceCode}_${documentTitle}` : documentTitle;
  const fileBase = buildWorkerDocumentFilenameBase(rawBase, employeeName);
  return { blob, filename: `${fileBase}.docx` };
}

export async function exportDocumentToDocx(opts: ExportDocumentOptions): Promise<void> {
  const { blob, filename } = await generateDocxBlob(opts);
  triggerBlobDownload(blob, filename);
}

/**
 * Generates a crisp A4 .pdf Blob with company logo, rich inline typography,
 * automatic pagination, signature (or blank signing space), and corporate stamp.
 */
export async function generatePdfBlob(
  opts: ExportDocumentOptions
): Promise<{ blob: Blob; filename: string }> {
  const {
    documentTitle,
    referenceCode,
    issuedDate,
    content,
    company,
    employeeName,
    employeeMec,
    signerName,
    signerRole,
    signerSignatureUrl,
    isInstructorSigned = false,
    includeWorkerReceipt = true,
    includeSignature,
    includeStamp = true,
    blankSignatureSpace = false,
    workerSignatureInfo,
    additionalSignatories = [],
    labels,
  } = opts;

  const effectiveIncludeSignature =
    includeSignature !== undefined ? includeSignature : !blankSignatureSpace;
  const effectiveIncludeStamp = includeStamp !== false;
  const isServiceDecl = isServiceDeclarationLayout({
    referenceCode,
    documentTitle,
  });
  const effectiveIncludeWorkerReceipt = isServiceDecl ? false : includeWorkerReceipt;

  const [logoImg, logoWatermarkImg, sigImg, stampImg, workerSigImg] = await Promise.all([
    normalizeImageForExport(company.logoDataUrl),
    isServiceDecl
      ? normalizeImageForExport(company.logoDataUrl, 0.14)
      : Promise.resolve(null),
    effectiveIncludeSignature
      ? normalizeImageForExport(signerSignatureUrl || company.signatureDataUrl)
      : Promise.resolve(null),
    effectiveIncludeStamp ? normalizeImageForExport(company.stampDataUrl) : Promise.resolve(null),
    workerSignatureInfo?.status === 'signed'
      ? normalizeImageForExport(workerSignatureInfo.signatureDataUrl)
      : Promise.resolve(null),
  ]);

  const witnessSigImgs = await Promise.all(
    (workerSignatureInfo?.witnesses || []).map((w) =>
      normalizeImageForExport(w.signatureDataUrl)
    )
  );

  const extraSignatoryImgs = await Promise.all(
    additionalSignatories.map((s) =>
      effectiveIncludeSignature
        ? normalizeImageForExport(s.signatureDataUrl)
        : Promise.resolve(null)
    )
  );

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 20;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 24;
  let y = 18;

  const drawWatermarkOnCurrentPage = () => {
    if (!isServiceDecl || !logoWatermarkImg) return;
    const wDim = fitDimensions(logoWatermarkImg.width, logoWatermarkImg.height, 130, 95);
    const wx = (pageWidth - wDim.w) / 2;
    const wy = (pageHeight - wDim.h) / 2;
    pdf.addImage(logoWatermarkImg.dataUrl, 'PNG', wx, wy, wDim.w, wDim.h);
  };

  drawWatermarkOnCurrentPage();

  const formattedDate = formatDatePt(issuedDate || new Date().toISOString().slice(0, 10));
  const effectiveSignerName =
    signerName || company.legalRepresentative || 'Representante Legal';
  const effectiveSignerRole =
    signerRole ||
    (isInstructorSigned
      ? labels.instructorSign
      : company.legalRepresentativeRole || 'Representante Legal');

  const isCertificateLayout =
    !isServiceDecl &&
    isCertificateDocumentLayout({
      includeWorkerReceipt: effectiveIncludeWorkerReceipt,
      referenceCode,
      documentTitle,
    });

  // ---- Corporate Letterhead ----
  if (isServiceDecl) {
    let logoBottomY = y;
    if (logoImg) {
      const dim = fitDimensions(logoImg.width, logoImg.height, 36, 18);
      pdf.addImage(logoImg.dataUrl, 'PNG', marginX, y, dim.w, dim.h);
      logoBottomY = y + dim.h;
    }
    const nifY = logoImg ? logoBottomY + 6 : y + 4;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`NIF:${company.nif || '—'}`, marginX, nifY);
    y = nifY + 14;
  } else {
    let leftTextX = marginX;
    let logoBottomY = y;
    let leftY = y + 4;
    if (isCertificateLayout) {
      if (logoImg) {
        const dim = fitDimensions(logoImg.width, logoImg.height, 34, 15);
        pdf.addImage(logoImg.dataUrl, 'PNG', marginX, y, dim.w, dim.h);
        logoBottomY = y + dim.h;
        leftY = logoBottomY + 5;
      }
    } else if (logoImg) {
      const dim = fitDimensions(logoImg.width, logoImg.height, 36, 15);
      pdf.addImage(logoImg.dataUrl, 'PNG', marginX, y, dim.w, dim.h);
      leftTextX = marginX + dim.w + 4;
      logoBottomY = y + dim.h;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(isCertificateLayout ? 11.5 : 12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(company.companyName || 'Entidade Empregadora', leftTextX, leftY);
    leftY += isCertificateLayout ? 4.4 : 4.5;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(isCertificateLayout ? 8.2 : 8.5);
    pdf.setTextColor(71, 85, 105);
    const meta1 = [company.nif ? `NIF: ${company.nif}` : '', company.city || '']
      .filter(Boolean)
      .join(' · ');
    if (meta1) {
      pdf.text(meta1, leftTextX, leftY);
      leftY += 3.8;
    }
    if (company.address) {
      pdf.text(company.address.slice(0, 82), leftTextX, leftY);
      leftY += 3.8;
    }
    const contacts = [company.phone, company.email].filter(Boolean).join(' · ');
    if (contacts) {
      pdf.text(contacts.slice(0, 82), leftTextX, leftY);
      leftY += 3.8;
    }

    // Right reference block
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(labels.reference, pageWidth - marginX, y + 3.5, { align: 'right' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(referenceCode || 'DOC-OFICIAL', pageWidth - marginX, y + 8, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`${labels.date}: ${formattedDate}`, pageWidth - marginX, y + 12.5, { align: 'right' });

    if (isCertificateLayout) {
      y = Math.max(logoBottomY, leftY, y + 16) + 10;
    } else {
      y = Math.max(logoBottomY, leftY, y + 15) + 3;
      pdf.setDrawColor(15, 23, 42);
      pdf.setLineWidth(0.6);
      pdf.line(marginX, y, pageWidth - marginX, y);
      y += 9;
    }
  }

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      drawWatermarkOnCurrentPage();
      y = 20;
    }
  };

  // ---- Rich Inline-Formatted Paragraphs (bold, italic, underline, alignment) ----
  const drawRichParagraph = (
    tokens: InlineToken[],
    indentMm: number,
    fontSize = 10,
    align: TextAlignment = 'justify',
    rightIndentMm = 0,
    afterGapMm = 2.2
  ) => {
    const lineHeight = fontSize * 0.48;
    const maxLineWidth = Math.max(20, contentWidth - indentMm - rightIndentMm);

    type PdfWordRun = {
      text: string;
      style: 'normal' | 'bold' | 'italic' | 'bolditalic';
      underline: boolean;
      isBold: boolean;
    };

    const wordRuns: PdfWordRun[] = [];
    for (const tk of tokens) {
      const style: PdfWordRun['style'] =
        tk.bold && tk.italic
          ? 'bolditalic'
          : tk.bold
          ? 'bold'
          : tk.italic
          ? 'italic'
          : 'normal';
      const parts = tk.text.split(/(\s+)/);
      for (const p of parts) {
        if (p) {
          wordRuns.push({
            text: p,
            style,
            underline: tk.underline,
            isBold: tk.bold,
          });
        }
      }
    }

    const wrappedLines: PdfWordRun[][] = [];
    let currentLine: PdfWordRun[] = [];
    let currentWidth = 0;

    pdf.setFontSize(fontSize);

    for (const wr of wordRuns) {
      if (currentLine.length === 0 && /^\s+$/.test(wr.text)) continue;
      pdf.setFont('helvetica', wr.style);
      const w = pdf.getTextWidth(wr.text);
      if (currentLine.length > 0 && currentWidth + w > maxLineWidth && !/^\s+$/.test(wr.text)) {
        wrappedLines.push(currentLine);
        currentLine = [wr];
        currentWidth = w;
      } else {
        currentLine.push(wr);
        currentWidth += w;
      }
    }
    if (currentLine.length > 0) wrappedLines.push(currentLine);

    wrappedLines.forEach((lineSegs, lineIdx) => {
      ensureSpace(lineHeight + 1);
      // Trim trailing whitespace token for accurate right/center/justify math
      const trimmedSegs = [...lineSegs];
      while (trimmedSegs.length > 0 && /^\s+$/.test(trimmedSegs[trimmedSegs.length - 1].text)) {
        trimmedSegs.pop();
      }

      const segWidths = trimmedSegs.map((seg) => {
        pdf.setFont('helvetica', seg.style);
        return pdf.getTextWidth(seg.text);
      });
      const totalWidth = segWidths.reduce((acc, w) => acc + w, 0);

      let cursorX = marginX + indentMm;
      let extraPerSpace = 0;

      if (align === 'center') {
        cursorX = marginX + indentMm + Math.max(0, (maxLineWidth - totalWidth) / 2);
      } else if (align === 'right') {
        cursorX = marginX + indentMm + Math.max(0, maxLineWidth - totalWidth);
      } else if (align === 'justify' && lineIdx < wrappedLines.length - 1) {
        const spaceCount = trimmedSegs.filter((s) => /^\s+$/.test(s.text)).length;
        const slack = maxLineWidth - totalWidth;
        if (spaceCount > 0 && slack > 0 && slack < maxLineWidth * 0.35) {
          extraPerSpace = slack / spaceCount;
        }
      }

      trimmedSegs.forEach((seg, segIdx) => {
        pdf.setFont('helvetica', seg.style);
        pdf.setTextColor(seg.isBold ? 15 : 30, seg.isBold ? 23 : 41, 59);
        const w = segWidths[segIdx];
        if (!/^\s+$/.test(seg.text)) {
          pdf.text(seg.text, cursorX, y);
          if (seg.underline) {
            pdf.setDrawColor(51, 65, 85);
            pdf.setLineWidth(0.22);
            pdf.line(cursorX, y + 0.85, cursorX + w, y + 0.85);
          }
          cursorX += w;
        } else {
          if (seg.underline) {
            pdf.setDrawColor(51, 65, 85);
            pdf.setLineWidth(0.22);
            pdf.line(cursorX, y + 0.85, cursorX + w + extraPerSpace, y + 0.85);
          }
          cursorX += w + extraPerSpace;
        }
      });

      y += lineHeight;
    });
    y += afterGapMm;
  };

  const cleanPdfBodyContent = stripTrailingDuplicateSignatureBlock(content, {
    signerName,
    signerRole,
    companyName: company.companyName,
    companyLegalRep: company.legalRepresentative,
    companyLegalRepRole: company.legalRepresentativeRole,
    employeeName,
  });
  const blocks = parseRichBlocks(cleanPdfBodyContent);
  blocks.forEach((block) => {
    if (block.kind === 'blank') {
      y += 2.6;
      return;
    }

    if (block.kind === 'divider') {
      ensureSpace(5);
      y += 1.5;
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.35);
      pdf.line(marginX, y, pageWidth - marginX, y);
      y += 4;
      return;
    }

    if (block.kind === 'heading') {
      const fontSize =
        block.level === 1
          ? isCertificateLayout
            ? 13.5
            : 12.5
          : block.level === 2
          ? 11
          : 10.2;
      y += block.level === 1 ? 2 : 2.8;
      drawRichParagraph(
        block.tokens,
        0,
        fontSize,
        block.align,
        0,
        block.level === 1 && isCertificateLayout ? 4.2 : 2
      );
      return;
    }

    if (block.kind === 'quote') {
      ensureSpace(8);
      y += 1;
      drawRichParagraph(block.tokens, 6, 9.5, block.align, 4, 2.5);
      return;
    }

    if (block.kind === 'bullet') {
      ensureSpace(5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(71, 85, 105);
      pdf.text('•', marginX + 1.5, y);
      drawRichParagraph(block.tokens, 5.5, 10, block.align, 0, 2);
      return;
    }

    if (block.kind === 'numbered') {
      ensureSpace(5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text(block.marker, marginX + 0.5, y);
      drawRichParagraph(block.tokens, 7.5, 10, block.align, 0, 2);
      return;
    }

    drawRichParagraph(
      block.tokens,
      0,
      isCertificateLayout ? 10.4 : 10,
      block.align,
      0,
      isCertificateLayout ? 2.8 : 2.2
    );
  });

  // ---- Signature + Official Stamp + Worker Receipt Block ----
  let cursorAfterPrimarySigs = y;
  if (isServiceDecl) {
    ensureSpace(46);
    y += 10;
    const sigCenterTop = y;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text('A DIRECÇÃO', pageWidth / 2, sigCenterTop, { align: 'center' });

    let lineCenterY = sigCenterTop + 20;
    if (sigImg) {
      const sDim = fitDimensions(sigImg.width, sigImg.height, 42, 14);
      pdf.addImage(
        sigImg.dataUrl,
        'PNG',
        pageWidth / 2 - sDim.w / 2,
        sigCenterTop + 3,
        sDim.w,
        sDim.h
      );
    }
    if (effectiveIncludeStamp && stampImg) {
      const stDim = fitDimensions(stampImg.width, stampImg.height, 30, 30);
      const stampX = sigImg ? pageWidth / 2 + 18 : pageWidth / 2 + 14;
      const stampY = sigCenterTop - 2;
      pdf.addImage(stampImg.dataUrl, 'PNG', stampX, stampY, stDim.w, stDim.h);
      lineCenterY = Math.max(lineCenterY, stampY + stDim.h - 2);
    }

    pdf.setDrawColor(15, 23, 42);
    pdf.setLineWidth(0.35);
    pdf.line(pageWidth / 2 - 28, lineCenterY, pageWidth / 2 + 28, lineCenterY);
    cursorAfterPrimarySigs = lineCenterY + 10;
  } else {
    ensureSpace(isCertificateLayout ? 54 : 46);
    if (isCertificateLayout) {
      y += 10;
    } else {
      y += 6;
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.35);
      pdf.line(marginX, y, pageWidth - marginX, y);
      y += 6;
    }

    const sigBlockTop = y;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(isCertificateLayout ? 9.5 : 8.5);
    pdf.setTextColor(51, 65, 85);
    pdf.text(isInstructorSigned ? labels.instructorSign : labels.employerSign, marginX, sigBlockTop);

    if (sigImg) {
      const sDim = fitDimensions(
        sigImg.width,
        sigImg.height,
        isCertificateLayout ? 48 : 42,
        isCertificateLayout ? 15 : 14
      );
      pdf.addImage(sigImg.dataUrl, 'PNG', marginX, sigBlockTop + 3, sDim.w, sDim.h);
    }

    let stampBottomY = sigBlockTop + 24;
    if (effectiveIncludeStamp) {
      if (isCertificateLayout) {
        if (stampImg) {
          const stDim = fitDimensions(stampImg.width, stampImg.height, 36, 36);
          const stampX = marginX + contentWidth - stDim.w - 14;
          const stampY = sigBlockTop - 2;
          pdf.addImage(stampImg.dataUrl, 'PNG', stampX, stampY, stDim.w, stDim.h);
          stampBottomY = stampY + stDim.h;
        } else {
          const boxW = 46;
          const boxH = 19;
          const boxX = marginX + contentWidth - boxW - 10;
          const boxY = sigBlockTop + 4;
          pdf.setDrawColor(30, 58, 138);
          pdf.setLineWidth(0.5);
          pdf.roundedRect(boxX, boxY, boxW, boxH, 1.8, 1.8);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(6.8);
          pdf.setTextColor(30, 58, 138);
          pdf.text((company.companyName || 'ENTIDADE').slice(0, 26).toUpperCase(), boxX + boxW / 2, boxY + 6, {
            align: 'center',
          });
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(6.2);
          pdf.text(`NIF: ${company.nif || '—'}`, boxX + boxW / 2, boxY + 11, { align: 'center' });
          pdf.text((company.stampText || 'RH & COMPLIANCE').slice(0, 26), boxX + boxW / 2, boxY + 15.5, {
            align: 'center',
          });
          stampBottomY = boxY + boxH;
        }
      } else if (stampImg) {
        const stDim = fitDimensions(stampImg.width, stampImg.height, 22, 22);
        pdf.addImage(stampImg.dataUrl, 'PNG', marginX + 52, sigBlockTop + 1, stDim.w, stDim.h);
        stampBottomY = sigBlockTop + 1 + stDim.h;
      } else {
        // Draw crisp institutional navy stamp box
        pdf.setDrawColor(30, 58, 138);
        pdf.setLineWidth(0.45);
        pdf.roundedRect(marginX + 50, sigBlockTop + 3, 36, 15, 1.5, 1.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(6.2);
        pdf.setTextColor(30, 58, 138);
        pdf.text((company.companyName || 'ENTIDADE').slice(0, 24).toUpperCase(), marginX + 68, sigBlockTop + 7.5, {
          align: 'center',
        });
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(5.8);
        pdf.text(`NIF: ${company.nif || '—'}`, marginX + 68, sigBlockTop + 11.5, { align: 'center' });
        pdf.text((company.stampText || 'RH & COMPLIANCE').slice(0, 24), marginX + 68, sigBlockTop + 15, {
          align: 'center',
        });
        stampBottomY = sigBlockTop + 18;
      }
    }

    const distinctPdfPrimary = resolveDistinctSignerLines(
      effectiveSignerName,
      effectiveSignerRole
    );
    const lineY = sigBlockTop + (isCertificateLayout ? 21 : 20);
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineWidth(0.3);
    pdf.line(marginX, lineY, marginX + (isCertificateLayout ? 66 : 46), lineY);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(isCertificateLayout ? 9.5 : 8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(distinctPdfPrimary.primaryLine, marginX, lineY + (isCertificateLayout ? 5 : 4));
    if (distinctPdfPrimary.secondaryLine) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(isCertificateLayout ? 8.5 : 7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(distinctPdfPrimary.secondaryLine, marginX, lineY + (isCertificateLayout ? 9.5 : 7.5));
    }

    if (isCertificateLayout && additionalSignatories.length === 0) {
      const dividerY = Math.max(lineY + 17, stampBottomY + 7);
      if (dividerY < pageHeight - 24) {
        pdf.setDrawColor(226, 232, 240);
        pdf.setLineWidth(0.28);
        pdf.line(marginX, dividerY, pageWidth - marginX, dividerY);
      }
    }

    if (effectiveIncludeWorkerReceipt) {
      const rightColX = marginX + 96;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(51, 65, 85);
      pdf.text(labels.workerReceipt, rightColX, sigBlockTop);

      if (workerSignatureInfo?.status === 'signed' && workerSigImg) {
        const wDim = fitDimensions(workerSigImg.width, workerSigImg.height, 42, 14);
        pdf.addImage(workerSigImg.dataUrl, 'PNG', rightColX, sigBlockTop + 3, wDim.w, wDim.h);
      } else if (workerSignatureInfo?.status === 'refused') {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(185, 28, 28);
        pdf.text('RECUSOU-SE A ASSINAR', rightColX, sigBlockTop + 12);
      }

      pdf.setDrawColor(148, 163, 184);
      pdf.line(rightColX, lineY, pageWidth - marginX, lineY);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);
      const workerLabel = `${employeeName || 'Trabalhador'}${employeeMec ? ` (Nº Mec. ${employeeMec})` : ''}`;
      pdf.text(workerLabel, rightColX, lineY + 4);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.2);
      if (workerSignatureInfo?.status === 'signed') {
        pdf.setTextColor(4, 120, 87);
        const decl = formatElectronicSignatureDeclaration(
          workerSignatureInfo.signerName || employeeName || 'Trabalhador',
          workerSignatureInfo.signedAtIso
        );
        const wrappedDecl = pdf.splitTextToSize(decl, pageWidth - marginX - rightColX);
        pdf.text(wrappedDecl, rightColX, lineY + 7.5);
      } else if (workerSignatureInfo?.status === 'refused') {
        pdf.setTextColor(185, 28, 28);
        pdf.text(
          `Recusa registada em ${formatSignTimestampPt(workerSignatureInfo.signedAtIso)}`,
          rightColX,
          lineY + 7.5
        );
      } else {
        pdf.setTextColor(100, 116, 139);
        pdf.text(labels.receivedCopyOn, rightColX, lineY + 7.5);
      }
    }

    cursorAfterPrimarySigs = lineY + 14;
  }

  // ---- Additional Signatories / Co-Signatories Grid (PDF) ----
  if (additionalSignatories.length > 0) {
    y = cursorAfterPrimarySigs + 2;
    const colGap = 14;
    const colW = (contentWidth - colGap) / 2;
    for (let i = 0; i < additionalSignatories.length; i += 2) {
      ensureSpace(34);
      const rowTop = y;
      const rowLineY = rowTop + 18;
      const pair = additionalSignatories.slice(i, i + 2);
      pair.forEach((sig, pairIdx) => {
        const colX = pairIdx === 0 ? marginX : marginX + colW + colGap;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.2);
        pdf.setTextColor(51, 65, 85);
        pdf.text((sig.headerLabel || 'Signatário').slice(0, 42), colX, rowTop);

        const eImg = extraSignatoryImgs[i + pairIdx];
        if (eImg) {
          const dim = fitDimensions(eImg.width, eImg.height, 40, 13);
          pdf.addImage(eImg.dataUrl, 'PNG', colX, rowTop + 2.5, dim.w, dim.h);
        }

        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(0.3);
        pdf.line(colX, rowLineY, colX + colW - 6, rowLineY);

        const distinctPdfExtra = resolveDistinctSignerLines(sig.name, sig.role);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text(distinctPdfExtra.primaryLine.slice(0, 48), colX, rowLineY + 4);

        if (distinctPdfExtra.secondaryLine) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.5);
          pdf.setTextColor(100, 116, 139);
          pdf.text(distinctPdfExtra.secondaryLine.slice(0, 52), colX, rowLineY + 7.5);
        }

        if (sig.includeDateLine) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7);
          pdf.setTextColor(100, 116, 139);
          pdf.text(
            'Data: ____ / ____ / ________',
            colX,
            distinctPdfExtra.secondaryLine ? rowLineY + 11 : rowLineY + 8
          );
        }
      });
      y = rowLineY + 15;
    }
    cursorAfterPrimarySigs = y;
  }

  // ---- Official Electronic Signature Verification Seal Box (PDF) ----
  if (workerSignatureInfo?.status === 'signed') {
    y = cursorAfterPrimarySigs + 4;
    ensureSpace(22);
    const declText = formatElectronicSignatureDeclaration(
      workerSignatureInfo.signerName || employeeName || 'Trabalhador',
      workerSignatureInfo.signedAtIso
    );
    const sealLines = pdf.splitTextToSize(declText, contentWidth - 10);
    const boxHeight = Math.max(15, 8 + sealLines.length * 4.2 + (workerSignatureInfo.verificationCode ? 4 : 0));
    pdf.setFillColor(236, 253, 245);
    pdf.setDrawColor(16, 185, 129);
    pdf.setLineWidth(0.35);
    pdf.roundedRect(marginX, y, contentWidth, boxHeight, 1.5, 1.5, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(6, 95, 70);
    pdf.text('CERTIFICAÇÃO DE ASSINATURA ELECTRÓNICA · LEXYLABORA', marginX + 4, y + 4.8);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor(4, 120, 87);
    pdf.text(sealLines, marginX + 4, y + 9.5);

    if (workerSignatureInfo.verificationCode) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(6, 95, 70);
      pdf.text(
        `Código de comprovativo: ${workerSignatureInfo.verificationCode}`,
        marginX + 4,
        y + 9.5 + sealLines.length * 4.1
      );
    }
    y += boxHeight + 4;
  }

  // ---- Two-Witness Refusal Attestation Block (PDF) ----
  if (
    workerSignatureInfo?.status === 'refused' &&
    workerSignatureInfo.witnesses &&
    workerSignatureInfo.witnesses.length > 0
  ) {
    y = cursorAfterPrimarySigs + 2;
    ensureSpace(38);
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.3);
    pdf.line(marginX, y, pageWidth - marginX, y);
    y += 5;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text('DECLARAÇÃO DE TESTEMUNHAS — RECUSA DE ASSINATURA', marginX, y);
    y += 4;
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(7.5);
    pdf.setTextColor(51, 65, 85);
    const docKindNoun =
      workerSignatureInfo.documentKind === 'convocation'
        ? 'Convocatória'
        : 'Advertência Escrita';
    const attestText = `Declaramos, na qualidade de testemunhas, que o(a) trabalhador(a) ${employeeName || 'Trabalhador'} recebeu a presente ${docKindNoun} mas recusou-se a assiná-la.`;
    const wrappedAttest = pdf.splitTextToSize(attestText, contentWidth);
    pdf.text(wrappedAttest, marginX, y);
    y += wrappedAttest.length * 3.6 + 3;

    const wTop = y;
    const wLineY = wTop + 17;
    workerSignatureInfo.witnesses.slice(0, 2).forEach((w, idx) => {
      const colX = idx === 0 ? marginX : marginX + 90;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(51, 65, 85);
      pdf.text(w.roleLabel, colX, wTop);

      const wImg = witnessSigImgs[idx];
      if (wImg) {
        const wDim = fitDimensions(wImg.width, wImg.height, 38, 12);
        pdf.addImage(wImg.dataUrl, 'PNG', colX, wTop + 2.5, wDim.w, wDim.h);
      }

      pdf.setDrawColor(148, 163, 184);
      pdf.line(colX, wLineY, colX + 74, wLineY);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(w.name, colX, wLineY + 3.8);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.6);
      pdf.setTextColor(w.signedAtIso ? 4 : 100, w.signedAtIso ? 120 : 116, w.signedAtIso ? 87 : 139);
      const witnessSignText = w.signedAtIso
        ? formatElectronicSignatureDeclaration(w.name, w.signedAtIso)
        : 'Aguardando assinatura electrónica';
      const wrappedWitnessText = pdf.splitTextToSize(witnessSignText, 76);
      pdf.text(wrappedWitnessText, colX, wLineY + 7.2);
    });
  }

  // ---- Compliance Footer on Every Page (strictly driven by Company Settings / Definições) ----
  const totalPages = pdf.getNumberOfPages();
  const serviceDeclFooterStr = isServiceDecl
    ? buildServiceDeclarationFooterLine(company)
    : '';
  const companyFooterStr = buildCompanyDocumentFooterLine(company);
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    if (isServiceDecl) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.6);
      pdf.setTextColor(51, 65, 85);
      if (serviceDeclFooterStr) {
        const wrappedDeclFooter = pdf.splitTextToSize(
          serviceDeclFooterStr,
          contentWidth - (totalPages > 1 ? 16 : 0)
        ) as string[];
        const baseDeclY = wrappedDeclFooter.length > 1 ? pageHeight - 16 : pageHeight - 14;
        wrappedDeclFooter.slice(0, 2).forEach((ln, idx) => {
          pdf.text(ln, pageWidth / 2, baseDeclY + idx * 3.4, { align: 'center' });
        });
      }
      if (totalPages > 1) {
        pdf.setFontSize(7);
        pdf.setTextColor(148, 163, 184);
        pdf.text(`${p}/${totalPages}`, pageWidth - marginX, pageHeight - 14, { align: 'right' });
      }
    } else if (isCertificateLayout) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.2);
      pdf.setTextColor(100, 116, 139);
      const certFooterFull = `${companyFooterStr}${referenceCode ? `   |   ${referenceCode}` : ''}`;
      const wrappedCertFooter = pdf.splitTextToSize(
        certFooterFull,
        contentWidth - (totalPages > 1 ? 16 : 0)
      ) as string[];
      const baseCertY = wrappedCertFooter.length > 1 ? pageHeight - 16 : pageHeight - 14;
      wrappedCertFooter.slice(0, 2).forEach((ln, idx) => {
        pdf.text(ln, marginX, baseCertY + idx * 3.4);
      });
      if (totalPages > 1) {
        pdf.text(`${p}/${totalPages}`, pageWidth - marginX, pageHeight - 14, { align: 'right' });
      }
    } else {
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, pageHeight - 16.5, pageWidth - marginX, pageHeight - 16.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(100, 116, 139);
      const wrappedStdFooter = pdf.splitTextToSize(
        companyFooterStr,
        Math.max(80, contentWidth - 36)
      ) as string[];
      const baseStdY = wrappedStdFooter.length > 1 ? pageHeight - 12.6 : pageHeight - 11.2;
      wrappedStdFooter.slice(0, 2).forEach((ln, idx) => {
        pdf.text(ln, marginX, baseStdY + idx * 3.2);
      });
      pdf.text(
        `${referenceCode ? `${referenceCode}  ·  ` : ''}${p}/${totalPages}`,
        pageWidth - marginX,
        pageHeight - 11.2,
        { align: 'right' }
      );
    }
  }

  const rawBase = referenceCode ? `${referenceCode}_${documentTitle}` : documentTitle;
  const fileBase = buildWorkerDocumentFilenameBase(rawBase, employeeName);
  const blob = pdf.output('blob');
  return { blob, filename: `${fileBase}.pdf` };
}

export async function exportDocumentToPdf(opts: ExportDocumentOptions): Promise<void> {
  const { blob, filename } = await generatePdfBlob(opts);
  triggerBlobDownload(blob, filename);
}

export interface ConsolidatedCompliancePdfOptions {
  language: AppLanguage;
  company: CompanySettings;
  periodLabel: string;
  deptFilter: string;
  totalEmployees: number;
  activeEmployees: number;
  warnings: Array<{
    code: string;
    employeeName: string;
    employeeMec: string;
    employeeDepartment: string;
    templateType: string;
    severity: string;
    infractionDate: string;
    issuedDate: string;
    status: string;
  }>;
  processes: Array<{
    code: string;
    employeeName: string;
    employeeMec: string;
    employeeDepartment: string;
    infractionCategory: string;
    instructorName: string;
    infractionDate: string;
    knowledgeDate: string;
    phaseLabel: string;
    status: string;
    finalMeasure: string;
    decisionDate: string;
    preventiveSuspension: boolean;
  }>;
  byDepartment: Array<{ departamento: string; advertencias: number; processos: number }>;
  byMeasure: Array<{ name: string; value: number }>;
  byCategory: Array<{ categoria: string; total: number }>;
  aiExecutiveSummary?: string;
  includeSignature?: boolean;
  includeStamp?: boolean;
  primarySigner?: DocumentSignatureEntry;
  additionalSignatories?: DocumentSignatureEntry[];
}

/**
 * Generates and downloads a consolidated A4 PDF Compliance & Disciplinary Processes report
 * reflecting all live filtered metrics, department breakdowns, detailed registers,
 * optional AI executive analysis, corporate letterhead, signature, and official stamp.
 */
export async function exportConsolidatedComplianceReportPdf(
  opts: ConsolidatedCompliancePdfOptions
): Promise<string> {
  const {
    language,
    company,
    periodLabel,
    deptFilter,
    totalEmployees,
    activeEmployees,
    warnings,
    processes,
    byDepartment,
    byMeasure,
    byCategory,
    aiExecutiveSummary,
    includeSignature = true,
    includeStamp = true,
    primarySigner,
    additionalSignatories = [],
  } = opts;

  const baseCopy =
    language === 'en'
      ? {
          reportTitle: 'CONSOLIDATED COMPLIANCE & DISCIPLINARY REPORT',
          subtitle: 'Applicable Labour Legislation',
          refLabel: 'REFERENCE',
          dateLabel: 'Issued on',
          periodLabel: 'Period',
          deptLabel: 'Department',
          allDepts: 'All departments',
          kpiEmployees: 'Workforce',
          kpiEmployeesSub: 'active',
          kpiOccurrences: 'Total Occurrences',
          kpiOccurrencesSub: 'warnings + processes',
          kpiWarnings: 'Written Warnings',
          kpiWarningsSub: 'severe',
          kpiProcesses: 'Disciplinary Processes',
          kpiProcessesSub: 'active',
          secDept: '1. OCCURRENCES BY DEPARTMENT',
          colDept: 'Department',
          colWarn: 'Warnings',
          colPd: 'Processes',
          colTotal: 'Total',
          secCatMeasures: '2. TOP INFRACTION CATEGORIES & APPLIED MEASURES',
          subCat: 'Main Infraction Categories',
          subMeasures: 'Disciplinary Measures in Processes',
          colCategory: 'Category',
          colMeasure: 'Measure',
          colCount: 'Count',
          secProcesses: '3. DISCIPLINARY PROCESSES REGISTER',
          colCode: 'Code',
          colWorker: 'Employee',
          colInfraction: 'Category',
          colPhaseStatus: 'Phase / Status',
          colFinalMeasure: 'Final Measure',
          colInstructor: 'Investigator',
          noProcesses: 'No disciplinary processes recorded for the selected filters.',
          secWarnings: '4. WRITTEN WARNINGS REGISTER',
          colSeverity: 'Severity',
          colDate: 'Issued',
          colStatus: 'Status',
          noWarnings: 'No written warnings recorded for the selected filters.',
          secAi: '5. EXECUTIVE COMPLIANCE ANALYSIS',
          issuerSign: 'Validated by Management / Compliance',
          footer: 'Lexylabora · Consolidated Compliance Report (Conforme Legislação Laboral Vigente)',
          page: 'Page',
        }
      : language === 'fr'
      ? {
          reportTitle: 'RAPPORT CONSOLIDÉ DE CONFORMITÉ ET PROCÉDURES DISCIPLINAIRES',
          subtitle: 'Loi Générale du Travail d’Angola (Législation du Travail en Vigueur du 27 décembre)',
          refLabel: 'RÉFÉRENCE',
          dateLabel: 'Émis le',
          periodLabel: 'Période',
          deptLabel: 'Département',
          allDepts: 'Tous les départements',
          kpiEmployees: 'Effectif',
          kpiEmployeesSub: 'actifs',
          kpiOccurrences: 'Total Occurrences',
          kpiOccurrencesSub: 'avertissements + dossiers',
          kpiWarnings: 'Avertissements Écrits',
          kpiWarningsSub: 'graves',
          kpiProcesses: 'Procédures Disciplinaires',
          kpiProcessesSub: 'en cours',
          secDept: '1. OCCURRENCES PAR DÉPARTEMENT',
          colDept: 'Département',
          colWarn: 'Avertiss.',
          colPd: 'Procédures',
          colTotal: 'Total',
          secCatMeasures: '2. PRINCIPALES CATÉGORIES ET MESURES APPLIQUÉES',
          subCat: 'Catégories d’Infractions',
          subMeasures: 'Mesures Disciplinaires',
          colCategory: 'Catégorie',
          colMeasure: 'Mesure',
          colCount: 'Nb',
          secProcesses: '3. REGISTRE DES PROCÉDURES DISCIPLINAIRES',
          colCode: 'Code',
          colWorker: 'Travailleur',
          colInfraction: 'Catégorie',
          colPhaseStatus: 'Phase / Statut',
          colFinalMeasure: 'Mesure Finale',
          colInstructor: 'Instructeur',
          noProcesses: 'Aucune procédure disciplinaire pour les filtres sélectionnés.',
          secWarnings: '4. REGISTRE DES AVERTISSEMENTS ÉCRITS',
          colSeverity: 'Gravité',
          colDate: 'Date',
          colStatus: 'Statut',
          noWarnings: 'Aucun avertissement écrit pour les filtres sélectionnés.',
          secAi: '5. ANALYSE EXÉCUTIVE DE CONFORMITÉ',
          issuerSign: 'Validé par la Direction / Compliance',
          footer: 'Lexylabora · Rapport Consolidé de Conformité (Conforme Legislação Laboral Vigente)',
          page: 'Page',
        }
      : language === 'es'
      ? {
          reportTitle: 'INFORME CONSOLIDADO DE CUMPLIMIENTO Y EXPEDIENTES',
          subtitle: 'Ley General del Trabajo de Angola (Legislación Laboral Vigente de 27 de diciembre)',
          refLabel: 'REFERENCIA',
          dateLabel: 'Emitido el',
          periodLabel: 'Período',
          deptLabel: 'Departamento',
          allDepts: 'Todos los departamentos',
          kpiEmployees: 'Plantilla',
          kpiEmployeesSub: 'activos',
          kpiOccurrences: 'Total Incidencias',
          kpiOccurrencesSub: 'amonest. + expedientes',
          kpiWarnings: 'Amonestaciones Escritas',
          kpiWarningsSub: 'graves',
          kpiProcesses: 'Expedientes Disciplinarios',
          kpiProcessesSub: 'en curso',
          secDept: '1. INCIDENCIAS POR DEPARTAMENTO',
          colDept: 'Departamento',
          colWarn: 'Amonest.',
          colPd: 'Expedientes',
          colTotal: 'Total',
          secCatMeasures: '2. PRINCIPALES TIPOLOGÍAS Y MEDIDAS APLICADAS',
          subCat: 'Principales Tipologías',
          subMeasures: 'Medidas Disciplinarias',
          colCategory: 'Tipología',
          colMeasure: 'Medida',
          colCount: 'Total',
          secProcesses: '3. REGISTRO DE EXPEDIENTES DISCIPLINARIOS',
          colCode: 'Código',
          colWorker: 'Trabajador',
          colInfraction: 'Tipología',
          colPhaseStatus: 'Fase / Estado',
          colFinalMeasure: 'Medida Final',
          colInstructor: 'Instructor',
          noProcesses: 'Sin expedientes disciplinarios para los filtros seleccionados.',
          secWarnings: '4. REGISTRO DE AMONESTACIONES ESCRITAS',
          colSeverity: 'Gravedad',
          colDate: 'Emisión',
          colStatus: 'Estado',
          noWarnings: 'Sin amonestaciones escritas para los filtros seleccionados.',
          secAi: '5. ANÁLISIS EJECUTIVO DE CUMPLIMIENTO',
          issuerSign: 'Validado por Dirección / Cumplimiento',
          footer: 'Lexylabora · Informe Consolidado de Cumplimiento (Conforme Legislação Laboral Vigente)',
          page: 'Página',
        }
      : {
          reportTitle: 'RELATÓRIO CONSOLIDADO DE COMPLIANCE E PROCESSOS',
          subtitle: 'Legislação Laboral Vigente',
          refLabel: 'REFERÊNCIA',
          dateLabel: 'Emitido em',
          periodLabel: 'Período',
          deptLabel: 'Departamento',
          allDepts: 'Todos os departamentos',
          kpiEmployees: 'Trabalhadores',
          kpiEmployeesSub: 'ativos',
          kpiOccurrences: 'Total Ocorrências',
          kpiOccurrencesSub: 'advertências + processos',
          kpiWarnings: 'Advertências Escritas',
          kpiWarningsSub: 'graves',
          kpiProcesses: 'Processos Disciplinares',
          kpiProcessesSub: 'em curso',
          secDept: '1. DISTRIBUIÇÃO DE OCORRÊNCIAS POR DEPARTAMENTO',
          colDept: 'Departamento',
          colWarn: 'Advertências',
          colPd: 'Processos',
          colTotal: 'Total',
          secCatMeasures: '2. PRINCIPAIS TIPOLOGIAS E MEDIDAS DISCIPLINARES',
          subCat: 'Principais Tipologias de Infrações',
          subMeasures: 'Medidas Aplicadas em Processos',
          colCategory: 'Tipologia',
          colMeasure: 'Medida Disciplinar',
          colCount: 'Qtd.',
          secProcesses: '3. REGISTO DE PROCESSOS DISCIPLINARES',
          colCode: 'Código',
          colWorker: 'Trabalhador',
          colInfraction: 'Infração',
          colPhaseStatus: 'Fase / Estado',
          colFinalMeasure: 'Medida Final',
          colInstructor: 'Instrutor',
          noProcesses: 'Sem processos disciplinares registados para os filtros selecionados.',
          secWarnings: '4. REGISTO DE ADVERTÊNCIAS ESCRITAS',
          colSeverity: 'Gravidade',
          colDate: 'Emissão',
          colStatus: 'Estado',
          noWarnings: 'Sem advertências escritas registadas para os filtros selecionados.',
          secAi: '5. ANÁLISE EXECUTIVA DE COMPLIANCE',
          issuerSign: 'Validado pela Direção / Compliance',
          footer: 'Lexylabora · Relatório Consolidado de Compliance Conforme Legislação Laboral Vigente',
          page: 'Página',
        };

  const copy = language === 'pt-ao' ? deepConvertToAngolaPreAO90(baseCopy) : baseCopy;

  const effectiveIncludeSignature = includeSignature !== false;
  const effectiveIncludeStamp = includeStamp !== false;

  const [logoImg, sigImg, stampImg] = await Promise.all([
    normalizeImageForExport(company.logoDataUrl),
    effectiveIncludeSignature
      ? normalizeImageForExport(primarySigner?.signatureDataUrl ?? company.signatureDataUrl)
      : Promise.resolve(null),
    effectiveIncludeStamp ? normalizeImageForExport(company.stampDataUrl) : Promise.resolve(null),
  ]);

  const extraReportSigImgs = await Promise.all(
    additionalSignatories.map((s) =>
      effectiveIncludeSignature
        ? normalizeImageForExport(s.signatureDataUrl)
        : Promise.resolve(null)
    )
  );

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 22;
  const todayStr = new Date().toISOString().slice(0, 10);
  const referenceCode = `REL-COMP-${todayStr.replace(/-/g, '')}`;
  const formattedToday = formatDatePt(todayStr);

  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = 18;
      return true;
    }
    return false;
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(marginX, y, contentWidth, 7.2, 1.2, 1.2, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(title, marginX + 3, y + 4.9);
    y += 10;
  };

  const truncateCell = (text: string, maxWidthMm: number, fontSize: number): string => {
    const clean = (text || '—').replace(/\s+/g, ' ').trim();
    pdf.setFontSize(fontSize);
    if (pdf.getTextWidth(clean) <= maxWidthMm) return clean;
    let lo = 0;
    let hi = clean.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (pdf.getTextWidth(`${clean.slice(0, mid)}…`) <= maxWidthMm) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return `${clean.slice(0, Math.max(1, lo))}…`;
  };

  // ---- Corporate Letterhead ----
  let leftTextX = marginX;
  let logoBottomY = y;
  if (logoImg) {
    const dim = fitDimensions(logoImg.width, logoImg.height, 34, 14);
    pdf.addImage(logoImg.dataUrl, 'PNG', marginX, y, dim.w, dim.h);
    leftTextX = marginX + dim.w + 4;
    logoBottomY = y + dim.h;
  }

  let leftY = y + 3.8;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(company.companyName || 'Entidade Empregadora', leftTextX, leftY);
  leftY += 4.2;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(71, 85, 105);
  const meta1 = [company.nif ? `NIF: ${company.nif}` : '', company.city || '']
    .filter(Boolean)
    .join(' · ');
  if (meta1) {
    pdf.text(meta1, leftTextX, leftY);
    leftY += 3.5;
  }
  const contacts = [company.phone, company.email].filter(Boolean).join(' · ');
  if (contacts) {
    pdf.text(contacts.slice(0, 72), leftTextX, leftY);
    leftY += 3.5;
  }

  // Right metadata block
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(copy.refLabel, pageWidth - marginX, y + 3.2, { align: 'right' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(30, 58, 138);
  pdf.text(referenceCode, pageWidth - marginX, y + 7.4, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`${copy.dateLabel}: ${formattedToday}`, pageWidth - marginX, y + 11.4, {
    align: 'right',
  });

  y = Math.max(logoBottomY, leftY, y + 14) + 2.5;
  pdf.setDrawColor(30, 58, 138);
  pdf.setLineWidth(0.7);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 6.5;

  // ---- Document Title & Filter Metadata Strip ----
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42);
  pdf.text(copy.reportTitle, marginX, y);
  y += 4.6;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.2);
  pdf.setTextColor(71, 85, 105);
  const filterSummary = `${copy.subtitle}   |   ${copy.periodLabel}: ${periodLabel}   |   ${copy.deptLabel}: ${deptFilter === 'Todos' ? copy.allDepts : deptFilter}`;
  const wrappedFilter = pdf.splitTextToSize(filterSummary, contentWidth);
  pdf.text(wrappedFilter, marginX, y);
  y += wrappedFilter.length * 3.8 + 3.5;

  // ---- Executive KPI Cards (4-column grid) ----
  const kpiGap = 3.5;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 20;
  const severeWarnings = warnings.filter((w) => w.severity === 'Grave').length;
  const activeProcesses = processes.filter((p) => p.status === 'Em Curso').length;
  const dismissals = processes.filter((p) =>
    (p.finalMeasure || '').toLowerCase().includes('despedimento')
  ).length;

  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    rgb: [number, number, number];
  }> = [
    {
      label: copy.kpiEmployees,
      value: String(totalEmployees),
      sub: `${activeEmployees} ${copy.kpiEmployeesSub}`,
      rgb: [15, 23, 42],
    },
    {
      label: copy.kpiOccurrences,
      value: String(warnings.length + processes.length),
      sub: copy.kpiOccurrencesSub,
      rgb: [30, 58, 138],
    },
    {
      label: copy.kpiWarnings,
      value: String(warnings.length),
      sub: `${severeWarnings} ${copy.kpiWarningsSub}`,
      rgb: [180, 83, 9],
    },
    {
      label: copy.kpiProcesses,
      value: String(processes.length),
      sub: `${activeProcesses} ${copy.kpiProcessesSub} · ${dismissals} desp.`,
      rgb: [185, 28, 28],
    },
  ];

  kpis.forEach((k, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, y, kpiW, kpiH, 1.8, 1.8, 'FD');

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(k.label, x + 3, y + 5.2);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(k.rgb[0], k.rgb[1], k.rgb[2]);
    pdf.text(k.value, x + 3, y + 12.6);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(truncateCell(k.sub, kpiW - 6, 6.8), x + 3, y + 17.2);
  });
  y += kpiH + 7;

  // ---- Section 1: By Department ----
  drawSectionHeading(copy.secDept);
  if (byDepartment.length === 0) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text('—', marginX + 2, y + 3);
    y += 8;
  } else {
    const maxDeptTotal = Math.max(1, ...byDepartment.map((d) => d.advertencias + d.processos));
    // Table Header
    pdf.setFillColor(30, 58, 138);
    pdf.rect(marginX, y, contentWidth, 6.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(255, 255, 255);
    pdf.text(copy.colDept, marginX + 2.5, y + 4.4);
    pdf.text(copy.colWarn, marginX + 95, y + 4.4, { align: 'right' });
    pdf.text(copy.colPd, marginX + 120, y + 4.4, { align: 'right' });
    pdf.text(copy.colTotal, marginX + 140, y + 4.4, { align: 'right' });
    y += 6.5;

    byDepartment.forEach((d, idx) => {
      if (ensureSpace(7)) {
        pdf.setFillColor(30, 58, 138);
        pdf.rect(marginX, y, contentWidth, 6.5, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(255, 255, 255);
        pdf.text(copy.colDept, marginX + 2.5, y + 4.4);
        pdf.text(copy.colWarn, marginX + 95, y + 4.4, { align: 'right' });
        pdf.text(copy.colPd, marginX + 120, y + 4.4, { align: 'right' });
        pdf.text(copy.colTotal, marginX + 140, y + 4.4, { align: 'right' });
        y += 6.5;
      }
      const tot = d.advertencias + d.processos;
      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, contentWidth, 6, 'F');
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(truncateCell(d.departamento, 74, 7.8), marginX + 2.5, y + 4.1);
      pdf.setTextColor(180, 83, 9);
      pdf.text(String(d.advertencias), marginX + 95, y + 4.1, { align: 'right' });
      pdf.setTextColor(30, 58, 138);
      pdf.text(String(d.processos), marginX + 120, y + 4.1, { align: 'right' });
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(tot), marginX + 140, y + 4.1, { align: 'right' });

      // Mini proportional bar
      const barX = marginX + 146;
      const barMaxW = contentWidth - 149;
      pdf.setFillColor(226, 232, 240);
      pdf.roundedRect(barX, y + 2, barMaxW, 2.2, 0.8, 0.8, 'F');
      const fillW = Math.max(2, (tot / maxDeptTotal) * barMaxW);
      pdf.setFillColor(30, 58, 138);
      pdf.roundedRect(barX, y + 2, fillW, 2.2, 0.8, 0.8, 'F');

      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.18);
      pdf.line(marginX, y + 6, marginX + contentWidth, y + 6);
      y += 6;
    });
    y += 5;
  }

  // ---- Section 2: Top Categories & Measures (Side-by-side 2 columns) ----
  if (byCategory.length > 0 || byMeasure.length > 0) {
    const maxRows = Math.max(byCategory.length, byMeasure.length, 1);
    ensureSpace(16 + Math.min(maxRows, 6) * 5.8);
    drawSectionHeading(copy.secCatMeasures);

    const colGap = 6;
    const halfW = (contentWidth - colGap) / 2;
    const leftX = marginX;
    const rightX = marginX + halfW + colGap;

    const startY = y;
    // Left sub-table: Categories
    let yL = startY;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    pdf.setTextColor(30, 58, 138);
    pdf.text(copy.subCat, leftX, yL + 3);
    yL += 5.2;
    pdf.setFillColor(241, 245, 249);
    pdf.rect(leftX, yL, halfW, 5.5, 'F');
    pdf.setFontSize(7.2);
    pdf.setTextColor(51, 65, 85);
    pdf.text(copy.colCategory, leftX + 2, yL + 3.8);
    pdf.text(copy.colCount, leftX + halfW - 2, yL + 3.8, { align: 'right' });
    yL += 5.5;

    (byCategory.length > 0 ? byCategory : [{ categoria: '—', total: 0 }]).forEach((item) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(30, 41, 59);
      pdf.text(truncateCell(item.categoria, halfW - 14, 7.5), leftX + 2, yL + 3.8);
      pdf.setFont('helvetica', 'bold');
      pdf.text(item.categoria === '—' ? '—' : String(item.total), leftX + halfW - 2, yL + 3.8, {
        align: 'right',
      });
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.15);
      pdf.line(leftX, yL + 5.3, leftX + halfW, yL + 5.3);
      yL += 5.3;
    });

    // Right sub-table: Measures
    let yR = startY;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    pdf.setTextColor(30, 58, 138);
    pdf.text(copy.subMeasures, rightX, yR + 3);
    yR += 5.2;
    pdf.setFillColor(241, 245, 249);
    pdf.rect(rightX, yR, halfW, 5.5, 'F');
    pdf.setFontSize(7.2);
    pdf.setTextColor(51, 65, 85);
    pdf.text(copy.colMeasure, rightX + 2, yR + 3.8);
    pdf.text(copy.colCount, rightX + halfW - 2, yR + 3.8, { align: 'right' });
    yR += 5.5;

    (byMeasure.length > 0 ? byMeasure : [{ name: '—', value: 0 }]).forEach((item) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(30, 41, 59);
      pdf.text(truncateCell(item.name, halfW - 14, 7.5), rightX + 2, yR + 3.8);
      pdf.setFont('helvetica', 'bold');
      pdf.text(item.name === '—' ? '—' : String(item.value), rightX + halfW - 2, yR + 3.8, {
        align: 'right',
      });
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.15);
      pdf.line(rightX, yR + 5.3, rightX + halfW, yR + 5.3);
      yR += 5.3;
    });

    y = Math.max(yL, yR) + 6;
  }

  // ---- Section 3: Disciplinary Processes Register ----
  drawSectionHeading(`${copy.secProcesses} (${processes.length})`);
  if (processes.length === 0) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(copy.noProcesses, marginX + 2, y + 3.5);
    y += 9;
  } else {
    const pdCols = [
      { label: copy.colCode, w: 22 },
      { label: copy.colWorker, w: 34 },
      { label: copy.colDept, w: 24 },
      { label: copy.colInfraction, w: 30 },
      { label: copy.colPhaseStatus, w: 28 },
      { label: copy.colFinalMeasure, w: 22 },
      { label: copy.colInstructor, w: 18 },
    ];

    const drawPdHeader = () => {
      pdf.setFillColor(30, 58, 138);
      pdf.rect(marginX, y, contentWidth, 6.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(255, 255, 255);
      let cx = marginX + 1.8;
      pdCols.forEach((col) => {
        pdf.text(truncateCell(col.label, col.w - 2.5, 7), cx, y + 4.4);
        cx += col.w;
      });
      y += 6.5;
    };

    drawPdHeader();

    processes.forEach((p, idx) => {
      if (ensureSpace(7.5)) {
        drawPdHeader();
      }
      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, contentWidth, 6.5, 'F');
      }
      const cells = [
        p.code,
        p.employeeName,
        p.employeeDepartment || '—',
        p.infractionCategory || '—',
        `${p.phaseLabel} (${p.status})`,
        p.finalMeasure || '—',
        p.instructorName || '—',
      ];
      let cx = marginX + 1.8;
      cells.forEach((val, cIdx) => {
        pdf.setFont('helvetica', cIdx === 0 ? 'bold' : 'normal');
        pdf.setFontSize(6.9);
        if (cIdx === 0) {
          pdf.setTextColor(30, 58, 138);
        } else if (cIdx === 5 && val.toLowerCase().includes('despedimento')) {
          pdf.setTextColor(185, 28, 28);
        } else {
          pdf.setTextColor(30, 41, 59);
        }
        pdf.text(truncateCell(val, pdCols[cIdx].w - 2.4, 6.9), cx, y + 4.3);
        cx += pdCols[cIdx].w;
      });
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.16);
      pdf.line(marginX, y + 6.5, marginX + contentWidth, y + 6.5);
      y += 6.5;
    });
    y += 6;
  }

  // ---- Section 4: Written Warnings Register ----
  drawSectionHeading(`${copy.secWarnings} (${warnings.length})`);
  if (warnings.length === 0) {
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(copy.noWarnings, marginX + 2, y + 3.5);
    y += 9;
  } else {
    const warnCols = [
      { label: copy.colCode, w: 22 },
      { label: copy.colWorker, w: 38 },
      { label: copy.colDept, w: 26 },
      { label: copy.colInfraction, w: 36 },
      { label: copy.colSeverity, w: 18 },
      { label: copy.colDate, w: 19 },
      { label: copy.colStatus, w: 19 },
    ];

    const drawWarnHeader = () => {
      pdf.setFillColor(180, 83, 9);
      pdf.rect(marginX, y, contentWidth, 6.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(255, 255, 255);
      let cx = marginX + 1.8;
      warnCols.forEach((col) => {
        pdf.text(truncateCell(col.label, col.w - 2.5, 7), cx, y + 4.4);
        cx += col.w;
      });
      y += 6.5;
    };

    drawWarnHeader();

    warnings.forEach((w, idx) => {
      if (ensureSpace(7.5)) {
        drawWarnHeader();
      }
      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, contentWidth, 6.5, 'F');
      }
      const cells = [
        w.code,
        w.employeeName,
        w.employeeDepartment || '—',
        w.templateType || '—',
        w.severity || '—',
        formatDatePt(w.issuedDate || w.infractionDate),
        w.status || '—',
      ];
      let cx = marginX + 1.8;
      cells.forEach((val, cIdx) => {
        pdf.setFont('helvetica', cIdx === 0 || cIdx === 4 ? 'bold' : 'normal');
        pdf.setFontSize(6.9);
        if (cIdx === 0) {
          pdf.setTextColor(180, 83, 9);
        } else if (cIdx === 4 && val === 'Grave') {
          pdf.setTextColor(185, 28, 28);
        } else {
          pdf.setTextColor(30, 41, 59);
        }
        pdf.text(truncateCell(val, warnCols[cIdx].w - 2.4, 6.9), cx, y + 4.3);
        cx += warnCols[cIdx].w;
      });
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.16);
      pdf.line(marginX, y + 6.5, marginX + contentWidth, y + 6.5);
      y += 6.5;
    });
    y += 6;
  }

  // ---- Section 5 (Optional): AI Executive Compliance Analysis ----
  if (aiExecutiveSummary && aiExecutiveSummary.trim().length > 0) {
    drawSectionHeading(copy.secAi);
    const blocks = parseRichBlocks(aiExecutiveSummary);
    blocks.forEach((block) => {
      if (block.kind === 'blank') {
        y += 2;
        return;
      }
      if (block.kind === 'divider') {
        ensureSpace(4);
        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.25);
        pdf.line(marginX, y + 1, marginX + contentWidth, y + 1);
        y += 3.5;
        return;
      }
      const plainLine = block.tokens.map((t) => t.text).join('');
      const isHeading = block.kind === 'heading';
      const prefix =
        block.kind === 'bullet'
          ? '• '
          : block.kind === 'numbered'
          ? `${block.marker} `
          : '';
      const indent = block.kind === 'bullet' || block.kind === 'numbered' ? 4 : 0;
      const fontSize = isHeading ? 9.5 : 8.5;
      pdf.setFont('helvetica', isHeading ? 'bold' : 'normal');
      pdf.setFontSize(fontSize);
      pdf.setTextColor(isHeading ? 15 : 30, isHeading ? 23 : 41, 59);
      const wrapped = pdf.splitTextToSize(`${prefix}${plainLine}`, contentWidth - indent);
      ensureSpace(wrapped.length * 4 + 2);
      pdf.text(wrapped, marginX + indent, y + 3.2);
      y += wrapped.length * 4 + (isHeading ? 2.2 : 1.6);
    });
    y += 4;
  }

  // ---- Signature & Official Stamp ----
  ensureSpace(34);
  y += 4;
  pdf.setDrawColor(203, 213, 225);
  pdf.setLineWidth(0.3);
  pdf.line(marginX, y, marginX + contentWidth, y);
  y += 5;

  const sigTop = y;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(51, 65, 85);
  pdf.text(copy.issuerSign, marginX, sigTop);

  if (sigImg) {
    const sDim = fitDimensions(sigImg.width, sigImg.height, 40, 12);
    pdf.addImage(sigImg.dataUrl, 'PNG', marginX, sigTop + 2.5, sDim.w, sDim.h);
  }
  if (effectiveIncludeStamp) {
    if (stampImg) {
      const stDim = fitDimensions(stampImg.width, stampImg.height, 20, 20);
      pdf.addImage(stampImg.dataUrl, 'PNG', marginX + 54, sigTop + 1, stDim.w, stDim.h);
    } else {
      pdf.setDrawColor(30, 58, 138);
      pdf.setLineWidth(0.4);
      pdf.roundedRect(marginX + 52, sigTop + 2.5, 36, 14, 1.5, 1.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6);
      pdf.setTextColor(30, 58, 138);
      pdf.text(
        (company.companyName || 'ENTIDADE').slice(0, 24).toUpperCase(),
        marginX + 70,
        sigTop + 6.8,
        { align: 'center' }
      );
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.5);
      pdf.text(`NIF: ${company.nif || '—'}`, marginX + 70, sigTop + 10.4, { align: 'center' });
      pdf.text((company.stampText || 'RH & COMPLIANCE').slice(0, 24), marginX + 70, sigTop + 13.8, {
        align: 'center',
      });
    }
  }

  const distinctReportPrimary = resolveDistinctSignerLines(
    primarySigner?.name || company.legalRepresentative || 'Representante Legal',
    primarySigner?.role || company.legalRepresentativeRole || 'Direção / Recursos Humanos'
  );
  const lineY = sigTop + 17.5;
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.28);
  pdf.line(marginX, lineY, marginX + 46, lineY);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(distinctReportPrimary.primaryLine, marginX, lineY + 3.8);
  if (distinctReportPrimary.secondaryLine) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(distinctReportPrimary.secondaryLine, marginX, lineY + 7);
  }

  if (additionalSignatories.length > 0) {
    y = lineY + 14;
    const colGap = 12;
    const colW = (contentWidth - colGap) / 2;
    for (let i = 0; i < additionalSignatories.length; i += 2) {
      ensureSpace(32);
      const rowTop = y;
      const rowLineY = rowTop + 17;
      const pair = additionalSignatories.slice(i, i + 2);
      pair.forEach((sig, pairIdx) => {
        const colX = pairIdx === 0 ? marginX : marginX + colW + colGap;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.6);
        pdf.setTextColor(71, 85, 105);
        pdf.text((sig.headerLabel || 'Signatário').slice(0, 42), colX, rowTop);

        const eImg = extraReportSigImgs[i + pairIdx];
        if (eImg) {
          const dim = fitDimensions(eImg.width, eImg.height, 36, 12);
          pdf.addImage(eImg.dataUrl, 'PNG', colX, rowTop + 2.5, dim.w, dim.h);
        }

        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(0.28);
        pdf.line(colX, rowLineY, colX + colW - 6, rowLineY);

        const distinctReportExtra = resolveDistinctSignerLines(sig.name, sig.role);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);
        pdf.text(distinctReportExtra.primaryLine.slice(0, 48), colX, rowLineY + 3.8);

        if (distinctReportExtra.secondaryLine) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.2);
          pdf.setTextColor(100, 116, 139);
          pdf.text(distinctReportExtra.secondaryLine.slice(0, 52), colX, rowLineY + 7);
        }

        if (sig.includeDateLine) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(6.8);
          pdf.setTextColor(100, 116, 139);
          pdf.text(
            'Data: ____ / ____ / ________',
            colX,
            distinctReportExtra.secondaryLine ? rowLineY + 10.5 : rowLineY + 7.5
          );
        }
      });
      y = rowLineY + 14;
    }
  }

  // ---- Page Footer on Every Page ----
  const totalPages = pdf.getNumberOfPages();
  const reportCompanyFooter = buildCompanyDocumentFooterLine(company) || copy.footer;
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, pageHeight - 14.5, pageWidth - marginX, pageHeight - 14.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 116, 139);
    const wrappedReportFooter = pdf.splitTextToSize(
      reportCompanyFooter,
      Math.max(80, contentWidth - 40)
    ) as string[];
    const baseReportY = wrappedReportFooter.length > 1 ? pageHeight - 10.8 : pageHeight - 9.6;
    wrappedReportFooter.slice(0, 2).forEach((ln, idx) => {
      pdf.text(ln, marginX, baseReportY + idx * 3.1);
    });
    pdf.text(
      `${referenceCode}  ·  ${copy.page} ${p}/${totalPages}`,
      pageWidth - marginX,
      pageHeight - 9.6,
      { align: 'right' }
    );
  }

  const filename = `${sanitizeFilename(`Relatorio_Compliance_LGT_${todayStr}`)}.pdf`;
  const blob = pdf.output('blob');
  triggerBlobDownload(blob, filename);
  return filename;
}

export interface FinalSettlementPdfOptions {
  language: AppLanguage;
  company: CompanySettings;
  employeeName: string;
  employeeMec: string;
  employeeRole: string;
  employeeDepartment: string;
  processCode?: string;
  baseSalaryFormatted: string;
  dailyRateFormatted: string;
  dailyDivisor: number;
  contractTypeLabel: string;
  cessationReasonLabel: string;
  companySizeLabel: string;
  seniorityLabel: string;
  admissionDate?: string;
  cessationDate?: string;
  lines: Array<{
    number: string;
    title: string;
    formulaMemory: string;
    amountFormatted: string;
  }>;
  totalGrossFormatted: string;
  otherCreditsDescription?: string;
  primarySigner?: DocumentSignatureEntry;
  includeSignature?: boolean;
  includeStamp?: boolean;
  blankSignatureSpace?: boolean;
  additionalSignatories?: DocumentSignatureEntry[];
}

/**
 * Generates and downloads an official A4 HR Receipt for Contract Termination Final Settlement
 * ("Recibo de Fecho de Contas / Quitação Final — Conforme Legislação Laboral Vigente") with corporate letterhead,
 * itemized breakdown + calculation memory, total in Kwanza (Kz), employer signature & stamp,
 * and worker receipt/quitação signature block.
 */
export async function generateFinalSettlementPdfBlob(
  opts: FinalSettlementPdfOptions
): Promise<{ blob: Blob; filename: string }> {
  const {
    language,
    company,
    employeeName,
    employeeMec,
    employeeRole,
    employeeDepartment,
    processCode,
    baseSalaryFormatted,
    dailyRateFormatted,
    dailyDivisor,
    contractTypeLabel,
    cessationReasonLabel,
    companySizeLabel,
    seniorityLabel,
    admissionDate,
    cessationDate,
    lines,
    totalGrossFormatted,
    primarySigner,
    includeSignature,
    includeStamp = true,
    blankSignatureSpace = false,
    additionalSignatories = [],
  } = opts;

  const baseCopy =
    language === 'en'
      ? {
          docTitle: 'FINAL SETTLEMENT STATEMENT (CONTRACT TERMINATION)',
          docSub: 'General Labour Law of Angola — Applicable Labour Legislation of 27 December (LGT)',
          refLabel: 'REFERENCE',
          issuedOn: 'Issued on',
          secWorker: '1. EMPLOYEE & CONTRACT DETAILS',
          lblWorker: 'Employee',
          lblMec: 'Employee No.',
          lblRole: 'Position / Department',
          lblProcess: 'Disciplinary Process',
          lblContract: 'Contract Type',
          lblReason: 'Termination Reason',
          lblSize: 'Company Dimension',
          lblSeniority: 'Seniority',
          lblDates: 'Hire / Termination Dates',
          lblSalary: 'Monthly Base Salary',
          lblDaily: `Daily Rate (÷ ${dailyDivisor})`,
          secTable: '2. ITEMIZED SETTLEMENT BREAKDOWN & CALCULATION MEMORY',
          colNo: '#',
          colDesc: 'Item & Calculation Memory',
          colAmount: 'Amount (Kz)',
          totalLabel: 'TOTAL GROSS PAYABLE (AOA / KZ)',
          legalTitle: '3. LEGAL NOTE & RECEIPT DECLARATION (Conforme Legislação Laboral Vigente)',
          legalNote:
            'This Final Settlement Statement sets out the gross labour credits payable upon termination of the employment contract under Applicable Labour Legislation of 27 December (LGT). Statutory tax and social security withholdings (IRT / INSS), where applicable by law, shall be processed in payroll compliance.',
          workerAck:
            'I declare that I have reviewed the breakdown above and received the settlement statement corresponding to my final labour credits on ____ / ____ / ________.',
          employerSign: 'For the Employer (HR / Management)',
          workerSign: 'Employee Signature & Acknowledgement',
          footer: 'Lexylabora · Official Final Settlement Statement (Conforme Legislação Laboral Vigente)',
          page: 'Page',
        }
      : language === 'fr'
        ? {
            docTitle: 'REÇU POUR SOLDE DE TOUT COMPTE (CESSATION DE CONTRAT)',
            docSub: 'Conforme Legislação Laboral Vigente',
            refLabel: 'RÉFÉRENCE',
            issuedOn: 'Émis le',
            secWorker: '1. IDENTIFICATION DU SALARIÉ ET DU CONTRAT',
            lblWorker: 'Salarié',
            lblMec: 'N.º Matricule',
            lblRole: 'Fonction / Département',
            lblProcess: 'Procédure Disciplinaire',
            lblContract: 'Type de Contrat',
            lblReason: 'Motif de Cessation',
            lblSize: 'Taille de l’Entreprise',
            lblSeniority: 'Ancienneté',
            lblDates: 'Dates Embauche / Fin',
            lblSalary: 'Salaire Mensuel de Base',
            lblDaily: `Taux Journalier (÷ ${dailyDivisor})`,
            secTable: '2. DÉTAIL DES RUBRIQUES ET MÉMOIRE DE CALCUL',
            colNo: '#',
            colDesc: 'Rubrique et Mémoire de Calcul',
            colAmount: 'Montant (Kz)',
            totalLabel: 'TOTAL BRUT À PAYER (AOA / KZ)',
            legalTitle: '3. NOTE LÉGALE ET QUITTANCE (Conforme Legislação Laboral Vigente)',
            legalNote:
              'Le présent décompte détaille les crédits bruts de fin de contrat calculés Conforme Legislação Laboral Vigente. Les retenues fiscales et sociales légales (IRT / INSS) applicables sont traitées conformément à la loi.',
            workerAck:
              'Je reconnais avoir pris connaissance du présent décompte de solde de tout compte le ____ / ____ / ________.',
            employerSign: 'Pour l’Employeur (Direction / RH)',
            workerSign: 'Signature du Salarié',
            footer: 'Lexylabora · Reçu Officiel de Solde de Tout Compte (Conforme Legislação Laboral Vigente)',
            page: 'Page',
          }
        : language === 'es'
          ? {
              docTitle: 'RECIBO DE FINIQUITO Y LIQUIDACIÓN FINAL',
              docSub: 'Legislación Laboral Vigente (LGT)',
              refLabel: 'REFERENCIA',
              issuedOn: 'Emitido el',
              secWorker: '1. DATOS DEL TRABAJADOR Y CONTRATO',
              lblWorker: 'Trabajador',
              lblMec: 'N.º Mecanográfico',
              lblRole: 'Cargo / Departamento',
              lblProcess: 'Proceso Disciplinario',
              lblContract: 'Tipo de Contrato',
              lblReason: 'Motivo de Cesación',
              lblSize: 'Dimensión de la Empresa',
              lblSeniority: 'Antigüedad',
              lblDates: 'Ingreso / Cesación',
              lblSalary: 'Salario Base Mensual',
              lblDaily: `Valor Diario (÷ ${dailyDivisor})`,
              secTable: '2. DETALLE DE CONCEPTOS Y MEMORIA DE CÁLCULO',
              colNo: '#',
              colDesc: 'Concepto y Memoria de Cálculo',
              colAmount: 'Importe (Kz)',
              totalLabel: 'TOTAL BRUTO A PAGAR (AOA / KZ)',
              legalTitle: '3. NOTA LEGAL Y RECIBÍ (Conforme Legislação Laboral Vigente)',
              legalNote:
                'El presente recibo de finiquito detalla los créditos laborales brutos devengados por la cesación del contrato conforme a la Legislación Laboral Vigente de 27 de Diciembre (LGT). Las retenciones legales (IRT / INSS) aplicables se liquidan según normativa vigente.',
              workerAck:
                'Declaro haber revisado y recibido copia del presente recibo de finiquito en fecha ____ / ____ / ________.',
              employerSign: 'Por la Entidad Empleadora (Dirección / RH)',
              workerSign: 'Firma y Recibí del Trabajador',
              footer: 'Lexylabora · Recibo Oficial de Finiquito (Conforme Legislação Laboral Vigente)',
              page: 'Página',
            }
          : {
              docTitle: 'RECIBO DE FECHO DE CONTAS (CESSAÇÃO DE CONTRATO)',
              docSub: 'Legislação Laboral Vigente',
              refLabel: 'REFERÊNCIA',
              issuedOn: 'Emitido em',
              secWorker: '1. IDENTIFICAÇÃO DO TRABALHADOR E CONTRATO',
              lblWorker: 'Trabalhador',
              lblMec: 'N.º Mecanográfico',
              lblRole: 'Função / Departamento',
              lblProcess: 'Processo Disciplinar',
              lblContract: 'Tipo de Contrato',
              lblReason: 'Motivo da Cessação',
              lblSize: 'Dimensão da Empresa',
              lblSeniority: 'Antiguidade',
              lblDates: 'Admissão / Cessação',
              lblSalary: 'Salário Base Mensal',
              lblDaily: `Valor Dia (÷ ${dailyDivisor})`,
              secTable: '2. DETALHAMENTO DAS RUBRICAS E MEMÓRIA DE CÁLCULO',
              colNo: '#',
              colDesc: 'Rubrica e Memória de Cálculo',
              colAmount: 'Valor (Kz)',
              totalLabel: 'TOTAL GERAL BRUTO A PAGAR (AOA / KZ)',
              legalTitle: '3. ENQUADRAMENTO LEGAL E DECLARAÇÃO DE QUITAÇÃO (Conforme Legislação Laboral Vigente)',
              legalNote:
                'O presente recibo discrimina os créditos laborais brutos apurados na cessação do contrato de trabalho nos termos da Legislação Laboral Vigente. As retenções legais eventualmente aplicáveis (IRT e INSS) sobre as rubricas sujeitas a tributação são processadas em conformidade com a legislação fiscal e de segurança social em vigor.',
              workerAck:
                'Declaro que tomei conhecimento da memória de cálculo supra e recebi o presente documento de fecho de contas em ____ / ____ / ________.',
              employerSign: 'Pela Entidade Empregadora (Direção / RH)',
              workerSign: 'Tomada de Conhecimento e Assinatura do Trabalhador',
              footer: 'Lexylabora · Recibo Oficial de Fecho de Contas (Conforme Legislação Laboral Vigente)',
              page: 'Página',
            };

  const copy = language === 'pt-ao' ? deepConvertToAngolaPreAO90(baseCopy) : baseCopy;

  const effectiveIncludeSignature =
    includeSignature !== undefined ? includeSignature : !blankSignatureSpace;
  const effectiveIncludeStamp = includeStamp !== false;

  const [logoImg, sigImg, stampImg] = await Promise.all([
    normalizeImageForExport(company.logoDataUrl),
    effectiveIncludeSignature
      ? normalizeImageForExport(primarySigner?.signatureDataUrl ?? company.signatureDataUrl)
      : Promise.resolve(null),
    effectiveIncludeStamp ? normalizeImageForExport(company.stampDataUrl) : Promise.resolve(null),
  ]);

  const extraSettlementSigImgs = await Promise.all(
    additionalSignatories.map((s) =>
      effectiveIncludeSignature
        ? normalizeImageForExport(s.signatureDataUrl)
        : Promise.resolve(null)
    )
  );

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 20;
  const todayStr = new Date().toISOString().slice(0, 10);
  const refCode = `FC-${todayStr.replace(/-/g, '')}${employeeMec ? `-${employeeMec.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}` : ''}`;
  const formattedToday = formatDatePt(todayStr);

  let y = 15;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      pdf.addPage();
      y = 18;
    }
  };

  const drawSectionBar = (title: string) => {
    ensureSpace(12);
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(marginX, y, contentWidth, 6.8, 1.2, 1.2, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor(15, 23, 42);
    pdf.text(title, marginX + 3, y + 4.7);
    y += 9.2;
  };

  // ---- Corporate Letterhead ----
  let leftTextX = marginX;
  let logoBottomY = y;
  if (logoImg) {
    const dim = fitDimensions(logoImg.width, logoImg.height, 34, 14);
    pdf.addImage(logoImg.dataUrl, 'PNG', marginX, y, dim.w, dim.h);
    leftTextX = marginX + dim.w + 4;
    logoBottomY = y + dim.h;
  }

  let leftY = y + 3.6;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text(company.companyName || 'Entidade Empregadora', leftTextX, leftY);
  leftY += 4.1;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.6);
  pdf.setTextColor(71, 85, 105);
  const metaParts: string[] = [];
  if (company.nif) metaParts.push(`NIF: ${company.nif}`);
  if (company.city) metaParts.push(company.city);
  if (metaParts.length > 0) {
    pdf.text(metaParts.join(' · '), leftTextX, leftY);
    leftY += 3.5;
  }
  const contactParts: string[] = [];
  if (company.address) contactParts.push(company.address);
  if (company.phone) contactParts.push(company.phone);
  if (contactParts.length > 0) {
    pdf.text(contactParts.join(' · ').slice(0, 75), leftTextX, leftY);
    leftY += 3.5;
  }

  // Right ref block
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(30, 58, 138);
  pdf.text(`${copy.refLabel}: ${refCode}`, pageWidth - marginX, y + 3.6, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`${copy.issuedOn}: ${formattedToday}`, pageWidth - marginX, y + 7.6, { align: 'right' });

  y = Math.max(logoBottomY, leftY) + 3.2;
  pdf.setDrawColor(30, 58, 138);
  pdf.setLineWidth(0.6);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 6.5;

  // ---- Document Title ----
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(15, 23, 42);
  pdf.text(copy.docTitle, marginX, y);
  y += 4.6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.2);
  pdf.setTextColor(71, 85, 105);
  pdf.text(copy.docSub, marginX, y);
  y += 6.5;

  // ---- Section 1: Worker & Contract Details ----
  drawSectionBar(copy.secWorker);

  const datesStr =
    admissionDate || cessationDate
      ? `${admissionDate ? formatDatePt(admissionDate) : '—'}  →  ${cessationDate ? formatDatePt(cessationDate) : '—'}`
      : '—';

  const infoRows: Array<[string, string, string, string]> = [
    [
      copy.lblWorker,
      employeeName || '—',
      copy.lblMec,
      employeeMec || '—',
    ],
    [
      copy.lblRole,
      [employeeRole, employeeDepartment].filter(Boolean).join(' · ') || '—',
      copy.lblProcess,
      processCode || '—',
    ],
    [
      copy.lblContract,
      contractTypeLabel,
      copy.lblSize,
      companySizeLabel,
    ],
    [
      copy.lblReason,
      cessationReasonLabel,
      copy.lblSeniority,
      seniorityLabel,
    ],
    [
      copy.lblSalary,
      baseSalaryFormatted,
      copy.lblDaily,
      dailyRateFormatted,
    ],
    [copy.lblDates, datesStr, '', ''],
  ];

  const halfW = contentWidth / 2 - 2;
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.25);
  const gridTop = y;
  const rowH = 7.4;

  infoRows.forEach((row, idx) => {
    const ry = gridTop + idx * rowH;
    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginX, ry, contentWidth, rowH, 'F');
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`${row[0]}:`, marginX + 2.5, ry + 3.1);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text(String(row[1]).slice(0, 48), marginX + 2.5, ry + 6.3);

    if (row[2]) {
      const rx = marginX + halfW + 4;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.2);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`${row[2]}:`, rx, ry + 3.1);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(row[3]).slice(0, 44), rx, ry + 6.3);
    }
  });
  pdf.rect(marginX, gridTop, contentWidth, infoRows.length * rowH, 'S');
  y = gridTop + infoRows.length * rowH + 6.5;

  // ---- Section 2: Breakdown Table ----
  drawSectionBar(copy.secTable);

  // Table header
  const colNoW = 10;
  const colAmtW = 38;
  const colDescW = contentWidth - colNoW - colAmtW;

  pdf.setFillColor(15, 23, 42);
  pdf.rect(marginX, y, contentWidth, 7.2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.6);
  pdf.setTextColor(255, 255, 255);
  pdf.text(copy.colNo, marginX + 2.5, y + 4.9);
  pdf.text(copy.colDesc, marginX + colNoW + 2, y + 4.9);
  pdf.text(copy.colAmount, pageWidth - marginX - 2.5, y + 4.9, { align: 'right' });
  y += 7.2;

  lines.forEach((line, idx) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    const wrappedFormula = pdf.splitTextToSize(line.formulaMemory, colDescW - 4) as string[];
    const calcRowH = Math.max(10.5, 6.2 + wrappedFormula.length * 3.4);
    ensureSpace(calcRowH + 2);

    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(marginX, y, contentWidth, calcRowH, 'F');
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.2);
    pdf.line(marginX, y + calcRowH, pageWidth - marginX, y + calcRowH);

    // Number
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(line.number, marginX + 2.5, y + 4.8);

    // Title
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor(15, 23, 42);
    pdf.text(line.title, marginX + colNoW + 2, y + 4.6);

    // Formula memory
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.1);
    pdf.setTextColor(71, 85, 105);
    wrappedFormula.forEach((fl, fi) => {
      pdf.text(fl, marginX + colNoW + 2, y + 8.3 + fi * 3.4);
    });

    // Amount right-aligned
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.4);
    pdf.setTextColor(15, 23, 42);
    pdf.text(line.amountFormatted, pageWidth - marginX - 2.5, y + 5.2, { align: 'right' });

    y += calcRowH;
  });

  // Total Row
  ensureSpace(14);
  pdf.setFillColor(30, 58, 138);
  pdf.rect(marginX, y + 1, contentWidth, 10.5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.8);
  pdf.setTextColor(255, 255, 255);
  pdf.text(copy.totalLabel, marginX + 3.5, y + 7.5);
  pdf.setFontSize(11);
  pdf.text(totalGrossFormatted, pageWidth - marginX - 3.5, y + 7.6, { align: 'right' });
  y += 16.5;

  // ---- Section 3: Legal Note & Quitação ----
  ensureSpace(46);
  drawSectionBar(copy.legalTitle);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.6);
  pdf.setTextColor(51, 65, 85);
  const legalWrapped = pdf.splitTextToSize(copy.legalNote, contentWidth) as string[];
  legalWrapped.forEach((ln) => {
    pdf.text(ln, marginX, y);
    y += 3.6;
  });
  y += 2;
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(7.6);
  pdf.setTextColor(30, 41, 59);
  const ackWrapped = pdf.splitTextToSize(copy.workerAck, contentWidth) as string[];
  ackWrapped.forEach((ln) => {
    pdf.text(ln, marginX, y);
    y += 3.6;
  });
  y += 6;

  // ---- Signature & Stamp Block (Left: Employer, Right: Worker) ----
  ensureSpace(34);
  const sigTop = y;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.6);
  pdf.setTextColor(71, 85, 105);
  pdf.text(copy.employerSign, marginX, sigTop);
  pdf.text(copy.workerSign, marginX + halfW + 4, sigTop);

  if (sigImg) {
    const dim = fitDimensions(sigImg.width, sigImg.height, 36, 13);
    pdf.addImage(sigImg.dataUrl, 'PNG', marginX + 2, sigTop + 2.5, dim.w, dim.h);
  }
  if (effectiveIncludeStamp) {
    if (stampImg) {
      const dim = fitDimensions(stampImg.width, stampImg.height, 24, 15);
      pdf.addImage(stampImg.dataUrl, 'PNG', marginX + 46, sigTop + 1.5, dim.w, dim.h);
    } else if (company.stampText || company.companyName) {
      pdf.setDrawColor(30, 58, 138);
      pdf.setLineWidth(0.35);
      pdf.roundedRect(marginX + 45, sigTop + 2.5, 34, 13, 1.5, 1.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(5.8);
      pdf.setTextColor(30, 58, 138);
      pdf.text(
        (company.companyName || 'ENTIDADE').slice(0, 22).toUpperCase(),
        marginX + 62,
        sigTop + 6.5,
        { align: 'center' }
      );
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.4);
      pdf.text(`NIF: ${company.nif || '—'}`, marginX + 62, sigTop + 9.8, { align: 'center' });
      pdf.text((company.stampText || 'RH & COMPLIANCE').slice(0, 22), marginX + 62, sigTop + 13, {
        align: 'center',
      });
    }
  }

  const distinctSettlementPrimary = resolveDistinctSignerLines(
    primarySigner?.name || company.legalRepresentative || 'Representante Legal',
    primarySigner?.role || company.legalRepresentativeRole || 'Direção / Recursos Humanos'
  );
  const lineY = sigTop + 17.5;
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.28);
  pdf.line(marginX, lineY, marginX + 78, lineY);
  pdf.line(marginX + halfW + 4, lineY, pageWidth - marginX, lineY);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(15, 23, 42);
  pdf.text(distinctSettlementPrimary.primaryLine, marginX, lineY + 3.8);
  pdf.text(employeeName || 'Trabalhador(a)', marginX + halfW + 4, lineY + 3.8);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(100, 116, 139);
  if (distinctSettlementPrimary.secondaryLine) {
    pdf.text(distinctSettlementPrimary.secondaryLine, marginX, lineY + 7);
  }
  pdf.text(employeeMec ? `N.º Mec.: ${employeeMec}` : '', marginX + halfW + 4, lineY + 7);

  if (additionalSignatories.length > 0) {
    y = lineY + 14;
    for (let i = 0; i < additionalSignatories.length; i += 2) {
      ensureSpace(32);
      const rowTop = y;
      const rowLineY = rowTop + 17;
      const pair = additionalSignatories.slice(i, i + 2);
      pair.forEach((sig, pairIdx) => {
        const colX = pairIdx === 0 ? marginX : marginX + halfW + 4;
        const colEnd = pairIdx === 0 ? marginX + halfW - 2 : pageWidth - marginX;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.6);
        pdf.setTextColor(71, 85, 105);
        pdf.text((sig.headerLabel || 'Signatário').slice(0, 42), colX, rowTop);

        const eImg = extraSettlementSigImgs[i + pairIdx];
        if (eImg) {
          const dim = fitDimensions(eImg.width, eImg.height, 36, 13);
          pdf.addImage(eImg.dataUrl, 'PNG', colX + 2, rowTop + 2.5, dim.w, dim.h);
        }

        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(0.28);
        pdf.line(colX, rowLineY, colEnd, rowLineY);

        const distinctSettlementExtra = resolveDistinctSignerLines(sig.name, sig.role);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);
        pdf.text(distinctSettlementExtra.primaryLine.slice(0, 48), colX, rowLineY + 3.8);

        if (distinctSettlementExtra.secondaryLine) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.2);
          pdf.setTextColor(100, 116, 139);
          pdf.text(distinctSettlementExtra.secondaryLine.slice(0, 52), colX, rowLineY + 7);
        }
        if (sig.includeDateLine) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(6.8);
          pdf.setTextColor(100, 116, 139);
          pdf.text(
            'Data: ____ / ____ / ________',
            colX,
            distinctSettlementExtra.secondaryLine ? rowLineY + 10.4 : rowLineY + 7.4
          );
        }
      });
      y = rowLineY + 14;
    }
  }

  // ---- Page Footer on Every Page ----
  const totalPages = pdf.getNumberOfPages();
  const settlementCompanyFooter = buildCompanyDocumentFooterLine(company) || copy.footer;
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, pageHeight - 14.5, pageWidth - marginX, pageHeight - 14.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 116, 139);
    const wrappedSettleFooter = pdf.splitTextToSize(
      settlementCompanyFooter,
      Math.max(80, contentWidth - 40)
    ) as string[];
    const baseSettleY = wrappedSettleFooter.length > 1 ? pageHeight - 10.8 : pageHeight - 9.6;
    wrappedSettleFooter.slice(0, 2).forEach((ln, idx) => {
      pdf.text(ln, marginX, baseSettleY + idx * 3.1);
    });
    pdf.text(
      `${refCode}  ·  ${copy.page} ${p}/${totalPages}`,
      pageWidth - marginX,
      pageHeight - 9.6,
      { align: 'right' }
    );
  }

  const fileBase = buildWorkerDocumentFilenameBase(
    `Fecho_de_Contas_${todayStr}`,
    employeeName
  );
  const filename = `${fileBase}.pdf`;
  const blob = pdf.output('blob');
  return { blob, filename };
}

export async function exportFinalSettlementPdf(opts: FinalSettlementPdfOptions): Promise<string> {
  const { blob, filename } = await generateFinalSettlementPdfBlob(opts);
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Converts a generated PDF Blob into an inline data URL only if it fits comfortably within
 * Firestore's safe inline document payload budget (~640 KB).
 */
export async function pdfBlobToSafeInlineDataUrl(
  blob: Blob,
  maxDataUrlChars = 640_000
): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:application/pdf;base64,') && result.length <= maxDataUrlChars) {
        resolve(result);
      } else {
        resolve('');
      }
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

function formatInvoiceMoney(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toLocaleString('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === 'USD' ? `$ ${formatted}` : currency === 'EUR' ? `€ ${formatted}` : `${formatted} Kz`;
}

function formatInvoiceIsoDate(iso?: string): string {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : clean;
}

/**
 * Generates an official A4 PDF Blob for a Supplier Invoice / Credit Note (Factura / Nota de Crédito)
 * matching the on-screen invoice sheet, ready for email attachment or download.
 */
export async function generateAdminInvoicePdfBlob(
  invoice: AdminInvoice,
  billingConfig: PlatformBillingPublicConfig
): Promise<{ blob: Blob; filename: string }> {
  const isCreditNote = invoice.documentType === 'NC';
  const docLabel = isCreditNote ? 'NOTA DE CRÉDITO' : 'FACTURA';
  const statusLabel =
    invoice.status === 'paga'
      ? 'Paga'
      : invoice.status === 'vencida'
      ? 'Vencida'
      : invoice.status === 'anulada'
      ? 'Anulada'
      : 'Emitida';

  const issuerName =
    invoice.issuerName || billingConfig.issuerCompanyName || 'Multimetas, Lda. — Lexylabora';
  const issuerNif = invoice.issuerNif || billingConfig.issuerNif || '—';
  const issuerAddress =
    invoice.issuerAddress || billingConfig.issuerAddress || 'Luanda, República de Angola';
  const issuerCity = billingConfig.issuerCity || 'Luanda';
  const issuerPhone = billingConfig.issuerPhone || billingConfig.supportPhone || '';
  const issuerEmail = billingConfig.issuerEmail || billingConfig.supportEmail || '';
  const issuerIban = invoice.issuerIban || billingConfig.bankIban || '';
  const footerNote =
    billingConfig.invoiceFooterNote ||
    'Processado por sistema informático Lexylabora · Documento válido para efeitos de facturação e controlo de subscrição.';

  const paymentMethodLabel =
    invoice.paymentMethod === 'paypay'
      ? 'PayPay AO'
      : invoice.paymentMethod === 'multicaixa_express'
      ? 'Multicaixa Express'
      : invoice.paymentMethod === 'referencia_bancaria'
      ? 'Referência Bancária'
      : invoice.paymentMethod === 'transferencia_iban'
      ? 'Transferência Bancária (IBAN)'
      : 'Pagamento Manual';

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 16;

  pdf.setFillColor(15, 23, 42);
  pdf.rect(margin, y, contentW, 1.4, 'F');
  y += 6;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42);
  pdf.text(issuerName, margin, y);
  pdf.setFontSize(15);
  pdf.text(docLabel, pageW - margin, y, { align: 'right' });

  y += 5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`NIF: ${issuerNif}`, margin, y);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(15, 23, 42);
  pdf.text(invoice.invoiceNumber, pageW - margin, y, { align: 'right' });

  y += 4.3;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`${issuerAddress}${issuerCity ? ` · ${issuerCity}` : ''}`, margin, y);
  pdf.text(
    `${isCreditNote && invoice.originalInvoiceNumber ? `Ref. ${invoice.originalInvoiceNumber} · ` : ''}Série: ${invoice.series || (isCreditNote ? 'NC' : 'FT')} · Moeda: ${invoice.currency}`,
    pageW - margin,
    y,
    { align: 'right' }
  );

  y += 4.3;
  const contactLine = [issuerPhone ? `Tel: ${issuerPhone}` : '', issuerEmail].filter(Boolean).join(' · ');
  if (contactLine) pdf.text(contactLine, margin, y);
  pdf.text(
    `Emissão: ${formatInvoiceIsoDate(invoice.issueDate)} · Vencimento: ${formatInvoiceIsoDate(invoice.dueDate)}`,
    pageW - margin,
    y,
    { align: 'right' }
  );

  y += 4.3;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(
    invoice.status === 'paga' ? 4 : invoice.status === 'vencida' ? 190 : 180,
    invoice.status === 'paga' ? 120 : invoice.status === 'vencida' ? 18 : 83,
    invoice.status === 'paga' ? 87 : invoice.status === 'vencida' ? 60 : 9
  );
  pdf.text(`Estado: ${statusLabel}`, pageW - margin, y, { align: 'right' });
  if (invoice.paidAtIso) {
    y += 4;
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Liquidada em: ${formatInvoiceIsoDate(invoice.paidAtIso)}`, pageW - margin, y, { align: 'right' });
  }

  y += 7;
  pdf.setDrawColor(226, 232, 240);
  pdf.line(margin, y, pageW - margin, y);
  y += 6;

  const colMid = margin + contentW * 0.56;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text('DADOS DO CLIENTE / ADQUIRENTE', margin, y);
  pdf.text('DADOS DE PAGAMENTO', colMid, y);

  y += 4.8;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(invoice.companyName || invoice.clientName, margin, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(`Método: ${paymentMethodLabel}`, colMid, y);

  y += 4.3;
  pdf.setTextColor(51, 65, 85);
  pdf.text(`Titular: ${invoice.clientName}`, margin, y);
  pdf.text(`Referência: ${invoice.paymentReference || invoice.invoiceNumber}`, colMid, y);

  y += 4.3;
  pdf.text(`NIF: ${invoice.clientNif || 'Consumidor Final / A indicar'}`, margin, y);
  pdf.text(`Plano: ${invoice.planName || 'Subscrição Lexylabora'}`, colMid, y);

  y += 4.3;
  pdf.text(`E-mail: ${invoice.clientEmail}`, margin, y);
  if (issuerIban) pdf.text(`IBAN: ${issuerIban}`, colMid, y);

  if (invoice.clientAddress) {
    y += 4.3;
    pdf.text(`Morada: ${invoice.clientAddress.slice(0, 72)}`, margin, y);
  }

  y += 8;

  // Items Table
  pdf.setFillColor(241, 245, 249);
  pdf.rect(margin, y, contentW, 7.5, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(margin, y, contentW, 7.5, 'S');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(30, 41, 59);
  pdf.text('#', margin + 2.5, y + 5);
  pdf.text('Descrição do Serviço / Plano', margin + 10, y + 5);
  pdf.text('Qtd.', margin + 104, y + 5, { align: 'right' });
  pdf.text('Preço Unit.', margin + 132, y + 5, { align: 'right' });
  pdf.text('Desc.', margin + 148, y + 5, { align: 'right' });
  pdf.text('Total', pageW - margin - 2.5, y + 5, { align: 'right' });
  y += 7.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(15, 23, 42);
  invoice.items.forEach((item, idx) => {
    const lineGross = item.quantity * item.unitPrice;
    const lineNet = lineGross - (lineGross * (item.discountPercent || 0)) / 100;
    const descLines = pdf.splitTextToSize(item.description || 'Serviço Lexylabora', 86);
    const rowH = Math.max(7.5, descLines.length * 4.2 + 3.2);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(margin, y + rowH, pageW - margin, y + rowH);
    pdf.text(String(idx + 1), margin + 2.5, y + 5);
    pdf.text(descLines, margin + 10, y + 5);
    pdf.text(String(item.quantity), margin + 104, y + 5, { align: 'right' });
    pdf.text(formatInvoiceMoney(item.unitPrice, invoice.currency), margin + 132, y + 5, { align: 'right' });
    pdf.text(`${item.discountPercent || 0}%`, margin + 148, y + 5, { align: 'right' });
    pdf.setFont('helvetica', 'bold');
    pdf.text(formatInvoiceMoney(lineNet, invoice.currency), pageW - margin - 2.5, y + 5, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    y += rowH;
  });

  y += 6;
  const sumX = margin + contentW * 0.52;
  const sumW = contentW * 0.48;
  const summaryRows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Subtotal (Incidência)', value: formatInvoiceMoney(invoice.subtotal, invoice.currency) },
  ];
  if (invoice.discountTotal > 0) {
    summaryRows.push({
      label: 'Desconto Comercial',
      value: `- ${formatInvoiceMoney(invoice.discountTotal, invoice.currency)}`,
    });
  }
  summaryRows.push({
    label: `IVA (${invoice.taxRate}%)`,
    value: formatInvoiceMoney(invoice.taxAmount, invoice.currency),
  });
  if (invoice.withholdingRate > 0 && invoice.withholdingAmount > 0) {
    summaryRows.push({
      label: `Retenção na Fonte (${invoice.withholdingRate}%)`,
      value: `- ${formatInvoiceMoney(invoice.withholdingAmount, invoice.currency)}`,
    });
  }
  summaryRows.push({
    label: 'TOTAL BRUTO A PAGAR',
    value: formatInvoiceMoney(invoice.totalGross, invoice.currency),
    bold: true,
  });
  if (invoice.withholdingRate > 0 && invoice.withholdingAmount > 0) {
    summaryRows.push({
      label: 'Total Líquido a Receber',
      value: formatInvoiceMoney(invoice.totalNetReceivable, invoice.currency),
      bold: true,
    });
  }

  summaryRows.forEach((row) => {
    if (row.bold) {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(sumX, y - 4, sumW, 7, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(15, 23, 42);
    } else {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(71, 85, 105);
    }
    pdf.text(row.label, sumX + 3, y + 0.5);
    pdf.text(row.value, sumX + sumW - 3, y + 0.5, { align: 'right' });
    y += row.bold ? 7.5 : 5.5;
  });

  y += 6;
  const payLines: string[] = [];
  if (billingConfig.paypayEnabled && (billingConfig.paypayPhone || billingConfig.paypayMerchantId)) {
    payLines.push(
      `PayPay AO: ${billingConfig.paypayPhone || billingConfig.paypayMerchantId} (${billingConfig.paypayMerchantName || issuerName})`
    );
  }
  if (billingConfig.multicaixaEnabled && billingConfig.multicaixaPhone) {
    payLines.push(`Multicaixa Express: ${billingConfig.multicaixaPhone}`);
  }
  if (billingConfig.bankTransferEnabled && issuerIban) {
    payLines.push(
      `Transferência Bancária (${billingConfig.bankName || 'Banco'}): ${issuerIban} · Titular: ${billingConfig.bankAccountHolder || issuerName}`
    );
  }
  if (payLines.length > 0) {
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    const boxH = 8 + payLines.length * 4.5;
    pdf.rect(margin, y, contentW, boxH, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(30, 41, 59);
    pdf.text('COORDENADAS BANCÁRIAS E CANAIS DE PAGAMENTO', margin + 3.5, y + 5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(51, 65, 85);
    payLines.forEach((line, i) => {
      pdf.text(line, margin + 3.5, y + 9.5 + i * 4.5);
    });
    y += boxH + 5;
  }

  if (invoice.notes) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    pdf.text('Observações:', margin, y);
    y += 4;
    pdf.setFont('helvetica', 'normal');
    const noteLines = pdf.splitTextToSize(invoice.notes, contentW);
    pdf.text(noteLines, margin, y);
  }

  const footerY = 282;
  pdf.setDrawColor(226, 232, 240);
  pdf.line(margin, footerY - 4, pageW - margin, footerY - 4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  const footLines = pdf.splitTextToSize(footerNote, contentW);
  pdf.text(footLines, margin, footerY);

  const safeNum = invoice.invoiceNumber.replace(/[^A-Za-z0-9._-]+/g, '_');
  const filename = `${isCreditNote ? 'Nota_Credito' : 'Factura'}_${safeNum}.pdf`;
  return { blob: pdf.output('blob'), filename };
}


