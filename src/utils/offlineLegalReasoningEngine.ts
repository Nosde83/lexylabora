import type { LegalFactAnalysis } from './lgtLegalEngine';
import {
  polishNaturalLegalProse,
  stripStandaloneDefenseOutcomes,
  synthesizeDefenseDeclarationPt,
} from './offlineCognitiveSynthesizer';

/**
 * Deterministic Semantic Legal Reasoning, Concrete Causal Subsumption & Evidentiary Valuation Engine.
 *
 * Strictly grounds every logical step, evidentiary assessment, and question in the user's real inputs
 * (facts, interview declarations, employee profile, and verified Lei n.º 12/23 LGT norms) without
 * fabricating dates, witnesses, documents, or events not present in the case record.
 */

export type CulpabilityDegree = 'dolo_directo' | 'culpa_grave' | 'negligencia' | 'a_apurar';

export type DefensePosture =
  | 'ausente'
  | 'confissao_total'
  | 'confissao_com_atenuante'
  | 'justificacao_forca_maior'
  | 'negacao_contestacao'
  | 'esclarecimento_neutro';

export interface GroundedSemanticCase {
  // Grounded entities extracted strictly from source text
  timeMarkers: string[];
  evidenceAnchors: string[];
  actorsMentioned: string[];
  locationsOrSystems: string[];
  goodsOrItemsMentioned: string[];
  // Analytical classifications
  culpability: CulpabilityDegree;
  culpabilityLabelPt: string;
  impactNarrativePt: string;
  mitigatingSignals: string[];
  aggravatingSignals: string[];
  // Structured transformation of raw facts
  fluentFactsNarrativePt: string;
  numberedArticlesOfCharge: string[];
  synthesizedFactLeadPt: string;
  // Defence interpretation (strictly from interviewNotes + extraInput)
  defensePosture: DefensePosture;
  defenseSummaryPt: string;
  defenseDeclarationProsePt: string;
  defenseCriticalAnalysisPt: string;
  defensePoints: string[];
  defenseEvidenceOffered: boolean;
  // Deep logical subsumption, just-cause test & evidentiary valuation
  syllogismPt: string;
  justCauseFoundationPt: string;
  correctiveExpectationPt: string;
  investigativeScopeItems: string[];
  contextAwareQuestions: string[];
  probatoryEvaluationPt: string;
  actaEvidenceNotePt: string;
  proportionalityMatrixBulletsPt: string[];
}

function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function cleanSentence(s: string): string {
  let out = (s || '').replace(/\s+/g, ' ').trim();
  if (!out) return '';
  out = out.replace(/^[-•*\d.)]+\s*/, '').trim();
  if (!out) return '';
  out = out.charAt(0).toUpperCase() + out.slice(1);
  if (!/[.!?]$/.test(out)) {
    out += '.';
  }
  return out;
}

function splitIntoGroundedClauses(rawText: string): string[] {
  const clean = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const rawLines = clean
    .split(/\n+/)
    .map((l) => l.replace(/^\s*[-•*\d.)]+\s*/, '').trim())
    .filter((l) => l.length >= 6);

  const clauses: string[] = [];
  for (const line of rawLines) {
    if (line.length > 190) {
      const parts = line
        .split(/(?<=[.!?])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ0-9])/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 10);
      if (parts.length > 1) {
        clauses.push(...parts.map(cleanSentence));
        continue;
      }
    }
    clauses.push(cleanSentence(line));
  }
  return clauses.filter(Boolean).slice(0, 12);
}

function extractMatchingLabels(
  normText: string,
  catalog: Array<{ pattern: RegExp; label: string }>
): string[] {
  const found: string[] = [];
  for (const item of catalog) {
    if (item.pattern.test(normText) && !found.includes(item.label)) {
      found.push(item.label);
    }
  }
  return found;
}

const EVIDENCE_CATALOG: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(biometric|cartao de ponto|folha de presenca|registo de entradas)/, label: 'registo biométrico / controlo de assiduidade' },
  { pattern: /(cctv|camara|videovigilancia|filmagem|gravacao)/, label: 'registos de videovigilância (CCTV)' },
  { pattern: /(email|e-mail|correio electronico|mensagem|whatsapp|comunicacao escrita)/, label: 'comunicações escritas ou electrónicas' },
  { pattern: /(auto de ocorrencia|participacao|relatorio interno|relatorio tecnico|auditoria)/, label: 'relatório técnico / auto de ocorrência interno' },
  { pattern: /(factura|fatura|recibo|guia de remessa|inventario|stock|extracto|extrato|comprovativo)/, label: 'documentação contabilística, de facturação ou de inventário' },
  { pattern: /(atestado|declaracao medica|justificativo|receita)/, label: 'comprovativo ou documento justificativo' },
  { pattern: /(bafometro|teste de alcool|alcoolemia|exame)/, label: 'teste ou registo de verificação de alcoolémia' },
  { pattern: /(testemunha|presenciaram|presenciou|perante colegas|na presenca)/, label: 'depoimentos de testemunhas presenciais referidas nos factos' },
];

const ACTORS_CATALOG: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(chefia|superior hierarquico|chefe|director|diretor|gerente|supervisor|encarregado)/, label: 'chefia directa / superior hierárquico' },
  { pattern: /(colega|colegas|equipa|trabalhadores)/, label: 'colegas de trabalho' },
  { pattern: /(cliente|clientes|utente|utentes|consumidor|publico)/, label: 'cliente / entidade terceira' },
  { pattern: /(fornecedor|parceiro|terceiro)/, label: 'fornecedores ou terceiros' },
  { pattern: /(recursos humanos|\brh\b|administracao|direccao|direcao)/, label: 'Direcção / Recursos Humanos' },
  { pattern: /(seguranca|vigilante|portaria)/, label: 'serviço de segurança / portaria' },
];

const LOCATIONS_SYSTEMS_CATALOG: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(armazem|deposito|logistica)/, label: 'área de armazém / logística' },
  { pattern: /(viatura|veiculo|camiao|carro|frota|transporte)/, label: 'viatura / frota da empresa' },
  { pattern: /(tesouraria|balcao|loja|ponto de venda|caixa registradora|fecho de caixa)/, label: 'posto de atendimento / tesouraria' },
  { pattern: /(escritorio|gabinete|sede|departamento)/, label: 'instalações administrativas' },
  { pattern: /(obra|estaleiro|fabrica|oficina|linha de producao|maquina)/, label: 'área operacional / técnica' },
  { pattern: /(sistema|computador|servidor|base de dados|software|rede|erp)/, label: 'sistemas informáticos da organização' },
];

function extractConcreteGoodsOrItems(factsText: string): string[] {
  const found: string[] = [];
  const patterns: RegExp[] = [
    /\b(?:um|uma|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove|dez|\d{1,4})\s+(?:caixas?|pacotes?|unidades?|volumes?|paletes?|sacos?|litros?)(?:\s+de\s+[a-zà-ÿ0-9]+(?:\s+[a-zà-ÿ0-9]+)?)?/gi,
    /\bmarca\s+de\s+[a-zà-ÿ]+\s+[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][a-zà-ÿ0-9]+/g,
    /\bb[óô]nus(?:\s+promociona(?:l|is))?/gi,
  ];
  for (const pat of patterns) {
    const matches = factsText.match(pat) || [];
    for (const m of matches) {
      const clean = m.replace(/\s+/g, ' ').trim();
      if (clean && !found.some((x) => normalize(x) === normalize(clean))) {
        found.push(clean);
      }
    }
  }
  return found.slice(0, 5);
}

function classifyCulpability(normFactsOnly: string, severity?: string): {
  degree: CulpabilityDegree;
  label: string;
} {
  if (
    /(intencional|deliberad|propositad|recusou[\s-]+se|recusou expressamente|falsific|adulter|apropri|desviou|reteve|em seu proprio nome|nome proprio|beneficio proprio|beneficio pessoal|revendeu|furtou|roubou|agrediu|ameacou|insultou|sabot|vazou|divulgou sigilo|suborn|corrup)/.test(
      normFactsOnly
    )
  ) {
    return {
      degree: 'dolo_directo',
      label: 'Actuação voluntária, consciente e intencional (dolo directo)',
    };
  }
  if (
    /(embriag|alcool|sem epi|recusou usar|abandono|abandonou|reincid|reiterad|ja advertid|grave prejuizo|risco grave|negligencia grave)/.test(
      normFactsOnly
    ) ||
    severity === 'Grave'
  ) {
    return {
      degree: 'culpa_grave',
      label: 'Culpa grave por violação manifesta de dever essencial de diligência e disciplina',
    };
  }
  if (
    /(negligen|descuido|omitiu|esqueceu|nao verificou|erro|falha|atraso|ausentou|falta)/.test(
      normFactsOnly
    )
  ) {
    return {
      degree: 'negligencia',
      label: 'Incumprimento culposo por negligência ou omissão da diligência exigível à função',
    };
  }
  return {
    degree: 'a_apurar',
    label: 'Grau de culpa aferido em função da natureza dos factos e da prova recolhida',
  };
}

function analyzeDefensePosture(params: {
  workerPresent?: boolean;
  interviewNotes?: string;
  extraInput?: string;
  empName: string;
}): {
  posture: DefensePosture;
  summaryPt: string;
  points: string[];
  evidenceOffered: boolean;
} {
  if (params.workerPresent === false) {
    return {
      posture: 'ausente',
      summaryPt: `Regularmente convocado(a), o(a) trabalhador(a) **${params.empName}** não compareceu à entrevista disciplinar nem apresentou justificação tempestiva, prescindindo do exercício presencial do contraditório apesar das garantias asseguradas pelo Artigo 90.º da LGT.`,
      points: [],
      evidenceOffered: false,
    };
  }

  const combined = [params.interviewNotes, params.extraInput]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join('\n');

  if (!combined) {
    return {
      posture: 'esclarecimento_neutro',
      summaryPt: `Em sede de entrevista disciplinar, foi garantida plena oportunidade ao(à) trabalhador(a) **${params.empName}** para se pronunciar sobre cada facto constante da convocatória e apresentar meios de defesa.`,
      points: [],
      evidenceOffered: false,
    };
  }

  const normDef = normalize(combined);
  const points = splitIntoGroundedClauses(combined).slice(0, 6);
  const evidenceOffered =
    /(entregou|juntou|apresentou|anexou|atestado|documento|comprovativo|testemunha|recibo|declaracao)/.test(
      normDef
    );

  const admitted =
    /(confess|admiti|reconhece|confirmou|assumiu|aceitou que|pediu desculpa|arrepend)/.test(
      normDef
    );
  const denied =
    /(negou|contesta|rejeita|nao reconhece|nao praticou|nao esteve|nao concorda|alega falsidade|refut)/.test(
      normDef
    );
  const forceMajeure =
    /(doenca|hospital|medico|familiar|falecimento|acidente|transporte|avaria|forca maior|emergencia|falha tecnica)/.test(
      normDef
    );

  if (admitted && (forceMajeure || /(mas|contudo|porem|justific|explicou que)/.test(normDef))) {
    return {
      posture: 'confissao_com_atenuante',
      summaryPt: `Na entrevista disciplinar, o(a) trabalhador(a) **${params.empName}** confirmou a materialidade essencial dos factos imputados, invocando circunstâncias explicativas ou atenuantes que mereceram registo e apreciação crítica.`,
      points,
      evidenceOffered,
    };
  }

  if (admitted) {
    return {
      posture: 'confissao_total',
      summaryPt: `Na entrevista disciplinar, o(a) trabalhador(a) **${params.empName}** confirmou expressamente os factos imputados sem apresentar contestação à acusação, circunstância que consolida a materialidade da ocorrência e releva na ponderação da postura processual.`,
      points,
      evidenceOffered,
    };
  }

  if (denied) {
    return {
      posture: 'negacao_contestacao',
      summaryPt: `O(A) trabalhador(a) **${params.empName}** contestou os factos imputados em entrevista disciplinar, apresentando versão contraditória${
        evidenceOffered
          ? ' acompanhada de elementos probatórios sujeitos a confronto nos autos'
          : ', sem juntar contraprova documental que infirme os elementos reunidos pela instrução'
      }.`,
      points,
      evidenceOffered,
    };
  }

  if (forceMajeure) {
    return {
      posture: 'justificacao_forca_maior',
      summaryPt: `Na sua defesa, o(a) trabalhador(a) **${params.empName}** invocou motivos pessoais, médicos ou impedimento de força maior${
        evidenceOffered
          ? ', tendo referido ou junto comprovativos sujeitos a verificação formal'
          : ', sem apresentação de documento justificativo formal nos autos'
      }.`,
      points,
      evidenceOffered,
    };
  }

  return {
    posture: 'esclarecimento_neutro',
    summaryPt: `O(A) trabalhador(a) **${params.empName}** exerceu o direito de audição e prestou os esclarecimentos registados em acta, os quais foram confrontados com os demais elementos do processo.`,
    points,
    evidenceOffered,
  };
}

function buildCorrectiveExpectation(categoryOrQualification: string): string {
  const n = normalize(categoryOrQualification);
  if (/probidade|fraude|sigilo|lealdade|furto|desvio|abuso de confianca|corrup|concorrencia/.test(n)) {
    return 'observância estrita dos deveres de lealdade, boa-fé, probidade e transparência comercial, abstendo-se de qualquer aproveitamento pessoal de bens, campanhas ou relações comerciais da entidade empregadora';
  }
  if (/falta|assiduid|pontualid|atraso|abandono/.test(n)) {
    return 'cumprimento rigoroso do horário de trabalho, permanência efectiva no posto durante todo o período de serviço e comunicação prévia com justificação documental tempestiva de eventuais ausências';
  }
  if (/desobed|insubord|ordem|hierarq/.test(n)) {
    return 'cumprimento imediato e leal das ordens, orientações operacionais e instruções legítimas emanadas da chefia directa e da Direcção';
  }
  if (/seguranca|shst|epi|alcool|embriag|higiene/.test(n)) {
    return 'observância absoluta das normas de Segurança, Higiene e Saúde no Trabalho, utilização obrigatória dos EPI e apresentação ao serviço em plenas condições físicas e profissionais';
  }
  if (/urbanidade|respeito|agress|ofensa|assedio/.test(n)) {
    return 'adopção de postura cívica, respeitosa e íntegra perante superiores, colegas, clientes e terceiros, preservando a dignidade no local de trabalho';
  }
  if (/neglig|zelo|avaria|equipamento|dano/.test(n)) {
    return 'execução diligente e tecnicamente zelosa das tarefas atribuídas e conservação responsável dos bens e equipamentos confiados pela empresa';
  }
  return 'cumprimento rigoroso dos deveres laborais previstos no contrato de trabalho, no Regulamento Interno e na Legislação Laboral Vigente';
}

/**
 * Builds deep, concrete causal & normative legal reasoning specific to the actual facts of the case
 * (eliminating generic fill-in-the-blank syllogisms).
 */
function buildConcreteLogicalReasoningPt(params: {
  companyName: string;
  empName: string;
  empRole: string;
  empDept: string;
  legalAnalysis: LegalFactAnalysis;
  culpabilityLabelPt: string;
  evidenceAnchors: string[];
  goodsOrItemsMentioned: string[];
  impactNarrativePt: string;
}): string {
  const {
    companyName,
    empName,
    empRole,
    empDept,
    legalAnalysis,
    culpabilityLabelPt,
    evidenceAnchors,
    goodsOrItemsMentioned,
    impactNarrativePt,
  } = params;
  const ind = legalAnalysis.extractedIndicators;
  const ruleId = legalAnalysis.primaryRuleId;

  const articleList = legalAnalysis.substantiveArticles
    .slice(0, 3)
    .map((a) => `**${a.article}**`);
  const primaryArticlesStr =
    articleList.length <= 1
      ? articleList[0] || ''
      : `${articleList.slice(0, -1).join(', ')} e ${articleList[articleList.length - 1]}`;

  // Step 1: Concrete behavioral deviation & causal link (case-specific!)
  let causalAnalysis = '';
  if (ind.involvesCommercialBenefitDiversion) {
    const itemsRef =
      goodsOrItemsMentioned.length > 0
        ? ` (${goodsOrItemsMentioned.slice(0, 3).join(', ')})`
        : '';
    causalAnalysis = `Da reconstituição lógica dos factos resulta um desvio claro entre o comportamento exigível a um trabalhador vinculado à **${companyName}** e a conduta efectivamente adoptada por **${empName}**. Ao interpor-se numa operação comercial destinada a uma cliente da empresa — adquirindo a mercadoria em nome próprio${itemsRef} para posterior revenda e retenção da vantagem promocional em benefício pessoal —, o trabalhador desviou a finalidade económica de uma campanha institucional e apropriou-se indevidamente de um benefício que não lhe pertencia.`;
    if (ind.occurredDuringVacation) {
      causalAnalysis += ` O facto de a conduta ter sido praticada durante o gozo de férias não afasta a ilicitude disciplinar: durante as férias mantém-se plenamente vigente o vínculo jurídico-laboral e subsistem intactos os deveres de boa-fé, lealdade e probidade consagrados no **Artigo 84.º da LGT**, sendo precisamente o acesso privilegiado ao circuito comercial e às condições promocionais da empresa que tornou possível a operação.`;
    }
  } else if (ruleId === 'probidade_deslealdade_abuso_confianca' || ruleId === 'corrupcao_suborno' || ruleId === 'conflito_interesses_concorrencia') {
    causalAnalysis = `O vínculo laboral assenta numa relação de fidúcia e boa-fé recíproca que obriga o trabalhador a proteger os interesses patrimoniais e comerciais da **${companyName}**. A conduta atribuída a **${empName}** contraria frontalmente essa exigência, colocando um interesse pessoal ou de terceiros acima dos deveres funcionais inerentes ao cargo de **${empRole}** (${empDept}) e quebrando a confiança indispensável à execução normal do contrato.`;
  } else if (ruleId === 'faltas_assiduidade' || ruleId === 'abandono_posto_horario') {
    const daysRef = ind.absenceDays.length > 0 ? ` (${ind.absenceDays.join(', ')})` : '';
    causalAnalysis = `A prestação regular e pontual do trabalho constitui a obrigação nuclear do trabalhador, da qual depende a continuidade operacional da **${companyName}**. A ausência ou incumprimento do horário verificado${daysRef}, sem autorização nem justificação legal tempestiva, traduz incumprimento directo do dever de assiduidade e perturba a organização do serviço no departamento de **${empDept}**.`;
  } else if (ruleId === 'desobediencia_insubordinacao') {
    causalAnalysis = `O contrato de trabalho pressupõe subordinação jurídica perante as orientações legítimas emitidas pela entidade empregadora e seus representantes. Ao recusar ou omitir o cumprimento de instrução de serviço válida sem fundamento legal justificativo, **${empName}** pôs em causa a autoridade hierárquica e a coordenação operacional do departamento de **${empDept}**.`;
  } else if (ruleId === 'seguranca_alcool_higiene') {
    causalAnalysis = `A observância estrita das regras de Segurança, Higiene e Saúde no Trabalho visa prevenir danos irreparáveis à vida, à integridade física e às instalações da empresa. A conduta verificada expôs pessoas e meios operacionais a risco evitável, em desrespeito directo aos protocolos obrigatórios aplicáveis à função de **${empRole}**.`;
  } else if (ruleId === 'assedio_sexual' || ruleId === 'urbanidade_agressao_ofensa') {
    causalAnalysis = `A disciplina laboral exige respeito incondicional pela integridade física, honra e dignidade de todos os membros da comunidade de trabalho. O comportamento imputado ultrapassa os limites da convivência profissional aceitável, lesando bens pessoais protegidos e comprometendo a tranquilidade no local de trabalho.`;
  } else {
    causalAnalysis = `Confrontando as obrigações próprias da função de **${empRole}** (${empDept}) com os acontecimentos apurados, verifica-se um afastamento objectivo face ao padrão de diligência, zelo e disciplina exigido pela **${companyName}**.`;
  }

  // Step 2: Precise legal subsumption linking facts -> exact verified articles
  const evidenceLink =
    evidenceAnchors.length > 0
      ? `, em consonância com os elementos referidos nos autos (${evidenceAnchors.join('; ')})`
      : '';

  const subsumptionParagraph = `No plano estritamente jurídico, a conduta assim caracterizada${evidenceLink} preenche o tipo disciplinar de **${legalAnalysis.infractionQualification}**, subsumindo-se directamente em ${primaryArticlesStr}. ${impactNarrativePt}`;

  // Step 3: Culpability & institutional consequence
  const culpabilityParagraph = `Quanto ao elemento subjectivo, os factos revelam **${culpabilityLabelPt.toLowerCase()}** (${ind.severityAssessment}), sendo plenamente exigível a **${empName}**, atendendo ao cargo de **${empRole}**, comportamento distinto e conforme à legalidade laboral e às normas internas da organização.`;

  return [causalAnalysis, subsumptionParagraph, culpabilityParagraph].join('\n\n');
}

/**
 * Builds a structured, juristically honest Evidentiary Valuation (Valoração da Prova)
 * distinguishing confession, documentary/technical anchors, burden of proof, and corroboration cautions.
 */
function buildStructuredProbatoryEvaluationPt(params: {
  empName: string;
  legalAnalysis: LegalFactAnalysis;
  evidenceAnchors: string[];
  actorsMentioned: string[];
  defensePosture: DefensePosture;
  defenseEvidenceOffered: boolean;
}): {
  probatoryEvaluationPt: string;
  actaEvidenceNotePt: string;
} {
  const {
    empName,
    legalAnalysis,
    evidenceAnchors,
    actorsMentioned,
    defensePosture,
    defenseEvidenceOffered,
  } = params;
  const ind = legalAnalysis.extractedIndicators;

  // 1. Inventory of actual elements present in the record (zero fabrication)
  const hasExplicitDocs = evidenceAnchors.length > 0;
  const inventoryPart = hasExplicitDocs
    ? `A instrução assenta na participação disciplinar e nos elementos instrutórios expressamente referenciados nos autos — designadamente ${evidenceAnchors.join(', ')} —, que conferem suporte objectivo ao relato factual.`
    : `A base instrutória actualmente constante dos autos compõe-se da participação interna que deu origem ao processo e das declarações produzidas em sede de entrevista disciplinar (Artigo 90.º da LGT).`;

  // 2. Weighting of the worker's defense posture & burden of proof
  let postureWeighting = '';
  let corroborationCaution = '';

  if (defensePosture === 'confissao_total') {
    postureWeighting = `Em audiência, o(a) trabalhador(a) **${empName}** confirmou expressamente a veracidade dos factos imputados sem apresentar contestação nem contraprova. A confissão livre, espontânea e registada em acta reveste elevado valor probatório quanto à materialidade e autoria da infracção, eliminando controvérsia factual sobre a ocorrência do ilícito.`;
    if (!hasExplicitDocs) {
      if (ind.involvesCommercialBenefitDiversion) {
        corroborationCaution = `**Cautela Probatória (Salvaguarda Processual):** Embora a confissão em acta sustente a convicção decisória, recomenda-se, para reforço integral do processo perante eventual fiscalização ou apreciação judicial, manter anexos aos autos o comprovativo/factura da compra efectuada em nome próprio, os termos da campanha promocional vigente à data e, sendo viável, confirmação escrita relativa à transacção com a cliente.`;
      } else {
        corroborationCaution = `**Cautela Probatória (Salvaguarda Processual):** Apesar de a confissão registada em acta demonstrar a materialidade dos factos, recomenda-se assegurar o arquivo anexo de quaisquer registos internos, documentos ou declarações complementares que corroborem a ocorrência, reforçando a solidez do processo em sede de eventual impugnação (Artigo 96.º da LGT).`;
      }
    }
  } else if (defensePosture === 'confissao_com_atenuante') {
    postureWeighting = `Em entrevista, **${empName}** reconheceu o núcleo factual imputado, invocando contudo circunstâncias explicativas ou atenuantes. Enquanto os factos principais ficam demonstrados pelo próprio reconhecimento do arguido, recai sobre este a demonstração objectiva das causas de justificação ou atenuação invocadas${
      defenseEvidenceOffered
        ? ', tendo sido juntos ou indicados elementos que devem ser valorados na graduação da medida'
        : ', não tendo sido junta prova documental bastante para afastar a ilicitude, sem prejuízo da sua ponderação em sede de proporcionalidade (Artigos 92.º e 93.º da LGT)'
    }.`;
  } else if (defensePosture === 'negacao_contestacao') {
    postureWeighting = `Tendo **${empName}** contestado os factos em sede de entrevista, vigora plenamente o princípio de que recai sobre a entidade empregadora o ónus de demonstrar de forma objectiva e suficiente a existência da infracção e a culpa do trabalhador.`;
    corroborationCaution = hasExplicitDocs
      ? `A versão contestatória foi confrontada com os elementos objectivos referenciados nos autos (${evidenceAnchors.join(', ')}), devendo a decisão final fundamentar de forma clara por que razão a prova produzida prevalece sobre a defesa apresentada.`
      : `**Alerta Probatório Crítico:** Face à contestação expressa do trabalhador e não estando referenciada documentação material autónoma no relato factual, recomenda-se expressamente a junção de prova documental ou inquirição formal de testemunhas${
          actorsMentioned.length > 0 ? ` (designadamente junto de ${actorsMentioned.slice(0, 2).join(' e ')})` : ''
        } antes da aplicação de qualquer sanção grave ou despedimento, prevenindo risco de nulidade ou impugnação judicial.`;
  } else if (defensePosture === 'justificacao_forca_maior') {
    postureWeighting = `A defesa invocou impedimento ou motivo de força maior para justificar a conduta. A eficácia exculpatória desta alegação depende de comprovação documental idónea e tempestiva${
      defenseEvidenceOffered
        ? '; os comprovativos referidos pelo trabalhador foram considerados na análise de validade e nexo temporal com a ocorrência'
        : '; não tendo sido apresentado suporte documental válido nos autos, a excepção invocada não logra afastar a qualificação da infracção'
    }.`;
  } else if (defensePosture === 'ausente') {
    postureWeighting = `A ausência injustificada do trabalhador à entrevista disciplinar regularmente convocada (Artigos 88.º e 90.º da LGT) não impede o prosseguimento do processo, mas não equivale automaticamente a confissão plena: a convicção decisória sustenta-se na coerência dos elementos instrutórios constantes dos autos e na ausência de qualquer contraprova ou justificação apresentada pelo arguido.`;
  } else {
    postureWeighting = `A apreciação conjunta da participação inicial, dos factos apurados e das declarações prestadas em entrevista permite formar juízo fundamentado sobre a ocorrência, observando critérios de objectividade e racionalidade probatória.`;
  }

  const probatoryBlocks: string[] = [
    `**1. Meios de Prova Constantes dos Autos:** ${inventoryPart}`,
    `**2. Força Probatória e Formação da Convicção:** ${postureWeighting}`,
  ];
  if (corroborationCaution) {
    probatoryBlocks.push(`**3. Suficiência e Salvaguarda Probatória:** ${corroborationCaution.replace(/^\*\*[^*]+\*\*\s*/, '')}`);
  } else {
    probatoryBlocks.push(
      `**3. Suficiência Probatória:** Os elementos reunidos nos autos apresentam coerência interna e sustentam de forma objectiva os factos dados por apurados, sem prejuízo do arquivamento integral de toda a documentação anexa para eventual fiscalização ou sindicância judicial (Artigo 96.º da LGT).`
    );
  }
  const probatoryEvaluationPt = probatoryBlocks.join('\n\n');

  // Impartial, non-prejudicial evidence record note specifically for the Acta de Entrevista
  const actaEvidenceNotePt =
    defensePosture === 'ausente'
      ? 'Em virtude da não comparência do trabalhador, não foram apresentados documentos de defesa nem arroladas testemunhas na presente sessão.'
      : defenseEvidenceOffered
        ? 'Os documentos e/ou indicações probatórias referidos pelo(a) trabalhador(a) durante a sessão ficam registados para junção e apreciação instrutória nos autos.'
        : 'O(A) trabalhador(a) não apresentou documentos adicionais nem requereu a inquirição de testemunhas adicionais na presente sessão.';

  return { probatoryEvaluationPt, actaEvidenceNotePt };
}

/**
 * Builds a rigorous, multi-dimensional Critical Analysis of the Defense (Análise Crítica da Defesa),
 * examining: (a) procedural posture, (b) legal effectiveness & absence/presence of exculpatory grounds,
 * and (c) calibrated weighing of mitigating value against fault severity (Artigos 92.º e 93.º da LGT).
 */
function buildCriticalDefenseAnalysisPt(params: {
  empName: string;
  empRole: string;
  empDept: string;
  companyName: string;
  defensePosture: DefensePosture;
  defenseDeclarationProsePt: string;
  defenseEvidenceOffered: boolean;
  culpability: CulpabilityDegree;
  legalAnalysis: LegalFactAnalysis;
}): string {
  const {
    empName,
    empRole,
    empDept,
    companyName,
    defensePosture,
    defenseDeclarationProsePt,
    defenseEvidenceOffered,
    culpability,
    legalAnalysis,
  } = params;
  const ind = legalAnalysis.extractedIndicators;

  let legalAppreciation = '';
  let mitigationWeighing = '';

  if (defensePosture === 'confissao_total') {
    legalAppreciation = `**Apreciação da Consistência e Eficácia Jurídica:** A confissão prestada em audiência confirma de modo inequívoco a autoria e a materialidade dos factos imputados, não tendo sido invocada pelo(a) arguido(a) qualquer causa de exclusão da ilicitude (tais como autorização superior expressa, cumprimento de instrução legítima ou erro operacional desculpável) nem causa de exclusão da culpa. Assim, a defesa não logra infirmar a violação dos deveres laborais previstos no **Artigo 84.º da LGT**${
      ind.involvesCommercialBenefitDiversion
        ? ', permanecendo integralmente demonstrado o aproveitamento pessoal de vantagem promocional pertencente ao circuito comercial da entidade empregadora'
        : ''
    }.`;
    mitigationWeighing =
      culpability === 'dolo_directo' || ind.involvesCommercialBenefitDiversion
        ? `**Ponderação Atenuante face à Culpa (Artigos 92.º e 93.º da LGT):** Embora a confissão livre e imediata revele transparência processual e deva ser positivamente registada como circunstância atenuante na apreciação global do caso, o seu peso atenuante não é suficiente, por si só, para neutralizar o elevado desvalor de uma conduta dolosa que atingiu o núcleo essencial da confiança fiduciária exigida à função de **${empRole}** (${empDept}).`
        : `**Ponderação Atenuante face à Culpa (Artigos 92.º e 93.º da LGT):** A postura de reconhecimento expresso dos factos constitui elemento atenuante relevante nos termos dos **Artigos 92.º e 93.º da LGT**, devendo ser equilibradamente ponderada em conjunto com a gravidade objectiva da infracção e o registo disciplinar do(a) trabalhador(a).`;
  } else if (defensePosture === 'confissao_com_atenuante') {
    legalAppreciation = `**Apreciação da Consistência e Eficácia Jurídica:** A defesa admitiu o núcleo factual essencial, procurando atenuar a sua censurabilidade através das circunstâncias explicativas expostas em entrevista. Confrontados esses argumentos com as obrigações próprias do cargo de **${empRole}**, verifica-se que ${
      defenseEvidenceOffered
        ? 'os elementos indicados pela defesa merecem ponderação na aferição do grau de culpa, embora não eliminem a irregularidade objectiva da conduta'
        : 'as justificações apresentadas carecem de suporte documental autónomo que demonstre força maior ou exclusão de ilicitude, não afastando a violação dos deveres laborais imputados'
    }.`;
    mitigationWeighing = `**Ponderação Atenuante face à Culpa (Artigos 92.º e 93.º da LGT):** O reconhecimento parcial ou contextualizado e a disponibilidade para prestar esclarecimentos relevam na graduação da medida disciplinar, devendo ser contrabalançados com o impacto concreto causado à **${companyName}** e com o grau de exigibilidade de conduta alternativa lícita.`;
  } else if (defensePosture === 'negacao_contestacao') {
    legalAppreciation = `**Apreciação da Consistência e Eficácia Jurídica:** A defesa adoptou postura de contestação aos factos constantes da convocatória. À luz do princípio do contraditório (**Artigo 90.º da LGT**), a versão apresentada por **${empName}** foi objecto de confronto directo com os elementos instrutórios constantes dos autos${
      defenseEvidenceOffered
        ? ', tendo sido igualmente considerados os elementos probatórios oferecidos pelo(a) trabalhador(a) para aferição da consistência de cada tese'
        : ', constatando-se a ausência de contraprova documental ou testemunhal capaz de abalar a coerência do relato instrutório'
    }.`;
    mitigationWeighing = `**Repercussão na Medida da Culpa:** O exercício legítimo do direito de defesa e contestação não constitui circunstância agravante; todavia, não se mostrando elidida a prova da infracção, a responsabilidade disciplinar mantém-se intacta e deve ser graduada exclusivamente à luz dos critérios objectivos dos **Artigos 92.º e 93.º da LGT**.`;
  } else if (defensePosture === 'justificacao_forca_maior') {
    legalAppreciation = `**Apreciação da Consistência e Eficácia Jurídica:** A defesa fundamentou-se na invocação de impedimento pessoal, médico ou de força maior. Para operar como causa justificativa idónea, impõe-se a verificação cumulativa da imprevisibilidade do evento, do nexo temporal directo com a ocorrência e da respectiva comprovação documental tempestiva — requisito que ${
      defenseEvidenceOffered
        ? 'foi parcialmente ou integralmente submetido a validação documental nos autos'
        : 'não se mostra preenchido por falta de junção de comprovativo oficial idóneo'
    }.`;
    mitigationWeighing = `**Ponderação Atenuante face à Culpa (Artigos 92.º e 93.º da LGT):** Ainda que a alegação não baste para extinguir a responsabilidade disciplinar, o contexto pessoal invocado deve ser considerado na avaliação de proporcionalidade caso não revele intenção dolosa ou reiteração abusiva.`;
  } else if (defensePosture === 'ausente') {
    legalAppreciation = `**Apreciação da Posição Processual:** Tendo sido regularmente convocado(a) nos termos do **Artigo 88.º da LGT**, a não comparência injustificada de **${empName}** à entrevista disciplinar traduz a renúncia ao exercício presencial da defesa oral, não viciando a regularidade do procedimento nem suspendendo a marcha instrutória (**Artigo 90.º da LGT**).`;
    mitigationWeighing = `**Repercussão na Medida da Culpa:** Embora a ausência não equivalha mecanicamente a confissão, a inexistência de defesa escrita ou oral deixa sem refutação os factos objectivamente apurados nos autos, não subsistindo elementos exculpatórios novos a ponderar a favor do(a) arguido(a).`;
  } else {
    legalAppreciation = `**Apreciação da Consistência e Eficácia Jurídica:** Os esclarecimentos prestados por **${empName}** em sede de entrevista foram integralmente ponderados à luz dos deveres funcionais de **${empRole}** (${empDept}) e da **Legislação Laboral Vigente**, não se evidenciando causa justificativa bastante para afastar a irregularidade objectiva dos factos apurados.`;
    mitigationWeighing = `**Ponderação Atenuante face à Culpa (Artigos 92.º e 93.º da LGT):** A colaboração prestada durante a audiência é considerada no juízo global de adequação e proporcionalidade da medida disciplinar.`;
  }

  return [
    `**Síntese das Declarações e Posição Assumida:** ${defenseDeclarationProsePt}`,
    legalAppreciation,
    mitigationWeighing,
  ].join('\n\n');
}

/**
 * Builds the Tripartite Foundation of Disciplinary Just Cause (Artigos 281.º e 282.º da LGT),
 * addressing: (1) culpable serious breach, (2) practical impossibility of maintaining the employment
 * relationship (loss of fiduciary trust), and (3) inadequacy of lesser conservatory sanctions.
 */
function buildJustCauseFoundationPt(params: {
  companyName: string;
  empName: string;
  empRole: string;
  empDept: string;
  culpability: CulpabilityDegree;
  culpabilityLabelPt: string;
  defensePosture: DefensePosture;
  finalMeasure?: string;
  legalAnalysis: LegalFactAnalysis;
}): string {
  const {
    companyName,
    empName,
    empRole,
    empDept,
    culpability,
    culpabilityLabelPt,
    defensePosture,
    finalMeasure,
    legalAnalysis,
  } = params;
  const ind = legalAnalysis.extractedIndicators;
  const isDismissal = (finalMeasure || '').toLowerCase().includes('despedimento');
  const isSevereTrustBreach =
    isDismissal ||
    culpability === 'dolo_directo' ||
    ind.involvesCommercialBenefitDiversion ||
    legalAnalysis.primaryRuleId === 'probidade_deslealdade_abuso_confianca' ||
    legalAnalysis.primaryRuleId === 'corrupcao_suborno';

  if (!isSevereTrustBreach) {
    return '';
  }

  const art282Refs = legalAnalysis.substantiveArticles
    .filter((a) => /282/.test(a.article))
    .map((a) => a.article);
  const art282Citation =
    art282Refs.length > 0 ? art282Refs.join(' e ') : 'Artigo 282.º da LGT';

  const pillar1 = `**1. Comportamento Culposo e Grave (${art282Citation}):** A conduta apurada não corresponde a mero lapso operacional ou negligência leve, mas a **${culpabilityLabelPt.toLowerCase()}** directamente enquadrável na tipologia legal de justa causa disciplinar. ${
    ind.involvesCommercialBenefitDiversion
      ? `Ao instrumentalizar uma campanha promocional da **${companyName}** para adquirir mercadoria em nome próprio e apropriar-se do respectivo bónus destinado à cliente${ind.occurredDuringVacation ? ' (ainda que durante o gozo de férias, período em que subsiste intacto o dever de lealdade — Artigo 84.º da LGT)' : ''}, o(a) trabalhador(a) praticou acto consciente de deslealdade e abuso de confiança com directo proveito pessoal.`
      : `A violação dos deveres essenciais do contrato de trabalho e da probidade profissional assume intensidade suficiente para atingir o núcleo estruturante da disciplina laboral.`
  }`;

  const pillar2 = `**2. Impossibilidade Prática e Imediata de Subsistência da Relação Laboral (Artigo 281.º da LGT):** Nos termos do **Artigo 281.º da LGT**, a justa causa disciplinar verifica-se quando a gravidade e as consequências da infracção tornam prática e imediatamente impossível a subsistência da relação jurídico-laboral. No caso concreto, o exercício da função de **${empRole}** no departamento de **${empDept}** pressupõe confiança irrestrita na rectidão, transparência e lealdade de **${empName}** perante a entidade empregadora e os seus clientes. A quebra irremediável dessa relação fiduciária destrói a base subjectiva do contrato, não sendo razoavelmente exigível à **${companyName}** a manutenção do vínculo laboral perante o risco objectivo de repetição ou de descrédito comercial.`;

  const pillar3 = `**3. Juízo de Necessidade e Insuficiência de Sanções Conservatórias (Artigos 87.º, 92.º e 93.º da LGT):** Ponderadas todas as medidas disciplinares previstas no **Artigo 87.º da LGT** — incluindo a admoestação verbal, a admoestação registada e a redução temporária de salário —${
    defensePosture === 'confissao_total'
      ? ', e mesmo levando em linha de conta a confissão registada em entrevista e a inexistência de antecedentes disciplinares nos autos,'
      : ','
  } conclui-se que nenhuma sanção conservatória do vínculo se revela adequada nem suficiente para reparar a ruptura de confiança verificada ou salvaguardar os interesses patrimoniais e reputacionais da organização. ${
    isDismissal
      ? `Mostram-se, por conseguinte, integralmente preenchidos os pressupostos cumulativos da justa causa de despedimento previstos nos **Artigos 281.º e 282.º da Legislação Laboral Vigente**.`
      : `Caso a Administração/Direcção delibere pela aplicação de medida conservatória por critérios de clemência institucional, tal decisão deverá ser acompanhada de advertência expressa de que os factos atingem o limiar legal de justa causa (**Artigos 281.º e 282.º da LGT**).`
  }`;

  return [pillar1, pillar2, pillar3].join('\n\n');
}

/**
 * Generates sharp, concrete interview questions anchored in the specific facts of the case.
 */
function buildConcreteInterviewQuestions(params: {
  category: string;
  infractionDateFmt: string;
  legalAnalysis: LegalFactAnalysis;
  timeMarkers: string[];
  evidenceAnchors: string[];
  actorsMentioned: string[];
  goodsOrItemsMentioned: string[];
}): string[] {
  const {
    category,
    infractionDateFmt,
    legalAnalysis,
    timeMarkers,
    evidenceAnchors,
    actorsMentioned,
    goodsOrItemsMentioned,
  } = params;
  const ind = legalAnalysis.extractedIndicators;
  const questions: string[] = [
    `Confirma ter recebido atempadamente a Convocatória com a descrição circunstanciada dos factos (ocorrência de ${infractionDateFmt}) e compreende integralmente o seu teor e enquadramento legal?`,
  ];

  // Specialized concrete questions for commercial / promotional bonus diversion cases
  if (ind.involvesCommercialBenefitDiversion) {
    const itemsStr =
      goodsOrItemsMentioned.length > 0 ? ` (${goodsOrItemsMentioned.slice(0, 3).join(', ')})` : '';
    questions.push(
      `Confirma ter adquirido em seu próprio nome a mercadoria em causa${itemsStr} e procedido à sua revenda à cliente da empresa?`,
      `Por que motivo não encaminhou directamente a cliente para os canais comerciais regulares da empresa, permitindo que esta beneficiasse da campanha promocional em curso?`,
      `Qual o destino concreto dado aos artigos ou pacotes de bónus promocionais retidos e possuía alguma autorização escrita da Direcção para efectuar esta operação${ind.occurredDuringVacation ? ' durante o seu período de férias' : ''}?`,
      `A cliente foi informada de que a compra estava a ser realizada fora do circuito promocional oficial e sem entrega dos respectivos bónus da campanha?`
    );
  } else {
    if (ind.dates.length > 0 || timeMarkers.length > 0) {
      const temporalRef = [...ind.dates, ...timeMarkers].slice(0, 4).join(', ');
      questions.push(
        `Relativamente às referências temporais constantes da convocatória (${temporalRef}), confirma a sua presença, ausência ou actuação exacta nesses momentos?`
      );
    }
    if (ind.absenceDays.length > 0) {
      questions.push(
        `Quanto ao período referido nos factos (${ind.absenceDays.join(', ')}), que comunicação prévia efectuou à chefia directa e que documento justificativo válido apresentou ou pretende juntar?`
      );
    }
    if (evidenceAnchors.length > 0) {
      questions.push(
        `Perante os elementos referidos na instrução (${evidenceAnchors.slice(0, 2).join(' e ')}), que esclarecimento objectivo apresenta relativamente ao que deles resulta?`
      );
    }
    if (actorsMentioned.length > 0) {
      questions.push(
        `Como descreve a sua interacção ou comunicação com ${actorsMentioned.slice(0, 2).join(' e ')} no contexto da ocorrência de ${category}?`
      );
    }
  }

  for (const q of legalAnalysis.tailoredQuestions) {
    const nq = normalize(q);
    // Avoid repeating the opening acknowledgement question already covered by Question 1
    if (nq.startsWith('toma inteiro conhecimento dos factos')) continue;
    if (ind.involvesCommercialBenefitDiversion && nq.startsWith('confirma integralmente a pratica da operacao')) continue;
    if (
      questions.length < 7 &&
      !questions.some((existing) => normalize(existing).slice(0, 28) === nq.slice(0, 28))
    ) {
      questions.push(q);
    }
  }

  return questions.slice(0, 7);
}

export function buildGroundedSemanticCase(params: {
  phaseOrKind: 'warning' | 'abertura' | 'convocatoria' | 'entrevista' | 'acta' | 'relatorio' | 'decisao';
  companyName: string;
  empName: string;
  empRole: string;
  empDept: string;
  empAdmission?: string;
  category: string;
  infractionDateFmt: string;
  factsText: string;
  interviewNotes?: string;
  extraInput?: string;
  workerPresent?: boolean;
  severity?: string;
  finalMeasure?: string;
  legalAnalysis: LegalFactAnalysis;
}): GroundedSemanticCase {
  const {
    companyName,
    empName,
    empRole,
    empDept,
    empAdmission,
    category,
    infractionDateFmt,
    factsText,
    interviewNotes,
    extraInput,
    workerPresent,
    severity,
    legalAnalysis,
  } = params;

  const accusationSource = stripStandaloneDefenseOutcomes(factsText);
  const normFactsOnly = normalize(accusationSource);
  const ind = legalAnalysis.extractedIndicators;

  const timeMarkers = Array.from(
    new Set((accusationSource.match(/\b\d{1,2}[:hH]\d{2}\b/g) || []).map((t) => t.trim()))
  ).slice(0, 5);

  const evidenceAnchors = extractMatchingLabels(normFactsOnly, EVIDENCE_CATALOG);
  const actorsMentioned = extractMatchingLabels(normFactsOnly, ACTORS_CATALOG);
  const locationsOrSystems = extractMatchingLabels(normFactsOnly, LOCATIONS_SYSTEMS_CATALOG);
  const goodsOrItemsMentioned = extractConcreteGoodsOrItems(accusationSource);

  const culpabilityInfo = classifyCulpability(normFactsOnly, severity);

  const fluentPolished = polishNaturalLegalProse(accusationSource, 'pt-ao');
  const fluentFactsNarrativePt =
    fluentPolished ||
    `Na data de **${infractionDateFmt}**, no exercício das funções de **${empRole}** afectas ao departamento de **${empDept}**, verificou-se a ocorrência enquadrada em **${legalAnalysis.infractionQualification}**.`;

  const fusedClauses = splitIntoGroundedClauses(fluentPolished);
  const numberedArticlesOfCharge =
    fusedClauses.length > 0
      ? fusedClauses.map((clause, idx) => `**${idx + 1}.º** — ${clause}`)
      : [`**1.º** — ${fluentFactsNarrativePt}`];

  const contextParts: string[] = [];
  if (empRole && empRole !== 'N/D') contextParts.push(`no exercício das funções de **${empRole}**`);
  if (empDept && empDept !== 'N/D') contextParts.push(`no departamento de **${empDept}**`);
  const roleClause = contextParts.length > 0 ? `, ${contextParts.join(' ')}` : '';

  const anchorBits: string[] = [];
  if (ind.dates.length > 0) anchorBits.push(`com referência temporal em **${ind.dates.join(', ')}**`);
  if (timeMarkers.length > 0) anchorBits.push(`às **${timeMarkers.join(', ')}**`);
  if (ind.absenceDays.length > 0) anchorBits.push(`envolvendo **${ind.absenceDays.join(', ')}**`);
  if (ind.amounts.length > 0) anchorBits.push(`com expressão financeira de **${ind.amounts.join(', ')}**`);
  if (locationsOrSystems.length > 0) {
    anchorBits.push(`no âmbito de **${locationsOrSystems.slice(0, 2).join(' e ')}**`);
  }

  const synthesizedFactLeadPt =
    anchorBits.length > 0
      ? `No âmbito do apuramento interno conduzido pela **${companyName}** relativamente à conduta de **${empName}**${roleClause} (ocorrência de **${infractionDateFmt}**, ${anchorBits.join('; ')}), foi apurada a seguinte matéria factual:`
      : `No âmbito do apuramento interno conduzido pela **${companyName}** relativamente à conduta de **${empName}**${roleClause}, reportada à data de **${infractionDateFmt}**, foi apurada a seguinte matéria factual:`;

  // Concrete impact narrative grounded strictly in extracted case realities (with exact PT gender agreement)
  const impactFragments: string[] = [];
  if (ind.involvesCommercialBenefitDiversion) {
    impactFragments.push('pelo desvio de vantagem comercial promocional em benefício pessoal e lesão da confiança fiduciária');
  } else if (ind.hasDamageOrRisk) {
    impactFragments.push('pela exposição a prejuízo material, comercial ou risco operacional efectivo');
  }
  if (actorsMentioned.length > 0) {
    impactFragments.push(`pela repercussão directa na relação com ${actorsMentioned.slice(0, 2).join(' e ')}`);
  }
  if (ind.amounts.length > 0) {
    impactFragments.push(`pelo impacto patrimonial reportado na ordem de ${ind.amounts.join(', ')}`);
  }
  if (ind.hasRecurrence) {
    impactFragments.push('pelo desgaste agravado pela reiteração da conduta');
  }
  const impactNarrativePt =
    impactFragments.length > 0
      ? `A gravidade concreta do comportamento manifesta-se ${impactFragments.join(', bem como ')}.`
      : `O comportamento compromete a disciplina interna e o regular funcionamento do departamento de **${empDept}**.`;

  const defense = analyzeDefensePosture({
    workerPresent,
    interviewNotes,
    extraInput,
    empName,
  });

  const defenseDeclarationProsePt = synthesizeDefenseDeclarationPt({
    rawNotes: [interviewNotes, extraInput].filter(Boolean).join('\n\n'),
    empName,
    workerPresent,
    language: 'pt-ao',
  });

  const syllogismPt = buildConcreteLogicalReasoningPt({
    companyName,
    empName,
    empRole,
    empDept,
    legalAnalysis,
    culpabilityLabelPt: culpabilityInfo.label,
    evidenceAnchors,
    goodsOrItemsMentioned,
    impactNarrativePt,
  });

  const correctiveExpectationPt = buildCorrectiveExpectation(
    `${legalAnalysis.infractionQualification} ${category}`
  );

  // Investigative scope items grounded strictly in the real case
  const investigativeScopeItems: string[] = [
    `Notificar formalmente o(a) trabalhador(a) arguido(a) **${empName}** mediante Convocatória escrita contendo a descrição circunstanciada dos factos e respectiva qualificação jurídica (Artigo 88.º da LGT);`,
    `Realizar a Entrevista Disciplinar com plena garantia do contraditório, reduzindo fielmente a escrito em Acta as declarações e meios de defesa apresentados (Artigo 90.º da LGT);`,
  ];
  if (evidenceAnchors.length > 0) {
    investigativeScopeItems.push(
      `Juntar e autenticar nos autos os elementos probatórios referidos na participação (${evidenceAnchors.join('; ')});`
    );
  } else if (ind.involvesCommercialBenefitDiversion) {
    investigativeScopeItems.push(
      `Reunir e anexar aos autos os registos comerciais pertinentes (factura de compra em nome próprio, termos da campanha promocional e eventual confirmação da operação com a cliente);`
    );
  }
  if (actorsMentioned.length > 0) {
    investigativeScopeItems.push(
      `Recolher, sempre que útil ao apuramento da verdade material, esclarecimentos escritos junto de ${actorsMentioned.slice(0, 2).join(' e ')};`
    );
  }
  investigativeScopeItems.push(
    `Elaborar o Relatório Final fundamentado com apreciação crítica da prova, ponderação de proporcionalidade (Artigos 92.º e 93.º da LGT) e proposta de medida disciplinar para deliberação superior.`
  );

  const contextAwareQuestions = buildConcreteInterviewQuestions({
    category,
    infractionDateFmt,
    legalAnalysis,
    timeMarkers,
    evidenceAnchors,
    actorsMentioned,
    goodsOrItemsMentioned,
  });

  const aggravatingSignals: string[] = [];
  if (culpabilityInfo.degree === 'dolo_directo') {
    aggravatingSignals.push('Actuação deliberada e consciente voltada à obtenção de vantagem indevida ou incumprimento intencional');
  }
  if (ind.involvesCommercialBenefitDiversion) {
    aggravatingSignals.push('Aproveitamento indevido de campanha comercial da entidade empregadora em prejuízo da relação com cliente');
  } else if (ind.hasDamageOrRisk) {
    aggravatingSignals.push('Risco operacional, de segurança ou prejuízo material reportado nos factos');
  }
  if (ind.occurredDuringVacation && legalAnalysis.primaryRuleId === 'probidade_deslealdade_abuso_confianca') {
    aggravatingSignals.push('Utilização abusiva de informação e condições promocionais internas durante período de férias');
  }
  if (ind.hasRecurrence) {
    aggravatingSignals.push('Indícios de reiteração ou reincidência de conduta referidos nos factos');
  }
  if (ind.amounts.length > 0) {
    aggravatingSignals.push(`Envolvimento de expressão pecuniária relevante (${ind.amounts.join(', ')})`);
  }
  if (defense.posture === 'ausente') {
    aggravatingSignals.push('Ausência injustificada à entrevista disciplinar após convocação regular');
  }

  const mitigatingSignals: string[] = [];
  if (defense.posture === 'confissao_total') {
    mitigatingSignals.push('Confissão expressa e imediata dos factos em sede de entrevista disciplinar, denotando transparência processual');
  } else if (defense.posture === 'confissao_com_atenuante') {
    mitigatingSignals.push('Reconhecimento essencial dos factos acompanhado de esclarecimentos prestados na entrevista');
  }
  if (defense.evidenceOffered) {
    mitigatingSignals.push('Apresentação de elementos ou esclarecimentos documentais pela defesa');
  }
  if (empAdmission) {
    mitigatingSignals.push(`Antiguidade contratual registada desde ${empAdmission}, a ponderar na avaliação global do percurso profissional`);
  }
  if (!ind.hasRecurrence) {
    mitigatingSignals.push('Ausência de referência a antecedentes ou reincidência disciplinar nos autos');
  }

  const { probatoryEvaluationPt, actaEvidenceNotePt } = buildStructuredProbatoryEvaluationPt({
    empName,
    legalAnalysis,
    evidenceAnchors,
    actorsMentioned,
    defensePosture: defense.posture,
    defenseEvidenceOffered: defense.evidenceOffered,
  });

  const proportionalityMatrixBulletsPt: string[] = [
    `**Natureza e Gravidade da Infracção:** ${legalAnalysis.infractionQualification} — ${ind.severityAssessment}.`,
    `**Grau de Culpa e Responsabilidade Funcional:** ${culpabilityInfo.label}, aferido perante as responsabilidades inerentes à função de **${empRole}** (${empDept}).`,
    `**Impacto e Consequências para a Organização:** ${impactNarrativePt}`,
    `**Circunstâncias Agravantes Identificadas:** ${
      aggravatingSignals.length > 0
        ? `${aggravatingSignals.join('; ')}.`
        : 'Não foram reportadas circunstâncias agravantes especiais adicionais nos autos.'
    }`,
    `**Circunstâncias Atenuantes e Ponderação Global:** ${
      mitigatingSignals.length > 0
        ? `${mitigatingSignals.join('; ')}.`
        : 'Apreciado o percurso profissional e a conduta processual do trabalhador.'
    }`,
  ];

  const defenseCriticalAnalysisPt = buildCriticalDefenseAnalysisPt({
    empName,
    empRole,
    empDept,
    companyName,
    defensePosture: defense.posture,
    defenseDeclarationProsePt,
    defenseEvidenceOffered: defense.evidenceOffered,
    culpability: culpabilityInfo.degree,
    legalAnalysis,
  });

  const justCauseFoundationPt = buildJustCauseFoundationPt({
    companyName,
    empName,
    empRole,
    empDept,
    culpability: culpabilityInfo.degree,
    culpabilityLabelPt: culpabilityInfo.label,
    defensePosture: defense.posture,
    finalMeasure: params.finalMeasure,
    legalAnalysis,
  });

  return {
    timeMarkers,
    evidenceAnchors,
    actorsMentioned,
    locationsOrSystems,
    goodsOrItemsMentioned,
    culpability: culpabilityInfo.degree,
    culpabilityLabelPt: culpabilityInfo.label,
    impactNarrativePt,
    mitigatingSignals,
    aggravatingSignals,
    fluentFactsNarrativePt,
    numberedArticlesOfCharge,
    synthesizedFactLeadPt,
    defensePosture: defense.posture,
    defenseSummaryPt: defense.summaryPt,
    defenseDeclarationProsePt,
    defenseCriticalAnalysisPt,
    defensePoints: defense.points,
    defenseEvidenceOffered: defense.evidenceOffered,
    syllogismPt,
    justCauseFoundationPt,
    correctiveExpectationPt,
    investigativeScopeItems,
    contextAwareQuestions,
    probatoryEvaluationPt,
    actaEvidenceNotePt,
    proportionalityMatrixBulletsPt,
  };
}
