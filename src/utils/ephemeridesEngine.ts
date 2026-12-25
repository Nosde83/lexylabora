import type {
  Employee,
  EphemerisActionRecord,
  EphemerisActivityActionStatus,
  EphemerisCategory,
  EphemerisDefinitionRecord,
  EphemerisMuralActionStatus,
  WorkerActivityCategory,
  WorkerActivityKind,
  WorkerActivityRecord,
  WorkerMuralCategory,
  WorkerMuralPost,
} from '../types';
import { normalizeHtmlToRichMarkdown } from './richTextFormat';

export interface BuiltinEphemerisSeed {
  builtinKey: string;
  title: string;
  description: string;
  category: EphemerisCategory;
  rule:
    | { type: 'fixed'; month: number; day: number }
    | { type: 'easter_offset'; offsetDays: number }
    | { type: 'nth_weekday'; month: number; weekday: number; nth: number };
  suggestMural: boolean;
  muralLeadDays: number;
  muralCategory: WorkerMuralCategory;
  muralTitleTemplate: string;
  muralBodyTemplate: string;
  suggestActivity: boolean;
  activityLeadDays: number;
  activityKind: WorkerActivityKind;
  activityCategory: WorkerActivityCategory;
  activityTitleTemplate: string;
  activityDescTemplate: string;
  activityDefaultTime: string;
  activityDefaultLocation: string;
}

export interface EvaluatedEphemeris {
  id: string;
  builtinKey: string;
  occurrenceKey: string;
  source: 'builtin' | 'custom' | 'seniority' | 'company';
  title: string;
  description: string;
  category: EphemerisCategory;
  recurrence: 'annual' | 'one_time' | 'easter_offset' | 'nth_weekday' | 'seniority';
  month: number;
  day: number;
  oneTimeYear: number;
  occurrenceDateIso: string;
  daysUntil: number;
  weekdayLabel: string;
  isWeekend: boolean;
  suggestedActivityDateIso: string;
  active: boolean;

  suggestMural: boolean;
  muralLeadDays: number;
  muralCategory: WorkerMuralCategory;
  muralTitle: string;
  muralBody: string;
  muralTitleTemplate: string;
  muralBodyTemplate: string;

  suggestActivity: boolean;
  activityLeadDays: number;
  activityKind: WorkerActivityKind;
  activityCategory: WorkerActivityCategory;
  activityTitle: string;
  activityDesc: string;
  activityTitleTemplate: string;
  activityDescTemplate: string;
  activityDefaultTime: string;
  activityDefaultLocation: string;

  muralStatus: EphemerisMuralActionStatus;
  muralPostId: string;
  muralPostExists: boolean;
  muralActedAtIso: string;
  muralActedByName: string;

  activityStatus: EphemerisActivityActionStatus;
  activityId: string;
  activityExists: boolean;
  activityActedAtIso: string;
  activityActedByName: string;

  isMuralProposalActive: boolean;
  isActivityProposalActive: boolean;
  hasAnyActiveProposal: boolean;

  customRecord?: EphemerisDefinitionRecord;
  employee?: Employee;
  seniorityYears?: number;
}

const WEEKDAY_NAMES_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const SENIORITY_MILESTONE_YEARS = new Set([1, 2, 3, 5, 10, 15, 20, 25, 30, 35, 40]);
const DEFAULT_ACTIVITY_LEAD_DAYS = 14; // 2 semanas de antecedência
const DEFAULT_MURAL_LEAD_DAYS = 3;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDateLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseIsoDateLocal(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const da = Number(m[3]);
  const dt = new Date(y, mo, da, 12, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== da) return null;
  return dt;
}

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoDateLocal(iso);
  if (!dt) return iso;
  dt.setDate(dt.getDate() + days);
  return formatIsoDateLocal(dt);
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  const a = parseIsoDateLocal(fromIso);
  const b = parseIsoDateLocal(toIso);
  if (!a || !b) return 9999;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / (24 * 60 * 60 * 1000));
}

export function formatDateLongPt(iso: string): string {
  const dt = parseIsoDateLocal(iso);
  if (!dt) return iso;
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
  return `${dt.getDate()} de ${months[dt.getMonth()]} de ${dt.getFullYear()}`;
}

/**
 * Anonymous Gregorian Easter algorithm — computes Easter Sunday for any Gregorian year.
 */
export function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Computes the Nth occurrence (1-indexed) of a weekday (0=Sun..6=Sat) within month (1..12).
 */
export function getNthWeekdayOfMonth(
  year: number,
  month: number,
  weekday: number,
  nth: number
): Date {
  const firstDay = new Date(year, month - 1, 1, 12, 0, 0, 0);
  const offset = (weekday - firstDay.getDay() + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Clamps invalid day in month (e.g. Feb 29 in non-leap year -> Feb 28).
 */
export function resolveClampedDateIso(year: number, month: number, day: number): string {
  const lastDay = new Date(year, month, 0).getDate();
  const safeDay = Math.max(1, Math.min(day, lastDay));
  return `${year}-${pad2(month)}-${pad2(safeDay)}`;
}

/**
 * Suggests a working-day date for scheduling an activity: if occurrence falls on Saturday/Sunday,
 * moves back to the preceding Friday (useful for corporate celebrations).
 */
export function suggestActivityDateForOccurrence(occurrenceIso: string): string {
  const dt = parseIsoDateLocal(occurrenceIso);
  if (!dt) return occurrenceIso;
  const wd = dt.getDay();
  if (wd === 6) return addDaysIso(occurrenceIso, -1); // Saturday -> Friday
  if (wd === 0) return addDaysIso(occurrenceIso, -2); // Sunday -> Friday
  return occurrenceIso;
}

export function interpolateEphemerisTemplate(
  template: string,
  vars: {
    empresa: string;
    efemeride: string;
    data: string;
    colaborador?: string;
    anos?: number;
    departamento?: string;
  }
): string {
  return (template || '')
    .replace(/\{empresa\}/gi, vars.empresa || 'Nossa Empresa')
    .replace(/\{efemeride\}/gi, vars.efemeride || '')
    .replace(/\{data\}/gi, vars.data || '')
    .replace(/\{colaborador\}/gi, vars.colaborador || '')
    .replace(/\{anos\}/gi, vars.anos !== undefined ? String(vars.anos) : '')
    .replace(/\{departamento\}/gi, vars.departamento || '');
}

export const BUILTIN_AO_EPHEMERIDES: BuiltinEphemerisSeed[] = [
  {
    builtinKey: 'ao_ano_novo',
    title: 'Dia de Ano Novo',
    description: 'Feriado Nacional · Celebração do início de novo ciclo anual e alinhamento de metas da equipa.',
    category: 'nacional',
    rule: { type: 'fixed', month: 1, day: 1 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: 'Votos de Excelente Ano Novo da {empresa}',
    muralBodyTemplate:
      'Estimados colaboradores,\n\nAo iniciarmos um novo ano em **{data}**, a **{empresa}** agradece profundamente o empenho, a dedicação e o profissionalismo de cada membro da equipa.\n\nDesejamos um ano repleto de saúde, conquistas e sucesso partilhado!',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Brinde & Encontro de Boas-Vindas ao Ano Novo ({empresa})',
    activityDescTemplate:
      'Momento de confraternização da equipa da {empresa} para assinalar a entrada no novo ano, partilhar perspectivas e reforçar o espírito de união.',
    activityDefaultTime: '16:00',
    activityDefaultLocation: 'Sede da Empresa / Sala Polivalente',
  },
  {
    builtinKey: 'ao_martires_repressao',
    title: 'Dia dos Mártires da Repressão Colonial',
    description: 'Feriado Nacional em Angola (4 de Janeiro) · Memória histórica nacional.',
    category: 'nacional',
    rule: { type: 'fixed', month: 1, day: 4 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'comunicado',
    muralTitleTemplate: '4 de Janeiro · Dia dos Mártires da Repressão Colonial',
    muralBodyTemplate:
      'Em **{data}**, assinalamos o Dia dos Mártires da Repressão Colonial, prestando tributo à memória histórica de Angola.\n\nRecordamos que o feriado nacional é observado nos termos da Lei Geral do Trabalho.',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'outro',
    activityTitleTemplate: 'Homenagem ao 4 de Janeiro',
    activityDescTemplate: 'Momento cívico de reflexão histórica na {empresa}.',
    activityDefaultTime: '09:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'ao_luta_armada',
    title: 'Início da Luta Armada de Libertação Nacional',
    description: 'Feriado Nacional em Angola (4 de Fevereiro).',
    category: 'nacional',
    rule: { type: 'fixed', month: 2, day: 4 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'comunicado',
    muralTitleTemplate: '4 de Fevereiro · Dia do Início da Luta Armada',
    muralBodyTemplate:
      'A **{empresa}** assinala o feriado nacional de **4 de Fevereiro**, honrando o marco histórico de Angola e desejando a todos os colaboradores um bom feriado em família.',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'outro',
    activityTitleTemplate: 'Nota Cívica · 4 de Fevereiro',
    activityDescTemplate: 'Sessão breve alusiva ao feriado nacional de 4 de Fevereiro.',
    activityDefaultTime: '09:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'ao_carnaval',
    title: 'Dia do Carnaval',
    description: 'Feriado Nacional móvel (Terça-feira de Carnaval · 47 dias antes da Páscoa).',
    category: 'nacional',
    rule: { type: 'easter_offset', offsetDays: -47 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: 'Bom Carnaval · Equipa {empresa}',
    muralBodyTemplate:
      'Chegou o Carnaval (**{data}**)! Desejamos a todos os colaboradores e respectivas famílias momentos de alegria, cultura e descanso com segurança e responsabilidade.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Tarde Cultural & Convívio de Carnaval',
    activityDescTemplate:
      'Encontro informal de integração cultural da {empresa} na semana do Carnaval, promovendo o espírito de equipa e boa disposição.',
    activityDefaultTime: '15:30',
    activityDefaultLocation: 'Espaço de Convívio da Empresa',
  },
  {
    builtinKey: 'intl_dia_mulher',
    title: 'Dia Internacional da Mulher',
    description: 'Feriado Nacional em Angola (8 de Março) · Valorização e reconhecimento das mulheres na organização.',
    category: 'cultura',
    rule: { type: 'fixed', month: 3, day: 8 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'reconhecimento',
    muralTitleTemplate: 'Homenagem ao Dia Internacional da Mulher · {empresa}',
    muralBodyTemplate:
      'Neste dia **8 de Março ({data})**, a **{empresa}** presta uma sentida homenagem a todas as mulheres que inspiram, lideram e fazem acontecer todos os dias na nossa organização.\n\nO nosso reconhecimento pela vossa força, talento e contributo inestimável!',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Homenagem & Tertúlia · Dia Internacional da Mulher',
    activityDescTemplate:
      'Sessão de reconhecimento, conversa inspiradora sobre liderança feminina e confraternização especial dedicada às colaboradoras da {empresa}.',
    activityDefaultTime: '10:30',
    activityDefaultLocation: 'Auditório / Sala de Reuniões Principal',
  },
  {
    builtinKey: 'ao_libertacao_africa_austral',
    title: 'Dia da Libertação da África Austral',
    description: 'Feriado Nacional em Angola (23 de Março).',
    category: 'nacional',
    rule: { type: 'fixed', month: 3, day: 23 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'comunicado',
    muralTitleTemplate: '23 de Março · Dia da Libertação da África Austral',
    muralBodyTemplate:
      'Assinalamos em **{data}** o Dia da Libertação da África Austral, data de significado histórico regional e de reflexão sobre a cooperação entre os povos.',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'outro',
    activityTitleTemplate: 'Comemoração 23 de Março',
    activityDescTemplate: 'Momento institucional na {empresa}.',
    activityDefaultTime: '09:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'ao_sexta_santa',
    title: 'Sexta-feira Santa',
    description: 'Feriado Nacional móvel (Sexta-feira anterior ao Domingo de Páscoa).',
    category: 'nacional',
    rule: { type: 'easter_offset', offsetDays: -2 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: 'Páscoa & Sexta-feira Santa · Mensagem da {empresa}',
    muralBodyTemplate:
      'Por ocasião da Sexta-feira Santa (**{data}**) e do fim-de-semana de Páscoa, a **{empresa}** deseja a todos os colaboradores dias de serenidade, renovação e união junto dos seus entes queridos.',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Encontro Solidário de Páscoa',
    activityDescTemplate: 'Acção comunitária / convívio da equipa na semana da Páscoa.',
    activityDefaultTime: '15:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'ao_dia_paz',
    title: 'Dia da Paz e Reconciliação Nacional',
    description: 'Feriado Nacional em Angola (4 de Abril) · Conquista da paz definitiva e unidade nacional.',
    category: 'nacional',
    rule: { type: 'fixed', month: 4, day: 4 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: '4 de Abril · Dia da Paz e Reconciliação Nacional',
    muralBodyTemplate:
      'Celebramos em **{data}** o Dia da Paz e Reconciliação Nacional — um pilar fundamental do desenvolvimento e da harmonia em Angola.\n\nA **{empresa}** deseja a toda a equipa um excelente feriado!',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Convívio da Paz e Unidade',
    activityDescTemplate: 'Encontro de integração entre departamentos.',
    activityDefaultTime: '15:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'intl_dia_saude',
    title: 'Dia Mundial da Saúde',
    description: 'Efeméride global (7 de Abril) · Promoção de hábitos saudáveis e bem-estar físico e mental no trabalho.',
    category: 'saude_hst',
    rule: { type: 'fixed', month: 4, day: 7 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'novidade',
    muralTitleTemplate: '7 de Abril · Dia Mundial da Saúde na {empresa}',
    muralBodyTemplate:
      'Cuidar da sua saúde é cuidar do seu futuro! No Dia Mundial da Saúde (**{data}**), incentivamos toda a equipa da **{empresa}** a manter exames preventivos em dia, hidratação e pausas activas.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'desporto_saude',
    activityTitleTemplate: 'Jornada de Saúde & Rastreio Preventivo ({empresa})',
    activityDescTemplate:
      'Acção de rastreio básico (tensão arterial, glicemia, ergonomia) e sessão prática de saúde ocupacional para os trabalhadores.',
    activityDefaultTime: '09:30',
    activityDefaultLocation: 'Enfermaria / Sala Polivalente',
  },
  {
    builtinKey: 'intl_dia_hst',
    title: 'Dia Mundial da Segurança e Saúde no Trabalho',
    description: 'Efeméride OIT (28 de Abril) · Reforço da cultura de prevenção de acidentes e boas práticas de HST.',
    category: 'saude_hst',
    rule: { type: 'fixed', month: 4, day: 28 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'comunicado',
    muralTitleTemplate: '28 de Abril · Segurança e Saúde no Trabalho em Primeiro Lugar',
    muralBodyTemplate:
      'No Dia Mundial da Segurança e Saúde no Trabalho (**{data}**), reafirmamos o compromisso Zero Acidentes na **{empresa}**. Utilize sempre os EPIs recomendados e reporte condições inseguras através do Portal.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'seguranca_hst',
    activityTitleTemplate: 'Workshop Prático & Simulacro de Segurança (HST)',
    activityDescTemplate:
      'Formação prática sobre prevenção de riscos laborais, uso correcto de EPIs, primeiros socorros e plano de evacuação de emergência.',
    activityDefaultTime: '10:00',
    activityDefaultLocation: 'Área Operacional / Auditório',
  },
  {
    builtinKey: 'intl_dia_trabalhador',
    title: 'Dia Internacional do Trabalhador',
    description: 'Feriado Nacional em Angola (1 de Maio) · Valorização do trabalho e do capital humano da empresa.',
    category: 'corporativa',
    rule: { type: 'fixed', month: 5, day: 1 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'reconhecimento',
    muralTitleTemplate: '1 de Maio · Agradecimento a Toda a Equipa {empresa}',
    muralBodyTemplate:
      'Hoje celebramos quem constrói diariamente os resultados da **{empresa}**! Em **{data}**, agradecemos o esforço, competência e lealdade de cada trabalhador.\n\nFeliz Dia Internacional do Trabalhador!',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'team_building',
    activityTitleTemplate: 'Confraternização & Reconhecimento · Dia do Trabalhador',
    activityDescTemplate:
      'Evento de team building, almoço ou lanche comemorativo e entrega simbólica de menções honrosas para celebrar o Dia do Trabalhador.',
    activityDefaultTime: '12:30',
    activityDefaultLocation: 'Sede / Espaço Externo',
  },
  {
    builtinKey: 'intl_dia_maes',
    title: 'Dia das Mães',
    description: '1.º Domingo de Maio · Homenagem às mães colaboradoras e às famílias.',
    category: 'cultura',
    rule: { type: 'nth_weekday', month: 5, weekday: 0, nth: 1 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'reconhecimento',
    muralTitleTemplate: 'Feliz Dia das Mães · Homenagem da {empresa}',
    muralBodyTemplate:
      'Neste **{data}**, a **{empresa}** abraça com carinho todas as mães da nossa equipa e de todas as famílias ligadas à nossa casa. Obrigado pelo exemplo diário de cuidado e dedicação!',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Pequeno-Almoço Especial · Dia das Mães',
    activityDescTemplate: 'Momento de homenagem dedicado às mães colaboradoras.',
    activityDefaultTime: '09:00',
    activityDefaultLocation: 'Copa / Sala Polivalente',
  },
  {
    builtinKey: 'intl_dia_africa',
    title: 'Dia de África',
    description: 'Efeméride Continental (25 de Maio) · Celebração da identidade africana, diversidade cultural e união.',
    category: 'cultura',
    rule: { type: 'fixed', month: 5, day: 25 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: '25 de Maio · Orgulho no Dia de África',
    muralBodyTemplate:
      'Em **{data}**, celebramos o Dia de África — exaltando a nossa identidade, riqueza cultural, resiliência e talento continental que impulsiona a **{empresa}**.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Mostra Cultural & Gastronómica · Dia de África',
    activityDescTemplate:
      'Convívio temático celebrando as raízes e tradições africanas com partilha cultural entre colaboradores da {empresa}.',
    activityDefaultTime: '15:00',
    activityDefaultLocation: 'Espaço de Convívio da Empresa',
  },
  {
    builtinKey: 'intl_dia_crianca',
    title: 'Dia Internacional da Criança',
    description: 'Efeméride celebrada em Angola (1 de Junho) · Acções sociais e ligação às famílias dos colaboradores.',
    category: 'cultura',
    rule: { type: 'fixed', month: 6, day: 1 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'evento',
    muralTitleTemplate: '1 de Junho · Dia Internacional da Criança',
    muralBodyTemplate:
      'No Dia Internacional da Criança (**{data}**), a **{empresa}** celebra o sorriso e o futuro das nossas crianças, renovando o apoio ao bem-estar familiar da nossa equipa.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'voluntariado',
    activityTitleTemplate: 'Acção Solidária / Manhã Familiar · Dia da Criança',
    activityDescTemplate:
      'Campanha interna de recolha solidária de bens escolares/brinquedos ou actividade recreativa com filhos dos colaboradores.',
    activityDefaultTime: '09:30',
    activityDefaultLocation: 'Sede / Instituição Parceira',
  },
  {
    builtinKey: 'ao_heroi_nacional',
    title: 'Dia do Herói Nacional',
    description: 'Feriado Nacional em Angola (17 de Setembro · Homenagem ao Dr. António Agostinho Neto).',
    category: 'nacional',
    rule: { type: 'fixed', month: 9, day: 17 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'comunicado',
    muralTitleTemplate: '17 de Setembro · Dia do Herói Nacional',
    muralBodyTemplate:
      'Em **{data}**, celebramos o Dia do Herói Nacional e os valores de soberania, educação e cidadania que orientam o progresso de Angola.\n\nA **{empresa}** deseja a todos um excelente feriado nacional.',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'outro',
    activityTitleTemplate: 'Nota Comemorativa · 17 de Setembro',
    activityDescTemplate: 'Momento cívico na {empresa}.',
    activityDefaultTime: '09:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'intl_outubro_rosa',
    title: 'Outubro Rosa · Prevenção do Cancro da Mama',
    description: 'Campanha anual de saúde preventiva e consciencialização sobre o diagnóstico precoce.',
    category: 'saude_hst',
    rule: { type: 'fixed', month: 10, day: 1 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'novidade',
    muralTitleTemplate: 'Outubro Rosa na {empresa} · A Prevenção Salva Vidas',
    muralBodyTemplate:
      'Iniciamos em **{data}** a campanha **Outubro Rosa**! Cuidar de si é um gesto de coragem e amor. Incentivamos todos os colaboradores a partilharem informação e a realizarem exames de rotina.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'desporto_saude',
    activityTitleTemplate: 'Palestra de Sensibilização · Outubro Rosa',
    activityDescTemplate:
      'Sessão informativa com profissional de saúde sobre prevenção e diagnóstico precoce do cancro da mama e bem-estar feminino.',
    activityDefaultTime: '10:30',
    activityDefaultLocation: 'Auditório / Sala de Formação',
  },
  {
    builtinKey: 'intl_novembro_azul',
    title: 'Novembro Azul · Saúde Preventiva do Homem',
    description: 'Campanha anual de consciencialização sobre a saúde masculina e prevenção do cancro da próstata.',
    category: 'saude_hst',
    rule: { type: 'fixed', month: 11, day: 1 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'novidade',
    muralTitleTemplate: 'Novembro Azul na {empresa} · Saúde Masculina em Foco',
    muralBodyTemplate:
      'Chegou o **Novembro Azul** (**{data}**)! A **{empresa}** reforça a importância do acompanhamento médico regular e da quebra de preconceitos em torno da saúde preventiva do homem.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'desporto_saude',
    activityTitleTemplate: 'Conversa Aberta & Rastreio · Novembro Azul',
    activityDescTemplate:
      'Sessão de esclarecimento sobre saúde preventiva do homem, alimentação equilibrada e acompanhamento médico periódico.',
    activityDefaultTime: '10:30',
    activityDefaultLocation: 'Auditório / Sala de Formação',
  },
  {
    builtinKey: 'ao_dia_finados',
    title: 'Dia dos Finados',
    description: 'Feriado Nacional em Angola (2 de Novembro) · Recolhimento e homenagem à memória dos entes queridos.',
    category: 'nacional',
    rule: { type: 'fixed', month: 11, day: 2 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'comunicado',
    muralTitleTemplate: '2 de Novembro · Dia dos Finados (Feriado Nacional)',
    muralBodyTemplate:
      'A **{empresa}** informa que no dia **{data}** observa-se o feriado nacional do Dia dos Finados, endereçando sentimentos de respeito e solidariedade às famílias.',
    suggestActivity: false,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'outro',
    activityTitleTemplate: 'Nota de Feriado · 2 de Novembro',
    activityDescTemplate: 'Comunicado de funcionamento no feriado.',
    activityDefaultTime: '09:00',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'ao_independencia_nacional',
    title: 'Dia da Independência Nacional de Angola',
    description: 'Feriado Nacional Maior (11 de Novembro) · Celebração da soberania nacional.',
    category: 'nacional',
    rule: { type: 'fixed', month: 11, day: 11 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: '11 de Novembro · Feliz Dia da Independência de Angola!',
    muralBodyTemplate:
      'Neste **11 de Novembro ({data})**, a **{empresa}** celebra com orgulho a Independência Nacional de Angola, honrando o passado e trabalhando juntos pelo crescimento do país.\n\nViva Angola! Bom feriado a toda a equipa.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Momento Cívico & Brinde da Independência (11 de Novembro)',
    activityDescTemplate:
      'Encontro comemorativo alusivo ao Dia da Independência Nacional com mensagem institucional e confraternização dos colaboradores.',
    activityDefaultTime: '15:30',
    activityDefaultLocation: 'Sede da Empresa',
  },
  {
    builtinKey: 'intl_dia_qualidade',
    title: 'Dia Mundial da Qualidade',
    description: '2.ª Quinta-feira de Novembro · Excelência operacional, melhoria contínua e foco no cliente.',
    category: 'corporativa',
    rule: { type: 'nth_weekday', month: 11, weekday: 4, nth: 2 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'novidade',
    muralTitleTemplate: 'Dia Mundial da Qualidade · Compromisso com a Excelência na {empresa}',
    muralBodyTemplate:
      'Em **{data}**, celebramos o Dia Mundial da Qualidade! O rigor em cada processo, atenção ao detalhe e melhoria contínua são a marca distintiva da equipa **{empresa}**.',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'laboral',
    activityCategory: 'formacao',
    activityTitleTemplate: 'Fórum de Qualidade & Boas Práticas Internas',
    activityDescTemplate:
      'Sessão participativa para partilha de melhorias operacionais, redução de falhas e reconhecimento de ideias de qualidade na {empresa}.',
    activityDefaultTime: '14:30',
    activityDefaultLocation: 'Sala de Formação / Auditório',
  },
  {
    builtinKey: 'ao_natal_familia',
    title: 'Dia de Natal e da Família',
    description: 'Feriado Nacional em Angola (25 de Dezembro) · Confraternização de fim de ano, gratidão e união familiar.',
    category: 'nacional',
    rule: { type: 'fixed', month: 12, day: 25 },
    suggestMural: true,
    muralLeadDays: 3,
    muralCategory: 'cultura',
    muralTitleTemplate: 'Feliz Natal e Boas Festas · Família {empresa}',
    muralBodyTemplate:
      'Caros colegas,\n\nCom a aproximação do dia **25 de Dezembro ({data})**, a **{empresa}** deseja a cada colaborador e aos seus familiares um Santo e Feliz Natal, cheio de paz, saúde e alegria.\n\nObrigado por fazerem parte deste ano extraordinário!',
    suggestActivity: true,
    activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
    activityKind: 'extra_laboral',
    activityCategory: 'convivio',
    activityTitleTemplate: 'Festa de Natal & Confraternização Anual da {empresa}',
    activityDescTemplate:
      'Celebração anual de Natal e encerramento de ciclo da {empresa}, com jantar/lanche festivo, retrospectiva do ano e entrega de prémios de mérito.',
    activityDefaultTime: '17:00',
    activityDefaultLocation: 'Espaço de Eventos / Sede da Empresa',
  },
];

function resolveSeedOccurrenceForYear(seed: BuiltinEphemerisSeed, year: number): string {
  if (seed.rule.type === 'fixed') {
    return resolveClampedDateIso(year, seed.rule.month, seed.rule.day);
  }
  if (seed.rule.type === 'easter_offset') {
    const easter = getEasterSunday(year);
    easter.setDate(easter.getDate() + seed.rule.offsetDays);
    return formatIsoDateLocal(easter);
  }
  const nthDate = getNthWeekdayOfMonth(year, seed.rule.month, seed.rule.weekday, seed.rule.nth);
  return formatIsoDateLocal(nthDate);
}

/**
 * Picks the target occurrence year for a recurring rule:
 * Either the exact `targetYear` if provided, or automatically resolves the upcoming occurrence
 * relative to `todayIso` (current year if not yet passed, else next year).
 */
function resolveNextOccurrenceIso(
  resolver: (year: number) => string,
  todayIso: string,
  explicitYear?: number
): string {
  if (explicitYear !== undefined) {
    return resolver(explicitYear);
  }
  const currentYear = Number(todayIso.slice(0, 4));
  const candidateThisYear = resolver(currentYear);
  if (candidateThisYear >= todayIso) {
    return candidateThisYear;
  }
  return resolver(currentYear + 1);
}

export function buildOccurrenceKey(ephemerisId: string, occurrenceDateIso: string): string {
  const safeId = (ephemerisId || 'efem')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);
  const safeDate = (occurrenceDateIso || '').replace(/[^0-9-]/g, '').slice(0, 10);
  return `${safeId}__${safeDate}`.slice(0, 128);
}

export interface EvaluateEphemeridesParams {
  companyName: string;
  companyFoundingDate?: string;
  definitions: EphemerisDefinitionRecord[];
  actions: EphemerisActionRecord[];
  employees?: Employee[];
  muralPosts?: WorkerMuralPost[];
  activities?: WorkerActivityRecord[];
  todayIso?: string;
  /** Optional explicit calendar year (e.g. 2026 or 2027) for annual view. When omitted, uses rolling upcoming occurrences. */
  calendarYear?: number;
  /** Include employee admission anniversaries in evaluation (default true). */
  includeSeniority?: boolean;
}

export function evaluateEphemerides(params: EvaluateEphemeridesParams): EvaluatedEphemeris[] {
  const {
    companyName,
    companyFoundingDate = '',
    definitions = [],
    actions = [],
    employees = [],
    muralPosts = [],
    activities = [],
    calendarYear,
    includeSeniority = true,
  } = params;
  const todayIso = params.todayIso || formatIsoDateLocal(new Date());
  const cleanCompany = (companyName || 'Nossa Empresa').trim() || 'Nossa Empresa';

  const overrideByBuiltin = new Map<string, EphemerisDefinitionRecord>();
  const customDefs: EphemerisDefinitionRecord[] = [];
  for (const def of definitions) {
    if (def.builtinKey) {
      overrideByBuiltin.set(def.builtinKey, def);
    } else {
      customDefs.push(def);
    }
  }

  const actionByOccurrenceKey = new Map<string, EphemerisActionRecord>();
  for (const act of actions) {
    if (act.occurrenceKey) actionByOccurrenceKey.set(act.occurrenceKey, act);
  }

  const liveMuralPostIds = new Set(muralPosts.map((p) => p.id));
  const liveActivityIds = new Set(activities.map((a) => a.id));

  const results: EvaluatedEphemeris[] = [];

  const attachStatusAndTemplates = (base: {
    id: string;
    builtinKey: string;
    source: 'builtin' | 'custom' | 'seniority' | 'company';
    title: string;
    description: string;
    category: EphemerisCategory;
    recurrence: EvaluatedEphemeris['recurrence'];
    oneTimeYear: number;
    occurrenceDateIso: string;
    active: boolean;
    suggestMural: boolean;
    muralLeadDays: number;
    muralCategory: WorkerMuralCategory;
    muralTitleTemplate: string;
    muralBodyTemplate: string;
    suggestActivity: boolean;
    activityLeadDays: number;
    activityKind: WorkerActivityKind;
    activityCategory: WorkerActivityCategory;
    activityTitleTemplate: string;
    activityDescTemplate: string;
    activityDefaultTime: string;
    activityDefaultLocation: string;
    customRecord?: EphemerisDefinitionRecord;
    employee?: Employee;
    seniorityYears?: number;
  }): EvaluatedEphemeris => {
    const dt = parseIsoDateLocal(base.occurrenceDateIso);
    const month = dt ? dt.getMonth() + 1 : 1;
    const day = dt ? dt.getDate() : 1;
    const wdIdx = dt ? dt.getDay() : 1;
    const weekdayLabel = WEEKDAY_NAMES_PT[wdIdx] || '';
    const isWeekend = wdIdx === 0 || wdIdx === 6;
    const daysUntil = diffCalendarDays(todayIso, base.occurrenceDateIso);
    const occurrenceKey = buildOccurrenceKey(base.id, base.occurrenceDateIso);
    const act = actionByOccurrenceKey.get(occurrenceKey);

    const muralStatus: EphemerisMuralActionStatus = act?.muralStatus || 'pendente';
    const activityStatus: EphemerisActivityActionStatus = act?.activityStatus || 'pendente';
    const muralPostId = act?.muralPostId || '';
    const activityId = act?.activityId || '';

    const vars = {
      empresa: cleanCompany,
      efemeride: base.title,
      data: formatDateLongPt(base.occurrenceDateIso),
      colaborador: base.employee?.fullName,
      anos: base.seniorityYears,
      departamento: base.employee?.department,
    };

    const isMuralProposalActive =
      base.active &&
      base.suggestMural &&
      muralStatus === 'pendente' &&
      daysUntil >= 0 &&
      daysUntil <= base.muralLeadDays;

    const isActivityProposalActive =
      base.active &&
      base.suggestActivity &&
      activityStatus === 'pendente' &&
      daysUntil >= 0 &&
      daysUntil <= base.activityLeadDays;

    return {
      id: base.id,
      builtinKey: base.builtinKey,
      occurrenceKey,
      source: base.source,
      title: base.title,
      description: base.description,
      category: base.category,
      recurrence: base.recurrence,
      month,
      day,
      oneTimeYear: base.oneTimeYear,
      occurrenceDateIso: base.occurrenceDateIso,
      daysUntil,
      weekdayLabel,
      isWeekend,
      suggestedActivityDateIso: suggestActivityDateForOccurrence(base.occurrenceDateIso),
      active: base.active,
      suggestMural: base.suggestMural,
      muralLeadDays: base.muralLeadDays,
      muralCategory: base.muralCategory,
      muralTitle: interpolateEphemerisTemplate(base.muralTitleTemplate, vars),
      muralBody: normalizeHtmlToRichMarkdown(
        interpolateEphemerisTemplate(base.muralBodyTemplate, vars)
      ),
      muralTitleTemplate: base.muralTitleTemplate,
      muralBodyTemplate: normalizeHtmlToRichMarkdown(base.muralBodyTemplate),
      suggestActivity: base.suggestActivity,
      activityLeadDays: base.activityLeadDays,
      activityKind: base.activityKind,
      activityCategory: base.activityCategory,
      activityTitle: interpolateEphemerisTemplate(base.activityTitleTemplate, vars),
      activityDesc: interpolateEphemerisTemplate(base.activityDescTemplate, vars),
      activityTitleTemplate: base.activityTitleTemplate,
      activityDescTemplate: base.activityDescTemplate,
      activityDefaultTime: base.activityDefaultTime,
      activityDefaultLocation: base.activityDefaultLocation,
      muralStatus,
      muralPostId,
      muralPostExists: Boolean(muralPostId) && liveMuralPostIds.has(muralPostId),
      muralActedAtIso: act?.muralActedAtIso || '',
      muralActedByName: act?.muralActedByName || '',
      activityStatus,
      activityId,
      activityExists: Boolean(activityId) && liveActivityIds.has(activityId),
      activityActedAtIso: act?.activityActedAtIso || '',
      activityActedByName: act?.activityActedByName || '',
      isMuralProposalActive,
      isActivityProposalActive,
      hasAnyActiveProposal: isMuralProposalActive || isActivityProposalActive,
      customRecord: base.customRecord,
      employee: base.employee,
      seniorityYears: base.seniorityYears,
    };
  };

  // 1. Built-in Angolan & Corporate Ephemerides (with optional company overrides)
  for (const seed of BUILTIN_AO_EPHEMERIDES) {
    const ov = overrideByBuiltin.get(seed.builtinKey);
    const occurrenceDateIso = ov
      ? ov.recurrence === 'one_time' && ov.oneTimeYear > 0
        ? resolveClampedDateIso(ov.oneTimeYear, ov.month, ov.day)
        : resolveNextOccurrenceIso(
            (yr) => resolveClampedDateIso(yr, ov.month, ov.day),
            todayIso,
            calendarYear
          )
      : resolveNextOccurrenceIso(
          (yr) => resolveSeedOccurrenceForYear(seed, yr),
          todayIso,
          calendarYear
        );

    const recurrence: EvaluatedEphemeris['recurrence'] =
      seed.rule.type === 'easter_offset'
        ? 'easter_offset'
        : seed.rule.type === 'nth_weekday'
        ? 'nth_weekday'
        : 'annual';

    results.push(
      attachStatusAndTemplates({
        id: seed.builtinKey,
        builtinKey: seed.builtinKey,
        source: 'builtin',
        title: ov?.title || seed.title,
        description: ov?.description ?? seed.description,
        category: ov?.category || seed.category,
        recurrence,
        oneTimeYear: 0,
        occurrenceDateIso,
        active: ov ? ov.active : true,
        suggestMural: ov ? ov.suggestMural : seed.suggestMural,
        muralLeadDays: ov ? ov.muralLeadDays : seed.muralLeadDays,
        muralCategory: ov?.muralCategory || seed.muralCategory,
        muralTitleTemplate: ov?.muralTitleTemplate || seed.muralTitleTemplate,
        muralBodyTemplate: ov?.muralBodyTemplate || seed.muralBodyTemplate,
        suggestActivity: ov ? ov.suggestActivity : seed.suggestActivity,
        activityLeadDays: ov ? ov.activityLeadDays : seed.activityLeadDays,
        activityKind: ov?.activityKind || seed.activityKind,
        activityCategory: ov?.activityCategory || seed.activityCategory,
        activityTitleTemplate: ov?.activityTitleTemplate || seed.activityTitleTemplate,
        activityDescTemplate: ov?.activityDescTemplate || seed.activityDescTemplate,
        activityDefaultTime: ov?.activityDefaultTime || seed.activityDefaultTime,
        activityDefaultLocation: ov?.activityDefaultLocation || seed.activityDefaultLocation,
        customRecord: ov,
      })
    );
  }

  // 2. Company Custom Ephemerides
  for (const def of customDefs) {
    const occurrenceDateIso =
      def.recurrence === 'one_time' && def.oneTimeYear > 0
        ? resolveClampedDateIso(def.oneTimeYear, def.month, def.day)
        : resolveNextOccurrenceIso(
            (yr) => resolveClampedDateIso(yr, def.month, def.day),
            todayIso,
            calendarYear
          );

    if (calendarYear !== undefined && def.recurrence === 'one_time' && def.oneTimeYear !== calendarYear) {
      continue;
    }

    results.push(
      attachStatusAndTemplates({
        id: def.id,
        builtinKey: '',
        source: 'custom',
        title: def.title,
        description: def.description,
        category: def.category,
        recurrence: def.recurrence,
        oneTimeYear: def.oneTimeYear,
        occurrenceDateIso,
        active: def.active,
        suggestMural: def.suggestMural,
        muralLeadDays: def.muralLeadDays,
        muralCategory: def.muralCategory,
        muralTitleTemplate:
          def.muralTitleTemplate || `${def.title} · ${cleanCompany}`,
        muralBodyTemplate:
          def.muralBodyTemplate ||
          'Assinalamos em **{data}** a efeméride **{efemeride}** na **{empresa}**.',
        suggestActivity: def.suggestActivity,
        activityLeadDays: def.activityLeadDays,
        activityKind: def.activityKind,
        activityCategory: def.activityCategory,
        activityTitleTemplate: def.activityTitleTemplate || def.title,
        activityDescTemplate: def.activityDescTemplate || def.description,
        activityDefaultTime: def.activityDefaultTime || '10:00',
        activityDefaultLocation: def.activityDefaultLocation || 'Sede da Empresa',
        customRecord: def,
      })
    );
  }

  // 3. Company Founding Anniversary (Aniversário da Empresa — from Settings foundingDate)
  const foundingDt = parseIsoDateLocal(companyFoundingDate);
  if (foundingDt) {
    const fYear = foundingDt.getFullYear();
    const fMonth = foundingDt.getMonth() + 1;
    const fDay = foundingDt.getDate();
    const ov = overrideByBuiltin.get('empresa_aniversario');
    const occurrenceDateIso = ov
      ? ov.recurrence === 'one_time' && ov.oneTimeYear > 0
        ? resolveClampedDateIso(ov.oneTimeYear, ov.month, ov.day)
        : resolveNextOccurrenceIso(
            (yr) => resolveClampedDateIso(yr, ov.month, ov.day),
            todayIso,
            calendarYear
          )
      : resolveNextOccurrenceIso(
          (yr) => resolveClampedDateIso(yr, fMonth, fDay),
          todayIso,
          calendarYear
        );
    const occYear = Number(occurrenceDateIso.slice(0, 4));
    const years = occYear - fYear;
    if (years >= 1) {
      const yearsLabel = years === 1 ? '1 Ano' : `${years} Anos`;
      const baseTitle = ov?.title?.trim() || `Aniversário da ${cleanCompany}`;
      const resolvedTitle = /\(\d+\s+Ano/i.test(baseTitle)
        ? baseTitle
        : `${baseTitle} (${yearsLabel})`;
      results.push(
        attachStatusAndTemplates({
          id: 'empresa_aniversario',
          builtinKey: 'empresa_aniversario',
          source: 'company',
          title: resolvedTitle,
          description:
            ov?.description ??
            `Marco institucional da constituição da ${cleanCompany} (${formatDateLongPt(companyFoundingDate)}) — completa ${years} ${years === 1 ? 'ano' : 'anos'}. Gera sugestão de actividade comemorativa, publicação no Mural e envio automático de parabéns a todos os trabalhadores.`,
          category: ov?.category || 'corporativa',
          recurrence: 'annual',
          oneTimeYear: 0,
          occurrenceDateIso,
          active: ov ? ov.active : true,
          suggestMural: ov ? ov.suggestMural : true,
          muralLeadDays: ov ? ov.muralLeadDays : DEFAULT_MURAL_LEAD_DAYS,
          muralCategory: ov?.muralCategory || 'reconhecimento',
          muralTitleTemplate:
            ov?.muralTitleTemplate || `Parabéns pelos {anos} ${years === 1 ? 'Ano' : 'Anos'} da {empresa}!`,
          muralBodyTemplate:
            ov?.muralBodyTemplate ||
            'Hoje assinalamos com orgulho **{anos} ano(s)** da constituição da **{empresa}** (**{data}**)\n\nO nosso profundo reconhecimento a todos os colaboradores que constróem diariamente o sucesso, a qualidade e a história da nossa casa.',
          suggestActivity: ov ? ov.suggestActivity : true,
          activityLeadDays: ov ? ov.activityLeadDays : DEFAULT_ACTIVITY_LEAD_DAYS,
          activityKind: ov?.activityKind || 'extra_laboral',
          activityCategory: ov?.activityCategory || 'convivio',
          activityTitleTemplate:
            ov?.activityTitleTemplate || `Celebração do {anos}.º Aniversário da {empresa}`,
          activityDescTemplate:
            ov?.activityDescTemplate ||
            'Evento comemorativo do aniversário da {empresa} ({anos} anos de existência), com retrospectiva institucional, agradecimento à equipa e confraternização.',
          activityDefaultTime: ov?.activityDefaultTime || '16:00',
          activityDefaultLocation: ov?.activityDefaultLocation || 'Sede da Empresa',
          customRecord: ov,
          seniorityYears: years,
        })
      );
    }
  }

  // 4. Employee Admission Anniversaries (Reconhecimento & Antiguidade)
  if (includeSeniority) {
    for (const emp of employees) {
      if (emp.status === 'Cessado' || !emp.admissionDate) continue;
      const admDt = parseIsoDateLocal(emp.admissionDate);
      if (!admDt) continue;

      const admYear = admDt.getFullYear();
      const admMonth = admDt.getMonth() + 1;
      const admDay = admDt.getDate();

      const occurrenceDateIso = resolveNextOccurrenceIso(
        (yr) => resolveClampedDateIso(yr, admMonth, admDay),
        todayIso,
        calendarYear
      );
      const occYear = Number(occurrenceDateIso.slice(0, 4));
      const years = occYear - admYear;
      if (years < 1) continue;

      const isMajorMilestone = SENIORITY_MILESTONE_YEARS.has(years) && years >= 5;
      const title = `${years} ${years === 1 ? 'Ano' : 'Anos'} de Casa · ${emp.fullName}`;

      results.push(
        attachStatusAndTemplates({
          id: `seniority_${emp.id}`,
          builtinKey: '',
          source: 'seniority',
          title,
          description: `Aniversário de admissão de ${emp.fullName} (${emp.role || 'Colaborador'}${emp.department ? ` · ${emp.department}` : ''}) — completa ${years} ${years === 1 ? 'ano' : 'anos'} de serviço.`,
          category: 'reconhecimento',
          recurrence: 'seniority',
          oneTimeYear: 0,
          occurrenceDateIso,
          active: true,
          suggestMural: true,
          muralLeadDays: DEFAULT_MURAL_LEAD_DAYS,
          muralCategory: 'reconhecimento',
          muralTitleTemplate: `Parabéns pelos {anos} ${years === 1 ? 'Ano' : 'Anos'} de Dedicação, {colaborador}!`,
          muralBodyTemplate:
            'A **{empresa}** felicita e agradece a **{colaborador}** pelos **{anos} ano(s)** de trajectória, empenho e contributo exemplar na nossa equipa!',
          suggestActivity: isMajorMilestone,
          activityLeadDays: DEFAULT_ACTIVITY_LEAD_DAYS,
          activityKind: 'laboral',
          activityCategory: 'convivio',
          activityTitleTemplate: `Homenagem de Antiguidade ({anos} Anos) · {colaborador}`,
          activityDescTemplate:
            'Momento interno de reconhecimento e entrega de certificado/lembrança a {colaborador} pelos {anos} anos de dedicação à {empresa}.',
          activityDefaultTime: '15:30',
          activityDefaultLocation: 'Sala de Reuniões / Direcção',
          employee: emp,
          seniorityYears: years,
        })
      );
    }
  }

  return results.sort((a, b) => {
    if (a.hasAnyActiveProposal !== b.hasAnyActiveProposal) {
      return a.hasAnyActiveProposal ? -1 : 1;
    }
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    return a.title.localeCompare(b.title);
  });
}
