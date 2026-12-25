import * as XLSX from 'xlsx';
import type {
  DisciplinaryProcess,
  Employee,
  HrDocumentRecord,
  HrDocumentType,
  WarningRecord,
} from '../types';
import { HR_DOCUMENT_CATALOG, getHrDocumentMeta } from '../utils/hrDocumentsTemplates';
import type {
  AiEvidenceDocument,
  AudioStructuredAnalysis,
  ExtractedDocumentEntities,
  VoiceDocumentInterpretation,
} from './types';

function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function uniqueLimited(items: string[], max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = normalize(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Pure local browser DOCX XML extractor using standard DecompressionStream('deflate-raw').
 * Zero external servers or cloud APIs involved.
 */
async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Estrutura ZIP do ficheiro DOCX não reconhecida.');
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let entry = 0; entry < cdEntries; entry++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen));
    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (fileName === 'word/document.xml') {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const compressedData = bytes.subarray(dataStart, dataStart + compressedSize);

      let xmlText = '';
      if (compressionMethod === 0) {
        xmlText = decoder.decode(compressedData);
      } else if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressedData);
        writer.close();
        const decompressedBuffer = await new Response(ds.readable).arrayBuffer();
        xmlText = decoder.decode(decompressedBuffer);
      } else {
        throw new Error('Compressão DOCX não suportada neste navegador.');
      }

      return xmlText
        .replace(/<\/w:p>/g, '\n')
        .replace(/<w:tab\/>/g, ' ')
        .replace(/<w:br\/>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  }

  return '';
}

/**
 * Local PDF text stream extractor (handles text-based PDFs directly in-browser).
 * If a PDF is a scanned image without selectable text layer, flags an explicit OCR notice
 * without sending the file to any external cloud service.
 */
async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<{
  text: string;
  ocrNotice?: string;
}> {
  const rawLatin = new TextDecoder('latin1').decode(new Uint8Array(buffer));
  const chunks: string[] = [];

  // Extract standard PDF text operators (Tj / TJ) from uncompressed streams
  const btBlocks = rawLatin.match(/BT[\s\S]*?ET/g) || [];
  for (const block of btBlocks) {
    const literalStrings = block.match(/\((?:\\.|[^()\\]){1,400}\)/g) || [];
    for (const lit of literalStrings) {
      const inner = lit
        .slice(1, -1)
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\');
      if (/[A-Za-zÀ-ÿ0-9]{2,}/.test(inner)) {
        chunks.push(inner);
      }
    }
  }

  // Also inspect FlateDecode streams if DecompressionStream('deflate') is available
  if (chunks.join(' ').trim().length < 80 && typeof DecompressionStream !== 'undefined') {
    const bytes = new Uint8Array(buffer);
    const streamRegex = /stream\r?\n/g;
    let match: RegExpExecArray | null;
    let decodedStreams = 0;

    while ((match = streamRegex.exec(rawLatin)) !== null && decodedStreams < 30) {
      const startIdx = match.index + match[0].length;
      const endIdx = rawLatin.indexOf('endstream', startIdx);
      if (endIdx <= startIdx) break;
      const slice = bytes.subarray(startIdx, endIdx);
      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(slice);
        writer.close();
        const outBuf = await new Response(ds.readable).arrayBuffer();
        const streamText = new TextDecoder('latin1').decode(outBuf);
        if (streamText.includes('BT') && streamText.includes('ET')) {
          decodedStreams++;
          const literals = streamText.match(/\((?:\\.|[^()\\]){1,300}\)/g) || [];
          for (const lit of literals) {
            const inner = lit
              .slice(1, -1)
              .replace(/\\\(/g, '(')
              .replace(/\\\)/g, ')')
              .replace(/\\\\/g, '\\');
            if (/[A-Za-zÀ-ÿ0-9]{2,}/.test(inner)) {
              chunks.push(inner);
            }
          }
        }
      } catch {
        // Not a zlib stream or image stream — skip safely
      }
    }
  }

  const combined = chunks
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (combined.length < 40) {
    return {
      text: combined,
      ocrNotice:
        'PDF digitalizado ou protegido sem camada textual legível localmente. Por privacidade, o ficheiro NÃO foi enviado para OCR externo. Converta localmente com OCR (ex.: Tesseract) ou cole o texto extraído.',
    };
  }

  return { text: combined.slice(0, 60000) };
}

export function extractDocumentEntities(
  text: string,
  knownEmployees: Employee[] = []
): ExtractedDocumentEntities {
  const raw = text || '';
  const norm = normalize(raw);

  const dateMatches =
    raw.match(
      /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+de\s+(?:Janeiro|Fevereiro|Março|Marco|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro)\s+de\s+\d{4})\b/gi
    ) || [];

  const amountMatches =
    raw.match(
      /\b\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?\s*(?:kz|aoa|kwanza|kwanzas|usd|eur|\$|€)\b/gi
    ) || [];

  const legalMatches =
    raw.match(
      /\b(?:artigo|art\.?)\s*\d+[.º°]*(?:\s*,?\s*n\.?[º°]?\s*\d+)?(?:\s*,?\s*al(?:ínea|\.)?\s*[a-z]\))?|\blei\s+n\.?[º°]?\s*\d+\/\d+|\bdecreto(?:\s+presidencial)?\s+n\.?[º°]?\s*\d+\/\d+/gi
    ) || [];

  const people: string[] = [];
  for (const emp of knownEmployees) {
    const empNorm = normalize(emp.fullName);
    if (empNorm.length >= 5 && norm.includes(empNorm)) {
      people.push(`${emp.fullName} (MEC: ${emp.mecNumber})`);
    } else {
      const parts = empNorm.split(/\s+/).filter((p) => p.length >= 4);
      if (parts.length >= 2 && norm.includes(parts[0]) && norm.includes(parts[parts.length - 1])) {
        people.push(`${emp.fullName} (MEC: ${emp.mecNumber})`);
      }
    }
  }

  const depts = uniqueLimited(
    knownEmployees
      .map((e) => e.department)
      .filter((d) => d && d.length >= 3 && norm.includes(normalize(d))),
    8
  );

  // Classify document purpose
  let documentPurpose = 'Documento administrativo / laboral de suporte';
  if (/processo disciplinar|nota de culpa|auto de noticia|convocatoria|despacho de abertura/.test(norm)) {
    documentPurpose = 'Peça de processo disciplinar / instrução laboral';
  } else if (/advertencia|repreensao/.test(norm)) {
    documentPurpose = 'Comunicação disciplinar (advertência)';
  } else if (/contrato de trabalho|adenda|clausula/.test(norm)) {
    documentPurpose = 'Instrumento contratual laboral';
  } else if (/ferias|guia de ferias|mapa de ferias/.test(norm)) {
    documentPurpose = 'Gestão de férias e assiduidade';
  } else if (/declaracao|certificado|rendimento|antiguidade/.test(norm)) {
    documentPurpose = 'Declaração ou certificação oficial de RH';
  } else if (/atestado|medico|doenca|justificativo|falta/.test(norm)) {
    documentPurpose = 'Comprovativo ou justificação de ausência';
  } else if (/demissao|rescisao|cessacao|fecho de contas|abandono/.test(norm)) {
    documentPurpose = 'Cessação contratual ou fecho de contas';
  } else if (/lei geral do trabalho|decreto|diario da republica|artigo/.test(norm)) {
    documentPurpose = 'Diploma legal / norma regulamentar';
  }

  return {
    dates: uniqueLimited(dateMatches, 10),
    amounts: uniqueLimited(amountMatches, 8),
    peopleMentioned: uniqueLimited(people, 10),
    departmentsMentioned: depts,
    legalReferences: uniqueLimited(legalMatches, 12),
    documentPurpose,
  };
}

/**
 * Parses uploaded files completely locally in-browser (TXT, MD, CSV, XLSX, XLS, DOCX, PDF).
 */
export async function parseEvidenceFileLocally(params: {
  file: File;
  ownerId: string;
  knownEmployees: Employee[];
  employeeId?: string;
  processId?: string;
  category?: string;
}): Promise<AiEvidenceDocument> {
  const { file, ownerId, knownEmployees, employeeId, processId, category } = params;
  const lower = file.name.toLowerCase();
  let extractedText = '';
  let ocrNotice: string | undefined;
  let fileType: AiEvidenceDocument['fileType'] = 'txt';

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    fileType = 'xlsx';
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetsText: string[] = [];
    for (const sheetName of wb.SheetNames.slice(0, 8)) {
      const ws = wb.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
      if (csv.trim()) {
        sheetsText.push(`[Folha: ${sheetName}]\n${csv.trim()}`);
      }
    }
    extractedText = sheetsText.join('\n\n').slice(0, 60000);
  } else if (lower.endsWith('.docx')) {
    fileType = 'docx';
    const buf = await file.arrayBuffer();
    extractedText = (await extractTextFromDocxBuffer(buf)).slice(0, 60000);
    if (!extractedText) {
      ocrNotice = 'Não foi possível extrair texto legível deste DOCX. Verifique se o documento contém apenas imagens.';
    }
  } else if (lower.endsWith('.pdf')) {
    fileType = 'pdf';
    const buf = await file.arrayBuffer();
    const pdfRes = await extractTextFromPdfBuffer(buf);
    extractedText = pdfRes.text;
    ocrNotice = pdfRes.ocrNotice;
  } else if (lower.endsWith('.csv')) {
    fileType = 'csv';
    extractedText = (await file.text()).slice(0, 60000);
  } else {
    fileType = 'txt';
    extractedText = (await file.text()).slice(0, 60000);
  }

  const entities = extractDocumentEntities(extractedText, knownEmployees);

  return {
    id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ownerId,
    fileName: file.name,
    fileType,
    mimeType: file.type || 'application/octet-stream',
    extractedText,
    ocrNotice,
    charCount: extractedText.length,
    entities,
    employeeId,
    processId,
    category: category || entities.documentPurpose,
    uploadedAtIso: new Date().toISOString(),
  };
}

/**
 * Strictly separates audio analysis into 5 distinct epistemic layers:
 * (1) Transcrição literal, (2) Resumo, (3) Interpretação, (4) Inferência, (5) Informação não confirmada
 * and cross-checks divergences against written records in the workspace.
 */
export function analyzeAudioTranscript(params: {
  literalTranscript: string;
  sourceLabel: string;
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  hrDocuments: HrDocumentRecord[];
  selectedEmployeeId?: string;
  selectedProcessId?: string;
}): AudioStructuredAnalysis {
  const transcript = (params.literalTranscript || '').trim();
  const norm = normalize(transcript);
  const entities = extractDocumentEntities(transcript, params.employees);

  // Split transcript into sentences
  const sentences = transcript
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  // Detect speaker tags (e.g., "Instrutor:", "Trabalhador:", "Testemunha:", "João:")
  const speakerMatches = transcript.match(/^([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][A-Za-zÀ-ÿ\s]{1,32}):/gm) || [];
  const speakersDetected = uniqueLimited(
    speakerMatches.map((s) => s.replace(/:$/, '').trim()),
    8
  );

  // Detect key topics
  const topicRules: Array<{ regex: RegExp; label: string }> = [
    { regex: /falta|ausencia|atraso|ponto|horario|turno/, label: 'Assiduidade, pontualidade ou ausências' },
    { regex: /ordem|instrucao|recus|chefia|superior|desobediencia/, label: 'Cumprimento de instruções e hierarquia' },
    { regex: /dinheiro|caixa|factura|stock|inventario|desvio|prejuizo/, label: 'Gestão financeira, caixa ou património' },
    { regex: /ferias|licenca|transferencia|promocao|salario|contrato/, label: 'Gestão contratual, férias ou carreira' },
    { regex: /testemunha|prova|documento|atestado|email|mensagem/, label: 'Referência a provas ou testemunhas' },
    { regex: /confesso|reconheco|admito|peco desculpa|nao fiz|nego|falso/, label: 'Posição declarativa (admissão ou contestação)' },
    { regex: /doenca|hospital|acidente|familia|emergencia|forca maior/, label: 'Alegação de impedimento ou força maior' },
  ];
  const keyTopics = topicRules.filter((r) => r.regex.test(norm)).map((r) => r.label);
  if (keyTopics.length === 0) {
    keyTopics.push('Declaração laboral / administrativa geral');
  }

  // Layer 2: Summary (strictly extracted from the most informative sentences)
  const summary =
    sentences.length <= 2
      ? transcript
      : `${sentences.slice(0, 3).join(' ')}${sentences.length > 3 ? ` (Total de ${sentences.length} segmentos declarativos analisados.)` : ''}`;

  // Layer 3: Interpretation (contextual meaning without fabricating facts)
  const contextAssessment = [
    speakersDetected.length > 0
      ? `Foram identificados ${speakersDetected.length} interveniente(s) etiquetado(s) no registo (${speakersDetected.join(', ')}).`
      : 'A transcrição não contém marcação explícita de intervenientes (recomenda-se identificar quem fala em cada passagem).',
    entities.dates.length > 0
      ? `O relato referencia datas específicas (${entities.dates.join(', ')}).`
      : 'Não foram detectadas datas exactas explícitas na gravação.',
    entities.peopleMentioned.length > 0
      ? `Foram reconhecidos trabalhadores da base de dados: ${entities.peopleMentioned.join('; ')}.`
      : 'Nenhum trabalhador da base de dados foi citado literalmente pelo nome completo na transcrição.',
  ].join(' ');

  // Layer 4: Inferences (clearly tagged as analytical hypotheses, NOT established facts)
  const inferences: string[] = [];
  if (/confesso|admito|reconheco|errei/.test(norm)) {
    inferences.push(
      'Indício de reconhecimento parcial ou total de factos pelo declarante — carece de validação formal em acta assinada.'
    );
  }
  if (/nego|nao fiz|mentira|nao corresponde|contesto/.test(norm)) {
    inferences.push(
      'Posição de contestação activa dos factos imputados — exige reforço probatório documental e audição de testemunhas independentes.'
    );
  }
  if (/atestado|hospital|medico|doente|urgencia/.test(norm)) {
    inferences.push(
      'Possível causa justificativa ou atenuante por motivo de saúde/força maior — dependente de entrega de comprovativo idóneo.'
    );
  }
  if (/nao recebi|ninguem avisou|nao fui informado|sem convocatoria/.test(norm)) {
    inferences.push(
      'Possível vício de notificação ou falha de comunicação interna — verificar comprovativos de entrega/assinatura antes de qualquer decisão.'
    );
  }
  if (inferences.length === 0) {
    inferences.push(
      'A declaração fornece contexto operacional útil, mas não constitui por si só prova plena sem confrontação documental.'
    );
  }

  // Layer 5: Unconfirmed Information (strictly flagging anything lacking corroboration)
  const unconfirmedInformation: string[] = [];
  if (entities.dates.length === 0) {
    unconfirmedInformation.push('Datas exactas dos factos relatados não constam de forma inequívoca no áudio.');
  }
  if (/disseram|ouvi dizer|parece que|acho que|talvez|supostamente|alguem/.test(norm)) {
    unconfirmedInformation.push(
      'Foram detectadas expressões de incerteza ou relato indirecto ("ouvi dizer", "parece", "talvez"), classificadas como informação não confirmada.'
    );
  }
  if (/testemunha|colega viu|estavam la/.test(norm) && speakersDetected.length < 2) {
    unconfirmedInformation.push(
      'Referência a terceiros/testemunhas mencionados no áudio sem depoimento autónomo ainda colhido.'
    );
  }
  if (/entreguei|enviei|mandei/.test(norm)) {
    unconfirmedInformation.push(
      'Alegação de envio/entrega de documento ou comunicação carece de verificação do recibo, e-mail ou protocolo físico.'
    );
  }
  if (unconfirmedInformation.length === 0) {
    unconfirmedInformation.push(
      'Todas as declarações orais mantêm natureza declarativa até serem confirmadas por assinatura em acta ou documentação de suporte.'
    );
  }

  // Cross-check divergences with written records
  const divergencesWithWrittenRecords: AudioStructuredAnalysis['divergencesWithWrittenRecords'] = [];
  const targetProcess = params.selectedProcessId
    ? params.processes.find((p) => p.id === params.selectedProcessId)
    : undefined;

  if (targetProcess) {
    const procNorm = normalize(`${targetProcess.factsInput} ${targetProcess.interviewNotes}`);
    if (
      targetProcess.infractionDate &&
      entities.dates.length > 0 &&
      !entities.dates.some((d) => d.includes(targetProcess.infractionDate.slice(0, 4)) || d.includes(targetProcess.infractionDate.slice(8, 10)))
    ) {
      divergencesWithWrittenRecords.push({
        recordRef: `Processo ${targetProcess.code}`,
        detail: `A data da infracção registada no processo (${targetProcess.infractionDate}) não coincide literalmente com as datas mencionadas no áudio (${entities.dates.join(', ')}).`,
        severity: 'alta',
      });
    }
    if (
      (/presente|compareceu/.test(procNorm) && /nao estive|estava ausente|nao fui/.test(norm)) ||
      (/ausente|faltou/.test(procNorm) && /estive presente|compareci|trabalhei/.test(norm))
    ) {
      divergencesWithWrittenRecords.push({
        recordRef: `Processo ${targetProcess.code}`,
        detail:
          'Divergência directa entre o registo escrito de presença/ausência no processo e o relato oral transcrito. Recomenda-se confronto com registo biométrico ou testemunhal.',
        severity: 'alta',
      });
    }
    if (
      /recusou|desobedeceu/.test(procNorm) &&
      /nao recebi ordem|ninguem mandou|cumpri/.test(norm)
    ) {
      divergencesWithWrittenRecords.push({
        recordRef: `Processo ${targetProcess.code}`,
        detail:
          'Contradição sobre a existência ou cumprimento da ordem hierárquica entre a participação escrita e a declaração oral.',
        severity: 'media',
      });
    }
  }

  if (params.selectedEmployeeId) {
    const empWarnings = params.warnings.filter((w) => w.employeeId === params.selectedEmployeeId);
    if (empWarnings.length > 0 && /nunca tive advertencia|primeira vez|sem antecedentes/.test(norm)) {
      divergencesWithWrittenRecords.push({
        recordRef: `Histórico Disciplinar (${empWarnings.length} advertência(s))`,
        detail: `O relato oral sugere ausência de antecedentes, mas constam ${empWarnings.length} advertência(s) registada(s) na base interna (ex.: ${empWarnings[0].code}).`,
        severity: 'media',
      });
    }
  }

  if (divergencesWithWrittenRecords.length === 0) {
    divergencesWithWrittenRecords.push({
      recordRef: 'Verificação Cruzada Interna',
      detail:
        'Não foram detectadas contradições automáticas directas com os registos escritos seleccionados (mantém-se recomendada a revisão humana integral).',
      severity: 'informativa',
    });
  }

  return {
    sourceLabel: params.sourceLabel || 'Registo de Áudio / Declaração',
    analyzedAtIso: new Date().toISOString(),
    literalTranscript: transcript,
    summary,
    interpretation: {
      speakersDetected,
      keyTopics,
      entities,
      contextAssessment,
    },
    inferences,
    unconfirmedInformation,
    divergencesWithWrittenRecords,
  };
}

const DOC_TYPE_VOICE_KEYWORDS: Array<{ type: HrDocumentType; keywords: string[]; weight?: number }> = [
  { type: 'guia_ferias', keywords: ['guia de ferias', 'ferias', 'gozo de ferias', 'marcar ferias'], weight: 3 },
  { type: 'declaracao_rendimento', keywords: ['declaracao de rendimento', 'rendimentos', 'declaracao salarial', 'salario bruto'], weight: 3 },
  { type: 'declaracao_bancaria', keywords: ['declaracao bancaria', 'banco', 'efeitos bancarios', 'credito', 'bai', 'bfa', 'bic'], weight: 3 },
  { type: 'declaracao_visto', keywords: ['visto', 'embaixada', 'consulado', 'viagem'], weight: 3 },
  { type: 'declaracao_antiguidade', keywords: ['antiguidade', 'tempo de servico', 'declaracao de antiguidade'], weight: 3 },
  { type: 'certificado_trabalho', keywords: ['certificado de trabalho', 'certificado'], weight: 3 },
  { type: 'declaracao_trabalho', keywords: ['declaracao de trabalho', 'declaracao de servico', 'comprovar vinculo'], weight: 2 },
  { type: 'contrato_trabalho', keywords: ['contrato de trabalho', 'novo contrato', 'contratar'], weight: 3 },
  { type: 'adenda_contrato', keywords: ['adenda', 'alteracao contratual', 'actualizacao salarial'], weight: 3 },
  { type: 'proposta_trabalho', keywords: ['proposta de trabalho', 'proposta salarial', 'oferta de emprego'], weight: 3 },
  { type: 'promocao', keywords: ['promocao', 'promover', 'subir de cargo', 'nova funcao'], weight: 3 },
  { type: 'transferencia', keywords: ['transferencia', 'transferir', 'mudar de departamento', 'mudar de filial'], weight: 3 },
  { type: 'alteracao_horario', keywords: ['alteracao de horario', 'mudar horario', 'novo horario', 'turno', 'escala'], weight: 3 },
  { type: 'guia_marcha', keywords: ['guia de marcha', 'deslocacao em servico', 'missao de servico'], weight: 3 },
  { type: 'auto_abandono', keywords: ['abandono de trabalho', 'auto de abandono', 'desapareceu'], weight: 3 },
  { type: 'notificacao_ausencia', keywords: ['notificacao de ausencia', 'falta injustificada', 'justificar faltas', 'faltou'], weight: 3 },
  { type: 'aceitacao_demissao', keywords: ['aceitacao de demissao', 'carta de demissao', 'pediu demissao', 'demitiu'], weight: 3 },
  { type: 'acordo_mutuo_cessacao', keywords: ['mutuo acordo', 'acordo de cessacao', 'rescisao amigavel'], weight: 3 },
  { type: 'termo_equipamento', keywords: ['equipamento', 'computador', 'portatil', 'viatura', 'telemovel', 'termo de entrega'], weight: 3 },
  { type: 'acordo_confidencialidade', keywords: ['confidencialidade', 'sigilo', 'nda'], weight: 3 },
  { type: 'ficha_trabalhador', keywords: ['ficha do trabalhador', 'ficha individual'], weight: 3 },
  { type: 'oficio', keywords: ['oficio', 'inspeccao geral do trabalho', 'igt', 'inss', 'entidade externa'], weight: 3 },
  { type: 'memorando', keywords: ['memorando', 'memo interno'], weight: 3 },
  { type: 'informacao_servico', keywords: ['informacao de servico', 'submeter a direccao'], weight: 3 },
  { type: 'relatorio_avaliacao', keywords: ['avaliacao de desempenho', 'relatorio de avaliacao'], weight: 3 },
  { type: 'parecer_rh', keywords: ['parecer', 'parecer tecnico', 'parecer de rh'], weight: 3 },
  { type: 'requisicao', keywords: ['requisicao', 'recrutar', 'pedir vaga', 'reforco de equipa'], weight: 3 },
  { type: 'despacho_administrativo', keywords: ['despacho administrativo', 'despacho da direccao'], weight: 3 },
  { type: 'pedido_esclarecimento', keywords: ['pedido de esclarecimento', 'esclarecimentos escritos', 'prestar esclarecimentos'], weight: 3 },
  { type: 'comunicacao_arquivamento', keywords: ['arquivamento', 'arquivar processo', 'encerrar sem sancao'], weight: 3 },
  { type: 'circular', keywords: ['circular', 'norma interna', 'directiva'], weight: 2 },
  { type: 'comunicado', keywords: ['comunicado', 'aviso interno', 'comunicar a todos'], weight: 1 },
];

function parseSpokenDateToIso(text: string): string[] {
  const results: string[] = [];
  const isoMatches = text.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  results.push(...isoMatches);

  const dmyMatches = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g) || [];
  for (const m of dmyMatches) {
    const [d, mo, y] = m.split(/[/-]/);
    results.push(`${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`);
  }

  const monthMap: Record<string, string> = {
    janeiro: '01',
    fevereiro: '02',
    marco: '03',
    março: '03',
    abril: '04',
    maio: '05',
    junho: '06',
    julho: '07',
    agosto: '08',
    setembro: '09',
    outubro: '10',
    novembro: '11',
    dezembro: '12',
  };
  const longRegex = /\b(\d{1,2})\s+de\s+(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+(\d{4}))?\b/gi;
  let match: RegExpExecArray | null;
  const currentYear = String(new Date().getFullYear());
  while ((match = longRegex.exec(text)) !== null) {
    const day = match[1].padStart(2, '0');
    const month = monthMap[match[2].toLowerCase()] || '01';
    const year = match[3] || currentYear;
    results.push(`${year}-${month}-${day}`);
  }

  return uniqueLimited(results, 6);
}

/**
 * Interprets a voice command or spoken dictation in «Emissão de Documentos» locally,
 * detecting the target document type, matching the worker in the database, extracting
 * structured form fields, and identifying any missing required information.
 */
export function interpretVoiceForHrDocument(params: {
  transcript: string;
  employees: Employee[];
  fallbackDocType: HrDocumentType;
}): VoiceDocumentInterpretation {
  const transcript = (params.transcript || '').trim();
  const norm = normalize(transcript);
  const reasoningNotes: string[] = [];

  // 1. Detect Document Type
  let bestType: HrDocumentType = params.fallbackDocType;
  let bestScore = 0;

  for (const spec of DOC_TYPE_VOICE_KEYWORDS) {
    let score = 0;
    for (const kw of spec.keywords) {
      if (norm.includes(kw)) {
        score += (spec.weight || 2) + (kw.includes(' ') ? 2 : 0);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestType = spec.type;
    }
  }

  const meta = getHrDocumentMeta(bestType);
  if (bestScore > 0) {
    reasoningNotes.push(`Tipo documental identificado pela voz: «${meta.title}».`);
  } else {
    reasoningNotes.push(`Mantido o modelo activo «${meta.title}» por ausência de mudança explícita no comando de voz.`);
  }

  // 2. Match Worker in Employee Database
  let matchedEmployee: Employee | null = null;
  let bestEmpScore = 0;
  for (const emp of params.employees) {
    const fullNorm = normalize(emp.fullName);
    const mecNorm = normalize(emp.mecNumber);
    let empScore = 0;
    if (mecNorm && mecNorm.length >= 3 && norm.includes(mecNorm)) {
      empScore += 10;
    }
    if (fullNorm.length >= 4 && norm.includes(fullNorm)) {
      empScore += 12;
    } else {
      const tokens = fullNorm.split(/\s+/).filter((t) => t.length >= 3);
      let hits = 0;
      for (const tok of tokens) {
        if (new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(norm)) {
          hits++;
        }
      }
      if (hits >= 2) empScore += hits * 3;
      else if (hits === 1 && tokens.length === 1) empScore += 3;
    }
    if (empScore > bestEmpScore) {
      bestEmpScore = empScore;
      matchedEmployee = emp;
    }
  }

  if (matchedEmployee) {
    reasoningNotes.push(
      `Trabalhador localizado na base de dados: ${matchedEmployee.fullName} (MEC: ${matchedEmployee.mecNumber}, ${matchedEmployee.department || 'N/D'}).`
    );
  } else if (meta.requiresEmployee) {
    reasoningNotes.push('Nenhum trabalhador correspondente encontrado automaticamente — seleccione manualmente.');
  }

  // 3. Extract Dates, Numbers, Amounts, Destinations, Banks & Details
  const dates = parseSpokenDateToIso(transcript);
  const extractedFields: Record<string, string> = {};

  if (dates.length >= 1) {
    if (meta.extraFields.some((f) => f.key === 'startDate')) extractedFields.startDate = dates[0];
    if (meta.extraFields.some((f) => f.key === 'effectiveDate')) extractedFields.effectiveDate = dates[0];
    if (meta.extraFields.some((f) => f.key === 'incidentDate')) extractedFields.incidentDate = dates[0];
    if (meta.extraFields.some((f) => f.key === 'resignationDate')) extractedFields.resignationDate = dates[0];
  }
  if (dates.length >= 2) {
    if (meta.extraFields.some((f) => f.key === 'endDate')) extractedFields.endDate = dates[1];
    if (meta.extraFields.some((f) => f.key === 'returnDate')) extractedFields.returnDate = dates[1];
  }
  if (dates.length >= 3 && meta.extraFields.some((f) => f.key === 'returnDate')) {
    extractedFields.returnDate = dates[2];
  }

  // Days count
  const daysMatch = norm.match(/\b(\d{1,3})\s+dias?(?:\s+uteis)?\b/);
  if (daysMatch) {
    if (meta.extraFields.some((f) => f.key === 'daysCount')) extractedFields.daysCount = daysMatch[1];
    if (meta.extraFields.some((f) => f.key === 'absenceDays')) extractedFields.absenceDays = daysMatch[1];
  }

  // Bank name
  const bankMatch = transcript.match(/\b(banco\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][A-Za-zÀ-ÿ\s]{1,24}|BAI|BFA|BIC|Millennium\s+Atlântico|Standard\s+Bank|Banco\s+Sol|Keve|BDA)\b/i);
  if (bankMatch && meta.extraFields.some((f) => f.key === 'bankName')) {
    extractedFields.bankName = bankMatch[0].trim();
  }

  // Salary / Money
  const moneyMatch = transcript.match(/\b\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?\s*(?:kz|aoa|kwanzas?)\b/i);
  if (moneyMatch) {
    if (meta.extraFields.some((f) => f.key === 'grossTotal')) extractedFields.grossTotal = moneyMatch[0].trim();
    if (meta.extraFields.some((f) => f.key === 'newSalary')) extractedFields.newSalary = moneyMatch[0].trim();
    if (meta.extraFields.some((f) => f.key === 'salary')) extractedFields.salary = moneyMatch[0].trim();
    if (meta.extraFields.some((f) => f.key === 'compensationAmount')) extractedFields.compensationAmount = moneyMatch[0].trim();
  }

  // Subject extraction
  const subjectMatch = transcript.match(/(?:assunto|sobre|referente a|para comunicar)\s*:?\s*([^.;\n]{6,120})/i);
  if (subjectMatch && meta.extraFields.some((f) => f.key === 'subject')) {
    extractedFields.subject = subjectMatch[1].trim();
  }

  // Purpose extraction
  const purposeMatch = transcript.match(/(?:para efeitos de|com a finalidade de|destinada a|para apresentar)\s+([^.;\n]{4,120})/i);
  if (purposeMatch && meta.extraFields.some((f) => f.key === 'purpose')) {
    extractedFields.purpose = purposeMatch[1].trim();
  }

  // Always preserve full spoken instructions inside details / changeSummary if the template has it
  if (meta.extraFields.some((f) => f.key === 'details')) {
    extractedFields.details = transcript;
  } else if (meta.extraFields.some((f) => f.key === 'changeSummary')) {
    extractedFields.changeSummary = transcript;
  } else if (meta.extraFields.some((f) => f.key === 'reason')) {
    extractedFields.reason = transcript;
  }

  // Missing fields check
  const missingFields: string[] = [];
  if (meta.requiresEmployee && !matchedEmployee) {
    missingFields.push('Seleccionar trabalhador da base de dados');
  }
  for (const field of meta.extraFields) {
    if (
      field.inputType === 'date' &&
      !extractedFields[field.key] &&
      !field.label.toLowerCase().includes('opcional')
    ) {
      missingFields.push(field.label);
    }
  }

  const confidence: VoiceDocumentInterpretation['confidence'] =
    bestScore >= 3 && (!meta.requiresEmployee || Boolean(matchedEmployee))
      ? 'alta'
      : bestScore > 0 || Boolean(matchedEmployee)
        ? 'media'
        : 'baixa';

  return {
    transcript,
    detectedDocType: bestType,
    detectedDocTitle: meta.title,
    matchedEmployee,
    confidence,
    extractedFields,
    recipientName: matchedEmployee ? matchedEmployee.fullName : extractedFields.audience || '',
    missingFields,
    reasoningNotes,
  };
}

export function getAllCatalogTypes(): HrDocumentType[] {
  return HR_DOCUMENT_CATALOG.map((item) => item.type);
}
