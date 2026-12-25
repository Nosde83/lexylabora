import { findRelevantLegislationExcerpts, type LegislationMatch } from './legislationStore';
import {
  getActiveLexinaAgentConfig,
  type LexinaAgentConfig,
  type LexinaAgentCustomRule,
} from './lexinaAgentConfig';

export interface LgtArticleCitation {
  article: string;
  title: string;
  rationale: string;
  /** True for dismissal/just-cause provisions (Art. 281.º / 282.º) so minor warnings do not over-cite them */
  isJustCauseProvision?: boolean;
}

export interface LegalFactAnalysis {
  primaryRuleId: string;
  infractionQualification: string;
  dutyViolatedPt: string;
  substantiveArticles: LgtArticleCitation[];
  proceduralArticles: LgtArticleCitation[];
  structuredFactPoints: string[];
  extractedIndicators: {
    dates: string[];
    amounts: string[];
    absenceDays: string[];
    quantities: string[];
    hasRecurrence: boolean;
    hasDamageOrRisk: boolean;
    hasJustCauseIndicators: boolean;
    occurredDuringVacation: boolean;
    involvesCommercialBenefitDiversion: boolean;
    severityAssessment: string;
  };
  legalReasoningParagraph: string;
  proportionalityParagraph: string;
  tailoredQuestions: string[];
  customLegislationMatches: LegislationMatch[];
  customLegislationBlock: string;
  matchedCustomRules: LexinaAgentCustomRule[];
  criminalCivilQualificationPt?: string;
  hasCriminalOrCivilRisk: boolean;
  agentProfileApplied: LexinaAgentConfig['reasoningProfile'];
  agentDirectiveApplied: string;
}

function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

interface RuleMatchSpec {
  id: string;
  /** Group used to avoid stacking two overlapping rules from the exact same legal family */
  family: string;
  /** High-precision domain phrases & keywords (no ambiguous generic nouns like "cliente" or "caixa") */
  keywords: string[];
  /** Phrase-level boosts that uniquely identify this legal typology */
  strongPatterns?: RegExp[];
  qualification: string;
  duty: string;
  articles: LgtArticleCitation[];
  justCauseWeight: number;
  questions: string[];
}

/**
 * Verified Legal Taxonomy aligned with Lei n.º 12/23, de 27 de Dezembro
 * (Lei Geral do Trabalho de Angola — referida nos documentos como «Legislação Laboral Vigente»):
 * - Artigo 84.º: Deveres do Trabalhador
 * - Artigo 86.º: Poder Disciplinar
 * - Artigo 87.º: Medidas Disciplinares
 * - Artigo 88.º: Procedimento Disciplinar e Convocatória
 * - Artigo 89.º: Suspensão Preventiva do Trabalhador
 * - Artigo 90.º: Entrevista Disciplinar
 * - Artigo 91.º: Aplicação da Medida Disciplinar
 * - Artigo 92.º: Graduação da Medida Disciplinar
 * - Artigo 93.º: Ponderação Prévia à Medida Disciplinar
 * - Artigo 94.º: Execução da Medida Disciplinar
 * - Artigo 95.º: Registo e Publicidade das Medidas Disciplinares
 * - Artigo 96.º: Direito de Reclamação
 * - Artigo 101.º: Prescrição e Caducidade (22 dias úteis)
 * - Artigo 230.º: Faltas Injustificadas
 * - Artigo 281.º e Artigo 282.º (alíneas a) a n)): Justa Causa de Despedimento Disciplinar
 */
const LGT_12_23_RULES: RuleMatchSpec[] = [
  {
    id: 'probidade_deslealdade_abuso_confianca',
    family: 'probidade_lealdade',
    keywords: [
      'furto', 'furtou', 'roubo', 'roubou', 'desvio', 'desviou', 'apropriacao', 'apropriou',
      'fraude', 'burla', 'falsificacao', 'falsificou', 'adulterou', 'desfalque', 'lealdade',
      'probidade', 'abuso de confianca', 'quebra de confianca', 'reteve', 'reter', 'bonus',
      'em seu proprio nome', 'nome proprio', 'beneficio proprio', 'beneficio pessoal',
      'proveito proprio', 'vantagem indevida', 'lucro indevido', 'revendeu', 'revenda',
      'venda irregular', 'desvio de mercadoria', 'promocao', 'promover a venda', 'deslealdade',
      'sigilo profissional', 'segredo comercial', 'confidencial', 'vazamento',
    ],
    strongPatterns: [
      /(?:em seu proprio nome|nome proprio).*(?:revend|vend|reteve|bonus|apropri)/,
      /(?:reteve|apropriou|ficou com).*(?:bonus|mercadoria|valor|dinheiro|pacote)/,
      /(?:furto|roubo|burla|fraude|desfalque|abuso de confianca)/,
    ],
    qualification:
      'Quebra grave dos deveres de lealdade, boa-fé e probidade, com abuso de confiança e aproveitamento patrimonial indevido',
    duty: 'dever de lealdade, boa-fé, probidade e defesa dos interesses patrimoniais e comerciais da entidade empregadora (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Deveres de Lealdade, Probidade e Protecção dos Interesses da Empresa',
        rationale:
          'Impõe ao trabalhador actuar com fidelidade institucional, boa-fé e honestidade, abstendo-se de tirar proveito pessoal indevido de bens, campanhas comerciais ou relações comerciais da entidade empregadora.',
      },
      {
        article: 'Artigo 282.º, alínea g) da LGT (Legislação Laboral Vigente)',
        title: 'Abuso de Confiança, Apropriação Indevida e Fraude',
        rationale:
          'Tipifica o furto, roubo, abuso de confiança, burla e outras fraudes praticadas na empresa ou em conexão com o trabalho como infracções disciplinares graves susceptíveis de fundamentar justa causa de despedimento.',
        isJustCauseProvision: true,
      },
      {
        article: 'Artigo 282.º, alínea h) da LGT (Legislação Laboral Vigente)',
        title: 'Actos de Deslealdade e Quebra de Confiança',
        rationale:
          'Qualifica a quebra de sigilo profissional ou os actos de deslealdade geradores de prejuízo ou lesão da relação fiduciária como fundamento de justa causa disciplinar.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 3,
    questions: [
      'Confirma integralmente a prática da operação, aquisição ou retenção de bens/valores descrita na convocatória?',
      'Possuía autorização expressa e escrita da Direcção ou superior hierárquico competente para actuar nos termos relatados?',
      'Qual o destino dado aos bens, valores ou bónus promocionais em causa e que esclarecimento objectivo apresenta face à confiança inerente à sua função?',
    ],
  },
  {
    id: 'corrupcao_suborno',
    family: 'probidade_lealdade',
    keywords: [
      'suborno', 'subornou', 'corrupcao', 'propina', 'luvas', 'comissao ilicita',
      'comissao indevida', 'aliciamento', 'recebeu dinheiro de fornecedor', 'favorecimento ilicito',
    ],
    strongPatterns: [/(?:suborno|corrupcao|propina|comissao ilicita|comissao indevida)/],
    qualification: 'Corrupção activa ou passiva relacionada com o trabalho ou interesses da empresa',
    duty: 'dever de probidade, isenção, lealdade e abstenção de obtenção de vantagens ilícitas (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Probidade e Lealdade Institucional',
        rationale:
          'Obriga o trabalhador a exercer as suas funções com integridade e absoluta isenção, vedando qualquer solicitação ou aceitação de vantagens indevidas.',
      },
      {
        article: 'Artigo 282.º, alínea k) da LGT (Legislação Laboral Vigente)',
        title: 'Corrupção Activa ou Passiva',
        rationale:
          'Consagra expressamente a corrupção activa ou passiva relacionada com o trabalho ou com os bens e interesses da empresa como infracção disciplinar grave de justa causa.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 3,
    questions: [
      'Confirma a solicitação, recebimento ou oferta de vantagem ou contrapartida mencionada nos factos?',
      'Reportou previamente à Direcção qualquer abordagem irregular de terceiros ou conflito de interesses?',
      'Que elementos de prova ou esclarecimentos apresenta face à imputação constante dos autos?',
    ],
  },
  {
    id: 'conflito_interesses_concorrencia',
    family: 'probidade_lealdade',
    keywords: [
      'concorrencia desleal', 'concorrente', 'conflito de interesses', 'negocio proprio',
      'desvio de clientes', 'clientes da empresa', 'segundo emprego', 'informacao privilegiada',
      'dados de clientes', 'segredo de producao', 'carteira de clientes',
    ],
    strongPatterns: [/(?:concorrencia desleal|desvio de clientes|conflito de interesses|segredo de producao)/],
    qualification: 'Violação do dever de fidelidade, sigilo profissional e proibição de concorrência desleal',
    duty: 'dever de lealdade, reserva comercial e abstenção de actos em concorrência ou conflito de interesses (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Lealdade e Não Concorrência',
        rationale:
          'Proíbe o trabalhador de actuar por conta própria ou de terceiros em concorrência com o empregador ou de utilizar informação comercial reservada em detrimento da empresa.',
      },
      {
        article: 'Artigo 282.º, alínea h) da LGT (Legislação Laboral Vigente)',
        title: 'Quebra de Sigilo e Actos de Deslealdade',
        rationale:
          'Estabelece que a quebra de sigilo profissional, de segredos de produção ou actos de deslealdade geradores de prejuízos graves constituem justa causa disciplinar.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 3,
    questions: [
      'Declarou previamente à Direcção da empresa qualquer interesse comercial ou actividade paralela junto da entidade ou cliente referido?',
      'Confirma os contactos, transacções ou partilha de informação descritos na participação?',
      'Dispõe de autorização escrita da Administração para exercer a actividade externa em questão?',
    ],
  },
  {
    id: 'faltas_assiduidade',
    family: 'assiduidade_horario',
    keywords: [
      'falta injustificada', 'faltas injustificadas', 'ausencia injustificada', 'ausencias injustificadas',
      'faltou ao servico', 'faltou ao trabalho', 'nao compareceu ao servico', 'nao compareceu ao trabalho',
      'ausentou-se do servico', 'atraso reiterado', 'atrasos sucessivos', 'incumprimento do horario',
      'assiduidade', 'pontualidade', 'sem justificacao', 'abandono de trabalho',
    ],
    strongPatterns: [
      /(?:faltou|faltas?\s+injustificadas?|ausencias?\s+injustificadas?|nao\s+compareceu\s+ao\s+(?:servico|trabalho))/,
      /(?:\d+\s*dias?\s*(?:uteis|seguidos|consecutivos)?\s*de\s*falta|atrasos?\s+(?:sucessivos|reiterados|no\s+horario))/,
    ],
    qualification: 'Violação dos deveres de assiduidade, pontualidade e cumprimento do horário de trabalho',
    duty: 'dever de comparecer ao serviço com assiduidade e pontualidade e justificar tempestivamente as ausências (Artigo 84.º e Artigo 230.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Assiduidade e Pontualidade',
        rationale:
          'Impõe ao trabalhador a obrigação de comparecer regularmente ao trabalho e cumprir rigorosamente o horário estabelecido pela entidade empregadora.',
      },
      {
        article: 'Artigo 230.º da LGT (Legislação Laboral Vigente)',
        title: 'Regime e Efeitos das Faltas Injustificadas',
        rationale:
          'Determina a perda de remuneração pelos dias de ausência injustificada e qualifica como infracção disciplinar grave as faltas que excedam 3 dias por mês ou 12 por ano, ou que causem prejuízos ou riscos graves.',
      },
      {
        article: 'Artigo 282.º, alíneas a) e b) da LGT (Legislação Laboral Vigente)',
        title: 'Faltas Injustificadas e Incumprimento Reiterado do Horário',
        rationale:
          'Prevê como justa causa disciplinar as faltas injustificadas superiores a 3 dias/mês ou 12 dias/ano (ou com prejuízo grave), bem como o incumprimento injustificado do horário mais de 5 vezes por mês.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 2,
    questions: [
      'Confirma as datas e períodos exactos de ausência ou atraso indicados na convocatória?',
      'Comunicou previamente à chefia directa a impossibilidade de comparência e apresentou documento justificativo dentro do prazo legal?',
      'Existiu algum motivo de força maior devidamente comprovável que pretenda juntar aos autos?',
    ],
  },
  {
    id: 'abandono_posto_horario',
    family: 'assiduidade_horario',
    keywords: [
      'abandono do posto', 'abandonou o posto', 'saiu sem autorizacao', 'saiu antes da hora',
      'ausentou-se do posto', 'deixou o posto', 'dormir em servico', 'dormiu em servico',
      'a dormir no posto', 'fora do posto', 'turno descoberto', 'sem rendicao',
    ],
    strongPatterns: [/(?:abandonou o posto|abandono do posto|dormiu em servico|saiu sem autorizacao)/],
    qualification: 'Abandono injustificado do posto de trabalho e incumprimento do dever de permanência em serviço',
    duty: 'dever de permanência efectiva, diligência e observância do horário no posto de trabalho (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Permanência e Cumprimento do Horário',
        rationale:
          'Obriga o trabalhador a permanecer efectivo e diligente no posto de trabalho durante todo o turno, não podendo ausentar-se sem autorização superior ou rendição assegurada.',
      },
      {
        article: 'Artigo 282.º, alínea f) da LGT (Legislação Laboral Vigente)',
        title: 'Indisciplina Grave Perturbadora do Funcionamento do Serviço',
        rationale:
          'Enquadra o abandono injustificado do posto ou a perturbação grave do funcionamento do centro de trabalho como falta disciplinar grave.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 2,
    questions: [
      'Confirma ter-se ausentado do posto de trabalho no período e horário descritos na convocatória?',
      'Solicitou autorização prévia à chefia directa ou assegurou rendição antes de deixar o posto?',
      'Existiu alguma situação urgente ou de força maior que tenha impedido a comunicação prévia?',
    ],
  },
  {
    id: 'desobediencia_insubordinacao',
    family: 'obediencia_disciplina',
    keywords: [
      'desobediencia', 'desobedeceu', 'insubordinacao', 'recusou-se', 'recusou cumprir',
      'recusa expressa', 'ordem legitima', 'ordens superiores', 'instrucao superior',
      'desacato', 'desrespeitou ordem', 'ignorou orientacao', 'indisciplina grave',
    ],
    strongPatterns: [/(?:desobedeceu|insubordinacao|recusou[\s-]+se\s+a|recusou\s+cumprir|desacato)/],
    qualification: 'Desobediência ilegítima às ordens e instruções legítimas de superiores hierárquicos',
    duty: 'dever de obediência às ordens e instruções legítimas do empregador e superiores hierárquicos (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Obediência Hierárquica',
        rationale:
          'Obriga o trabalhador a cumprir as ordens e instruções legítimas emitidas pela entidade empregadora e seus representantes relativas à execução e disciplina do trabalho.',
      },
      {
        article: 'Artigo 282.º, alínea c) da LGT (Legislação Laboral Vigente)',
        title: 'Desobediência Grave ou Repetida',
        rationale:
          'Qualifica a desobediência grave ou repetida às ordens e instruções legítimas dos superiores hierárquicos como infracção disciplinar grave de justa causa.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 2,
    questions: [
      'Confirma ter recebido de forma clara e directa a ordem ou instrução de serviço descrita na convocatória?',
      'Por que razão recusou ou omitiu o cumprimento dessa orientação da sua chefia?',
      'Invoca alguma ilegalidade ou risco concreto que impedisse o cumprimento da instrução recebida?',
    ],
  },
  {
    id: 'assedio_sexual',
    family: 'urbanidade_integridade',
    keywords: [
      'assedio sexual', 'assediar sexualmente', 'assediou sexualmente', 'conotacao sexual',
      'investida sexual', 'tocou sem consentimento', 'chantagem sexual',
    ],
    strongPatterns: [/(?:assedio sexual|assediou sexualmente|conotacao sexual|chantagem sexual)/],
    qualification: 'Prática de assédio sexual no âmbito da relação de trabalho',
    duty: 'dever absoluto de respeito pela dignidade, liberdade e integridade pessoal no local de trabalho (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Urbanidade e Respeito pela Dignidade Humana',
        rationale:
          'Exige respeito rigoroso pela integridade moral, física e dignidade de colegas, superiores, subordinados e terceiros no ambiente laboral.',
      },
      {
        article: 'Artigo 282.º, alínea n) da LGT (Legislação Laboral Vigente)',
        title: 'Assédio Sexual como Justa Causa Autónoma',
        rationale:
          'Consagra expressamente o assédio sexual como infracção disciplinar gravíssima e fundamento autónomo de despedimento com justa causa.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 3,
    questions: [
      'Confirma os comportamentos, mensagens ou abordagens relatados na participação?',
      'Que esclarecimento apresenta relativamente aos factos descritos e às pessoas intervenientes?',
      'Pretende indicar meios de prova ou testemunhas em sua defesa?',
    ],
  },
  {
    id: 'urbanidade_agressao_ofensa',
    family: 'urbanidade_integridade',
    keywords: [
      'agressao', 'agrediu', 'violencia fisica', 'ofensa corporal', 'insulto', 'insultou',
      'ofensa moral', 'ofendeu', 'ameaca', 'ameacou', 'assedio moral', 'calunia', 'difamacao',
      'gritou com', 'xingou', 'briga', 'altercacao', 'urbanidade', 'desrespeito grave',
    ],
    strongPatterns: [/(?:agrediu|agressao|insultou|ameacou|ofendeu|assedio moral|altercacao)/],
    qualification: 'Violação do dever de urbanidade e ofensa à honra, dignidade ou integridade física',
    duty: 'dever de tratar com urbanidade, correcção e respeito o empregador, superiores, colegas e terceiros (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Urbanidade e Boa Convivência Laboral',
        rationale:
          'Exige conduta cívica, respeito pela dignidade pessoal e boa convivência profissional com superiores, colegas, clientes e terceiros.',
      },
      {
        article: 'Artigo 282.º, alínea e) da LGT (Legislação Laboral Vigente)',
        title: 'Ofensa à Integridade Física, Honra ou Dignidade',
        rationale:
          'Tipifica ofensas à integridade física, à honra e à dignidade de trabalhadores, do empregador, dos seus representantes ou superiores hierárquicos como justa causa disciplinar.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 3,
    questions: [
      'Confirma as expressões, gestos ou actos praticados perante os intervenientes referidos na participação?',
      'Existiu algum incidente prévio ou testemunha presencial que pretenda indicar para esclarecer o contexto?',
      'Reconhece o impacto da conduta sobre a dignidade dos envolvidos e a disciplina do ambiente de trabalho?',
    ],
  },
  {
    id: 'seguranca_alcool_higiene',
    family: 'seguranca_shst',
    keywords: [
      'seguranca no trabalho', 'normas de seguranca', 'sem epi', 'capacete', 'colete reflector',
      'embriaguez', 'embriagado', 'alcool', 'alcoolemia', 'bafometro', 'teste de alcool',
      'estupefaciente', 'droga', 'toxico-dependencia', 'higiene e seguranca', 'acidente de trabalho',
    ],
    strongPatterns: [/(?:embriag|bafometro|alcoolemia|sem epi|normas de seguranca|higiene e seguranca)/],
    qualification:
      'Incumprimento das regras de segurança, higiene e saúde no trabalho ou apresentação em estado de embriaguez',
    duty: 'dever de observar rigorosamente as normas de segurança, higiene e saúde no trabalho e apresentar-se apto ao serviço (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Dever de Segurança, Higiene e Saúde no Trabalho',
        rationale:
          'Obriga o trabalhador a cumprir os protocolos de segurança, utilizar correctamente os equipamentos de protecção individual (EPI) e abster-se de condutas que ponham em risco pessoas ou instalações.',
      },
      {
        article: 'Artigo 282.º, alíneas l) e m) da LGT (Legislação Laboral Vigente)',
        title: 'Embriaguez em Serviço e Violação de Normas de Segurança',
        rationale:
          'Qualifica como justa causa disciplinar a embriaguez ou tóxico-dependência com repercussão negativa no trabalho (al. l)) e a falta de cumprimento das regras e instruções de segurança, higiene e saúde no trabalho (al. m)).',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 3,
    questions: [
      'Tinha conhecimento prévio das normas de segurança e utilização obrigatória de EPI aplicáveis à sua função?',
      'Confirma as condições em que se apresentou ou o incumprimento do protocolo de segurança descrito nos autos?',
      'Comunicou atempadamente alguma falha de equipamento ou condição insegura antes do incidente?',
    ],
  },
  {
    id: 'negligencia_zelo_danos',
    family: 'zelo_diligencia',
    keywords: [
      'negligencia grave', 'negligente', 'desleixo', 'avariou', 'danificou', 'danos materiais',
      'destruiu equipamento', 'desinteresse repetido', 'reducao de rendimento', 'quebra de produtividade',
      'baixa produtividade', 'metas nao cumpridas', 'descuido grave', 'omissao grave', 'falha tecnica grave',
    ],
    strongPatterns: [
      /(?:danificou|avariou|destruiu).*(?:viatura|equipamento|maquina|instalac|ferramenta)/,
      /(?:desinteresse repetido|reducao continuada do rendimento|negligencia grave)/,
    ],
    qualification: 'Incumprimento dos deveres de zelo, diligência profissional e conservação de bens e equipamentos',
    duty: 'dever de executar o trabalho com diligência, zelo e cuidado na conservação dos bens e equipamentos confiados (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Deveres de Zelo, Diligência e Conservação de Meios',
        rationale:
          'Exige que o trabalhador execute as tarefas com aplicação técnica adequada e zele pela conservação das instalações, viaturas, ferramentas e equipamentos da empresa.',
      },
      {
        article: 'Artigo 282.º, alíneas d), i) e j) da LGT (Legislação Laboral Vigente)',
        title: 'Desinteresse Repetido, Danos Culposos ou Redução Continuada de Rendimento',
        rationale:
          'Enquadra o desinteresse repetido pelas obrigações do cargo (al. d)), os danos causados intencionalmente ou com negligência grave em equipamentos/instalações (al. i)) e a redução continuada do rendimento (al. j)).',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 2,
    questions: [
      'Confirma a sua intervenção directa na operação, equipamento ou procedimento descrito nos factos?',
      'Observou todas as verificações técnicas e protocolos internos aplicáveis antes e durante a execução da tarefa?',
      'Comunicou prontamente a anomalia à chefia e invoca algum factor técnico externo relevante?',
    ],
  },
  {
    id: 'uso_indevido_recursos_ti',
    family: 'zelo_diligencia',
    keywords: [
      'viatura da empresa', 'uso indevido', 'uso pessoal da viatura', 'desvio de combustivel',
      'acesso nao autorizado', 'partilha de senha', 'palavra-passe', 'material da empresa',
      'equipamento da empresa para fins pessoais', 'sistemas informaticos',
    ],
    strongPatterns: [/(?:uso indevido|uso pessoal|acesso nao autorizado|desvio de combustivel)/],
    qualification: 'Utilização indevida de bens, viaturas, equipamentos ou sistemas da entidade empregadora',
    duty: 'dever de conservação e afectação exclusiva dos meios e bens da empresa aos fins de serviço (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Conservação e Boa Utilização dos Meios de Trabalho',
        rationale:
          'Determina que o trabalhador deve velar pela boa conservação e utilização adequada dos bens, viaturas, ferramentas e sistemas informáticos confiados pela empresa.',
      },
      {
        article: 'Artigo 282.º, alínea i) da LGT (Legislação Laboral Vigente)',
        title: 'Danos ou Abuso Grave sobre Bens e Equipamentos da Empresa',
        rationale:
          'Qualifica como falta disciplinar grave o uso abusivo ou provocação de prejuízo relevante sobre equipamentos, instalações ou instrumentos de trabalho.',
        isJustCauseProvision: true,
      },
    ],
    justCauseWeight: 2,
    questions: [
      'Possuía autorização expressa da chefia para utilizar o bem, viatura ou sistema nos termos relatados?',
      'Tem conhecimento das políticas internas de utilização de frota, equipamentos e sistemas informáticos?',
      'Que esclarecimento apresenta relativamente aos registos técnicos apurados pela empresa?',
    ],
  },
  {
    id: 'violacao_procedimentos_internos',
    family: 'obediencia_disciplina',
    keywords: [
      'regulamento interno', 'procedimento interno', 'protocolo interno', 'norma interna',
      'fardamento', 'uniforme', 'cracha', 'politica interna', 'nao cumpriu o procedimento',
      'incumprimento de norma',
    ],
    qualification: 'Inobservância das normas do Regulamento Interno e procedimentos operacionais obrigatórios',
    duty: 'dever de cumprimento rigoroso do Regulamento Interno e procedimentos operacionais da empresa (Artigo 84.º da Legislação Laboral Vigente)',
    articles: [
      {
        article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
        title: 'Cumprimento de Normas Internas e Disciplina Operacional',
        rationale:
          'Vincula o trabalhador à observância fiel dos regulamentos internos, instruções de serviço e regras organizativas da entidade empregadora.',
      },
    ],
    justCauseWeight: 1,
    questions: [
      'Tinha conhecimento do procedimento interno ou norma regulamentar aplicável à situação descrita?',
      'Por que motivo não observou os passos previstos no protocolo operacional da empresa?',
      'Existiu algum constrangimento operacional que tenha dificultado o cumprimento da norma?',
    ],
  },
];

export function getProceduralArticlesForContext(
  kind: 'warning' | 'abertura' | 'convocatoria' | 'entrevista' | 'acta' | 'relatorio' | 'decisao',
  opts?: { preventiveSuspension?: boolean; isDismissal?: boolean }
): LgtArticleCitation[] {
  const basePower: LgtArticleCitation = {
    article: 'Artigo 86.º da LGT (Legislação Laboral Vigente)',
    title: 'Titularidade do Poder Disciplinar',
    rationale:
      'Confere à entidade empregadora o poder disciplinar sobre os trabalhadores ao seu serviço enquanto vigorar a relação jurídico-laboral.',
  };

  if (kind === 'warning') {
    return [
      basePower,
      {
        article: 'Artigo 87.º, alínea b) e Artigo 88.º da LGT (Legislação Laboral Vigente)',
        title: 'Admoestação Registada (Advertência Escrita)',
        rationale:
          'Prevê a admoestação registada como medida disciplinar formal, dispensando entrevista prévia obrigatória sem prejuízo do registo fundamentado e comunicação escrita ao trabalhador.',
      },
      {
        article: 'Artigos 92.º e 93.º da LGT (Legislação Laboral Vigente)',
        title: 'Graduação e Ponderação Prévia da Medida',
        rationale:
          'Impõe proporcionalidade entre a gravidade da infracção, o grau de culpa, as circunstâncias do caso e o comportamento anterior do trabalhador.',
      },
      {
        article: 'Artigos 95.º e 96.º da LGT (Legislação Laboral Vigente)',
        title: 'Registo Disciplinar e Direito de Reclamação',
        rationale:
          'Regula o averbamento no processo individual do trabalhador e salvaguarda o seu direito de reclamação e impugnação nos termos legais.',
      },
    ];
  }

  const list: LgtArticleCitation[] = [basePower];

  if (kind === 'abertura') {
    list.push(
      {
        article: 'Artigo 101.º da LGT (Legislação Laboral Vigente)',
        title: 'Prazo de Caducidade (22 Dias Úteis)',
        rationale:
          'Determina que o procedimento disciplinar deve iniciar-se no prazo máximo de 22 dias úteis a contar do conhecimento da infracção e do seu autor pela entidade empregadora.',
      },
      {
        article: 'Artigo 88.º da LGT (Legislação Laboral Vigente)',
        title: 'Instauração e Formalidades do Procedimento Disciplinar',
        rationale:
          'Exige procedimento disciplinar escrito com descrição circunstanciada dos factos, qualificação jurídica preliminar e garantia de entrevista prévia para medidas superiores à admoestação.',
      }
    );
    if (opts?.preventiveSuspension) {
      list.push({
        article: 'Artigo 89.º da LGT (Legislação Laboral Vigente)',
        title: 'Suspensão Preventiva sem Perda de Salário-Base',
        rationale:
          'Permite a suspensão preventiva do trabalhador quando a sua permanência no local de trabalho se revele inconveniente para o funcionamento da empresa, mantendo-se o pagamento pontual do salário-base.',
      });
    }
  } else if (kind === 'convocatoria') {
    list.push(
      {
        article: 'Artigo 88.º da LGT (Legislação Laboral Vigente)',
        title: 'Convocatória Escrita e Nota de Culpa',
        rationale:
          'Exige notificação escrita com descrição detalhada dos factos imputados, respectiva qualificação jurídica, data, hora e local da entrevista.',
      },
      {
        article: 'Artigo 90.º da LGT (Legislação Laboral Vigente)',
        title: 'Prazo da Entrevista e Garantias de Defesa',
        rationale:
          'Assegura que a entrevista se realize com antecedência adequada para preparação da defesa, reconhecendo ao trabalhador o direito de se fazer acompanhar e arrolar até três testemunhas.',
      }
    );
  } else if (kind === 'entrevista' || kind === 'acta') {
    list.push({
      article: 'Artigo 90.º da LGT (Legislação Laboral Vigente)',
      title: 'Entrevista Disciplinar, Contraditório e Registo em Acta',
      rationale:
        'Consagra a audiência prévia obrigatória, o direito de defesa e acompanhamento do trabalhador, e a redução a escrito em acta das declarações e meios de prova apresentados.',
    });
  } else if (kind === 'relatorio') {
    list.push(
      {
        article: 'Artigos 87.º, 92.º e 93.º da LGT (Legislação Laboral Vigente)',
        title: 'Elenco de Medidas, Graduação e Ponderação Prévia',
        rationale:
          'Obriga à ponderação objectiva da gravidade dos factos, grau de culpa, consequências para a empresa e historial do trabalhador antes da escolha da medida disciplinar.',
      },
      {
        article: 'Artigo 91.º da LGT (Legislação Laboral Vigente)',
        title: 'Aplicação e Comunicação Escrita da Decisão Disciplinar',
        rationale:
          'Regula os prazos e a forma escrita obrigatória para a deliberação e notificação final após a conclusão da entrevista disciplinar.',
      }
    );
  } else if (kind === 'decisao') {
    list.push(
      {
        article: 'Artigos 87.º e 91.º da LGT (Legislação Laboral Vigente)',
        title: 'Deliberação e Notificação Escrita da Medida Disciplinar',
        rationale:
          'Impõe a comunicação escrita fundamentada da medida definitiva dentro do prazo legal após a realização da entrevista.',
      },
      {
        article: 'Artigos 92.º, 93.º, 94.º, 95.º e 96.º da LGT (Legislação Laboral Vigente)',
        title: 'Proporcionalidade, Execução, Registo e Direito de Reclamação',
        rationale:
          'Sustenta a ponderação proporcional da medida, regula o início da sua execução e averbamento, e assegura o direito de reclamação e impugnação pelo trabalhador.',
      }
    );
    if (opts?.isDismissal) {
      list.push({
        article: 'Artigos 281.º e 282.º da LGT (Legislação Laboral Vigente)',
        title: 'Despedimento Disciplinar por Justa Causa',
        rationale:
          'Fundamenta a cessação imediata do contrato de trabalho quando a gravidade da infracção torna prática e imediatamente impossível a subsistência do vínculo laboral.',
      });
    }
  }

  return list;
}

function splitFactsIntoNumberedPoints(rawFacts: string): string[] {
  const clean = (rawFacts || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const lines = clean
    .split(/\n+/)
    .map((l) => l.replace(/^\s*[-•*\d.)]+\s*/, '').trim())
    .filter((l) => l.length > 0);

  const points: string[] = [];
  for (const line of lines) {
    if (line.length > 220) {
      const sentences = line
        .split(/(?<=[.!?])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ0-9])/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 12);
      if (sentences.length > 1) {
        points.push(...sentences);
        continue;
      }
    }
    points.push(line);
  }

  return points.slice(0, 12);
}

function getPhaseDirective(
  cfg: LexinaAgentConfig,
  phaseOrKind: 'warning' | 'abertura' | 'convocatoria' | 'entrevista' | 'acta' | 'relatorio' | 'decisao'
): string {
  if (phaseOrKind === 'warning') return cfg.documentDirectives.warning.trim();
  if (phaseOrKind === 'abertura') return cfg.documentDirectives.abertura.trim();
  if (phaseOrKind === 'convocatoria') return cfg.documentDirectives.convocatoria.trim();
  if (phaseOrKind === 'entrevista' || phaseOrKind === 'acta') {
    return cfg.documentDirectives.entrevista_acta.trim();
  }
  return cfg.documentDirectives.relatorio_decisao.trim();
}

export function analyzeFactsForLgt(params: {
  category: string;
  factsText: string;
  phaseOrKind: 'warning' | 'abertura' | 'convocatoria' | 'entrevista' | 'acta' | 'relatorio' | 'decisao';
  severity?: string;
  preventiveSuspension?: boolean;
  isDismissal?: boolean;
  agentConfigOverride?: LexinaAgentConfig;
}): LegalFactAnalysis {
  const agentCfg = params.agentConfigOverride || getActiveLexinaAgentConfig();
  const combined = `${params.category || ''}\n${params.factsText || ''}`;
  const norm = normalize(combined);
  const normFactsOnly = normalize(params.factsText || '');
  const normCategoryOnly = normalize(params.category || '');

  // Extract structured concrete markers from user's factual narrative
  const dates = Array.from(
    new Set(
      (
        params.factsText.match(
          /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|dia\s+\d{1,2}(?:\s+de\s+[a-zçáéíóú]+)?)\b/gi
        ) || []
      ).map((d) => d.trim())
    )
  ).slice(0, 6);

  const amounts = Array.from(
    new Set(
      (
        params.factsText.match(
          /\b\d[\d.,\s]{1,18}\s*(?:kz|aoa|kwanzas?|usd|eur|€|\$)\b/gi
        ) || []
      ).map((a) => a.trim())
    )
  ).slice(0, 5);

  const absenceDays = Array.from(
    new Set(
      (
        params.factsText.match(
          /\b\d{1,3}\s*(?:dias?(?:\s+(?:uteis|úteis|seguidos|consecutivos|de\s+falta))?|faltas?|horas?)\b/gi
        ) || []
      ).map((a) => a.trim())
    )
  ).slice(0, 5);

  const quantities = Array.from(
    new Set(
      (
        params.factsText.match(
          /\b(?:um|uma|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove|dez|\d{1,4})\s+(?:caixas?|pacotes?|unidades?|volumes?|paletes?|litros?|sacos?|equipamentos?|b[óô]nus)\b/gi
        ) || []
      ).map((q) => q.trim())
    )
  ).slice(0, 6);

  const hasRecurrence =
    /(reinciden|novamente|repetid|reiterad|ja\s+advertid|anteriormente|segunda\s+vez|terceira\s+vez|varias\s+vezes)/.test(
      normFactsOnly
    );
  const occurredDuringVacation =
    /(de\s+ferias|em\s+gozo\s+de\s+ferias|durante\s+as\s+ferias|periodo\s+de\s+ferias)/.test(
      normFactsOnly
    );
  const involvesCommercialBenefitDiversion =
    /(?:bonus|promoc|desconto|campanha).*(?:reteve|apropri|em seu proprio nome|nome proprio|revend|beneficio proprio)|(?:em seu proprio nome|nome proprio).*(?:revend|reteve|bonus)/.test(
      normFactsOnly
    );
  const hasDamageOrRisk =
    /(prejuiz|dano|avaria|risco|perigo|acidente|lesao|perda|desfalque|reteve|apropri|desviou|furtou|roubou|burla|fraude|cliente\s+reclam)/.test(
      normFactsOnly
    );

  // Score built-in rules prioritizing actual factual narrative over dropdown category
  const scoredRules = LGT_12_23_RULES.map((rule) => {
    let factScore = 0;
    let catScore = 0;
    for (const kw of rule.keywords) {
      const weight = kw.includes(' ') ? 5 : 2;
      if (normFactsOnly.includes(kw)) {
        factScore += weight * 3;
      }
      if (normCategoryOnly.includes(kw)) {
        catScore += weight;
      }
    }
    if (rule.strongPatterns) {
      for (const pat of rule.strongPatterns) {
        if (pat.test(normFactsOnly)) {
          factScore += 14;
        }
      }
    }
    return { rule, factScore, catScore, score: factScore + catScore };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      if (a.factScore >= 6 && b.factScore === 0) return -1;
      if (b.factScore >= 6 && a.factScore === 0) return 1;
      return b.score - a.score;
    });

  const primaryEntry = scoredRules[0] || null;
  const primaryRule = primaryEntry?.rule || null;
  const primaryHasStrongFacts = (primaryEntry?.factScore ?? 0) >= 6;

  // Only attach a secondary rule if it belongs to a DIFFERENT legal family, has strong factual support
  // (>= 12 and at least 60% of the primary factual score), avoiding noisy cumulative over-qualification.
  const secondaryEntry =
    scoredRules.find(
      (item, idx) =>
        idx > 0 &&
        item.rule.family !== primaryRule?.family &&
        item.factScore >= 12 &&
        (!primaryHasStrongFacts || item.factScore >= (primaryEntry?.factScore ?? 0) * 0.6)
    ) || null;
  const secondaryRule = secondaryEntry?.rule || null;

  // Score active custom infraction rules configured in Lexina Agent settings
  const matchedCustomRules = (agentCfg.customRules || [])
    .filter((r) => r.active)
    .map((rule) => {
      const kws = rule.keywords
        .split(/[,;\n]+/)
        .map((k) => normalize(k).trim())
        .filter((k) => k.length >= 2);
      let score = 0;
      for (const kw of kws) {
        if (norm.includes(kw)) {
          score += kw.includes(' ') ? 4 : 2;
        }
      }
      return { rule, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => item.rule);

  const hasJustCauseIndicators =
    Boolean(params.isDismissal) ||
    (primaryRule ? primaryRule.justCauseWeight >= 3 : false) ||
    involvesCommercialBenefitDiversion ||
    (hasRecurrence && hasDamageOrRisk);

  // Only include Art. 282.º just-cause provisions when genuinely relevant (avoid over-citing on minor warnings)
  const includeJustCauseArticles =
    params.phaseOrKind !== 'warning'
      ? hasJustCauseIndicators || params.severity === 'Grave'
      : params.severity === 'Grave' && hasJustCauseIndicators;

  const substantiveArticles: LgtArticleCitation[] = [];
  const seenKey = new Set<string>();
  const pushArt = (art: LgtArticleCitation) => {
    if (art.isJustCauseProvision && !includeJustCauseArticles) return;
    const key = normalize(art.article).replace(/\s+/g, ' ');
    if (!seenKey.has(key)) {
      seenKey.add(key);
      substantiveArticles.push(art);
    }
  };

  if (agentCfg.legislationPriority === 'interno_reforcado') {
    matchedCustomRules.forEach((cr) => {
      if (cr.legalCitation) {
        pushArt({
          article: cr.legalCitation,
          title: cr.title,
          rationale:
            cr.guidance ||
            'Enquadramento específico definido nas directrizes internas da organização em conjugação com a Legislação Laboral Vigente.',
        });
      }
    });
  }

  if (primaryRule) {
    primaryRule.articles.forEach(pushArt);
  } else {
    pushArt({
      article: 'Artigo 84.º da LGT (Legislação Laboral Vigente)',
      title: 'Deveres Gerais do Trabalhador',
      rationale:
        'Impõe ao trabalhador o cumprimento diligente, leal e disciplinado das obrigações decorrentes do contrato de trabalho e do Regulamento Interno da empresa.',
    });
  }

  if (secondaryRule) {
    secondaryRule.articles.slice(0, 2).forEach(pushArt);
  }

  if (agentCfg.legislationPriority !== 'interno_reforcado') {
    matchedCustomRules.forEach((cr) => {
      if (cr.legalCitation) {
        pushArt({
          article: cr.legalCitation,
          title: cr.title,
          rationale:
            cr.guidance ||
            'Enquadramento específico definido nas directrizes internas da organização em conjugação com a Legislação Laboral Vigente.',
        });
      }
    });
  }

  const proceduralArticles = agentCfg.citeProceduralDeadlines
    ? getProceduralArticlesForContext(params.phaseOrKind, {
        preventiveSuspension: params.preventiveSuspension,
        isDismissal: params.isDismissal,
      })
    : [
        {
          article: 'Artigo 86.º da LGT (Legislação Laboral Vigente)',
          title: 'Titularidade do Poder Disciplinar',
          rationale:
            'Confere à entidade empregadora o poder disciplinar sobre os trabalhadores ao seu serviço enquanto vigorar o contrato de trabalho.',
        },
      ];

  const severityAssessment =
    params.severity === 'Grave' || hasJustCauseIndicators
      ? agentCfg.reasoningProfile === 'preventivo'
        ? 'gravidade disciplinar relevante, impondo verificação rigorosa do contraditório e ponderação proporcional antes de deliberação sancionatória severa'
        : 'elevada gravidade disciplinar, com lesão directa da relação de confiança e dos interesses legítimos da organização'
      : params.severity === 'Moderada' || hasRecurrence || hasDamageOrRisk
        ? 'gravidade moderada a relevante, atendendo ao risco operacional ou reiteração verificada'
        : 'infracção disciplinar com relevância correctiva, sujeita a ponderação proporcional Conforme Legislação Laboral Vigente';

  const baseQualification = primaryRule
    ? secondaryRule
      ? `${primaryRule.qualification}, em concurso com ${secondaryRule.qualification.toLowerCase()}`
      : primaryRule.qualification
    : 'Incumprimento dos deveres profissionais e normas internas de disciplina laboral';

  const infractionQualification =
    matchedCustomRules.length > 0
      ? `${matchedCustomRules[0].title} (${baseQualification.toLowerCase()})`
      : baseQualification;

  const dutyViolatedPt = primaryRule
    ? primaryRule.duty
    : 'deveres gerais de zelo, diligência, lealdade e cumprimento das normas internas (Artigo 84.º da Legislação Laboral Vigente)';

  const customLegislationMatches = agentCfg.includeCustomLegislation
    ? findRelevantLegislationExcerpts(combined, 3)
    : [];
  const customLegislationBlock =
    customLegislationMatches.length > 0
      ? customLegislationMatches
          .map((m) => {
            const refStr = m.diplomaRef ? ` (${m.diplomaRef})` : '';
            const artsStr =
              m.matchedArticles.length > 0
                ? ` — Disposições identificadas: ${m.matchedArticles.join(', ')}`
                : '';
            const excerptStr = m.excerpt ? `\n  *Excerto aplicável:* «${m.excerpt}»` : '';
            const linkStr = m.url ? `\n  *Referência oficial:* ${m.url}` : '';
            return `- **${m.title}${refStr}**${artsStr}${excerptStr}${linkStr}`;
          })
          .join('\n')
      : '';

  const structuredFactPoints = splitFactsIntoNumberedPoints(params.factsText);

  // Build focused, concrete legal reasoning paragraph (without generic robotic boilerplate)
  const articlesListFormatted =
    agentCfg.writingStyle === 'executivo_directo'
      ? substantiveArticles.map((a) => `- **${a.article}** — ${a.title}.`).join('\n')
      : substantiveArticles.map((a) => `- **${a.article} (${a.title}):** ${a.rationale}`).join('\n');

  const customRuleGuidanceBlock =
    matchedCustomRules.length > 0
      ? `**Directrizes Internas Aplicáveis ao Caso:**\n${matchedCustomRules
          .map((cr) => {
            const meas = cr.recommendedMeasure ? ` *(Medida de referência: ${cr.recommendedMeasure})*` : '';
            return `- **${cr.title}:** ${cr.guidance || cr.legalCitation}${meas}`;
          })
          .join('\n')}`
      : '';

  const lgtSection = [
    `**Normas Substantivas Aplicáveis (Conforme Legislação Laboral Vigente):**`,
    articlesListFormatted,
  ].join('\n\n');

  const customLegSection = customLegislationBlock
    ? `**Legislação Complementar / Normas Internas Carregadas pela Organização:**\n${customLegislationBlock}`
    : '';

  const proceduralSection =
    proceduralArticles.length > 0
      ? `**Normas Procedimentais Aplicáveis à Presente Peça:**\n${proceduralArticles
          .map((a) =>
            agentCfg.writingStyle === 'executivo_directo'
              ? `- **${a.article}** — ${a.title}.`
              : `- **${a.article} (${a.title}):** ${a.rationale}`
          )
          .join('\n')}`
      : '';

  const justCauseNotice =
    agentCfg.highlightJustCauseThresholds && includeJustCauseArticles && hasJustCauseIndicators
      ? '**Relevância para Efeitos de Justa Causa (Artigos 281.º e 282.º da Legislação Laboral Vigente):** Pela natureza da violação do dever de confiança e pelo desvalor da conduta, os factos situam-se no patamar de infracção disciplinar grave, exigindo rigor absoluto na instrução probatória e na observância integral do contraditório (Artigos 88.º a 93.º).'
      : '';

  const phaseDirective = getPhaseDirective(agentCfg, params.phaseOrKind);
  const agentDirectiveApplied = [agentCfg.masterInstructions, phaseDirective]
    .filter((s) => s && s.trim().length > 0)
    .join(' ');

  const hasCriminalOrCivilTrigger =
    /(furto|roubo|burla|peculato|apropri|desvio\s+de\s+(?:valor|dinheiro|mercadoria|fundo)|desfalque|falsific|adulter|suborno|corrup|agress|ofensa\s+corporal|ameaca\s+grave|sabotagem|destruic|dano\s+(?:material|patrimonial)|quebra\s+de\s+sigilo|violacao\s+de\s+segredo|retencao\s+indevida|prejuizo)/.test(
      norm
    );

  const hasCivilDamageOnlyTrigger =
    !hasCriminalOrCivilTrigger && (amounts.length > 0 || hasDamageOrRisk);

  const criminalCivilQualificationPt = hasCriminalOrCivilTrigger
    ? `**Eventual Responsabilidade Civil e Criminal Autónoma (Código Civil e Código Penal Angolano):** Atendendo à natureza dos factos descritos — que evidenciam potenciais indícios de lesão patrimonial grave, falsificação ou ofensa à integridade/confiança tuteladas pela lei geral —, importa ressalvar que a acção disciplinar é jurídica e procedimentalmente autónoma face às instâncias judicial civil e criminal. Sem prejuízo da presunção de inocência, o apuramento de prejuízos efectivos pode fundamentar o **dever civil de indemnização e restituição integral dos danos** causados à entidade empregadora (Responsabilidade Civil), bem como eventual **participação criminal às autoridades competentes** caso os indícios preencham tipo legal de crime previsto no Código Penal e na legislação complementar aplicável.`
    : hasCivilDamageOnlyTrigger
      ? `**Ressalva quanto a Eventuais Prejuízos Patrimoniais (Responsabilidade Civil):** Caso se comprove a existência de danos patrimoniais ou prejuízos financeiros imputáveis a conduta dolosa ou gravemente culposa do trabalhador, a apreciação disciplinar não prejudica o eventual apuramento da obrigação de reparação ou restituição civil nos termos do Código Civil e da Legislação Laboral Vigente.`
      : undefined;

  const reasoningBlocks: string[] = [];

  if (agentCfg.legislationPriority === 'interno_reforcado') {
    if (customLegSection) reasoningBlocks.push(customLegSection);
    if (customRuleGuidanceBlock) reasoningBlocks.push(customRuleGuidanceBlock);
    reasoningBlocks.push(lgtSection);
  } else {
    reasoningBlocks.push(lgtSection);
    if (customRuleGuidanceBlock) reasoningBlocks.push(customRuleGuidanceBlock);
    if (customLegSection) reasoningBlocks.push(customLegSection);
  }

  if (criminalCivilQualificationPt) reasoningBlocks.push(criminalCivilQualificationPt);
  if (proceduralSection) reasoningBlocks.push(proceduralSection);
  if (justCauseNotice) reasoningBlocks.push(justCauseNotice);

  if (agentCfg.writingStyle === 'detalhado_analitico' && phaseDirective) {
    reasoningBlocks.push(`**Directriz Específica da Peça:** ${phaseDirective}`);
  }

  const legalReasoningParagraph = reasoningBlocks.filter(Boolean).join('\n\n');

  const proportionalityParagraph = agentCfg.includeProportionalityMatrix
    ? `Nos termos dos **Artigos 92.º e 93.º da LGT (Legislação Laboral Vigente)**, a determinação da medida disciplinar exige ponderação objectiva e proporcional da gravidade da infracção (${severityAssessment}), do grau de culpa verificado, ${
        hasDamageOrRisk
          ? 'das consequências patrimoniais, comerciais ou operacionais produzidas'
          : 'do impacto sobre a disciplina e o normal funcionamento do serviço'
      }, bem como ${
        hasRecurrence
          ? 'da reiteração de conduta reportada nos autos'
          : 'da antiguidade, da conduta processual e dos antecedentes disciplinares do trabalhador'
      }.`
    : `A adequação da medida disciplinar observa estritamente os critérios de graduação e ponderação prévia previstos nos **Artigos 92.º e 93.º da LGT (Legislação Laboral Vigente)**.`;

  const tailoredQuestions: string[] = [
    'Toma inteiro conhecimento dos factos imputados e das disposições da Legislação Laboral Vigente indicadas na convocatória?',
  ];
  if (primaryRule) {
    tailoredQuestions.push(...primaryRule.questions);
  }
  if (secondaryRule) {
    tailoredQuestions.push(secondaryRule.questions[0]);
  }
  if (matchedCustomRules.length > 0) {
    tailoredQuestions.push(
      `Relativamente à norma interna aplicável («${matchedCustomRules[0].title}»), tinha conhecimento prévio do procedimento em vigor na empresa?`
    );
  }
  if (amounts.length > 0) {
    tailoredQuestions.push(
      `Relativamente aos valores referidos nos factos (${amounts.join(', ')}), que esclarecimento ou comprovativo documental apresenta?`
    );
  }
  if (hasRecurrence) {
    tailoredQuestions.push(
      'Face às chamadas de atenção ou ocorrências anteriores referidas na participação, por que razão voltou a verificar-se esta conduta?'
    );
  }
  tailoredQuestions.push(
    'Deseja juntar documentos comprovativos, requerer alguma diligência instrutória ou arrolar testemunhas em sua defesa?'
  );

  return {
    primaryRuleId: primaryRule?.id || 'geral',
    infractionQualification,
    dutyViolatedPt,
    substantiveArticles,
    proceduralArticles,
    structuredFactPoints,
    extractedIndicators: {
      dates,
      amounts,
      absenceDays,
      quantities,
      hasRecurrence,
      hasDamageOrRisk,
      hasJustCauseIndicators,
      occurredDuringVacation,
      involvesCommercialBenefitDiversion,
      severityAssessment,
    },
    legalReasoningParagraph,
    proportionalityParagraph,
    tailoredQuestions: Array.from(new Set(tailoredQuestions)).slice(0, 7),
    customLegislationMatches,
    customLegislationBlock,
    matchedCustomRules,
    criminalCivilQualificationPt,
    hasCriminalOrCivilRisk: Boolean(hasCriminalOrCivilTrigger),
    agentProfileApplied: agentCfg.reasoningProfile,
    agentDirectiveApplied,
  };
}
