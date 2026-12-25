import type { CompanySettings, PdPhase, WarningSeverity } from '../types';

export interface WarningTemplate {
  id: string;
  title: string;
  defaultSeverity: WarningSeverity;
  legalBasis: string;
  description: string;
  sampleFacts: string;
}

export const WARNING_TEMPLATES: WarningTemplate[] = [
  {
    id: 'faltas_injustificadas',
    title: 'Faltas Injustificadas',
    defaultSeverity: 'Moderada',
    legalBasis:
      'Legislação Laboral Vigente — Dever de assiduidade e pontualidade, regime de faltas injustificadas e poder disciplinar do empregador.',
    description: 'Ausência ao serviço sem comunicação prévia ou justificação documental válida.',
    sampleFacts:
      'O trabalhador ausentou-se do posto de trabalho nos dias indicados sem aviso prévio à chefia direta e sem entrega de comprovativo justificativo no prazo legal.',
  },
  {
    id: 'atrasos_reiterados',
    title: 'Atrasos Reiterados',
    defaultSeverity: 'Leve',
    legalBasis:
      'Legislação Laboral Vigente — Incumprimento reiterado do horário de trabalho e dever de pontualidade.',
    description: 'Entradas sucessivas fora do horário laboral estabelecido sem autorização.',
    sampleFacts:
      'Foram registados atrasos consecutivos no registo biométrico/folha de ponto ao longo do mês, impactando a abertura e o ritmo operacional do departamento.',
  },
  {
    id: 'insubordinacao',
    title: 'Desobediência / Insubordinação',
    defaultSeverity: 'Grave',
    legalBasis:
      'Legislação Laboral Vigente — Dever de obediência às ordens e instruções legítimas da entidade empregadora e superiores hierárquicos.',
    description: 'Recusa injustificada no cumprimento de orientações legítimas de serviço.',
    sampleFacts:
      'O trabalhador recusou cumprir a instrução legítima emitida pelo seu superior hierárquico relativa à execução de tarefa integrada na sua função profissional.',
  },
  {
    id: 'negligencia',
    title: 'Negligência no Desempenho',
    defaultSeverity: 'Moderada',
    legalBasis:
      'Legislação Laboral Vigente — Dever de zelo, diligência e preservação dos bens e equipamentos da empresa.',
    description: 'Falta de zelo profissional ou descuido com equipamentos e procedimentos internos.',
    sampleFacts:
      'Verificou-se omissão no cumprimento do procedimento técnico padrão, originando retrabalho e risco de prejuízo operacional para a organização.',
  },
  {
    id: 'seguranca_higiene',
    title: 'Incumprimento de Normas de Segurança',
    defaultSeverity: 'Grave',
    legalBasis:
      'Legislação Laboral Vigente — Dever de observância das regras de segurança, higiene e saúde no trabalho (SHST).',
    description: 'Não utilização de EPI ou violação de protocolos de segurança no trabalho.',
    sampleFacts:
      'Durante inspeção interna foi detetada a execução de atividade sem o equipamento de proteção individual obrigatório previsto no regulamento de segurança.',
  },
  {
    id: 'conduta_inadequada',
    title: 'Conduta Inadequada / Urbanidade',
    defaultSeverity: 'Moderada',
    legalBasis:
      'Legislação Laboral Vigente — Dever de respeito, urbanidade e disciplina no ambiente de trabalho.',
    description: 'Comportamento desrespeitoso perante colegas, chefias ou clientes.',
    sampleFacts:
      'O trabalhador adotou postura verbal desrespeitosa durante o expediente perante colegas/utentes, perturbando o normal funcionamento do serviço.',
  },
  {
    id: 'personalizado',
    title: 'Personalizado',
    defaultSeverity: 'Moderada',
    legalBasis:
      'Legislação Laboral Vigente e Regulamento Interno da Empresa.',
    description: 'Modelo aberto para qualquer outra infração laboral específica.',
    sampleFacts: '',
  },
];

export const INFRACTION_CATEGORIES: string[] = [
  'Faltas Injustificadas Prolongadas / Interpoladas',
  'Desobediência Grave / Insubordinação',
  'Violação de Normas de Segurança e Higiene no Trabalho',
  'Negligência Grave / Prejuízo Patrimonial',
  'Quebra de Sigilo ou Conflito de Interesses',
  'Falsificação de Documentos ou Registos',
  'Agressão, Ofensa ou Assédio no Local de Trabalho',
  'Embriaguez ou Consumo de Substâncias em Serviço',
  'Incumprimento Reiterado de Deveres Profissionais',
  'Outra Infração Disciplinar (Conforme Legislação Laboral Vigente)',
];

export const FINAL_MEASURES_LGT: string[] = [
  'Arquivamento / Sem Sanção Disciplinar',
  'Admoestação Verbal',
  'Admoestação Registada (Advertência Escrita)',
  'Redução Temporária de Salário (até 20% — Conforme Legislação Laboral Vigente)',
  'Despedimento Disciplinar com Justa Causa',
];

export interface PdPhaseMeta {
  key: Exclude<PdPhase, 'concluido'>;
  step: number;
  shortLabel: string;
  title: string;
  subtitle: string;
  lgtNote: string;
  docField:
    | 'docAbertura'
    | 'docConvocatoria'
    | 'docEntrevista'
    | 'docActa'
    | 'docRelatorio'
    | 'docDecisao';
}

export const PD_PHASES: PdPhaseMeta[] = [
  {
    key: 'abertura',
    step: 1,
    shortLabel: 'Despacho de Abertura',
    title: '01. Despacho de Abertura do Processo Disciplinar',
    subtitle: 'Instauração formal, verificação de tempestividade e nomeação do Instrutor.',
    lgtNote: 'Prazo (Conforme Legislação Laboral Vigente): instaurar até 22 dias úteis após conhecimento da infração.',
    docField: 'docAbertura',
  },
  {
    key: 'convocatoria',
    step: 2,
    shortLabel: 'Convocatória',
    title: '02. Convocatória e Descrição dos Factos',
    subtitle: 'Notificação escrita com nota de culpa, data/hora/local e direitos de defesa.',
    lgtNote: 'Prazo (Conforme Legislação Laboral Vigente): antecedência mínima de 3 dias úteis antes da entrevista.',
    docField: 'docConvocatoria',
  },
  {
    key: 'entrevista',
    step: 3,
    shortLabel: 'Guião da Entrevista',
    title: '03. Guião da Entrevista Disciplinar',
    subtitle: 'Guião de perguntas, registo de presença, acompanhante e declarações (texto ou áudio).',
    lgtNote: 'Garantia (Conforme Legislação Laboral Vigente): audição obrigatória com direito a acompanhante de confiança.',
    docField: 'docEntrevista',
  },
  {
    key: 'acta',
    step: 4,
    shortLabel: 'Acta de Entrevista',
    title: '04. Emissão da Acta de Entrevista',
    subtitle: 'Formalização oficial das declarações prestadas em audiência para assinatura.',
    lgtNote: 'Prova documental essencial da observância do princípio do contraditório.',
    docField: 'docActa',
  },
  {
    key: 'relatorio',
    step: 5,
    shortLabel: 'Relatório do PD',
    title: '05. Relatório Final do Processo Disciplinar',
    subtitle: 'Análise probatória, verificação de compliance e proposta fundamentada de medida.',
    lgtNote: 'Fundamentação jurídica e ponderação de proporcionalidade conforme a Legislação Laboral Vigente.',
    docField: 'docRelatorio',
  },
  {
    key: 'decisao',
    step: 6,
    shortLabel: 'Decisão Final',
    title: '06. Comunicação da Decisão Final',
    subtitle: 'Notificação formal da deliberação ao trabalhador e encerramento do processo.',
    lgtNote: 'Prazo (Conforme Legislação Laboral Vigente): comunicar por escrito até 30 dias após a data da entrevista.',
    docField: 'docDecisao',
  },
];

export function defaultCompanySettings(ownerId: string): CompanySettings {
  return {
    ownerId,
    companyName: 'Minha Organização, Lda.',
    nif: '5400000000',
    address: 'Rua da Missão, Edifício Sede, Ingombota',
    city: 'Luanda',
    phone: '+244 923 000 000',
    email: 'rh@empresa.co.ao',
    website: '',
    legalRepresentative: 'Direção Geral / Recursos Humanos',
    legalRepresentativeRole: 'Diretor de Recursos Humanos',
    instructorDefault: 'Departamento Jurídico & Compliance',
    logoDataUrl: '',
    signatureDataUrl: '',
    stampDataUrl: '',
    stampText: 'RECURSOS HUMANOS · LUANDA - ANGOLA',
    lexinaAvatarDataUrl: '',
    warningPrefix: 'ADV',
    pdPrefix: 'PD',
    nextWarningNumber: 1,
    nextPdNumber: 1,
    convocationMinDays: 3,
    decisionMaxDays: 30,
    prescriptionDays: 22,
    foundingDate: '',
  };
}

export function formatDatePt(isoDate?: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function countCalendarDaysBetween(startIso?: string, endIso?: string): number | null {
  if (!startIso || !endIso) return null;
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
}

export function countWorkingDaysBetween(startIso?: string, endIso?: string): number | null {
  if (!startIso || !endIso) return null;
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  const sign = e >= s ? 1 : -1;
  const cur = new Date(sign === 1 ? s : e);
  const target = sign === 1 ? e : s;
  let days = 0;
  while (cur < target) {
    cur.setDate(cur.getDate() + 1);
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) days++;
  }
  return days * sign;
}

export function addCalendarDaysIso(startIso?: string, days = 0): string | null {
  if (!startIso) return null;
  const d = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addWorkingDaysIso(startIso?: string, workingDays = 0): string | null {
  if (!startIso) return null;
  const d = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const step = workingDays >= 0 ? 1 : -1;
  let remaining = Math.abs(workingDays);
  while (remaining > 0) {
    d.setDate(d.getDate() + step);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) {
      remaining--;
    }
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatCurrencyAOA(amount: number): string {
  if (!Number.isFinite(amount)) return '0 AOA';
  return `${new Intl.NumberFormat('pt-AO', { maximumFractionDigits: 0 }).format(amount)} AOA`;
}

export function getPhaseLabel(phase: PdPhase): string {
  if (phase === 'concluido') return 'Concluído';
  const found = PD_PHASES.find((p) => p.key === phase);
  return found ? found.shortLabel : phase;
}

export function getPhaseProgress(phase: PdPhase): number {
  const order: PdPhase[] = [
    'abertura',
    'convocatoria',
    'entrevista',
    'acta',
    'relatorio',
    'decisao',
    'concluido',
  ];
  const idx = order.indexOf(phase);
  if (idx < 0) return 0;
  return Math.round(((idx + 1) / order.length) * 100);
}

/**
 * Resizes an uploaded image file to a compact PNG/WebP data URL <= ~80KB
 * so logo, signature and stamp stay well within Firestore document size bounds.
 */
export function compressImageToDataUrl(
  file: File,
  maxWidth = 360,
  maxHeight = 180
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        // Preserve transparency with PNG; fallback to WebP if too large
        let dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > 130000) {
          dataUrl = canvas.toDataURL('image/webp', 0.82);
        }
        if (dataUrl.length > 145000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
