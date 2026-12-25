import type { SemanticSearchHit, WorkspaceKnowledgeContext } from './types';

/**
 * Local Zero-External-API Semantic & Lexical Retrieval Engine.
 *
 * Uses hybrid BM25 lexical scoring + local character-trigram & token TF-IDF
 * cosine similarity directly inside the browser.
 * Enforces strict multi-tenant isolation by `ownerId`, and optional scoped
 * filtering by `employeeId` or `processId` so companies and workers are never mixed.
 */

const STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'a', 'o', 'as', 'os', 'e', 'em', 'no', 'na', 'nos', 'nas',
  'um', 'uma', 'uns', 'umas', 'para', 'por', 'com', 'sem', 'sob', 'sobre', 'que', 'se', 'ao',
  'aos', 'pela', 'pelo', 'pelas', 'pelos', 'este', 'esta', 'isto', 'esse', 'essa', 'isso',
  'como', 'mais', 'menos', 'muito', 'muita', 'foi', 'ser', 'sao', 'ter', 'tem', 'nao', 'sim',
  'entre', 'ate', 'apos', 'antes', 'onde', 'quando', 'qual', 'quais', 'seu', 'sua', 'seus', 'suas',
]);

function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenize(text: string): string[] {
  return normalize(text)
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function buildTrigramVector(text: string): Map<string, number> {
  const vec = new Map<string, number>();
  const tokens = tokenize(text);
  for (const tok of tokens) {
    // Full token weight
    vec.set(`w:${tok}`, (vec.get(`w:${tok}`) || 0) + 2.2);
    // Prefix stem (lightweight Portuguese stemming)
    if (tok.length >= 5) {
      const stem = tok.slice(0, tok.length - 2);
      vec.set(`s:${stem}`, (vec.get(`s:${stem}`) || 0) + 1.2);
    }
    // Character trigrams for fuzzy semantic matching (infraccao / infracao, salario / salarial)
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        const tri = tok.slice(i, i + 3);
        vec.set(`t:${tri}`, (vec.get(`t:${tri}`) || 0) + 0.55);
      }
    }
  }
  return vec;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const val of a.values()) magA += val * val;
  for (const val of b.values()) magB += val * val;
  if (magA === 0 || magB === 0) return 0;

  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const [key, val] of smaller.entries()) {
    const other = larger.get(key);
    if (other !== undefined) dot += val * other;
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function extractBestExcerpt(fullText: string, queryTokens: string[], maxLen = 360): string {
  const clean = (fullText || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;

  const norm = normalize(clean);
  let bestPos = 0;
  let bestHits = -1;

  // Scan windows to pick the most informative passage containing query terms
  const step = Math.max(80, Math.floor(maxLen / 2));
  for (let pos = 0; pos < clean.length; pos += step) {
    const sliceNorm = norm.slice(pos, pos + maxLen);
    let hits = 0;
    for (const tok of queryTokens) {
      if (sliceNorm.includes(tok)) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestPos = pos;
    }
  }

  const start = Math.max(0, bestPos);
  const excerpt = clean.slice(start, start + maxLen).trim();
  return `${start > 0 ? '…' : ''}${excerpt}${start + maxLen < clean.length ? '…' : ''}`;
}

interface CorpusChunk {
  id: string;
  sourceKind: SemanticSearchHit['sourceKind'];
  sourceLabel: string;
  referenceCode: string;
  dateRef: string;
  employeeId?: string;
  employeeName?: string;
  processId?: string;
  body: string;
  priorityBoost: number;
}

function buildTenantCorpus(
  ctx: WorkspaceKnowledgeContext,
  scope?: { employeeId?: string; processId?: string }
): CorpusChunk[] {
  const chunks: CorpusChunk[] = [];
  const ownerId = ctx.ownerId;

  // 1. Legislation Library (strictly active + matching ownerId)
  for (const leg of ctx.legislationSources) {
    if (leg.ownerId !== ownerId || !leg.active) continue;
    const text = (leg.contentText || '').trim();
    if (!text) continue;
    // Chunk long legislation documents by ~900 chars for precise article retrieval
    const blockSize = 900;
    const totalBlocks = Math.min(85, Math.ceil(text.length / blockSize));
    for (let i = 0; i < totalBlocks; i++) {
      const part = text.slice(i * blockSize, (i + 1) * blockSize).trim();
      if (!part) continue;
      chunks.push({
        id: `leg_${leg.id}_${i}`,
        sourceKind: 'legislation',
        sourceLabel: `${leg.title}${leg.diplomaRef ? ` (${leg.diplomaRef})` : ''}`,
        referenceCode: leg.diplomaRef || leg.title,
        dateRef: 'Legislação Activa',
        body: `${leg.title} ${leg.diplomaRef} ${part}`,
        priorityBoost: 1.25,
      });
    }
  }

  // 2. Uploaded Evidence Documents (strictly matching ownerId + optional scope)
  for (const ev of ctx.uploadedEvidence) {
    if (ev.ownerId !== ownerId) continue;
    if (scope?.employeeId && ev.employeeId && ev.employeeId !== scope.employeeId) continue;
    if (scope?.processId && ev.processId && ev.processId !== scope.processId) continue;
    const text = (ev.extractedText || '').trim();
    if (!text) continue;
    const blockSize = 1000;
    const totalBlocks = Math.min(18, Math.ceil(text.length / blockSize));
    for (let i = 0; i < totalBlocks; i++) {
      const part = text.slice(i * blockSize, (i + 1) * blockSize).trim();
      chunks.push({
        id: `ev_${ev.id}_${i}`,
        sourceKind: 'uploaded_evidence',
        sourceLabel: `Anexo Carregado: ${ev.fileName}`,
        referenceCode: ev.fileName,
        dateRef: ev.uploadedAtIso.slice(0, 10),
        employeeId: ev.employeeId,
        processId: ev.processId,
        body: `${ev.fileName} ${ev.category} ${part}`,
        priorityBoost: 1.35,
      });
    }
  }

  // 3. Employees (strictly ownerId)
  for (const emp of ctx.employees) {
    if (emp.ownerId !== ownerId) continue;
    if (scope?.employeeId && emp.id !== scope.employeeId) continue;
    chunks.push({
      id: `emp_${emp.id}`,
      sourceKind: 'employee',
      sourceLabel: `Ficha de Trabalhador — ${emp.fullName}`,
      referenceCode: `MEC ${emp.mecNumber}`,
      dateRef: emp.admissionDate || 'N/D',
      employeeId: emp.id,
      employeeName: emp.fullName,
      body: [
        `Trabalhador: ${emp.fullName}`,
        `MEC: ${emp.mecNumber}`,
        `Função: ${emp.role}`,
        `Categoria: ${emp.category}`,
        `Departamento: ${emp.department}`,
        `Contrato: ${emp.contractType}`,
        `Admissão: ${emp.admissionDate}`,
        `Local: ${emp.workLocation}`,
        `Estado: ${emp.status}`,
        `Salário Base: ${emp.baseSalary || 0} Kz`,
        emp.notes ? `Notas: ${emp.notes}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      priorityBoost: scope?.employeeId === emp.id ? 1.3 : 1.0,
    });
  }

  // 4. Warnings (strictly ownerId)
  for (const w of ctx.warnings) {
    if (w.ownerId !== ownerId) continue;
    if (scope?.employeeId && w.employeeId !== scope.employeeId) continue;
    chunks.push({
      id: `warn_${w.id}`,
      sourceKind: 'warning',
      sourceLabel: `Advertência ${w.code} — ${w.employeeName}`,
      referenceCode: w.code,
      dateRef: w.issuedDate || w.infractionDate || 'N/D',
      employeeId: w.employeeId,
      employeeName: w.employeeName,
      body: [
        `Advertência ${w.code}`,
        `Trabalhador: ${w.employeeName} (MEC ${w.employeeMec})`,
        `Tipo: ${w.templateType} · Gravidade: ${w.severity} · Estado: ${w.status}`,
        `Data da infracção: ${w.infractionDate}`,
        `Factos: ${w.infractionSummary}`,
        `Base legal: ${w.legalBasis}`,
      ].join(' · '),
      priorityBoost: 1.15,
    });
  }

  // 5. Disciplinary Processes (strictly ownerId)
  for (const p of ctx.processes) {
    if (p.ownerId !== ownerId) continue;
    if (scope?.processId && p.id !== scope.processId) continue;
    if (scope?.employeeId && p.employeeId !== scope.employeeId) continue;
    chunks.push({
      id: `pd_${p.id}`,
      sourceKind: 'process',
      sourceLabel: `Processo Disciplinar ${p.code} — ${p.employeeName}`,
      referenceCode: p.code,
      dateRef: p.infractionDate || p.knowledgeDate || 'N/D',
      employeeId: p.employeeId,
      employeeName: p.employeeName,
      processId: p.id,
      body: [
        `Processo Disciplinar ${p.code}`,
        `Trabalhador: ${p.employeeName} (MEC ${p.employeeMec}, ${p.employeeDepartment})`,
        `Fase: ${p.currentPhase} · Estado: ${p.status}`,
        `Categoria: ${p.infractionCategory}`,
        `Infracção: ${p.infractionDate} · Conhecimento: ${p.knowledgeDate}`,
        `Factos: ${p.factsInput}`,
        p.interviewNotes ? `Notas de Entrevista/Defesa: ${p.interviewNotes}` : '',
        p.finalMeasure ? `Medida final: ${p.finalMeasure}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      priorityBoost: scope?.processId === p.id ? 1.45 : 1.2,
    });
  }

  // 6. HR Documents (strictly ownerId)
  for (const doc of ctx.hrDocuments) {
    if (doc.ownerId !== ownerId) continue;
    if (scope?.employeeId && doc.employeeId && doc.employeeId !== scope.employeeId) continue;
    chunks.push({
      id: `hrd_${doc.id}`,
      sourceKind: 'hr_document',
      sourceLabel: `${doc.title} (${doc.code})`,
      referenceCode: doc.code,
      dateRef: doc.issueDate || 'N/D',
      employeeId: doc.employeeId || undefined,
      employeeName: doc.employeeName || undefined,
      body: `${doc.title} ${doc.code} ${doc.employeeName} ${doc.recipientName} ${doc.content.slice(0, 1200)}`,
      priorityBoost: 1.05,
    });
  }

  // 7. Final Settlements (strictly ownerId)
  for (const s of ctx.settlements) {
    if (s.ownerId !== ownerId) continue;
    if (scope?.employeeId && s.employeeId !== scope.employeeId) continue;
    chunks.push({
      id: `set_${s.id}`,
      sourceKind: 'settlement',
      sourceLabel: `Fecho de Contas — ${s.employeeName}`,
      referenceCode: `FC-${s.cessationDate || s.id.slice(0, 6)}`,
      dateRef: s.cessationDate || 'N/D',
      employeeId: s.employeeId,
      employeeName: s.employeeName,
      body: `Fecho de contas ${s.employeeName} motivo ${s.cessationReason} cessação ${s.cessationDate} total bruto ${s.totalGross} Kz`,
      priorityBoost: 1.0,
    });
  }

  return chunks;
}

/**
 * Performs hybrid local semantic + lexical search across tenant documentary memory.
 */
export function searchWorkspaceKnowledgeBase(params: {
  query: string;
  context: WorkspaceKnowledgeContext;
  employeeId?: string;
  processId?: string;
  limit?: number;
}): SemanticSearchHit[] {
  const { query, context, employeeId, processId, limit = 10 } = params;
  const corpus = buildTenantCorpus(context, { employeeId, processId });
  if (corpus.length === 0) return [];

  const qTokens = tokenize(query);
  const qVec = buildTrigramVector(query);

  const scored: SemanticSearchHit[] = [];

  for (const chunk of corpus) {
    const chunkNorm = normalize(chunk.body);
    const matchedTerms: string[] = [];
    for (const tok of qTokens) {
      if (chunkNorm.includes(tok) && !matchedTerms.includes(tok)) {
        matchedTerms.push(tok);
      }
    }

    const docVec = buildTrigramVector(chunk.body);
    const cos = cosineSimilarity(qVec, docVec);
    const lexicalCoverage = qTokens.length > 0 ? matchedTerms.length / qTokens.length : 0;

    // Combine semantic cosine similarity + lexical term coverage + priority boost
    let score = (cos * 0.62 + lexicalCoverage * 0.38) * chunk.priorityBoost;

    // Always surface directly scoped employee/process/uploaded evidence even for short queries
    if (
      (employeeId && chunk.employeeId === employeeId && chunk.sourceKind === 'employee') ||
      (processId && chunk.processId === processId) ||
      chunk.sourceKind === 'uploaded_evidence'
    ) {
      score = Math.max(score, 0.28 * chunk.priorityBoost);
    }

    if (score >= 0.08 || matchedTerms.length > 0) {
      scored.push({
        id: chunk.id,
        sourceKind: chunk.sourceKind,
        sourceLabel: chunk.sourceLabel,
        referenceCode: chunk.referenceCode,
        dateRef: chunk.dateRef,
        employeeName: chunk.employeeName,
        score: Math.min(1, Number(score.toFixed(3))),
        excerpt: extractBestExcerpt(chunk.body, qTokens.length > 0 ? qTokens : matchedTerms),
        matchedTerms,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
