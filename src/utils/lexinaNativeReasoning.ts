import type { AppLanguage, WorkerLexinaTopicId, WorkerPortalConfig } from '../types';
import { WORKER_LEXINA_TOPIC_LABELS } from '../types';
import { getActiveLexinaAgentConfig } from './lexinaAgentConfig';
import { analyzeFactsForLgt } from './lgtLegalEngine';
import type { LexinaAction, LexinaSource } from './lexinaContext';

// ---------------------------------------------------------------------------
// Text Normalization & Semantic Parsing Helpers
// ---------------------------------------------------------------------------

function normalizePt(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatKz(value: number): string {
  return `${Math.round(value).toLocaleString('pt-PT')} Kz`;
}

function parseIsoOrPtDate(raw: string): Date | null {
  const iso = raw.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const pt = raw.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (pt) {
    const d = new Date(Number(pt[3]), Number(pt[2]) - 1, Number(pt[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function countWorkingDaysBetween(start: Date, end: Date): number {
  if (end < start) return -countWorkingDaysBetween(end, start);
  let count = 0;
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const target = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (cursor < target) {
    cursor.setDate(cursor.getDate() + 1);
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

function countCalendarDaysBetween(start: Date, end: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const b = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((b - a) / msPerDay);
}

// ---------------------------------------------------------------------------
// 1. Structured Concept Distinction & Comparative Reasoning Matrix (LGT 12/23)
// ---------------------------------------------------------------------------

interface ConceptDistinctionEntry {
  id: string;
  title: string;
  triggersA: RegExp;
  triggersB: RegExp;
  directTrigger?: RegExp;
  criteria: Array<{ criterion: string; sideA: string; sideB: string }>;
  sideALabel: string;
  sideBLabel: string;
  logicalTakeaway: string;
  navAction?: LexinaAction;
}

const CONCEPT_DISTINCTIONS: ConceptDistinctionEntry[] = [
  {
    id: 'advertencia_vs_pd',
    title: 'Distinção: Advertência Escrita vs. Processo Disciplinar',
    triggersA: /\b(advertencia|admoestacao|repreensao)\b/,
    triggersB: /\b(processo disciplinar|pd|inquerito|despedimento|nota de culpa)\b/,
    sideALabel: 'Advertência Escrita (Admoestação Registada)',
    sideBLabel: 'Processo Disciplinar Formal (6 Fases)',
    criteria: [
      {
        criterion: 'Gravidade da Infracção',
        sideA: 'Infracções leves ou moderadas de carácter correctivo/preventivo.',
        sideB: 'Infracções graves, reiteradas ou susceptíveis de redução salarial ou despedimento por justa causa.',
      },
      {
        criterion: 'Tramitação Legal (LGT 12/23)',
        sideA: 'Comunicação escrita fundamentada, registo no processo individual e recolha de assinatura/recibo.',
        sideB: 'Obrigatória instrução completa: Abertura, Convocatória + Nota de Culpa (≥3 dias úteis), Entrevista, Acta, Relatório e Decisão (≤30 dias).',
      },
      {
        criterion: 'Efeito Prático',
        sideA: 'Serve de aviso formal e elemento de reincidência futura sem cessar o vínculo.',
        sideB: 'Pode culminar em sanção severa ou despedimento por justa causa sem indemnização.',
      },
    ],
    logicalTakeaway:
      'Regra de decisão lógica: se a infracção não justifica redução salarial nem despedimento, aplique **Advertência Escrita** (proporcionalidade, Art. 93.º); se houver risco de sanção grave ou despedimento, é **obrigatório** instaurar **Processo Disciplinar** completo sob pena de nulidade.',
    navAction: { type: 'nav', target: 'processos', label: 'Processos Disciplinares' },
  },
  {
    id: 'justa_causa_vs_causas_objectivas',
    title: 'Distinção: Despedimento por Justa Causa Disciplinar vs. Causas Objectivas',
    triggersA: /\b(justa causa|disciplinar|culpa|infraccao)\b/,
    triggersB: /\b(causas objectivas|causas objetivas|economica|tecnologica|extincao|reestruturacao)\b/,
    sideALabel: 'Despedimento Disciplinar (Justa Causa)',
    sideBLabel: 'Despedimento por Causas Objectivas',
    criteria: [
      {
        criterion: 'Origem / Culpa',
        sideA: 'Comportamento culposo e grave do trabalhador que torne impossível a manutenção da relação laboral.',
        sideB: 'Motivos económicos, tecnológicos ou estruturais da empresa (sem culpa do trabalhador).',
      },
      {
        criterion: 'Procedimento',
        sideA: 'Processo disciplinar individual com entrevista e defesa do trabalhador.',
        sideB: 'Comunicação prévia fundamentada, aviso prévio legal e notificação à Inspecção Geral do Trabalho (IGT).',
      },
      {
        criterion: 'Compensação / Indemnização',
        sideA: 'Não há lugar a compensação de antiguidade (apenas créditos vencidos: salário trabalhado e férias/subsídios proporcionais).',
        sideB: 'Devida compensação legal por antiguidade (100% nos primeiros 5 anos + 50% nos restantes, fracção ≥3 meses = 1 ano).',
      },
    ],
    logicalTakeaway:
      'Nunca utilize causas objectivas para encobrir uma questão disciplinar nem despedimento disciplinar sem prova documental: o impacto financeiro na compensação e o risco judicial são opostos.',
    navAction: { type: 'nav', target: 'fecho_contas', label: 'Simular Fecho de Contas' },
  },
  {
    id: 'falta_justificada_vs_injustificada',
    title: 'Distinção: Falta Justificada vs. Falta Injustificada',
    triggersA: /\b(justificada|atestado|doenca|casamento|luto|falecimento|justificativo)\b/,
    triggersB: /\b(injustificada|sem justificacao|ausencia|abandono)\b/,
    sideALabel: 'Falta Justificada',
    sideBLabel: 'Falta Injustificada',
    criteria: [
      {
        criterion: 'Fundamento Legal',
        sideA: 'Motivo previsto na LGT (doença comprovada, casamento, falecimento de familiar, dever legal, autorização prévia) comunicado e comprovado.',
        sideB: 'Ausência sem motivo legalmente previsto ou sem entrega do comprovativo exigido dentro do prazo.',
      },
      {
        criterion: 'Efeito Disciplinar',
        sideA: 'Não constitui infracção disciplinar nem gera sanção.',
        sideB: 'Constitui violação do dever de assiduidade; faltas reiteradas ou seguidas (ex.: abandono de trabalho) fundamentam processo disciplinar.',
      },
      {
        criterion: 'Impacto Salarial',
        sideA: 'Mantém remuneração nos limites previstos na lei (ou protecção social conforme o caso).',
        sideB: 'Determina perda de remuneração correspondente ao período de ausência e desconto na antiguidade/férias nos termos da LGT.',
      },
    ],
    logicalTakeaway:
      'Para ser tratada como **justificada**, a falta exige dois elementos cumulativos: **motivo atendível na lei** + **comunicação/comprovativo documental**. Faltando um deles, converte-se em falta injustificada.',
  },
  {
    id: 'determinado_vs_indeterminado',
    title: 'Distinção: Contrato por Tempo Determinado vs. Tempo Indeterminado',
    triggersA: /\b(determinado|prazo certo|termo|temporario)\b/,
    triggersB: /\b(indeterminado|efectivo|efetivo|permanente|sem termo)\b/,
    sideALabel: 'Contrato por Tempo Determinado',
    sideBLabel: 'Contrato por Tempo Indeterminado',
    criteria: [
      {
        criterion: 'Duração',
        sideA: 'Tem termo/prazo definido por escrito, renovável dentro dos limites máximos da LGT n.º 12/23.',
        sideB: 'Sem data de término pré-fixada; regra geral para funções permanentes da organização.',
      },
      {
        criterion: 'Cessação',
        sideA: 'Cessa por caducidade no termo mediante aviso prévio legal, ou por outra causa legal antes do termo.',
        sideB: 'Só cessa por justa causa disciplinar, causas objectivas, mútuo acordo, reforma ou iniciativa do trabalhador com aviso prévio.',
      },
      {
        criterion: 'Conversão Automática',
        sideA: 'Ultrapassados os limites de duração/renovações sem aviso de caducidade, converte-se em contrato por tempo indeterminado.',
        sideB: 'Já detém estabilidade plena do vínculo.',
      },
    ],
    logicalTakeaway:
      'Atenção ao controlo de datas: se o empregador deixar expirar um contrato determinado sem comunicar a não renovação dentro do aviso prévio, o contrato renova-se ou converte-se automaticamente.',
  },
  {
    id: 'suspensao_preventiva_vs_sancao',
    title: 'Distinção: Suspensão Preventiva vs. Sanção Disciplinar',
    triggersA: /\b(suspensao preventiva|preventiva|afastamento preventivo)\b/,
    triggersB: /\b(sancao|medida disciplinar|reducao salarial|despedimento|punicao)\b/,
    sideALabel: 'Suspensão Preventiva',
    sideBLabel: 'Sanção / Medida Disciplinar',
    criteria: [
      {
        criterion: 'Natureza Jurídica',
        sideA: 'Medida cautelar temporária aplicada durante a instrução quando a presença do trabalhador prejudica o inquérito.',
        sideB: 'Decisão punitiva final aplicada somente após conclusão do procedimento disciplinar.',
      },
      {
        criterion: 'Remuneração',
        sideA: 'Não pode retirar definitivamente o salário antes da decisão final; mantém-se o pagamento conforme a LGT.',
        sideB: 'Pode incluir redução temporária de salário (dentro do tecto legal) ou cessação do vínculo.',
      },
      {
        criterion: 'Momento Processual',
        sideA: 'Na abertura ou convocatória do processo disciplinar.',
        sideB: 'Apenas na Fase 6 (Decisão Final fundamentada) após a entrevista de defesa.',
      },
    ],
    logicalTakeaway:
      'A suspensão preventiva **não é punição** e nunca dispensa a entrevista disciplinar nem o cumprimento do prazo máximo de 30 dias para a decisão final.',
  },
  {
    id: 'demissao_vs_mutuo_acordo',
    title: 'Distinção: Demissão por Iniciativa do Trabalhador vs. Mútuo Acordo',
    triggersA: /\b(demissao|iniciativa do trabalhador|pedir demissao|rescindir|sair da empresa)\b/,
    triggersB: /\b(mutuo acordo|acordo de cessacao|acordo bilateral)\b/,
    sideALabel: 'Iniciativa do Trabalhador (Demissão)',
    sideBLabel: 'Cessação por Mútuo Acordo',
    criteria: [
      {
        criterion: 'Vontade',
        sideA: 'Declaração unilateral escrita do trabalhador (carta de demissão).',
        sideB: 'Acordo bilateral assinado por empresa e trabalhador definindo data e termos de saída.',
      },
      {
        criterion: 'Aviso Prévio',
        sideA: 'O trabalhador deve cumprir aviso prévio legal (regra geral 15 ou 30 dias conforme antiguidade/contrato), sob pena de desconto/indemnização.',
        sideB: 'As partes acordam livremente a data de saída (dispensa ou cumprimento de aviso prévio).',
      },
      {
        criterion: 'Compensação',
        sideA: 'Recebe dias trabalhados + férias vencidas/proporcionais + subsídios proporcionais; sem compensação de despedimento.',
        sideB: 'Recebe os créditos vencidos mais eventual compensação pecuniária livremente negociada no acordo.',
      },
    ],
    logicalTakeaway:
      'No **Fecho de Contas** da Lexylabora, seleccione exactamente o motivo real da saída para que o cálculo do aviso prévio e da compensação reflicta a LGT n.º 12/23 sem distorções.',
    navAction: { type: 'nav', target: 'fecho_contas', label: 'Abrir Fecho de Contas' },
  },
  {
    id: 'cancelamento_vs_anulacao',
    title: 'Distinção: Cancelamento vs. Anulação de Registo Disciplinar',
    triggersA: /\b(cancelamento|cancelar)\b/,
    triggersB: /\b(anulacao|anular|nulo|nulidade)\b/,
    sideALabel: 'Cancelamento (Em Curso)',
    sideBLabel: 'Anulação (Já Concluído)',
    criteria: [
      {
        criterion: 'Quando se Aplica',
        sideA: 'Documentos ou processos ainda em curso (Rascunho, Emitida, Em Curso ou Suspenso).',
        sideB: 'Registos já concluídos/assinados/arquivados em que se detectou vício formal ou decisão de revogação.',
      },
      {
        criterion: 'Rasto de Auditoria',
        sideA: 'Encerra a tramitação pendente preservando o histórico e o motivo obrigatório.',
        sideB: 'Mantém o registo histórico bloqueado com carimbo de **Anulado**, data, responsável e fundamento jurídico.',
      },
    ],
    logicalTakeaway:
      'Na Lexylabora, nenhum acto formal é apagado silenciosamente: registo aberto é **Cancelado**; registo fechado com vício é **Anulado** com registo auditável.',
  },
  {
    id: 'ferias_vs_subsidio_ferias',
    title: 'Distinção: Férias (Remuneração de Férias) vs. Subsídio de Férias',
    triggersA: /\b(ferias|gozo de ferias|dias de ferias|guia de ferias)\b/,
    triggersB: /\b(subsidio de ferias|subsidio|natal|50%)\b/,
    sideALabel: 'Direito a Férias (22 Dias Úteis / Ano)',
    sideBLabel: 'Subsídio de Férias (Mínimo Legal 50%)',
    criteria: [
      {
        criterion: 'Finalidade',
        sideA: 'Período anual de descanso remunerado (22 dias úteis por cada ano de serviço efectivo, conforme LGT n.º 12/23).',
        sideB: 'Acréscimo remuneratório anual pago para apoio ao período de férias.',
      },
      {
        criterion: 'Cálculo Base',
        sideA: 'Salário normal correspondente aos dias de férias gozados ou proporcionais (22/12 dias úteis por mês trabalhado no ano de admissão/cessação).',
        sideB: 'Mínimo legal de **50% do salário base** (podendo ser superior por acordo/política interna da empresa), proporcional aos meses trabalhados em caso de cessação.',
      },
    ],
    logicalTakeaway:
      'Ao cessar o contrato ou planear férias, ambos os direitos são apurados separadamente: **dias de férias não gozados** + **subsídio de férias** (ano vencido e proporcional do ano corrente).',
  },
  {
    id: 'caducidade_vs_prescricao',
    title: 'Distinção: Caducidade do Poder Disciplinar vs. Prescrição da Infracção',
    triggersA: /\b(caducidade|22 dias|30 dias|conhecimento)\b/,
    triggersB: /\b(prescricao|prescrever|1 ano|um ano)\b/,
    sideALabel: 'Caducidade (Prazos Curtos de Acção)',
    sideBLabel: 'Prescrição (Prazo Longo da Infracção)',
    criteria: [
      {
        criterion: 'Início da Contagem',
        sideA: 'Conta a partir do **conhecimento** da infracção (22 dias úteis para instaurar) ou da **entrevista** (30 dias seguidos para decidir).',
        sideB: 'Conta a partir da **prática do facto** (em regra 1 ano desde o cometimento da infracção).',
      },
      {
        criterion: 'Consequência',
        sideA: 'Extingue o direito de instaurar o processo ou aplicar a sanção naquele caso concreto.',
        sideB: 'Impede que factos antigos sejam perseguidos disciplinarmente mesmo que descobertos mais tarde.',
      },
    ],
    logicalTakeaway:
      'Para validar um procedimento disciplinar, confirme **sempre os dois filtros temporais**: a infracção não prescreveu desde a data do facto **E** não caducou desde o conhecimento nem desde a entrevista.',
  },
];

function detectConceptDistinction(qNorm: string): ConceptDistinctionEntry | null {
  const asksComparison =
    /(diferenca|distinga|distincao|compar|versus|\bvs\b|qual e a diferenca|em que difere|ou\b|melhor aplicar|devo aplicar|quando usar)/.test(
      qNorm
    );

  for (const entry of CONCEPT_DISTINCTIONS) {
    if (entry.directTrigger && entry.directTrigger.test(qNorm)) return entry;
    const hasA = entry.triggersA.test(qNorm);
    const hasB = entry.triggersB.test(qNorm);
    if (hasA && hasB) return entry;
    if (asksComparison && (hasA || hasB) && /(diferenca|distincao|distinga|vs|versus)/.test(qNorm)) {
      if (hasA && hasB) return entry;
    }
  }
  return null;
}

function renderDistinctionBlock(entry: ConceptDistinctionEntry): string {
  const rows = entry.criteria
    .map(
      (c) =>
        `- **${c.criterion}**\n  - *${entry.sideALabel}:* ${c.sideA}\n  - *${entry.sideBLabel}:* ${c.sideB}`
    )
    .join('\n');

  return (
    `**${entry.title}**\n\n` +
    `${rows}\n\n` +
    `**Conclusão Lógica:** ${entry.logicalTakeaway}`
  );
}

// ---------------------------------------------------------------------------
// 2. Quantitative & Legal Deadline Logical Reasoning Engine
// ---------------------------------------------------------------------------

function tryQuantitativeSettlementReasoning(rawMessage: string, qNorm: string): string | null {
  const asksCalc =
    /(calcul|simul|quanto|valor|indemniz|compensac|fecho|acerto|subsidio|ferias|natal|salario|kz|kwanza)/.test(
      qNorm
    );
  if (!asksCalc) return null;

  // Extract salary (numbers >= 10000 or explicitly marked with kz/kwanza/salario)
  const cleanNumStr = rawMessage.replace(/\.(?=\d{3}\b)/g, '').replace(/,(?=\d{3}\b)/g, '');
  let salary = 0;
  const salaryExplicit = cleanNumStr.match(
    /(?:sal[aá]rio(?:\s+base)?|vencimento|ganha|recebe|remunera[cç][aã]o)?\s*(?:de\s*)?(\d{4,10})(?:\s*(?:kz|aoa|kwanzas?))?/i
  );
  if (salaryExplicit) {
    const candidate = Number(salaryExplicit[1]);
    if (candidate >= 15000 && candidate <= 500_000_000) {
      salary = candidate;
    }
  }
  if (!salary) {
    const kzMatch = cleanNumStr.match(/(\d{4,10})\s*(?:kz|aoa|kwanzas?)/i);
    if (kzMatch) salary = Number(kzMatch[1]);
  }

  // Extract seniority (years and optional months)
  const yearsMatch = qNorm.match(/(\d{1,2})\s*anos?/);
  const monthsMatch = qNorm.match(/(\d{1,2})\s*mes(?:es)?/);
  const years = yearsMatch ? Number(yearsMatch[1]) : 0;
  const months = monthsMatch ? Number(monthsMatch[1]) : 0;

  if (!salary) return null;

  const daily22 = salary / 22;
  const daily30 = salary / 30;
  const subFerias50 = salary * 0.5;
  const subNatal50 = salary * 0.5;

  const lines: string[] = [
    `**Raciocínio Quantitativo e Simulação Legal (LGT n.º 12/23)**`,
    `- **Premissa — Salário Base identificado:** **${formatKz(salary)}**`,
    `- **Valor diário de referência:** **${formatKz(daily22)}/dia útil** (divisor 22) · **${formatKz(daily30)}/dia seguido** (divisor 30).`,
  ];

  if (years > 0 || months > 0) {
    const roundedExtraYear = months >= 3 ? 1 : 0;
    const effectiveYears = years + roundedExtraYear;
    const firstFiveYears = Math.min(effectiveYears, 5);
    const remainingYears = Math.max(0, effectiveYears - 5);
    const compFirst5 = firstFiveYears * salary;
    const compRemaining = remainingYears * (salary * 0.5);
    const totalComp = compFirst5 + compRemaining;

    lines.push(
      `- **Antiguidade analisada:** ${years} ano(s) e ${months} mês(es) → ${
        roundedExtraYear
          ? `fracção de ${months} mês(es) ≥ 3 meses conta como **+1 ano completo** → **${effectiveYears} ano(s) efectivos**.`
          : `fracção inferior a 3 meses não arredonda → **${effectiveYears} ano(s) efectivos**.`
      }`
    );
    lines.push(
      `- **Compensação de Antiguidade (quando legalmente devida — ex.: causas objectivas):**\n` +
        `  - Primeiros ${firstFiveYears} ano(s) a 100%: **${formatKz(compFirst5)}**\n` +
        (remainingYears > 0
          ? `  - Restantes ${remainingYears} ano(s) a 50%: **${formatKz(compRemaining)}**\n`
          : '') +
        `  - **Total da Compensação:** **${formatKz(totalComp)}**`
    );
  }

  if (/(ferias|subsidio|natal|proporcional)/.test(qNorm)) {
    const propMonths = months > 0 && months <= 12 ? months : 12;
    const propSub = (subFerias50 * propMonths) / 12;
    lines.push(
      `- **Subsídio de Férias (padrão legal 50%):** **${formatKz(subFerias50)}** integral` +
        (propMonths < 12 ? ` (**${formatKz(propSub)}** proporcional a ${propMonths}/12 meses)` : '')
    );
    lines.push(
      `- **Subsídio de Natal (padrão legal 50%):** **${formatKz(subNatal50)}** integral` +
        (propMonths < 12 ? ` (**${formatKz(propSub)}** proporcional a ${propMonths}/12 meses)` : '')
    );
  }

  lines.push(
    `*Nota lógica:* estes valores representam apuramento bruto de referência em Kwanzas (antes de IRT/INSS e de eventuais descontos por falta de aviso prévio ou faltas injustificadas).`
  );
  return lines.join('\n');
}

function tryDeadlineComplianceReasoning(
  rawMessage: string,
  qNorm: string,
  deadlines?: {
    prescriptionWorkingDays?: number;
    convocationMinWorkingDays?: number;
    decisionMaxCalendarDays?: number;
  }
): string | null {
  const mentionsDeadlineContext =
    /(prazo|caduc|conhecimento|entrevista|convocatoria|instaurar|decisao|passaram|dias uteis|dias seguidos|atraso)/.test(
      qNorm
    );
  if (!mentionsDeadlineContext) return null;

  const prescLimit = deadlines?.prescriptionWorkingDays ?? 22;
  const convMin = deadlines?.convocationMinWorkingDays ?? 3;
  const decLimit = deadlines?.decisionMaxCalendarDays ?? 30;

  const extractedDate = parseIsoOrPtDate(rawMessage);
  const daysNumMatch = qNorm.match(/(\d{1,3})\s*dias?(?:\s*(uteis|seguidos|corridos))?/);

  if (extractedDate) {
    const today = new Date();
    const workDays = countWorkingDaysBetween(extractedDate, today);
    const calDays = countCalendarDaysBetween(extractedDate, today);
    const dateLabel = extractedDate.toLocaleDateString('pt-PT');

    if (/(entrevista|decisao)/.test(qNorm)) {
      const remaining = decLimit - calDays;
      const verdict =
        calDays > decLimit
          ? `**PRAZO ULTRAPASSADO (Caducidade da decisão)** — já decorreram **${calDays} dias seguidos** (excesso de ${calDays - decLimit} dia(s) sobre o limite legal de ${decLimit} dias).`
          : remaining <= 5
            ? `**ALERTA CRÍTICO** — decorreram **${calDays} dias seguidos**; restam apenas **${remaining} dia(s)** até ao limite legal de ${decLimit} dias.`
            : `**DENTRO DO PRAZO** — decorreram **${calDays} dias seguidos**; dispõe ainda de **${remaining} dia(s)** até ao limite de ${decLimit} dias.`;
      return (
        `**Verificação Lógica de Prazo — Decisão Disciplinar (Art. 90.º LGT)**\n` +
        `- **Data de referência lida:** ${dateLabel} (até hoje: **${calDays} dias seguidos**)\n` +
        `- **Resultado:** ${verdict}`
      );
    }

    if (/(conhecimento|infraccao|instaurar|abrir|caduc)/.test(qNorm)) {
      const remaining = prescLimit - workDays;
      const verdict =
        workDays > prescLimit
          ? `**PRAZO DE INSTAURAÇÃO CADUCADO** — decorreram **${workDays} dias úteis** desde ${dateLabel}, ultrapassando o limite legal de **${prescLimit} dias úteis** (Art. 91.º).`
          : remaining <= 4
            ? `**URGENTE** — decorreram **${workDays} dias úteis**; restam apenas **${remaining} dia(s) útil(eis)** para instaurar o procedimento antes da caducidade.`
            : `**DENTRO DO PRAZO LEGAL** — decorreram **${workDays} dias úteis**; restam **${remaining} dia(s) útil(eis)** dentro do limite de ${prescLimit} dias úteis.`;
      return (
        `**Verificação Lógica de Prazo — Caducidade de Instauração (Art. 91.º LGT)**\n` +
        `- **Data de conhecimento lida:** ${dateLabel} (até hoje: **${workDays} dias úteis** / ${calDays} dias seguidos)\n` +
        `- **Resultado:** ${verdict}`
      );
    }
  }

  if (daysNumMatch) {
    const n = Number(daysNumMatch[1]);
    if (/(entrevista|decisao)/.test(qNorm)) {
      const ok = n <= decLimit;
      return (
        `**Verificação Lógica de Prazo (Decisão Final — Art. 90.º)**\n` +
        `- Com **${n} dias** decorridos após a entrevista frente ao limite de **${decLimit} dias seguidos**: ` +
        (ok
          ? `**VÁLIDO** (restam **${decLimit - n} dias** para notificar a decisão escrita).`
          : `**CADUCADO** (ultrapassou em **${n - decLimit} dias**; aplicar sanção agora gera alto risco de nulidade judicial).`)
      );
    }
    if (/(convocatoria|antecedencia)/.test(qNorm)) {
      const ok = n >= convMin;
      return (
        `**Verificação Lógica de Prazo (Antecedência da Convocatória — Art. 88.º)**\n` +
        `- Antecedência informada: **${n} dia(s) útil(eis)** frente ao mínimo legal de **${convMin} dias úteis**: ` +
        (ok
          ? `**CONFORME** — respeita o tempo mínimo de preparação de defesa do trabalhador.`
          : `**IRREGULAR** — reagende a entrevista para garantir pelo menos **${convMin} dias úteis** completos entre a recepção da convocatória e a audiência.`)
      );
    }
    if (/(conhecimento|instaurar|caduc)/.test(qNorm)) {
      const ok = n <= prescLimit;
      return (
        `**Verificação Lógica de Prazo (Instauração — Art. 91.º)**\n` +
        `- Decorridos **${n} dias úteis** desde o conhecimento frente ao tecto de **${prescLimit} dias úteis**: ` +
        (ok
          ? `**DENTRO DO PRAZO** (restam **${prescLimit - n} dias úteis** para instaurar).`
          : `**CADUCADO** (ultrapassou em **${n - prescLimit} dias úteis** o prazo legal de instauração).`)
      );
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. HR Enhanced Native Cognitive Engine
// ---------------------------------------------------------------------------

export interface HrNativeContextShape {
  user?: { name?: string; role?: string };
  summary?: {
    totalEmployees?: number;
    activeEmployees?: number;
    cessatedEmployees?: number;
    activePayrollAOA?: number;
    avgSalaryAOA?: number;
    totalWarnings?: number;
    totalProcesses?: number;
    activeProcesses?: number;
    completedProcesses?: number;
    totalFollowUps?: number;
    pendingFollowUps?: number;
    savedSettlements?: number;
    activeComplianceAlerts?: number;
    teamInstructorsCount?: number;
  };
  company?: {
    companyName?: string;
    nif?: string;
    city?: string;
    address?: string;
    phone?: string;
    email?: string;
    legalRepresentative?: string;
    legalRepresentativeRole?: string;
    deadlinesConfig?: {
      prescriptionWorkingDays?: number;
      convocationMinWorkingDays?: number;
      decisionMaxCalendarDays?: number;
    };
  };
  employees?: Array<{
    mec?: string;
    name?: string;
    dept?: string;
    role?: string;
    status?: string;
    cessationReason?: string;
    cessatedAtIso?: string;
    admissionDate?: string;
    contractType?: string;
    baseSalaryAOA?: number;
    workLocation?: string;
    supervisor?: string;
  }>;
  warnings?: Array<{
    code?: string;
    employeeName?: string;
    severity?: string;
    status?: string;
    issuedDate?: string;
    template?: string;
    summary?: string;
  }>;
  processes?: Array<{
    id?: string;
    code?: string;
    employeeName?: string;
    instructor?: string;
    category?: string;
    phase?: string;
    status?: string;
    infractionDate?: string;
    knowledgeDate?: string;
    interviewDate?: string;
    finalMeasure?: string;
    factsPreview?: string;
  }>;
  followUps?: Array<{
    processId?: string;
    processCode?: string;
    employeeName?: string;
    type?: string;
    title?: string;
    assignedTo?: string;
    dueDate?: string;
    priority?: string;
    status?: string;
  }>;
  settlements?: Array<{
    employeeName?: string;
    mec?: string;
    dept?: string;
    processCode?: string;
    reason?: string;
    cessationDate?: string;
    totalGrossKz?: number;
  }>;
  activeAlerts?: Array<{
    severity?: string;
    title?: string;
    body?: string;
    processId?: string | null;
  }>;
  legislationLibrary?: Array<{
    title?: string;
    diplomaRef?: string;
    excerpt?: string;
  }>;
}

type HistoryTurn = { role: 'user' | 'model'; text: string };

function findEmployeeInText<T extends { name?: string; mec?: string }>(
  normText: string,
  list: T[]
): T | undefined {
  return list.find((e) => {
    const nameNorm = normalizePt(e.name || '');
    const mecNorm = normalizePt(e.mec || '');
    const parts = nameNorm.split(/\s+/).filter((p) => p.length >= 4);
    return (
      (mecNorm.length >= 2 && normText.includes(mecNorm)) ||
      (nameNorm.length >= 4 && normText.includes(nameNorm)) ||
      (parts.length >= 2 && parts.filter((p) => normText.includes(p)).length >= 2)
    );
  });
}

function findProcessInText<T extends { code?: string; employeeName?: string }>(
  normText: string,
  list: T[]
): T | undefined {
  return list.find((p) => {
    const codeNorm = normalizePt(p.code || '');
    return Boolean(codeNorm && codeNorm.length >= 4 && normText.includes(codeNorm));
  });
}

export function runEnhancedHrLexinaNative(params: {
  message: string;
  language: AppLanguage;
  appContext: HrNativeContextShape | null;
  history?: HistoryTurn[];
  webSnippets?: { title: string; snippet: string; uri: string }[];
}): { text: string; actions: LexinaAction[]; sources: LexinaSource[] } {
  const { message, language, appContext, history = [], webSnippets = [] } = params;
  const qNorm = normalizePt(message);
  const sum = appContext?.summary;
  const alerts = appContext?.activeAlerts ?? [];
  const processes = appContext?.processes ?? [];
  const warnings = appContext?.warnings ?? [];
  const employees = appContext?.employees ?? [];
  const activeEmployeesList = employees.filter((e) => e.status !== 'Cessado');
  const cessatedEmployeesList = employees.filter((e) => e.status === 'Cessado');
  const followUps = appContext?.followUps ?? [];
  const settlements = appContext?.settlements ?? [];
  const legislationLibrary = appContext?.legislationLibrary ?? [];
  const deadlines = appContext?.company?.deadlinesConfig;

  const actions: LexinaAction[] = [];
  const sources: LexinaSource[] = webSnippets.map((s) => ({ title: s.title, uri: s.uri }));

  const firstName = (appContext?.user?.name || '').split(/\s+/)[0] || '';
  const isEn = language === 'en';
  const isFr = language === 'fr';
  const isEs = language === 'es';

  // Conversational history inspection for follow-up / pronoun resolution
  const recentHistoryText = normalizePt(
    history
      .slice(-6)
      .map((h) => h.text)
      .join(' \n ')
  );
  const isFollowUpPronoun =
    /\b(ele|ela|dele|dela|deste|desta|desse|dessa|mesmo|mesma|esse processo|essa pessoa|esse trabalhador|e quanto|e o salario|e as advertencias|e os processos|e os prazos|e o departamento|continua|detalha|explica melhor|mais detalhes)\b/.test(
      qNorm
    ) || qNorm.length < 28;

  // 1. Gratitude / Farewell / Capabilities / Identity small-talk
  if (/^(obrigad|valeu|muito obrigad|thank|merci|gracias|perfeito|otimo|optimo|excelente|certo|entendido|ok)\b/.test(qNorm) && qNorm.length < 55) {
    return {
      text: `Com certeza${firstName ? `, ${firstName}` : ''}! Estou sempre disponível para continuar a analisar dados, prazos, cálculos ou documentos da **${appContext?.company?.companyName || 'empresa'}**. Se precisar de mais algum esclarecimento, é só perguntar.`,
      actions,
      sources,
    };
  }

  if (/(quem es|o que fazes|como funcionas|o que sabes|teu nome|ajuda me|que podes fazer)/.test(qNorm)) {
    return {
      text:
        `Sou a **Lexxina**, a sua assistente virtual inteligente em modo **Lexxina Offline** (100% privado e integrado na plataforma).\n\n` +
        `Funciono como um diálogo natural contínuo sobre todos os menus da aplicação:\n` +
        `- **Quadro de Pessoal & Cessados:** analiso trabalhadores activos (**${activeEmployeesList.length}**), cessados (**${cessatedEmployeesList.length}**) com os respectivos motivos, salários, contratos e departamentos;\n` +
        `- **Processos, Advertências & Follow-Ups:** acompanho **${sum?.activeProcesses ?? 0}** processo(s) em curso, **${sum?.totalWarnings ?? 0}** advertência(s), prazos de caducidade e atribuições;\n` +
        `- **Cálculos & Simulações (LGT n.º 12/23):** simulo compensações, subsídios de férias/Natal, fechos de contas e verifico datas úteis/seguidas;\n` +
        `- **Biblioteca Legislativa & Documentos:** cruzo os diplomas carregados na empresa e distingo conceitos jurídicos passo a passo.`,
      actions: [{ type: 'nav', target: 'inicio', label: 'Painel Início' }],
      sources,
    };
  }

  // 2. Greeting
  if (
    /^(ola|oi|bom dia|boa tarde|boa noite|hello|hi|hey|bonjour|salut|hola|buenos|tudo bem|como estas)\b/.test(
      qNorm
    ) &&
    qNorm.length < 52
  ) {
    const greeting = isEn
      ? `Hi${firstName ? ` ${firstName}` : ''}! I'm **Lexxina** (Offline Cognitive Assistant). I have live access to your workspace (**${activeEmployeesList.length} active employees**, **${cessatedEmployeesList.length} cessated**, **${sum?.activeProcesses ?? 0} active cases**, **${alerts.length} alerts**) and LGT 12/23 reasoning. How can I help today?`
      : isFr
        ? `Bonjour${firstName ? ` ${firstName}` : ''} ! Je suis **Lexxina** (moteur cognitif intégré). J'accède à votre espace (**${activeEmployeesList.length} employés actifs**, **${sum?.activeProcesses ?? 0} dossiers actifs**, **${alerts.length} alertes**) et à la LGT 12/23. Comment puis-je vous aider ?`
        : isEs
          ? `¡Hola${firstName ? ` ${firstName}` : ''}! Soy **Lexxina** (motor cognitivo integrado). Accedo en tiempo real a tu espacio (**${activeEmployeesList.length} activos**, **${sum?.activeProcesses ?? 0} expedientes**, **${alerts.length} alertas**) y a la LGT 12/23. ¿En qué puedo ayudarte?`
          : `Olá${firstName ? `, ${firstName}` : ''}! Sou a **Lexxina**. Estou ligada em tempo real aos dados da **${appContext?.company?.companyName || 'sua organização'}** (**${activeEmployeesList.length} trabalhadores activos**, **${cessatedEmployeesList.length} cessado(s)**, **${sum?.activeProcesses ?? 0} processo(s) em curso** e **${alerts.length} alerta(s) de prazo**). Pode conversar comigo naturalmente sobre qualquer pessoa, processo, cálculo ou regra da **LGT n.º 12/23**. Como posso ajudar?`;
    return { text: greeting, actions, sources };
  }

  const sections: string[] = [];

  // 3. Concept Distinction & Comparative Reasoning
  const distinction = detectConceptDistinction(qNorm);
  if (distinction) {
    sections.push(renderDistinctionBlock(distinction));
    if (distinction.navAction) actions.push(distinction.navAction);
  }

  // 4. Quantitative Settlement / Allowance Reasoning
  const quantBlock = tryQuantitativeSettlementReasoning(message, qNorm);
  if (quantBlock) {
    sections.push(quantBlock);
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'fecho_contas', label: 'Abrir Fecho de Contas' });
    }
  }

  // 5. Statutory Deadline Verification Reasoning
  const deadlineBlock = tryDeadlineComplianceReasoning(message, qNorm, deadlines);
  if (deadlineBlock) {
    sections.push(deadlineBlock);
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'processos', label: 'Processos Disciplinares' });
    }
  }

  // 6. Specific Process lookup (explicit code in message or from recent history follow-up)
  if (appContext && processes.length > 0) {
    const directProcess = findProcessInText(qNorm, processes);
    const historyProcess =
      !directProcess && isFollowUpPronoun ? findProcessInText(recentHistoryText, processes) : undefined;
    const matchedProcess = directProcess || historyProcess;

    if (matchedProcess && (directProcess || /(processo|fase|instrutor|medida|entrevista|facto|decisao|prazo|esse|esta|ele|ela)/.test(qNorm))) {
      const pdFus = followUps.filter((f) => f.processCode === matchedProcess.code);
      sections.push(
        `**Análise do Processo ${matchedProcess.code || 'Disciplinar'} — ${matchedProcess.employeeName || 'Trabalhador'}**\n` +
          `- **Fase Actual:** ${matchedProcess.phase || 'N/D'} · **Estado:** ${matchedProcess.status || 'Em Curso'}\n` +
          `- **Categoria da Infracção:** ${matchedProcess.category || 'Não especificada'} · **Instrutor:** ${matchedProcess.instructor || 'Não atribuído'}\n` +
          `- **Datas-chave:** Infracção: ${matchedProcess.infractionDate || 'N/D'} · Conhecimento: ${matchedProcess.knowledgeDate || 'N/D'} · Entrevista: ${matchedProcess.interviewDate || 'Por agendar'}\n` +
          (matchedProcess.finalMeasure ? `- **Medida Final:** ${matchedProcess.finalMeasure}\n` : '') +
          (matchedProcess.factsPreview ? `- **Síntese dos Factos:** ${matchedProcess.factsPreview}\n` : '') +
          `- **Atribuições / Follow-Ups vinculados:** ${pdFus.length} registo(s).`
      );
      if (matchedProcess.id && actions.length < 2) {
        actions.push({
          type: 'pd',
          target: matchedProcess.id,
          label: `Abrir ${matchedProcess.code || 'Processo'}`,
        });
      }
    }
  }

  // 7. Specific Employee / Cessated Roster / Payroll / Department Cross-Analysis
  if (appContext && employees.length > 0) {
    const directEmp = findEmployeeInText(qNorm, employees);
    const historyEmp =
      !directEmp && isFollowUpPronoun ? findEmployeeInText(recentHistoryText, employees) : undefined;
    const matchedEmployee = directEmp || historyEmp;

    const asksCessated = /(cessad|desligad|ex trabalhador|demitid|eliminad|saiu|saidas|motivo de cessacao|readmit|reactiv)/.test(
      qNorm
    );
    const asksPayroll = /(massa salarial|folha salarial|salario medio|maior salario|menor salario|soma dos salarios|custo salarial|salarios)/.test(
      qNorm
    );

    if (matchedEmployee) {
      const empWarnings = warnings.filter((w) => w.employeeName === matchedEmployee.name);
      const empProcesses = processes.filter((p) => p.employeeName === matchedEmployee.name);
      const empSettlements = settlements.filter((s) => s.employeeName === matchedEmployee.name);
      const isCessated = matchedEmployee.status === 'Cessado';
      const riskLevel = isCessated
        ? `Cessado (${matchedEmployee.cessationReason || 'motivo registado na ficha'})`
        : empProcesses.length > 0
          ? 'Elevado (possui processo disciplinar registado — verificar reincidência)'
          : empWarnings.length >= 2
            ? 'Moderado (reincidência de advertências escritas)'
            : 'Normal';

      sections.push(
        `**Análise Individual — ${matchedEmployee.name}** (N.º MEC \`${matchedEmployee.mec || 'N/D'}\`)\n` +
          `- **Vínculo:** ${matchedEmployee.role || 'N/D'} · Departamento: **${matchedEmployee.dept || 'N/D'}** · Estado: **${matchedEmployee.status || 'Activo'}**\n` +
          `- **Admissão / Contrato:** ${matchedEmployee.admissionDate || 'N/D'} · ${matchedEmployee.contractType || 'N/D'}\n` +
          (matchedEmployee.baseSalaryAOA
            ? `- **Salário Base:** **${formatKz(matchedEmployee.baseSalaryAOA)}**\n`
            : '') +
          (isCessated
            ? `- **Cessação Registada:** ${matchedEmployee.cessatedAtIso ? matchedEmployee.cessatedAtIso.slice(0, 10) : 'Sim'} · **Motivo:** ${matchedEmployee.cessationReason || 'Registado no arquivo de cessados'}\n`
            : '') +
          `- **Histórico Disciplinar & Fechos:** **${empWarnings.length}** advertência(s), **${empProcesses.length}** processo(s) disciplinar(es) e **${empSettlements.length}** fecho(s) de contas.\n` +
          `- **Parecer Lógico:** ${riskLevel}.`
      );
      if (empProcesses[0]?.id && actions.length < 2) {
        actions.push({
          type: 'pd',
          target: empProcesses[0].id,
          label: `Abrir ${empProcesses[0].code || 'Processo'}`,
        });
      }
      if (actions.length < 2) {
        actions.push({ type: 'nav', target: 'base_dados', label: 'Dados dos Trabalhadores' });
      }
    } else if (asksCessated) {
      if (cessatedEmployeesList.length === 0) {
        sections.push(
          `**Trabalhadores Cessados**\nNeste momento não existem trabalhadores no arquivo de **Cessados** — todos os **${activeEmployeesList.length}** trabalhadores registados integram o quadro activo.`
        );
      } else {
        const listLines = cessatedEmployeesList
          .slice(0, 8)
          .map(
            (e) =>
              `- **${e.name}** (MEC ${e.mec || 'N/D'} · ${e.dept || 'N/D'}) — *Motivo:* ${
                e.cessationReason || 'Sem motivo detalhado'
              }${e.cessatedAtIso ? ` (${e.cessatedAtIso.slice(0, 10)})` : ''}`
          )
          .join('\n');
        sections.push(
          `**Arquivo de Trabalhadores Cessados (${cessatedEmployeesList.length})**\n` +
            `Estes colaboradores permanecem preservados fora das contagens activas e podem ser reactivados em *Dados dos Trabalhadores → Cessados*:\n${listLines}`
        );
      }
      if (actions.length < 2) {
        actions.push({ type: 'nav', target: 'base_dados', label: 'Ver Cessados' });
      }
    } else if (asksPayroll) {
      const salaried = activeEmployeesList
        .filter((e) => (e.baseSalaryAOA || 0) > 0)
        .sort((a, b) => (b.baseSalaryAOA || 0) - (a.baseSalaryAOA || 0));
      const totalPayroll = salaried.reduce((acc, e) => acc + (e.baseSalaryAOA || 0), 0);
      const avg = salaried.length > 0 ? totalPayroll / salaried.length : 0;
      const topEmp = salaried[0];
      const lowEmp = salaried[salaried.length - 1];
      sections.push(
        `**Indicadores Salariais do Quadro Activo**\n` +
          `- **Massa Salarial Base Mensal (${salaried.length} activos com salário):** **${formatKz(totalPayroll)}**\n` +
          `- **Salário Base Médio:** **${formatKz(avg)}**\n` +
          (topEmp
            ? `- **Remuneração Base Mais Alta:** **${topEmp.name}** (${topEmp.dept || 'N/D'}) com **${formatKz(topEmp.baseSalaryAOA || 0)}**\n`
            : '') +
          (lowEmp && salaried.length > 1
            ? `- **Remuneração Base Mais Baixa:** **${lowEmp.name}** (${lowEmp.dept || 'N/D'}) com **${formatKz(lowEmp.baseSalaryAOA || 0)}**`
            : '')
      );
      if (actions.length < 2) {
        actions.push({ type: 'nav', target: 'base_dados', label: 'Dados dos Trabalhadores' });
      }
    } else if (/(departamento|sector|setor|quantos trabalhadores|equipa|efectivo|lista de trabalhadores|quem trabalha)/.test(qNorm)) {
      const byDept: Record<string, number> = {};
      for (const e of activeEmployeesList) {
        const d = (e.dept || 'Sem Departamento').trim();
        byDept[d] = (byDept[d] || 0) + 1;
      }
      const topDepts = Object.entries(byDept)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([d, c]) => `- **${d}:** ${c} trabalhador(es)`)
        .join('\n');
      sections.push(
        `**Distribuição do Quadro Activo (${activeEmployeesList.length} activos${
          cessatedEmployeesList.length > 0 ? ` · ${cessatedEmployeesList.length} cessado(s) excluído(s)` : ''
        })**\n${topDepts || '- Sem departamentos registados.'}`
      );
      if (actions.length < 2) {
        actions.push({ type: 'nav', target: 'base_dados', label: 'Dados dos Trabalhadores' });
      }
    }
  }

  // 8. Settlements & Follow-Ups queries
  if (appContext && /(fecho de contas|acerto|compensacoes|indemnizacoes)/.test(qNorm) && !quantBlock) {
    sections.push(
      `**Fechos de Contas Registados (${settlements.length})**\n` +
        (settlements.length > 0
          ? settlements
              .slice(0, 5)
              .map(
                (s) =>
                  `- **${s.employeeName || 'Trabalhador'}** (${s.cessationDate || 'N/D'} · ${s.reason || 'Motivo N/D'}) — Total Bruto: **${formatKz(s.totalGrossKz || 0)}**`
              )
              .join('\n')
          : 'Ainda não existem simulações/fechos de contas gravados no arquivo. Pode iniciar uma simulação em *Fecho de Contas*.')
    );
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'fecho_contas', label: 'Abrir Fecho de Contas' });
    }
  }

  // 9. Workspace Operational Panorama / Alerts / Warnings / Follow-ups
  if (
    /(resumo|painel|status|estado|alerta|critico|follow|atraso|pendente|panorama|relatorio|summary|overdue|advertencia|processos ativos|processos em curso|tarefas|atribuicoes)/.test(
      qNorm
    ) &&
    appContext &&
    sections.length === 0
  ) {
    const activeList = processes.filter((p) => p.status !== 'Concluído' && p.status !== 'Arquivado');
    const pendingFu = followUps.filter((f) => f.status !== 'Concluído');

    sections.push(
      `**Panorama Executivo — ${appContext.company?.companyName || 'Lexylabora'}**\n` +
        `- **Quadro Activo:** ${activeEmployeesList.length} trabalhador(es)${
          cessatedEmployeesList.length > 0 ? ` (${cessatedEmployeesList.length} cessado(s) no arquivo)` : ''
        }\n` +
        `- **Processos Disciplinares:** ${activeList.length} em curso · ${sum?.completedProcesses ?? 0} concluído(s)\n` +
        `- **Advertências Escritas:** ${sum?.totalWarnings ?? 0} · **Follow-Ups pendentes:** ${pendingFu.length} · **Fechos de Contas:** ${sum?.savedSettlements ?? 0} · **Alertas críticos:** ${alerts.length}`
    );

    if (alerts.length > 0) {
      sections.push(
        `**Prioridades Imediatas (Risco de Prazo):**\n` +
          alerts
            .slice(0, 4)
            .map((a) => `- **${a.title}:** ${a.body}`)
            .join('\n')
      );
      if (alerts[0]?.processId && actions.length < 2) {
        actions.push({ type: 'pd', target: alerts[0].processId, label: 'Abrir processo prioritário' });
      }
    }
    if (pendingFu.length > 0 && actions.length < 2) {
      actions.push({ type: 'nav', target: 'atribuicoes', label: 'Atribuição & Follow-Up' });
    }
  }

  // 10. Search in Company's Uploaded Legislation Library
  if (legislationLibrary.length > 0 && qNorm.length >= 6) {
    const tokens = qNorm
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !/^(para|como|qual|quais|sobre|entre|essa|esse|este|esta|mais|pode|quero)$/.test(t));
    if (tokens.length > 0) {
      const scored = legislationLibrary
        .map((doc) => {
          const hay = normalizePt(`${doc.title || ''} ${doc.diplomaRef || ''} ${doc.excerpt || ''}`);
          const score = tokens.reduce((acc, tok) => (hay.includes(tok) ? acc + 1 : acc), 0);
          return { doc, score };
        })
        .filter((x) => x.score >= 2 || (tokens.length === 1 && x.score === 1))
        .sort((a, b) => b.score - a.score);

      if (scored.length > 0 && /(lei|decreto|diploma|regulamento|artigo|biblioteca|norma|politica)/.test(qNorm)) {
        sections.push(
          `**Diplomas Encontrados na Biblioteca Legislativa da Empresa:**\n` +
            scored
              .slice(0, 2)
              .map(
                ({ doc }) =>
                  `- **${doc.title || 'Diploma'}**${doc.diplomaRef ? ` (${doc.diplomaRef})` : ''}: ${(doc.excerpt || '').slice(0, 260)}...`
              )
              .join('\n')
        );
      }
    }
  }

  // 11. Deep Factual Case Analysis (Syllogistic Legal Inference via LGT Engine)
  const looksLikeCaseFacts =
    message.trim().length >= 42 &&
    /(falta|ausenc|desobed|recus|furto|fraude|desvio|embriag|alcool|epi|seguran|agress|insult|assedio|neglig|dano|viatura|enquadr|infrac|chegou atrasad|abandon|roub|falsific)/.test(
      qNorm
    );

  if (looksLikeCaseFacts) {
    const agentCfg = getActiveLexinaAgentConfig();
    const analysis = analyzeFactsForLgt({
      category: '',
      factsText: message,
      phaseOrKind: 'abertura',
      agentConfigOverride: agentCfg,
    });
    sections.push(
      `**Interpretação Factual e Enquadramento Lógico (LGT n.º 12/23 · Perfil: ${agentCfg.reasoningProfile})**\n\n` +
        `1. **Leitura e Subsunção Jurídica:** ${analysis.legalReasoningParagraph}\n\n` +
        `2. **Juízo de Proporcionalidade (Art. 93.º):** ${analysis.proportionalityParagraph}\n\n` +
        `3. **Passos Recomendados:** Registe a data exacta do conhecimento do facto, recolha prova documental/testemunhal e escolha entre Advertência Escrita ou abertura de Processo Disciplinar dentro dos **${deadlines?.prescriptionWorkingDays ?? 22} dias úteis**.`
    );
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'processos', label: 'Abrir Processo Disciplinar' });
    }
  } else if (
    !distinction &&
    !deadlineBlock &&
    /(lgt|12\/23|lei|despedimento|convocatoria|entrevista|sancao|medida|direito|ferias|justa causa|angola|labour law|droit)/.test(
      qNorm
    )
  ) {
    const presc = deadlines?.prescriptionWorkingDays ?? 22;
    const conv = deadlines?.convocationMinWorkingDays ?? 3;
    const dec = deadlines?.decisionMaxCalendarDays ?? 30;
    sections.push(
      `**Referência Jurídica — Lei Geral do Trabalho (LGT n.º 12/23)**\n` +
        `- **Caducidade de Instauração (Art. 91.º):** máximo de **${presc} dias úteis** a contar do conhecimento da infracção.\n` +
        `- **Convocatória e Nota de Culpa (Art. 88.º):** escrita, circunstanciada e entregue com antecedência mínima de **${conv} dias úteis**.\n` +
        `- **Entrevista e Defesa (Art. 89.º):** contraditório obrigatório (*audi alteram partem*), podendo o trabalhador fazer-se acompanhar; lavra-se **Acta**.\n` +
        `- **Decisão Final (Art. 90.º):** comunicação escrita em até **${dec} dias seguidos** após a entrevista.\n` +
        `- **Proporcionalidade (Art. 93.º):** adequação entre gravidade, culpa, prejuízo e cadastro do trabalhador.`
    );
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'processos', label: 'Processo Disciplinar' });
    }
  }

  // 12. Política e Processo de Gamificação & Estrelas de Mérito (Empresa / RH)
  if (
    /(gamific|estrela|merito|ranking|diamante|ouro|prata|bronze|acompanhamento|insignia|badge|pontuac|classificac)/.test(
      qNorm
    ) &&
    sections.length === 0
  ) {
    sections.push(
      `**Política e Processo Oficial de Gamificação & Estrelas (Lexylabora)**\n` +
        `- **Escala (0–100 pts → 1,0★ a 5,0★):** fórmula \`1 + (pontuação / 100) × 4\`, combinando **Conduta Disciplinar (até 65 pts)** + **Interacção no Portal (até 35 pts)**.\n` +
        `- **Pilar 1 — Conduta Disciplinar (base 65/65 com ficha limpa):** Advertências válidas deduzem **Leve (-6)**, **Moderada (-12)** e **Grave (-22)**; Processos Disciplinares em curso deduzem **-16** (**-22** com suspensão preventiva) e sancionados deduzem **Admoestação Verbal (-12)**, **Registada/Escrita (-20)**, **Redução Salarial/Suspensão (-28)** e **Despedimento (-42)**. Rascunhos, anulados, cancelados ou arquivados sem sanção/absolvição **nunca** penalizam.\n` +
        `- **Pilar 2 — Participação Positiva (até 35 pts):** activação do portal, Mural (reacções +2 máx. 6; comentários +3 máx. 9), Actividades (+4 máx. 8), Sugestões (+3 e +3 se implementada, máx. 8), Documentos Pessoais validados (+2,5 máx. 5) e confirmação de leitura de documentos recebidos (+2 máx. 5).\n` +
        `- **Tecto Disciplinar de Integridade:** impede que cliques no portal mascarem infracções (tecto de interacção: 35 ficha limpa; 24 leve; 20 moderada; 16 grave/processo activo; 10 despedimento/reincidência grave).\n` +
        `- **Níveis & Privacidade:** **Diamante (88–100)** e **Ouro (74–87)** exigem obrigatoriamente ficha limpa; **Prata (58–73)** bloqueado em infracção grave/processo activo; **Bronze (40–57)**; **Em Acompanhamento (0–39)**. O ranking corporativo mostra apenas classificações positivas e nunca expõe dados disciplinares a outros trabalhadores.`
    );
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'portal_trabalhador', label: 'Gamificação & Estrelas' });
    }
  }

  // 13. Portal do Trabalhador / Mural / Documentos / Menus guidance
  if (
    /(mural|vitrina|portal do trabalhador|trabalhador|solicitac|actividade|sugest|reclamac|tema sazonal)/.test(
      qNorm
    ) &&
    sections.length === 0
  ) {
    sections.push(
      `**Portal do Trabalhador & Mural Corporativo**\n` +
        `- **Mural da Empresa:** publique textos, fotografias, GIFs animados, vídeos (YouTube/Vimeo/MP4) e PDFs, definindo por publicação se permite **Likes/Dislikes** e **Comentários**.\n` +
        `- **Gamificação & Estrelas:** matriz automática de mérito (0–100 pts / 1,0★–5,0★) baseada em conduta disciplinar (65 pts) e participação no portal (35 pts).\n` +
        `- **Controlo do Chatbot Lexxina do Trabalhador:** em *Portal do Trabalhador → Config. Portal & Lexxina*, active ou desactive a Lexxina, escolha o motor (Gemini online ou Lexxina Offline), defina tópicos permitidos/bloqueados e insira regulamento interno.\n` +
        `- **Paleta & Tema Sazonal:** o Portal do Trabalhador adopta automaticamente a paleta de cores da empresa (incluindo mudança sazonal automática conforme a época do ano).`
    );
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'portal_trabalhador', label: 'Abrir Portal do Trabalhador' });
    }
  }

  if (
    /(declaracao|certificado|comunicado|circular|guia de ferias|contrato|promocao|transferencia|emissao de documentos)/.test(
      qNorm
    ) &&
    sections.length === 0
  ) {
    sections.push(
      `**Emissão de Documentos de RH (32 Modelos Oficiais)**\n` +
        `- Permite emitir declarações, certificados, contratos, guias de férias, comunicados e ordens de serviço com **entrada por voz**, tradução multilingue, exportação PDF A4/DOCX carimbado e assinado, e entrega directa no Portal do Trabalhador ou via e-mail.`
    );
    if (actions.length < 2) {
      actions.push({ type: 'nav', target: 'documentos', label: 'Emissão de Documentos' });
    }
  }

  if (webSnippets.length > 0) {
    sections.push(
      `**Referências Públicas Consultadas:**\n` +
        webSnippets
          .slice(0, 3)
          .map((s) => `- **${s.title}:** ${s.snippet}`)
          .join('\n')
    );
  }

  // 14. Natural Conversational Fallback when no specific rule fired
  if (sections.length === 0) {
    const compName = appContext?.company?.companyName || 'sua organização';
    sections.push(
      `Compreendi o seu pedido relativamente à **${compName}** (neste momento com **${activeEmployeesList.length}** trabalhadores activos${
        cessatedEmployeesList.length > 0 ? `, **${cessatedEmployeesList.length}** cessado(s)` : ''
      }, **${sum?.activeProcesses ?? 0}** processo(s) em curso e **${alerts.length}** alerta(s) activo(s)).\n\n` +
        `Para lhe dar uma resposta directa e rigorosa em modo **Lexxina Offline**, pode perguntar-me de forma natural sobre:\n` +
        `- **Pessoas & Salários:** indique o nome ou N.º MEC do trabalhador, peça os *trabalhadores cessados e motivos*, ou a *massa salarial / departamentos*;\n` +
        `- **Processos & Prazos:** indique o código do processo (ex.: \`PD-2026-001\`) ou uma data para eu verificar se já caducou pela **LGT n.º 12/23**;\n` +
        `- **Simulações & Comparações:** pergunte valores em Kwanzas (ex.: *"Calcule compensação para 350.000 Kz com 4 anos"*) ou peça a distinção entre medidas laborais;\n` +
        `- **Registo Directo:** peça *"Regista o trabalhador..."* ou *"Emite uma advertência para..."* para eu preparar o lançamento na app.`
    );
    actions.push({ type: 'nav', target: 'inicio', label: 'Painel Início' });
  }

  return {
    text: sections.join('\n\n'),
    actions: actions.slice(0, 2),
    sources,
  };
}

// ---------------------------------------------------------------------------
// 4. Worker Portal Native Cognitive Engine (Strictly Controlled by Company Config)
// ---------------------------------------------------------------------------

export interface WorkerNativeContext {
  companyName: string;
  workerName: string;
  workerMec: string;
  department: string;
  role: string;
  admissionDate: string;
  contractType: string;
  pendingRequestsCount: number;
  unreadDeliveriesCount: number;
  upcomingActivities: Array<{ title: string; dateIso: string; location: string; mandatory: boolean }>;
  recentMuralTitles: string[];
  recentVitrinaTitles: string[];
  gamification?: {
    stars: number;
    totalScore: number;
    disciplineScore: number;
    interactionScore: number;
    tier: string;
    badgesCount: number;
    statusNote: string;
  } | null;
}

export interface WorkerLexinaNavAction {
  tab:
    | 'mural'
    | 'vitrina'
    | 'gamificacao'
    | 'actividades'
    | 'solicitacoes'
    | 'feedback'
    | 'documentos'
    | 'definicoes';
  label: string;
}

export function checkWorkerBlockedTopics(
  message: string,
  blockedTopicsRaw: string
): string | null {
  const qNorm = normalizePt(message);
  const terms = blockedTopicsRaw
    .split(/[,;\n]+/)
    .map((t) => normalizePt(t))
    .filter((t) => t.length >= 3);

  for (const term of terms) {
    if (qNorm.includes(term)) {
      return term;
    }
  }
  return null;
}

export function runEnhancedWorkerLexinaNative(params: {
  message: string;
  workerContext: WorkerNativeContext;
  portalConfig: WorkerPortalConfig;
  history?: HistoryTurn[];
}): { text: string; actions: WorkerLexinaNavAction[] } {
  const { message, workerContext, portalConfig } = params;
  const qNorm = normalizePt(message);
  const allowed = new Set<WorkerLexinaTopicId>(portalConfig.lexinaAllowedTopics || []);
  const actions: WorkerLexinaNavAction[] = [];

  const firstName = (workerContext.workerName || '').split(/\s+/)[0] || 'Colaborador(a)';

  // 1. Blocked topics guardrail set by the company
  const blockedHit = checkWorkerBlockedTopics(message, portalConfig.lexinaBlockedTopics || '');
  if (blockedHit) {
    return {
      text:
        `Por definição da política interna da **${workerContext.companyName}**, não estou autorizada a tratar deste assunto no chat automático.\n\n` +
        `Para esclarecimentos formais sobre este tema, utilize o separador **Solicitações** ou **Sugestões & Reclamações** para falar directamente com os Recursos Humanos.`,
      actions: [
        { tab: 'solicitacoes', label: 'Abrir Solicitações' },
        { tab: 'feedback', label: 'Falar com o RH' },
      ],
    };
  }

  // Gratitude / Acknowledgement
  if (/^(obrigad|valeu|muito obrigad|thank|merci|gracias|perfeito|certo|entendido|ok)\b/.test(qNorm) && qNorm.length < 55) {
    return {
      text: `Com certeza, **${firstName}**! Sempre que precisar de orientação sobre o seu portal, pedidos ao RH ou direitos laborais, estou aqui para ajudar.`,
      actions: [],
    };
  }

  // 2. Greeting
  if (/^(ola|oi|bom dia|boa tarde|boa noite|hello|hi|hey|tudo bem|como estas)\b/.test(qNorm) && qNorm.length < 52) {
    const allowedLabels = (portalConfig.lexinaAllowedTopics || [])
      .map((t) => WORKER_LEXINA_TOPIC_LABELS[t])
      .join(', ');
    return {
      text:
        `Olá, **${firstName}**! Sou a **Lexxina** da **${workerContext.companyName}**.\n\n` +
        (portalConfig.lexinaAllowWorkerContext
          ? `Neste momento tem **${workerContext.pendingRequestsCount}** solicitação(ões) pendente(s), **${workerContext.unreadDeliveriesCount}** documento(s) oficial(is) por ler e **${workerContext.upcomingActivities.length}** actividade(s) agendada(s).\n\n`
          : '') +
        `Posso ajudar em: *${allowedLabels}*. Em que lhe posso ser útil hoje?`,
      actions: [
        { tab: 'mural', label: 'Ver Mural' },
        { tab: 'solicitacoes', label: 'Fazer Pedido ao RH' },
      ],
    };
  }

  const sections: string[] = [];

  // Personal Profile & Employment Status query
  if (/(meu perfil|minha ficha|meu contrato|minha admissao|meu departamento|minha funcao|meu mec|meus dados)/.test(qNorm) && portalConfig.lexinaAllowWorkerContext) {
    sections.push(
      `**Resumo da Sua Ficha de Colaborador**\n` +
        `- **Nome:** ${workerContext.workerName} (N.º MEC \`${workerContext.workerMec || 'N/D'}\`)\n` +
        `- **Função / Departamento:** ${workerContext.role || 'N/D'} · ${workerContext.department || 'N/D'}\n` +
        `- **Admissão / Contrato:** ${workerContext.admissionDate || 'N/D'} · ${workerContext.contractType || 'N/D'}\n` +
        `- **Estado actual no Portal:** ${workerContext.pendingRequestsCount} solicitação(ões) pendente(s) · ${workerContext.unreadDeliveriesCount} documento(s) por ler.`
    );
    actions.push({ tab: 'definicoes', label: 'Minhas Definições' });
  }

  // 3. Distinction / Comparison questions (if LGT or ferias topics allowed)
  if (allowed.has('direitos_lgt') || allowed.has('ferias_faltas')) {
    const distinction = detectConceptDistinction(qNorm);
    if (distinction) {
      sections.push(renderDistinctionBlock(distinction));
    }
  }

  // 4. Quantitative calculation (if direitos_lgt or ferias_faltas allowed)
  if (allowed.has('direitos_lgt') || allowed.has('ferias_faltas')) {
    const quant = tryQuantitativeSettlementReasoning(message, qNorm);
    if (quant) {
      sections.push(quant);
    }
  }

  // 5. Recibos, Declarações, Guia de Férias & Solicitações
  if (
    /(recibo|declaracao|certificado|guia de ferias|pedir|solicitar|solicitacao|transferencia|vencimento|banco|visto|documento oficial|advertencia)/.test(
      qNorm
    )
  ) {
    if (!allowed.has('recibos_declaracoes') && !allowed.has('portal_ajuda')) {
      sections.push(
        `A consulta detalhada sobre solicitações e documentos está reservada ao atendimento directo do RH. Pode abrir o separador **Solicitações** no menu vertical para submeter o seu pedido.`
      );
    } else {
      sections.push(
        `**Como Solicitar Recibos, Declarações, Transferência ou Guia de Férias**\n` +
          `1. Aceda ao menu vertical **Solicitações** e clique em **Nova Solicitação**.\n` +
          `2. Escolha o tipo exacto (Recibo de Vencimento, Declaração de Trabalho, Rendimentos, Bancária, Visto, Guia de Férias, Pedido de Transferência ou Justificação de Falta) e indique o período ou motivo.\n` +
          `3. Assim que o RH emitir o documento, este ficará disponível em **Vitrina & Documentos** para leitura e download em PDF A4 autenticado.`
      );
      actions.push({ tab: 'solicitacoes', label: 'Abrir Solicitações' });
      actions.push({ tab: 'vitrina', label: 'Ver Meus Documentos' });
    }
  }

  // 6. Política e Processo de Gamificação & Estrelas de Mérito
  if (
    /(gamific|estrela|merito|ranking|diamante|ouro|prata|bronze|acompanhamento|insignia|badge|pontuac|classificac)/.test(
      qNorm
    )
  ) {
    if (allowed.has('gamificacao_merito') || allowed.has('portal_ajuda') || allowed.size === 0) {
      const g = portalConfig.lexinaAllowWorkerContext ? workerContext.gamification : null;
      sections.push(
        `**Política e Processo de Gamificação, Estrelas & Mérito**\n` +
          (g
            ? `- **A sua classificação actual:** **${g.stars.toFixed(1).replace('.', ',')}★** (**${g.totalScore}/100 pts** · Nível **${g.tier}**) — Conduta: **${g.disciplineScore}/65** · Participação: **${g.interactionScore}/35** · **${g.badgesCount}** insígnia(s).\n`
            : '') +
          `- **Como funciona (0–100 pts → 1,0★ a 5,0★):** combina **Conduta Disciplinar (até 65 pts)** com **Participação Positiva no Portal (até 35 pts)**.\n` +
          `- **Como ganhar pontos no Portal:** activar a conta, reagir (+2, máx. 6) e comentar (+3, máx. 9) no Mural, confirmar presença em Actividades (+4, máx. 8), submeter sugestões (+3; +3 se implementada, máx. 8), validar documentos pessoais (+2,5, máx. 5) e confirmar atempadamente a leitura de documentos recebidos (+2, máx. 5).\n` +
          `- **Impacto disciplinar:** advertências válidas (Leve -6, Moderada -12, Grave -22) ou processos disciplinares activos/sancionados reduzem a pontuação e limitam o tecto de participação. Processos arquivados sem sanção ou anulados nunca penalizam.\n` +
          `- **Níveis & Privacidade:** **Diamante (88–100)** e **Ouro (74–87)** exigem ficha limpa; **Prata (58–73)**; **Bronze (40–57)**; **Em Acompanhamento (0–39)**. O ranking nunca expõe dados disciplinares privados a outros colegas.`
      );
      if (actions.length < 2) actions.push({ tab: 'gamificacao', label: 'Ver Minhas Estrelas' });
    }
  }

  // 7. Actividades & Mural
  if (/(mural|actividade|atividade|evento|formacao|calendario|confirmar presenca|rsvp|like|comentar|novidade)/.test(qNorm)) {
    if (allowed.has('actividades_mural') || allowed.has('portal_ajuda')) {
      const nextActs = workerContext.upcomingActivities.slice(0, 3);
      sections.push(
        `**Mural Corporativo & Agenda de Actividades**\n` +
          `- No **Mural da Empresa** acompanha textos, fotografias, GIFs e vídeos publicados pela direcção e pode reagir (quando activado pela empresa) ou comentar.\n` +
          `- No menu **Actividades** pode alternar entre vista de **Calendário** ou **Lista** e confirmar a sua presença (RSVP).\n` +
          (portalConfig.lexinaAllowWorkerContext && nextActs.length > 0
            ? `- **Próximas actividades agendadas:**\n` +
              nextActs
                .map((a) => `  - **${a.title}** (${a.dateIso}${a.location ? ` · ${a.location}` : ''})${a.mandatory ? ' · *Obrigatória*' : ''}`)
                .join('\n')
            : '')
      );
      if (actions.length < 2) actions.push({ tab: 'mural', label: 'Abrir Mural' });
      if (actions.length < 2) actions.push({ tab: 'actividades', label: 'Ver Actividades' });
    }
  }

  // 8. Férias, Faltas & Direitos LGT 12/23
  if (
    /(ferias|falta|atestado|doenca|licenca|maternidade|paternidade|direito|dever|lgt|12\/23|horario|extraordinario|rescisao|demissao|aviso previo)/.test(
      qNorm
    ) &&
    sections.length === 0
  ) {
    if (allowed.has('ferias_faltas') || allowed.has('direitos_lgt')) {
      sections.push(
        `**Orientação Laboral (LGT n.º 12/23 — Angola)**\n` +
          `- **Férias anuais:** 22 dias úteis por cada ano de serviço efectivo, acrescidos de subsídio de férias (mínimo legal 50% do salário base).\n` +
          `- **Justificação de faltas:** comunique ao superior/RH com a maior brevidade possível e carregue o comprovativo (atestado médico ou justificativo) no menu **Documentos Pessoais** ou submeta em **Solicitações**.\n` +
          `- **Deveres e Direitos:** o trabalhador tem direito a remuneração pontual, segurança no trabalho, formação e defesa prévia em qualquer procedimento disciplinar (Art. 89.º LGT).`
      );
      if (actions.length < 2) actions.push({ tab: 'documentos', label: 'Carregar Justificativo' });
    } else {
      sections.push(
        `A empresa configurou este assistente para não prestar enquadramento jurídico geral. Por favor consulte os Recursos Humanos directamente.`
      );
    }
  }

  // 9. Personal Documents / Profile Settings / Feedback
  if (/(bi|nif|inss|iban|morada|telefone|senha|password|dados pessoais|carregar|upload|sugestao|reclamacao|anonim)/.test(qNorm)) {
    sections.push(
      `**Gestão dos Seus Dados, Documentos e Sugestões**\n` +
        `- **Documentos Pessoais:** carregue BI, NIF, INSS, IBAN, certificados ou atestados médicos (PDF/imagem) para validação e arquivo directo do RH na sua ficha.\n` +
        `- **Definições:** actualize telefone, morada, estado civil ou contacto de emergência (sujeito a aprovação do RH) e altere a sua senha de acesso.\n` +
        `- **Sugestões & Reclamações:** envie melhorias, elogios ou reclamações (inclusive em **modo anónimo**).`
    );
    if (/(sugestao|reclamacao|anonim)/.test(qNorm)) {
      actions.push({ tab: 'feedback', label: 'Sugestões & Reclamações' });
    } else if (/(senha|password|morada|telefone|dados pessoais)/.test(qNorm)) {
      actions.push({ tab: 'definicoes', label: 'Minhas Definições' });
    } else {
      actions.push({ tab: 'documentos', label: 'Documentos Pessoais' });
    }
  }

  // 10. Company internal policies / custom instructions
  if (
    portalConfig.lexinaCustomInstructions.trim() &&
    allowed.has('politicas_internas') &&
    (/(politica|regulamento|regra|interno|empresa|beneficio|horario|farda|norma)/.test(qNorm) ||
      sections.length === 0)
  ) {
    sections.push(
      `**Directrizes Internas da ${workerContext.companyName}:**\n${portalConfig.lexinaCustomInstructions.trim()}`
    );
  }

  if (sections.length === 0) {
    sections.push(
      `Sou a **Lexxina** do Portal do Trabalhador da **${workerContext.companyName}**.\n\n` +
        `Posso esclarecer:\n` +
        `- Como pedir **recibos, declarações, transferência ou guia de férias** ao RH;\n` +
        `- Dúvidas sobre **férias, faltas, direitos e deveres (LGT n.º 12/23)** e diferenças entre conceitos laborais;\n` +
        `- Resumo dos seus **dados e estado de pedidos**, **Actividades**, **Mural**, **Documentos Pessoais** ou **Sugestões/Reclamações**.`
    );
    actions.push({ tab: 'mural', label: 'Mural da Empresa' });
    actions.push({ tab: 'solicitacoes', label: 'Solicitações' });
  }

  return {
    text: sections.join('\n\n'),
    actions: actions.slice(0, 2),
  };
}

