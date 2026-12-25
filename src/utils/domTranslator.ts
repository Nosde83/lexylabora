import type { AppLanguage } from '../types';
import { toAngolaPreAO90 } from './ptAngolaOrthography';

/**
 * Reactive UI translation engine for Lexylabora across all 3 environments
 * (HR Admin, Worker Portal, SuperAdmin Backoffice).
 *
 * Baseline copy in components is predominantly Portuguese (pt-ao / pt).
 * Selecting pt-ao restores baseline / applies Angolan pre-AO90 rules.
 * Selecting pt converts Pre-AO90 silent consonants (c/p before c/ç/t) -> AO90.
 * Selecting en / fr / es translates UI text nodes and attributes (placeholder, title, aria-label)
 * while preserving proper nouns, emails, MEC numbers, user input values, and [data-no-translate].
 */

type TargetLang = 'en' | 'fr' | 'es';
type DictEntry = { en: string; fr: string; es: string };

const PHRASE_MAP: Record<string, DictEntry> = {
  // Core Actions & Buttons
  'Actualizar': { en: 'Refresh', fr: 'Actualiser', es: 'Actualizar' },
  'A actualizar...': { en: 'Refreshing...', fr: 'Actualisation...', es: 'Actualizando...' },
  'Actualizar página da aplicação': {
    en: 'Refresh application page',
    fr: "Actualiser la page de l'application",
    es: 'Actualizar página de la aplicación',
  },
  'Confirmar': { en: 'Confirm', fr: 'Confirmer', es: 'Confirmar' },
  'Cancelar': { en: 'Cancel', fr: 'Annuler', es: 'Cancelar' },
  'Guardar': { en: 'Save', fr: 'Enregistrer', es: 'Guardar' },
  'Guardar Alterações': {
    en: 'Save Changes',
    fr: 'Enregistrer les modifications',
    es: 'Guardar cambios',
  },
  'A guardar...': { en: 'Saving...', fr: 'Enregistrement...', es: 'Guardando...' },
  'Fechar': { en: 'Close', fr: 'Fermer', es: 'Cerrar' },
  'Editar': { en: 'Edit', fr: 'Modifier', es: 'Editar' },
  'Eliminar': { en: 'Delete', fr: 'Supprimer', es: 'Eliminar' },
  'Apagar': { en: 'Delete', fr: 'Supprimer', es: 'Borrar' },
  'Remover': { en: 'Remove', fr: 'Retirer', es: 'Quitar' },
  'Confirmar Eliminação': {
    en: 'Confirm Deletion',
    fr: 'Confirmer la suppression',
    es: 'Confirmar eliminación',
  },
  'Eliminar Permanentemente': {
    en: 'Delete Permanently',
    fr: 'Supprimer définitivement',
    es: 'Eliminar permanentemente',
  },
  'Limpar': { en: 'Clear', fr: 'Effacer', es: 'Limpiar' },
  'Limpar filtros': { en: 'Clear filters', fr: 'Effacer les filtres', es: 'Limpiar filtros' },
  'Detalhes': { en: 'Details', fr: 'Détails', es: 'Detalles' },
  'Abrir': { en: 'Open', fr: 'Ouvrir', es: 'Abrir' },
  'Enviar': { en: 'Send', fr: 'Envoyer', es: 'Enviar' },
  'Responder': { en: 'Reply', fr: 'Répondre', es: 'Responder' },
  'Aceitar': { en: 'Accept', fr: 'Accepter', es: 'Aceptar' },
  'Pedir reavaliação': {
    en: 'Request re-evaluation',
    fr: 'Demander une réévaluation',
    es: 'Solicitar reevaluación',
  },
  'Pedir Reavaliação': {
    en: 'Request Re-evaluation',
    fr: 'Demander une réévaluation',
    es: 'Solicitar reevaluación',
  },
  'Submeter Pedido de Reavaliação': {
    en: 'Submit Re-evaluation Request',
    fr: 'Soumettre la demande de réévaluation',
    es: 'Enviar solicitud de reevaluación',
  },
  'Registar Desobediência (LGT)': {
    en: 'Record Disobedience (LGT)',
    fr: 'Enregistrer désobéissance (LGT)',
    es: 'Registrar desobediencia (LGT)',
  },
  'Reavaliar': { en: 'Re-evaluate', fr: 'Réévaluer', es: 'Reevaluar' },
  'Aprovar': { en: 'Approve', fr: 'Approuver', es: 'Aprobar' },
  'Recusar': { en: 'Decline', fr: 'Refuser', es: 'Rechazar' },
  'Talvez': { en: 'Maybe', fr: 'Peut-être', es: 'Quizás' },
  'Não vou': { en: "Can't attend", fr: 'Absent', es: 'No asistiré' },
  'Não Poderei Ir': { en: "Won't be able to attend", fr: 'Je ne pourrai pas venir', es: 'No podré asistir' },
  'Confirmar Presença': {
    en: 'Confirm Attendance',
    fr: 'Confirmer la présence',
    es: 'Confirmar asistencia',
  },
  'Terminar Sessão': { en: 'Sign Out', fr: 'Se déconnecter', es: 'Cerrar sesión' },
  'Manual': { en: 'Manual', fr: 'Manuel', es: 'Manual' },
  'Guia Inicial': { en: 'Quick Guide', fr: 'Guide initial', es: 'Guía inicial' },
  'Hoje': { en: 'Today', fr: "Aujourd'hui", es: 'Hoy' },
  'Não': { en: 'No', fr: 'Non', es: 'No' },
  'Sim': { en: 'Yes', fr: 'Oui', es: 'Sí' },

  // Environments & Main Navigation
  'Portal do Trabalhador': {
    en: 'Worker Portal',
    fr: 'Portail du Travailleur',
    es: 'Portal del Trabajador',
  },
  'Backoffice Fornecedor': {
    en: 'Vendor Backoffice',
    fr: 'Back-office Fournisseur',
    es: 'Backoffice Proveedor',
  },
  'Painel Inicial': { en: 'Dashboard', fr: 'Tableau de bord', es: 'Panel inicial' },
  'Trabalhadores': { en: 'Employees', fr: 'Employés', es: 'Trabajadores' },
  'Advertências': { en: 'Warnings', fr: 'Avertissements', es: 'Advertencias' },
  'Processos Disciplinares': {
    en: 'Disciplinary Proceedings',
    fr: 'Procédures disciplinaires',
    es: 'Procesos disciplinarios',
  },
  'Fecho de Contas': {
    en: 'Final Settlements',
    fr: 'Soldes de tout compte',
    es: 'Liquidaciones finales',
  },
  'Atribuições & Follow-up': {
    en: 'Assignments & Follow-up',
    fr: 'Attributions & Suivi',
    es: 'Asignaciones y Seguimiento',
  },
  'Relatórios': { en: 'Reports', fr: 'Rapports', es: 'Informes' },
  'Definições': { en: 'Settings', fr: 'Paramètres', es: 'Configuración' },
  'Apoio Técnico': {
    en: 'Technical Support',
    fr: 'Support technique',
    es: 'Soporte técnico',
  },
  'Mural da Empresa': {
    en: 'Company Wall',
    fr: "Mur de l'entreprise",
    es: 'Muro de la empresa',
  },
  'Minhas Tarefas': { en: 'My Tasks', fr: 'Mes tâches', es: 'Mis tareas' },
  'Minha Equipa': { en: 'My Team', fr: 'Mon équipe', es: 'Mi equipo' },
  'Contencioso': { en: 'Disciplinary & Legal', fr: 'Contentieux', es: 'Contencioso' },
  'Gamificação': { en: 'Gamification', fr: 'Gamification', es: 'Gamificación' },
  'Vitrina & Docs': { en: 'Showcase & Docs', fr: 'Vitrine & Docs', es: 'Vitrina y Docs' },
  'Solicitações': { en: 'Requests', fr: 'Demandes', es: 'Solicitudes' },
  'Docs Pessoais': { en: 'Personal Docs', fr: 'Docs personnels', es: 'Docs personales' },
  'Actividades': { en: 'Activities', fr: 'Activités', es: 'Actividades' },
  'Sugestões': { en: 'Suggestions', fr: 'Suggestions', es: 'Sugerencias' },
  'Definições & Segurança': {
    en: 'Settings & Security',
    fr: 'Paramètres & Sécurité',
    es: 'Configuración y Seguridad',
  },
  'Instalar LexxWorker': {
    en: 'Install LexxWorker',
    fr: 'Installer LexxWorker',
    es: 'Instalar LexxWorker',
  },
  'Instalar LexWorker': {
    en: 'Install LexxWorker',
    fr: 'Installer LexxWorker',
    es: 'Instalar LexxWorker',
  },

  // Mural & Calendar & Activities (Req 4)
  'Calendário': { en: 'Calendar', fr: 'Calendrier', es: 'Calendario' },
  'Calendário de Actividades': {
    en: 'Activities Calendar',
    fr: 'Calendrier des activités',
    es: 'Calendario de actividades',
  },
  'Actividades Agendadas': {
    en: 'Scheduled Activities',
    fr: 'Activités planifiées',
    es: 'Actividades programadas',
  },
  'Próximas Actividades': {
    en: 'Upcoming Activities',
    fr: 'Prochaines activités',
    es: 'Próximas actividades',
  },
  'Actividades da Empresa': {
    en: 'Company Activities',
    fr: "Activités de l'entreprise",
    es: 'Actividades de la empresa',
  },
  'Dia Seleccionado': {
    en: 'Selected Day',
    fr: 'Jour sélectionné',
    es: 'Día seleccionado',
  },
  'Ver todas agendadas': {
    en: 'View all scheduled',
    fr: 'Voir toutes les activités',
    es: 'Ver todas programadas',
  },
  'Ver todas': { en: 'View all', fr: 'Voir tout', es: 'Ver todas' },
  'Agendadas': { en: 'Scheduled', fr: 'Planifiées', es: 'Programadas' },
  'Dia': { en: 'Day', fr: 'Jour', es: 'Día' },
  'Obrigatória': { en: 'Mandatory', fr: 'Obligatoire', es: 'Obligatoria' },
  'Sem actividades neste dia': {
    en: 'No activities on this day',
    fr: 'Aucune activité ce jour',
    es: 'Sin actividades en este día',
  },
  'Sem actividades agendadas': {
    en: 'No scheduled activities',
    fr: 'Aucune activité planifiée',
    es: 'Sin actividades programadas',
  },
  'Limpar Conversa': {
    en: 'Clear Conversation',
    fr: 'Effacer la conversation',
    es: 'Borrar conversación',
  },
  'Limpar Assinatura': {
    en: 'Clear Signature',
    fr: 'Effacer la signature',
    es: 'Borrar firma',
  },
  'Remover Logótipo': {
    en: 'Remove Logo',
    fr: 'Supprimer le logo',
    es: 'Eliminar logotipo',
  },
  'Remover Carimbo': {
    en: 'Remove Stamp',
    fr: 'Supprimer le cachet',
    es: 'Eliminar sello',
  },
  'Remover Signatário': {
    en: 'Remove Signatory',
    fr: 'Retirer le signataire',
    es: 'Quitar firmante',
  },
  'Remover Linha da Factura': {
    en: 'Remove Invoice Line',
    fr: 'Supprimer la ligne de facture',
    es: 'Eliminar línea de factura',
  },
  'Remover Crédito Adicional': {
    en: 'Remove Additional Credit',
    fr: 'Supprimer le crédit additionnel',
    es: 'Eliminar crédito adicional',
  },
  'Sem actividades agendadas para este dia': {
    en: 'No activities scheduled for this day',
    fr: 'Aucune activité planifiée pour ce jour',
    es: 'Sin actividades programadas para este día',
  },
  'Sem actividades agendadas de momento': {
    en: 'No scheduled activities at the moment',
    fr: 'Aucune activité planifiée pour le moment',
    es: 'Sin actividades programadas por el momento',
  },
  'Presença Confirmada': {
    en: 'Attendance Confirmed',
    fr: 'Présence confirmée',
    es: 'Asistencia confirmada',
  },
  'Presença Registada': {
    en: 'Attendance Recorded',
    fr: 'Présence enregistrée',
    es: 'Asistencia registrada',
  },
  'Ausência Registada': {
    en: 'Absence Recorded',
    fr: 'Absence enregistrée',
    es: 'Ausencia registrada',
  },
  'Talvez — Registado': {
    en: 'Maybe — Recorded',
    fr: 'Peut-être — Enregistré',
    es: 'Quizás — Registrado',
  },
  'Aguarda a sua resposta': {
    en: 'Awaiting your response',
    fr: 'En attente de votre réponse',
    es: 'Esperando su respuesta',
  },
  'Ver todas no menu Actividades': {
    en: 'View all in Activities menu',
    fr: 'Tout voir dans Activités',
    es: 'Ver todas en Actividades',
  },
  'Mostrar filtros': { en: 'Show filters', fr: 'Afficher les filtres', es: 'Mostrar filtros' },
  'Recolher filtros': { en: 'Hide filters', fr: 'Masquer les filtres', es: 'Ocultar filtros' },
  'Ainda sem publicações no Mural': {
    en: 'No posts on the Wall yet',
    fr: 'Aucune publication sur le Mur pour le moment',
    es: 'Aún no hay publicaciones en el Muro',
  },
  'Gosto': { en: 'Like', fr: "J'aime", es: 'Me gusta' },
  'Não Gosto': { en: 'Dislike', fr: "Je n'aime pas", es: 'No me gusta' },
  'Comentar': { en: 'Comment', fr: 'Commenter', es: 'Comentar' },
  'Destaque': { en: 'Pinned', fr: 'Épinglé', es: 'Destacado' },
  'Todas as categorias': { en: 'All categories', fr: 'Toutes les catégories', es: 'Todas las categorías' },
  'Todos os estados': { en: 'All statuses', fr: 'Tous les statuts', es: 'Todos los estados' },

  // Evaluation & Mandatory Response & LGT Disobedience (Req 2)
  'Avaliação Recebida:': {
    en: 'Evaluation Received:',
    fr: 'Évaluation reçue :',
    es: 'Evaluación recibida:',
  },
  'Resposta Obrigatória do Trabalhador': {
    en: 'Mandatory Worker Response',
    fr: 'Réponse obligatoire du travailleur',
    es: 'Respuesta obligatoria del trabajador',
  },
  'Resposta obrigatória (LGT vigente)': {
    en: 'Mandatory response (current Labour Law)',
    fr: 'Réponse obligatoire (Code du travail)',
    es: 'Respuesta obligatoria (LGT vigente)',
  },
  'Avaliação Aceite': {
    en: 'Evaluation Accepted',
    fr: 'Évaluation acceptée',
    es: 'Evaluación aceptada',
  },
  'Reavaliação Solicitada': {
    en: 'Re-evaluation Requested',
    fr: 'Réévaluation demandée',
    es: 'Reevaluación solicitada',
  },
  'Desobediência Registada (LGT)': {
    en: 'Disobedience Recorded (LGT)',
    fr: 'Désobéissance enregistrée (LGT)',
    es: 'Desobediencia registrada (LGT)',
  },
  'Aguarda resposta obrigatória': {
    en: 'Awaiting mandatory response',
    fr: 'En attente de réponse obligatoire',
    es: 'Pendiente de respuesta obligatoria',
  },

  // Common Labels & Weekdays / Months
  'Concluída & Avaliada': {
    en: 'Completed & Evaluated',
    fr: 'Terminée & Évaluée',
    es: 'Completada y Evaluada',
  },
  'Concluída (Por Avaliar)': {
    en: 'Completed (Pending Eval.)',
    fr: 'Terminée (À évaluer)',
    es: 'Completada (Por evaluar)',
  },
  'Aguarda Aceitação (24h)': {
    en: 'Awaiting Acceptance (24h)',
    fr: "En attente d'acceptation (24h)",
    es: 'Pendiente de aceptación (24h)',
  },
  'Aguarda Aprovação': {
    en: 'Awaiting Approval',
    fr: "En attente d'approbation",
    es: 'Pendiente de aprobación',
  },
  'Em Curso': { en: 'In Progress', fr: 'En cours', es: 'En curso' },
  'Avaliada': { en: 'Evaluated', fr: 'Évaluée', es: 'Evaluada' },
  'Cancelada': { en: 'Cancelled', fr: 'Annulée', es: 'Cancelada' },
  'Pendente': { en: 'Pending', fr: 'En attente', es: 'Pendiente' },
  'Validado': { en: 'Validated', fr: 'Validé', es: 'Validado' },
  'Rejeitado': { en: 'Rejected', fr: 'Rejeté', es: 'Rechazado' },
  'Em Análise': { en: 'Under Review', fr: 'En analyse', es: 'En análisis' },
  'Seg': { en: 'Mon', fr: 'Lun', es: 'Lun' },
  'Ter': { en: 'Tue', fr: 'Mar', es: 'Mar' },
  'Qua': { en: 'Wed', fr: 'Mer', es: 'Mié' },
  'Qui': { en: 'Thu', fr: 'Jeu', es: 'Jue' },
  'Sex': { en: 'Fri', fr: 'Ven', es: 'Vie' },
  'Sáb': { en: 'Sat', fr: 'Sam', es: 'Sáb' },
  'Dom': { en: 'Sun', fr: 'Dim', es: 'Dom' },
  'Janeiro': { en: 'January', fr: 'Janvier', es: 'Enero' },
  'Fevereiro': { en: 'February', fr: 'Février', es: 'Febrero' },
  'Março': { en: 'March', fr: 'Mars', es: 'Marzo' },
  'Abril': { en: 'April', fr: 'Avril', es: 'Abril' },
  'Maio': { en: 'May', fr: 'Mai', es: 'Mayo' },
  'Junho': { en: 'June', fr: 'Juin', es: 'Junio' },
  'Julho': { en: 'July', fr: 'Juillet', es: 'Julio' },
  'Agosto': { en: 'August', fr: 'Août', es: 'Agosto' },
  'Setembro': { en: 'September', fr: 'Septembre', es: 'Septiembre' },
  'Outubro': { en: 'October', fr: 'Octobre', es: 'Octubre' },
  'Novembro': { en: 'November', fr: 'Novembre', es: 'Noviembre' },
  'Dezembro': { en: 'December', fr: 'Décembre', es: 'Diciembre' },

  // Topbar / Admin Roles / Common Settings
  'Admin Superior': { en: 'Senior Admin', fr: 'Admin Supérieur', es: 'Admin Superior' },
  'Admin Nível 2': { en: 'Level 2 Admin', fr: 'Admin Niveau 2', es: 'Admin Nivel 2' },
  'Autorizar Gmail': { en: 'Authorize Gmail', fr: 'Autoriser Gmail', es: 'Autorizar Gmail' },
  'Desconectar': { en: 'Disconnect', fr: 'Déconnecter', es: 'Desconectar' },
  'Gmail Activo': { en: 'Gmail Active', fr: 'Gmail actif', es: 'Gmail activo' },
  'SMTP Activo': { en: 'SMTP Active', fr: 'SMTP actif', es: 'SMTP activo' },
  'Vitrina da Empresa': {
    en: 'Company Showcase',
    fr: "Vitrine de l'entreprise",
    es: 'Vitrina de la empresa',
  },
  'Documentos Recebidos do RH': {
    en: 'Documents Received from HR',
    fr: 'Documents reçus des RH',
    es: 'Documentos recibidos de RR. HH.',
  },
  'Documentos Pessoais': {
    en: 'Personal Documents',
    fr: 'Documents personnels',
    es: 'Documentos personales',
  },
  'Carregar Documento': {
    en: 'Upload Document',
    fr: 'Téléverser un document',
    es: 'Subir documento',
  },
  'Nova Solicitação': { en: 'New Request', fr: 'Nouvelle demande', es: 'Nueva solicitud' },
  'Nova Tarefa': { en: 'New Task', fr: 'Nouvelle tâche', es: 'Nueva tarea' },
  'Nova Tarefa Pessoal': {
    en: 'New Personal Task',
    fr: 'Nouvelle tâche personnelle',
    es: 'Nueva tarea personal',
  },
  'Nova Tarefa para Equipa': {
    en: 'New Team Task',
    fr: "Nouvelle tâche d'équipe",
    es: 'Nueva tarea para el equipo',
  },
  'Minhas Metas de Venda Periódicas': {
    en: 'My Periodic Sales Targets',
    fr: 'Mes objectifs de vente périodiques',
    es: 'Mis metas periódicas de ventas',
  },
  'Distintivos de Mérito': {
    en: 'Merit Badges',
    fr: 'Badges de mérite',
    es: 'Insignias de mérito',
  },
  'Quadro de Classificação da Empresa': {
    en: 'Company Merit Leaderboard',
    fr: "Classement de l'entreprise",
    es: 'Tabla de clasificación de la empresa',
  },
  'Efemérides': { en: 'Ephemerides & Dates', fr: 'Éphémérides', es: 'Efemérides' },
  'Efemérides & Datas Comemorativas': {
    en: 'Ephemerides & Commemorative Dates',
    fr: 'Éphémérides & Dates commémoratives',
    es: 'Efemérides y fechas conmemorativas',
  },
  'Aniversários': { en: 'Anniversaries', fr: 'Anniversaires', es: 'Aniversarios' },
  'Cópias de Segurança': { en: 'Backups', fr: 'Sauvegardes', es: 'Copias de seguridad' },
  'Legislação Vigente & Normas Internas': {
    en: 'Applicable Legislation & Internal Rules',
    fr: 'Législation en vigueur & Règlement intérieur',
    es: 'Legislación vigente y normas internas',
  },
  'Clientes & Subscrições': {
    en: 'Clients & Subscriptions',
    fr: 'Clients & Abonnements',
    es: 'Clientes y Suscripciones',
  },
  'Facturação': { en: 'Invoicing', fr: 'Facturation', es: 'Facturación' },
  'Pagamentos': { en: 'Payments', fr: 'Paiements', es: 'Pagos' },
  'Relatórios Financeiros': {
    en: 'Financial Reports',
    fr: 'Rapports financiers',
    es: 'Informes financieros',
  },
  'E-mails & Campanhas': {
    en: 'Emails & Campaigns',
    fr: 'E-mails & Campagnes',
    es: 'Correos y Campañas',
  },
  'Planos & Preços': { en: 'Plans & Pricing', fr: 'Plans & Tarifs', es: 'Planes y Precios' },
  'Gestão de Equipa': { en: 'Team Management', fr: "Gestion d'équipe", es: 'Gestión de equipo' },
};

// Word / token dictionary for intelligent UI phrase fallback when exact phrase is not mapped
const WORD_LEXICON: Record<string, DictEntry> = {
  trabalhador: { en: 'worker', fr: 'travailleur', es: 'trabajador' },
  trabalhadores: { en: 'workers', fr: 'travailleurs', es: 'trabajadores' },
  colaborador: { en: 'employee', fr: 'collaborateur', es: 'colaborador' },
  colaboradores: { en: 'employees', fr: 'collaborateurs', es: 'colaboradores' },
  empresa: { en: 'company', fr: 'entreprise', es: 'empresa' },
  empresas: { en: 'companies', fr: 'entreprises', es: 'empresas' },
  documento: { en: 'document', fr: 'document', es: 'documento' },
  documentos: { en: 'documents', fr: 'documents', es: 'documentos' },
  declaração: { en: 'declaration', fr: 'attestation', es: 'declaración' },
  declarações: { en: 'declarations', fr: 'attestations', es: 'declaraciones' },
  advertência: { en: 'warning', fr: 'avertissement', es: 'advertencia' },
  advertências: { en: 'warnings', fr: 'avertissements', es: 'advertencias' },
  processo: { en: 'proceeding', fr: 'procédure', es: 'proceso' },
  processos: { en: 'proceedings', fr: 'procédures', es: 'procesos' },
  disciplinar: { en: 'disciplinary', fr: 'disciplinaire', es: 'disciplinario' },
  disciplinares: { en: 'disciplinary', fr: 'disciplinaires', es: 'disciplinarios' },
  tarefa: { en: 'task', fr: 'tâche', es: 'tarea' },
  tarefas: { en: 'tasks', fr: 'tâches', es: 'tareas' },
  actividade: { en: 'activity', fr: 'activité', es: 'actividad' },
  atividade: { en: 'activity', fr: 'activité', es: 'actividad' },
  actividades: { en: 'activities', fr: 'activités', es: 'actividades' },
  atividades: { en: 'activities', fr: 'activités', es: 'actividades' },
  avaliação: { en: 'evaluation', fr: 'évaluation', es: 'evaluación' },
  avaliações: { en: 'evaluations', fr: 'évaluations', es: 'evaluaciones' },
  reavaliação: { en: 're-evaluation', fr: 'réévaluation', es: 'reevaluación' },
  desobediência: { en: 'disobedience', fr: 'désobéissance', es: 'desobediencia' },
  solicitação: { en: 'request', fr: 'demande', es: 'solicitud' },
  solicitações: { en: 'requests', fr: 'demandes', es: 'solicitudes' },
  notificação: { en: 'notification', fr: 'notification', es: 'notificación' },
  notificações: { en: 'notifications', fr: 'notifications', es: 'notificaciones' },
  definições: { en: 'settings', fr: 'paramètres', es: 'configuración' },
  segurança: { en: 'security', fr: 'sécurité', es: 'seguridad' },
  cópia: { en: 'copy', fr: 'copie', es: 'copia' },
  cópias: { en: 'copies', fr: 'copies', es: 'copias' },
  backup: { en: 'backup', fr: 'sauvegarde', es: 'copia de seguridad' },
  backups: { en: 'backups', fr: 'sauvegardes', es: 'copias de seguridad' },
  relatório: { en: 'report', fr: 'rapport', es: 'informe' },
  relatórios: { en: 'reports', fr: 'rapports', es: 'informes' },
  departamento: { en: 'department', fr: 'département', es: 'departamento' },
  departamentos: { en: 'departments', fr: 'départements', es: 'departamentos' },
  função: { en: 'role', fr: 'fonction', es: 'función' },
  contrato: { en: 'contract', fr: 'contrat', es: 'contrato' },
  admissão: { en: 'admission', fr: 'embauche', es: 'admisión' },
  salário: { en: 'salary', fr: 'salaire', es: 'salario' },
  férias: { en: 'leave / holidays', fr: 'congés', es: 'vacaciones' },
  faltas: { en: 'absences', fr: 'absences', es: 'faltas' },
  atrasos: { en: 'delays', fr: 'retards', es: 'retrasos' },
  atraso: { en: 'overdue', fr: 'en retard', es: 'retraso' },
  prazo: { en: 'deadline', fr: 'délai', es: 'plazo' },
  prazos: { en: 'deadlines', fr: 'délais', es: 'plazos' },
  data: { en: 'date', fr: 'date', es: 'fecha' },
  hora: { en: 'time', fr: 'heure', es: 'hora' },
  estado: { en: 'status', fr: 'statut', es: 'estado' },
  acções: { en: 'actions', fr: 'actions', es: 'acciones' },
  ações: { en: 'actions', fr: 'actions', es: 'acciones' },
  acção: { en: 'action', fr: 'action', es: 'acción' },
  ação: { en: 'action', fr: 'action', es: 'acción' },
  pesquisar: { en: 'search', fr: 'rechercher', es: 'buscar' },
  ordenar: { en: 'sort', fr: 'trier', es: 'ordenar' },
  filtrar: { en: 'filter', fr: 'filtrer', es: 'filtrar' },
  exportar: { en: 'export', fr: 'exporter', es: 'exportar' },
  descarregar: { en: 'download', fr: 'télécharger', es: 'descargar' },
  imprimir: { en: 'print', fr: 'imprimer', es: 'imprimir' },
  carregar: { en: 'upload', fr: 'téléverser', es: 'cargar' },
  criar: { en: 'create', fr: 'créer', es: 'crear' },
  nova: { en: 'new', fr: 'nouvelle', es: 'nueva' },
  novo: { en: 'new', fr: 'nouveau', es: 'nuevo' },
  todas: { en: 'all', fr: 'toutes', es: 'todas' },
  todos: { en: 'all', fr: 'tous', es: 'todos' },
  pendente: { en: 'pending', fr: 'en attente', es: 'pendiente' },
  pendentes: { en: 'pending', fr: 'en attente', es: 'pendientes' },
  concluída: { en: 'completed', fr: 'terminée', es: 'completada' },
  concluído: { en: 'completed', fr: 'terminé', es: 'completado' },
  aprovada: { en: 'approved', fr: 'approuvée', es: 'aprobada' },
  aprovado: { en: 'approved', fr: 'approuvé', es: 'aprobado' },
  rejeitada: { en: 'rejected', fr: 'rejetée', es: 'rechazada' },
  rejeitado: { en: 'rejected', fr: 'rejeté', es: 'rechazado' },
  obrigatória: { en: 'mandatory', fr: 'obligatoire', es: 'obligatoria' },
  obrigatório: { en: 'mandatory', fr: 'obligatoire', es: 'obligatorio' },
  presença: { en: 'attendance', fr: 'présence', es: 'asistencia' },
  ausência: { en: 'absence', fr: 'absence', es: 'ausencia' },
  registado: { en: 'recorded', fr: 'enregistré', es: 'registrado' },
  registada: { en: 'recorded', fr: 'enregistrée', es: 'registrada' },
  confirmado: { en: 'confirmed', fr: 'confirmé', es: 'confirmado' },
  confirmada: { en: 'confirmed', fr: 'confirmée', es: 'confirmada' },
  recusado: { en: 'declined', fr: 'refusé', es: 'rechazado' },
  recusada: { en: 'declined', fr: 'refusée', es: 'rechazada' },
  resposta: { en: 'response', fr: 'réponse', es: 'respuesta' },
  respostas: { en: 'responses', fr: 'réponses', es: 'respuestas' },
  calendário: { en: 'calendar', fr: 'calendrier', es: 'calendario' },
  mural: { en: 'wall', fr: 'mur', es: 'muro' },
  comentários: { en: 'comments', fr: 'commentaires', es: 'comentarios' },
  comentário: { en: 'comment', fr: 'commentaire', es: 'comentario' },
  senha: { en: 'password', fr: 'mot de passe', es: 'contraseña' },
  utilizador: { en: 'user', fr: 'utilisateur', es: 'usuario' },
  utilizadores: { en: 'users', fr: 'utilisateurs', es: 'usuarios' },
  vendas: { en: 'sales', fr: 'ventes', es: 'ventas' },
  meta: { en: 'target', fr: 'objectif', es: 'meta' },
  metas: { en: 'targets', fr: 'objectifs', es: 'metas' },
  pontuação: { en: 'score', fr: 'score', es: 'puntuación' },
  estrelas: { en: 'stars', fr: 'étoiles', es: 'estrellas' },
  equipa: { en: 'team', fr: 'équipe', es: 'equipo' },
  superior: { en: 'supervisor', fr: 'supérieur', es: 'superior' },
  hierárquico: { en: 'line manager', fr: 'hiérarchique', es: 'jerárquico' },
  legislação: { en: 'legislation', fr: 'législation', es: 'legislación' },
  vigente: { en: 'applicable', fr: 'en vigueur', es: 'vigente' },
  agendadas: { en: 'scheduled', fr: 'planifiées', es: 'programadas' },
  agendada: { en: 'scheduled', fr: 'planifiée', es: 'programada' },
  próximas: { en: 'upcoming', fr: 'prochaines', es: 'próximas' },
  sem: { en: 'no', fr: 'sans', es: 'sin' },
  em: { en: 'in', fr: 'en', es: 'en' },
  para: { en: 'for', fr: 'pour', es: 'para' },
  com: { en: 'with', fr: 'avec', es: 'con' },
  por: { en: 'by', fr: 'par', es: 'por' },
  de: { en: 'of', fr: 'de', es: 'de' },
  do: { en: 'of', fr: 'du', es: 'del' },
  da: { en: 'of', fr: 'de la', es: 'de la' },
  dos: { en: 'of', fr: 'des', es: 'de los' },
  das: { en: 'of', fr: 'des', es: 'de las' },
  no: { en: 'in', fr: 'dans le', es: 'en el' },
  na: { en: 'in', fr: 'dans la', es: 'en la' },
  nos: { en: 'under', fr: 'selon les', es: 'en los' },
  nas: { en: 'in', fr: 'dans les', es: 'en las' },
  ao: { en: 'to', fr: 'au', es: 'al' },
  aos: { en: 'to', fr: 'aux', es: 'a los' },
  à: { en: 'to', fr: 'à', es: 'a' },
  às: { en: 'to', fr: 'aux', es: 'a las' },
  e: { en: 'and', fr: 'et', es: 'y' },
  ou: { en: 'or', fr: 'ou', es: 'o' },
  sua: { en: 'your', fr: 'votre', es: 'su' },
  seu: { en: 'your', fr: 'votre', es: 'su' },
  seus: { en: 'your', fr: 'vos', es: 'sus' },
  suas: { en: 'your', fr: 'vos', es: 'sus' },
  aqui: { en: 'here', fr: 'ici', es: 'aquí' },
  agora: { en: 'now', fr: 'maintenant', es: 'ahora' },
  dia: { en: 'day', fr: 'jour', es: 'día' },
  dias: { en: 'days', fr: 'jours', es: 'días' },
  mês: { en: 'month', fr: 'mois', es: 'mes' },
  ano: { en: 'year', fr: 'année', es: 'año' },
  local: { en: 'location', fr: 'lieu', es: 'lugar' },
  título: { en: 'title', fr: 'titre', es: 'título' },
  descrição: { en: 'description', fr: 'description', es: 'descripción' },
  nota: { en: 'note', fr: 'note', es: 'nota' },
  observação: { en: 'note', fr: 'observation', es: 'observación' },
  motivo: { en: 'reason', fr: 'motif', es: 'motivo' },
  justificação: { en: 'justification', fr: 'justification', es: 'justificación' },
  anexo: { en: 'attachment', fr: 'pièce jointe', es: 'adjunto' },
  anexos: { en: 'attachments', fr: 'pièces jointes', es: 'adjuntos' },
  ficheiro: { en: 'file', fr: 'fichier', es: 'archivo' },
  ficheiros: { en: 'files', fr: 'fichiers', es: 'archivos' },
  e_mail: { en: 'email', fr: 'e-mail', es: 'correo' },
};

// Pre-AO90 -> AO90 reverse pairs for when user selects `pt` (Português AO90)
const PRE_TO_AO90_RULES: Array<[RegExp, string]> = [
  [/\bacção\b/gi, 'ação'],
  [/\bacções\b/gi, 'ações'],
  [/\baccionar\b/gi, 'acionar'],
  [/\bactual\b/gi, 'atual'],
  [/\bactuais\b/gi, 'atuais'],
  [/\bactualmente\b/gi, 'atualmente'],
  [/\bactualizar\b/gi, 'atualizar'],
  [/\bactualiza\b/gi, 'atualiza'],
  [/\bactualizado\b/gi, 'atualizado'],
  [/\bactualizada\b/gi, 'atualizada'],
  [/\bactualização\b/gi, 'atualização'],
  [/\bactivo\b/gi, 'ativo'],
  [/\bactiva\b/gi, 'ativa'],
  [/\bactivos\b/gi, 'ativos'],
  [/\bactivas\b/gi, 'ativas'],
  [/\bactivar\b/gi, 'ativar'],
  [/\bactivado\b/gi, 'ativado'],
  [/\bactivada\b/gi, 'ativada'],
  [/\bactivação\b/gi, 'ativação'],
  [/\bactividade\b/gi, 'atividade'],
  [/\bactividades\b/gi, 'atividades'],
  [/\bacto\b/gi, 'ato'],
  [/\bactos\b/gi, 'atos'],
  [/\bdirecto\b/gi, 'direto'],
  [/\bdirecta\b/gi, 'direta'],
  [/\bdirectamente\b/gi, 'diretamente'],
  [/\bprojecto\b/gi, 'projeto'],
  [/\bprojectos\b/gi, 'projetos'],
  [/\bseleccionar\b/gi, 'selecionar'],
  [/\bseleccionado\b/gi, 'selecionado'],
  [/\bseleccionada\b/gi, 'selecionada'],
  [/\bobjectivo\b/gi, 'objetivo'],
  [/\bobjectivos\b/gi, 'objetivos'],
  [/\bóptimo\b/gi, 'ótimo'],
  [/\bóptima\b/gi, 'ótima'],
  [/\bexcepto\b/gi, 'exceto'],
  [/\brecepção\b/gi, 'receção'],
  [/\binteracção\b/gi, 'interação'],
  [/\binteracções\b/gi, 'interações'],
  [/\bcolectivo\b/gi, 'coletivo'],
  [/\bcolectiva\b/gi, 'coletiva'],
  [/\bcorrecto\b/gi, 'correto'],
  [/\bcorrecta\b/gi, 'correta'],
  [/\bcorrecção\b/gi, 'correção'],
  [/\bdirectório\b/gi, 'diretório'],
  [/\bsecção\b/gi, 'seção'],
  [/\bfacturação\b/gi, 'faturação'],
  [/\bfactura\b/gi, 'fatura'],
  [/\bfacturas\b/gi, 'faturas'],
  [/\breactivos\b/gi, 'reativos'],
  [/\breactivar\b/gi, 'reativar'],
  [/\bcontacto\b/gi, 'contato'],
  [/\bcontactos\b/gi, 'contatos'],
  [/\bconectar\b/gi, 'conetar'],
];

function preserveWordCase(src: string, out: string): string {
  if (!src) return out;
  if (src === src.toUpperCase() && src !== src.toLowerCase()) return out.toUpperCase();
  const c0 = src.charAt(0);
  if (c0 === c0.toUpperCase() && c0 !== c0.toLowerCase()) {
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  return out;
}

export function convertToAO90(text: string): string {
  let out = text;
  for (const [rx, rep] of PRE_TO_AO90_RULES) {
    out = out.replace(rx, (m) => preserveWordCase(m, rep));
  }
  return out;
}

// Lowercase lookup table for fast phrase normalization
const LOWER_PHRASE_MAP: Map<string, { source: string; entry: DictEntry }> = new Map();
for (const [k, v] of Object.entries(PHRASE_MAP)) {
  LOWER_PHRASE_MAP.set(k.toLowerCase(), { source: k, entry: v });
}

function shouldSkipRawText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (/^[\d\s.,:/+\-%★☆✓✕×•·→←–—()[\]{}|@#]+$/.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^[A-Z]{2,5}-\d{4}-\d{2,}$/.test(trimmed)) return true; // Codes like TAR-2026-001
  if (/^MEC[:\s]/i.test(trimmed) || /^[A-Z]{1,4}\d{4,}$/.test(trimmed)) return true;
  return false;
}

export function translateUiString(raw: string, language: AppLanguage): string {
  if (language === 'pt-ao') {
    return toAngolaPreAO90(raw);
  }
  if (language === 'pt') {
    return convertToAO90(raw);
  }

  if (shouldSkipRawText(raw)) return raw;

  const targetLang = language as TargetLang;
  const leading = raw.match(/^\s*/)?.[0] || '';
  const trailing = raw.match(/\s*$/)?.[0] || '';
  const trimmed = raw.trim();

  // Exact match
  const exact = PHRASE_MAP[trimmed];
  if (exact) return `${leading}${exact[targetLang]}${trailing}`;

  // Case-insensitive match
  const ci = LOWER_PHRASE_MAP.get(trimmed.toLowerCase());
  if (ci) {
    return `${leading}${preserveWordCase(trimmed, ci.entry[targetLang])}${trailing}`;
  }

  // Handle "Label (Count)" or "Label: Value" patterns
  const countMatch = trimmed.match(/^(.+?)\s*\((\d+(?:\/\d+)?)\)$/);
  if (countMatch) {
    const inner = countMatch[1].trim();
    const translatedInner = translateUiString(inner, language);
    if (translatedInner !== inner) {
      return `${leading}${translatedInner} (${countMatch[2]})${trailing}`;
    }
  }

  // Dynamic LGT mandatory evaluation response text
  if (trimmed.includes('pedir reavaliação') || trimmed.includes('Pedir reavaliação')) {
    if (trimmed.includes('desobediência')) {
      if (targetLang === 'en') {
        return `${leading}Mandatory response required: choose "Accept" or "Request re-evaluation". Failing to respond is punishable as disobedience under current Labour Law (LGT).${trailing}`;
      }
      if (targetLang === 'fr') {
        return `${leading}Réponse obligatoire : choisissez « Accepter » ou « Demander une réévaluation ». L'absence de réponse est punissable comme désobéissance selon la LGT en vigueur.${trailing}`;
      }
      return `${leading}Respuesta obligatoria: elija «Aceptar» o «Solicitar reevaluación». No responder es sancionable como desobediencia según la LGT vigente.${trailing}`;
    }
  }

  // Pattern: Month + Year (e.g., "Dezembro 2026")
  const monthMatch = trimmed.match(
    /^(Janeiro|Fevereiro|Março|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro)\s+(\d{4})$/i
  );
  if (monthMatch) {
    const mEntry = LOWER_PHRASE_MAP.get(monthMatch[1].toLowerCase());
    if (mEntry) {
      return `${leading}${mEntry.entry[targetLang]} ${monthMatch[2]}${trailing}`;
    }
  }

  // Token-level translation fallback only for clearly Portuguese UI strings (contains accented PT chars or >=2 lexicon hits)
  const words = trimmed.split(/(\s+|[·/:()[\],.!?;—–-])/);
  let lexiconHits = 0;
  const nonWsTokens = words.filter((w) => /[a-zA-ZÀ-ÿ]/.test(w));
  if (nonWsTokens.length === 0 || nonWsTokens.length > 22) return raw;

  const mapped = words.map((tok) => {
    const lower = tok.toLowerCase();
    const hit = WORD_LEXICON[lower];
    if (hit) {
      lexiconHits += 1;
      return preserveWordCase(tok, hit[targetLang]);
    }
    return tok;
  });

  // Require strong coverage (>= 45% of alphabetic tokens recognized) so employee names & company names are untouched
  if (lexiconHits >= 1 && lexiconHits / nonWsTokens.length >= 0.45) {
    return `${leading}${mapped.join('')}${trailing}`;
  }

  return raw;
}

const baselineTextMap = new WeakMap<Text, string>();
const lastWrittenTextMap = new WeakMap<Text, string>();
const baselineAttrMap = new WeakMap<Element, Record<string, string>>();
const lastWrittenAttrMap = new WeakMap<Element, Record<string, string>>();
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'SVG']);

function isInsideSkippedElement(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as Element;
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (
        el.hasAttribute('data-no-translate') ||
        el.classList.contains('notranslate') ||
        (el as HTMLElement).isContentEditable
      ) {
        return true;
      }
    }
    cur = cur.parentNode;
  }
  return false;
}

export function applyDomTranslation(root: Element | null, language: AppLanguage): void {
  if (!root || typeof document === 'undefined') return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    if (!isInsideSkippedElement(node.parentNode)) {
      const curVal = node.nodeValue || '';
      if (!baselineTextMap.has(node)) {
        baselineTextMap.set(node, curVal);
      } else if (lastWrittenTextMap.get(node) !== curVal) {
        baselineTextMap.set(node, curVal);
      }
      const base = baselineTextMap.get(node) || curVal;
      const targetVal = translateUiString(base, language);
      lastWrittenTextMap.set(node, targetVal);
      if (node.nodeValue !== targetVal) {
        node.nodeValue = targetVal;
      }
    }
    node = walker.nextNode() as Text | null;
  }

  // Translate placeholder / title / aria-label attributes
  const attrs = ['placeholder', 'title', 'aria-label'];
  const elWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let el = elWalker.nextNode() as Element | null;
  while (el) {
    if (!SKIP_TAGS.has(el.tagName) && !isInsideSkippedElement(el)) {
      let record = baselineAttrMap.get(el);
      let written = lastWrittenAttrMap.get(el);
      if (!record) {
        record = {};
        baselineAttrMap.set(el, record);
      }
      if (!written) {
        written = {};
        lastWrittenAttrMap.set(el, written);
      }
      for (const attr of attrs) {
        const curAttr = el.getAttribute(attr);
        if (curAttr == null || !curAttr.trim()) continue;
        if (record[attr] === undefined || written[attr] !== curAttr) {
          record[attr] = curAttr;
        }
        const nextAttr = translateUiString(record[attr], language);
        written[attr] = nextAttr;
        if (curAttr !== nextAttr) {
          el.setAttribute(attr, nextAttr);
        }
      }
    }
    el = elWalker.nextNode() as Element | null;
  }
}
