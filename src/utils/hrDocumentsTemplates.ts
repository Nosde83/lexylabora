import type {
  CompanySettings,
  Employee,
  HrDocumentCategory,
  HrDocumentType,
} from '../types';
import { resolveDistinctSignerLines } from './documentSignatureSanitizer';
import { formatSalaryNumericAndWordsKz } from './numberToWordsPt';

export interface HrDocumentFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  inputType?: 'text' | 'date' | 'number' | 'textarea';
}

export interface HrDocumentTemplateMeta {
  type: HrDocumentType;
  category: HrDocumentCategory;
  title: string;
  shortDesc: string;
  prefix: string;
  requiresEmployee: boolean;
  includeWorkerReceipt: boolean;
  extraFields: HrDocumentFieldSpec[];
}

export const HR_DOCUMENT_CATEGORIES: Array<{
  id: 'all' | HrDocumentCategory;
  label: string;
}> = [
  { id: 'all', label: 'Todos (32)' },
  { id: 'declaracoes', label: 'Declarações & Certificados' },
  { id: 'comunicacao', label: 'Comunicações' },
  { id: 'carreira', label: 'Férias & Mobilidade' },
  { id: 'contratual', label: 'Contratos & Admissão' },
  { id: 'disciplinar_rh', label: 'Cessação & Registos' },
];

export const HR_DOCUMENT_CATALOG: HrDocumentTemplateMeta[] = [
  {
    type: 'comunicado',
    category: 'comunicacao',
    title: 'Comunicado Interno',
    shortDesc: 'Aviso institucional dirigido a colaboradores, equipas ou departamentos.',
    prefix: 'COM',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Destinatários / Abrangência', placeholder: 'Ex.: Todos os Trabalhadores / Direcção Operacional' },
      { key: 'subject', label: 'Assunto do Comunicado', placeholder: 'Ex.: Alteração de horário de expediente' },
      { key: 'effectiveDate', label: 'Data de Entrada em Vigor', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Pontos Principais / Conteúdo', placeholder: 'Descreva a deliberação ou orientação a comunicar...', inputType: 'textarea' },
    ],
  },
  {
    type: 'circular',
    category: 'comunicacao',
    title: 'Circular Administrativa',
    shortDesc: 'Norma operacional ou directiva interna de cumprimento obrigatório.',
    prefix: 'CIR',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Departamentos / Unidades', placeholder: 'Ex.: Todas as Direcções e Chefias Intermédias' },
      { key: 'subject', label: 'Assunto da Circular', placeholder: 'Ex.: Procedimento de controlo de assiduidade e férias' },
      { key: 'effectiveDate', label: 'Vigência a Partir de', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Directivas / Normas', placeholder: 'Indique as regras e procedimentos a observar...', inputType: 'textarea' },
    ],
  },
  {
    type: 'declaracao_trabalho',
    category: 'declaracoes',
    title: 'Declaração de Serviço',
    shortDesc: 'Comprova o vínculo laboral, função, horário de trabalho e salário base mensal (numérico e por extenso).',
    prefix: 'DTR',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'salaryOverride', label: 'Salário Base Mensal (Kz — opcional, substitui o da ficha)', placeholder: 'Ex.: 250.000,00' },
      { key: 'workSchedule', label: 'Horário / Regime de Trabalho (opcional)', placeholder: 'Ex.: de segunda-feira à sexta-feira, com descanso nos finais de semana e feriados' },
      { key: 'purpose', label: 'Finalidade / Entidade Destinatária (opcional)', placeholder: 'Opcional — deixar em branco para o texto padrão da Declaração de Serviço' },
      { key: 'details', label: 'Observações Adicionais (opcional)', placeholder: 'Informações complementares a incluir na declaração...', inputType: 'textarea' },
    ],
  },
  {
    type: 'certificado_trabalho',
    category: 'declaracoes',
    title: 'Certificado de Trabalho',
    shortDesc: 'Documento formal que certifica o tempo de serviço e funções exercidas.',
    prefix: 'CTR',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'endDate', label: 'Data de Cessação (se aplicável)', placeholder: '', inputType: 'date' },
      { key: 'performanceNote', label: 'Apreciação de Desempenho (opcional)', placeholder: 'Ex.: Exerceu a sua função com zelo e dedicação.' },
    ],
  },
  {
    type: 'declaracao_rendimento',
    category: 'declaracoes',
    title: 'Declaração de Rendimentos',
    shortDesc: 'Declara salário base, subsídios mensais e rendimento bruto do trabalhador.',
    prefix: 'DRN',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'allowances', label: 'Subsídios Mensais (Kz)', placeholder: 'Ex.: Alimentação 45.000 Kz; Transporte 30.000 Kz' },
      { key: 'grossTotal', label: 'Rendimento Mensal Bruto Total (Kz)', placeholder: 'Ex.: 425.000,00 Kz' },
      { key: 'purpose', label: 'Finalidade', placeholder: 'Ex.: Abertura de crédito / Fins fiscais e administrativos' },
    ],
  },
  {
    type: 'declaracao_bancaria',
    category: 'declaracoes',
    title: 'Declaração para Efeitos Bancários',
    shortDesc: 'Dirigida a instituições bancárias para abertura de conta ou crédito.',
    prefix: 'DBN',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'bankName', label: 'Banco Destinatário', placeholder: 'Ex.: Banco BAI / BFA / BIC / Banco Sol' },
      { key: 'grossTotal', label: 'Rendimento Mensal Líquido/Bruto (Kz)', placeholder: 'Ex.: 380.000,00 Kz' },
      { key: 'purpose', label: 'Finalidade Bancária', placeholder: 'Ex.: Domiciliação de salário / Solicitação de crédito pessoal' },
    ],
  },
  {
    type: 'declaracao_visto',
    category: 'declaracoes',
    title: 'Declaração para Efeitos de Visto / Viagem',
    shortDesc: 'Confirma vínculo laboral e autorização de ausência para pedido de visto.',
    prefix: 'DVS',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'embassy', label: 'Embaixada / Consulado Destinatário', placeholder: 'Ex.: Consulado Geral de Portugal em Luanda' },
      { key: 'destination', label: 'País / Cidade de Destino', placeholder: 'Ex.: Lisboa, Portugal' },
      { key: 'startDate', label: 'Data de Partida', placeholder: '', inputType: 'date' },
      { key: 'endDate', label: 'Data de Regresso', placeholder: '', inputType: 'date' },
    ],
  },
  {
    type: 'guia_ferias',
    category: 'carreira',
    title: 'Guia de Férias',
    shortDesc: 'Autorização formal do período de gozo de férias anuais e data de regresso.',
    prefix: 'GFR',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'referenceYear', label: 'Ano de Referência das Férias', placeholder: String(new Date().getFullYear()) },
      { key: 'daysCount', label: 'Número de Dias Úteis', placeholder: '22', inputType: 'number' },
      { key: 'startDate', label: 'Data de Início', placeholder: '', inputType: 'date' },
      { key: 'endDate', label: 'Data de Término', placeholder: '', inputType: 'date' },
      { key: 'returnDate', label: 'Data de Apresentação ao Serviço', placeholder: '', inputType: 'date' },
    ],
  },
  {
    type: 'transferencia',
    category: 'carreira',
    title: 'Nota / Despacho de Transferência',
    shortDesc: 'Formaliza mudança de local de trabalho, unidade orgânica ou departamento.',
    prefix: 'TRF',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'newDepartment', label: 'Novo Departamento / Unidade', placeholder: 'Ex.: Direcção Comercial — Filial Benguela' },
      { key: 'newLocation', label: 'Novo Local de Trabalho', placeholder: 'Ex.: Lobito / Benguela' },
      { key: 'effectiveDate', label: 'Data de Produção de Efeitos', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Fundamentação / Condições', placeholder: 'Ex.: Necessidades de serviço e reforço operacional...', inputType: 'textarea' },
    ],
  },
  {
    type: 'promocao',
    category: 'carreira',
    title: 'Carta / Despacho de Promoção',
    shortDesc: 'Comunica progressão de carreira, nova categoria/função e actualização salarial.',
    prefix: 'PRM',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'newRole', label: 'Nova Função / Cargo', placeholder: 'Ex.: Chefe de Secção de Operações' },
      { key: 'newCategory', label: 'Nova Categoria Profissional', placeholder: 'Ex.: Técnico Superior Nível II' },
      { key: 'newSalary', label: 'Novo Salário Base (Kz)', placeholder: 'Ex.: 480.000,00 Kz' },
      { key: 'effectiveDate', label: 'Data de Entrada em Vigor', placeholder: '', inputType: 'date' },
    ],
  },
  {
    type: 'guia_marcha',
    category: 'carreira',
    title: 'Guia de Marcha / Deslocação em Serviço',
    shortDesc: 'Credencial oficial para deslocação profissional temporária fora da sede.',
    prefix: 'GMR',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'destination', label: 'Destino da Missão', placeholder: 'Ex.: Huambo / Lubango' },
      { key: 'startDate', label: 'Data de Saída', placeholder: '', inputType: 'date' },
      { key: 'endDate', label: 'Data Prevista de Regresso', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Objectivo da Missão & Meios', placeholder: 'Ex.: Auditoria operacional e formação da equipa local...', inputType: 'textarea' },
    ],
  },
  {
    type: 'proposta_trabalho',
    category: 'contratual',
    title: 'Proposta de Trabalho',
    shortDesc: 'Carta-oferta formal com função, remuneração, benefícios e data de início.',
    prefix: 'PRP',
    requiresEmployee: false,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'candidateName', label: 'Nome do Candidato (se não estiver na base)', placeholder: 'Nome completo do candidato' },
      { key: 'newRole', label: 'Função Proposta', placeholder: 'Ex.: Analista Financeiro Sénior' },
      { key: 'newSalary', label: 'Salário Base Proposto (Kz)', placeholder: 'Ex.: 400.000,00 Kz' },
      { key: 'startDate', label: 'Data Prevista de Início', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Regalias e Condições', placeholder: 'Ex.: Subsídio de alimentação, seguro de saúde, contrato por tempo indeterminado...', inputType: 'textarea' },
    ],
  },
  {
    type: 'contrato_trabalho',
    category: 'contratual',
    title: 'Contrato de Trabalho',
    shortDesc: 'Minuta completa de contrato individual conforme a Legislação Laboral Vigente.',
    prefix: 'CNT',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'contractDuration', label: 'Modalidade / Duração', placeholder: 'Ex.: Tempo Indeterminado / Tempo Determinado (12 meses)' },
      { key: 'probationPeriod', label: 'Período Experimental', placeholder: 'Ex.: 60 dias' },
      { key: 'workSchedule', label: 'Horário de Trabalho', placeholder: 'Ex.: Segunda a Sexta, das 08h00 às 17h00 (40h semanais)' },
      { key: 'details', label: 'Cláusulas Específicas / Subsídios', placeholder: 'Ex.: Subsídio de alimentação e transporte conforme política interna...', inputType: 'textarea' },
    ],
  },
  {
    type: 'adenda_contrato',
    category: 'contratual',
    title: 'Adenda ao Contrato de Trabalho',
    shortDesc: 'Altera cláusulas contratuais (salário, função, horário ou local) por mútuo acordo.',
    prefix: 'ADN',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'clauseChanged', label: 'Cláusulas Objecto de Alteração', placeholder: 'Ex.: Cláusula 3.ª (Função) e Cláusula 5.ª (Remuneração)' },
      { key: 'effectiveDate', label: 'Data de Produção de Efeitos', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Nova Redacção / Condições Acordadas', placeholder: 'Descreva claramente as novas condições contratuais...', inputType: 'textarea' },
    ],
  },
  {
    type: 'ficha_trabalhador',
    category: 'contratual',
    title: 'Ficha Individual do Trabalhador',
    shortDesc: 'Registo cadastral completo do colaborador para arquivo físico de Recursos Humanos.',
    prefix: 'FCH',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'emergencyContact', label: 'Contacto de Emergência', placeholder: 'Ex.: Nome do familiar — +244 9XX XXX XXX' },
      { key: 'bankIban', label: 'IBAN para Processamento Salarial', placeholder: 'AO06 ...' },
      { key: 'details', label: 'Observações de Cadastro', placeholder: 'Habilitações literárias, dependentes ou notas de RH...', inputType: 'textarea' },
    ],
  },
  {
    type: 'termo_equipamento',
    category: 'contratual',
    title: 'Termo de Entrega de Equipamento / Bens',
    shortDesc: 'Registo de responsabilidade sobre computadores, viaturas, telemóveis ou ferramentas.',
    prefix: 'TEQ',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'equipmentList', label: 'Lista de Bens / Números de Série', placeholder: 'Ex.: Portátil HP ProBook 450 (S/N: XXXX), Telemóvel Corporativo, Cartão de Acesso...', inputType: 'textarea' },
      { key: 'condition', label: 'Estado de Conservação', placeholder: 'Ex.: Novo / Em perfeito estado de funcionamento' },
    ],
  },
  {
    type: 'acordo_confidencialidade',
    category: 'contratual',
    title: 'Acordo de Confidencialidade e Sigilo',
    shortDesc: 'Compromisso de protecção de informação estratégica, dados pessoais e sigilo profissional.',
    prefix: 'NDA',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'scope', label: 'Âmbito da Informação Protegida', placeholder: 'Ex.: Dados de clientes, código-fonte, tabelas comerciais e documentação jurídica' },
      { key: 'postTermMonths', label: 'Vigência Após Cessação (meses)', placeholder: '24', inputType: 'number' },
    ],
  },
  {
    type: 'auto_abandono',
    category: 'disciplinar_rh',
    title: 'Auto de Abandono de Trabalho',
    shortDesc: 'Certifica ausências injustificadas prolongadas e ausência de comunicação do trabalhador.',
    prefix: 'AAB',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'startDate', label: 'Data de Início das Ausências', placeholder: '', inputType: 'date' },
      { key: 'absenceDays', label: 'Total de Dias Úteis Consecutivos Ausente', placeholder: '10', inputType: 'number' },
      { key: 'contactAttempts', label: 'Diligências de Contacto Realizadas', placeholder: 'Ex.: Tentativas telefónicas e notificações escritas sem resposta...', inputType: 'textarea' },
    ],
  },
  {
    type: 'aceitacao_demissao',
    category: 'disciplinar_rh',
    title: 'Carta de Aceitação de Demissão',
    shortDesc: 'Resposta formal da empresa à carta de demissão apresentada pelo trabalhador.',
    prefix: 'ADM',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'resignationDate', label: 'Data da Carta de Demissão Recebida', placeholder: '', inputType: 'date' },
      { key: 'endDate', label: 'Último Dia Efectivo de Trabalho', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Instruções de Entrega & Fecho de Contas', placeholder: 'Ex.: Entrega de bens da empresa até ao último dia útil e liquidação de contas finais...', inputType: 'textarea' },
    ],
  },
  {
    type: 'acordo_mutuo_cessacao',
    category: 'disciplinar_rh',
    title: 'Acordo de Cessação por Mútuo Acordo',
    shortDesc: 'Termo bilateral de revogação do contrato de trabalho com condições acordadas.',
    prefix: 'AMC',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'endDate', label: 'Data Efectiva de Cessação', placeholder: '', inputType: 'date' },
      { key: 'compensationAmount', label: 'Compensação Acordada (Kz)', placeholder: 'Ex.: 500.000,00 Kz (opcional)' },
      { key: 'details', label: 'Condições de Liquidação e Quitação', placeholder: 'Ex.: Pagamento por transferência bancária até 5 dias úteis após a assinatura...', inputType: 'textarea' },
    ],
  },
  {
    type: 'oficio',
    category: 'comunicacao',
    title: 'Ofício Institucional',
    shortDesc: 'Correspondência oficial dirigida a entidades externas, instituições públicas ou parceiros.',
    prefix: 'OFC',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Entidade / Destinatário Oficial', placeholder: 'Ex.: Inspecção Geral do Trabalho (IGT) / INSS / Direcção Provincial' },
      { key: 'subject', label: 'Assunto do Ofício', placeholder: 'Ex.: Envio de documentação comprovativa / Pedido de informação' },
      { key: 'referenceRef', label: 'Nossa / Vossa Referência (opcional)', placeholder: 'Ex.: Ref.ª IGT/2026/045' },
      { key: 'details', label: 'Exposição e Pedido', placeholder: 'Descreva com clareza os factos, fundamentos e solicitação oficial...', inputType: 'textarea' },
    ],
  },
  {
    type: 'memorando',
    category: 'comunicacao',
    title: 'Memorando Interno',
    shortDesc: 'Comunicação formal entre direcções, chefias e departamentos internos.',
    prefix: 'MEM',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Para (Direcção / Chefia / Colaborador)', placeholder: 'Ex.: Direcção Financeira / Chefia de Operações' },
      { key: 'subject', label: 'Assunto do Memorando', placeholder: 'Ex.: Alinhamento sobre plano de férias e turnos' },
      { key: 'effectiveDate', label: 'Prazo / Data Limite (opcional)', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Conteúdo e Orientações', placeholder: 'Descreva os pontos objectivos e acções esperadas...', inputType: 'textarea' },
    ],
  },
  {
    type: 'informacao_servico',
    category: 'comunicacao',
    title: 'Informação de Serviço',
    shortDesc: 'Nota informativa técnica para submissão de factos ou propostas à Direcção.',
    prefix: 'INF',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Submetido a (Órgão / Director)', placeholder: 'Ex.: Exmo. Sr. Director Geral' },
      { key: 'subject', label: 'Assunto da Informação', placeholder: 'Ex.: Ponto de situação do efectivo e assiduidade mensal' },
      { key: 'details', label: 'Exposição Técnica e Proposta', placeholder: 'Apresente o enquadramento factual, análise e recomendação para despacho...', inputType: 'textarea' },
    ],
  },
  {
    type: 'declaracao_antiguidade',
    category: 'declaracoes',
    title: 'Declaração de Antiguidade',
    shortDesc: 'Certifica a data exacta de admissão e o tempo efectivo de serviço do trabalhador.',
    prefix: 'ANT',
    requiresEmployee: true,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'purpose', label: 'Finalidade / Entidade Destinatária', placeholder: 'Ex.: Concurso interno / Entidade bancária / Fins legais convenientes' },
      { key: 'details', label: 'Períodos ou Notas Complementares (opcional)', placeholder: 'Ex.: Sem interrupções contratuais registadas até à presente data...', inputType: 'textarea' },
    ],
  },
  {
    type: 'alteracao_horario',
    category: 'carreira',
    title: 'Alteração de Horário de Trabalho',
    shortDesc: 'Comunicação ou acordo formal de ajustamento de horário ou escala de turnos.',
    prefix: 'HOR',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'previousSchedule', label: 'Horário Actual', placeholder: 'Ex.: Segunda a Sexta, das 08h00 às 17h00' },
      { key: 'newSchedule', label: 'Novo Horário / Escala', placeholder: 'Ex.: Segunda a Sexta, das 07h30 às 16h30 (1h intervalo)' },
      { key: 'effectiveDate', label: 'Data de Início de Vigência', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Fundamentação Operacional', placeholder: 'Motivo organizacional ou pedido fundamentado do trabalhador...', inputType: 'textarea' },
    ],
  },
  {
    type: 'notificacao_ausencia',
    category: 'disciplinar_rh',
    title: 'Notificação de Ausência / Falta Injustificada',
    shortDesc: 'Interpelação formal solicitando justificação documental de faltas registadas.',
    prefix: 'AUS',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'startDate', label: 'Data de Início das Faltas', placeholder: '', inputType: 'date' },
      { key: 'absenceDays', label: 'N.º de Dias de Ausência', placeholder: 'Ex.: 3' },
      { key: 'deadlineDays', label: 'Prazo para Justificação (dias úteis)', placeholder: 'Ex.: 5' },
      { key: 'details', label: 'Registos e Observações', placeholder: 'Detalhe os dias exactos e a ausência de comunicação prévia à chefia...', inputType: 'textarea' },
    ],
  },
  {
    type: 'relatorio_avaliacao',
    category: 'carreira',
    title: 'Relatório de Avaliação de Desempenho',
    shortDesc: 'Registo formal de avaliação periódica, metas atingidas e plano de melhoria.',
    prefix: 'AVD',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'period', label: 'Período Avaliado', placeholder: 'Ex.: 1.º Semestre de 2026 / Período Experimental' },
      { key: 'rating', label: 'Classificação Global', placeholder: 'Ex.: Bom / Muito Bom / Satisfatório / Necessita Melhoria' },
      { key: 'strengths', label: 'Pontos Fortes Observados', placeholder: 'Principais competências e resultados demonstrados...', inputType: 'textarea' },
      { key: 'details', label: 'Áreas de Melhoria e Recomendações', placeholder: 'Metas, formação recomendada ou decisão sobre continuidade...', inputType: 'textarea' },
    ],
  },
  {
    type: 'parecer_rh',
    category: 'comunicacao',
    title: 'Parecer Técnico de Recursos Humanos',
    shortDesc: 'Análise fundamentada de RH sobre questão laboral, administrativa ou contratual.',
    prefix: 'PRH',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Dirigido a (Órgão Decisor)', placeholder: 'Ex.: Direcção Geral / Conselho de Administração' },
      { key: 'subject', label: 'Objecto do Parecer', placeholder: 'Ex.: Enquadramento contratual / Pedido de licença / Reclassificação' },
      { key: 'details', label: 'Factos, Enquadramento e Recomendação', placeholder: 'Descreva a questão submetida, evidências e conclusão técnica de RH...', inputType: 'textarea' },
    ],
  },
  {
    type: 'requisicao',
    category: 'contratual',
    title: 'Requisição Interna / de Pessoal',
    shortDesc: 'Pedido formal de recrutamento, reforço de equipa ou recursos administrativos.',
    prefix: 'REQ',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'department', label: 'Departamento Requisitante', placeholder: 'Ex.: Operações / Logística / Contabilidade' },
      { key: 'subject', label: 'Função / Objecto Requisitado', placeholder: 'Ex.: Contratação de 1 Técnico de Manutenção' },
      { key: 'effectiveDate', label: 'Data Prevista de Necessidade', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Justificação e Requisitos', placeholder: 'Perfil exigido, enquadramento orçamental e fundamentação da necessidade...', inputType: 'textarea' },
    ],
  },
  {
    type: 'despacho_administrativo',
    category: 'comunicacao',
    title: 'Despacho Administrativo',
    shortDesc: 'Deliberação formal da Direcção ou Administração sobre assunto laboral ou interno.',
    prefix: 'DSP',
    requiresEmployee: false,
    includeWorkerReceipt: false,
    extraFields: [
      { key: 'audience', label: 'Abrangência / Interessado(s)', placeholder: 'Ex.: Direcção de Recursos Humanos e Trabalhador interessado' },
      { key: 'subject', label: 'Assunto do Despacho', placeholder: 'Ex.: Autorização de licença sem retribuição / Nomeação interina' },
      { key: 'effectiveDate', label: 'Data de Produção de Efeitos', placeholder: '', inputType: 'date' },
      { key: 'details', label: 'Fundamentação e Decisão', placeholder: 'Indique os considerandos e a determinação expressa do despacho...', inputType: 'textarea' },
    ],
  },
  {
    type: 'pedido_esclarecimento',
    category: 'disciplinar_rh',
    title: 'Pedido de Esclarecimentos Escritos',
    shortDesc: 'Diligência prévia imparcial para audição escrita do trabalhador antes de qualificação disciplinar.',
    prefix: 'ESC',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'incidentDate', label: 'Data da Ocorrência', placeholder: '', inputType: 'date' },
      { key: 'deadlineDays', label: 'Prazo de Resposta (dias úteis)', placeholder: 'Ex.: 3' },
      { key: 'details', label: 'Factos a Esclarecer (redacção neutra)', placeholder: 'Descreva objectivamente o episódio sem juízos antecipados de culpa...', inputType: 'textarea' },
    ],
  },
  {
    type: 'comunicacao_arquivamento',
    category: 'disciplinar_rh',
    title: 'Comunicação de Arquivamento de Processo',
    shortDesc: 'Notifica formalmente o trabalhador do encerramento e arquivamento sem aplicação de sanção.',
    prefix: 'ARQ',
    requiresEmployee: true,
    includeWorkerReceipt: true,
    extraFields: [
      { key: 'processRef', label: 'Referência do Processo / Diligência', placeholder: 'Ex.: PD-2026-004' },
      { key: 'details', label: 'Fundamento do Arquivamento', placeholder: 'Ex.: Acolhimento das justificações apresentadas / Insuficiência de indícios de infracção...', inputType: 'textarea' },
    ],
  },
];

export function getHrDocumentMeta(type: HrDocumentType): HrDocumentTemplateMeta {
  return HR_DOCUMENT_CATALOG.find((item) => item.type === type) || HR_DOCUMENT_CATALOG[0];
}

function formatDateLongPt(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '____/____/______';
  const months = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} de ${months[(m || 1) - 1] || 'Janeiro'} de ${y}`;
}

function formatDateShortPt(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '____/____/______';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function formatKz(amount?: number): string {
  if (!amount || !Number.isFinite(amount)) return 'a confirmar conforme recibo salarial';
  return `${amount.toLocaleString('pt-AO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Kz`;
}

function formatKzInput(raw?: string, fallback?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return fallback || '';
  if (/(kz|aoa|usd|eur)/i.test(clean)) return clean;
  return `${clean} Kz`;
}

export function generateHrDocumentDraft(params: {
  docType: HrDocumentType;
  code: string;
  issueDate: string;
  company: CompanySettings;
  employee: Employee | null;
  recipientName: string;
  extra: Record<string, string>;
}): string {
  const { docType, code, issueDate, company, employee, recipientName, extra } = params;
  const companyName = company.companyName || 'Entidade Empregadora';
  const companyNif = company.nif || 'N/D';
  const companyCity = company.city || 'Luanda';
  const companyAddress = company.address || companyCity;
  const repName = company.legalRepresentative || 'A Direcção Geral / Recursos Humanos';
  const repRole = company.legalRepresentativeRole || 'Representante Legal da Empresa';
  const distinctRep = resolveDistinctSignerLines(repName, repRole);
  const dateLong = formatDateLongPt(issueDate);
  const dateShort = formatDateShortPt(issueDate);

  const empName = employee?.fullName || extra.candidateName || recipientName || '[Nome do Trabalhador]';
  const empMec = employee?.mecNumber || 'N/D';
  const empRole = employee?.role || extra.newRole || '[Função]';
  const empCategory = employee?.category || '[Categoria Profissional]';
  const empDept = employee?.department || '[Departamento]';
  const empBi = employee?.biNumber || '[N.º do BI]';
  const empNif = employee?.nif || '[NIF]';
  const empInss = employee?.inssNumber || '[N.º INSS]';
  const empAdmission = employee?.admissionDate ? formatDateShortPt(employee.admissionDate) : '[Data de Admissão]';
  const empContract = employee?.contractType || 'Tempo Indeterminado';
  const empLocation = employee?.workLocation || companyCity;
  const empSalary = formatKz(employee?.baseSalary);

  const headerPlaceDate = `${companyCity}, aos ${dateLong}.`;
  const companyIdentificationIntro = `A **${companyName}**, pessoa colectiva de direito privado, contribuinte fiscal n.º **${companyNif}**, com sede social em **${companyAddress}**,`;

  switch (docType) {
    case 'comunicado':
      return [
        `[center]**COMUNICADO INTERNO N.º ${code}**[/center]`,
        '',
        `**Para:** ${extra.audience || recipientName || 'Todos os Trabalhadores'}`,
        `**De:** Direcção / Recursos Humanos — ${companyName}`,
        `**Data:** ${dateShort}`,
        `**Assunto:** ${extra.subject || 'Comunicação Institucional'}`,
        '',
        'Estimados Colaboradores,',
        '',
        `${companyIdentificationIntro} através da sua Administração e Direcção de Recursos Humanos, vem levar ao conhecimento geral o seguinte:`,
        '',
        extra.details?.trim() ||
          '1. No âmbito da organização interna e melhoria contínua dos serviços prestados, entram em vigor as orientações constantes do presente comunicado.\n2. Solicita-se a todos os colaboradores e chefias o rigoroso cumprimento das medidas aqui estabelecidas.',
        '',
        extra.effectiveDate
          ? `As presentes disposições produzem plenos efeitos a partir do dia **${formatDateShortPt(extra.effectiveDate)}**.`
          : 'O presente comunicado produz efeitos imediatos a partir da data da sua divulgação oficial.',
        '',
        'Contamos com a habitual colaboração, empenho e sentido de responsabilidade de todos os colaboradores.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'circular':
      return [
        `[center]**CIRCULAR ADMINISTRATIVA N.º ${code}**[/center]`,
        '',
        `**Destinatários:** ${extra.audience || recipientName || 'Todas as Direcções, Departamentos e Colaboradores'}`,
        `**De:** Administração / Direcção de Recursos Humanos — ${companyName}`,
        `**Assunto:** ${extra.subject || 'Normas e Procedimentos Internos'}`,
        `**Vigência:** ${extra.effectiveDate ? formatDateShortPt(extra.effectiveDate) : dateShort}`,
        '',
        `${companyIdentificationIntro} no uso das suas competências de organização e gestão interna, e com vista à uniformização de procedimentos em estrita observância da **Legislação Laboral Vigente**,`,
        '',
        '**Determina** o seguinte:',
        '',
        extra.details?.trim() ||
          '1. Todas as unidades orgânicas deverão observar escrupulosamente as orientações definidas nesta Circular.\n2. Compete aos responsáveis de departamento assegurar a divulgação e fiscalização do seu cumprimento junto das respectivas equipas.\n3. Quaisquer dúvidas de interpretação deverão ser submetidas à Direcção de Recursos Humanos.',
        '',
        'A presente Circular entra em vigor na data supra indicada e revoga quaisquer instruções internas anteriores que com ela conflituem.',
        '',
        'Cumpra-se e dê-se a devida divulgação interna.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'declaracao_trabalho': {
      const trimmedAddress = companyAddress.trim();
      const seatClause = /^(?:no|na|em|nos|nas)\s+/i.test(trimmedAddress)
        ? `**${trimmedAddress}**`
        : `em **${trimmedAddress}**`;
      const scheduleText =
        extra.workSchedule?.trim() ||
        'de segunda-feira à sexta-feira, com descanso nos finais de semana e feriados';
      const salaryInfo = formatSalaryNumericAndWordsKz(
        extra.salaryOverride?.trim() ? extra.salaryOverride : employee?.baseSalary
      );

      return [
        '[center]**__DECLARAÇÃO DE SERVIÇO__**[/center]',
        '',
        `A **${companyName.toUpperCase()}**, com sede ${seatClause}, sob o NIF **${companyNif}**, Província de **${companyCity}**,`,
        '',
        `Declara para os devidos e legais efeitos que o(a) Sr.(a) **${empName}**, portador(a) do BI n.º **${empBi}**, é trabalhador(a) nesta empresa exercendo a função de **${empRole}**, com excelente competência profissional, assiduidade, pontualidade e honestidade, trabalhando ${scheduleText}, auferindo um salário base mensal no valor de **${salaryInfo.combined}**.`,
        ...(extra.purpose?.trim()
          ? ['', `A presente declaração é emitida a pedido do(a) interessado(a) para **${extra.purpose.trim()}**.`]
          : []),
        ...(extra.details?.trim() ? ['', extra.details.trim()] : []),
        '',
        'Por ser verdade e ter sido solicitada, passamos a presente declaração que vai assinada e autenticada com o carimbo em uso nesta empresa.',
        '',
        '[left]**DIRECÇÃO DE RECURSOS HUMANOS,**[/left]',
        '',
        `[left]${companyCity}, aos ${dateLong}[/left]`,
      ].join('\n');
    }

    case 'certificado_trabalho': {
      const performanceNote =
        extra.performanceNote?.trim() || 'Exerceu a sua função com zelo e dedicação.';
      return [
        '[center]**CERTIFICADO DE TRABALHO**[/center]',
        '',
        `${companyIdentificationIntro} nos termos e para os efeitos previstos na **Legislação Laboral Vigente**,`,
        '',
        `**Certifica** que o(a) Sr.(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, prestou serviço profissional nesta instituição desde **${empAdmission}** até **${extra.endDate ? formatDateShortPt(extra.endDate) : dateShort}**.`,
        '',
        `Durante a vigência do vínculo jurídico-laboral, desempenhou o cargo de **${empRole}**, integrado(a) no departamento de **${empDept}**, no local de trabalho **${empLocation}**.`,
        '',
        `Apreciando o seu percurso profissional, confirma-se que: ${performanceNote}`,
        '',
        'Por ser verdade e ter sido solicitado pelo(a) trabalhador(a), manda-se passar o presente Certificado de Trabalho, que vai devidamente assinado e autenticado com o carimbo oficial em uso nesta empresa.',
        '',
        headerPlaceDate,
      ].join('\n');
    }

    case 'declaracao_rendimento':
      return [
        `[center]**DECLARAÇÃO DE RENDIMENTOS N.º ${code}**[/center]`,
        '',
        companyIdentificationIntro,
        '',
        `**Declara**, para **${extra.purpose || 'os devidos efeitos legais e financeiros'}**, que o(a) Sr.(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, contribuinte fiscal n.º **${empNif}**, trabalhador(a) n.º **${empMec}**, admitido(a) nesta instituição em **${empAdmission}**, exerce a função de **${empRole}** no departamento de **${empDept}**.`,
        '',
        'À presente data, o(a) referido(a) trabalhador(a) aufere mensalmente os seguintes rendimentos, sujeitos aos descontos legais obrigatórios (IRT e Segurança Social) nos termos da **Legislação Laboral Vigente**:',
        '',
        `- **Salário Base Mensal:** ${empSalary}`,
        extra.allowances?.trim()
          ? `- **Subsídios e Complementos:** ${extra.allowances.trim()}`
          : '- **Subsídios e Complementos:** Conforme política salarial em vigor',
        `- **Rendimento Mensal Total Declarado:** ${formatKzInput(extra.grossTotal, empSalary)}`,
        `- **Modalidade de Vínculo:** Contrato de Trabalho por ${empContract}`,
        '',
        'Por ser expressão da verdade e ter sido requerida pelo(a) interessado(a), manda-se passar a presente Declaração de Rendimentos, que vai devidamente assinada e autenticada com o carimbo oficial da empresa.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'declaracao_bancaria':
      return [
        `[center]**DECLARAÇÃO PARA EFEITOS BANCÁRIOS N.º ${code}**[/center]`,
        '',
        `**À Atenção de:** ${extra.bankName || 'Instituição Bancária Destinatária'}`,
        '',
        companyIdentificationIntro,
        '',
        `**Declara**, para efeitos de **${extra.purpose || 'abertura de conta / instrução de processo de crédito bancário'}**, que o(a) Sr.(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, contribuinte fiscal n.º **${empNif}**, trabalhador(a) com o n.º mecanográfico **${empMec}**, integra o quadro efectivo de pessoal desta instituição desde **${empAdmission}**, sob contrato de trabalho por **${empContract}**.`,
        '',
        'Para os devidos efeitos de análise institucional, confirmam-se os seguintes elementos contratuais e remuneratórios:',
        '',
        `- **Função / Departamento:** ${empRole} — ${empDept}`,
        `- **Salário Base Mensal:** ${empSalary}`,
        `- **Rendimento Mensal Declarado:** ${formatKzInput(extra.grossTotal, empSalary)}`,
        '- **Situação Contratual:** Activo e sem processo disciplinar pendente de cessação',
        '',
        'Mais se declara que a entidade empregadora se compromete a observar a domiciliação salarial conforme indicação escrita do(a) trabalhador(a), enquanto vigorar o respectivo vínculo jurídico-laboral.',
        '',
        'Por ser verdade e ter sido requerida pelo(a) interessado(a), passa-se a presente Declaração, que vai devidamente assinada e autenticada com o carimbo oficial em uso nesta empresa.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'declaracao_visto':
      return [
        `[center]**DECLARAÇÃO DE SERVIÇO PARA EFEITOS DE VISTO N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a) Cônsul / Secção Consular:** ${extra.embassy || 'Embaixada / Consulado Destinatário'}`,
        '',
        companyIdentificationIntro,
        '',
        `**Declara**, para os devidos efeitos consulares e de emissão de visto, que o(a) Sr.(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, contribuinte fiscal n.º **${empNif}**, trabalhador(a) com o n.º mecanográfico **${empMec}**, é trabalhador(a) efectivo(a) desta instituição desde **${empAdmission}**, exercendo a função de **${empRole}** no departamento de **${empDept}**, auferindo o salário base mensal de **${empSalary}**.`,
        '',
        `Informa-se igualmente que o(a) colaborador(a) se encontra formalmente autorizado(a) a deslocar-se a **${extra.destination || '[Destino]'}** no período compreendido entre **${extra.startDate ? formatDateShortPt(extra.startDate) : '[Data de Partida]'}** e **${extra.endDate ? formatDateShortPt(extra.endDate) : '[Data de Regresso]'}**, garantindo esta empresa a integral manutenção do seu posto de trabalho aquando do regresso à República de Angola.`,
        '',
        'Colocamo-nos à inteira disposição dessa Missão Diplomática para quaisquer confirmações adicionais através dos contactos institucionais constantes do cabeçalho.',
        '',
        'Por ser verdade e ter sido requerida pelo(a) interessado(a), manda-se passar a presente Declaração, que vai devidamente assinada e autenticada com o carimbo oficial da empresa.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'guia_ferias':
      return [
        `[center]**GUIA DE FÉRIAS N.º ${code}**[/center]`,
        '',
        `${companyIdentificationIntro} nos termos da **Legislação Laboral Vigente** e do Plano Anual de Férias em vigor,`,
        '',
        `**Autoriza** o gozo de férias anuais remuneradas ao(à) trabalhador(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, com o n.º mecanográfico **${empMec}**, exercendo a função de **${empRole}** no departamento de **${empDept}**, nos seguintes termos:`,
        '',
        `- **Ano de Referência:** ${extra.referenceYear || new Date().getFullYear()}`,
        `- **Duração Autorizada:** **${extra.daysCount || '22'} dia(s) útil(eis)**`,
        `- **Período de Gozo:** de **${extra.startDate ? formatDateShortPt(extra.startDate) : '[Início]'}** a **${extra.endDate ? formatDateShortPt(extra.endDate) : '[Fim]'}**`,
        `- **Data Obrigatória de Apresentação ao Serviço:** **${extra.returnDate ? formatDateShortPt(extra.returnDate) : '[Data de Regresso]'}**`,
        '',
        'Antes do início do período autorizado, o(a) trabalhador(a) deverá assegurar a devida passagem de pasta das tarefas pendentes à respectiva chefia directa, devendo apresentar-se pontualmente no seu posto de trabalho na data de regresso acima indicada.',
        '',
        'Para os devidos efeitos internos e legais, emite-se a presente Guia de Férias em duplicado, devidamente assinada e autenticada.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'transferencia':
      return [
        `[center]**DESPACHO / NOTA DE TRANSFERÊNCIA N.º ${code}**[/center]`,
        '',
        `**Ao(À) Trabalhador(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Função Actual:** ${empRole} · **Departamento Actual:** ${empDept}`,
        `**Assunto:** Transferência de Unidade Orgânica / Local de Trabalho`,
        '',
        `${companyIdentificationIntro} no exercício do seu poder de direcção e organização previsto na **Legislação Laboral Vigente**,`,
        '',
        `**Comunica** que foi deliberada a sua transferência interna com produção de efeitos a partir de **${extra.effectiveDate ? formatDateShortPt(extra.effectiveDate) : dateShort}**, nos termos abaixo discriminados:`,
        '',
        `- **Novo Departamento / Unidade:** **${extra.newDepartment || '[Novo Departamento]'}**`,
        `- **Novo Local de Trabalho:** **${extra.newLocation || empLocation}**`,
        '- **Salvaguarda de Direitos:** Mantêm-se integralmente preservados a antiguidade, a categoria profissional, a remuneração e demais direitos contratuais vigentes.',
        '',
        extra.details?.trim()
          ? `**Fundamentação e Condições Operacionais:**\n${extra.details.trim()}`
          : 'A presente transferência decorre de necessidades organizacionais da empresa, visando optimizar a alocação de recursos humanos e potenciar o desempenho operacional das equipas.',
        '',
        'Deverá apresentar-se ao responsável da nova unidade na data acima indicada para integração imediata e alinhamento das respectivas actividades.',
        '',
        'Registe-se no processo individual e notifique-se o(a) interessado(a).',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'promocao':
      return [
        `[center]**CARTA / DESPACHO DE PROMOÇÃO N.º ${code}**[/center]`,
        '',
        `**Ao(À) Colaborador(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Departamento:** ${empDept}`,
        `**Assunto:** Promoção Profissional e Actualização Salarial`,
        '',
        'Estimado(a) Colaborador(a),',
        '',
        `${companyIdentificationIntro} através da sua Administração e Direcção de Recursos Humanos, tem a elevada satisfação de lhe comunicar a sua promoção profissional, em reconhecimento pelo mérito, dedicação e resultados alcançados no exercício das suas funções.`,
        '',
        `Assim, com efeitos a partir do dia **${extra.effectiveDate ? formatDateShortPt(extra.effectiveDate) : dateShort}**, passam a vigorar as seguintes condições contratuais:`,
        '',
        `- **Função Anterior:** ${empRole} (${empCategory})`,
        `- **Nova Função / Cargo:** **${extra.newRole || '[Nova Função]'}**`,
        `- **Nova Categoria Profissional:** **${extra.newCategory || empCategory}**`,
        `- **Novo Salário Base Mensal:** **${formatKzInput(extra.newSalary, empSalary)}**`,
        `- **Departamento:** ${empDept}`,
        '',
        'Todas as restantes cláusulas do seu contrato de trabalho mantêm-se inalteradas, passando o presente instrumento a integrar o seu processo individual para todos os efeitos previstos na **Legislação Laboral Vigente**.',
        '',
        'Felicitamo-lo(a) vivamente por esta merecida progressão e formulamos votos de contínuos êxitos neste novo desafio profissional.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'guia_marcha':
      return [
        `[center]**GUIA DE MARCHA / DESLOCAÇÃO EM SERVIÇO N.º ${code}**[/center]`,
        '',
        companyIdentificationIntro,
        '',
        `**Credencia e Autoriza** o(a) seu(sua) trabalhador(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, com o n.º mecanográfico **${empMec}**, exercendo a função de **${empRole}** no departamento de **${empDept}**, a deslocar-se em missão oficial de serviço nos seguintes termos:`,
        '',
        `- **Destino da Missão:** **${extra.destination || '[Província / Município de Destino]'}**`,
        `- **Período da Deslocação:** de **${extra.startDate ? formatDateShortPt(extra.startDate) : '[Data de Saída]'}** a **${extra.endDate ? formatDateShortPt(extra.endDate) : '[Data de Regresso]'}**`,
        '',
        '**Objectivo da Missão e Encargos:**',
        extra.details?.trim() ||
          'Realização de tarefas técnicas e operacionais em representação da empresa, correndo as despesas de transporte, alojamento e ajudas de custo por conta da entidade empregadora conforme regulamento interno em vigor.',
        '',
        'Solicita-se às autoridades competentes e parceiros institucionais toda a colaboração necessária ao bom desempenho desta missão oficial.',
        '',
        'Por ser verdade, manda-se passar a presente Guia de Marcha, que vai devidamente assinada e autenticada com o carimbo oficial da empresa.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'proposta_trabalho':
      return [
        `[center]**PROPOSTA DE TRABALHO N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a):** ${empName}`,
        `**Assunto:** Proposta Formal de Integração Profissional`,
        '',
        `${companyIdentificationIntro} no âmbito do seu processo de recrutamento e selecção, tem o prazer de apresentar-lhe a presente proposta formal de integração nos seus quadros de pessoal, sujeita à subsequente celebração do Contrato Individual de Trabalho nos termos da **Legislação Laboral Vigente**.`,
        '',
        'A presente proposta contempla as seguintes condições principais:',
        '',
        `- **Cargo / Função:** **${extra.newRole || empRole}**`,
        `- **Departamento / Local de Trabalho:** ${empDept} · ${empLocation}`,
        `- **Remuneração Base Mensal Bruta:** **${formatKzInput(extra.newSalary, empSalary)}**`,
        `- **Data Prevista de Início:** **${extra.startDate ? formatDateShortPt(extra.startDate) : '[A acordar]'}**`,
        '',
        '**Regalias e Condições Complementares:**',
        extra.details?.trim() ||
          'Subsídios e benefícios em vigor na política interna de Recursos Humanos, enquadramento obrigatório na Segurança Social (INSS) e período experimental conforme previsto na Legislação Laboral Vigente.',
        '',
        'A presente proposta é válida pelo prazo de **5 (cinco) dias úteis**. Caso concorde com os termos apresentados, solicita-se a devolução de um exemplar devidamente assinado acompanhado da documentação cadastral obrigatória.',
        '',
        'Na expectativa da sua adesão à nossa equipa, apresentamos os nossos melhores cumprimentos.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'contrato_trabalho':
      return [
        `[center]**CONTRATO INDIVIDUAL DE TRABALHO N.º ${code}**[/center]`,
        '',
        '**ENTRE:**',
        '',
        `**1.º Outorgante (Entidade Empregadora):** **${companyName}**, pessoa colectiva de direito privado, contribuinte fiscal n.º **${companyNif}**, com sede social em **${companyAddress}**, neste acto validamente representada por **${distinctRep.primaryLine}**${distinctRep.secondaryLine ? `, na qualidade de **${distinctRep.secondaryLine}**` : ''};`,
        '',
        `**2.º Outorgante (Trabalhador):** **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, contribuinte fiscal n.º **${empNif}**, beneficiário(a) do INSS n.º **${empInss}**, residente em ${employee?.address || companyCity}.`,
        '',
        'É livremente e de boa-fé celebrado o presente **Contrato Individual de Trabalho**, o qual se rege pela **Legislação Laboral Vigente** na República de Angola e pelas cláusulas seguintes:',
        '',
        '**CLÁUSULA 1.ª (Objecto e Categoria Profissional)**',
        `O 1.º Outorgante admite ao seu serviço o 2.º Outorgante para exercer a função de **${empRole}** (categoria profissional de **${empCategory}**), integrado(a) no departamento de **${empDept}**, obrigando-se este a desempenhar com zelo, diligência e lealdade todas as tarefas inerentes à sua função.`,
        '',
        '**CLÁUSULA 2.ª (Modalidade, Início e Período Experimental)**',
        `O presente contrato é celebrado sob a modalidade de **${extra.contractDuration || empContract}**, com início de vigência em **${empAdmission}**, ficando sujeito a um período experimental de **${extra.probationPeriod || '60 dias'}** nos termos legais.`,
        '',
        '**CLÁUSULA 3.ª (Local e Horário de Trabalho)**',
        `A actividade laboral será prestada nas instalações situadas em **${empLocation}**, cumprindo o seguinte horário de trabalho: **${extra.workSchedule || 'Segunda a Sexta-feira, das 08h00 às 17h00, com intervalo regulamentar para descanso'}**.`,
        '',
        '**CLÁUSULA 4.ª (Remuneração)**',
        `Como contrapartida do trabalho prestado, o 1.º Outorgante pagará ao 2.º Outorgante o salário base mensal bruto de **${empSalary}**, sujeito às retenções fiscais e contributivas previstas na lei (IRT e Segurança Social).`,
        '',
        '**CLÁUSULA 5.ª (Deveres, Sigilo e Condições Específicas)**',
        extra.details?.trim() ||
          'O 2.º Outorgante obriga-se a respeitar integralmente o Regulamento Interno, as normas de higiene, saúde e segurança no trabalho e a guardar rigoroso sigilo profissional sobre toda a informação confidencial da entidade empregadora.',
        '',
        '**CLÁUSULA 6.ª (Lei Aplicável e Casos Omissos)**',
        'Em tudo o que não estiver expressamente regulado no presente contrato, aplica-se a **Legislação Laboral Vigente** na República de Angola.',
        '',
        'Lido, achado conforme e ratificado por ambas as partes, é o presente Contrato feito em duplicado, ficando um exemplar na posse de cada um dos outorgantes.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'adenda_contrato':
      return [
        `[center]**ADENDA AO CONTRATO DE TRABALHO N.º ${code}**[/center]`,
        '',
        '**ENTRE:**',
        '',
        `**1.º Outorgante:** **${companyName}**, pessoa colectiva com o NIF **${companyNif}**, sedeada em **${companyAddress}**, representada por **${distinctRep.primaryLine}**${distinctRep.secondaryLine ? ` (${distinctRep.secondaryLine})` : ''};`,
        '',
        `**2.º Outorgante:** **${empName}**, portador(a) do B.I. n.º **${empBi}**, NIF **${empNif}**, n.º mecanográfico **${empMec}**, admitido(a) em **${empAdmission}**.`,
        '',
        'Por mútuo acordo e ao abrigo da **Legislação Laboral Vigente**, as partes decidem celebrar a presente **Adenda ao Contrato de Trabalho**, a qual passa a integrar o vínculo contratual nos termos seguintes:',
        '',
        `**1. Cláusulas Alteradas:** ${extra.clauseChanged || 'Condições contratuais específicas (função / remuneração / horário)'}`,
        `**2. Data de Produção de Efeitos:** **${extra.effectiveDate ? formatDateShortPt(extra.effectiveDate) : dateShort}**`,
        '',
        '**3. Nova Redacção e Termos Acordados:**',
        extra.details?.trim() ||
          'As partes acordam a actualização das condições acima referidas, mantendo-se integralmente válidas e em pleno vigor todas as restantes cláusulas do Contrato de Trabalho original que não contrariem a presente Adenda.',
        '',
        'Lida e achada conforme, vai a presente Adenda assinada em dois exemplares de igual teor e valor jurídico, ficando um exemplar na posse de cada outorgante.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'ficha_trabalhador':
      return [
        `[center]**FICHA INDIVIDUAL DO TRABALHADOR · REF. ${code}**[/center]`,
        '',
        `${companyIdentificationIntro} regista nos seus arquivos de Recursos Humanos os dados cadastrais e contratuais do(a) trabalhador(a) abaixo identificado(a):`,
        '',
        '**1. IDENTIFICAÇÃO PESSOAL**',
        `- **Nome Completo:** ${empName}`,
        `- **N.º Mecanográfico (MEC):** ${empMec}`,
        `- **Bilhete de Identidade (B.I.):** ${empBi}`,
        `- **NIF:** ${empNif} · **N.º INSS:** ${empInss}`,
        `- **Estado Civil:** ${employee?.maritalStatus || 'N/D'}`,
        `- **Morada:** ${employee?.address || 'N/D'}`,
        `- **Contactos:** Tel: ${employee?.phone || 'N/D'} · E-mail: ${employee?.email || 'N/D'}`,
        `- **Contacto de Emergência:** ${extra.emergencyContact || 'A preencher pelo trabalhador'}`,
        '',
        '**2. ENQUADRAMENTO CONTRATUAL E PROFISSIONAL**',
        `- **Data de Admissão:** ${empAdmission}`,
        `- **Tipo de Contrato:** ${empContract}`,
        `- **Estado na Empresa:** ${employee?.status || 'Activo'}`,
        `- **Função / Cargo:** ${empRole}`,
        `- **Categoria Profissional:** ${empCategory}`,
        `- **Departamento:** ${empDept}`,
        `- **Local de Trabalho:** ${empLocation}`,
        `- **Superior Hierárquico:** ${employee?.supervisor || 'N/D'}`,
        `- **Salário Base Mensal:** ${empSalary}`,
        `- **IBAN Salarial:** ${extra.bankIban || 'A indicar'}`,
        '',
        '**3. OBSERVAÇÕES DE RECURSOS HUMANOS**',
        extra.details?.trim() || employee?.notes || 'Sem observações adicionais registadas à presente data.',
        '',
        'O(A) trabalhador(a) declara que todas as informações acima prestadas correspondem à verdade e compromete-se a comunicar oportunamente aos Serviços de Recursos Humanos qualquer alteração posterior.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'termo_equipamento':
      return [
        `[center]**TERMO DE ENTREGA E RESPONSABILIDADE DE EQUIPAMENTO N.º ${code}**[/center]`,
        '',
        `${companyIdentificationIntro} procede à entrega, para utilização estritamente profissional, dos bens patrimoniais abaixo discriminados.`,
        '',
        `Pelo presente Termo, eu, **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, trabalhador(a) com o n.º mecanográfico **${empMec}**, exercendo a função de **${empRole}** no departamento de **${empDept}**, **declaro ter recebido** os seguintes equipamentos e acessórios:`,
        '',
        extra.equipmentList?.trim() ||
          '- [Descrever equipamento, marca, modelo, número de série e acessórios entregues]',
        '',
        `**Estado de Conservação à Data da Entrega:** ${extra.condition || 'Em perfeito estado de conservação e funcionamento.'}`,
        '',
        '**Compromissos de Guarda e Responsabilidade:**',
        '1. Zelar pela guarda, conservação e utilização adequada dos bens confiados, exclusivamente no âmbito das actividades profissionais.',
        '2. Comunicar de imediato à chefia directa e à área de TI/Administração qualquer avaria, extravio, dano ou furto.',
        '3. Devolver integralmente todos os equipamentos e acessórios em bom estado sempre que solicitado pela empresa ou em caso de cessação do contrato de trabalho.',
        '',
        'Por ser verdade e corresponder ao efectivamente entregue e recepcionado, assina-se o presente Termo em duplicado.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'acordo_confidencialidade':
      return [
        `[center]**ACORDO DE CONFIDENCIALIDADE E SIGILO PROFISSIONAL N.º ${code}**[/center]`,
        '',
        '**ENTRE:**',
        '',
        `**1.º Outorgante:** **${companyName}**, pessoa colectiva com o NIF **${companyNif}**, sedeada em **${companyAddress}**;`,
        '',
        `**2.º Outorgante:** **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, n.º mecanográfico **${empMec}**, função **${empRole}** (${empDept}).`,
        '',
        'Ao abrigo da **Legislação Laboral Vigente** e das normas de protecção de dados e segredo empresarial, o(a) trabalhador(a) assume o compromisso solene de cumprir rigorosamente as cláusulas seguintes:',
        '',
        '**1. Âmbito da Informação Confidencial**',
        `Considera-se informação confidencial toda a documentação técnica, comercial, financeira, jurídica, bases de dados e demais elementos proprietários da empresa, nomeadamente: **${extra.scope || 'dados de clientes, processos internos, tabelas financeiras, contratos e propriedade intelectual'}**.`,
        '',
        '**2. Dever de Sigilo e Não Divulgação**',
        'O(A) trabalhador(a) compromete-se a não copiar, divulgar, ceder ou utilizar em benefício próprio ou de terceiros qualquer informação confidencial a que tenha acesso no exercício das suas funções.',
        '',
        '**3. Duração da Obrigação**',
        `O dever de sigilo vigora durante toda a execução do contrato de trabalho e mantém-se vinculativo por um período adicional de **${extra.postTermMonths || '24'} meses** após a respectiva cessação.`,
        '',
        '**4. Responsabilidade**',
        'A violação do presente compromisso constitui infracção disciplinar grave, sem prejuízo da responsabilidade civil e criminal prevista na lei.',
        '',
        'Lido, compreendido e achado conforme, vai o presente Acordo assinado em duplicado por ambas as partes.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'auto_abandono':
      return [
        `[center]**AUTO DE ABANDONO DE TRABALHO N.º ${code}**[/center]`,
        '',
        `Aos **${dateLong}**, nas instalações da **${companyName}**, pessoa colectiva com o NIF **${companyNif}**, sitas em **${companyAddress}**, lavra-se o presente **Auto de Abandono de Trabalho** nos termos e para os efeitos da **Legislação Laboral Vigente**, relativamente ao(à) seguinte trabalhador(a):`,
        '',
        `- **Nome do Trabalhador:** ${empName}`,
        `- **N.º Mecanográfico:** ${empMec} · **B.I.:** ${empBi} · **NIF:** ${empNif}`,
        `- **Função / Departamento:** ${empRole} — ${empDept}`,
        `- **Data de Admissão:** ${empAdmission} · **Local de Trabalho:** ${empLocation}`,
        '',
        '**I. APURAMENTO DOS FACTOS**',
        `1. Verifica-se pelos registos oficiais de controlo de assiduidade que o(a) trabalhador(a) se encontra ausente do seu posto de trabalho desde o dia **${extra.startDate ? formatDateShortPt(extra.startDate) : '[Data de Início das Ausências]'}**, perfazendo até à presente data **${extra.absenceDays || '10'} dia(s) útil(eis) consecutivo(s)** de faltas injustificadas, sem qualquer comunicação prévia ou apresentação de documento justificativo.`,
        `2. **Diligências Efectuadas pela Entidade Empregadora:** ${extra.contactAttempts?.trim() || 'Foram efectuadas tentativas de contacto telefónico e escrito para os contactos constantes da ficha do trabalhador, sem obtenção de resposta nem apresentação de justificação válida.'}`,
        '3. A conduta descrita revela, de forma objectiva e inequívoca, a ausência injustificada prolongada nos pressupostos legais do abandono de trabalho previstos na **Legislação Laboral Vigente**.',
        '',
        '**II. CONCLUSÃO**',
        'Para constar e produzir os devidos efeitos legais, lavra-se o presente Auto para arquivo no processo individual do(a) trabalhador(a), notificação formal de cessação do vínculo por abandono de trabalho e apuramento dos respectivos créditos laborais finais.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'aceitacao_demissao':
      return [
        `[center]**CARTA DE ACEITAÇÃO DE DEMISSÃO N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Função / Departamento:** ${empRole} — ${empDept}`,
        `**Assunto:** Confirmação de Recepção e Aceitação do Pedido de Demissão`,
        '',
        `${companyIdentificationIntro} através da sua Direcção de Recursos Humanos, acusa a recepção da carta de demissão de V. Ex.ª datada de **${extra.resignationDate ? formatDateShortPt(extra.resignationDate) : '[Data da Carta]'}**, pela qual manifestou a decisão unilateral de fazer cessar o contrato de trabalho mantido com esta instituição.`,
        '',
        `Nos termos da **Legislação Laboral Vigente**, **confirma-se formalmente a aceitação** do pedido de cessação por iniciativa do trabalhador, ficando estabelecido como último dia efectivo de prestação de trabalho o dia **${extra.endDate ? formatDateShortPt(extra.endDate) : dateShort}**.`,
        '',
        '**Procedimentos de Desvinculação:**',
        extra.details?.trim() ||
          '1. Entrega de todos os bens, equipamentos, documentos e cartões de acesso da empresa à Direcção de Recursos Humanos até ao último dia de trabalho.\n2. Apuramento e liquidação do fecho de contas (salário proporcional, férias vencidas/proporcionais e subsídios devidos nos termos da lei).\n3. Emissão e entrega do respectivo Certificado de Trabalho.',
        '',
        'Agradecemos a colaboração prestada durante o tempo em que integrou os nossos quadros e formulamos sinceros votos de sucesso nos seus projectos profissionais futuros.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'acordo_mutuo_cessacao':
      return [
        `[center]**ACORDO DE CESSAÇÃO DO CONTRATO DE TRABALHO POR MÚTUO ACORDO N.º ${code}**[/center]`,
        '',
        '**ENTRE:**',
        '',
        `**1.º Outorgante:** **${companyName}**, pessoa colectiva com o NIF **${companyNif}**, sedeada em **${companyAddress}**, representada por **${distinctRep.primaryLine}**${distinctRep.secondaryLine ? ` (${distinctRep.secondaryLine})` : ''};`,
        '',
        `**2.º Outorgante:** **${empName}**, portador(a) do B.I. n.º **${empBi}**, NIF **${empNif}**, n.º mecanográfico **${empMec}**, função **${empRole}** (${empDept}), admitido(a) em **${empAdmission}**.`,
        '',
        'As partes acordam, livremente e de boa-fé, fazer cessar o contrato de trabalho que os vincula por **Mútuo Acordo**, ao abrigo da **Legislação Laboral Vigente**, nos seguintes termos e cláusulas:',
        '',
        '**CLÁUSULA 1.ª (Data de Cessação)**',
        `O contrato de trabalho cessa definitivamente todos os seus efeitos no dia **${extra.endDate ? formatDateShortPt(extra.endDate) : dateShort}**.`,
        '',
        '**CLÁUSULA 2.ª (Créditos Laborais e Compensação)**',
        extra.compensationAmount?.trim()
          ? `Além dos créditos laborais legalmente devidos em sede de fecho de contas, o 1.º Outorgante pagará ao 2.º Outorgante a compensação global acordada de **${formatKzInput(extra.compensationAmount)}**.`
          : 'O 1.º Outorgante procederá ao apuramento e pagamento de todos os créditos laborais devidos em sede de fecho de contas (salário proporcional, férias vencidas/proporcionais e subsídios aplicáveis).',
        '',
        '**CLÁUSULA 3.ª (Liquidação, Entrega de Bens e Quitação)**',
        extra.details?.trim() ||
          'O 2.º Outorgante compromete-se a devolver todos os bens e equipamentos da empresa até à data de cessação. Com o recebimento integral dos valores acordados, ambas as partes dão-se plena e recíproca quitação relativamente ao contrato ora revogado.',
        '',
        'Lido e achado conforme, é o presente Acordo feito em duplicado, ficando um exemplar assinado na posse de cada um dos outorgantes.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'oficio':
      return [
        `[center]**OFÍCIO N.º ${code}**[/center]`,
        '',
        `**À:** ${extra.audience || recipientName || '[Entidade Destinatária]'}`,
        ...(extra.referenceRef ? [`**Ref.ª:** ${extra.referenceRef}`] : []),
        `**Data:** ${dateShort}`,
        `**Assunto:** ${extra.subject || 'Comunicação Institucional Oficial'}`,
        '',
        'Exmos. Senhores,',
        '',
        `${companyIdentificationIntro} vem, com a devida consideração e através do presente Ofício, expor e submeter à apreciação de V. Ex.as o seguinte:`,
        '',
        extra.details?.trim() ||
          'Solicitamos a melhor análise e o devido encaminhamento administrativo relativamente ao assunto em epígrafe, colocando-nos à inteira disposição para a junção de quaisquer documentos complementares que se revelem necessários.',
        '',
        'Sem outro assunto de momento, apresentamos os nossos mais respeitosos cumprimentos institucionais.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'memorando':
      return [
        `[center]**MEMORANDO INTERNO N.º ${code}**[/center]`,
        '',
        `**Para:** ${extra.audience || recipientName || 'Direcções e Chefias Internas'}`,
        `**De:** Direcção de Recursos Humanos / Administração — ${companyName}`,
        `**Data:** ${dateShort}`,
        `**Assunto:** ${extra.subject || 'Alinhamento Operacional Interno'}`,
        ...(extra.effectiveDate ? [`**Prazo / Referência:** ${formatDateShortPt(extra.effectiveDate)}`] : []),
        '',
        '**1. OBJECTIVO**',
        `O presente memorando da **${companyName}** visa formalizar e alinhar internamente as orientações relativas ao assunto indicado em epígrafe.`,
        '',
        '**2. CONTEÚDO E ACÇÕES RECOMENDADAS**',
        extra.details?.trim() ||
          '- [Detalhar os pontos operacionais, responsabilidades por área e prazos de execução.]',
        '',
        'Agradecemos a colaboração e o estrito cumprimento por todas as unidades orgânicas abrangidas.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'informacao_servico':
      return [
        `[center]**INFORMAÇÃO DE SERVIÇO N.º ${code}**[/center]`,
        '',
        `**Para:** ${extra.audience || recipientName || 'Exmo. Sr. Director Geral / Administração'}`,
        `**De:** Departamento de Recursos Humanos — ${companyName}`,
        `**Data:** ${dateShort}`,
        `**Assunto:** ${extra.subject || 'Exposição Técnica para Apreciação Superior'}`,
        '',
        '**1. ENQUADRAMENTO FACTUAL**',
        extra.details?.trim() ||
          `Submete-se à superior apreciação o presente reporte técnico elaborado pelo Departamento de Recursos Humanos da **${companyName}**, contendo os elementos administrativos apurados para efeitos de tomada de decisão.`,
        '',
        '**2. ENQUADRAMENTO REGULAMENTAR**',
        'A análise observa rigorosamente as normas internas da empresa e os princípios aplicáveis da **Legislação Laboral Vigente**.',
        '',
        '**3. PROPOSTA PARA DESPACHO**',
        'Submete-se à consideração superior para despacho de concordância ou emissão das orientações complementares tidas por convenientes.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'declaracao_antiguidade':
      return [
        `[center]**DECLARAÇÃO DE ANTIGUIDADE N.º ${code}**[/center]`,
        '',
        companyIdentificationIntro,
        '',
        `**Declara**, para **${extra.purpose || 'todos os efeitos legais convenientes'}**, que o(a) Sr.(a) **${empName}**, portador(a) do Bilhete de Identidade n.º **${empBi}**, contribuinte fiscal n.º **${empNif}**, inscrito(a) no INSS sob o n.º **${empInss}**, trabalhador(a) com o n.º mecanográfico **${empMec}**, foi admitido(a) nos quadros desta instituição no dia **${empAdmission}**.`,
        '',
        `À data da emissão da presente declaração, mantém vínculo laboral activo sob a modalidade de contrato de trabalho por **${empContract}**, exercendo a função de **${empRole}** (categoria profissional de **${empCategory}**), afecto(a) ao departamento de **${empDept}**, no local de trabalho **${empLocation}**.`,
        ...(extra.details?.trim() ? ['', extra.details.trim()] : []),
        '',
        'Por ser verdade e ter sido requerida pelo(a) interessado(a), manda-se passar a presente Declaração de Antiguidade, que vai devidamente assinada e autenticada com o carimbo oficial em uso nesta instituição.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'alteracao_horario':
      return [
        `[center]**COMUNICAÇÃO DE ALTERAÇÃO DE HORÁRIO DE TRABALHO N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Função / Departamento:** ${empRole} — ${empDept}`,
        `**Local de Trabalho:** ${empLocation}`,
        `**Assunto:** Ajustamento de Horário de Trabalho`,
        '',
        `${companyIdentificationIntro} ao abrigo da **Legislação Laboral Vigente** e das normas internas de organização do trabalho,`,
        '',
        `**Comunica** a alteração do seu horário normal de trabalho, com produção de efeitos a partir de **${extra.effectiveDate ? formatDateShortPt(extra.effectiveDate) : dateShort}**, nos termos seguintes:`,
        '',
        `- **Horário Anterior:** ${extra.previousSchedule || 'Conforme horário actualmente praticado'}`,
        `- **Novo Horário Aplicável:** **${extra.newSchedule || '[Definir novo horário e intervalo de descanso]'}**`,
        '',
        '**Fundamentação:**',
        extra.details?.trim() ||
          'O ajustamento decorre de necessidades organizacionais e operacionais do serviço, respeitando integralmente os limites legais de duração diária e semanal do trabalho previstos na Legislação Laboral Vigente.',
        '',
        'Agradecemos a colaboração e pontual observância do novo horário a partir da data estabelecida.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'notificacao_ausencia':
      return [
        `[center]**NOTIFICAÇÃO DE AUSÊNCIA E PEDIDO DE JUSTIFICAÇÃO N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Função / Departamento:** ${empRole} — ${empDept}`,
        `**Assunto:** Interpelação para Justificação Documental de Ausências`,
        '',
        `${companyIdentificationIntro} através da sua Direcção de Recursos Humanos, leva ao conhecimento de V. Ex.ª que os registos internos de controlo de assiduidade assinalam a sua ausência ao serviço desde **${extra.startDate ? formatDateShortPt(extra.startDate) : '[Data de Início]'}**, totalizando até à presente data **${extra.absenceDays || '[N.º de dias]'} dia(s)** sem registo de justificação documental válida.`,
        ...(extra.details?.trim() ? ['', `**Registos Apurados:** ${extra.details.trim()}`] : []),
        '',
        `Nos termos da **Legislação Laboral Vigente**, **interpelamo-lo(a) formalmente** para apresentar junto do Departamento de Recursos Humanos, no prazo máximo de **${extra.deadlineDays || '5'} dia(s) útil(eis)** a contar da recepção da presente notificação, documento idóneo justificativo das referidas ausências ou os esclarecimentos escritos que tiver por convenientes.`,
        '',
        '*Mais se informa que a não apresentação de justificação válida no prazo assinalado determinará o enquadramento das faltas como injustificadas, com os efeitos remuneratórios e disciplinares previstos na lei.*',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'relatorio_avaliacao':
      return [
        `[center]**RELATÓRIO DE AVALIAÇÃO DE DESEMPENHO N.º ${code}**[/center]`,
        '',
        `${companyIdentificationIntro} formaliza o resultado da avaliação periódica de desempenho referente ao(à) trabalhador(a) abaixo identificado(a):`,
        '',
        `- **Trabalhador Avaliado:** ${empName} (N.º Mec. ${empMec})`,
        `- **Função / Departamento:** ${empRole} — ${empDept}`,
        `- **Data de Admissão:** ${empAdmission} · **Período Avaliado:** ${extra.period || 'Período Corrente'}`,
        `- **Classificação Global Atribuída:** **${extra.rating || 'A confirmar pela chefia'}**`,
        '',
        '**1. PONTOS FORTES E RESULTADOS ALCANÇADOS**',
        extra.strengths?.trim() ||
          'O(A) trabalhador(a) demonstrou cumprimento regular das tarefas atribuídas, colaboração com a equipa e observância das normas internas.',
        '',
        '**2. ÁREAS DE MELHORIA, METAS E RECOMENDAÇÕES**',
        extra.details?.trim() ||
          'Recomenda-se o acompanhamento contínuo das metas operacionais e a definição de acções de capacitação técnica alinhadas com os objectivos do departamento.',
        '',
        'O presente relatório foi partilhado com o(a) trabalhador(a) para conhecimento, diálogo construtivo e registo de eventuais observações, passando a integrar o respectivo processo individual.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'parecer_rh':
      return [
        `[center]**PARECER TÉCNICO DE RECURSOS HUMANOS N.º ${code}**[/center]`,
        '',
        `**Para:** ${extra.audience || recipientName || 'Direcção Geral / Administração'}`,
        `**De:** Direcção de Recursos Humanos — ${companyName}`,
        `**Data:** ${dateShort}`,
        `**Assunto:** ${extra.subject || 'Parecer Técnico-Laboral'}`,
        ...(employee ? [`**Trabalhador Envolvido:** ${empName} (N.º Mec. ${empMec}) — ${empRole} / ${empDept}`] : []),
        '',
        '**1. OBJECTO E FACTOS APURADOS**',
        extra.details?.trim() ||
          `Foi submetida à Direcção de Recursos Humanos da **${companyName}** a análise técnica do assunto em epígrafe, tendo sido consultados os registos administrativos disponíveis.`,
        '',
        '**2. ENQUADRAMENTO JURÍDICO-LABORAL**',
        'A apreciação tem por referência as normas internas da empresa e os preceitos aplicáveis da **Legislação Laboral Vigente**, salvaguardando os princípios da legalidade, proporcionalidade e boa-fé.',
        '',
        '**3. CONCLUSÃO E RECOMENDAÇÃO**',
        'Face aos elementos analisados, recomenda-se a adopção da solução administrativamente fundamentada e documentada em arquivo, permanecendo a decisão final sob competência exclusiva da Direcção.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'requisicao':
      return [
        `[center]**REQUISIÇÃO INTERNA DE RECURSOS HUMANOS N.º ${code}**[/center]`,
        '',
        `**Departamento Requisitante:** ${extra.department || employee?.department || '[Departamento]'}`,
        `**Entidade:** ${companyName} (NIF: ${companyNif})`,
        `**Data:** ${dateShort}`,
        `**Objecto / Vaga Requisitada:** ${extra.subject || '[Especificar função ou recurso requisitado]'}`,
        ...(extra.effectiveDate ? [`**Data Prevista de Integração / Necessidade:** ${formatDateShortPt(extra.effectiveDate)}`] : []),
        '',
        '**1. FUNDAMENTAÇÃO DA NECESSIDADE**',
        extra.details?.trim() ||
          'Solicita-se autorização superior para desencadear o procedimento de recrutamento ou alocação necessário para assegurar a continuidade operacional da unidade requisitante.',
        '',
        '**2. CONDIÇÕES E APROVAÇÃO**',
        'A presente requisição fica condicionada à validação orçamental e ao despacho favorável da Direcção Geral.',
        '',
        'Submete-se à consideração superior para os devidos efeitos.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'despacho_administrativo':
      return [
        `[center]**DESPACHO ADMINISTRATIVO N.º ${code}**[/center]`,
        '',
        `**Assunto:** ${extra.subject || 'Deliberação Administrativa'}`,
        `**Destinatário(s):** ${extra.audience || recipientName || (employee ? `${empName} (N.º Mec. ${empMec})` : 'Serviços Internos')}`,
        `**Produção de Efeitos:** ${extra.effectiveDate ? formatDateShortPt(extra.effectiveDate) : dateShort}`,
        '',
        `${companyIdentificationIntro} através da sua Administração e Direcção Geral, no uso das competências de gestão e direcção conferidas pelos estatutos da sociedade e pela **Legislação Laboral Vigente**,`,
        '',
        '**Considera e Determina:**',
        extra.details?.trim() ||
          '1. Analisados os elementos submetidos pelos Serviços de Recursos Humanos;\n2. Determina-se a execução das medidas administrativas constantes do presente despacho, devendo os serviços competentes proceder ao respectivo registo e notificação.',
        '',
        'Registe-se, notifique-se e cumpra-se.',
        '',
        headerPlaceDate,
      ].join('\n');

    case 'pedido_esclarecimento':
      return [
        `[center]**PEDIDO DE ESCLARECIMENTOS ESCRITOS N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Função / Departamento:** ${empRole} — ${empDept}`,
        `**Data da Ocorrência Reportada:** ${extra.incidentDate ? formatDateShortPt(extra.incidentDate) : '[Data a confirmar]'}`,
        `**Assunto:** Solicitação de Esclarecimentos Prévios`,
        '',
        `${companyIdentificationIntro} com vista ao apuramento objectivo, sereno e imparcial de factos levados ao conhecimento da Direcção de Recursos Humanos,`,
        '',
        '**Solicita** a V. Ex.ª que preste, por escrito, os esclarecimentos que entender pertinentes relativamente à seguinte ocorrência:',
        '',
        extra.details?.trim() ||
          '- [Descrever de forma estritamente factual e neutra o episódio a esclarecer, sem juízos antecipados de responsabilidade.]',
        '',
        `O presente pedido tem natureza estritamente informativa e preparatória, salvaguardando integralmente a **presunção de inocência** e o direito ao esclarecimento prévio. A resposta escrita deverá ser entregue no Departamento de Recursos Humanos no prazo de **${extra.deadlineDays || '3'} dia(s) útil(eis)** a contar da recepção desta comunicação.`,
        '',
        headerPlaceDate,
      ].join('\n');

    case 'comunicacao_arquivamento':
      return [
        `[center]**COMUNICAÇÃO DE ARQUIVAMENTO N.º ${code}**[/center]`,
        '',
        `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})`,
        `**Função / Departamento:** ${empRole} — ${empDept}`,
        ...(extra.processRef ? [`**Referência do Processo / Diligência:** ${extra.processRef}`] : []),
        `**Assunto:** Notificação de Encerramento e Arquivamento sem Aplicação de Sanção`,
        '',
        `${companyIdentificationIntro} através da sua Direcção de Recursos Humanos e nos termos da **Legislação Laboral Vigente**,`,
        '',
        `**Comunica** a V. Ex.ª que, concluída a apreciação rigorosa dos elementos constantes do procedimento acima referenciado, foi deliberado determinar o **ARQUIVAMENTO DEFINITIVO** dos autos, sem aplicação de qualquer medida disciplinar.`,
        '',
        '**Fundamento:**',
        extra.details?.trim() ||
          'Os esclarecimentos apresentados e os elementos probatórios apurados não sustentam a verificação de infracção disciplinar punível, impondo-se o encerramento e arquivamento definitivo do procedimento.',
        '',
        'O presente documento será arquivado no processo individual para constar que nada desabona a conduta profissional de V. Ex.ª relativamente à ocorrência encerrada.',
        '',
        headerPlaceDate,
      ].join('\n');
  }
}
