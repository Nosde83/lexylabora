import type { LegislationSource } from '../types';

const STORAGE_KEY = 'lexlabora_legislation_cache_v1';

let cachedSources: LegislationSource[] = [];
let hydratedFromStorage = false;

function normalizeForMatch(input: string): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function loadFromStorage(): LegislationSource[] {
  if (hydratedFromStorage) return cachedSources;
  hydratedFromStorage = true;
  if (typeof window === 'undefined') return cachedSources;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return cachedSources;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      cachedSources = parsed.filter(
        (item): item is LegislationSource =>
          Boolean(item && typeof item === 'object' && typeof item.title === 'string')
      );
    }
  } catch {
    // ignore storage errors
  }
  return cachedSources;
}

export function setActiveLegislationSources(sources: LegislationSource[]): void {
  hydratedFromStorage = true;
  cachedSources = sources.filter((s) => s.active !== false);
  if (typeof window === 'undefined') return;
  try {
    const slim = cachedSources.slice(0, 40).map((s) => ({
      id: s.id,
      ownerId: s.ownerId,
      title: s.title,
      diplomaRef: s.diplomaRef,
      sourceType: s.sourceType,
      url: s.url,
      fileName: s.fileName,
      fileMime: s.fileMime,
      contentText: (s.contentText || '').slice(0, 60000),
      active: s.active,
      uploadedByName: s.uploadedByName,
      uploadedByEmail: s.uploadedByEmail,
    }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // ignore quota errors
  }
}

export function getActiveLegislationSources(): LegislationSource[] {
  return loadFromStorage().filter((s) => s.active !== false);
}

export interface LegislationMatch {
  id: string;
  title: string;
  diplomaRef: string;
  url: string;
  fileName: string;
  matchedArticles: string[];
  excerpt: string;
  score: number;
}

const STOPWORDS = new Set([
  'para', 'como', 'pelo', 'pela', 'pelos', 'pelas', 'com', 'sem', 'sobre', 'entre',
  'este', 'esta', 'estes', 'estas', 'esse', 'essa', 'isso', 'aquele', 'aquela',
  'trabalhador', 'empresa', 'processo', 'disciplina', 'disciplinar', 'factos', 'facto',
  'data', 'dia', 'dias', 'mais', 'menos', 'muito', 'muita', 'tudo', 'todos', 'todas',
  'sendo', 'tendo', 'fazer', 'feito', 'foram', 'estava', 'estao', 'tambem', 'ainda',
  'onde', 'quando', 'porque', 'pois', 'apenas', 'mesmo', 'mesma', 'outro', 'outra',
  'nos', 'nas', 'dos', 'das', 'que', 'uma', 'uns', 'umas', 'por', 'nao', 'sim', 'ter',
]);

const LEGAL_CONCEPT_EXPANSIONS: Array<{ test: RegExp; extraTerms: string[] }> = [
  {
    test: /(bonus|promoc|revend|apropri|reteve|desvio|desviou|fraude|furto|roubo|abuso de confianca|beneficio proprio|nome proprio)/,
    extraTerms: ['lealdade', 'probidade', 'confianca', 'abuso', 'fraude', 'deslealdade', 'patrimoniais', 'artigo 84', 'artigo 282'],
  },
  {
    test: /(falta|ausenc|atraso|assiduid|pontualid|abandono)/,
    extraTerms: ['faltas', 'injustificadas', 'assiduidade', 'pontualidade', 'horario', 'artigo 230', 'artigo 84'],
  },
  {
    test: /(desobed|insubord|recusou|ordem|superior|chefia)/,
    extraTerms: ['obediencia', 'desobediencia', 'instrucoes', 'hierarquicos', 'artigo 84', 'artigo 282'],
  },
  {
    test: /(agress|insult|ofensa|ameac|assedio|urbanidade)/,
    extraTerms: ['urbanidade', 'honra', 'dignidade', 'integridade', 'assedio', 'artigo 84', 'artigo 282'],
  },
  {
    test: /(seguranca|epi|alcool|embriag|higiene|acidente)/,
    extraTerms: ['seguranca', 'higiene', 'saude', 'embriaguez', 'proteccao', 'artigo 84', 'artigo 282'],
  },
  {
    test: /(entrevista|convocatoria|acta|relatorio|decisao|suspensao preventiva|caducidade|despedimento)/,
    extraTerms: ['procedimento', 'disciplinar', 'entrevista', 'medida', 'graduacao', 'caducidade', 'artigo 87', 'artigo 88', 'artigo 90', 'artigo 91', 'artigo 92'],
  },
  {
    test: /(furto|roubo|burla|peculato|apropri|desvio|desfalque|falsific|adulter|corrup|suborno|sabotagem|dano|prejuiz|agress|ameac|sigilo|crime|penal|civil|indemniz)/,
    extraTerms: [
      'codigo penal', 'codigo civil', 'responsabilidade civil', 'responsabilidade criminal',
      'indemnizacao', 'restituicao', 'participacao criminal', 'crime', 'ilicito', 'patrimonio',
      'falsificacao', 'burla', 'abuso de confianca', 'furto', 'peculato', 'dano',
    ],
  },
];

function extractKeywords(text: string): string[] {
  const norm = normalizeForMatch(text);
  const tokens = norm.match(/[a-z]{4,}/g) || [];
  const freq = new Map<string, number>();
  for (const tk of tokens) {
    if (STOPWORDS.has(tk)) continue;
    freq.set(tk, (freq.get(tk) || 0) + 1);
  }
  for (const exp of LEGAL_CONCEPT_EXPANSIONS) {
    if (exp.test.test(norm)) {
      for (const term of exp.extraTerms) {
        freq.set(term, (freq.get(term) || 0) + 2);
      }
    }
  }
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([word]) => word);
}

function extractArticleCitations(text: string): string[] {
  const matches = text.match(/art(?:igo|\.)?\s*\d{1,3}\.?[º°]?/gi) || [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const clean = m.replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(clean);
    }
    if (unique.length >= 6) break;
  }
  return unique;
}

export function findRelevantLegislationExcerpts(
  queryText: string,
  maxItems = 5
): LegislationMatch[] {
  const sources = getActiveLegislationSources();
  if (sources.length === 0) return [];

  const keywords = extractKeywords(queryText);
  const results: LegislationMatch[] = [];

  for (const src of sources) {
    const fullText = (src.contentText || '').trim();
    const headerNorm = normalizeForMatch(`${src.title} ${src.diplomaRef} ${src.fileName}`);

    // Split into paragraphs or article sections for precise excerpt retrieval
    const segments = fullText
      ? fullText
          .split(/\n{2,}|(?=(?:Artigo|Art\.)\s+\d{1,3})/i)
          .map((s) => s.trim())
          .filter((s) => s.length >= 25)
      : [];

    let bestSegment = '';
    let bestSegScore = 0;
    let totalScore = 0;

    for (const kw of keywords) {
      if (headerNorm.includes(kw)) totalScore += 2;
    }

    for (const seg of segments) {
      const segNorm = normalizeForMatch(seg);
      let segScore = 0;
      for (const kw of keywords) {
        if (segNorm.includes(kw)) {
          segScore += kw.includes(' ') ? 5 : 3;
        }
      }
      if (/art(?:igo|\.)?\s*\d{1,3}/i.test(seg) && segScore > 0) {
        segScore += 2;
      }
      if (segScore > bestSegScore) {
        bestSegScore = segScore;
        bestSegment = seg;
      }
    }

    totalScore += bestSegScore;

    // Only return genuinely relevant excerpts (avoid noisy irrelevant hits when many sources exist)
    const fallbackExcerpt = bestSegment
      ? bestSegment.replace(/\s+/g, ' ').slice(0, 650)
      : fullText
        ? fullText.replace(/\s+/g, ' ').slice(0, 420)
        : '';

    const matchedArticles = extractArticleCitations(bestSegment || fullText);

    if (totalScore >= 3 || (totalScore > 0 && sources.length <= maxItems)) {
      results.push({
        id: src.id,
        title: src.title,
        diplomaRef: src.diplomaRef,
        url: src.url,
        fileName: src.fileName,
        matchedArticles,
        excerpt: fallbackExcerpt,
        score: totalScore,
      });
    }
  }

  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, maxItems);
}

export function buildLegislationPromptContext(queryText: string, maxChars = 11000): string {
  const matches = findRelevantLegislationExcerpts(queryText, 6);
  if (matches.length === 0) return '';

  const lines: string[] = ['FONTES DE LEGISLAÇÃO VIGENTE CARREGADAS PELA ORGANIZAÇÃO:'];
  let total = lines[0].length;

  for (const m of matches) {
    const header = `- ${m.title}${m.diplomaRef ? ` (${m.diplomaRef})` : ''}${m.url ? ` [${m.url}]` : ''}`;
    const artLine =
      m.matchedArticles.length > 0 ? `  Artigos identificados: ${m.matchedArticles.join(', ')}` : '';
    const excerptLine = m.excerpt ? `  Excerto aplicável: "${m.excerpt}"` : '';
    const block = [header, artLine, excerptLine].filter(Boolean).join('\n');
    if (total + block.length + 2 > maxChars) break;
    lines.push(block);
    total += block.length + 2;
  }

  return lines.join('\n');
}
