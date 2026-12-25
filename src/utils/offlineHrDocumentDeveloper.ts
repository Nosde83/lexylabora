import type {
  AppLanguage,
  CompanySettings,
  Employee,
  HrDocumentType,
} from '../types';
import { readAutomationConfig, type AutomationConfig } from './automationConfig';
import {
  generateHrDocumentDraft,
  getHrDocumentMeta,
} from './hrDocumentsTemplates';
import { analyzeFactsForLgt } from './lgtLegalEngine';
import {
  polishNaturalLegalProse,
  reviewAndRefineDraft,
  type OfflineEnrichmentBundle,
} from './offlineCognitiveSynthesizer';
import { buildGroundedSemanticCase } from './offlineLegalReasoningEngine';
import { toAngolaPreAO90 } from './ptAngolaOrthography';

export interface DevelopHrDocumentOfflineParams {
  docType: HrDocumentType;
  docTitle?: string;
  code: string;
  issueDate: string;
  company: CompanySettings;
  employee: Employee | null;
  recipientName?: string;
  extraFields: Record<string, string>;
  customInstructions?: string;
  language?: AppLanguage;
  config?: AutomationConfig;
  enrichment?: OfflineEnrichmentBundle;
}

const FREE_TEXT_EXTRA_KEYS = new Set([
  'details',
  'contactAttempts',
  'performanceNote',
  'strengths',
  'equipmentList',
  'scope',
  'purpose',
  'clauseChanged',
  'allowances',
]);

function formatShortDatePt(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function formatLongDatePt(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '____/____/______';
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

function computeSeniorityDescriptionPt(admissionIso?: string, refIso?: string): string | null {
  if (!admissionIso || !/^\d{4}-\d{2}-\d{2}$/.test(admissionIso)) return null;
  const endStr = refIso && /^\d{4}-\d{2}-\d{2}$/.test(refIso) ? refIso : new Date().toISOString().slice(0, 10);
  const [sy, sm, sd] = admissionIso.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  let totalMonths = (ey - sy) * 12 + (em - sm);
  if (ed < sd) totalMonths -= 1;
  if (totalMonths < 0) return null;
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0 && months === 0) return 'menos de um mês de serviço efectivo';
  if (years === 0) return `${months} ${months === 1 ? 'mês' : 'meses'} de serviço efectivo`;
  if (months === 0) return `${years} ${years === 1 ? 'ano' : 'anos'} de serviço efectivo`;
  return `${years} ${years === 1 ? 'ano' : 'anos'} e ${months} ${months === 1 ? 'mês' : 'meses'} de serviço efectivo`;
}

function normalizeInlinePhrase(raw: string, language: AppLanguage): string {
  const cleaned = polishNaturalLegalProse(raw, language)
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.replace(/\.$/, '');
}

/**
 * Integrates matched internal legislation diplomas loaded in «Legislação» seamlessly
 * into institutional prose (NEVER outputs web-search bibliographies or "Referências Jurídicas
 * e Doutrinais Contextuais Consultadas").
 */
function buildInlineLegislationClausePt(enrichment?: OfflineEnrichmentBundle): string {
  if (!enrichment?.legislationMatches || enrichment.legislationMatches.length === 0) {
    return '';
  }
  const top = enrichment.legislationMatches.slice(0, 2);
  const refs = top.map((m) => {
    const diploma = m.diplomaRef ? `${m.title} (${m.diplomaRef})` : m.title;
    const arts =
      m.matchedArticles.length > 0
        ? `, com especial relevância para ${m.matchedArticles.slice(0, 3).join(', ')}`
        : '';
    return `**${diploma}**${arts}`;
  });
  return `A presente fundamentação foi igualmente enquadrada em conformidade com os diplomas activos constantes da biblioteca normativa da organização, designadamente ${refs.join(' e ')}.`;
}

/**
 * Strips any stray "Referências Jurídicas e Doutrinais Contextuais Consultadas" section
 * from HR documents to guarantee clean, ready-to-sign institutional pieces.
 */
export function stripContextualWebReferencesBlock(text: string): string {
  if (!text) return '';
  return text
    .replace(
      /\n*\*\*(?:Referências Jurídicas e Doutrinais Contextuais Consultadas|Contextual Legal & Doctrinal References Consulted|Références Juridiques et Doctrinales Contextuelles Consultées|Referencias Jurídicas y Doctrinales Contextuales Consultadas)\s*:?\*\*\s*\n+(?:- [^\n]+\n*)+/gi,
      '\n\n'
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts coherent bullet points or narrative paragraphs from raw user notes,
 * applying full oral cleanup, clause fusion, and Pré-AO90 institutional polish.
 */
function developNarrativeFromNotes(
  rawNotes: string,
  language: AppLanguage
): {
  prose: string;
  clauses: string[];
} {
  const prose = polishNaturalLegalProse(rawNotes, language);
  const clauses = prose
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter((s) => s.length >= 6);
  return { prose, clauses };
}

/**
 * Builds mature, logical, human-grade institutional prose for analytical,
 * managerial, and disciplinary HR documents using the exact same semantic
 * comprehension and legal subsumption engine implemented for Disciplinary Processes.
 */
function buildDevelopedBodyForAnalyticalOrDisciplinaryDoc(params: {
  docType: HrDocumentType;
  code: string;
  issueDate: string;
  company: CompanySettings;
  employee: Employee | null;
  recipientName: string;
  extra: Record<string, string>;
  combinedUserNotes: string;
  language: AppLanguage;
  enrichment?: OfflineEnrichmentBundle;
}): string | null {
  const {
    docType,
    code,
    issueDate,
    company,
    employee,
    recipientName,
    extra,
    combinedUserNotes,
    language,
    enrichment,
  } = params;

  const companyName = company.companyName || 'Entidade Empregadora';
  const companyNif = company.nif || 'N/D';
  const companyCity = company.city || 'Luanda';
  const companyAddress = company.address || companyCity;
  const dateLong = formatLongDatePt(issueDate);
  const dateShort = formatShortDatePt(issueDate);
  const placeDate = `${companyCity}, aos ${dateLong}.`;
  const companyIdentificationIntro = `A **${companyName}**, pessoa colectiva de direito privado, contribuinte fiscal n.º **${companyNif}**, com sede social em **${companyAddress}**,`;

  const empName = employee?.fullName || recipientName || '[Nome do Trabalhador]';
  const empMec = employee?.mecNumber || 'N/D';
  const empRole = employee?.role || 'N/D';
  const empDept = employee?.department || 'N/D';
  const empBi = employee?.biNumber || 'N/D';
  const empNif = employee?.nif || 'N/D';
  const empAdmission = employee?.admissionDate ? formatShortDatePt(employee.admissionDate) : 'N/D';
  const empLocation = employee?.workLocation || companyCity;
  const seniorityText = computeSeniorityDescriptionPt(employee?.admissionDate, issueDate);

  const { prose: polishedNotes, clauses } = developNarrativeFromNotes(combinedUserNotes, language);
  const inlineLegClause = buildInlineLegislationClausePt(enrichment);

  // Run the exact same LGT legal & semantic case engine used in Disciplinary Processes
  const legalAnalysis = combinedUserNotes.trim()
    ? analyzeFactsForLgt({
        category: extra.subject || getHrDocumentMeta(docType).title,
        factsText: polishedNotes || combinedUserNotes,
        phaseOrKind: 'relatorio',
      })
    : null;

  const semanticCase =
    combinedUserNotes.trim() && legalAnalysis
      ? buildGroundedSemanticCase({
          phaseOrKind: 'relatorio',
          companyName,
          empName,
          empRole,
          empDept,
          empAdmission: employee?.admissionDate ? empAdmission : undefined,
          category: extra.subject || getHrDocumentMeta(docType).title,
          infractionDateFmt: extra.incidentDate
            ? formatShortDatePt(extra.incidentDate)
            : extra.startDate
              ? formatShortDatePt(extra.startDate)
              : dateShort,
          factsText: polishedNotes || combinedUserNotes,
          legalAnalysis,
        })
      : null;

  // 1. PARECER TÉCNICO DE RECURSOS HUMANOS
  if (docType === 'parecer_rh') {
    const audience = extra.audience || recipientName || 'Direcção Geral / Administração';
    const subject = extra.subject ? normalizeInlinePhrase(extra.subject, language) : 'Apreciação Técnico-Laboral';
    const employeeLine = employee
      ? `\n**Trabalhador Envolvido:** ${empName} (N.º Mec. ${empMec}) — ${empRole}, afecto(a) ao departamento de ${empDept}${seniorityText ? ` (${seniorityText})` : ''}`
      : '';

    const factualBody = polishedNotes
      ? `Foi submetida à apreciação desta Direcção de Recursos Humanos a matéria relativa a **${subject}**, tendo sido objecto de verificação documental e enquadramento interno.\n\n${polishedNotes}`
      : `Foi submetida à análise técnica desta Direcção de Recursos Humanos a matéria relativa a **${subject}**, tendo sido consultados os registos administrativos e contratuais disponíveis na empresa.`;

    const primaryArticles =
      legalAnalysis && legalAnalysis.substantiveArticles.length > 0
        ? legalAnalysis.substantiveArticles
            .slice(0, 3)
            .map((a) => `**${a.article}** (${a.title})`)
            .join('; ')
        : '';

    const analyticalBody = [
      semanticCase && combinedUserNotes.trim().length >= 35
        ? semanticCase.syllogismPt
        : `Analisada a situação à luz das normas internas da **${companyName}** e da **Legislação Laboral Vigente**, impõe-se assegurar coerência decisória, estrito cumprimento dos procedimentos legais aplicáveis e respeito pelos princípios da legalidade, boa-fé, proporcionalidade e igualdade de tratamento.`,
      primaryArticles
        ? `No plano normativo, assumem particular relevância para o enquadramento do presente caso as disposições aplicáveis da Legislação Laboral Vigente, designadamente ${primaryArticles}.`
        : '',
      enrichment?.reasoningSynthesis || '',
      inlineLegClause,
    ]
      .filter(Boolean)
      .join('\n\n');

    const recommendationBody = [
      `Em face dos factos apurados e do enquadramento técnico-jurídico acima exposto, a Direcção de Recursos Humanos recomenda que a deliberação superior observe os seguintes vectores essenciais:`,
      `1. **Formalização Documental:** Reduzir a escrito a decisão adoptada e assegurar o respectivo registo e arquivamento no processo correspondente, salvaguardando plena rastreabilidade administrativa.`,
      `2. **Conformidade Legal e Prazos:** Garantir a observância rigorosa dos prazos, notificações e direitos de audiência ou informação previstos na **Legislação Laboral Vigente** antes da execução prática da medida.`,
      employee
        ? `3. **Comunicação ao Trabalhador:** Dar conhecimento formal da deliberação ao(à) trabalhador(a) **${empName}** mediante protocolo ou comprovativo de recepção assinado.`
        : `3. **Comunicação Interna:** Dar conhecimento formal às direcções e chefias envolvidas para execução uniforme e atempada.`,
    ].join('\n\n');

    return [
      `[center]**PARECER TÉCNICO DE RECURSOS HUMANOS N.º ${code}**[/center]`,
      `**Para:** ${audience}\n**De:** Direcção de Recursos Humanos — ${companyName}\n**Data:** ${dateShort}\n**Assunto:** ${subject}${employeeLine}`,
      companyIdentificationIntro,
      `**Emite**, por intermédio da sua Direcção de Recursos Humanos, o presente Parecer Técnico devidamente fundamentado nos termos seguintes:`,
      `**I. OBJECTO E ENQUADRAMENTO FACTUAL**`,
      factualBody,
      `**II. ANÁLISE TÉCNICA E ENQUADRAMENTO JURÍDICO-LABORAL**`,
      analyticalBody,
      `**III. CONCLUSÃO E RECOMENDAÇÃO FUNDAMENTADA**`,
      recommendationBody,
      `Submete-se o presente Parecer à consideração superior, permanecendo a decisão final sob competência exclusiva da Administração / Direcção Geral.`,
      placeDate,
    ].join('\n\n');
  }

  // 2. INFORMAÇÃO DE SERVIÇO
  if (docType === 'informacao_servico') {
    const audience = extra.audience || recipientName || 'Exmo. Sr. Director Geral / Administração';
    const subject = extra.subject ? normalizeInlinePhrase(extra.subject, language) : 'Exposição Técnica para Apreciação Superior';

    const exposition = polishedNotes
      ? polishedNotes
      : `Relativamente à matéria identificada em epígrafe, foram apurados pelo Departamento de Recursos Humanos os elementos administrativos e operacionais constantes dos registos internos da organização.`;

    const regulatory = [
      `Os factos e elementos acima expostos foram verificados face aos registos internos e às normas de organização em vigor na **${companyName}**, em estrita observância da **Legislação Laboral Vigente** e dos princípios de gestão responsável e transparência administrativa.`,
      enrichment?.reasoningSynthesis || '',
      inlineLegClause,
    ]
      .filter(Boolean)
      .join('\n\n');

    return [
      `[center]**INFORMAÇÃO DE SERVIÇO N.º ${code}**[/center]`,
      `**Para:** ${audience}\n**De:** Departamento de Recursos Humanos — ${companyName}\n**Data:** ${dateShort}\n**Assunto:** ${subject}${employee ? `\n**Trabalhador Referenciado:** ${empName} (N.º Mec. ${empMec} · ${empRole} · ${empDept})` : ''}`,
      companyIdentificationIntro,
      `**Submete**, através do Departamento de Recursos Humanos, à superior apreciação de V. Ex.ª a presente Informação de Serviço referente a **${subject}**:`,
      `**I. EXPOSIÇÃO DOS FACTOS E CONTEXTO OPERACIONAL**`,
      exposition,
      `**II. APRECIAÇÃO TÉCNICA E ENQUADRAMENTO REGULAMENTAR**`,
      regulatory,
      `**III. PROPOSTA PARA DESPACHO SUPERIOR**`,
      `Face ao exposto, submete-se a presente Informação à consideração superior de V. Ex.ª para despacho de concordância, autorização da actuação proposta ou emissão das orientações complementares que forem havidas por convenientes.`,
      placeDate,
    ].join('\n\n');
  }

  // 3. DESPACHO ADMINISTRATIVO
  if (docType === 'despacho_administrativo') {
    const audience =
      extra.audience ||
      recipientName ||
      (employee ? `${empName} (N.º Mec. ${empMec})` : 'Direcções, Chefias e Serviços Internos');
    const subject = extra.subject ? normalizeInlinePhrase(extra.subject, language) : 'Deliberação Administrativa';
    const effDate = extra.effectiveDate ? formatShortDatePt(extra.effectiveDate) : dateShort;

    const considerandos = polishedNotes
      ? `Considerando os elementos técnicos e operacionais submetidos à apreciação superior, bem como a necessidade de assegurar regularidade administrativa, disciplina organizacional e conformidade com a **Legislação Laboral Vigente**;\n\n${polishedNotes}`
      : `Considerando os elementos submetidos pelos Serviços de Recursos Humanos e a necessidade de assegurar o regular funcionamento administrativo da instituição, em estrita observância da **Legislação Laboral Vigente** e do Regulamento Interno;`;

    const directives =
      clauses.length >= 2
        ? clauses.map((c, idx) => `**${idx + 1}.º** — ${c}`).join('\n\n')
        : `**1.º** — É formalmente aprovada e determinada a execução das medidas administrativas respeitantes a **${subject}**, com produção de efeitos a partir de **${effDate}**.\n\n**2.º** — Compete à Direcção de Recursos Humanos assegurar a notificação formal dos interessados, o registo documental no arquivo competente e o acompanhamento da sua execução integral.`;

    return [
      `[center]**DESPACHO ADMINISTRATIVO N.º ${code}**[/center]`,
      `**Assunto:** ${subject}\n**Destinatário(s):** ${audience}\n**Produção de Efeitos:** ${effDate}`,
      companyIdentificationIntro,
      `No uso das competências de gestão, organização e direcção que lhe são conferidas pelos estatutos da sociedade e pela **Legislação Laboral Vigente**, **Determina** o seguinte:`,
      `**I. FUNDAMENTAÇÃO**`,
      [considerandos, inlineLegClause].filter(Boolean).join('\n\n'),
      `**II. DETERMINAÇÃO**`,
      directives,
      `Registe-se, notifique-se e cumpra-se.`,
      placeDate,
    ].join('\n\n');
  }

  // 4. COMUNICADO INTERNO & CIRCULAR ADMINISTRATIVA
  if (docType === 'comunicado' || docType === 'circular') {
    const isCircular = docType === 'circular';
    const audience =
      extra.audience ||
      recipientName ||
      (isCircular
        ? 'Todas as Direcções, Departamentos e Colaboradores'
        : 'Todos os Trabalhadores');
    const subject = extra.subject
      ? normalizeInlinePhrase(extra.subject, language)
      : isCircular
        ? 'Normas e Procedimentos Internos'
        : 'Comunicação Institucional';
    const effDate = extra.effectiveDate ? formatShortDatePt(extra.effectiveDate) : '';

    const operativeParagraph = isCircular
      ? `**Determina e leva ao conhecimento** de todas as unidades orgânicas e colaboradores, com vista à uniformização de procedimentos e ao cumprimento rigoroso das normas internas e da **Legislação Laboral Vigente**, as seguintes disposições:`
      : `**Comunica** a todos os destinatários acima identificados, com clareza e transparência institucional, as seguintes informações e orientações relativas a **${subject}**:`;

    const developedBody = polishedNotes
      ? clauses.length >= 3 && isCircular
        ? clauses.map((c, i) => `**${i + 1}.** ${c}`).join('\n\n')
        : polishedNotes
      : isCircular
        ? `**1.** Todas as unidades orgânicas deverão observar escrupulosamente as orientações definidas na presente Circular.\n\n**2.** Compete aos responsáveis de departamento assegurar a divulgação atempada e o acompanhamento do cumprimento junto das respectivas equipas.\n\n**3.** Quaisquer dúvidas de interpretação ou aplicação deverão ser prontamente submetidas à Direcção de Recursos Humanos.`
        : `No âmbito da organização interna e da melhoria contínua dos serviços prestados pela **${companyName}**, entram em vigor as orientações constantes do presente comunicado, solicitando-se a todos os colaboradores e chefias o rigoroso cumprimento das medidas estabelecidas.`;

    const validityLine = effDate
      ? `As presentes disposições entram em vigor e produzem plenos efeitos a partir do dia **${effDate}**${isCircular ? ', revogando quaisquer instruções internas anteriores que com elas conflituem' : ''}.`
      : isCircular
        ? `A presente Circular produz efeitos imediatos a partir da data da sua publicação e revoga quaisquer orientações internas anteriores que com ela conflituem.`
        : `O presente comunicado produz efeitos imediatos a partir da data da sua divulgação.`;

    return [
      `[center]**${isCircular ? 'CIRCULAR ADMINISTRATIVA' : 'COMUNICADO INTERNO'} N.º ${code}**[/center]`,
      `**Para:** ${audience}\n**De:** Direcção / Recursos Humanos — ${companyName}\n**Data:** ${dateShort}\n**Assunto:** ${subject}${effDate ? `\n**Vigência:** ${effDate}` : ''}`,
      companyIdentificationIntro,
      operativeParagraph,
      developedBody,
      enrichment?.reasoningSynthesis || '',
      validityLine,
      isCircular
        ? 'Compete a todas as chefias assegurar a leitura, divulgação e cumprimento integral da presente Circular pelas respectivas equipas.'
        : 'Contamos com a habitual colaboração, empenho e sentido de responsabilidade de todos os colaboradores.',
      placeDate,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 5. OFÍCIO INSTITUCIONAL
  if (docType === 'oficio') {
    const audience = extra.audience || recipientName || '[Entidade Destinatária]';
    const subject = extra.subject ? normalizeInlinePhrase(extra.subject, language) : 'Comunicação Institucional Oficial';

    const substantiveParagraph = polishedNotes
      ? polishedNotes
      : `Relativamente ao assunto identificado em epígrafe, vimos solicitar a melhor atenção e o competente tratamento administrativo junto dos serviços de V. Ex.as.`;

    return [
      `[center]**OFÍCIO N.º ${code}**[/center]`,
      `**À:** ${audience}${extra.referenceRef ? `\n**Ref.ª:** ${extra.referenceRef}` : ''}\n**Data:** ${dateShort}\n**Assunto:** ${subject}`,
      'Exmos. Senhores,',
      companyIdentificationIntro,
      `**Vem**, com a devida consideração e através do presente Ofício, dirigir-se a V. Ex.as para expor e submeter o seguinte:`,
      substantiveParagraph,
      enrichment?.reasoningSynthesis || '',
      `Face ao exposto, solicita-se a melhor análise e o devido encaminhamento administrativo relativamente à matéria em epígrafe, colocando-se esta instituição à inteira disposição para prestar quaisquer esclarecimentos ou juntar documentação complementar que se revele necessária.`,
      'Sem outro assunto de momento, apresentamos os nossos mais respeitosos cumprimentos institucionais.',
      placeDate,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 6. MEMORANDO INTERNO
  if (docType === 'memorando') {
    const audience = extra.audience || recipientName || 'Direcções e Chefias Internas';
    const subject = extra.subject ? normalizeInlinePhrase(extra.subject, language) : 'Alinhamento Operacional Interno';
    const deadline = extra.effectiveDate ? formatShortDatePt(extra.effectiveDate) : '';

    const bodyText = polishedNotes
      ? polishedNotes
      : 'Formalizam-se através do presente memorando as orientações operacionais relativas ao assunto em epígrafe, solicitando-se a coordenação atempada entre as áreas envolvidas e o cumprimento dos prazos estabelecidos.';

    return [
      `[center]**MEMORANDO INTERNO N.º ${code}**[/center]`,
      `**Para:** ${audience}\n**De:** Direcção de Recursos Humanos / Administração — ${companyName}\n**Data:** ${dateShort}\n**Assunto:** ${subject}${deadline ? `\n**Prazo / Referência:** ${deadline}` : ''}`,
      companyIdentificationIntro,
      `**Emite**, por intermédio da sua Direcção de Recursos Humanos, o presente Memorando Interno com o objectivo de formalizar e alinhar internamente os procedimentos e responsabilidades respeitantes a **${subject}**:`,
      `**ORIENTAÇÕES E ACÇÕES OPERACIONAIS**`,
      bodyText,
      enrichment?.reasoningSynthesis || '',
      `Solicita-se a colaboração e o estrito cumprimento por todas as unidades orgânicas abrangidas${deadline ? `, com observância da data de referência de **${deadline}**` : ''}.`,
      placeDate,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 7. PEDIDO DE ESCLARECIMENTOS ESCRITOS (imparcialidade estrita)
  if (docType === 'pedido_esclarecimento') {
    const incDate = extra.incidentDate ? formatShortDatePt(extra.incidentDate) : '[Data a confirmar]';
    const deadlineDays = extra.deadlineDays || '3';
    const neutralFacts = polishedNotes
      ? polishedNotes
      : `Relativamente à ocorrência registada em **${incDate}** no departamento de **${empDept}**, solicita-se a apresentação da sua versão detalhada dos acontecimentos.`;

    return [
      `[center]**PEDIDO DE ESCLARECIMENTOS ESCRITOS N.º ${code}**[/center]`,
      `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})\n**Função / Departamento:** ${empRole} — ${empDept}\n**Data da Ocorrência Reportada:** ${incDate}\n**Assunto:** Solicitação de Esclarecimentos Prévios e Audição Escrita`,
      companyIdentificationIntro,
      `**Solicita**, com vista ao apuramento objectivo, sereno e rigorosamente imparcial dos factos — **sem que a presente diligência constitua acusação formal nem aplicação de qualquer medida disciplinar** —, que V. Ex.ª preste esclarecimentos escritos relativamente à situação abaixo descrita:`,
      `**I. FACTOS A ESCLARECER**`,
      neutralFacts,
      `**II. PRAZO E GARANTIA DE AUDIÇÃO**`,
      `Nos termos dos princípios da boa-fé e do direito de audição consagrados na **Legislação Laboral Vigente**, solicita-se a entrega da sua resposta escrita no Departamento de Recursos Humanos no prazo máximo de **${deadlineDays} dia(s) útil(eis)** a contar da recepção desta comunicação, podendo anexar quaisquer documentos ou indicar elementos que considere úteis ao completo esclarecimento da matéria.`,
      `Os esclarecimentos prestados serão apreciados com total imparcialidade antes de qualquer avaliação administrativa ou deliberação ulterior.`,
      placeDate,
    ].join('\n\n');
  }

  // 8. NOTIFICAÇÃO DE AUSÊNCIA / FALTA INJUSTIFICADA
  if (docType === 'notificacao_ausencia') {
    const startFmt = extra.startDate ? formatShortDatePt(extra.startDate) : '[Data de Início]';
    const days = extra.absenceDays || '[N.º de dias]';
    const deadlineDays = extra.deadlineDays || '5';

    return [
      `[center]**NOTIFICAÇÃO DE AUSÊNCIA E INTERPELAÇÃO PARA JUSTIFICAÇÃO N.º ${code}**[/center]`,
      `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})\n**Função / Departamento:** ${empRole} — ${empDept}\n**Local de Trabalho:** ${empLocation}\n**Assunto:** Interpelação Formal para Justificação Documental de Ausências`,
      companyIdentificationIntro,
      `**Notifica e interpela formalmente** V. Ex.ª para os devidos efeitos legais, comunicando que os registos oficiais de assiduidade assinalam a sua ausência ao posto de trabalho desde o dia **${startFmt}**, perfazendo até à data de emissão desta notificação um total de **${days} dia(s)** sem comunicação prévia válida nem entrega de documento justificativo idóneo junto da chefia directa ou da Direcção de Recursos Humanos.`,
      polishedNotes || '',
      `Nos termos da **Legislação Laboral Vigente** (dever de assiduidade e regime legal de justificação de faltas — Artigos 84.º e 146.º a 152.º da LGT), fica V. Ex.ª formalmente interpelado(a) para, no prazo máximo de **${deadlineDays} dia(s) útil(eis)** a contar da recepção da presente notificação, apresentar documento comprovativo oficial que justifique as referidas ausências ou prestar os esclarecimentos escritos que tiver por convenientes.`,
      inlineLegClause,
      `*Adverte-se expressamente que a não apresentação de justificação documental válida no prazo assinalado determinará o enquadramento definitivo das ausências como faltas injustificadas, com os consequentes efeitos remuneratórios e disciplinares previstos na Legislação Laboral Vigente.*`,
      placeDate,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 9. AUTO DE ABANDONO DE TRABALHO
  if (docType === 'auto_abandono') {
    const startFmt = extra.startDate ? formatShortDatePt(extra.startDate) : '[Data de Início das Ausências]';
    const days = extra.absenceDays || '10';
    const contactsProse = extra.contactAttempts?.trim()
      ? polishNaturalLegalProse(extra.contactAttempts, language)
      : 'Foram realizadas diligências de contacto através dos meios constantes da ficha individual do trabalhador, sem obtenção de resposta, comparecimento ou entrega de documento justificativo.';
    const extraNotesProse = extra.details?.trim() ? polishNaturalLegalProse(extra.details, language) : '';

    return [
      `[center]**AUTO DE ABANDONO DE TRABALHO N.º ${code}**[/center]`,
      companyIdentificationIntro,
      `**Lavra**, aos **${dateLong}**, nos termos e para os efeitos da **Legislação Laboral Vigente**, o presente **Auto de Abandono de Trabalho** relativamente ao(à) trabalhador(a) **${empName}**, portador(a) do B.I. n.º **${empBi}**, NIF **${empNif}**, N.º Mecanográfico **${empMec}**, admitido(a) em **${empAdmission}**${seniorityText ? ` (${seniorityText})` : ''}, com a categoria/função de **${empRole}**, afecto(a) ao departamento de **${empDept}**, no local de trabalho em **${empLocation}**.`,
      `**I. APURAMENTO OBJECTIVO DOS FACTOS**`,
      `**1.º** — Conforme resulta dos registos oficiais de controlo de assiduidade, o(a) trabalhador(a) **${empName}** encontra-se ausente do seu posto de trabalho desde o dia **${startFmt}**, perfazendo até à presente data **${days} dia(s) útil(eis) consecutivo(s)** de ausência ininterrupta, sem autorização prévia, comunicação à chefia directa ou entrega de qualquer documento justificativo.`,
      `**2.º** — **Diligências de Contacto Realizadas:** ${contactsProse}`,
      extraNotesProse ? `**3.º** — **Elementos Complementares Registados:** ${extraNotesProse}` : '',
      `**II. ENQUADRAMENTO JURÍDICO E CONCLUSÃO**`,
      `A ausência prolongada, injustificada e acompanhada de total falta de comunicação ou manifestação de intenção de retomar a prestação laboral preenche os pressupostos legais do **abandono de trabalho** nos termos da **Legislação Laboral Vigente** (Artigo 229.º e disposições conexas aplicáveis da LGT).${inlineLegClause ? ` ${inlineLegClause}` : ''}`,
      `Por ser verdade e para constar oficialmente, lavra-se o presente Auto para arquivo no processo individual do(a) trabalhador(a), expedição da competente comunicação formal de cessação do vínculo por abandono de trabalho e apuramento dos créditos laborais devidos à data efectiva do último dia trabalhado.`,
      placeDate,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // 10. COMUNICAÇÃO DE ARQUIVAMENTO DE PROCESSO
  if (docType === 'comunicacao_arquivamento') {
    const procRef = extra.processRef || '[Referência do Processo]';
    const rationale = polishedNotes
      ? polishedNotes
      : 'Após apreciação imparcial de todos os elementos instrutórios recolhidos e das justificações apresentadas, concluiu-se pela inexistência de fundamento para a aplicação de qualquer medida disciplinar.';

    return [
      `[center]**COMUNICAÇÃO DE ARQUIVAMENTO DE PROCESSO N.º ${code}**[/center]`,
      `**Exmo.(a) Sr.(a):** ${empName} (N.º Mec. ${empMec})\n**Função / Departamento:** ${empRole} — ${empDept}\n**Processo / Diligência Referenciada:** ${procRef}\n**Assunto:** Encerramento e Arquivamento Sem Aplicação de Sanção Disciplinar`,
      companyIdentificationIntro,
      `**Notifica formalmente** V. Ex.ª de que, concluída a análise rigorosa e imparcial dos elementos constantes do processo **${procRef}**, foi deliberado o seu **encerramento e arquivamento definitivo**, sem aplicação de qualquer sanção disciplinar.`,
      rationale,
      `Nos termos da **Legislação Laboral Vigente**, o presente arquivamento não produz qualquer registo sancionatório desfavorável nem afecta a antiguidade, a avaliação disciplinar ou os demais direitos contratuais de V. Ex.ª, mantendo-se integralmente regular o vínculo jurídico-laboral.`,
      inlineLegClause,
      `Sem outro assunto de momento, apresentamos os nossos cordiais cumprimentos.`,
      placeDate,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return null;
}

/**
 * UNIVERSAL OFFLINE HR DOCUMENT TEXTUAL INTELLIGENCE ENGINE
 *
 * Applies the exact same depth of comprehension, oral/orthographic cleanup,
 * logical development, grounded legal framing, and mandatory self-review
 * implemented for Disciplinary Processes across ALL 32 HR document models —
 * WITHOUT ever appending "Referências Jurídicas e Doutrinais Contextuais Consultadas".
 */
export function developHrDocumentOffline(
  params: DevelopHrDocumentOfflineParams
): string {
  const language: AppLanguage = params.language || 'pt-ao';
  const cfg = params.config || readAutomationConfig();

  // 1. Polish ALL free-text extra fields before rendering any template
  const polishedExtra: Record<string, string> = {};
  for (const [k, v] of Object.entries(params.extraFields || {})) {
    const trimmed = (v || '').trim();
    if (!trimmed) {
      polishedExtra[k] = '';
    } else if (FREE_TEXT_EXTRA_KEYS.has(k)) {
      polishedExtra[k] =
        k === 'purpose' || k === 'scope' || k === 'clauseChanged' || k === 'allowances'
          ? normalizeInlinePhrase(trimmed, language)
          : polishNaturalLegalProse(trimmed, language);
    } else {
      polishedExtra[k] = trimmed;
    }
  }

  const rawCustom = (params.customInstructions || '').trim();
  const polishedCustom = rawCustom ? polishNaturalLegalProse(rawCustom, language) : '';

  const combinedUserNotes = [polishedExtra.details, polishedCustom]
    .filter(Boolean)
    .join('\n\n');

  if (polishedCustom) {
    polishedExtra.details = combinedUserNotes;
  }

  // 2. For analytical, managerial & disciplinary HR models, synthesize full structured prose
  if (language === 'pt-ao' || language === 'pt') {
    const richDeveloped = buildDevelopedBodyForAnalyticalOrDisciplinaryDoc({
      docType: params.docType,
      code: params.code,
      issueDate: params.issueDate,
      company: params.company,
      employee: params.employee,
      recipientName: params.recipientName || '',
      extra: polishedExtra,
      combinedUserNotes,
      language,
      enrichment: params.enrichment,
    });

    if (richDeveloped) {
      const cleaned = stripContextualWebReferencesBlock(richDeveloped);
      const refined = reviewAndRefineDraft(cleaned, language);
      return language === 'pt-ao' ? toAngolaPreAO90(refined) : refined;
    }
  }

  // 3. For declarations, contracts, career & operational models: generate from polished fields
  //    and enrich intelligently with computed seniority and natural integration of custom notes
  let draft = generateHrDocumentDraft({
    docType: params.docType,
    code: params.code,
    issueDate: params.issueDate,
    company: params.company,
    employee: params.employee,
    recipientName: params.recipientName || '',
    extra: polishedExtra,
  });

  // Automatically enrich seniority declarations with exact calculated service length when admissionDate exists
  if (
    params.employee?.admissionDate &&
    params.docType === 'declaracao_antiguidade'
  ) {
    const endRef = polishedExtra.endDate || params.issueDate;
    const seniority = computeSeniorityDescriptionPt(params.employee.admissionDate, endRef);
    if (seniority && !draft.includes(seniority)) {
      const targetAnchor = 'mantém vínculo laboral';
      if (draft.includes(targetAnchor)) {
        draft = draft.replace(
          targetAnchor,
          `perfazendo **${seniority}**, ${targetAnchor}`
        );
      }
    }
  }

  // If the template did not have an extra.details slot and the user provided customInstructions,
  // weave the polished custom paragraph naturally right before the purpose / solemn closing block
  if (polishedCustom && !draft.includes(polishedCustom.slice(0, Math.min(40, polishedCustom.length)))) {
    const closingMarkerRegex =
      /\n(?=(?:A presente declaração é emitida|Por ser verdade|Por ser expressão da verdade|Para constar|Para os devidos efeitos internos|Registe-se,|Cumpra-se|Feito em duplicado|Lido, achado conforme|Lido, compreendido|Lida e achada conforme|Submete-se à consideração superior|Na expectativa|Sem outro assunto|Agradecemos|Colocamo-nos|Felicitamo-lo|O presente relatório foi partilhado|O\(A\) trabalhador\(a\) declara|O trabalhador declara|[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ][a-záàâãéêíóôõúç]+,\s+aos\s+\d{2}))/;
    const match = closingMarkerRegex.exec(draft);
    if (match && match.index > 80) {
      draft = `${draft.slice(0, match.index).trimEnd()}\n\n${polishedCustom}\n\n${draft
        .slice(match.index)
        .trimStart()}`;
    } else {
      draft = `${draft.trimEnd()}\n\n${polishedCustom}`;
    }
  }

  // Explicitly ensure NO "Referências Jurídicas e Doutrinais Contextuais Consultadas" appear in HR documents
  const cleaned = stripContextualWebReferencesBlock(draft);
  const refined = reviewAndRefineDraft(cleaned, language);
  return cfg && language === 'pt-ao' ? toAngolaPreAO90(refined) : refined;
}
