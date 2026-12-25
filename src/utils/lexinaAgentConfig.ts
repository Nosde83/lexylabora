export type LexinaAgentReasoningProfile = 'equilibrado' | 'preventivo' | 'rigoroso';

export type LexinaAgentWritingStyle =
  | 'formal_juridico'
  | 'executivo_directo'
  | 'detalhado_analitico';

export type LexinaAgentLegislationPriority =
  | 'lgt_primeiro'
  | 'combinado'
  | 'interno_reforcado';

export interface LexinaAgentCustomRule {
  id: string;
  title: string;
  keywords: string;
  legalCitation: string;
  guidance: string;
  recommendedMeasure: string;
  active: boolean;
}

export interface LexinaAgentDocumentDirectives {
  warning: string;
  abertura: string;
  convocatoria: string;
  entrevista_acta: string;
  relatorio_decisao: string;
}

export interface LexinaAgentConfig {
  reasoningProfile: LexinaAgentReasoningProfile;
  writingStyle: LexinaAgentWritingStyle;
  legislationPriority: LexinaAgentLegislationPriority;
  enforceAngolanPreAO90: boolean;
  citeProceduralDeadlines: boolean;
  includeProportionalityMatrix: boolean;
  includeCustomLegislation: boolean;
  highlightJustCauseThresholds: boolean;
  masterInstructions: string;
  documentDirectives: LexinaAgentDocumentDirectives;
  customRules: LexinaAgentCustomRule[];
}

export const LEXINA_AGENT_STORAGE_KEY = 'lexlabora_lexina_agent_config_v1';
export const LEXINA_AGENT_MAX_JSON_LENGTH = 24000;
export const LEXINA_AGENT_MAX_CUSTOM_RULES = 15;

export const DEFAULT_LEXINA_AGENT_CONFIG: LexinaAgentConfig = {
  reasoningProfile: 'equilibrado',
  writingStyle: 'formal_juridico',
  legislationPriority: 'lgt_primeiro',
  enforceAngolanPreAO90: true,
  citeProceduralDeadlines: true,
  includeProportionalityMatrix: true,
  includeCustomLegislation: true,
  highlightJustCauseThresholds: true,
  masterInstructions:
    'Fundamentar cada peça disciplinar exclusivamente em factos concretos, datas e provas objectivas, enquadrando rigorosamente nos deveres laborais e prazos imperativos da Legislação Laboral Vigente.',
  documentDirectives: {
    warning:
      'Privilegiar carácter correctivo claro, indicar expressamente o averbamento no processo individual (Art. 94.º) e advertir sobre consequências de eventual reincidência.',
    abertura:
      'Verificar e mencionar expressamente a observância do prazo de caducidade de 22 dias úteis (Art. 91.º) e delimitar os factos que o Instrutor deverá apurar.',
    convocatoria:
      'Garantir antecedência mínima de 3 dias úteis (Art. 88.º) e enunciar expressamente o direito de defesa, indicação de testemunhas e acompanhamento (Art. 89.º).',
    entrevista_acta:
      'Estruturar perguntas objectivas directamente ligadas aos factos descritos e assegurar registo fiel do contraditório, documentos juntos e testemunhas indicadas.',
    relatorio_decisao:
      'Ponderar de forma equilibrada a gravidade, culpa, prejuízos, antiguidade e antecedentes (Art. 93.º), respeitando o prazo máximo de 30 dias após a entrevista (Art. 90.º).',
  },
  customRules: [],
};

function clampText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

export function sanitizeLexinaAgentConfig(
  raw: Partial<LexinaAgentConfig> | null | undefined
): LexinaAgentConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_LEXINA_AGENT_CONFIG,
      documentDirectives: { ...DEFAULT_LEXINA_AGENT_CONFIG.documentDirectives },
      customRules: [],
    };
  }

  const validProfiles: LexinaAgentReasoningProfile[] = ['equilibrado', 'preventivo', 'rigoroso'];
  const validStyles: LexinaAgentWritingStyle[] = [
    'formal_juridico',
    'executivo_directo',
    'detalhado_analitico',
  ];
  const validPriorities: LexinaAgentLegislationPriority[] = [
    'lgt_primeiro',
    'combinado',
    'interno_reforcado',
  ];

  const rawDirs =
    raw.documentDirectives && typeof raw.documentDirectives === 'object'
      ? raw.documentDirectives
      : ({} as Partial<LexinaAgentDocumentDirectives>);

  const rawRules: unknown[] = Array.isArray(raw.customRules) ? raw.customRules : [];
  const customRules: LexinaAgentCustomRule[] = rawRules
    .slice(0, LEXINA_AGENT_MAX_CUSTOM_RULES)
    .filter((r): r is Partial<LexinaAgentCustomRule> => Boolean(r && typeof r === 'object'))
    .map((r, idx) => ({
      id: clampText(r.id, 64, `rule_${idx + 1}`),
      title: clampText(r.title, 140),
      keywords: clampText(r.keywords, 360),
      legalCitation: clampText(r.legalCitation, 240),
      guidance: clampText(r.guidance, 500),
      recommendedMeasure: clampText(r.recommendedMeasure, 120),
      active: typeof r.active === 'boolean' ? r.active : true,
    }))
    .filter((r) => r.title.length > 0 && r.keywords.length > 0);

  return {
    reasoningProfile:
      raw.reasoningProfile && validProfiles.includes(raw.reasoningProfile)
        ? raw.reasoningProfile
        : DEFAULT_LEXINA_AGENT_CONFIG.reasoningProfile,
    writingStyle:
      raw.writingStyle && validStyles.includes(raw.writingStyle)
        ? raw.writingStyle
        : DEFAULT_LEXINA_AGENT_CONFIG.writingStyle,
    legislationPriority:
      raw.legislationPriority && validPriorities.includes(raw.legislationPriority)
        ? raw.legislationPriority
        : DEFAULT_LEXINA_AGENT_CONFIG.legislationPriority,
    enforceAngolanPreAO90:
      typeof raw.enforceAngolanPreAO90 === 'boolean'
        ? raw.enforceAngolanPreAO90
        : DEFAULT_LEXINA_AGENT_CONFIG.enforceAngolanPreAO90,
    citeProceduralDeadlines:
      typeof raw.citeProceduralDeadlines === 'boolean'
        ? raw.citeProceduralDeadlines
        : DEFAULT_LEXINA_AGENT_CONFIG.citeProceduralDeadlines,
    includeProportionalityMatrix:
      typeof raw.includeProportionalityMatrix === 'boolean'
        ? raw.includeProportionalityMatrix
        : DEFAULT_LEXINA_AGENT_CONFIG.includeProportionalityMatrix,
    includeCustomLegislation:
      typeof raw.includeCustomLegislation === 'boolean'
        ? raw.includeCustomLegislation
        : DEFAULT_LEXINA_AGENT_CONFIG.includeCustomLegislation,
    highlightJustCauseThresholds:
      typeof raw.highlightJustCauseThresholds === 'boolean'
        ? raw.highlightJustCauseThresholds
        : DEFAULT_LEXINA_AGENT_CONFIG.highlightJustCauseThresholds,
    masterInstructions: clampText(
      raw.masterInstructions,
      2000,
      DEFAULT_LEXINA_AGENT_CONFIG.masterInstructions
    ),
    documentDirectives: {
      warning: clampText(
        rawDirs.warning,
        600,
        DEFAULT_LEXINA_AGENT_CONFIG.documentDirectives.warning
      ),
      abertura: clampText(
        rawDirs.abertura,
        600,
        DEFAULT_LEXINA_AGENT_CONFIG.documentDirectives.abertura
      ),
      convocatoria: clampText(
        rawDirs.convocatoria,
        600,
        DEFAULT_LEXINA_AGENT_CONFIG.documentDirectives.convocatoria
      ),
      entrevista_acta: clampText(
        rawDirs.entrevista_acta,
        600,
        DEFAULT_LEXINA_AGENT_CONFIG.documentDirectives.entrevista_acta
      ),
      relatorio_decisao: clampText(
        rawDirs.relatorio_decisao,
        600,
        DEFAULT_LEXINA_AGENT_CONFIG.documentDirectives.relatorio_decisao
      ),
    },
    customRules,
  };
}

export function parseLexinaAgentConfigJson(jsonStr?: string | null): LexinaAgentConfig {
  if (!jsonStr || !jsonStr.trim()) {
    return sanitizeLexinaAgentConfig(null);
  }
  try {
    const parsed = JSON.parse(jsonStr) as Partial<LexinaAgentConfig>;
    return sanitizeLexinaAgentConfig(parsed);
  } catch {
    return sanitizeLexinaAgentConfig(null);
  }
}

export function serializeLexinaAgentConfig(cfg: LexinaAgentConfig): string {
  const sanitized = sanitizeLexinaAgentConfig(cfg);
  const encoded = JSON.stringify(sanitized);
  if (encoded.length <= LEXINA_AGENT_MAX_JSON_LENGTH) {
    return encoded;
  }
  // If overly long, trim custom rules/instructions gracefully to guarantee schema compliance
  const trimmed: LexinaAgentConfig = {
    ...sanitized,
    masterInstructions: sanitized.masterInstructions.slice(0, 1200),
    customRules: sanitized.customRules.slice(0, 10).map((r) => ({
      ...r,
      guidance: r.guidance.slice(0, 300),
    })),
  };
  return JSON.stringify(trimmed).slice(0, LEXINA_AGENT_MAX_JSON_LENGTH);
}

let activeLexinaAgentConfig: LexinaAgentConfig | null = null;

function readLocalCachedConfig(): LexinaAgentConfig {
  if (typeof window === 'undefined') return sanitizeLexinaAgentConfig(null);
  try {
    const raw = window.localStorage.getItem(LEXINA_AGENT_STORAGE_KEY);
    if (raw) {
      return parseLexinaAgentConfigJson(raw);
    }
  } catch {
    // ignore storage errors
  }
  return sanitizeLexinaAgentConfig(null);
}

export function getActiveLexinaAgentConfig(): LexinaAgentConfig {
  if (!activeLexinaAgentConfig) {
    activeLexinaAgentConfig = readLocalCachedConfig();
  }
  return activeLexinaAgentConfig;
}

export function setActiveLexinaAgentConfig(config: LexinaAgentConfig): void {
  const sanitized = sanitizeLexinaAgentConfig(config);
  activeLexinaAgentConfig = sanitized;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LEXINA_AGENT_STORAGE_KEY, serializeLexinaAgentConfig(sanitized));
    } catch {
      // ignore storage errors
    }
  }
}

export function syncLexinaAgentConfigFromWorkspaceJson(jsonStr?: string | null): LexinaAgentConfig {
  if (jsonStr && jsonStr.trim()) {
    const parsed = parseLexinaAgentConfigJson(jsonStr);
    setActiveLexinaAgentConfig(parsed);
    return parsed;
  }
  // If workspace doc doesn't have custom config yet, keep defaults cleanly
  const fallback = sanitizeLexinaAgentConfig(null);
  activeLexinaAgentConfig = fallback;
  return fallback;
}
