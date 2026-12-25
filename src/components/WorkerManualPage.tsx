import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Printer,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PWA_ENV_CONFIG } from '../utils/pwaIsolation';

export type WorkerManualTargetTab =
  | 'mural'
  | 'vitrina'
  | 'contencioso'
  | 'gamificacao'
  | 'actividades'
  | 'solicitacoes'
  | 'sugestoes'
  | 'suporte'
  | 'documentos'
  | 'definicoes';

export interface WorkerManualChapter {
  id: string;
  number: string;
  title: string;
  group: 'Primeiros Passos' | 'Comunicação & Mérito' | 'Documentos & Atendimento';
  menuPath: string;
  targetTab?: WorkerManualTargetTab;
  summary: string;
  steps: string[];
  workerTip: string;
}

export const WORKER_MANUAL_CHAPTERS: WorkerManualChapter[] = [
  {
    id: 'primeiro-acesso',
    number: '01',
    title: 'Primeiro Acesso, N.º MEC & Redefinição de Senha',
    group: 'Primeiros Passos',
    menuPath: 'Portal /worker · Redefinição & Canto Superior Direito',
    targetTab: 'definicoes',
    summary:
      'Explica como iniciar sessão no Portal do Trabalhador com o seu N.º MEC, utilizar a senha provisória do Cartão Presencial PDF ou o link de redefinição para criar de imediato a sua senha pessoal.',
    steps: [
      'Aceda ao link directo enviado pelos Recursos Humanos (?reset=1) ou introduza no endereço do Portal (/worker) o seu N.º MEC e a senha provisória impressa no Cartão Presencial PDF.',
      'Ao aceder através de um pedido de redefinição de acesso ou com senha provisória, o sistema encaminha-o directamente para a página obrigatória de Redefinição de Senha (Nova senha e Confirmar nova senha).',
      'Defina uma senha pessoal confidencial e segura e confirme para entrar na sua área privada.',
      'Quando terminar a sessão em equipamentos partilhados, clique directamente no seu nome no canto superior direito ou expanda o cartão do seu perfil na barra lateral para seleccionar Terminar Sessão.',
    ],
    workerTip:
      'Se precisar de repor o acesso mais tarde, solicite aos Recursos Humanos uma nova senha provisória ou novo link de redefinição directa.',
  },
  {
    id: 'perfil-dados',
    number: '02',
    title: 'Actualização de Perfil & Dados Pessoais',
    group: 'Primeiros Passos',
    menuPath: 'Definições & Perfil · Dados Pessoais',
    targetTab: 'definicoes',
    summary:
      'Permite rever e solicitar a actualização dos seus contactos pessoais (telefone, e-mail, morada, estado civil e contacto de emergência) com validação formal pelos Recursos Humanos.',
    steps: [
      'Abra o menu Definições & Perfil na barra lateral.',
      'Verifique o seu telefone, e-mail, morada, estado civil e contacto de emergência actualmente registados.',
      'Altere os campos que necessitem de correcção e adicione uma breve observação se pretender justificar a mudança.',
      'Clique em Submeter Pedido de Actualização. Os Recursos Humanos irão validar os novos dados e a sua ficha ficará actualizada automaticamente.',
    ],
    workerTip:
      'Manter o contacto de emergência e o telefone actualizados garante uma comunicação rápida em situações urgentes e no envio de comprovativos.',
  },
  {
    id: 'mural',
    number: '03',
    title: 'Mural da Empresa: Notícias, Reacções & Comentários',
    group: 'Comunicação & Mérito',
    menuPath: 'Mural da Empresa',
    targetTab: 'mural',
    summary:
      'É o espaço social interno da sua organização onde pode acompanhar novidades, campanhas, conquistas da equipa, reagir às publicações e deixar comentários construtivos.',
    steps: [
      'Seleccione Mural da Empresa no menu principal para ver as publicações mais recentes da organização.',
      'Consulte textos, fotografias, documentos PDF ou ligações partilhadas pela equipa de comunicação interna e RH.',
      'Utilize os botões de reacção disponíveis para interagir com cada publicação.',
      'Quando os comentários estiverem activos, escreva a sua participação de forma profissional e clique em Enviar.',
    ],
    workerTip:
      'A participação positiva e regular no Mural contribui para o seu engajamento corporativo na classificação de Estrelas & Mérito.',
  },
  {
    id: 'vitrina',
    number: '04',
    title: 'Vitrina & Comunicados Oficiais',
    group: 'Comunicação & Mérito',
    menuPath: 'Vitrina & Comunicados',
    targetTab: 'vitrina',
    summary:
      'Reúne todas as circulares oficiais, avisos da direcção, políticas internas e informações importantes endereçadas à sua equipa ou a toda a empresa.',
    steps: [
      'Aceda a Vitrina & Comunicados para consultar os avisos publicados por ordem de prioridade e data.',
      'Os comunicados fixados (destacados no topo) contêm informações prioritárias que deve ler com atenção.',
      'Use a barra de pesquisa ou os filtros de categoria para localizar rapidamente uma circular antiga.',
      'Abra os anexos em PDF sempre que o comunicado incluir normas, horários ou regulamentos internos.',
    ],
    workerTip:
      'Consulte regularmente a Vitrina no início da semana para nunca perder prazos internos, feriados ou actualizações de procedimentos.',
  },
  {
    id: 'actividades',
    number: '05',
    title: 'Agenda de Actividades & Confirmação de Presença (RSVP)',
    group: 'Comunicação & Mérito',
    menuPath: 'Actividades',
    targetTab: 'actividades',
    summary:
      'Apresenta todas as formações, reuniões gerais, celebrações de efemérides da empresa e eventos internos agendados, permitindo consultar rapidamente os próximos eventos e confirmar presença com um clique.',
    steps: [
      'Abra o menu Actividades para consultar o calendário e a lista rápida de Próximas Actividades agendadas (incluindo eventos criados a partir do painel de Efemérides da empresa).',
      'Clique sobre qualquer actividade futura para abrir os detalhes de data, horário, local e indicação de participação.',
      'Clique em Confirmar Presença (ou indique indisponibilidade justificada, caso aplicável) antes da data do evento.',
      'Acompanhe no histórico todas as actividades em que participou.',
    ],
    workerTip:
      'Todos os eventos corporativos e celebrações de efemérides ficam visíveis para toda a equipa na secção Actividades assim que agendados pelo RH.',
  },
  {
    id: 'estrelas-merito',
    number: '06',
    title: 'Política e Processo de Gamificação, Estrelas & Mérito',
    group: 'Comunicação & Mérito',
    menuPath: 'Estrelas & Mérito',
    targetTab: 'gamificacao',
    summary:
      'Explica de forma transparente como é calculada a sua avaliação de mérito (0 a 100 pontos, convertidos em 1,0★ a 5,0★), combinando conduta disciplinar exemplar (até 65 pontos) com a sua participação positiva no Portal do Trabalhador (até 35 pontos).',
    steps: [
      'Aceda a Estrelas & Mérito no menu lateral para consultar a sua pontuação global, estrelas actuais (fórmula: 1 + pontuação/100 × 4), nível de mérito e insígnias conquistadas.',
      'Pilar 1 — Conduta Disciplinar (até 65 pontos): começa em 65/65 com registo limpo. Advertências válidas (Leve -6, Moderada -12, Grave -22) ou processos disciplinares activos/sancionados reduzem a pontuação e aplicam um tecto ao bónus de interacção. Processos arquivados sem sanção, absolvições ou registos anulados nunca penalizam.',
      'Pilar 2 — Participação Positiva no Portal (até 35 pontos): acumula pontos ao activar o portal, reagir (+2 pts, máx. 6) e comentar (+3 pts, máx. 9) no Mural, confirmar presença em Actividades (+4 pts, máx. 8), enviar sugestões construtivas (+3 pts + 3 pts se implementada, máx. 8), validar documentos pessoais (+2,5 pts, máx. 5) e confirmar atempadamente a leitura de documentos enviados pelo RH (+2 pts, máx. 5).',
      'Níveis de Mérito & Insígnias: Diamante · Exemplar (88–100 pts) e Ouro · Destaque (74–87 pts) requerem registo disciplinar limpo; Prata · Bom Comportamento (58–73 pts); Bronze · Regular (40–57 pts); Em Acompanhamento (0–39 pts). Pode conquistar 7 insígnias: Conduta Exemplar, Registo Disciplinar Limpo, Participação Activa, Presença Comprometida, Voz Construtiva, Documentação em Dia e Comunicação Diligente.',
      'Privacidade & Apoio da Lexxina: quando o ranking corporativo está activo, mostra apenas classificações positivas sem nunca expor dados disciplinares privados. Pode também perguntar à assistente Lexxina a qualquer momento como melhorar a sua classificação.',
    ],
    workerTip:
      'Manter a ficha disciplinar limpa, confirmar rapidamente os documentos recebidos e participar nas actividades e no Mural é o caminho mais directo para alcançar Ouro ou Diamante (até 5,0★).',
  },
  {
    id: 'documentos',
    number: '07',
    title: 'Documentos Recebidos & Documentos Pessoais',
    group: 'Documentos & Atendimento',
    menuPath: 'Documentos & Recebidos',
    targetTab: 'documentos',
    summary:
      'Centraliza todos os documentos enviados pelos Recursos Humanos para si (recibos, declarações, contratos, guias de férias) e permite carregar os seus próprios documentos pessoais.',
    steps: [
      'Em Documentos & Recebidos, consulte os ficheiros disponibilizados pelos Recursos Humanos e clique em Abrir / Descarregar para os visualizar ou guardar.',
      'Sempre que um documento solicitar confirmação de leitura/recepção, clique no botão Confirmar Recepção após lê-lo.',
      'Para enviar documentos seus ao RH (BI, cartão de contribuinte/NIF, INSS, atestado médico ou comprovativos), clique em Enviar Documento Pessoal.',
      'Escolha a categoria correcta, anexe o ficheiro (PDF ou imagem nítida) e acompanhe o estado de validação pelo RH.',
    ],
    workerTip:
      'Quando existirem notificações ou peças formais de natureza disciplinar, consulte-as no separador Contencioso dedicado para revisão e assinatura segura.',
  },
  {
    id: 'solicitacoes',
    number: '08',
    title: 'Solicitações ao RH & Acompanhamento em Tempo Real',
    group: 'Documentos & Atendimento',
    menuPath: 'Solicitações',
    targetTab: 'solicitacoes',
    summary:
      'Permite fazer pedidos formais aos Recursos Humanos — declarações de trabalho, férias, recibos, esclarecimentos ou justificações — sem necessidade de deslocações desnecessárias.',
    steps: [
      'Abra Solicitações no menu lateral e clique em Nova Solicitação.',
      'Seleccione o tipo de pedido (Declaração de Trabalho, Guia de Férias, Recibo de Vencimento, Justificação de Falta, entre outros).',
      'Indique o assunto, o período pretendido (se aplicável) e descreva claramente o que necessita.',
      'Submeta o pedido e acompanhe a evolução do estado em tempo real: Pendente, Em Tratamento ou Concluído, incluindo a resposta oficial do RH.',
    ],
    workerTip:
      'Quanto mais objectiva for a descrição e as datas indicadas na solicitação, mais célere será o atendimento pela equipa de Recursos Humanos.',
  },
  {
    id: 'sugestoes-contencioso',
    number: '09',
    title: 'Sugestões, Reclamações & Contencioso',
    group: 'Documentos & Atendimento',
    menuPath: 'Sugestões & Reclamações · Contencioso',
    targetTab: 'sugestoes',
    summary:
      'Disponibiliza um canal seguro para apresentar ideias de melhoria, elogios ou reclamações (inclusive em modo anónimo) e um espaço reservado para peças formais de contencioso.',
    steps: [
      'Em Sugestões & Reclamações, clique em Novo Registo, escolha o tipo de contributo e redija a sua mensagem.',
      'Se desejar confidencialidade total perante a gestão, active a opção Enviar de forma anónima antes de submeter.',
      'Acompanhe a resposta institucional deixada pelos Recursos Humanos directamente no histórico.',
      'Caso receba alguma comunicação disciplinar formal, consulte o separador Contencioso para ler a peça na íntegra e confirmar recepção ou assinar electronicamente.',
    ],
    workerTip:
      'Sugestões construtivas ajudam a melhorar o ambiente de trabalho e permitem à empresa actuar preventivamente sobre necessidades da equipa.',
  },
  {
    id: 'suporte-pwa',
    number: '10',
    title: 'Apoio Técnico, Notificações & Aplicação no Telemóvel (PWA)',
    group: 'Documentos & Atendimento',
    menuPath: 'Apoio Técnico · Notificações · Instalar App',
    targetTab: 'suporte',
    summary:
      'Explica como abrir um pedido de Apoio Técnico abaixo de Definições & Perfil quando encontrar alguma dificuldade, activar notificações nativas sem repetições e instalar o Portal como aplicação no telemóvel.',
    steps: [
      'Se encontrar algum erro técnico, dificuldade com documentos ou dúvidas de utilização, abra o menu Apoio Técnico (posicionado imediatamente abaixo de Definições & Perfil) e clique em Novo Pedido.',
      'Escolha a categoria, descreva o que aconteceu e acompanhe a conversa em tempo real com os Recursos Humanos (que podem escalar o pedido à equipa técnica da plataforma se necessário).',
      'Aceite o convite de Notificações Nativas ao aceder (ou utilize o ícone do sino no topo) para receber alertas únicos e eficazes de novos documentos, actividades e respostas.',
      'Clique em Instalar LexxWorker (no cartão retráctil da barra lateral ou no topo) para adicionar o Portal do Trabalhador ao ecrã inicial do seu telemóvel ou computador.',
    ],
    workerTip:
      'O Portal do Trabalhador funciona como uma aplicação própria (LexxWorker) com ícone verde exclusivo — e o seu cartão de perfil na barra lateral permanece recolhido por padrão para deixar os menus sempre visíveis.',
  },
];

interface WorkerManualPageProps {
  /** Company name & logo when opened from inside an authenticated worker session */
  companyName?: string;
  companyLogoUrl?: string;
  /** When rendered inside WorkerPortalView, provides close & direct tab navigation */
  onClose?: () => void;
  onNavigateTab?: (tab: WorkerManualTargetTab) => void;
  standalone?: boolean;
}

export const WorkerManualPage: React.FC<WorkerManualPageProps> = ({
  companyName,
  companyLogoUrl,
  onClose,
  onNavigateTab,
  standalone = false,
}) => {
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('Todos');

  const groups = useMemo(
    () => ['Todos', 'Primeiros Passos', 'Comunicação & Mérito', 'Documentos & Atendimento'],
    []
  );

  const filteredChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WORKER_MANUAL_CHAPTERS.filter((ch) => {
      if (selectedGroup !== 'Todos' && ch.group !== selectedGroup) return false;
      if (!q) return true;
      return (
        ch.number.includes(q) ||
        ch.title.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.menuPath.toLowerCase().includes(q) ||
        ch.steps.some((s) => s.toLowerCase().includes(q)) ||
        ch.workerTip.toLowerCase().includes(q)
      );
    });
  }, [search, selectedGroup]);

  const scrollToChapter = (id: string) => {
    const el = document.getElementById(`worker-manual-ch-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar (strictly isolated to Worker Portal /worker) */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden bg-emerald-900 p-1 flex items-center justify-center shrink-0">
              <img
                src={companyLogoUrl || PWA_ENV_CONFIG.worker.icon192}
                alt={companyName || 'Portal do Trabalhador'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded"
              />
            </div>
            <div className="min-w-0">
              <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 block truncate">
                Manual do Trabalhador
              </span>
              {companyName && (
                <span className="text-[11px] text-slate-500 truncate block max-w-[160px] sm:max-w-[200px]">
                  {companyName}
                </span>
              )}
            </div>
          </div>

          {/* Zone 2: Quick Group Links (desktop) */}
          <nav
            aria-label="Secções do Manual do Trabalhador"
            className="hidden lg:flex items-center gap-6 text-xs font-medium text-slate-600"
          >
            {groups.slice(1).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGroup(selectedGroup === g ? 'Todos' : g)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                  selectedGroup === g
                    ? 'text-slate-950 font-semibold border-b-2 border-emerald-800'
                    : 'hover:text-slate-950'
                }`}
              >
                {g}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary Action (NEVER leaves /worker scope) */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-4 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Voltar ao Portal</span>
                <span className="sm:hidden">Voltar</span>
              </button>
            ) : (
              <a
                href="/worker/"
                className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-4 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Abrir Portal do Trabalhador</span>
                <span className="sm:hidden">Abrir Portal</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Hero + Search */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-emerald-800">
              Guia de Referência do Colaborador · Lexylabora (LexxWorker)
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              Tudo o que pode fazer no seu Portal do Trabalhador, passo a passo.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              Consulte o índice completo abaixo para aprender rapidamente a personalizar o seu
              perfil, acompanhar o Mural e a Vitrina, descarregar documentos, abrir solicitações,
              acompanhar as suas Estrelas de Mérito e contactar o Apoio Técnico.
            </p>
          </div>

          <div className="no-print mt-6 flex flex-col sm:flex-row sm:items-center gap-3 max-w-3xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar funcionalidade (ex.: senha, férias, recibos, estrelas, suporte)..."
                className="w-full h-11 pl-10 pr-4 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-800"
              />
            </div>
            <div className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
              {filteredChapters.length} de {WORKER_MANUAL_CHAPTERS.length} capítulos
            </div>
          </div>

          {/* Mobile / Tablet Group Selector */}
          <div className="no-print mt-4 flex lg:hidden items-center gap-2 overflow-x-auto pb-1">
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGroup(g)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                  selectedGroup === g
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content: Sticky Table of Contents + Chapters */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Index (Left) */}
          <aside className="no-print lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-800" />
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Índice do Portal
                </h2>
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {WORKER_MANUAL_CHAPTERS.length} temas
              </span>
            </div>

            <nav aria-label="Índice de capítulos do trabalhador" className="space-y-4">
              {groups.slice(1).map((groupName) => {
                const groupItems = WORKER_MANUAL_CHAPTERS.filter((c) => c.group === groupName);
                return (
                  <div key={groupName} className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {groupName}
                    </p>
                    <ul className="space-y-1">
                      {groupItems.map((ch) => (
                        <li key={ch.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedGroup !== 'Todos' && selectedGroup !== ch.group) {
                                setSelectedGroup('Todos');
                              }
                              window.setTimeout(() => scrollToChapter(ch.id), 30);
                            }}
                            className="w-full text-left flex items-baseline gap-2.5 px-2 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-emerald-50/70 hover:text-emerald-950 transition-colors"
                          >
                            <span className="font-mono text-[11px] font-semibold text-emerald-800 shrink-0 tabular-nums">
                              {ch.number}.
                            </span>
                            <span className="leading-snug">{ch.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-slate-200 flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Ambiente exclusivo do colaborador — os seus dados, documentos e pedidos são
                privados entre si e os Recursos Humanos.
              </span>
            </div>
          </aside>

          {/* Chapters List (Right) */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-6">
            {filteredChapters.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <p className="font-display text-base font-semibold text-slate-900">
                  Nenhum capítulo encontrado para &ldquo;{search}&rdquo;.
                </p>
                <p className="text-xs text-slate-500">
                  Experimente outro termo ou limpe a pesquisa para ver todos os tópicos do Portal.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedGroup('Todos');
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg"
                >
                  Mostrar Todos os Capítulos
                </button>
              </div>
            ) : (
              filteredChapters.map((ch) => (
                <article
                  key={ch.id}
                  id={`worker-manual-ch-${ch.id}`}
                  className="scroll-mt-24 bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-slate-500">
                        <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                          {ch.number}
                        </span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span>{ch.group}</span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span className="text-slate-700">{ch.menuPath}</span>
                      </p>
                      <h3 className="font-display text-xl font-bold tracking-tight text-slate-950">
                        {ch.title}
                      </h3>
                    </div>

                    {onNavigateTab && ch.targetTab && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateTab(ch.targetTab!);
                          onClose?.();
                        }}
                        className="no-print inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Abrir Secção
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{ch.summary}</p>

                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Como utilizar passo a passo
                    </h4>
                    <ol className="space-y-2.5">
                      {ch.steps.map((stepText, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 text-sm text-slate-800 leading-relaxed"
                        >
                          <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-800 font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {idx + 1}
                          </span>
                          <span>{stepText}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                    <strong className="font-semibold text-slate-900">Dica Útil: </strong>
                    {ch.workerTip}
                  </div>
                </article>
              ))
            )}

            {/* Closing Executive Note for Workers */}
            <section className="bg-emerald-950 text-emerald-50 rounded-xl p-6 sm:p-8 space-y-3">
              <p className="text-xs font-medium text-emerald-300">
                Portal do Trabalhador · Lexylabora (LexxWorker)
              </p>
              <h3 className="font-display text-xl font-bold text-white">
                O seu espaço digital de trabalho, sempre ao seu alcance.
              </h3>
              <p className="text-sm text-emerald-100/90 leading-relaxed max-w-2xl">
                Sempre que precisar de relembrar como submeter um documento, confirmar uma
                actividade ou abrir uma solicitação, consulte este Manual directamente no seu Portal.
                Para apoio directo, utilize o menu Apoio Técnico abaixo de Definições &amp; Perfil.
              </p>
              {standalone && (
                <div className="pt-2">
                  <a
                    href="/worker/"
                    className="inline-flex items-center gap-2 h-10 px-5 text-xs font-semibold text-emerald-950 bg-white hover:bg-emerald-50 rounded-lg transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Voltar ao Portal do Trabalhador
                  </a>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      <footer className="no-print border-t border-slate-200 bg-white px-4 sm:px-8 py-5 text-center text-xs text-slate-500">
        <p className="font-medium text-slate-700">
          Manual do Trabalhador · Lexylabora (LexxWorker)
        </p>
        <p className="mt-0.5">Ambiente isolado e exclusivo para colaboradores</p>
      </footer>
    </div>
  );
};
