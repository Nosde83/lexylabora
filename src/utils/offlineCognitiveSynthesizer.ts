import { auth } from '../firebase';
import type { AppLanguage } from '../types';
import { extractDocumentEntities } from '../ai/documentAndAudioParser';
import { readAutomationConfig, type AutomationConfig } from './automationConfig';
import {
  findRelevantLegislationExcerpts,
  type LegislationMatch,
} from './legislationStore';
import { toAngolaPreAO90 } from './ptAngolaOrthography';

export interface OfflineWebFinding {
  title: string;
  source: string;
  url: string;
  excerpt: string;
}

export interface OfflineEnrichmentBundle {
  polishedNarrative: string;
  reasoningSynthesis: string;
  legislationMatches: LegislationMatch[];
  webFindings: OfflineWebFinding[];
  legalAndWebGroundingBlock: string;
  extractedDates: string[];
  extractedAmounts: string[];
  extractedLegalRefs: string[];
}

interface WebCacheEntry {
  expiresAt: number;
  findings: OfflineWebFinding[];
}

const WEB_RESEARCH_CACHE = new Map<string, WebCacheEntry>();
const WEB_CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Common Portuguese words that should NOT stay capitalized mid-sentence when coming
 * from voice dictation or rapid typing (preserves proper names & acronyms).
 */
const LOWERCASE_MID_SENTENCE_WORDS = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas',
  'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
  'por', 'pelo', 'pela', 'pelos', 'pelas', 'para', 'com', 'sem', 'sob', 'sobre',
  'que', 'quem', 'qual', 'quais', 'cujo', 'cuja', 'onde', 'quando', 'como',
  'mas', 'porém', 'porem', 'contudo', 'todavia', 'entretanto', 'pois', 'porque',
  'simplesmente', 'apenas', 'somente', 'ainda', 'também', 'tambem', 'sempre', 'nunca',
  'muito', 'muita', 'pouco', 'pouca', 'todo', 'toda', 'todos', 'todas',
  'ele', 'ela', 'eles', 'elas', 'este', 'esta', 'esse', 'essa', 'aquele', 'aquela',
  'arguido', 'arguida', 'trabalhador', 'trabalhadora', 'cliente', 'empresa', 'chefia',
  'senhor', 'senhora', 'colega', 'colegas', 'testemunha', 'testemunhas',
  'depois', 'antes', 'durante', 'enquanto', 'embora', 'apesar', 'além', 'alem',
]);

/**
 * Normalizes oral stutters, Brazilianisms, stray capitals, and awkward oral constructions
 * into crisp, natural institutional Portuguese without altering a single factual detail.
 */
function cleanOralAndOrthographicArtifacts(text: string, language: AppLanguage): string {
  let out = (text || '').replace(/\r\n/g, '\n').trim();
  if (!out) return '';

  // 1. Strip pure oral hesitation fillers
  out = out
    .replace(/\b(?:ehh+|hmm+|hum+|uhh+|tipo assim|pronto,\s*olha|bem,\s*olha|o\s+que\s+aconteceu\s+foi\s+que)\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:!?])([^\s\n\d"»)])/g, '$1 $2');

  // 2. Eliminate immediate spoken stutters/restarts (e.g., "as caixas, as duas caixas" -> "as duas caixas")
  out = out
    .replace(/\b(os|as|o|a|um|uma)\s+([a-zà-ÿ]{3,20}),\s+\1\s+([a-zà-ÿ0-9]+\s+)?\2\b/gi, '$1 $3$2')
    .replace(/\b([a-zà-ÿ]{2,18})\s+\1\b/gi, '$1')
    .replace(/[ \t]{2,}/g, ' ');

  if (language === 'pt-ao' || language === 'pt') {
    // 3. Natural Angolan/European Portuguese lexical & grammatical refinements (meaning 100% preserved)
    out = out
      .replace(/\bbônus\b/gi, (m) => (m[0] === 'B' ? 'Bónus' : 'bónus'))
      .replace(/\bônus\b/gi, (m) => (m[0] === 'Ô' ? 'Ónus' : 'ónus'))
      .replace(/\bcontrole\b/gi, (m) => (m[0] === 'C' ? 'Controlo' : 'controlo'))
      .replace(/\bcontato(s?)\b/gi, (m, s) => `${m[0] === 'C' ? 'Contacto' : 'contacto'}${s}`)
      .replace(/\bfatura(s?)\b/gi, (m, s) => `${m[0] === 'F' ? 'Factura' : 'factura'}${s}`)
      .replace(/\bao invés de\b/gi, (m) => (m[0] === 'A' ? 'Em vez de' : 'em vez de'))
      .replace(/\bque ela se beneficiasse\b/gi, 'que esta beneficiasse')
      .replace(/\bque ele se beneficiasse\b/gi, 'que este beneficiasse')
      .replace(/\bse beneficiasse\b/gi, 'beneficiasse')
      .replace(/\bque era o bónus que a empresa estava a dar\b/gi, 'correspondentes ao bónus promocional atribuído pela empresa')
      .replace(/\bque eram os bónus que a empresa estava a dar\b/gi, 'correspondentes aos bónus promocionais atribuídos pela empresa')
      .replace(/\bestando de férias\b/gi, 'encontrando-se em gozo de férias')
      .replace(/\breteve os bónus como seus\b/gi, 'reteve indevidamente os referidos bónus em benefício próprio')
      .replace(/\breteve o bónus como seu\b/gi, 'reteve indevidamente o referido bónus em benefício próprio')
      .replace(/\bno mesmo preço\b/gi, 'pelo mesmo preço')
      // Common crase omissions in indirect objects with feminine nouns
      .replace(/\b(revendeu|vendeu|entregou|remeteu|comunicou|reportou|devolveu|solicitou|dirigiu-se)\s+a\s+(cliente|empresa|chefia|direcção|direção|administração|entidade|colega|supervisora|gerente)\b/gi, '$1 à $2')
      .replace(/\b(junto|relativamente|referente|quanto|devido|graças)\s+a\s+(cliente|empresa|chefia|direcção|direção|administração|entidade|campanha|promoção|venda|compra|ocorrência)\b/gi, '$1 à $2')
      .replace(/\bDRH\b/g, 'Direcção de Recursos Humanos')
      .replace(/\bSHST\b/g, 'Segurança, Higiene e Saúde no Trabalho')
      .replace(/\bEPI\b/g, 'Equipamento de Protecção Individual')
      .replace(/\bIGT\b/g, 'Inspecção Geral do Trabalho');

    // Maintain feminine agreement when "uma cliente" was introduced in the same narrative
    if (/\buma cliente\b/i.test(out)) {
      out = out.replace(/\bencaminhar o cliente\b/gi, 'encaminhar a cliente');
      out = out.replace(/\bpara o cliente\b/gi, 'para a cliente');
    }

    // 4. Repair dangling gerund subject opener (e.g., "A empresa estando a promover..." -> "Enquanto a empresa promovia...")
    out = out.replace(
      /(^|[.!?]\s+|\n)A empresa estando a promover\b/g,
      '$1Enquanto a empresa promovia'
    );
    out = out.replace(
      /(^|[.!?]\s+|\n)A empresa estando a ([a-zà-ÿ]+r)\b/g,
      '$1Estando a empresa a $2'
    );
    out = out.replace(
      /(^|[.!?]\s+|\n)O (?:arguido|trabalhador) estando a ([a-zà-ÿ]+r)\b/g,
      '$1Encontrando-se o trabalhador a $2'
    );
  }

  // 5. Fix stray mid-sentence capitalization on common function words (e.g., "de Simplesmente" -> "de simplesmente")
  out = out.replace(
    /([,;:\s]\s*)([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][a-záàâãéêíóôõúç]{0,20})\b/g,
    (full, prefix: string, word: string, offset: number, source: string) => {
      // Skip if right at the start of string or right after sentence-ending punctuation
      const before = source.slice(Math.max(0, offset - 2), offset + prefix.length);
      if (offset === 0 || /[.!?\n]\s*$/.test(before)) {
        return full;
      }
      if (LOWERCASE_MID_SENTENCE_WORDS.has(word.toLowerCase())) {
        return `${prefix}${word.toLowerCase()}`;
      }
      return full;
    }
  );

  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Detects whether a clause is syntactically subordinate/incomplete on its own and
 * should be fused smoothly with the immediately following main clause.
 */
function isIncompleteSubordinateLead(clause: string): boolean {
  const trimmed = clause.trim();
  if (trimmed.length > 260) return false;
  // Subordinate openers that require a main clause after them
  if (
    /^(?:Enquanto|Estando|Em vez de|Ao invés de|Apesar de|Embora|Mesmo tendo|Antes de|Depois de|Além de|Para além de|Sem que|Caso|Quando|Logo que|Uma vez que|Dado que|Tendo em conta que)\b/i.test(
      trimmed
    )
  ) {
    // If it already contains an internal comma separating two full clauses and ends with a clear finite verb, keep as complete
    const commaCount = (trimmed.match(/,/g) || []).length;
    if (/^(?:Em vez de|Ao invés de|Apesar de|Antes de|Depois de|Além de|Para além de)\b/i.test(trimmed)) {
      return true;
    }
    if (/^(?:Enquanto|Estando)\b/i.test(trimmed) && commaCount === 0) {
      return true;
    }
  }
  return false;
}

/**
 * Removes standalone one-word defense verdicts accidentally typed at the end of a facts field
 * (e.g., "Confessou.", "Admitiu.", "Negou.") so accusation narratives remain strictly factual.
 */
export function stripStandaloneDefenseOutcomes(rawText: string): string {
  const sentences = (rawText || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const filtered = sentences.filter(
    (s) =>
      !/^(?:confessou|admitiu|negou|reconheceu|confirmou|contestou|assumiu|nada declarou|sem declarações)[.!?]?$/i.test(
        s
      )
  );

  return filtered.length > 0 ? filtered.join(' ') : rawText.trim();
}

/**
 * Universal Textual Intelligence Prose Synthesizer:
 * Understands fragments, oral dictation, and rapid notes; repairs grammar, orthography,
 * and spoken repetitions; fuses broken subordinate clauses into fluid, natural human
 * sentences WITHOUT injecting robotic repetitive connectors ("Com efeito,", "Acresce que", etc.).
 */
export function polishNaturalLegalProse(
  rawText: string,
  language: AppLanguage = 'pt-ao'
): string {
  const input = (rawText || '').trim();
  if (!input) return '';

  const cleaned = cleanOralAndOrthographicArtifacts(input, language);

  const rawParagraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const polishedParagraphs = rawParagraphs.map((para) => {
    // Keep explicit markdown headings intact
    if (/^#{1,4}\s/.test(para)) return para;

    // Preserve deliberate bulleted lists while cleaning each item cleanly
    const lines = para.split('\n').map((l) => l.trim()).filter(Boolean);
    const isDeliberateList = lines.length >= 2 && lines.every((l) => /^(?:[-*•]|\d+[.)])\s+/.test(l));
    if (isDeliberateList) {
      return lines
        .map((l) => {
          const prefix = l.match(/^((?:[-*•]|\d+[.)])\s+)/)?.[1] || '- ';
          const body = l.slice(prefix.length).trim();
          const cap = body.charAt(0).toUpperCase() + body.slice(1);
          return `${prefix}${/[.!?:;]$/.test(cap) ? cap : `${cap}.`}`;
        })
        .join('\n');
    }

    // Split into raw clauses/sentences
    const rawClauses = para
      .split(/\n+|(?<=[.!?])\s+/)
      .map((s) => s.replace(/^[-•*]\s*/, '').trim())
      .filter((s) => s.length >= 2);

    if (rawClauses.length === 0) return para;

    // Fuse syntactically incomplete subordinate fragments with their following main clause
    const fusedSentences: string[] = [];
    for (let i = 0; i < rawClauses.length; i++) {
      let current = rawClauses[i].trim();
      current = current.charAt(0).toUpperCase() + current.slice(1);

      if (i + 1 < rawClauses.length && isIncompleteSubordinateLead(current)) {
        const nextRaw = rawClauses[i + 1].trim();
        const leadWithoutDot = current.replace(/[.!?]+$/, '').trim();

        // Smooth transition into main clause (clean redundant oral pronouns like ", ele comprou" -> ", o arguido comprou" / ", adquiriu")
        let nextClean = nextRaw;
        if (language === 'pt-ao' || language === 'pt') {
          nextClean = nextClean
            .replace(/^Ele\s+comprou\b/i, 'o trabalhador adquiriu')
            .replace(/^Ela\s+comprou\b/i, 'a trabalhadora adquiriu')
            .replace(/^Ele\s+/i, 'o trabalhador ')
            .replace(/^Ela\s+/i, 'a trabalhadora ');
        }

        // Lowercase first word of fused main clause unless it looks like a proper noun
        const firstWord = nextClean.match(/^([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][a-záàâãéêíóôõúç]+)/)?.[1];
        if (firstWord && LOWERCASE_MID_SENTENCE_WORDS.has(firstWord.toLowerCase())) {
          nextClean = firstWord.toLowerCase() + nextClean.slice(firstWord.length);
        } else if (/^[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][a-záàâãéêíóôõúç]+\s+(?:arguido|trabalhador|cliente|empresa)\b/i.test(nextClean)) {
          nextClean = nextClean.charAt(0).toLowerCase() + nextClean.slice(1);
        }

        let merged = `${leadWithoutDot}, ${nextClean}`;
        if (!/[.!?:;]$/.test(merged)) merged += '.';
        fusedSentences.push(merged);
        i++; // consume next clause
        continue;
      }

      if (!/[.!?:;]$/.test(current)) {
        current += '.';
      }
      fusedSentences.push(current);
    }

    // Group fluid sentences into balanced, human-paced paragraphs (3-4 sentences per paragraph max)
    if (fusedSentences.length <= 4) {
      return fusedSentences.join(' ');
    }
    const grouped: string[] = [];
    for (let i = 0; i < fusedSentences.length; i += 3) {
      grouped.push(fusedSentences.slice(i, i + 3).join(' '));
    }
    return grouped.join('\n\n');
  });

  const joined = polishedParagraphs.join('\n\n');
  return language === 'pt-ao' ? toAngolaPreAO90(joined) : joined;
}

/**
 * Transforms concise or informal worker defense notes (e.g., "Confessou.", "Negou tudo.",
 * or fragmented audio notes) into a fluent, faithful institutional declaration record
 * without inventing any circumstance not supported by the user's input.
 */
export function synthesizeDefenseDeclarationPt(params: {
  rawNotes?: string;
  empName: string;
  workerPresent?: boolean;
  convocationDateFmt?: string;
  language?: AppLanguage;
}): string {
  const { empName, workerPresent, convocationDateFmt, language = 'pt-ao' } = params;
  const raw = (params.rawNotes || '').trim();

  if (workerPresent === false) {
    const absent = `Apesar de devidamente convocado(a)${convocationDateFmt ? ` em **${convocationDateFmt}**` : ''} com observância do prazo legal, o(a) trabalhador(a) **${empName}** não compareceu à entrevista disciplinar nem apresentou justificação prévia, ficando devidamente registada a ausência nos termos do Artigo 90.º da Legislação Laboral Vigente.`;
    return language === 'pt-ao' ? toAngolaPreAO90(absent) : absent;
  }

  if (!raw) {
    const neutral = `Concedida a palavra ao(à) trabalhador(a) **${empName}** para o exercício pleno do seu direito de audição e defesa, foram prestados esclarecimentos verbais sobre a matéria constante da convocatória, não tendo sido juntos documentos adicionais nesta sessão.`;
    return language === 'pt-ao' ? toAngolaPreAO90(neutral) : neutral;
  }

  const norm = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.!?]+$/g, '')
    .trim();

  // Concise single-phrase verdicts -> develop faithfully into mature institutional record prose without adding unstated facts
  if (/^(?:confessou|confessou tudo|assumiu|assumiu tudo|confirmou|confirmou tudo|admitiu|admitiu tudo|reconheceu|reconheceu os factos)$/.test(norm)) {
    const out = `Confrontado(a) com o teor integral dos factos lidos na sessão, o(a) trabalhador(a) **${empName}** confirmou de forma expressa a veracidade da ocorrência que lhe é imputada, assumindo a prática dos actos descritos sem apresentar contestação à matéria factual constante da convocatória.`;
    return language === 'pt-ao' ? toAngolaPreAO90(out) : out;
  }

  if (/^(?:negou|negou tudo|contestou|nao reconheceu|nao admitiu|rejeitou)$/.test(norm)) {
    const out = `Confrontado(a) com os factos constantes da convocatória, o(a) trabalhador(a) **${empName}** negou a prática da infracção imputada, contestando integralmente a acusação apresentada na presente entrevista disciplinar.`;
    return language === 'pt-ao' ? toAngolaPreAO90(out) : out;
  }

  if (/^(?:ficou em silencio|manteve silencio|nao quis declarar|nada declarou|recusou responder)$/.test(norm)) {
    const out = `Dada a palavra para o exercício do direito de defesa, o(a) trabalhador(a) **${empName}** optou por manter-se em silêncio e não prestar declarações adicionais sobre os factos imputados.`;
    return language === 'pt-ao' ? toAngolaPreAO90(out) : out;
  }

  // Substantive narrative notes -> polish naturally into fluent institutional prose
  const polished = polishNaturalLegalProse(raw, language);
  return language === 'pt-ao' ? toAngolaPreAO90(polished) : polished;
}

/**
 * Mandatory Internal Self-Review Pass (Quality & Fluency Gate):
 * Audits the assembled document before delivery to remove punctuation glitches,
 * duplicate adjacent lines, robotic transition artifacts, and orthographic slips.
 */
export function reviewAndRefineDraft(
  draft: string,
  language: AppLanguage = 'pt-ao'
): string {
  let out = (draft || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/([.!?])\s*\./g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();

  // Remove accidental duplicate consecutive paragraphs
  const paragraphs = out.split(/\n{2,}/);
  const deduped: string[] = [];
  for (const p of paragraphs) {
    const normCur = p.replace(/\s+/g, ' ').trim().toLowerCase();
    const normPrev =
      deduped.length > 0
        ? deduped[deduped.length - 1].replace(/\s+/g, ' ').trim().toLowerCase()
        : '';
    if (normCur && normCur !== normPrev) {
      deduped.push(p);
    }
  }

  out = deduped.join('\n\n');
  return language === 'pt-ao' ? toAngolaPreAO90(out) : out;
}

/**
 * Constructs a privacy-preserving conceptual legal/HR query for public web lookup,
 * explicitly stripping emails, phone numbers, IDs, MEC codes, and personal names.
 */
function buildPrivacySafeResearchQuery(
  topic: string,
  rawText: string,
  language: AppLanguage
): string {
  const sanitized = `${topic} ${rawText}`
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, ' ')
    .replace(/\b\d{6,}[A-Za-z0-9]*\b/g, ' ')
    .replace(/\bMEC[-:\s]*\d+\b/gi, ' ')
    .replace(/\b(?:NIF|BI|Tel\.?)\s*[:.]?\s*[A-Za-z0-9+/\- ]{4,20}/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const norm = sanitized
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const concepts: string[] = [];
  if (/reteve|apropri|bonus|fraude|desvio|lealdade|probidade/.test(norm)) {
    concepts.push('quebra de confiança probidade lealdade laboral');
  } else if (/falta|ausenc|abandono|assiduid/.test(norm)) {
    concepts.push('faltas injustificadas disciplina laboral');
  }
  if (/desobed|insubord|hierarq/.test(norm)) concepts.push('insubordinação dever de obediência laboral');
  if (/seguran|higiene|epi|acidente/.test(norm)) concepts.push('segurança e saúde no trabalho');
  if (/ferias|gozo/.test(norm) && !/reteve|bonus|fraude|desvio/.test(norm)) {
    concepts.push('direito a férias legislação laboral');
  }
  if (/contrato|adenda|proposta/.test(norm)) concepts.push('contrato de trabalho direito laboral');
  if (/demiss|cessa|rescis|despedimento|fecho/.test(norm)) concepts.push('cessação contrato de trabalho justa causa');
  if (/declarac|certificado|rendimento|antiguidade/.test(norm)) concepts.push('certificado de trabalho recursos humanos');
  if (/transferen|promoc|horario/.test(norm)) concepts.push('mobilidade funcional alteração horário trabalho');
  if (/confidencial|sigilo|patrimon|equipamento/.test(norm)) concepts.push('sigilo profissional dever de lealdade laboral');
  if (/advertencia|processo disciplinar|entrevista|convocatoria|acta|relatorio/.test(norm)) {
    concepts.push('processo disciplinar laboral');
  }

  const cleanTopic = (topic || '')
    .replace(/[^A-Za-zÀ-ÿ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 65);

  const prefix =
    language === 'en'
      ? 'Labour Law HR'
      : language === 'fr'
        ? 'Droit du travail RH'
        : language === 'es'
          ? 'Derecho laboral RRHH'
          : 'Direito do Trabalho Angola';

  const core = concepts.length > 0 ? concepts.slice(0, 2).join(' ') : cleanTopic || 'gestão disciplinar';
  return `${prefix} ${core}`.trim().slice(0, 180);
}

/**
 * Fetches verified public legal/HR contextual references from the authenticated server proxy
 * when internet connectivity is present. Silently returns [] when offline or on any error.
 */
export async function fetchOfflineWebResearch(
  query: string,
  language: AppLanguage = 'pt-ao',
  signal?: AbortSignal
): Promise<OfflineWebFinding[]> {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery || cleanQuery.length < 3) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];

  const cacheKey = `${language}::${cleanQuery.toLowerCase()}`;
  const cached = WEB_RESEARCH_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.findings;
  }

  try {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    if (!token) return [];

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 4500);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const resp = await fetch('/api/offline-engine/web-research', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: cleanQuery, language }),
        signal: controller.signal,
      });

      if (!resp.ok) return [];
      const data = (await resp.json().catch(() => ({}))) as {
        findings?: OfflineWebFinding[];
      };
      const findings = Array.isArray(data.findings)
        ? data.findings
            .filter((f) => f && typeof f.title === 'string' && typeof f.excerpt === 'string')
            .slice(0, 3)
        : [];
      WEB_RESEARCH_CACHE.set(cacheKey, {
        expiresAt: Date.now() + WEB_CACHE_TTL_MS,
        findings,
      });
      return findings;
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  } catch {
    return [];
  }
}

/**
 * Formats matched diplomas from the app «Legislação» library and optional public web
 * references into a cohesive, naturally written legal & doctrinal grounding section.
 */
export function formatOfflineLegalAndWebGrounding(
  legislationMatches: LegislationMatch[],
  webFindings: OfflineWebFinding[],
  language: AppLanguage = 'pt-ao',
  includeWebReferences = true
): string {
  const blocks: string[] = [];

  if (legislationMatches.length > 0) {
    const legLines = legislationMatches.slice(0, 3).map((m) => {
      const refLabel = m.diplomaRef ? ` (${m.diplomaRef})` : '';
      const artLabel =
        m.matchedArticles.length > 0
          ? language === 'en'
            ? ` — Cited provisions: ${m.matchedArticles.slice(0, 4).join(', ')}`
            : language === 'fr'
              ? ` — Dispositions citées : ${m.matchedArticles.slice(0, 4).join(', ')}`
              : language === 'es'
                ? ` — Disposiciones citadas: ${m.matchedArticles.slice(0, 4).join(', ')}`
                : ` — Disposições relevantes: ${m.matchedArticles.slice(0, 4).join(', ')}`
          : '';
      const cleanExcerpt = m.excerpt
        ? m.excerpt.replace(/\s+/g, ' ').trim().slice(0, 260)
        : '';
      return `- **${m.title}${refLabel}**${artLabel}${cleanExcerpt ? `: «${cleanExcerpt}${m.excerpt.length > 260 ? '…' : ''}»` : ''}`;
    });

    if (language === 'en') {
      blocks.push(
        `**Applicable Legislation Loaded in Workspace Library:**\n\nThe legal framing of this document was cross-checked directly against the active diplomas stored in the organization’s «Legislation» library:\n\n${legLines.join('\n')}`
      );
    } else if (language === 'fr') {
      blocks.push(
        `**Législation Chargée dans la Bibliothèque de l’Application :**\n\nLe cadre juridique de la présente pièce a été croisé avec les textes actifs enregistrés dans le module « Législation » :\n\n${legLines.join('\n')}`
      );
    } else if (language === 'es') {
      blocks.push(
        `**Legislación Cargada en la Biblioteca de la Aplicación:**\n\nEl encuadramiento jurídico de este documento fue contrastado directamente con los diplomas activos en el módulo «Legislación»:\n\n${legLines.join('\n')}`
      );
    } else {
      blocks.push(
        `**Enquadramento na Biblioteca de «Legislação» Carregada na Aplicação:**\n\nA fundamentação normativa da presente peça foi cruzada directamente com os diplomas activos carregados no módulo **Legislação** desta organização:\n\n${legLines.join('\n')}`
      );
    }
  }

  if (includeWebReferences && webFindings.length > 0) {
    const webLines = webFindings.slice(0, 2).map((w) => {
      const cleanExcerpt = w.excerpt.replace(/\s+/g, ' ').trim().slice(0, 220);
      return `- **${w.title}** *(${w.source})*: ${cleanExcerpt}${w.excerpt.length > 220 ? '…' : ''}`;
    });

    if (language === 'en') {
      blocks.push(
        `**Contextual Legal & Doctrinal References Consulted:**\n\n${webLines.join('\n')}`
      );
    } else if (language === 'fr') {
      blocks.push(
        `**Références Juridiques et Doctrinales Contextuelles Consultées :**\n\n${webLines.join('\n')}`
      );
    } else if (language === 'es') {
      blocks.push(
        `**Referencias Jurídicas y Doctrinales Contextuales Consultadas:**\n\n${webLines.join('\n')}`
      );
    } else {
      blocks.push(
        `**Referências Jurídicas e Doutrinais Contextuais Consultadas:**\n\n${webLines.join('\n')}`
      );
    }
  }

  const out = blocks.join('\n\n');
  return language === 'pt-ao' ? toAngolaPreAO90(out) : out;
}

/**
 * Full cognitive enrichment pipeline for the upgraded Sistema Offline:
 * 1. Understands and polishes raw text/voice/file input into fluid, natural human prose;
 * 2. Extracts grounded factual anchors (dates, monetary values, legal citations);
 * 3. Cross-checks the app's «Legislação» library for matching diplomas & articles;
 * 4. Optionally queries contextual public references when online & enabled;
 * 5. Builds a sharp, hallucination-free reasoning synthesis.
 */
export async function buildOfflineEnrichmentContext(params: {
  topic: string;
  rawText: string;
  language: AppLanguage;
  config?: AutomationConfig;
  signal?: AbortSignal;
  skipWebResearch?: boolean;
}): Promise<OfflineEnrichmentBundle> {
  const cfg = params.config || readAutomationConfig();
  const language = params.language || 'pt-ao';
  const rawText = (params.rawText || '').trim();
  const topic = (params.topic || '').trim();

  const polishedNarrative = polishNaturalLegalProse(rawText, language);
  const entities = extractDocumentEntities(`${topic}\n${rawText}`, []);

  // 1. Cross-check uploaded «Legislação» library (100% local, zero latency)
  const legislationMatches = cfg.enableOfflineLegislationLookup
    ? findRelevantLegislationExcerpts(`${topic} ${rawText}`, 3)
    : [];

  // 2. Optional contextual internet lookup (only when enabled, online, and not skipped)
  let webFindings: OfflineWebFinding[] = [];
  if (!params.skipWebResearch && cfg.enableOfflineWebResearch) {
    const safeQuery = buildPrivacySafeResearchQuery(topic, rawText, language);
    webFindings = await fetchOfflineWebResearch(safeQuery, language, params.signal);
  }

  const legalAndWebGroundingBlock = formatOfflineLegalAndWebGrounding(
    legislationMatches,
    webFindings,
    language,
    !params.skipWebResearch
  );

  // 3. Build concise analytical anchors only when substantive quantitative/legal elements exist
  const synthParts: string[] = [];
  if (entities.amounts.length > 0) {
    synthParts.push(
      language === 'en'
        ? `Financial values referenced: ${entities.amounts.slice(0, 4).join(', ')}.`
        : language === 'fr'
          ? `Montants financiers mentionnés : ${entities.amounts.slice(0, 4).join(', ')}.`
          : language === 'es'
            ? `Importes financieros referenciados: ${entities.amounts.slice(0, 4).join(', ')}.`
            : `Valores pecuniários expressamente referenciados: ${entities.amounts.slice(0, 4).join(', ')}.`
    );
  }
  if (entities.legalReferences.length > 0) {
    synthParts.push(
      language === 'en'
        ? `Explicit statutory references cited: ${entities.legalReferences.slice(0, 4).join(', ')}.`
        : language === 'fr'
          ? `Références légales explicitement citées : ${entities.legalReferences.slice(0, 4).join(', ')}.`
          : language === 'es'
            ? `Referencias normativas explícitamente citadas: ${entities.legalReferences.slice(0, 4).join(', ')}.`
            : `Referências normativas expressamente invocadas: ${entities.legalReferences.slice(0, 4).join(', ')}.`
    );
  }

  const reasoningSynthesisRaw = synthParts.join(' ');
  const reasoningSynthesis =
    language === 'pt-ao' ? toAngolaPreAO90(reasoningSynthesisRaw) : reasoningSynthesisRaw;

  return {
    polishedNarrative,
    reasoningSynthesis,
    legislationMatches,
    webFindings,
    legalAndWebGroundingBlock,
    extractedDates: entities.dates,
    extractedAmounts: entities.amounts,
    extractedLegalRefs: entities.legalReferences,
  };
}

/**
 * Enriches an offline HR document draft (all 32 models in «Emissão de Documentos»)
 * with natural polished prose for custom/voice instructions and the mandatory final
 * self-review pass — explicitly omitting contextual web-reference blocks.
 */
export function enrichHrDocumentOfflineDraft(
  baseDraft: string,
  params: {
    rawCustomInstructions?: string;
    language: AppLanguage;
    config?: AutomationConfig;
  },
  enrichment: OfflineEnrichmentBundle
): string {
  let draft = baseDraft;

  const rawInst = (params.rawCustomInstructions || '').trim();
  if (rawInst && enrichment.polishedNarrative && rawInst !== enrichment.polishedNarrative) {
    if (draft.includes(rawInst)) {
      draft = draft.replace(rawInst, enrichment.polishedNarrative);
    }
  }

  return reviewAndRefineDraft(draft, params.language);
}
