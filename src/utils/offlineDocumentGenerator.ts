import type { AppLanguage, CompanySettings, DisciplinaryProcess, Employee } from '../types';
import type { AutomationConfig } from './automationConfig';
import { getActiveLexinaAgentConfig } from './lexinaAgentConfig';
import { analyzeFactsForLgt } from './lgtLegalEngine';
import { buildGroundedSemanticCase } from './offlineLegalReasoningEngine';
import { countCalendarDaysBetween, countWorkingDaysBetween, formatDatePt, todayIso } from './lgtData';
import {
  polishNaturalLegalProse,
  reviewAndRefineDraft,
  type OfflineEnrichmentBundle,
} from './offlineCognitiveSynthesizer';
import { resolveDistinctSignerLines } from './documentSignatureSanitizer';
import { capitalizePortugueseMonths, toAngolaPreAO90 } from './ptAngolaOrthography';

type BaseDocLanguage = Exclude<AppLanguage, 'pt-ao'>;

function toBaseDocLanguage(lang: AppLanguage): BaseDocLanguage {
  return lang === 'pt-ao' ? 'pt' : lang;
}

export interface OfflineWarningParams {
  company: Partial<CompanySettings>;
  employee: Partial<Employee>;
  templateType: string;
  severity: string;
  infractionDate: string;
  infractionSummary: string;
  legalBasis: string;
  code: string;
  language: AppLanguage;
  issuerName?: string;
  enrichment?: OfflineEnrichmentBundle;
}

export interface OfflinePdParams {
  phase: 'abertura' | 'convocatoria' | 'entrevista' | 'acta' | 'relatorio' | 'decisao';
  company: Partial<CompanySettings>;
  employee?: Partial<Employee>;
  process: Partial<DisciplinaryProcess>;
  extraInput?: string;
  language: AppLanguage;
  enrichment?: OfflineEnrichmentBundle;
}

export interface OfflineReportParams {
  company: Partial<CompanySettings>;
  periodLabel: string;
  stats: Record<string, unknown>;
  language: AppLanguage;
  enrichment?: OfflineEnrichmentBundle;
}

export interface OfflineTranslateParams {
  content: string;
  targetLanguage: AppLanguage;
  documentType?: string;
}

function safeVal(value: string | undefined | null, fallback = 'N/D'): string {
  const trimmed = (value || '').trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function formatLongDate(isoDate: string | undefined, language: AppLanguage): string {
  const effective = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : todayIso();
  const [y, m, d] = effective.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const localeMap: Record<AppLanguage, string> = {
    'pt-ao': 'pt-AO',
    pt: 'pt-PT',
    en: 'en-GB',
    fr: 'fr-FR',
    es: 'es-ES',
  };
  try {
    const formatted = new Intl.DateTimeFormat(localeMap[language] || 'pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(dateObj);
    return language === 'pt-ao' ? capitalizePortugueseMonths(formatted) : formatted;
  } catch {
    return formatDatePt(effective);
  }
}

interface InfractionProfile {
  dutyViolated: Record<BaseDocLanguage, string>;
  proportionalityNote: Record<BaseDocLanguage, string>;
  questions: Record<BaseDocLanguage, string[]>;
}

/**
 * Deterministic legal classifier for Angolan General Labour Law (Legislação Laboral Vigente — LGT).
 * Inspects infraction category, template type, and facts text to select precise legal duties
 * and tailored interview questions without requiring any AI model.
 */
function classifyInfractionProfile(categoryOrType: string, facts = ''): InfractionProfile {
  const text = `${categoryOrType} ${facts}`.toLowerCase();

  if (text.includes('falta') || text.includes('ausên') || text.includes('assiduid') || text.includes('absent')) {
    return {
      dutyViolated: {
        pt: 'Dever de assiduidade e comparecimento regular ao serviço (Legislação Laboral Vigente — LGT, regime de faltas e disciplina laboral)',
        en: 'Duty of regular attendance and timely justification of absences (Angolan Labour Applicable Labour Legislation — LGT)',
        fr: 'Devoir d’assiduité et de justification régulière des absences (Conforme Legislação Laboral Vigente)',
        es: 'Deber de asiduidad y justificación oportuna de ausencias (Conforme Legislação Laboral Vigente)',
      },
      proportionalityNote: {
        pt: 'Avaliada a continuidade ou interpolação das ausências injustificadas, o impacto operacional no setor e a eventual existência de antecedentes disciplinares.',
        en: 'Assessed based on consecutive or interpolated unjustified absences, operational impact on the unit, and prior disciplinary record.',
        fr: 'Évaluée au regard du caractère consécutif ou répété des absences injustifiées, de l’impact opérationnel et des antécédents disciplinaires.',
        es: 'Evaluada considerando la continuidad o reiteración de las ausencias injustificadas, el impacto operativo y los antecedentes disciplinarios.',
      },
      questions: {
        pt: [
          'Confirma as datas de ausência ao serviço indicadas na Convocatória e Descrição dos Factos?',
          'Comunicou previamente a ausência à chefia direta ou aos Recursos Humanos? Por que meio e em que data?',
          'Dispõe de documento justificativo válido (atestado médico, declaração oficial ou comprovativo de força maior) referente aos dias em causa?',
          'Tem conhecimento das regras internas de assiduidade e dos deveres previstos na Legislação Laboral Vigente?',
          'Pretende indicar testemunhas, juntar documentos ou apresentar circunstâncias atenuantes relevantes?',
        ],
        en: [
          'Do you confirm the dates of absence recorded in the Notice of Hearing and Statement of Charges?',
          'Did you notify your direct supervisor or Human Resources prior to the absence, and through which channel?',
          'Do you hold any valid documentary justification (medical certificate or official proof) covering the days in question?',
          'Are you aware of internal attendance policies and statutory attendance duties under Applicable Labour Legislation (LGT)?',
          'Would you like to submit documents, name witnesses, or state mitigating circumstances for the record?',
        ],
        fr: [
          'Confirmez-vous les dates d’absence indiquées dans la Convocation et l’Exposé des Faits ?',
          'Avez-vous prévenu préalablement votre supérieur hiérarchique ou les Ressources Humaines ?',
          'Disposez-vous d’un justificatif valable (certificat médical ou attestation officielle) pour les jours concernés ?',
          'Avez-vous connaissance du règlement interne d’assiduité et des devoirs prévus par la Legislação Laboral Vigente ?',
          'Souhaitez-vous produire des pièces, citer des témoins ou exposer des circonstances atténuantes ?',
        ],
        es: [
          '¿Confirma las fechas de ausencia indicadas en la Convocatoria y Relación de Hechos?',
          '¿Comunicó previamente la ausencia a su superior directo o a Recursos Humanos y por qué medio?',
          '¿Dispone de algún justificante documental válido (certificado médico o constancia oficial) para los días señalados?',
          '¿Conoce las normas internas de asistencia y los deberes previstos en la Conforme a la Legislación Laboral Vigente?',
          '¿Desea aportar documentos, indicar testigos o exponer circunstancias atenuantes en su defensa?',
        ],
      },
    };
  }

  if (text.includes('desobed') || text.includes('insubord') || text.includes('recus')) {
    return {
      dutyViolated: {
        pt: 'Dever de obediência às ordens e instruções legítimas da entidade empregadora e superiores hierárquicos (Legislação Laboral Vigente — LGT)',
        en: 'Duty of obedience to lawful operational orders and hierarchical instructions (Angolan Labour Applicable Labour Legislation — LGT)',
        fr: 'Devoir d’obéissance aux ordres et instructions légitimes de l’employeur et des supérieurs (Conforme Legislação Laboral Vigente)',
        es: 'Deber de obediencia a las órdenes e instrucciones legítimas del empleador y superiores jerárquicos (Conforme Legislação Laboral Vigente)',
      },
      proportionalityNote: {
        pt: 'Ponderada a legitimidade da orientação hierárquica, a sua conformidade com a categoria profissional e a perturbação causada à disciplina interna.',
        en: 'Weighed against the lawfulness of the instruction, alignment with the employee’s job category, and disruption to workplace discipline.',
        fr: 'Appréciée selon la légitimité de l’instruction, son adéquation à la fonction et la perturbation causée à la discipline interne.',
        es: 'Ponderada según la legitimidad de la instrucción, su correspondencia con la categoría profesional y el impacto en la disciplina interna.',
      },
      questions: {
        pt: [
          'Confirma ter recebido a ordem ou instrução de serviço descrita na participação dos factos?',
          'Quais foram os motivos concretos que levaram à recusa ou incumprimento da orientação recebida?',
          'Comunicou algum impedimento técnico, de segurança ou funcional ao superior hierárquico no momento da ordem?',
          'Reconhece que a tarefa determinada se integra nas atribuições normais da sua função profissional?',
          'Deseja indicar testemunhas presenciais ou juntar provas documentais em sua defesa?',
        ],
        en: [
          'Do you confirm receiving the operational order or instruction described in the statement of charges?',
          'What concrete reasons led to the refusal or non-execution of the instruction given?',
          'Did you communicate any technical, safety, or operational impediment at the time the order was issued?',
          'Do you acknowledge that the assigned task falls within the regular duties of your position?',
          'Do you wish to present witnesses or documentary evidence to substantiate your defense?',
        ],
        fr: [
          'Confirmez-vous avoir reçu l’ordre ou l’instruction de service décrite dans l’exposé des faits ?',
          'Quels motifs concrets expliquent le refus ou l’inexécution de cette instruction ?',
          'Avez-vous signalé un empêchement technique ou de sécurité au moment où l’instruction a été donnée ?',
          'Reconnaissez-vous que la tâche relevait des attributions normales de votre poste ?',
          'Souhaitez-vous citer des témoins ou verser des pièces justificatives au dossier ?',
        ],
        es: [
          '¿Confirma haber recibido la orden o instrucción laboral descrita en la relación de hechos?',
          '¿Cuáles fueron los motivos concretos que llevaron al incumplimiento o negativa a ejecutar la instrucción?',
          '¿Comunicó algún impedimento técnico o de seguridad a su superior en el momento de recibir la orden?',
          '¿Reconoce que la tarea encomendada corresponde a las funciones habituales de su cargo?',
          '¿Desea presentar testigos o pruebas documentales en su defensa?',
        ],
      },
    };
  }

  if (text.includes('seguran') || text.includes('higiene') || text.includes('epi') || text.includes('shst') || text.includes('safety')) {
    return {
      dutyViolated: {
        pt: 'Dever de observância rigorosa das normas de Segurança, Higiene e Saúde no Trabalho — SHST e uso de EPI (Legislação Laboral Vigente — LGT)',
        en: 'Duty to strictly observe Occupational Health & Safety (OHS) protocols and mandatory PPE usage (Conforme Legislação Laboral Vigente)',
        fr: 'Devoir de respect strict des règles de Sécurité, Hygiène et Santé au Travail (SHST) et port des EPI (Conforme Legislação Laboral Vigente)',
        es: 'Deber de cumplimiento estricto de las normas de Seguridad, Higiene y Salud en el Trabajo (SHST) y uso de EPI (Conforme Legislação Laboral Vigente)',
      },
      proportionalityNote: {
        pt: 'Considerado o risco criado para a integridade física do próprio trabalhador, de colegas e de instalações, bem como a disponibilização prévia de EPI e formação.',
        en: 'Evaluated considering physical safety risk to the worker, colleagues, and facilities, as well as prior PPE provision and training.',
        fr: 'Évaluée selon le risque encouru pour l’intégrité physique du salarié, des collègues et des installations, et la fourniture préalable des EPI.',
        es: 'Evaluada considerando el riesgo para la integridad física del trabajador, compañeros e instalaciones, así como la entrega previa de EPI.',
      },
      questions: {
        pt: [
          'Recebeu formação e instruções internas sobre as normas obrigatórias de Segurança, Higiene e Saúde no Trabalho (SHST)?',
          'A entidade empregadora disponibilizou os Equipamentos de Proteção Individual (EPI) necessários à atividade?',
          'Por que motivo não foram cumpridos os procedimentos de segurança ou utilizado o EPI na data da ocorrência?',
          'Tem consciência dos riscos físicos e operacionais gerados pelo incumprimento dessas normas?',
          'Pretende apresentar esclarecimentos adicionais, documentos ou testemunhas presenciais?',
        ],
        en: [
          'Were you trained and informed on mandatory Occupational Health & Safety protocols?',
          'Were all required Personal Protective Equipment (PPE) items made available by the employer?',
          'Why were the required safety procedures or PPE not observed on the date of the incident?',
          'Are you aware of the physical and operational hazards resulting from non-compliance?',
          'Do you wish to provide additional clarifications, documents, or eyewitnesses?',
        ],
        fr: [
          'Avez-vous reçu une formation sur les règles obligatoires de Sécurité et Santé au Travail (SHST) ?',
          'L’employeur a-t-il mis à votre disposition les Équipements de Protection Individuelle (EPI) requis ?',
          'Pour quelle raison les consignes de sécurité ou le port des EPI n’ont-ils pas été respectés ?',
          'Avez-vous conscience des risques physiques et opérationnels engendrés ?',
          'Souhaitez-vous apporter des précisions complémentaires ou citer des témoins ?',
        ],
        es: [
          '¿Recibió formación e instrucciones sobre las normas obligatorias de Seguridad e Higiene en el Trabajo (SHST)?',
          '¿La empresa puso a su disposición los Equipos de Protección Individual (EPI) necesarios?',
          '¿Por qué motivo no se cumplieron los protocolos de seguridad o el uso de EPI en la fecha indicada?',
          '¿Es consciente de los riesgos físicos y operativos derivados de dicho incumplimiento?',
          '¿Desea aportar aclaraciones adicionales, documentos o testigos presenciales?',
        ],
      },
    };
  }

  if (text.includes('neglig') || text.includes('preju') || text.includes('patrim') || text.includes('equipamento') || text.includes('zelo')) {
    return {
      dutyViolated: {
        pt: 'Dever de zelo, diligência profissional e conservação dos bens e equipamentos da empresa (Legislação Laboral Vigente — LGT)',
        en: 'Duty of professional diligence, care, and preservation of company assets and equipment (Conforme Legislação Laboral Vigente)',
        fr: 'Devoir de zèle, de diligence professionnelle et de préservation des biens de l’entreprise (Conforme Legislação Laboral Vigente)',
        es: 'Deber de celo, diligencia profesional y conservación de los bienes y equipos de la empresa (Conforme Legislação Laboral Vigente)',
      },
      proportionalityNote: {
        pt: 'Apreciado o grau de diligência exigível à função, a extensão dos danos ou riscos operacionais causados e a pronta comunicação do incidente.',
        en: 'Assessed based on the standard of care expected for the role, extent of operational damage or risk, and timely incident reporting.',
        fr: 'Appréciée selon le niveau de diligence attendu pour la fonction, l’ampleur du préjudice et la rapidité du signalement.',
        es: 'Evaluada según el grado de diligencia exigible al cargo, el alcance de los daños o riesgos y la comunicación oportuna.',
      },
      questions: {
        pt: [
          'Confirma a sua intervenção direta no procedimento, equipamento ou operação descrita nos factos?',
          'Foram observados os protocolos técnicos e verificações padrão antes e durante a execução da tarefa?',
          'Comunicou imediatamente à chefia direta logo que detetou a falha ou anomalia operacional?',
          'Existiram fatores externos ou limitações de meios técnicos que considere relevantes para explicar o ocorrido?',
          'Deseja juntar relatórios técnicos, evidências documentais ou indicar testemunhas?',
        ],
        en: [
          'Do you confirm your direct involvement in the procedure, equipment, or operation described in the charges?',
          'Were standard technical checks and internal protocols followed before and during execution?',
          'Did you immediately alert your direct supervisor upon noticing the operational issue?',
          'Were there external factors or technical limitations relevant to explaining what occurred?',
          'Would you like to submit technical reports, evidence, or witness names?',
        ],
        fr: [
          'Confirmez-vous votre intervention directe dans l’opération ou l’équipement décrit dans les faits ?',
          'Les protocoles techniques et contrôles internes ont-ils été respectés avant et pendant l’exécution ?',
          'Avez-vous immédiatement informé votre responsable dès la détection de l’anomalie ?',
          'Des facteurs externes ou matériels expliquent-ils selon vous l’incident constaté ?',
          'Souhaitez-vous produire des rapports techniques ou citer des témoins ?',
        ],
        es: [
          '¿Confirma su intervención directa en el procedimiento, equipo u operación descrita en los hechos?',
          '¿Se cumplieron los protocolos técnicos y verificaciones estándar antes y durante la ejecución?',
          '¿Comunicó de inmediato a su superior en cuanto detectó la anomalía o incidencia?',
          '¿Existieron factores externos o limitaciones técnicas relevantes para explicar lo ocurrido?',
          '¿Desea adjuntar informes técnicos, pruebas o indicar testigos?',
        ],
      },
    };
  }

  if (text.includes('sigilo') || text.includes('falsifica') || text.includes('conflito') || text.includes('fraude') || text.includes('lealdade')) {
    return {
      dutyViolated: {
        pt: 'Dever de lealdade, probidade, fidelidade e guarda de sigilo profissional (Legislação Laboral Vigente — LGT)',
        en: 'Duty of loyalty, integrity, probity, and professional confidentiality (Angolan Labour Applicable Labour Legislation — LGT)',
        fr: 'Devoir de loyauté, de probité et de confidentialité professionnelle (Conforme Legislação Laboral Vigente)',
        es: 'Deber de lealtad, probidad y confidencialidad profesional (Conforme Legislação Laboral Vigente)',
      },
      proportionalityNote: {
        pt: 'Ponderada a quebra da relação de confiança essencial ao contrato de trabalho, a intencionalidade da conduta e a exposição institucional.',
        en: 'Weighed against the breach of essential contractual trust, intent of conduct, and institutional exposure.',
        fr: 'Évaluée au regard de la rupture du lien de confiance contractuel, de l’intention et de l’exposition institutionnelle.',
        es: 'Ponderada según el quebranto de la confianza esencial del contrato laboral, la intencionalidad y el impacto institucional.',
      },
      questions: {
        pt: [
          'Confirma a autoria ou participação nos registos, documentos ou divulgação de informação descritos na Convocatória?',
          'Dispunha de autorização expressa da Direção ou superior competente para praticar o ato em causa?',
          'Tem conhecimento das obrigações contratuais e legais de probidade e sigilo profissional previstas na Legislação Laboral Vigente?',
          'Que justificação objetiva apresenta para os elementos probatórios constantes dos autos?',
          'Pretende apresentar documentos ou indicar testemunhas em sua defesa?',
        ],
        en: [
          'Do you confirm authorship or involvement in the records, documents, or disclosure described in the charges?',
          'Did you hold express authorization from Management or your supervisor for such action?',
          'Are you aware of the contractual and statutory confidentiality and integrity duties under Conforme Legislação Laboral Vigente?',
          'What objective explanation do you provide regarding the documentary evidence on file?',
          'Do you wish to submit supporting documents or indicate witnesses?',
        ],
        fr: [
          'Confirmez-vous être l’auteur ou avoir participé aux faits ou divulgations décrits dans la Convocation ?',
          'Disposiez-vous d’une autorisation expresse de la Direction pour cet acte ?',
          'Connaissez-vous les obligations de probité et de confidentialité prévues par la Legislação Laboral Vigente ?',
          'Quelle explication objective apportez-vous face aux pièces figurant au dossier ?',
          'Souhaitez-vous produire des justificatifs ou citer des témoins ?',
        ],
        es: [
          '¿Confirma su autoría o participación en los registros, documentos o divulgación descritos en la Convocatoria?',
          '¿Contaba con autorización expresa de la Dirección o superior competente para dicho acto?',
          '¿Conoce las obligaciones de probidad y confidencialidad previstas en la Legislação Laboral Vigente?',
          '¿Qué explicación objetiva ofrece frente a las evidencias que constan en el expediente?',
          '¿Desea aportar documentos o indicar testigos en su defensa?',
        ],
      },
    };
  }

  return {
    dutyViolated: {
      pt: 'Deveres gerais de urbanidade, zelo, disciplina e cumprimento das normas internas e contratuais (Legislação Laboral Vigente — LGT)',
      en: 'General duties of workplace conduct, diligence, discipline, and compliance with internal rules (Conforme Legislação Laboral Vigente)',
      fr: 'Devoirs généraux de discipline, de respect, de diligence et de conformité au règlement interne (Conforme Legislação Laboral Vigente)',
      es: 'Deberes generales de conducta, diligencia, disciplina y cumplimiento del reglamento interno (Conforme Legislação Laboral Vigente)',
    },
    proportionalityNote: {
      pt: 'Apreciados os factos provados, o grau de culpa do trabalhador, as circunstâncias atenuantes e agravantes, bem como a proporcionalidade exigida pela Legislação Laboral Vigente.',
      en: 'Evaluated considering established facts, degree of culpability, mitigating/aggravating factors, and proportionality under Conforme Legislação Laboral Vigente.',
      fr: 'Appréciée selon les faits établis, le degré de faute, les circonstances atténuantes/aggravantes et la proportionnalité exigée par la Legislação Laboral Vigente.',
      es: 'Evaluada considerando los hechos probados, el grado de culpa, atenuantes/agravantes y la proporcionalidad exigida por la Legislação Laboral Vigente.',
    },
    questions: {
      pt: [
        'Toma inteiro conhecimento dos factos e da infração disciplinar descritos na Convocatória recebida?',
        'Confirma ou contesta, no todo ou em parte, os factos relatados na participação interna?',
        'Como descreve, de forma cronológica e objetiva, o sucedido na data da ocorrência?',
        'Existem circunstâncias atenuantes, justificações operacionais ou provas documentais que deseje apresentar?',
        'Pretende indicar testemunhas ou acrescentar alguma declaração final para constar da Acta?',
      ],
      en: [
        'Have you reviewed and understood all facts described in the Notice of Hearing and Statement of Charges?',
        'Do you confirm or dispute, in whole or in part, the facts reported in the internal notice?',
        'How do you describe, chronologically and objectively, what occurred on the reported date?',
        'Are there mitigating circumstances, operational explanations, or documents you wish to submit?',
        'Do you wish to indicate witnesses or add any closing statement to the Hearing Minutes?',
      ],
      fr: [
        'Avez-vous pris pleine connaissance des faits décrits dans la Convocation reçue ?',
        'Confirmez-vous ou contestez-vous, en tout ou en partie, les faits rapportés ?',
        'Comment décrivez-vous de manière chronologique et objective les événements survenus ?',
        'Existe-t-il des circonstances atténuantes ou des pièces justificatives que vous souhaitez présenter ?',
        'Souhaitez-vous citer des témoins ou ajouter une déclaration finale au Procès-Verbal ?',
      ],
      es: [
        '¿Tiene pleno conocimiento de los hechos y la infracción descritos en la Convocatoria recibida?',
        '¿Confirma o rebate, total o parcialmente, los hechos recogidos en la participación interna?',
        '¿Cómo describe de forma cronológica y objetiva lo sucedido en la fecha indicada?',
        '¿Existen circunstancias atenuantes, explicaciones operativas o pruebas documentales que desee aportar?',
        '¿Desea indicar testigos o añadir alguna declaración final para que conste en el Acta?',
      ],
    },
  };
}

export function generateOfflineWarningDocument(
  params: OfflineWarningParams,
  config: AutomationConfig
): string {
  const lang = params.language || 'pt-ao';
  const baseLang = toBaseDocLanguage(lang);
  const companyName = safeVal(params.company.companyName, 'Entidade Empregadora');
  const city = safeVal(params.company.city, 'Luanda');
  const legalRep = safeVal(
    params.issuerName || params.company.legalRepresentative,
    'Direção de Recursos Humanos'
  );
  const legalRepRole = safeVal(params.company.legalRepresentativeRole, 'Direção de Recursos Humanos');
  const distinctLegalRep = resolveDistinctSignerLines(legalRep, legalRepRole);
  const signerBlockLines = distinctLegalRep.secondaryLine
    ? `**${distinctLegalRep.primaryLine}**  \n${distinctLegalRep.secondaryLine}`
    : `**${distinctLegalRep.primaryLine}**`;
  const empName = safeVal(params.employee.fullName, 'Trabalhador(a)');
  const empMec = safeVal(params.employee.mecNumber, 'N/D');
  const empRole = safeVal(params.employee.role, 'N/D');
  const empDept = safeVal(params.employee.department, 'N/D');
  const empBi = (params.employee.biNumber || '').trim();
  const code = safeVal(params.code, 'ADV-001');
  const infractionDateFmt = formatDatePt(params.infractionDate);
  const issueDateLong = formatLongDate(todayIso(), lang);
  const profile = classifyInfractionProfile(params.templateType, params.infractionSummary);
  const rawFacts = safeVal(
    params.infractionSummary,
    'Incumprimento dos deveres laborais conforme participação interna registada.'
  );
  const facts =
    params.enrichment?.polishedNarrative?.trim() || polishNaturalLegalProse(rawFacts, lang) || rawFacts;
  const legalAnalysis = analyzeFactsForLgt({
    category: params.templateType,
    factsText: facts,
    phaseOrKind: 'warning',
    severity: params.severity,
  });
  const semanticCase = buildGroundedSemanticCase({
    phaseOrKind: 'warning',
    companyName,
    empName,
    empRole,
    empDept,
    empAdmission: params.employee.admissionDate ? formatDatePt(params.employee.admissionDate) : undefined,
    category: params.templateType,
    infractionDateFmt,
    factsText: facts,
    severity: params.severity,
    legalAnalysis,
  });
  const formattedFactsPt =
    semanticCase.fluentFactsNarrativePt || semanticCase.numberedArticlesOfCharge.join('\n\n');
  const legalBasis = safeVal(
    params.legalBasis,
    legalAnalysis.substantiveArticles.map((a) => a.article).join('; ')
  );
  const agentCfg = getActiveLexinaAgentConfig();
  const isConcise =
    config.draftingStyle === 'executivo_direto' || agentCfg.writingStyle === 'executivo_directo';

  const copy = {
    pt: {
      title: 'ADVERTÊNCIA ESCRITA (ADMOESTAÇÃO REGISTADA)',
      ref: 'Referência',
      placeDate: 'Local e Data',
      severity: 'Classificação da Infracção',
      recipientHdr: 'IDENTIFICAÇÃO DO TRABALHADOR',
      lblName: 'Nome Completo',
      lblMec: 'N.º Mecanográfico',
      lblRole: 'Função / Cargo',
      lblDept: 'Departamento',
      lblBi: 'Bilhete de Identidade',
      subject: `**ASSUNTO:** Comunicação Formal de Advertência Escrita — ${params.templateType}`,
      salutation: `Exmo(a). Senhor(a) **${empName}**,`,
      secFacts: 'I. EXPOSIÇÃO CIRCUNSTANCIADA DOS FACTOS',
      factsIntro: semanticCase.synthesizedFactLeadPt,
      secLegal: 'II. FUNDAMENTAÇÃO E SUBSUNÇÃO JURÍDICA (Conforme Legislação Laboral Vigente)',
      legalBody: isConcise
        ? [
            semanticCase.syllogismPt,
            `- **Enquadramento Normativo Aplicável:** ${legalBasis}\n- **Grau de Culpa e Gravidade:** Infracção **${params.severity}** — ${semanticCase.culpabilityLabelPt}.`,
            legalAnalysis.customLegislationBlock
              ? `**Legislação Complementar / Normas Internas Aplicáveis:**\n${legalAnalysis.customLegislationBlock}`
              : '',
            legalAnalysis.criminalCivilQualificationPt || '',
            legalAnalysis.proportionalityParagraph,
          ]
            .filter(Boolean)
            .join('\n\n')
        : [
            semanticCase.syllogismPt,
            legalAnalysis.legalReasoningParagraph,
            semanticCase.evidenceAnchors.length > 0
              ? `**Suporte Factual e Elementos Verificados:** A ocorrência encontra respaldo nos elementos objectivamente referidos na participação interna (${semanticCase.evidenceAnchors.join('; ')}), conferindo consistência à verificação disciplinar.`
              : '',
            `- **Base Legal Complementar:** ${legalBasis}\n- **Qualificação da Gravidade:** Infracção **${params.severity}** — ${legalAnalysis.extractedIndicators.severityAssessment}.`,
            `**Ponderação de Proporcionalidade (Artigos 92.º e 93.º da LGT):**\n${semanticCase.proportionalityMatrixBulletsPt.map((b) => `- ${b}`).join('\n')}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
      secDet: config.includeLgtCitations ? 'III. DETERMINAÇÃO DISCIPLINAR E ADVERTÊNCIA PREVENTIVA' : 'II. DETERMINAÇÃO DISCIPLINAR E ADVERTÊNCIA PREVENTIVA',
      detConcise: `Face aos factos objectivamente apurados, a **${companyName}** aplica-lhe a medida disciplinar de **Admoestação Registada (Advertência Escrita)** nos termos dos **Artigos 86.º, 87.º, alínea b) e 88.º da LGT (Legislação Laboral Vigente)**, com averbamento no seu processo individual (Artigo 95.º). Exorta-se ao ${semanticCase.correctiveExpectationPt}, *sob pena de instauração de Processo Disciplinar em caso de reincidência*.`,
      detFormal: `Face à matéria factual apurada, à apreciação de proporcionalidade efectuada e no legítimo exercício do poder disciplinar conferido pelos **Artigos 86.º, 87.º, alínea b), 88.º, 92.º e 93.º da Legislação Laboral Vigente**, a **${companyName}** delibera aplicar-lhe a medida disciplinar de **Admoestação Registada (Advertência Escrita)**, determinando o respectivo registo no seu processo individual de trabalhador (**Artigo 95.º da LGT**).\n\nEsta medida reveste finalidade essencialmente correctiva e pedagógica, exortando-se V. Ex.ª à rectificação imediata da conduta verificada, devendo assegurar doravante o **${semanticCase.correctiveExpectationPt}**. *Alerta-se expressamente que a reincidência ou a prática de nova infracção laboral poderá fundamentar a instauração de Processo Disciplinar formal e a aplicação de medidas sancionatórias mais gravosas previstas na lei, incluindo o despedimento disciplinar com justa causa (Artigos 281.º e 282.º da Legislação Laboral Vigente).*`,
      complianceNote: `> **Nota de Conformidade e Direito de Reclamação (Conforme Legislação Laboral Vigente — Artigos 95.º e 96.º):** Documento emitido em duplicado (um exemplar entregue ao trabalhador e outro arquivado no seu processo individual). Assiste ao trabalhador o direito de tomar conhecimento, assinar recibo e exercer reclamação ou impugnação nos termos e prazos legais.`,
      sigHdr: 'TOMADA DE CONHECIMENTO E ASSINATURAS',
      sigBody: `**Pela Entidade Empregadora (${companyName}):**\n\n____________________________________________  \n${signerBlockLines}  \nData: ____ / ____ / ________\n\n**Recibo e Tomada de Conhecimento do Trabalhador:**\n\nDeclaro que recebi um exemplar da presente Advertência Escrita em ____ / ____ / ________.\n\n____________________________________________  \n**${empName}** (N.º Mec. ${empMec})  \nData: ____ / ____ / ________\n\n**Em caso de recusa de assinatura (2 Testemunhas presenciais):**\n\n1. ____________________________________  Data: ____ / ____ / ________  \n2. ____________________________________  Data: ____ / ____ / ________`,
    },
    en: {
      title: 'WRITTEN WARNING (RECORDED ADMONITION)',
      ref: 'Reference',
      placeDate: 'Place & Date',
      severity: 'Severity Classification',
      recipientHdr: 'EMPLOYEE IDENTIFICATION',
      lblName: 'Full Name',
      lblMec: 'Employee No. (Mec.)',
      lblRole: 'Position',
      lblDept: 'Department',
      lblBi: 'ID Number',
      subject: `**SUBJECT:** Written Warning Notice — ${params.templateType}`,
      salutation: `Dear **${empName}**,`,
      secFacts: 'I. STATEMENT OF FACTS',
      factsIntro: `Following internal verification conducted by **${companyName}**, it was recorded that on **${infractionDateFmt}**, the following conduct occurred:`,
      secLegal: 'II. LEGAL AND REGULATORY FRAMEWORK',
      legalBody: `The conduct described above breaches your statutory duties under **Angolan General Labour Law (Applicable Labour Legislation of 27 December — LGT)** and internal company regulations:\n\n- **Breached Duty:** ${profile.dutyViolated.en}\n- **Legal Basis:** ${legalBasis}\n- **Disciplinary Qualification:** **${params.severity}** infraction under the principles of legality and proportionality.`,
      secDet: config.includeLgtCitations ? 'III. DISCIPLINARY DETERMINATION' : 'II. DISCIPLINARY DETERMINATION',
      detConcise: `Accordingly, **${companyName}** hereby issues this **Written Warning (Recorded Admonition)** to be filed in your personnel record. Immediate rectification is required; recurrence may trigger stricter sanctions.`,
      detFormal: `In view of the established facts and the proportionality criteria laid down in Applicable Labour Legislation, **${companyName}** applies the disciplinary measure of **Written Warning (Recorded Admonition)**, to be permanently recorded in your individual employee file.\n\nYou are formally notified to immediately rectify the reported conduct and strictly comply with your statutory and contractual duties. Any recurrence or further breach may result in a formal **Disciplinary Process** and stricter sanctions permitted by law, including dismissal for just cause.`,
      complianceNote: `> **Compliance — Conforme Legislação Laboral Vigente Note:** Issued in duplicate (one copy for the employee and one for the personnel file). The employee has the right to acknowledge receipt and submit written observations within statutory terms.`,
      sigHdr: 'ACKNOWLEDGEMENT AND SIGNATURES',
      sigBody: `**For the Employer (${companyName}):**\n\n____________________________________________  \n${signerBlockLines}  \nDate: ____ / ____ / ________\n\n**Employee Acknowledgement of Receipt:**\n\nI confirm receipt of a copy of this Written Warning on ____ / ____ / ________.\n\n____________________________________________  \n**${empName}** (Mec. ${empMec})  \nDate: ____ / ____ / ________\n\n**In case of refusal to sign (2 Eyewitnesses):**\n\n1. ____________________________________  Date: ____ / ____ / ________  \n2. ____________________________________  Date: ____ / ____ / ________`,
    },
    fr: {
      title: 'AVERTISSEMENT ÉCRIT (ADMONESTATION ENREGISTRÉE)',
      ref: 'Référence',
      placeDate: 'Lieu et Date',
      severity: 'Gravité de l’Infraction',
      recipientHdr: 'IDENTIFICATION DU SALARIÉ',
      lblName: 'Nom Complet',
      lblMec: 'N.º Matricule',
      lblRole: 'Fonction',
      lblDept: 'Département',
      lblBi: 'Pièce d’Identité',
      subject: `**OBJET :** Notification d’Avertissement Écrit — ${params.templateType}`,
      salutation: `Madame / Monsieur **${empName}**,`,
      secFacts: 'I. EXPOSÉ DES FAITS',
      factsIntro: `À la suite des constatations internes effectuées par **${companyName}**, les faits suivants ont été relevés en date du **${infractionDateFmt}** :`,
      secLegal: 'II. CADRE JURIDIQUE ET OBLIGATIONS VIOLÉES',
      legalBody: `Les faits exposés constituent un manquement aux obligations prévues par la **Legislação Laboral Vigente** et le règlement intérieur :\n\n- **Devoir Violé :** ${profile.dutyViolated.fr}\n- **Base Légale :** ${legalBasis}\n- **Qualification :** Infraction **${params.severity}**, appréciée selon les principes de légalité et de proportionnalité.`,
      secDet: config.includeLgtCitations ? 'III. DÉCISION DISCIPLINAIRE' : 'II. DÉCISION DISCIPLINAIRE',
      detConcise: `En conséquence, **${companyName}** vous notifie le présent **Avertissement Écrit**, versé à votre dossier personnel. Un redressement immédiat est exigé sous peine de sanctions plus sévères en cas de récidive.`,
      detFormal: `Au vu des faits établis et en vertu du pouvoir disciplinaire conféré par la Legislação Laboral Vigente, **${companyName}** décide de vous infliger la sanction d’**Avertissement Écrit (Admonestation Enregistrée)**, inscrite à votre dossier individuel.\n\nVous êtes formellement invité(e) à corriger immédiatement votre comportement et à respecter strictement vos obligations professionnelles. Toute récidive pourra entraîner l’ouverture d’une **Procédure Disciplinaire** pouvant aller jusqu’au licenciement pour juste motif.`,
      complianceNote: `> **Note de Conformité (Conforme Legislação Laboral Vigente) :** Document établi en double exemplaire (un pour le salarié, un pour le dossier personnel). Le salarié dispose du droit de formuler des observations écrites dans les délais légaux.`,
      sigHdr: 'ACCUSÉ DE RÉCEPTION ET SIGNATURES',
      sigBody: `**Pour l’Employeur (${companyName}) :**\n\n____________________________________________  \n${signerBlockLines}  \nDate : ____ / ____ / ________\n\n**Accusé de Réception du Salarié :**\n\nJe reconnais avoir reçu un exemplaire du présent Avertissement Écrit le ____ / ____ / ________.\n\n____________________________________________  \n**${empName}** (Matricule ${empMec})  \nDate : ____ / ____ / ________\n\n**En cas de refus de signature (2 Témoins) :**\n\n1. ____________________________________  Date : ____ / ____ / ________  \n2. ____________________________________  Date : ____ / ____ / ________`,
    },
    es: {
      title: 'ADVERTENCIA ESCRITA (AMONESTACIÓN REGISTRADA)',
      ref: 'Referencia',
      placeDate: 'Lugar y Fecha',
      severity: 'Gravedad de la Infracción',
      recipientHdr: 'IDENTIFICACIÓN DEL TRABAJADOR',
      lblName: 'Nombre Completo',
      lblMec: 'N.º Mecanográfico',
      lblRole: 'Cargo / Función',
      lblDept: 'Departamento',
      lblBi: 'Documento de Identidad',
      subject: `**ASUNTO:** Comunicación de Advertencia Escrita — ${params.templateType}`,
      salutation: `Estimado(a) Sr(a). **${empName}**,`,
      secFacts: 'I. RELACIÓN DE HECHOS',
      factsIntro: `Mediante la presente le comunicamos formalmente que, según verificación interna realizada por **${companyName}**, en fecha **${infractionDateFmt}** se constató el siguiente hecho:`,
      secLegal: 'II. FUNDAMENTO LEGAL Y DEBERES INCUMPLIDOS',
      legalBody: `La conducta descrita constituye incumplimiento de los deberes laborales establecidos en la **Ley General del Trabajo de Angola (Legislación Laboral Vigente, de 27 de Diciembre — LGT)** y el Reglamento Interno:\n\n- **Deber Incumplido:** ${profile.dutyViolated.es}\n- **Base Legal Aplicable:** ${legalBasis}\n- **Calificación:** Infracción **${params.severity}**, en ejercicio del poder disciplinario bajo criterios de legalidad y proporcionalidad.`,
      secDet: config.includeLgtCitations ? 'III. DETERMINACIÓN DISCIPLINARIA' : 'II. DETERMINACIÓN DISCIPLINARIA',
      detConcise: `En consecuencia, **${companyName}** le aplica la sanción de **Advertencia Escrita (Amonestación Registrada)** para constancia en su expediente personal. Se requiere rectificación inmediata para evitar medidas más severas.`,
      detFormal: `A la vista de los hechos acreditados y conforme a la Legislación Laboral Vigente, **${companyName}** resuelve aplicarle la medida disciplinaria de **Advertencia Escrita (Amonestación Registrada)**, con registro en su expediente individual.\n\nQueda formalmente advertido(a) de corregir de inmediato la conducta señalada y cumplir rigurosamente sus deberes laborales. La reincidencia o nueva infracción podrá dar lugar a la incoación de un **Proceso Disciplinario** y sanciones más graves, incluido el despido con justa causa.`,
      complianceNote: `> **Nota de Conformidad (Conforme Legislação Laboral Vigente):** Emitido por duplicado (un ejemplar para el trabajador y otro para el expediente). El trabajador tiene derecho a acusar recibo y presentar observaciones por escrito.`,
      sigHdr: 'RECIBÍ Y FIRMAS',
      sigBody: `**Por la Entidad Empleadora (${companyName}):**\n\n____________________________________________  \n${signerBlockLines}  \nFecha: ____ / ____ / ________\n\n**Recibí del Trabajador:**\n\nDeclaro haber recibido copia de la presente Advertencia Escrita en fecha ____ / ____ / ________.\n\n____________________________________________  \n**${empName}** (N.º Mec. ${empMec})  \nFecha: ____ / ____ / ________\n\n**En caso de negativa a firmar (2 Testigos):**\n\n1. ____________________________________  Fecha: ____ / ____ / ________  \n2. ____________________________________  Fecha: ____ / ____ / ________`,
    },
  }[baseLang];

  const sections: string[] = [
    `# ${copy.title}`,
    `**${copy.ref}:** ${code}  \n**${copy.placeDate}:** ${city}, ${issueDateLong}  \n**${copy.severity}:** ${params.severity}`,
    `## ${copy.recipientHdr}`,
    `- **${copy.lblName}:** ${empName}\n- **${copy.lblMec}:** ${empMec}\n- **${copy.lblRole}:** ${empRole}\n- **${copy.lblDept}:** ${empDept}${empBi ? `\n- **${copy.lblBi}:** ${empBi}` : ''}`,
    copy.subject,
    copy.salutation,
    `## ${copy.secFacts}`,
    `${copy.factsIntro}\n\n${baseLang === 'pt' ? formattedFactsPt : facts}${
      params.enrichment?.reasoningSynthesis ? `\n\n${params.enrichment.reasoningSynthesis}` : ''
    }`,
  ];

  if (config.includeLgtCitations) {
    const groundingSuffix = params.enrichment?.legalAndWebGroundingBlock
      ? `\n\n${params.enrichment.legalAndWebGroundingBlock}`
      : '';
    sections.push(`## ${copy.secLegal}`, `${copy.legalBody}${groundingSuffix}`);
  }

  sections.push(`## ${copy.secDet}`, isConcise ? copy.detConcise : copy.detFormal);

  if (config.includeComplianceChecklist) {
    sections.push(copy.complianceNote);
  }

  const output = reviewAndRefineDraft(sections.join('\n\n'), lang);
  return lang === 'pt-ao' || (baseLang === 'pt' && agentCfg.enforceAngolanPreAO90)
    ? toAngolaPreAO90(output)
    : output;
}

export function generateOfflinePdDocument(
  params: OfflinePdParams,
  config: AutomationConfig
): string {
  const { phase, company, employee, process: proc, extraInput, language } = params;
  const lang = language || 'pt-ao';
  const baseLang = toBaseDocLanguage(lang);
  const agentCfg = getActiveLexinaAgentConfig();
  const finalizePt = (doc: string) => {
    const refined = reviewAndRefineDraft(doc, lang);
    return lang === 'pt-ao' || (baseLang === 'pt' && agentCfg.enforceAngolanPreAO90)
      ? toAngolaPreAO90(refined)
      : refined;
  };
  const companyName = safeVal(company.companyName, 'Entidade Empregadora');
  const companyNif = safeVal(company.nif, 'N/D');
  const city = safeVal(company.city, 'Luanda');
  const legalRep = safeVal(company.legalRepresentative, 'Direção Geral / Recursos Humanos');
  const legalRepRole = safeVal(company.legalRepresentativeRole, 'Direção de Recursos Humanos');
  const instructor = safeVal(proc.instructorName || company.instructorDefault, 'Instrutor do Processo');

  const empName = safeVal(proc.employeeName || employee?.fullName, 'Trabalhador Arguido');
  const empMec = safeVal(proc.employeeMec || employee?.mecNumber, 'N/D');
  const empRole = safeVal(proc.employeeRole || employee?.role, 'N/D');
  const empDept = safeVal(proc.employeeDepartment || employee?.department, 'N/D');
  const empBi = (employee?.biNumber || '').trim();
  const empAdmission = employee?.admissionDate ? formatDatePt(employee.admissionDate) : '';

  const code = safeVal(proc.code, 'PD-001');
  const category = safeVal(proc.infractionCategory, 'Infração Disciplinar (Conforme Legislação Laboral Vigente)');
  const infractionDateFmt = formatDatePt(proc.infractionDate);
  const knowledgeDateFmt = formatDatePt(proc.knowledgeDate);
  const convocationDateFmt = formatDatePt(proc.convocationDate || todayIso());
  const interviewDateFmt = formatDatePt(proc.interviewDate);
  const interviewTime = safeVal(proc.interviewTime, '09:00');
  const interviewLocation = safeVal(proc.interviewLocation, `${companyName} — ${city}`);
  const decisionDateFmt = formatDatePt(proc.decisionDate || todayIso());
  const todayLong = formatLongDate(todayIso(), lang);
  const rawFacts = safeVal(
    proc.factsInput,
    'Factos constantes da participação disciplinar interna anexa aos autos.'
  );
  const facts =
    params.enrichment?.polishedNarrative?.trim() || polishNaturalLegalProse(rawFacts, lang) || rawFacts;
  const rawInterviewNotes = safeVal(
    [proc.interviewNotes, extraInput].filter(Boolean).join('\n\n'),
    lang === 'en'
      ? 'The employee presented verbal defense clarifications during the disciplinary interview.'
      : lang === 'fr'
        ? 'Le salarié a présenté ses explications de défense lors de l’entretien disciplinaire.'
        : lang === 'es'
          ? 'El trabajador presentó sus descargos verbales durante la entrevista disciplinaria.'
          : 'O trabalhador apresentou os esclarecimentos verbais recolhidos em sede de audição disciplinar.'
  );
  const interviewNotes = polishNaturalLegalProse(rawInterviewNotes, lang) || rawInterviewNotes;
  const enrichmentGrounding = params.enrichment?.legalAndWebGroundingBlock || '';
  const finalMeasure = safeVal(
    proc.finalMeasure,
    lang === 'en'
      ? 'Disciplinary measure to be determined by Management'
      : lang === 'fr'
        ? 'Mesure disciplinaire à arrêter par la Direction'
        : lang === 'es'
          ? 'Medida disciplinaria a resolver por la Dirección'
          : 'Medida disciplinar a deliberar pela Direção'
  );

  const profile = classifyInfractionProfile(category, facts);
  const isDismissalCheck = finalMeasure.toLowerCase().includes('despedimento');
  const pdLegalAnalysis = analyzeFactsForLgt({
    category,
    factsText: facts,
    phaseOrKind: phase,
    preventiveSuspension: Boolean(proc.preventiveSuspension),
    isDismissal: isDismissalCheck,
  });
  const pdSemanticCase = buildGroundedSemanticCase({
    phaseOrKind: phase,
    companyName,
    empName,
    empRole,
    empDept,
    empAdmission: empAdmission || undefined,
    category,
    infractionDateFmt,
    factsText: facts,
    interviewNotes: proc.interviewNotes,
    extraInput,
    workerPresent: proc.workerPresent,
    finalMeasure,
    legalAnalysis: pdLegalAnalysis,
  });
  const structuredFactsPt = pdSemanticCase.numberedArticlesOfCharge.join('\n\n');
  const fluentFactsPt = pdSemanticCase.fluentFactsNarrativePt || structuredFactsPt;
  const openingDays = countWorkingDaysBetween(proc.knowledgeDate, todayIso());
  const convocationDays = countWorkingDaysBetween(
    proc.convocationDate || todayIso(),
    proc.interviewDate
  );
  const decisionElapsed = countCalendarDaysBetween(proc.interviewDate, proc.decisionDate || todayIso());
  const maxOpenDays = company.prescriptionDays || 22;
  const minConvDays = company.convocationMinDays || 3;
  const maxDecisionDays = company.decisionMaxDays || 30;
  const isConcise =
    config.draftingStyle === 'executivo_direto' || agentCfg.writingStyle === 'executivo_directo';

  const lbl = {
    pt: {
      worker: 'Trabalhador',
      mec: 'N.º Mecanográfico',
      role: 'Função / Categoria',
      dept: 'Departamento',
      bi: 'Bilhete de Identidade',
      adm: 'Data de Admissão',
      procNo: 'Processo N.º',
      employer: 'Entidade Empregadora',
      placeDate: 'Local e Data',
      instructor: 'Instrutor(a)',
    },
    en: {
      worker: 'Employee',
      mec: 'Employee No. (Mec.)',
      role: 'Position / Category',
      dept: 'Department',
      bi: 'ID Number',
      adm: 'Hire Date',
      procNo: 'Process No.',
      employer: 'Employer',
      placeDate: 'Place & Date',
      instructor: 'Investigator',
    },
    fr: {
      worker: 'Salarié',
      mec: 'N.º Matricule',
      role: 'Fonction / Catégorie',
      dept: 'Département',
      bi: 'Pièce d’Identité',
      adm: 'Date d’Embauche',
      procNo: 'Procédure N.º',
      employer: 'Employeur',
      placeDate: 'Lieu et Date',
      instructor: 'Instructeur',
    },
    es: {
      worker: 'Trabajador',
      mec: 'N.º Mecanográfico',
      role: 'Cargo / Categoría',
      dept: 'Departamento',
      bi: 'Documento de Identidad',
      adm: 'Fecha de Ingreso',
      procNo: 'Proceso N.º',
      employer: 'Empleador',
      placeDate: 'Lugar y Fecha',
      instructor: 'Instructor(a)',
    },
  }[baseLang];

  const workerBlock = `- **${lbl.worker}:** ${empName}\n- **${lbl.mec}:** ${empMec}\n- **${lbl.role}:** ${empRole}\n- **${lbl.dept}:** ${empDept}${empBi ? `\n- **${lbl.bi}:** ${empBi}` : ''}${empAdmission ? `\n- **${lbl.adm}:** ${empAdmission}` : ''}`;

  // Build in Portuguese (primary legal template) and, when baseLang !== 'pt', build native localized structure
  if (baseLang !== 'pt') {
    const t = {
      en: {
        aberturaTitle: 'OPENING ORDER OF DISCIPLINARY PROCESS',
        convTitle: 'NOTICE OF DISCIPLINARY HEARING AND STATEMENT OF CHARGES',
        entTitle: 'STRUCTURED DISCIPLINARY INTERVIEW GUIDE',
        actaTitle: 'DISCIPLINARY INTERVIEW MINUTES (ACTA)',
        relTitle: 'FINAL DISCIPLINARY PROCESS REPORT',
        decTitle: 'FORMAL NOTICE OF FINAL DISCIPLINARY DECISION',
        sWorker: 'ACCUSED EMPLOYEE IDENTIFICATION',
        sFacts: 'REPORTED FACTS & INFRACTION DETAILS',
        sLegal: 'STATUTORY COMPLIANCE & LEGAL BASIS (Conforme Legislação Laboral Vigente)',
        sOrder: 'OPENING ORDER & APPOINTMENT OF INVESTIGATOR',
        sHearing: 'SCHEDULED HEARING DETAILS',
        sRights: 'EMPLOYEE DEFENSE RIGHTS (Conforme Legislação Laboral Vigente)',
        sQuestions: 'TAILORED INTERVIEW QUESTIONS',
        sDefense: 'EMPLOYEE STATEMENTS & DEFENSE',
        sProposal: 'REASONED PROPOSAL OF DISCIPLINARY MEASURE',
        sDecision: 'FINAL DETERMINATION',
        sSig: 'SIGNATURES & ACKNOWLEDGEMENT',
        cat: 'Infraction Category',
        infDate: 'Infraction Date',
        knowDate: 'Employer Knowledge Date',
        convDate: 'Notice Date',
        intDate: 'Interview Date & Time',
        intLoc: 'Location',
        suspensionYes:
          'Preventive suspension is ordered during investigation WITH FULL REMUNERATION preserved as mandated by Angolan Conforme Legislação Laboral Vigente.',
        suspensionNo:
          'No preventive suspension is applied; the employee remains on normal duty during investigation.',
        presentTxt: `The accused employee **${empName}** was **PRESENT**${proc.workerAccompaniedBy?.trim() ? `, accompanied by **${proc.workerAccompaniedBy.trim()}**` : ', waiving accompaniment'}.`,
        absentTxt: `**ABSENCE RECORDED:** Despite formal notification on ${convocationDateFmt}, **${empName}** did not attend the scheduled hearing.`,
      },
      fr: {
        aberturaTitle: 'DÉCISION D’OUVERTURE DE PROCÉDURE DISCIPLINAIRE',
        convTitle: 'CONVOCATION À L’ENTRETIEN DISCIPLINAIRE ET EXPOSÉ DES FAITS',
        entTitle: 'GUIDE STRUCTURÉ D’ENTRETIEN DISCIPLINAIRE',
        actaTitle: 'PROCÈS-VERBAL D’ENTRETIEN DISCIPLINAIRE (ACTA)',
        relTitle: 'RAPPORT FINAL DE PROCÉDURE DISCIPLINAIRE',
        decTitle: 'NOTIFICATION DE DÉCISION DISCIPLINAIRE FINALE',
        sWorker: 'IDENTIFICATION DU SALARIÉ CONCERNÉ',
        sFacts: 'FAITS REPROCHÉS ET QUALIFICATION',
        sLegal: 'CONFORMITÉ LÉGALE ET DÉLAIS (Conforme Legislação Laboral Vigente)',
        sOrder: 'DÉCISION D’OUVERTURE ET NOMINATION DE L’INSTRUCTEUR',
        sHearing: 'CONVOCATION À L’AUDITION',
        sRights: 'DROITS DE LA DÉFENSE (Conforme Legislação Laboral Vigente)',
        sQuestions: 'QUESTIONNAIRE D’AUDITION STRUCTURÉ',
        sDefense: 'DÉCLARATIONS ET DÉFENSE DU SALARIÉ',
        sProposal: 'PROPOSITION MOTIVÉE DE SANCTION',
        sDecision: 'DÉCISION FINALE',
        sSig: 'SIGNATURES ET ACCUSÉ DE RÉCEPTION',
        cat: 'Catégorie d’Infraction',
        infDate: 'Date des Faits',
        knowDate: 'Date de Connaissance',
        convDate: 'Date de Convocation',
        intDate: 'Date et Heure d’Entretien',
        intLoc: 'Lieu',
        suspensionYes:
          'Une suspension préventive est prononcée AVEC MAINTIEN INTÉGRAL DE LA RÉMUNÉRATION Conforme Legislação Laboral Vigente.',
        suspensionNo:
          'Aucune suspension préventive n’est appliquée ; le salarié reste en fonction durant l’instruction.',
        presentTxt: `Le salarié **${empName}** était **PRÉSENT**${proc.workerAccompaniedBy?.trim() ? `, accompagné de **${proc.workerAccompaniedBy.trim()}**` : ', sans accompagnant'}.`,
        absentTxt: `**ABSENCE CONSTATÉE :** Régulièrement convoqué le ${convocationDateFmt}, **${empName}** ne s’est pas présenté à l’entretien.`,
      },
      es: {
        aberturaTitle: 'AUTO DE APERTURA DE PROCESO DISCIPLINARIO',
        convTitle: 'CONVOCATORIA A ENTREVISTA DISCIPLINARIA Y PLIEGO DE CARGOS',
        entTitle: 'GUION ESTRUCTURADO DE ENTREVISTA DISCIPLINARIA',
        actaTitle: 'ACTA DE ENTREVISTA DISCIPLINARIA',
        relTitle: 'INFORME FINAL DEL PROCESO DISCIPLINARIO',
        decTitle: 'NOTIFICACIÓN FORMAL DE DECISIÓN FINAL',
        sWorker: 'IDENTIFICACIÓN DEL TRABAJADOR',
        sFacts: 'HECHOS IMPUTADOS Y CATEGORÍA',
        sLegal: 'CUMPLIMIENTO LEGAL Y PLAZOS (Conforme Legislação Laboral Vigente)',
        sOrder: 'RESOLUCIÓN DE APERTURA Y DESIGNACIÓN DE INSTRUCTOR',
        sHearing: 'DATOS DE LA ENTREVISTA',
        sRights: 'DERECHOS DE DEFENSA (Conforme Legislação Laboral Vigente)',
        sQuestions: 'PREGUNTAS ESTRUCTURADAS DE AUDIENCIA',
        sDefense: 'DECLARACIONES Y DEFENSA DEL TRABAJADOR',
        sProposal: 'PROPUESTA FUNDAMENTADA DE MEDIDA DISCIPLINARIA',
        sDecision: 'DECISIÓN FINAL',
        sSig: 'FIRMAS Y ACUSE DE RECIBO',
        cat: 'Categoría de Infracción',
        infDate: 'Fecha del Hecho',
        knowDate: 'Fecha de Conocimiento',
        convDate: 'Fecha de Convocatoria',
        intDate: 'Fecha y Hora de Entrevista',
        intLoc: 'Lugar',
        suspensionYes:
          'Se dispone la suspensión preventiva CON MANTENIMIENTO ÍNTEGRO DEL SALARIO Conforme Legislação Laboral Vigente.',
        suspensionNo:
          'No se aplica suspensión preventiva; el trabajador continúa en sus funciones habituales.',
        presentTxt: `Compareció **PRESENTE** el trabajador **${empName}**${proc.workerAccompaniedBy?.trim() ? `, acompañado por **${proc.workerAccompaniedBy.trim()}**` : ', sin acompañante'}.`,
        absentTxt: `**INASISTENCIA REGISTRADA:** Pese a haber sido convocado en fecha ${convocationDateFmt}, **${empName}** no compareció.`,
      },
    }[baseLang];

    const headerMeta = `**${lbl.procNo}:** ${code}  \n**${lbl.employer}:** ${companyName} (NIF: ${companyNif})  \n**${lbl.placeDate}:** ${city}, ${todayLong}  \n**${lbl.instructor}:** ${instructor}`;

    if (phase === 'abertura') {
      return [
        `# ${t.aberturaTitle}`,
        headerMeta,
        `## I. ${t.sWorker}`,
        workerBlock,
        `## II. ${t.sFacts}`,
        `- **${t.cat}:** ${category}\n- **${t.infDate}:** ${infractionDateFmt}\n- **${t.knowDate}:** ${knowledgeDateFmt}\n\n${facts}`,
        config.includeLgtCitations
          ? `## III. ${t.sLegal}\n\n- **Conforme Legislação Laboral Vigente:** ${profile.dutyViolated[baseLang]}\n- **Timeliness (${maxOpenDays} working days):** ${openingDays !== null ? `${Math.max(0, openingDays)} working days elapsed (${openingDays <= maxOpenDays ? 'COMPLIANT' : 'REVIEW REQUIRED'})` : `Within ${maxOpenDays} working days statutory limit`}.`
          : '',
        `## ${config.includeLgtCitations ? 'IV' : 'III'}. ${t.sOrder}`,
        `1. Formal initiation of Disciplinary Process **${code}** against **${empName}**.\n2. Appointment of **${instructor}** as Investigating Officer.\n3. ${proc.preventiveSuspension ? t.suspensionYes : t.suspensionNo}`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    if (phase === 'convocatoria') {
      return [
        `# ${t.convTitle}`,
        headerMeta,
        `## ${t.sWorker}`,
        workerBlock,
        `## I. ${t.sHearing}`,
        `- **${t.intDate}:** ${interviewDateFmt} · ${interviewTime}\n- **${t.intLoc}:** ${interviewLocation}\n- **${lbl.instructor}:** ${instructor}`,
        `## II. ${t.sFacts}`,
        `- **${t.cat}:** ${category} (${infractionDateFmt})\n\n${facts}`,
        config.includeLgtCitations
          ? `## III. ${t.sRights}\n\n- **${profile.dutyViolated[baseLang]}**\n- Minimum advance notice: **${minConvDays} working days**${convocationDays !== null ? ` (verified: ${convocationDays} working days)` : ''}.\n- Full right to attend, present defense, submit evidence/witnesses, and bring a trusted companion under Angolan Conforme Legislação Laboral Vigente.`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    if (phase === 'entrevista') {
      return [
        `# ${t.entTitle}`,
        headerMeta,
        `## I. ${t.sWorker}`,
        workerBlock,
        `## II. ${t.sFacts}`,
        `> ${facts}`,
        `## III. ${t.sQuestions} (${category})`,
        profile.questions[baseLang].map((q, idx) => `${idx + 1}. ${q}`).join('\n\n'),
        extraInput?.trim() ? `## IV. Notes\n\n${extraInput.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    if (phase === 'acta') {
      return [
        `# ${t.actaTitle}`,
        headerMeta,
        `## I. ${t.sHearing}`,
        `- **${t.intDate}:** ${interviewDateFmt} · ${interviewTime}\n- **${t.intLoc}:** ${interviewLocation}\n\n${proc.workerPresent !== false ? t.presentTxt : t.absentTxt}`,
        `## II. ${t.sFacts}`,
        facts,
        `## III. ${t.sDefense}`,
        interviewNotes,
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    if (phase === 'relatorio') {
      return [
        `# ${t.relTitle}`,
        headerMeta,
        `## I. ${t.sWorker}`,
        `${workerBlock}\n- **${t.cat}:** ${category}\n- **${t.infDate}:** ${infractionDateFmt} | **${t.intDate}:** ${interviewDateFmt}`,
        `## II. ${t.sFacts} & ${t.sDefense}`,
        `${facts}\n\n${interviewNotes}`,
        config.includeLgtCitations
          ? `## III. ${t.sLegal}\n\n- ${profile.dutyViolated[baseLang]}\n- ${profile.proportionalityNote[baseLang]}\n- Decision deadline: within **${maxDecisionDays} days** after interview (${interviewDateFmt}).`
          : '',
        `## ${config.includeLgtCitations ? 'IV' : 'III'}. ${t.sProposal}`,
        `> **${finalMeasure}**`,
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    return [
      `# ${t.decTitle}`,
      headerMeta,
      `## ${t.sWorker}`,
      workerBlock,
      `## I. ${t.sFacts}`,
      `${category} (${infractionDateFmt}) — ${facts}`,
      config.includeLgtCitations
        ? `## II. ${t.sLegal}\n\n${profile.dutyViolated[baseLang]}. ${profile.proportionalityNote[baseLang]}`
        : '',
      `## ${config.includeLgtCitations ? 'III' : 'II'}. ${t.sDecision}`,
      `> **${finalMeasure}**\n\n- **Effective Date:** ${decisionDateFmt}${extraInput?.trim() ? `\n\n${extraInput.trim()}` : ''}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // Native Portuguese (full Angolan Conforme Legislação Laboral Vigente constructive legal reasoning across all 6 phases)
  if (phase === 'abertura') {
    const timelinessLine =
      openingDays !== null
        ? openingDays <= maxOpenDays
          ? `Decorridos **${Math.max(0, openingDays)} dias úteis** desde a data do conhecimento (${knowledgeDateFmt}), encontrando-se integralmente **DENTRO** do prazo legal de caducidade de **${maxOpenDays} dias úteis** previsto no **Artigo 101.º da LGT (Legislação Laboral Vigente)**.`
          : `ATENÇÃO: Decorridos **${openingDays} dias úteis** desde a data do conhecimento (${knowledgeDateFmt}), ultrapassando o limite legal de **${maxOpenDays} dias úteis** (Artigo 101.º da LGT). Recomenda-se revisão jurídica imediata sobre eventual caducidade do procedimento.`
        : `Instaurado em estrita observância ao prazo legal máximo de **${maxOpenDays} dias úteis** após o conhecimento da infracção e do seu autor pela entidade empregadora (**Artigo 101.º da Legislação Laboral Vigente**).`;

    const considerandos = [
      `**Considerando** que chegou ao conhecimento desta Administração/Direcção, na data de **${knowledgeDateFmt}**, participação interna reportando factos imputados ao(à) trabalhador(a) **${empName}** (N.º Mec. **${empMec}**, função **${empRole}**, departamento **${empDept}**), ocorridos em **${infractionDateFmt}**;`,
      `**Considerando** que os indícios preliminares apontam para eventual **${pdLegalAnalysis.infractionQualification}** (${pdSemanticCase.culpabilityLabelPt.toLowerCase()}), sendo necessária instrução objectiva e imparcial para cabal apuramento da verdade material;`,
      `**Considerando** que se verifica respeitado o requisito de tempestividade da acção disciplinar: ${timelinessLine}`,
      `**Considerando** que o exercício legítimo do poder disciplinar pela entidade empregadora exige a observância escrupulosa do procedimento escrito e das garantias de defesa consagradas na **Legislação Laboral Vigente**;`,
    ].join('\n\n');

    const sections: string[] = [
      `# DESPACHO DE ABERTURA DE PROCESSO DISCIPLINAR E NOMEAÇÃO DE INSTRUTOR`,
      `**Processo N.º:** ${code}  \n**Entidade Empregadora:** ${companyName} (NIF: ${companyNif})  \n**Local e Data:** ${city}, ${todayLong}`,
      `## I. IDENTIFICAÇÃO DO TRABALHADOR ARGUIDO`,
      workerBlock,
      `## II. CONSIDERANDOS E ANÁLISE PRELIMINAR DOS FACTOS INDICIADOS`,
      `- **Qualificação Preliminar:** ${pdLegalAnalysis.infractionQualification}\n- **Data da Ocorrência:** ${infractionDateFmt} | **Data de Conhecimento:** ${knowledgeDateFmt}`,
      isConcise
        ? `**Descrição dos Factos Participados:**\n\n${fluentFactsPt}`
        : `${considerandos}\n\n**Descrição Preliminar dos Factos Participados:**\n\n${fluentFactsPt}`,
    ];

    if (config.includeLgtCitations) {
      sections.push(
        `## III. SUBSUNÇÃO JURÍDICA PRELIMINAR E CONFORMIDADE LEGAL (Conforme Legislação Laboral Vigente)`,
        `${pdSemanticCase.syllogismPt}\n\n${pdLegalAnalysis.legalReasoningParagraph}${
          enrichmentGrounding ? `\n\n${enrichmentGrounding}` : ''
        }`
      );
    }

    sections.push(
      `## ${config.includeLgtCitations ? 'IV' : 'III'}. DESPACHO DE INSTAURAÇÃO, NOMEAÇÃO DE INSTRUTOR E ÂMBITO DA INSTRUÇÃO`,
      `Nestes termos, ao abrigo dos **Artigos 86.º, 88.º e 101.º da Legislação Laboral Vigente**, **DETERMINO**:\n\n1. A **instauração formal do Processo Disciplinar n.º ${code}** contra o(a) trabalhador(a) **${empName}** (N.º Mec. ${empMec});\n2. A nomeação do(a) Exmo(a). Sr(a). **${instructor}** como **Instrutor(a) do Processo**, conferindo-lhe poderes plenos para conduzir a instrução nos termos seguintes:\n${pdSemanticCase.investigativeScopeItems.map((item) => `   - ${item}`).join('\n')}\n3. ${proc.preventiveSuspension ? '**Suspensão Preventiva (Artigo 89.º da LGT):** Determina-se a suspensão preventiva do(a) trabalhador(a) durante o decurso da instrução, *sem prejuízo do pagamento pontual do salário-base*, por se revelar inconveniente a sua permanência no local de trabalho face à natureza dos factos.' : '**Manutenção ao Serviço:** Não se aplica suspensão preventiva nesta fase, mantendo-se o(a) trabalhador(a) no exercício normal das suas funções durante a instrução.'}\n4. A observância rigorosa das formalidades e prazos legais obrigatórios: entrega de convocatória escrita com descrição detalhada dos factos e qualificação jurídica (**Artigo 88.º**), realização da entrevista disciplinar com respeito pelo contraditório (**Artigo 90.º**) e comunicação escrita da decisão final no prazo legal (**Artigo 91.º**).`
    );

    if (config.includeComplianceChecklist) {
      sections.push(
        `> **Verificação da Fase 01 (Conforme Legislação Laboral Vigente):** Tempestividade (${maxOpenDays} dias úteis — Artigo 101.º) · Instrutor designado (${instructor}) · Próximo passo: emitir Convocatória escrita com descrição circunstanciada dos factos e respectiva qualificação jurídica (Artigos 88.º e 90.º).`
      );
    }

    return finalizePt(sections.join('\n\n'));
  }

  if (phase === 'convocatoria') {
    const noticeCheck =
      convocationDays !== null
        ? convocationDays >= minConvDays
          ? `Antecedência verificada: **${convocationDays} dias úteis** entre a emissão (${convocationDateFmt}) e a entrevista (${interviewDateFmt}), em conformidade plena com o mínimo legal de ${minConvDays} dias úteis (Artigo 88.º da Legislação Laboral Vigente).`
          : `ATENÇÃO: O intervalo entre ${convocationDateFmt} e ${interviewDateFmt} é de **${convocationDays} dias úteis** (inferior ao mínimo legal de ${minConvDays} dias úteis do Artigo 88.º da Legislação Laboral Vigente). Ajuste a data da entrevista antes de notificar.`
        : `Assegurar a entrega desta convocatória com antecedência mínima de **${minConvDays} dias úteis** relativamente à data da entrevista (Artigo 88.º da Legislação Laboral Vigente).`;

    const evidenceNotice =
      pdSemanticCase.evidenceAnchors.length > 0
        ? `\n\n**Elementos Probatórios Referenciados nos Autos:** ${pdSemanticCase.evidenceAnchors.join('; ')}, os quais estarão disponíveis para consulta do arguido no âmbito do contraditório.`
        : '';

    const sections: string[] = [
      `# CONVOCATÓRIA PARA ENTREVISTA DISCIPLINAR E NOTA DE CULPA`,
      `**Processo Disciplinar N.º:** ${code}  \n**Data de Emissão:** ${convocationDateFmt}  \n**Entidade Empregadora:** ${companyName}`,
      `## DESTINATÁRIO`,
      workerBlock,
      `**ASSUNTO:** Convocatória para Entrevista Disciplinar e Descrição Circunstanciada dos Factos Imputados (Artigos 88.º e 90.º da Legislação Laboral Vigente)`,
      `Exmo(a). Senhor(a) **${empName}**,`,
      `## I. OBJECTO E AGENDAMENTO DA ENTREVISTA DISCIPLINAR`,
      `No âmbito do Processo Disciplinar **${code}** instaurado contra V. Ex.ª pela **${companyName}**, fica formalmente **CONVOCADO(A)** para comparecer à **Entrevista Disciplinar**, destinada ao exercício pleno do seu direito de audição e defesa, agendada nos seguintes termos:\n\n- **Data da Entrevista:** **${interviewDateFmt}**\n- **Hora:** **${interviewTime}**\n- **Local:** **${interviewLocation}**\n- **Instrutor(a) Designado(a):** **${instructor}**`,
      `## II. DESCRIÇÃO CIRCUNSTANCIADA DOS FACTOS IMPUTADOS (NOTA DE CULPA)`,
      `- **Qualificação Jurídica Preliminar:** ${pdLegalAnalysis.infractionQualification}\n- **Data da Ocorrência:** ${infractionDateFmt}\n\n${pdSemanticCase.synthesizedFactLeadPt}\n\n${pdSemanticCase.numberedArticlesOfCharge.length >= 3 ? structuredFactsPt : fluentFactsPt}${evidenceNotice}`,
    ];

    if (config.includeLgtCitations) {
      sections.push(
        `## III. ENQUADRAMENTO LEGAL E GARANTIAS DE DEFESA (Conforme Legislação Laboral Vigente)`,
        `${pdSemanticCase.syllogismPt}\n\n${pdLegalAnalysis.legalReasoningParagraph}${
          enrichmentGrounding ? `\n\n${enrichmentGrounding}` : ''
        }\n\nNos termos dos **Artigos 88.º e 90.º da Legislação Laboral Vigente**, *assistem integralmente a V. Ex.ª os seguintes direitos e garantias de defesa*:\n\n1. **Direito de Audição e Contraditório:** Expor livremente a sua versão dos factos, contestar a imputação e apresentar defesa verbal ou escrita;\n2. **Direito a Acompanhamento:** Fazer-se acompanhar na entrevista por representante sindical, mandatário ou pessoa da sua confiança;\n3. **Produção de Prova:** Juntar documentos comprovativos, requerer diligências instrutórias pertinentes e arrolar até três testemunhas com conhecimento directo dos factos;\n4. **Efeitos da Não Comparência:** *A ausência injustificada à entrevista disciplinar, após convocação regular, não impede o prosseguimento normal do processo nem a prolação da decisão final.*`
      );
    }

    if (config.includeComplianceChecklist) {
      sections.push(`> **Verificação de Prazo (Artigos 88.º e 90.º Conforme Legislação Laboral Vigente):** ${noticeCheck}`);
    }

    return finalizePt(sections.join('\n\n'));
  }

  if (phase === 'entrevista') {
    const sections: string[] = [
      `# GUIÃO ESTRUTURADO DE ENTREVISTA DISCIPLINAR`,
      `**Processo N.º:** ${code}  \n**Data / Hora:** ${interviewDateFmt} às ${interviewTime}  \n**Local:** ${interviewLocation}  \n**Instrutor(a):** ${instructor}`,
      `## I. IDENTIFICAÇÃO DOS INTERVENIENTES`,
      `${workerBlock}\n- **Acompanhante do Trabalhador:** ${safeVal(proc.workerAccompaniedBy, 'A registar no início da sessão (Artigo 90.º da Legislação Laboral Vigente)')}`,
      `## II. PROTOCOLO DE ABERTURA E VERIFICAÇÃO PROCESSUAL (ARTIGO 90.º LGT)`,
      `1. Confirmar a identidade do(a) trabalhador(a) arguido(a) e de eventual acompanhante, representante sindical ou testemunhas presentes.\n2. Verificar a data de recepção da Convocatória (**${convocationDateFmt}**) assegurando o respeito pelo prazo legal prévio à entrevista (**Artigos 88.º e 90.º**).\n3. Enunciar os deveres laborais e disposições aplicáveis da **Legislação Laboral Vigente**: ${pdLegalAnalysis.substantiveArticles.map((a) => `**${a.article}**`).join('; ')}.\n4. Proceder à leitura integral dos factos imputados:\n\n${fluentFactsPt}`,
      `## III. QUESTIONÁRIO INVESTIGATIVO BASEADO NOS FACTOS CONCRETOS`,
      `*Nota procedimental: cada questão abaixo deriva directamente dos factos concretos constantes dos autos e do respectivo enquadramento jurídico.*\n\n${pdSemanticCase.contextAwareQuestions.map((q, idx) => `**Pergunta ${idx + 1}.** ${q}`).join('\n\n')}`,
      `## IV. DILIGÊNCIAS PROBATÓRIAS E REGISTO DE DEFESA`,
      extraInput?.trim()
        ? `**Pontos adicionais indicados pelo Instrutor:**\n\n${extraInput.trim()}`
        : `- Registar fielmente a posição do trabalhador perante os factos imputados (confissão, esclarecimento ou contestação).\n- Identificar e numerar como Anexos todos os documentos apresentados em defesa.\n- Registar nome completo, função e contacto de eventuais testemunhas arroladas pelo arguido (até três, nos termos do Artigo 90.º da LGT).${pdSemanticCase.evidenceAnchors.length > 0 ? `\n- Confrontar o trabalhador com os elementos referidos nos autos (${pdSemanticCase.evidenceAnchors.join('; ')}).` : ''}`,
    ];

    if (config.includeComplianceChecklist) {
      sections.push(
        `> **Boas Práticas do Instrutor (Artigo 90.º Conforme Legislação Laboral Vigente):** Conduzir a audição com absoluta imparcialidade e urbanidade, assegurar contraditório efectivo sem pré-julgamentos e facultar a leitura integral da Acta antes das assinaturas.`
      );
    }
    return finalizePt(sections.join('\n\n'));
  }

  if (phase === 'acta') {
    const presenceText =
      proc.workerPresent !== false
        ? `Esteve **PRESENTE** o(a) trabalhador(a) arguido(a) **${empName}** (N.º Mec. **${empMec}**)${proc.workerAccompaniedBy?.trim() ? `, devidamente acompanhado(a) por **${proc.workerAccompaniedBy.trim()}**` : ', tendo declarado expressamente prescindir de acompanhante'}.`
        : `**AUSÊNCIA REGISTADA:** Apesar de devidamente convocado(a) em **${convocationDateFmt}** com observância do prazo legal, o(a) trabalhador(a) **${empName}** (N.º Mec. **${empMec}**) **não compareceu** à entrevista até 30 minutos após a hora marcada nem apresentou justificação prévia, lavrando-se o competente registo nos termos do **Artigo 90.º da Legislação Laboral Vigente**.`;

    const detailedDefenseList =
      pdSemanticCase.defensePoints.length > 1
        ? `\n\n**Pontos Específicos Registados em Audição:**\n\n${pdSemanticCase.defensePoints
            .map((pt, idx) => `${idx + 1}. ${pt}`)
            .join('\n')}`
        : '';

    const sections: string[] = [
      `# ACTA DE ENTREVISTA DISCIPLINAR`,
      `**Processo Disciplinar N.º:** ${code}  \n**Data:** ${interviewDateFmt}  \n**Hora de Início:** ${interviewTime}  \n**Local:** ${interviewLocation}`,
      `## I. TERMO DE ABERTURA E PRESENÇAS`,
      `Aos **${formatLongDate(proc.interviewDate || todayIso(), lang)}**, pelas **${interviewTime}**, nas instalações de **${interviewLocation}**, realizou-se a audiência de entrevista disciplinar no âmbito do Processo Disciplinar **${code}**, presidida e conduzida pelo(a) Instrutor(a) **${instructor}**.\n\n${presenceText}`,
      `## II. LEITURA DOS FACTOS IMPUTADOS E ENQUADRAMENTO LEGAL`,
      `Foi efectuada a leitura formal dos factos constantes da Convocatória relativos a **${pdLegalAnalysis.infractionQualification}** (ocorrência de **${infractionDateFmt}**), enquadrados preliminarmente em ${pdLegalAnalysis.substantiveArticles.map((a) => `**${a.article}**`).join('; ')}:\n\n${fluentFactsPt}`,
      `## III. DECLARAÇÕES, DEFESA E MEIOS DE PROVA DO TRABALHADOR`,
      proc.workerPresent !== false
        ? `${pdSemanticCase.defenseDeclarationProsePt}${detailedDefenseList}\n\n${pdSemanticCase.actaEvidenceNotePt}`
        : `${pdSemanticCase.defenseDeclarationProsePt}\n\n${pdSemanticCase.actaEvidenceNotePt}`,
    ];

    if (config.includeLgtCitations) {
      sections.push(
        `## IV. ENCERRAMENTO E GARANTIA DO CONTRADITÓRIO`,
        `*Ficou integralmente assegurado o cumprimento do princípio da audiência prévia e do contraditório nos termos do Artigo 90.º da Legislação Laboral Vigente. Nada mais havendo a declarar nem a requerer, deu-se por encerrada a sessão, da qual se lavrou a presente Acta que, depois de lida em voz alta e achada conforme, vai ser devidamente assinada pelos intervenientes.*`
      );
    }

    return finalizePt(sections.join('\n\n'));
  }

  if (phase === 'relatorio') {
    const decisionWindowCheck =
      decisionElapsed !== null
        ? decisionElapsed <= maxDecisionDays
          ? `Decorridos **${Math.max(0, decisionElapsed)} dias** desde a entrevista (${interviewDateFmt}), dentro da janela legal de decisão (**Artigo 91.º da Legislação Laboral Vigente**).`
          : `ATENÇÃO: Decorridos **${decisionElapsed} dias** desde a entrevista (${interviewDateFmt}), excedendo o limite de ${maxDecisionDays} dias previsto para a comunicação da decisão (Artigo 91.º da Legislação Laboral Vigente).`
        : `A decisão final deverá ser proferida e comunicada por escrito dentro do prazo legal subsequente à entrevista (${interviewDateFmt}) — **Artigo 91.º da LGT**.`;

    const relatorioDefenseList =
      pdSemanticCase.defensePoints.length > 1
        ? `\n\n**Pontos Apresentados em Audição:**\n\n${pdSemanticCase.defensePoints
            .map((pt, idx) => `${idx + 1}. ${pt}`)
            .join('\n')}`
        : '';

    const sections: string[] = [
      `# RELATÓRIO FINAL DO INSTRUTOR DO PROCESSO DISCIPLINAR`,
      `**Processo N.º:** ${code}  \n**Entidade Empregadora:** ${companyName}  \n**Instrutor(a):** ${instructor}  \n**Data do Relatório:** ${city}, ${todayLong}`,
      `## 1. ENQUADRAMENTO E AUDITORIA DE PRAZOS (Conforme Legislação Laboral Vigente)`,
      `${workerBlock}\n- **Qualificação Jurídica:** ${pdLegalAnalysis.infractionQualification}\n- **Datas Processuais:** Infracção (${infractionDateFmt}) · Conhecimento (${knowledgeDateFmt}) · Convocatória (${convocationDateFmt}) · Entrevista (${interviewDateFmt})\n- **Suspensão Preventiva:** ${proc.preventiveSuspension ? 'Sim (sem prejuízo do salário-base — Artigo 89.º LGT)' : 'Não aplicada'}`,
      ...(config.includeLgtCitations
        ? [
            `- **Auditoria de Instauração e Caducidade (Artigo 101.º):** Verificada face ao prazo peremptório de ${maxOpenDays} dias úteis desde o conhecimento (${knowledgeDateFmt}).\n- **Auditoria de Convocatória (Artigo 88.º):** Emitida em ${convocationDateFmt} para entrevista em ${interviewDateFmt}.\n- **Garantia do Contraditório e Entrevista (Artigo 90.º):** Assegurada oportunidade efectiva de audição, defesa, acompanhamento e registo em acta.\n- **Janela Legal de Decisão (Artigo 91.º):** ${decisionWindowCheck}`,
          ]
        : []),
      `## 2. FACTOS APURADOS E VALORAÇÃO PROBATÓRIA`,
      `**Matéria Factual Apurada:**\n\n${fluentFactsPt}\n\n**Valoração Crítica da Prova:**\n\n${pdSemanticCase.probatoryEvaluationPt}`,
      `## 3. ANÁLISE CRÍTICA DA DEFESA`,
      `${pdSemanticCase.defenseCriticalAnalysisPt}${relatorioDefenseList}`,
      `## 4. QUALIFICAÇÃO JURÍDICA E SUBSUNÇÃO NORMATIVA`,
      `${isConcise
        ? [
            pdSemanticCase.syllogismPt,
            pdLegalAnalysis.customLegislationBlock
              ? `**Legislação Complementar / Normas Internas Carregadas:**\n${pdLegalAnalysis.customLegislationBlock}`
              : '',
            pdLegalAnalysis.criminalCivilQualificationPt || '',
          ]
            .filter(Boolean)
            .join('\n\n')
        : `${pdSemanticCase.syllogismPt}\n\n${pdLegalAnalysis.legalReasoningParagraph}`}${
        enrichmentGrounding ? `\n\n${enrichmentGrounding}` : ''
      }`,
      `## 5. GRADUAÇÃO, PROPORCIONALIDADE E FUNDAMENTAÇÃO DA JUSTA CAUSA (ARTIGOS 92.º, 93.º, 281.º E 282.º DA LGT)`,
      `${pdSemanticCase.proportionalityMatrixBulletsPt.map((b) => `- ${b}`).join('\n')}\n\n${pdLegalAnalysis.proportionalityParagraph}${
        pdSemanticCase.justCauseFoundationPt
          ? `\n\n### Juízo de Justa Causa e Insuficiência de Sanções Conservatórias\n\n${pdSemanticCase.justCauseFoundationPt}`
          : ''
      }`,
      `## 6. PROPOSTA FUNDAMENTADA DE MEDIDA DISCIPLINAR`,
      `Em conformidade com a prova valorada nos autos, a análise crítica da defesa, o grau de culpa apurado e os critérios dos **Artigos 87.º, 91.º, 92.º e 93.º da Legislação Laboral Vigente**${isDismissalCheck ? ' (em conjugação com os **Artigos 281.º e 282.º da LGT**)' : ''}, submete-se o presente processo à consideração superior da Administração/Direcção propondo-se a aplicação da seguinte deliberação:\n\n> **Medida Disciplinar Proposta:** **${finalMeasure}**\n\nRemete-se integralmente o processo e respectivos anexos probatórios para deliberação final e notificação escrita ao trabalhador dentro do prazo legal.`,
      `${city}, ${todayLong}.`,
    ];

    return finalizePt(sections.join('\n\n'));
  }

  // phase === 'decisao'
  const isDismissal = isDismissalCheck;
  const isArchived = finalMeasure.toLowerCase().includes('arquivamento');

  const sections: string[] = [
    `# COMUNICAÇÃO DA DECISÃO FINAL DO PROCESSO DISCIPLINAR`,
    `**Processo Disciplinar N.º:** ${code}  \n**Entidade Empregadora:** ${companyName} (NIF: ${companyNif})  \n**Local e Data:** ${city}, ${formatLongDate(proc.decisionDate || todayIso(), lang)}`,
    `## DESTINATÁRIO`,
    workerBlock,
    `**ASSUNTO:** Notificação Formal da Decisão Final — Processo Disciplinar n.º ${code} (Artigo 91.º da Legislação Laboral Vigente)`,
    `Exmo(a). Senhor(a) **${empName}**,`,
    `## I. SÍNTESE DO PROCEDIMENTO DISCIPLINAR`,
    `Concluída a instrução do Processo Disciplinar **${code}**, instaurado contra V. Ex.ª relativamente a factos enquadrados em **${pdLegalAnalysis.infractionQualification}** (ocorrência de **${infractionDateFmt}**), cumprida a convocatória regular (**Artigo 88.º**), realizada a entrevista disciplinar em **${interviewDateFmt}** com pleno respeito pelo contraditório (**Artigo 90.º**) e apreciado o Relatório Final fundamentado elaborado pelo(a) Instrutor(a) **${instructor}**, a Administração/Direcção da **${companyName}** deliberou nos termos seguintes:`,
    `## II. FUNDAMENTAÇÃO FACTUAL, PROBATÓRIA E JURÍDICA (Conforme Legislação Laboral Vigente)`,
    isArchived
      ? `Apreciada globalmente toda a prova recolhida nos autos e os esclarecimentos apresentados em sede de defesa (**Artigo 90.º da LGT**), a entidade empregadora concluiu não estarem reunidos pressupostos suficientes para a aplicação de sanção disciplinar, determinando o encerramento e **arquivamento imediato** do processo sem qualquer prejuízo profissional ou remuneratório para o trabalhador.`
      : `### A. Factos Dados por Provados\n\n${fluentFactsPt}\n\n### B. Valoração Crítica da Prova\n\n${pdSemanticCase.probatoryEvaluationPt}\n\n### C. Análise Crítica da Defesa\n\n${pdSemanticCase.defenseCriticalAnalysisPt}${extraInput?.trim() ? `\n\n**Fundamentos Complementares da Deliberação:**\n\n${polishNaturalLegalProse(extraInput.trim(), lang)}` : ''}\n\n${config.includeLgtCitations ? `### D. Enquadramento Jurídico, Proporcionalidade e Justa Causa\n\n${pdSemanticCase.syllogismPt}\n\n${pdLegalAnalysis.proportionalityParagraph}${pdLegalAnalysis.customLegislationBlock ? `\n\n**Legislação Complementar Aplicável:**\n${pdLegalAnalysis.customLegislationBlock}` : ''}${pdLegalAnalysis.criminalCivilQualificationPt ? `\n\n${pdLegalAnalysis.criminalCivilQualificationPt}` : ''}${pdSemanticCase.justCauseFoundationPt ? `\n\n${pdSemanticCase.justCauseFoundationPt}` : ''}${enrichmentGrounding ? `\n\n${enrichmentGrounding}` : ''}` : ''}`,
    `## III. DECISÃO DISCIPLINAR DEFINITIVA`,
    `Pelo exposto, ao abrigo dos **Artigos 86.º, 87.º, 91.º, 92.º e 93.º da Legislação Laboral Vigente**${isDismissal ? ' e dos **Artigos 281.º e 282.º da LGT**' : ''}, a **${companyName}** decide aplicar a seguinte medida definitiva:\n\n> **DECISÃO FINAL:** **${finalMeasure}**\n\n- **Data de Produção de Efeitos (Artigo 94.º da LGT):** **${decisionDateFmt}**${
      isDismissal
        ? '\n- **Efeitos Contratuais e Créditos Laborais:** A presente deliberação determina a cessação imediata do contrato de trabalho com justa causa (Artigos 94.º e 281.º da LGT), devendo os Serviços de Recursos Humanos proceder ao apuramento e liquidação integral dos créditos laborais finais devidos Conforme Legislação Laboral Vigente, emissão do certificado de trabalho e recolha dos bens e documentos da empresa confiados ao trabalhador.'
        : !isArchived
        ? `\n- **Exortação Disciplinar:** Fica V. Ex.ª formalmente advertido(a) para o ${pdSemanticCase.correctiveExpectationPt}, *evitando reincidência susceptível de fundamentar medida disciplinar mais severa*.`
        : ''
    }`,
  ];

  if (config.includeComplianceChecklist) {
    sections.push(
      `> **Direitos e Garantias (Artigos 91.º, 94.º, 95.º e 96.º da Legislação Laboral Vigente):** *A presente decisão é notificada por escrito nos termos legais. Caso discorde da deliberação, assiste ao trabalhador o direito de reclamar ou impugnar judicialmente a medida nos termos e prazos previstos na Legislação Laboral Vigente.*`
    );
  }

  return finalizePt(sections.join('\n\n'));
}

export function generateOfflineExecutiveReport(
  params: OfflineReportParams,
  config: AutomationConfig
): string {
  const lang = params.language || 'pt-ao';
  const companyName = safeVal(params.company.companyName, 'Organização');
  const city = safeVal(params.company.city, 'Luanda');
  const stats = params.stats || {};

  const num = (key: string) => {
    const v = stats[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };

  const totalEmployees = num('totalEmployees');
  const activeEmployees = num('activeEmployees');
  const totalWarnings = num('totalWarnings');
  const severeWarnings = num('severeWarnings');
  const totalProcesses = num('totalProcesses');
  const activeProcesses = num('activeProcesses');
  const completedProcesses = num('completedProcesses');
  const dismissals = num('dismissals');
  const totalOccurrences = totalWarnings + totalProcesses;

  const byDept = Array.isArray(stats.byDepartment)
    ? (stats.byDepartment as Array<{ name?: string; warnings?: number; processes?: number; total?: number }>)
    : [];
  const byCategory = Array.isArray(stats.byCategory)
    ? (stats.byCategory as Array<{ name?: string; value?: number }>)
    : [];
  const byMeasure = Array.isArray(stats.byMeasure)
    ? (stats.byMeasure as Array<{ name?: string; value?: number }>)
    : [];

  const topDept = byDept[0];
  const topCat = byCategory[0];
  const ratePer100 =
    totalEmployees > 0 ? ((totalOccurrences / totalEmployees) * 100).toFixed(1) : '0.0';
  const severeShare =
    totalWarnings > 0 ? Math.round((severeWarnings / totalWarnings) * 100) : 0;
  const completionRate =
    totalProcesses > 0 ? Math.round((completedProcesses / totalProcesses) * 100) : 100;

  const dateLong = formatLongDate(todayIso(), lang);

  if (lang === 'en') {
    const sections: string[] = [
      `# EXECUTIVE LABOUR COMPLIANCE & DISCIPLINARY REPORT`,
      `**Organization:** ${companyName}  \n**Analyzed Period:** ${params.periodLabel}  \n**Place & Date:** ${city}, ${dateLong}  \n**Framework:** Angolan General Labour Law (Applicable Labour Legislation — LGT)`,
      `## I. EXECUTIVE SUMMARY & KEY INDICATORS`,
      `- **Total Workforce:** ${totalEmployees} employees (${activeEmployees} active)\n- **Total Occurrences:** ${totalOccurrences} records (incidence rate: ${ratePer100}%)\n- **Written Warnings:** ${totalWarnings} (${severeWarnings} severe — ${severeShare}%)\n- **Disciplinary Processes:** ${totalProcesses} (${activeProcesses} active · ${completedProcesses} completed · completion rate: ${completionRate}%)\n- **Dismissals for Just Cause:** ${dismissals}`,
      `## II. DEPARTMENTAL RISK & INFRACTION PROFILE`,
      topDept
        ? `The highest concentration of disciplinary cases occurred in **${topDept.name}** (${topDept.total ?? 0} total: ${topDept.warnings ?? 0} warnings, ${topDept.processes ?? 0} processes).`
        : `No critical departmental concentrations were recorded during this period.`,
      topCat
        ? `**Primary Infraction Category:** **${topCat.name}** (${topCat.value ?? 0} cases).`
        : `No disciplinary process categories recorded for this filter.`,
      byMeasure.length > 0
        ? `**Applied Measures:** ${byMeasure.map((m) => `${m.name}: **${m.value ?? 0}**`).join(' · ')}.`
        : `No final disciplinary measures closed in the selected period.`,
    ];
    if (config.includeLgtCitations) {
      sections.push(
        `## III. Conforme Legislação Laboral Vigente PROCEDURAL COMPLIANCE CHECK`,
        `1. **Opening Timeliness:** Verify all ${activeProcesses} active processes respect the **${params.company.prescriptionDays || 22}-working-day** limit from knowledge.\n2. **Hearing Advance Notice:** Ensure signed proof of **${params.company.convocationMinDays || 3}-working-day** minimum notice before hearings.\n3. **Decision Window:** Monitor written notification within **${params.company.decisionMaxDays || 30} days** after each interview.`
      );
    }
    sections.push(
      `## ${config.includeLgtCitations ? 'IV' : 'III'}. PREVENTIVE ACTION PLAN`,
      `1. **Active Case Tracking:** Monitor the ${activeProcesses} ongoing disciplinary cases closely to eliminate prescription risk.\n2. **Preventive Coaching:** Conduct targeted compliance briefings in departments with recurring warnings (${severeWarnings} severe).\n3. **Audit-Ready Archiving:** Ensure all signed warnings and process files are exported and archived in PDF.`
    );
    return sections.join('\n\n');
  }

  if (lang === 'fr') {
    return [
      `# RAPPORT EXÉCUTIF DE CONFORMITÉ SOCIALE ET PROCÉDURES DISCIPLINAIRES`,
      `**Organisation :** ${companyName}  \n**Période :** ${params.periodLabel}  \n**Lieu et Date :** ${city}, ${dateLong}  \n**Cadre :** Législation du Travail en Vigueur`,
      `## I. SYNTHÈSE DES INDICATEURS`,
      `- **Effectif Total :** ${totalEmployees} salariés (${activeEmployees} actifs)\n- **Total des Occurrences :** ${totalOccurrences} (taux d’incidence : ${ratePer100}%)\n- **Avertissements Écrits :** ${totalWarnings} (${severeWarnings} graves — ${severeShare}%)\n- **Procédures Disciplinaires :** ${totalProcesses} (${activeProcesses} en cours · ${completedProcesses} clôturées · taux de clôture : ${completionRate}%)\n- **Licenciements pour Juste Motif :** ${dismissals}`,
      `## II. ANALYSE DES RISQUES PAR DÉPARTEMENT`,
      topDept
        ? `Le département présentant la plus forte incidence est **${topDept.name}** (${topDept.total ?? 0} dossiers).`
        : `Aucune concentration critique détectée sur la période.`,
      topCat ? `**Catégorie Principale :** **${topCat.name}** (${topCat.value ?? 0} procédures).` : '',
      config.includeLgtCitations
        ? `## III. CONFORMITÉ AUX DÉLAIS Conforme Legislação Laboral Vigente\n\n- Ouverture : **${params.company.prescriptionDays || 22} jours ouvrés** · Convocation : **${params.company.convocationMinDays || 3} jours ouvrés** · Décision : **${params.company.decisionMaxDays || 30} jours**.`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  if (lang === 'es') {
    return [
      `# INFORME EJECUTIVO DE CUMPLIMIENTO LABORAL Y PROCESOS DISCIPLINARIOS`,
      `**Organización:** ${companyName}  \n**Periodo:** ${params.periodLabel}  \n**Lugar y Fecha:** ${city}, ${dateLong}  \n**Marco Legal:** Legislación Laboral Vigente`,
      `## I. SÍNTESIS DE INDICADORES`,
      `- **Plantilla Total:** ${totalEmployees} trabajadores (${activeEmployees} activos)\n- **Total de Incidencias:** ${totalOccurrences} registros (tasa: ${ratePer100}%)\n- **Advertencias Escritas:** ${totalWarnings} (${severeWarnings} graves — ${severeShare}%)\n- **Procesos Disciplinarios:** ${totalProcesses} (${activeProcesses} en curso · ${completedProcesses} concluidos · tasa de cierre: ${completionRate}%)\n- **Despidos con Justa Causa:** ${dismissals}`,
      `## II. ANÁLISIS DE RIESGO DEPARTAMENTAL`,
      topDept
        ? `El departamento con mayor concentración de casos es **${topDept.name}** (${topDept.total ?? 0} registros).`
        : `No se registraron concentraciones departamentales críticas en el periodo.`,
      topCat ? `**Categoría Predominante:** **${topCat.name}** (${topCat.value ?? 0} procesos).` : '',
      config.includeLgtCitations
        ? `## III. CONTROL DE PLAZOS Conforme Legislação Laboral Vigente\n\n- Apertura: **${params.company.prescriptionDays || 22} días hábiles** · Convocatoria: **${params.company.convocationMinDays || 3} días hábiles** · Decisión: **${params.company.decisionMaxDays || 30} días**.`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  // Portuguese — fluent executive narrative grounded strictly in real workspace indicators
  const rateNum = Number(ratePer100);
  const riskTierNarrative =
    totalOccurrences === 0
      ? `Durante o período de **${params.periodLabel}**, a **${companyName}** registou estabilidade disciplinar plena, sem ocorrências disciplinares formalizadas sobre um efectivo total de **${totalEmployees} trabalhadores** (${activeEmployees} activos).`
      : rateNum >= 15
        ? `No período de **${params.periodLabel}**, a **${companyName}** registou **${totalOccurrences} ocorrências disciplinares** sobre um efectivo de **${totalEmployees} trabalhadores** (${activeEmployees} activos), correspondendo a uma taxa de incidência elevada de **${ratePer100}%**. Este padrão recomenda reforço imediato da liderança operacional, acções preventivas junto das chefias intermédias e controlo rigoroso de prazos legais.`
        : rateNum >= 5
          ? `No período de **${params.periodLabel}**, foram contabilizadas **${totalOccurrences} ocorrências disciplinares** num universo de **${totalEmployees} trabalhadores** (${activeEmployees} activos), traduzindo uma taxa de incidência moderada de **${ratePer100}%**. A taxa de conclusão processual situa-se em **${completionRate}%**, evidenciando necessidade de acompanhamento contínuo dos dossiers ainda abertos.`
          : `No período de **${params.periodLabel}**, a **${companyName}** apresentou baixa incidência disciplinar (**${ratePer100}%** do efectivo de **${totalEmployees} trabalhadores**, dos quais **${activeEmployees}** activos), totalizando **${totalOccurrences} ocorrências** e uma taxa de encerramento de processos disciplinares de **${completionRate}%**.`;

  const severityNarrative =
    totalWarnings > 0
      ? severeShare >= 40
        ? `No universo das **${totalWarnings} advertências escritas** emitidas, **${severeWarnings}** (${severeShare}%) apresentam gravidade elevada — proporção expressiva que justifica acompanhamento preventivo directo para evitar escalada para processos disciplinares formais.`
        : `Das **${totalWarnings} advertências escritas** registadas, **${severeWarnings}** (${severeShare}%) correspondem a ocorrências de gravidade elevada, prevalecendo medidas preventivas de natureza correctiva e pedagógica.`
      : `Não foram emitidas advertências escritas durante o período seleccionado.`;

  const sections: string[] = [
    `# RELATÓRIO EXECUTIVO DE COMPLIANCE LABORAL E PROCESSOS DISCIPLINARES`,
    `**Organização:** ${companyName}  \n**Período Analisado:** ${params.periodLabel}  \n**Local e Data:** ${city}, ${dateLong}  \n**Enquadramento:** Legislação Laboral Vigente`,
    `## I. DIAGNÓSTICO EXECUTIVO E INDICADORES-CHAVE`,
    `${riskTierNarrative}\n\n${severityNarrative}\n\n- **Efectivo Total:** ${totalEmployees} trabalhadores (${activeEmployees} activos)\n- **Total de Ocorrências no Período:** ${totalOccurrences} registos (taxa de incidência: ${ratePer100}% do efectivo)\n- **Advertências Escritas:** ${totalWarnings} (${severeWarnings} de gravidade elevada — ${severeShare}%)\n- **Processos Disciplinares:** ${totalProcesses} (${activeProcesses} em curso · ${completedProcesses} concluídos · taxa de conclusão: ${completionRate}%)\n- **Cessações / Despedimentos com Justa Causa:** ${dismissals}`,
    `## II. ANÁLISE DE RISCO POR DEPARTAMENTO E TIPOLOGIA DE INFRACÇÕES`,
    topDept
      ? `A distribuição orgânica das ocorrências revela maior concentração no departamento de **${topDept.name}**, que acumula **${topDept.total ?? 0} registo(s)** (${topDept.warnings ?? 0} advertência(s) e ${topDept.processes ?? 0} processo(s) disciplinar(es)).${byDept.length > 1 ? ` Seguem-se, por ordem de incidência, ${byDept.slice(1, 4).map((d) => `**${d.name}** (${d.total ?? 0})`).join(', ')}.` : ''} Esta concentração aconselha alinhamento próximo com a chefia directa para identificar factores organizacionais, operacionais ou formativos na origem das ocorrências.`
      : `Não foram registadas concentrações departamentais críticas no período analisado, reflectindo estabilidade disciplinar transversal nas diversas unidades orgânicas.`,
    topCat
      ? `**Tipologia Predominante:** No plano qualitativo, a categoria disciplinar com maior recorrência corresponde a **${topCat.name}** (**${topCat.value ?? 0} processo(s)**).${byCategory.length > 1 ? ` Destacam-se igualmente ${byCategory.slice(1, 4).map((c) => `**${c.name}** (${c.value ?? 0})`).join(', ')}.` : ''}`
      : `Não existem processos disciplinares activos ou concluídos com categorias de infracção registadas neste filtro.`,
    byMeasure.length > 0
      ? `**Medidas Disciplinares Deliberadas:** A actuação sancionatória encerrou-se com a seguinte distribuição de medidas: ${byMeasure.map((m) => `${m.name}: **${m.value ?? 0}**`).join(' · ')}.`
      : `Ainda não foram registadas medidas disciplinares finais concluídas no período seleccionado.`,
  ];

  if (config.includeLgtCitations) {
    sections.push(
      `## III. AUDITORIA DE CONFORMIDADE LEGAL (Conforme Legislação Laboral Vigente)`,
      `A validade jurídica de qualquer sanção disciplinar em Angola depende do cumprimento escrupuloso dos prazos peremptórios e das garantias de defesa consagradas na **Legislação Laboral Vigente**:\n\n1. **Tempestividade da Instauração:** Assegurar que todos os ${activeProcesses} processos em curso respeitam o prazo máximo de **${params.company.prescriptionDays || 22} dias úteis** desde a data do conhecimento da infracção pela entidade empregadora.\n2. **Direito de Defesa e Contraditório:** Garantir comprovativo assinado de todas as convocatórias com antecedência mínima de **${params.company.convocationMinDays || 3} dias úteis** antes da entrevista disciplinar.\n3. **Prazo de Decisão Final:** Monitorizar o encerramento e notificação escrita dentro dos **${params.company.decisionMaxDays || 30} dias corridos** posteriores à realização da entrevista disciplinar.${
        params.enrichment?.legalAndWebGroundingBlock
          ? `\n\n${params.enrichment.legalAndWebGroundingBlock}`
          : ''
      }`
    );
  }

  const recommendations: string[] = [];
  if (activeProcesses > 0) {
    recommendations.push(
      `**Controlo Rigoroso de Prazos:** Priorizar a instrução e encerramento dos **${activeProcesses} processo(s) disciplinar(es) em curso** através do separador de Prazos da Legislação Laboral Vigente, eliminando qualquer risco de caducidade ou nulidade processual.`
    );
  }
  if (severeWarnings > 0) {
    recommendations.push(
      `**Prevenção de Reincidência:** Realizar reuniões de alinhamento operacional com as chefias dos trabalhadores com advertências graves (${severeWarnings} registos) para reforço das normas internas e prevenção de novas infracções.`
    );
  }
  if (topDept && (topDept.total ?? 0) >= 2) {
    recommendations.push(
      `**Intervenção Departamental Dirigida:** Promover acção de sensibilização sobre deveres laborais, procedimentos operacionais e Regulamento Interno no departamento de **${topDept.name}**.`
    );
  }
  recommendations.push(
    `**Arquivo Documental e Rastreabilidade:** Assegurar que todas as advertências assinadas, actas e decisões finais se encontram devidamente arquivadas em PDF no processo individual do trabalhador.`
  );

  sections.push(
    `## ${config.includeLgtCitations ? 'IV' : 'III'}. PLANO DE ACÇÃO E RECOMENDAÇÕES PREVENTIVAS`,
    recommendations.map((rec, i) => `${i + 1}. ${rec}`).join('\n')
  );

  if (config.includeSignatureBlocks) {
    sections.push(
      `---\n*Relatório gerado automaticamente pelo Sistema Offline de Conformidade Lexylabora (Conforme Legislação Laboral Vigente).*`
    );
  }

  const output = reviewAndRefineDraft(sections.join('\n\n'), lang);
  return lang === 'pt-ao' ? toAngolaPreAO90(output) : output;
}

/**
 * Deterministic Offline Legal Terminology & Structure Adapter (PT <-> EN <-> FR <-> ES).
 * Translates institutional headings, field labels, legal boilerplate, and signature sections
 * without calling any external AI API.
 */
export function translateOfflineDocument(params: OfflineTranslateParams): string {
  const { content, targetLanguage } = params;
  const source = (content || '').trim();
  if (!source) return '';

  const baseTarget = toBaseDocLanguage(targetLanguage);
  const dictionary: Array<[RegExp, Record<BaseDocLanguage, string>]> = [
    [
      /ADVERTÊNCIA ESCRITA \(ADMOESTAÇÃO REGISTADA\)|WRITTEN WARNING \(RECORDED ADMONITION\)|AVERTISSEMENT ÉCRIT \(ADMONESTATION ENREGISTRÉE\)|ADVERTENCIA ESCRITA \(AMONESTACIÓN REGISTRADA\)/gi,
      {
        pt: 'ADVERTÊNCIA ESCRITA (ADMOESTAÇÃO REGISTADA)',
        en: 'WRITTEN WARNING (RECORDED ADMONITION)',
        fr: 'AVERTISSEMENT ÉCRIT (ADMONESTATION ENREGISTRÉE)',
        es: 'ADVERTENCIA ESCRITA (AMONESTACIÓN REGISTRADA)',
      },
    ],
    [
      /DESPACHO DE ABERTURA DE PROCESSO DISCIPLINAR|OPENING ORDER OF DISCIPLINARY PROCESS|DÉCISION D’OUVERTURE DE PROCÉDURE DISCIPLINAIRE|AUTO DE APERTURA DE PROCESO DISCIPLINARIO/gi,
      {
        pt: 'DESPACHO DE ABERTURA DE PROCESSO DISCIPLINAR',
        en: 'OPENING ORDER OF DISCIPLINARY PROCESS',
        fr: 'DÉCISION D’OUVERTURE DE PROCÉDURE DISCIPLINAIRE',
        es: 'AUTO DE APERTURA DE PROCESO DISCIPLINARIO',
      },
    ],
    [
      /CONVOCATÓRIA PARA ENTREVISTA DISCIPLINAR E DESCRIÇÃO DOS FACTOS|NOTICE OF DISCIPLINARY HEARING AND STATEMENT OF CHARGES|CONVOCATION À L’ENTRETIEN DISCIPLINAIRE ET EXPOSÉ DES FAITS|CONVOCATORIA A ENTREVISTA DISCIPLINARIA Y PLIEGO DE CARGOS/gi,
      {
        pt: 'CONVOCATÓRIA PARA ENTREVISTA DISCIPLINAR E DESCRIÇÃO DOS FACTOS',
        en: 'NOTICE OF DISCIPLINARY HEARING AND STATEMENT OF CHARGES',
        fr: 'CONVOCATION À L’ENTRETIEN DISCIPLINAIRE ET EXPOSÉ DES FAITS',
        es: 'CONVOCATORIA A ENTREVISTA DISCIPLINARIA Y PLIEGO DE CARGOS',
      },
    ],
    [
      /GUIÃO DE AUDIÇÃO E ENTREVISTA DISCIPLINAR|STRUCTURED DISCIPLINARY INTERVIEW GUIDE|GUIDE STRUCTURÉ D’ENTRETIEN DISCIPLINAIRE|GUION ESTRUCTURADO DE ENTREVISTA DISCIPLINARIA/gi,
      {
        pt: 'GUIÃO DE AUDIÇÃO E ENTREVISTA DISCIPLINAR',
        en: 'STRUCTURED DISCIPLINARY INTERVIEW GUIDE',
        fr: 'GUIDE STRUCTURÉ D’ENTRETIEN DISCIPLINAIRE',
        es: 'GUION ESTRUCTURADO DE ENTREVISTA DISCIPLINARIA',
      },
    ],
    [
      /ACTA DE ENTREVISTA DISCIPLINAR|DISCIPLINARY INTERVIEW MINUTES \(ACTA\)|PROCÈS-VERBAL D’ENTRETIEN DISCIPLINAIRE \(ACTA\)|ACTA DE ENTREVISTA DISCIPLINARIA/gi,
      {
        pt: 'ACTA DE ENTREVISTA DISCIPLINAR',
        en: 'DISCIPLINARY INTERVIEW MINUTES (ACTA)',
        fr: 'PROCÈS-VERBAL D’ENTRETIEN DISCIPLINAIRE (ACTA)',
        es: 'ACTA DE ENTREVISTA DISCIPLINARIA',
      },
    ],
    [
      /RELATÓRIO FINAL DO PROCESSO DISCIPLINAR|FINAL DISCIPLINARY PROCESS REPORT|RAPPORT FINAL DE PROCÉDURE DISCIPLINAIRE|INFORME FINAL DEL PROCESO DISCIPLINARIO/gi,
      {
        pt: 'RELATÓRIO FINAL DO PROCESSO DISCIPLINAR',
        en: 'FINAL DISCIPLINARY PROCESS REPORT',
        fr: 'RAPPORT FINAL DE PROCÉDURE DISCIPLINAIRE',
        es: 'INFORME FINAL DEL PROCESO DISCIPLINARIO',
      },
    ],
    [
      /COMUNICAÇÃO DA DECISÃO FINAL DO PROCESSO DISCIPLINAR|FORMAL NOTICE OF FINAL DISCIPLINARY DECISION|NOTIFICATION DE DÉCISION DISCIPLINAIRE FINALE|NOTIFICACIÓN FORMAL DE DECISIÓN FINAL/gi,
      {
        pt: 'COMUNICAÇÃO DA DECISÃO FINAL DO PROCESSO DISCIPLINAR',
        en: 'FORMAL NOTICE OF FINAL DISCIPLINARY DECISION',
        fr: 'NOTIFICATION DE DÉCISION DISCIPLINAIRE FINALE',
        es: 'NOTIFICACIÓN FORMAL DE DECISIÓN FINAL',
      },
    ],
    [
      /IDENTIFICAÇÃO DO TRABALHADOR ARGUIDO|IDENTIFICAÇÃO DO TRABALHADOR|ACCUSED EMPLOYEE IDENTIFICATION|EMPLOYEE IDENTIFICATION|IDENTIFICATION DU SALARIÉ CONCERNÉ|IDENTIFICATION DU SALARIÉ|IDENTIFICACIÓN DEL TRABAJADOR/gi,
      {
        pt: 'IDENTIFICAÇÃO DO TRABALHADOR',
        en: 'EMPLOYEE IDENTIFICATION',
        fr: 'IDENTIFICATION DU SALARIÉ',
        es: 'IDENTIFICACIÓN DEL TRABAJADOR',
      },
    ],
    [
      /ENQUADRAMENTO FACTUAL|STATEMENT OF FACTS|EXPOSÉ DES FAITS|RELACIÓN DE HECHOS/gi,
      {
        pt: 'ENQUADRAMENTO FACTUAL',
        en: 'STATEMENT OF FACTS',
        fr: 'EXPOSÉ DES FAITS',
        es: 'RELACIÓN DE HECHOS',
      },
    ],
    [
      /ENQUADRAMENTO LEGAL E DEVERES VIOLADOS|LEGAL AND REGULATORY FRAMEWORK|CADRE JURIDIQUE ET OBLIGATIONS VIOLÉES|FUNDAMENTO LEGAL Y DEBERES INCUMPLIDOS/gi,
      {
        pt: 'ENQUADRAMENTO LEGAL E DEVERES VIOLADOS',
        en: 'LEGAL AND REGULATORY FRAMEWORK',
        fr: 'CADRE JURIDIQUE ET OBLIGATIONS VIOLÉES',
        es: 'FUNDAMENTO LEGAL Y DEBERES INCUMPLIDOS',
      },
    ],
    [
      /DETERMINAÇÃO DISCIPLINAR|DISCIPLINARY DETERMINATION|DÉCISION DISCIPLINAIRE|DETERMINACIÓN DISCIPLINARIA/gi,
      {
        pt: 'DETERMINAÇÃO DISCIPLINAR',
        en: 'DISCIPLINARY DETERMINATION',
        fr: 'DÉCISION DISCIPLINAIRE',
        es: 'DETERMINACIÓN DISCIPLINARIA',
      },
    ],
    [
      /TOMADA DE CONHECIMENTO E ASSINATURAS|ASSINATURAS E COMPROVATIVO DE NOTIFICAÇÃO|ACKNOWLEDGEMENT AND SIGNATURES|SIGNATURES & ACKNOWLEDGEMENT|ACCUSÉ DE RÉCEPTION ET SIGNATURES|RECIBÍ Y FIRMAS/gi,
      {
        pt: 'TOMADA DE CONHECIMENTO E ASSINATURAS',
        en: 'ACKNOWLEDGEMENT AND SIGNATURES',
        fr: 'ACCUSÉ DE RÉCEPTION ET SIGNATURES',
        es: 'RECIBÍ Y FIRMAS',
      },
    ],
    [
      /\*\*Referência:\*\*|\*\*Reference:\*\*|\*\*Référence :\*\*|\*\*Referencia:\*\*/gi,
      {
        pt: '**Referência:**',
        en: '**Reference:**',
        fr: '**Référence :**',
        es: '**Referencia:**',
      },
    ],
    [
      /\*\*Local e Data:\*\*|\*\*Place & Date:\*\*|\*\*Lieu et Date :\*\*|\*\*Lugar y Fecha:\*\*/gi,
      {
        pt: '**Local e Data:**',
        en: '**Place & Date:**',
        fr: '**Lieu et Date :**',
        es: '**Lugar y Fecha:**',
      },
    ],
    [
      /\*\*Nome Completo:\*\*|\*\*Full Name:\*\*|\*\*Nom Complet :\*\*|\*\*Nombre Completo:\*\*/gi,
      {
        pt: '**Nome Completo:**',
        en: '**Full Name:**',
        fr: '**Nom Complet :**',
        es: '**Nombre Completo:**',
      },
    ],
    [
      /\*\*N\.º Mecanográfico:\*\*|\*\*Employee No\. \(Mec\.\):\*\*|\*\*N\.º Matricule :\*\*/gi,
      {
        pt: '**N.º Mecanográfico:**',
        en: '**Employee No. (Mec.):**',
        fr: '**N.º Matricule :**',
        es: '**N.º Mecanográfico:**',
      },
    ],
    [
      /\*\*Departamento:\*\*|\*\*Department:\*\*|\*\*Département :\*\*/gi,
      {
        pt: '**Departamento:**',
        en: '**Department:**',
        fr: '**Département :**',
        es: '**Departamento:**',
      },
    ],
    [
      /\*\*ASSUNTO:\*\*|\*\*SUBJECT:\*\*|\*\*OBJET :\*\*|\*\*ASUNTO:\*\*/gi,
      {
        pt: '**ASSUNTO:**',
        en: '**SUBJECT:**',
        fr: '**OBJET :**',
        es: '**ASUNTO:**',
      },
    ],
    [
      /\*\*Processo Disciplinar N\.º:\*\*|\*\*Processo N\.º:\*\*|\*\*Process No\.:\*\*|\*\*Procédure N\.º :\*\*|\*\*Proceso N\.º:\*\*/gi,
      {
        pt: '**Processo Disciplinar N.º:**',
        en: '**Disciplinary Process No.:**',
        fr: '**Procédure Disciplinaire N.º :**',
        es: '**Proceso Disciplinario N.º:**',
      },
    ],
    [
      /\*\*Entidade Empregadora:\*\*|\*\*Employer:\*\*|\*\*Employeur :\*\*|\*\*Empleador:\*\*/gi,
      {
        pt: '**Entidade Empregadora:**',
        en: '**Employer:**',
        fr: '**Employeur :**',
        es: '**Empleador:**',
      },
    ],
  ];

  let out = source;
  for (const [pattern, map] of dictionary) {
    out = out.replace(pattern, map[baseTarget] || map.pt);
  }
  return targetLanguage === 'pt-ao' ? capitalizePortugueseMonths(toAngolaPreAO90(out)) : out;
}
