import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Printer,
  Search,
  X,
} from 'lucide-react';
import type { NavSection } from '../types';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';

export interface ManualChapter {
  id: string;
  number: string;
  title: string;
  group: 'Configuração Inicial' | 'Portal & Pessoas' | 'Conformidade & LGT' | 'Gestão & Suporte';
  menuPath: string;
  targetSection?: NavSection;
  summary: string;
  steps: string[];
  proTip: string;
}

export const LEXLABORA_MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: 'empresa',
    number: '01',
    title: 'Configuração da Empresa, Carimbo & Equipa',
    group: 'Configuração Inicial',
    menuPath: 'Definições · Empresa e Equipa',
    targetSection: 'definicoes',
    summary:
      'Define a identidade legal da organização usada automaticamente em todos os cabeçalhos de documentos oficiais, advertências, convocatórias, mapas de fecho de contas e no Portal do Trabalhador.',
    steps: [
      'Aceda ao menu Definições na barra lateral esquerda e mantenha o separador Empresa seleccionado.',
      'Preencha a denominação social, NIF, data de constituição da empresa (usada nas celebrações e envios automáticos de aniversário), morada completa, telefone, e-mail institucional e o representante legal.',
      'Carregue o logótipo da empresa, o carimbo institucional e a assinatura digitalizada (opcional) para emissão imediata em PDF/DOC.',
      'Clique em Guardar Alterações para sincronizar a identidade em todos os módulos e no Portal do Trabalhador.',
      'No separador Equipa & Instrutores, convide administradores (Nível 1 Superior ou Nível 2 Subordinado sem eliminação permanente de dados) ou instrutores com permissões específicas.',
    ],
    proTip:
      'Apenas o Proprietário e Administradores Superiores (Nível 1) podem eliminar registos definitivamente ou restaurar cópias de segurança; Administradores de Nível 2 operam em segurança total com submissão automática para aprovação superior.',
  },
  {
    id: 'trabalhadores',
    number: '02',
    title: 'Gestão de Trabalhadores (Cadastro & Importação)',
    group: 'Configuração Inicial',
    menuPath: 'Dados dos Trabalhadores',
    targetSection: 'base_dados',
    summary:
      'Centraliza a base de dados do efectivo laboral com número mecanográfico (MEC), categoria profissional, departamento, tipo de contrato, vencimento base e histórico completo.',
    steps: [
      'Abra o menu Dados dos Trabalhadores na barra lateral.',
      'Para cadastro individual, clique em Novo Trabalhador, preencha os dados pessoais, contratuais e salariais e guarde.',
      'Para grandes equipas, utilize Importar Excel / CSV, descarregue o modelo estruturado, preencha os dados e carregue o ficheiro de uma só vez.',
      'Use a barra de pesquisa e os filtros por departamento ou estado para localizar qualquer ficha rapidamente.',
      'A partir da ficha do trabalhador pode iniciar directamente uma advertência, processo disciplinar, documento oficial ou cálculo de fecho de contas.',
    ],
    proTip:
      'Mantenha o número mecanográfico (MEC) e o departamento sempre preenchidos: são utilizados no login do Portal do Trabalhador e na segmentação de comunicados.',
  },
  {
    id: 'acessos-portal',
    number: '03',
    title: 'Portal do Trabalhador & Geração de Acessos (/worker)',
    group: 'Portal & Pessoas',
    menuPath: 'Portal do Trabalhador · Dados & Acessos',
    targetSection: 'portal_trabalhador',
    summary:
      'Activa o espaço digital individual de cada colaborador (/worker), permitindo-lhe consultar documentos oficiais, comunicados, actividades, classificação de mérito e abrir solicitações.',
    steps: [
      'Abra o menu Portal do Trabalhador na barra lateral e seleccione Dados & Acessos no menu vertical interno.',
      'Localize os trabalhadores sem acesso activo e clique em Gerar Acesso (ou Redefinir Senha, caso já exista conta) para criar credenciais seguras.',
      'Envie o link personalizado de redefinição (?reset=1) por e-mail/mensagem ou imprima o Cartão Presencial em PDF — este exibe a senha provisória activa e o link directo para a página de redefinição.',
      'Ao aceder pelo link enviado ou ao entrar com a senha provisória do cartão presencial, o colaborador é encaminhado automaticamente para o ecrã obrigatório de Redefinição de Senha (Nova senha e Confirmar nova senha).',
      'Quando um colaborador precisar de alterar dados pessoais (telefone, morada ou contacto de emergência), valide ou rejeite o pedido neste mesmo separador.',
    ],
    proTip:
      'Os trabalhadores podem instalar o Portal (/worker) como aplicação PWA independente no telemóvel com ícone próprio e notificações nativas inteligentes sem repetições.',
  },
  {
    id: 'comunicacao-mural',
    number: '04',
    title: 'Mural, Vitrina, Efemérides & Actividades',
    group: 'Portal & Pessoas',
    menuPath: 'Portal do Trabalhador · Comunicação, Efemérides & Parabéns',
    targetSection: 'portal_trabalhador',
    summary:
      'Fortalece a comunicação interna com publicações no Mural, circulares na Vitrina, rastreio automático de Efemérides (com propostas de actividade 2 semanas antes), felicitações automáticas de aniversários e agenda visível por todos.',
    steps: [
      'Em Mural da Empresa, publique notícias, campanhas e documentos; em Vitrina & Comunicados, publique circulares formais para toda a empresa ou departamentos.',
      'No separador Efemérides, acompanhe datas comemorativas nacionais, setoriais e o aniversário da empresa: o sistema propõe publicações alusivas no Mural e a criação de actividades com 14 dias de antecedência.',
      'Toda actividade agendada através das Efemérides fica automaticamente visível para todos os colaboradores no menu Actividades do Portal do Trabalhador, com confirmação de presença (RSVP).',
      'No separador Parabéns Automáticos, configure o envio automático de felicitações quando um trabalhador completa mais um ano de idade ou antiguidade, bem como o e-mail geral no aniversário de constituição da empresa.',
      'Em Enviar & Histórico, remeta recibos, declarações ou peças oficiais directamente para a caixa privada de um trabalhador com comprovativo de leitura.',
    ],
    proTip:
      'Certifique-se de preencher a Data de Constituição da Empresa nas Definições para activar o rastreio automático do aniversário institucional em Efemérides e o disparo comemorativo aos colaboradores.',
  },
  {
    id: 'gamificacao',
    number: '05',
    title: 'Política e Processo de Gamificação, Estrelas & Mérito',
    group: 'Portal & Pessoas',
    menuPath: 'Portal do Trabalhador · Gamificação & Estrelas',
    targetSection: 'portal_trabalhador',
    summary:
      'Avalia objectivamente a conduta disciplinar (até 65 pontos) e o engajamento positivo no Portal (até 35 pontos), totalizando 0 a 100 pontos convertidos automaticamente em 1,0★ a 5,0★ — premiando o cumprimento exemplar e reflectindo com rigor qualquer sanção disciplinar.',
    steps: [
      'Aceda a Portal do Trabalhador → Gamificação & Estrelas para consultar a matriz completa de mérito, níveis e insígnias de todos os colaboradores.',
      'Estrutura de Pontuação (0–100 pts → 1,0★ a 5,0★ pela fórmula 1 + pontuação/100 × 4): Conduta Disciplinar parte de 65/65 (registo limpo) e Interacção no Portal soma até 35 pontos (activação do portal, reacções +2 até 6 pts e comentários +3 até 9 pts no Mural, presença em Actividades +4 até 8 pts, sugestões submetidas +3 e implementadas +3 até 8 pts, documentos pessoais validados +2,5 até 5 pts e confirmação de leitura de documentos recebidos +2 até 5 pts).',
      'Penalizações Disciplinares & Tecto de Integridade: Advertências deduzem Leve (-6), Moderada (-12) e Grave (-22); Processos Disciplinares em curso deduzem -16 (-22 se suspensão preventiva) e sancionados deduzem Admoestação Verbal (-12), Registada/Escrita (-20), Redução Salarial/Suspensão (-28) e Despedimento (-42). Registos cancelados, anulados, rascunhos ou arquivados sem sanção/absolvição nunca penalizam. Para impedir que cliques no portal mascarem infracções, o tecto de interacção reduz-se automaticamente (35 com ficha limpa; 24 leve; 20 moderada; 16 grave/processo activo; 10 despedimento/reincidência grave).',
      'Níveis (Tiers) & 7 Insígnias: Diamante · Exemplar (88–100 pts) e Ouro · Destaque (74–87 pts) exigem obrigatoriamente ficha disciplinar limpa; Prata (58–73 pts) fica bloqueado perante advertência grave ou processo activo; Bronze (40–57 pts); Em Acompanhamento (0–39 pts ou sanção grave/despedimento). Insígnias automáticas: Conduta Exemplar, Registo Disciplinar Limpo, Participação Activa, Presença Comprometida, Voz Construtiva, Documentação em Dia e Comunicação Diligente.',
      'Clique em Sincronizar Classificações sempre que desejar actualizar de imediato os perfis no Portal e configure em Config. Portal & Lexxina a visibilidade do ranking geral e o acesso da Lexxina à política de gamificação.',
    ],
    proTip:
      'O ranking corporativo respeita estritamente a privacidade laboral: exibe apenas classificações positivas e nunca expõe advertências ou processos disciplinares a outros colaboradores. A Assistente Lexxina (no ambiente da Empresa e do Trabalhador) conhece na íntegra esta política para responder a dúvidas.',
  },
  {
    id: 'solicitacoes-sugestoes',
    number: '06',
    title: 'Solicitações, Documentos Pessoais & Sugestões',
    group: 'Portal & Pessoas',
    menuPath: 'Portal do Trabalhador · Atendimento',
    targetSection: 'portal_trabalhador',
    summary:
      'Gere o atendimento diário de RH num fluxo estruturado e auditável, eliminando pedidos dispersos por mensagens informais ou papel.',
    steps: [
      'Em Solicitações, acompanhe pedidos de declarações, férias, justificações ou esclarecimentos enviados pelo trabalhador e responda com alteração de estado.',
      'Em Documentos Pessoais, valide ou rejeite ficheiros submetidos pelos colaboradores (BI, NIF, INSS, atestados médicos ou comprovativos).',
      'Em Sugestões & Reclamações, trate contributos, elogios ou reportes (incluindo em modo anónimo quando escolhido pelo colaborador) com registo de resposta institucional.',
    ],
    proTip:
      'Cada alteração de estado ou resposta enviada pelo RH gera automaticamente uma notificação directa no Portal do Trabalhador.',
  },
  {
    id: 'documentos-rh',
    number: '07',
    title: 'Documentos de RH & Signatários Oficiais',
    group: 'Conformidade & LGT',
    menuPath: 'Documentos de RH',
    targetSection: 'documentos',
    summary:
      'Gera, personaliza, exporta directamente em PDF ou DOC e arquiva documentação laboral diversa: declarações de serviço, contratos, mapas de férias, promoções, transferências, comunicados e autos.',
    steps: [
      'Aceda ao menu Documentos de RH e clique em Novo Documento.',
      'Seleccione o tipo de documento pretendido, o trabalhador destinatário e o signatário autorizado.',
      'Revise ou edite o texto técnico gerado automaticamente com os dados da empresa e do trabalhador e guarde o registo.',
      'Utilize os botões directos Exportar PDF e Exportar DOC disponíveis na barra da emissão, nos registos emitidos e na janela de pré-visualização, ou envie directamente por Gmail / Portal do Trabalhador.',
      'Caso o documento seja emitido por um Administrador de Nível 2, a exportação final e o envio ficam retidos até aprovação pelo Administrador Superior em Atribuições & Follow-Up → Aprovações Superiores.',
    ],
    proTip:
      'Todos os documentos aprovados e emitidos ficam indexados por trabalhador e data para consulta imediata e exportação em PDF/DOC em auditorias da Inspecção Geral do Trabalho (IGT).',
  },
  {
    id: 'advertencias',
    number: '08',
    title: 'Advertências Escritas & Assinatura Electrónica',
    group: 'Conformidade & LGT',
    menuPath: 'Advertências',
    targetSection: 'advertencias',
    summary:
      'Formaliza advertências escritas com enquadramento rigoroso na Lei Geral do Trabalho (LGT n.º 12/23), incluindo recolha de assinatura electrónica do trabalhador ou de duas testemunhas em caso de recusa.',
    steps: [
      'Abra Advertências e clique em Nova Advertência.',
      'Seleccione o trabalhador, a infracção enquadrada na LGT, a data dos factos e descreva objectivamente a ocorrência.',
      'Emita o documento oficial com numeração sequencial automática e exporte em PDF para arquivo físico ou digital.',
      'Envie o link de assinatura electrónica por e-mail ou disponibilize a peça na secção Contencioso do Portal do Trabalhador.',
      'Em caso de recusa de assinatura, registe os bilhetes electrónicos das testemunhas para garantir plena validade probatória.',
    ],
    proTip:
      'A reincidência disciplinar fica registada automaticamente na ficha do trabalhador e serve de histórico factual caso seja necessário instaurar processo disciplinar.',
  },
  {
    id: 'processos-disciplinares',
    number: '09',
    title: 'Processos Disciplinares & Diligências (LGT n.º 12/23)',
    group: 'Conformidade & LGT',
    menuPath: 'Processos Disciplinares',
    targetSection: 'processos',
    summary:
      'Conduz todas as fases obrigatórias do procedimento disciplinar laboral: Despacho de Abertura / Nota de Culpa, Convocatória, Entrevista, Acta, Relatório Final e Decisão Disciplinar.',
    steps: [
      'No menu Processos Disciplinares, clique em Novo Processo e seleccione o trabalhador, a infracção e o instrutor responsável.',
      'Preencha os factos circunstanciados e gere a Nota de Culpa / Despacho de Abertura respeitando o prazo legal.',
      'Emita a Convocatória para Entrevista com assinatura electrónica e registe a realização da entrevista e a respectiva Acta.',
      'Utilize o separador de Acompanhamento (Follow-up) para documentar diligências, provas e prazos intermédios.',
      'Conclua com o Relatório Final de Instrução e a Comunicação de Decisão Disciplinar, garantindo a notificação formal dentro do prazo legal.',
    ],
    proTip:
      'O Lexylabora calcula automaticamente os prazos legais críticos em cada etapa para prevenir a caducidade do procedimento disciplinar.',
  },
  {
    id: 'prazos-compliance',
    number: '10',
    title: 'Controlo de Prazos & Aprovações Superiores',
    group: 'Conformidade & LGT',
    menuPath: 'Atribuições & Follow-Up · Aprovações Superiores',
    targetSection: 'atribuicoes',
    summary:
      'Monitoriza centralmente os prazos legais da LGT e concentra no novo separador Aprovações Superiores a validação hierárquica de dados sensíveis e documentos emitidos por Administradores de Nível 2.',
    steps: [
      'Abra Atribuições & Follow-Up para visualizar os alertas disciplinares classificados por urgência (crítico, atenção e preventivo).',
      'Seleccione o separador Aprovações Superiores para rever alterações sensíveis de trabalhadores e emissões de documentos, advertências, processos ou fechos de contas submetidos por Administradores de Nível 2.',
      'Aprove ou rejeite (com nota justificativa obrigatória) cada pedido: só após aprovação do Superior Hierárquico o documento é libertado para exportação PDF/DOC, assinatura ou envio.',
      'Active as notificações nativas do navegador/PWA quando convidado no arranque para receber lembretes eficazes e não repetitivos de prazos críticos.',
    ],
    proTip:
      'Consulte diariamente o separador Aprovações Superiores para não reter documentos urgentes emitidos por administradores operacionais de Nível 2.',
  },
  {
    id: 'fecho-contas',
    number: '11',
    title: 'Fecho de Contas & Cessação Contratual',
    group: 'Conformidade & LGT',
    menuPath: 'Fecho de Contas',
    targetSection: 'fecho_contas',
    summary:
      'Calcula com precisão os direitos remuneratórios e indemnizatórios na cessação do contrato de trabalho conforme a LGT n.º 12/23, gerando o mapa discriminado pronto para assinatura.',
    steps: [
      'Aceda a Fecho de Contas e seleccione o trabalhador e o motivo legal da cessação (rescisão por acordo, despedimento, caducidade, demissão, entre outros).',
      'Indique a data de cessação, dias de férias vencidos/não gozados, subsídios proporcionais e eventuais descontos ou acertos.',
      'Verifique a memória de cálculo detalhada (salário proporcional, férias, subsídio de férias, subsídio de Natal e indemnização aplicável).',
      'Guarde o cálculo no histórico da empresa e exporte o Mapa Oficial de Fecho de Contas em PDF.',
    ],
    proTip:
      'Pode simular cenários de cessação antes de guardar o registo definitivo para apoiar decisões de gestão e acordos revogatórios.',
  },
  {
    id: 'lexina-relatorios',
    number: '12',
    title: 'Relatórios, Legislação & Assistente Lexxina',
    group: 'Gestão & Suporte',
    menuPath: 'Relatórios · Biblioteca Legal · Assistente Lexxina',
    targetSection: 'relatorios',
    summary:
      'Oferece indicadores executivos de RH, biblioteca personalizada de diplomas e regulamentos internos, além da assistente especializada Lexxina para apoiar dúvidas laborais e redacção técnica.',
    steps: [
      'Em Relatórios, analise estatísticas de efectivo, advertências, processos e fechos de contas e exporte os dados para reuniões de direcção.',
      'Em Definições → Legislação, carregue o regulamento interno da empresa, acordos colectivos ou diplomas em PDF/texto para consulta rápida.',
      'Abra o botão da Assistente Lexxina no canto inferior direito sempre que precisar de esclarecer procedimentos da LGT, rever prazos ou estruturar comunicações.',
    ],
    proTip:
      'Quanto mais actualizado estiver o regulamento interno na Biblioteca de Legislação, mais contextualizado será o enquadramento dos seus procedimentos.',
  },
  {
    id: 'suporte-seguranca',
    number: '13',
    title: 'Apoio Técnico, Segurança 2FA, Sessão & PWA',
    group: 'Gestão & Suporte',
    menuPath: 'Apoio Técnico · Barra Superior · Definições',
    targetSection: 'definicoes',
    summary:
      'Unifica o canal de Apoio Técnico abaixo das Definições, organiza o cartão da conta na barra lateral de forma retráctil (recolhido por padrão), oferece segunda opção rápida de Terminar Sessão no topo direito e permite instalar a aplicação PWA.',
    steps: [
      'Para contactar a equipa da plataforma, utilize o botão único Apoio Técnico posicionado na barra de menu imediatamente abaixo de Definições (sem duplicações).',
      'Em Portal do Trabalhador → Apoio Técnico, responda aos tickets dos colaboradores (Nível 1) e, quando necessário, escale ao Fornecedor (Nível 2).',
      'Para terminar a sessão rapidamente em qualquer ambiente (Empresa, Trabalhador ou Consola Admin), clique directamente no seu nome no canto superior direito e seleccione Terminar Sessão — ou expanda o cartão retráctil no fundo da barra lateral.',
      'Em Definições → Segurança e Aparência, active a verificação em dois factores (2FA) por e-mail e utilize Instalar Aplicação para trabalhar em modo PWA com alertas nativos.',
    ],
    proTip:
      'O cartão de conta no fundo da barra lateral mantém-se recolhido por padrão para maximizar o espaço útil dos menus em ecrãs portáteis e móveis.',
  },
  {
    id: 'governanca-backups',
    number: '14',
    title: 'Níveis de Admin, Bloqueio de Eliminação & Backups (6h)',
    group: 'Gestão & Suporte',
    menuPath: 'Definições · Backups Automáticos & Equipa',
    targetSection: 'definicoes',
    summary:
      'Protege os dados críticos da organização impedindo eliminações permanentes por administradores subordinados e executando cópias de segurança automáticas de 6 em 6 horas.',
    steps: [
      'Em Definições → Equipa & Instrutores, distinga claramente Administradores Superiores (Nível 1) de Administradores de Nível 2: apenas o Proprietário e Nível 1 podem apagar permanentemente fichas ou registos oficiais.',
      'Qualquer documento ou alteração sensível executada por um Administrador de Nível 2 fica automaticamente salvaguardada e enviada para aprovação prévia do Superior Hierárquico.',
      'O sistema realiza automaticamente cópias de segurança integrais de 6 em 6 horas (com recuperação imediata caso o navegador tenha estado fechado) em Definições → Cópias de Segurança & Restauro.',
      'Pode executar um backup manual a qualquer instante, descarregar o ficheiro JSON de salvaguarda ou (apenas Superior Hierárquico) restaurar pontos anteriores com segurança.',
    ],
    proTip:
      'Descarregue periodicamente uma cópia de segurança JSON mensal para arquivo externo da direcção, complementando o ciclo automático de 6 em 6 horas.',
  },
];

interface LexLaboraManualPageProps {
  /** When rendered inside the authenticated app, provides close & direct navigation callbacks. */
  onClose?: () => void;
  onNavigateSection?: (section: NavSection) => void;
  standalone?: boolean;
}

export const LexLaboraManualPage: React.FC<LexLaboraManualPageProps> = ({
  onClose,
  onNavigateSection,
  standalone = false,
}) => {
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('Todos');

  const groups = useMemo(
    () => [
      'Todos',
      'Configuração Inicial',
      'Portal & Pessoas',
      'Conformidade & LGT',
      'Gestão & Suporte',
    ],
    []
  );

  const filteredChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LEXLABORA_MANUAL_CHAPTERS.filter((ch) => {
      if (selectedGroup !== 'Todos' && ch.group !== selectedGroup) return false;
      if (!q) return true;
      return (
        ch.number.includes(q) ||
        ch.title.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.menuPath.toLowerCase().includes(q) ||
        ch.steps.some((s) => s.toLowerCase().includes(q)) ||
        ch.proTip.toLowerCase().includes(q)
      );
    });
  }, [search, selectedGroup]);

  const scrollToChapter = (id: string) => {
    const el = document.getElementById(`manual-ch-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg overflow-hidden bg-slate-900 p-1 flex items-center justify-center shrink-0">
              <img
                src={LEXLABORA_LOGO_URL}
                alt="Lexylabora"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate">
              Manual Lexylabora
            </span>
          </div>

          {/* Zone 2: Quick Group Links (desktop) */}
          <nav
            aria-label="Secções do Manual"
            className="hidden lg:flex items-center gap-6 text-xs font-medium text-slate-600"
          >
            {groups.slice(1).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGroup(selectedGroup === g ? 'Todos' : g)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                  selectedGroup === g
                    ? 'text-slate-950 font-semibold border-b-2 border-blue-900'
                    : 'hover:text-slate-950'
                }`}
              >
                {g}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary Action */}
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
                className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Voltar à Aplicação</span>
                <span className="sm:hidden">Voltar</span>
              </button>
            ) : (
              <a
                href="/"
                className="inline-flex items-center gap-1.5 h-9 px-3 sm:px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Abrir Aplicação</span>
                <span className="sm:hidden">Abrir App</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Editorial Hero + Search */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Documentação Oficial de Utilização · {LEXLABORA_MANUAL_CHAPTERS.length} Módulos · Lei Geral do Trabalho n.º 12/23
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              Manual Completo do Lexylabora
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              Guia de referência estruturado com o índice integral das funcionalidades da plataforma
              e o procedimento passo a passo para operar cada módulo com segurança e conformidade laboral.
            </p>
          </div>

          {/* Search & Mobile Filter */}
          <div className="no-print mt-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-3xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar funcionalidade, passo ou palavra-chave (ex.: advertência, férias, portal, 2FA)..."
                className="w-full h-10 pl-10 pr-9 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-blue-900"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpar pesquisa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto lg:hidden">
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSelectedGroup(g)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    selectedGroup === g
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Main Split Layout: Sticky Index (Left) + Detailed Chapters (Right) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sticky Table of Contents */}
        <aside className="no-print lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-900" />
              Índice de Funcionalidades
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {filteredChapters.length}/{LEXLABORA_MANUAL_CHAPTERS.length}
            </span>
          </div>

          <ol className="space-y-1 max-h-[65vh] overflow-y-auto pr-1">
            {filteredChapters.map((ch) => (
              <li key={ch.id}>
                <button
                  type="button"
                  onClick={() => scrollToChapter(ch.id)}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors flex items-baseline gap-2.5"
                >
                  <span className="font-mono text-[11px] font-semibold text-blue-900 tabular-nums shrink-0">
                    {ch.number}.
                  </span>
                  <span className="leading-snug">{ch.title}</span>
                </button>
              </li>
            ))}
          </ol>

          {selectedGroup !== 'Todos' && (
            <button
              type="button"
              onClick={() => setSelectedGroup('Todos')}
              className="mt-3 w-full py-2 text-xs font-medium text-blue-900 hover:underline text-center border-t border-slate-100"
            >
              Mostrar todos os {LEXLABORA_MANUAL_CHAPTERS.length} capítulos
            </button>
          )}
        </aside>

        {/* Detailed Step-by-Step Chapters */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-6">
          {filteredChapters.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900">
                Nenhuma funcionalidade encontrada para «{search}»
              </p>
              <p className="text-xs text-slate-500">
                Experimente pesquisar por palavras como empresa, trabalhador, portal, advertência, processo ou fecho.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedGroup('Todos');
                }}
                className="inline-flex items-center h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Repor Índice Completo
              </button>
            </div>
          ) : (
            filteredChapters.map((ch) => (
              <article
                key={ch.id}
                id={`manual-ch-${ch.id}`}
                className="scroll-mt-24 bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-blue-900 tabular-nums">
                        Capítulo {ch.number}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ch.group}</span>
                      <span aria-hidden="true">·</span>
                      <span>Caminho: {ch.menuPath}</span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950">
                      {ch.number}. {ch.title}
                    </h2>
                  </div>

                  {onNavigateSection && ch.targetSection && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateSection(ch.targetSection!);
                        onClose?.();
                      }}
                      className="no-print inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start"
                    >
                      Abrir Módulo
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{ch.summary}</p>

                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Procedimento Passo a Passo
                  </h3>
                  <ol className="space-y-2.5">
                    {ch.steps.map((stepText, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 text-sm text-slate-700 leading-relaxed"
                      >
                        <span className="font-mono text-xs font-bold text-slate-500 tabular-nums mt-0.5 w-5 shrink-0">
                          {idx + 1}.
                        </span>
                        <span>{stepText}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="pt-4 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-900">Boa prática profissional: </span>
                  {ch.proTip}
                </div>
              </article>
            ))
          )}
        </div>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-slate-200 bg-white px-4 sm:px-8 py-5 text-center text-xs text-slate-500">
        <p className="font-medium text-slate-700">
          Manual Oficial Lexylabora · Multimetas, Lda · 2026
        </p>
        {standalone && (
          <p className="mt-1">
            <a href="/" className="text-blue-900 font-medium hover:underline">
              Aceder à Plataforma Lexylabora
            </a>
          </p>
        )}
      </footer>
    </div>
  );
};
