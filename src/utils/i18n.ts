import type { AppLanguage, NavSection, PdPhase } from '../types';
import { deepConvertToAngolaPreAO90 } from './ptAngolaOrthography';

export const LANGUAGES: { code: AppLanguage; short: string; label: string }[] = [
  { code: 'pt-ao', short: 'AO', label: 'Português (Angola)' },
  { code: 'pt', short: 'PT', label: 'Português (AO90)' },
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'fr', short: 'FR', label: 'Français' },
  { code: 'es', short: 'ES', label: 'Español' },
];

type TranslationDict = {
  nav: Record<NavSection, string>;
  common: {
    languageLabel: string;
    signOut: string;
    signInWithGoogle: string;
    authenticating: string;
    workspace: string;
    myCompany: string;
    invitedTeam: string;
    adminRole: string;
    instructorRole: string;
    teamMemberRole: string;
    lgtBadge: string;
    save: string;
    saving: string;
    saved: string;
    cancel: string;
    close: string;
    delete: string;
    confirmDelete: string;
    edit: string;
    view: string;
    printA4: string;
    downloadPdf: string;
    downloadDocx: string;
    exporting: string;
    copyText: string;
    copied: string;
    notifyGmail: string;
    translateAi: string;
    translating: string;
    formattedPreview: string;
    editText: string;
    all: string;
    allDepartments: string;
    mine: string;
    byInstructor: string;
    search: string;
    actions: string;
    status: string;
    date: string;
    code: string;
    employee: string;
    department: string;
    role: string;
    phone: string;
    email: string;
    none: string;
    recordAudio: string;
    stopAudio: string;
    uploadAudio: string;
    transcribingAudio: string;
    signatureReady: string;
    openMenu: string;
    closeMenu: string;
  };
  login: {
    kicker: string;
    headline: string;
    subtitle: string;
    feature1Title: string;
    feature1Desc: string;
    feature2Title: string;
    feature2Desc: string;
    feature3Title: string;
    feature3Desc: string;
    panelTitle: string;
    panelSubtitle: string;
    footerNote: string;
  };
  dashboard: {
    title: string;
    emitWarning: string;
    newPd: string;
    kpiEmployees: string;
    kpiActiveEmployees: string;
    kpiActivePds: string;
    kpiCompletedTotal: string;
    kpiWarnings: string;
    kpiIssuedSigned: string;
    kpiCompliance: string;
    allDeadlinesOk: string;
    deadlineAlertsCount: string;
    alertsTitle: string;
    recentPds: string;
    recentPdsSub: string;
    viewAll: string;
    emptyPdsTitle: string;
    emptyPdsSub: string;
    loadEmployeesFirst: string;
    colProcess: string;
    colWorkerInstructor: string;
    colPhase: string;
    colProgress: string;
    phaseChartTitle: string;
    phaseChartSub: string;
    chartLabelProcesses: string;
    recentWarnings: string;
    manage: string;
    emptyWarnings: string;
    openProcess: string;
    assignedTo: string;
    instructorsCount: string;
  };
  employees: {
    title: string;
    subtitle: string;
    bulkImport: string;
    newEmployee: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptyFilteredTitle: string;
    emptySub: string;
    emptyFilteredSub: string;
    addEmployee: string;
    importExcelCsv: string;
    loadDemo: string;
    colMec: string;
    colWorker: string;
    colRoleDept: string;
    colAdmission: string;
    colContact: string;
    colHistory: string;
    noRecords: string;
    modalCreateTitle: string;
    modalEditTitle: string;
    modalSubtitle: string;
    saveChanges: string;
    registerEmployee: string;
    secIdentification: string;
    secPersonal: string;
    lblMec: string;
    lblFullName: string;
    lblAdmission: string;
    lblRole: string;
    lblCategory: string;
    lblDepartment: string;
    lblContractType: string;
    lblStatus: string;
    lblMaritalStatus: string;
    lblPhone: string;
    lblEmail: string;
    lblBi: string;
    lblNif: string;
    lblInss: string;
    lblWorkLocation: string;
    lblSupervisor: string;
    lblBaseSalary: string;
    lblAddress: string;
    lblNotes: string;
    sheetTitlePrefix: string;
    newWarningAction: string;
    startPdAction: string;
    bulkTitle: string;
    bulkSubtitle: string;
    bulkStep1: string;
    bulkStep2: string;
    downloadExcelTemplate: string;
    downloadCsvTemplate: string;
    selectFile: string;
    confirmImport: string;
    importing: string;
    deleteTitle: string;
    deleteConfirmText: string;
  };
  warnings: {
    title: string;
    subtitle: string;
    newWarning: string;
    templatesTitle: string;
    templatesSub: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptySub: string;
    emptyNoEmpSub: string;
    colCode: string;
    colWorker: string;
    colTemplate: string;
    colSeverity: string;
    colDate: string;
    colStatus: string;
    generateAi: string;
    generatingAi: string;
    saveAndEmit: string;
    saveDraft: string;
    officialTextTitle: string;
    officialTextSub: string;
    modalNewTitle: string;
    modalEditTitle: string;
    lblWorker: string;
    selectWorker: string;
    lblTemplate: string;
    lblSeverity: string;
    lblInfractionDate: string;
    lblIssuedDate: string;
    lblStatus: string;
    lblLegalBasis: string;
    lblSummary: string;
    summaryPlaceholder: string;
    emptyPreviewHint: string;
    deleteTitle: string;
    deleteConfirmText: string;
  };
  processes: {
    title: string;
    subtitle: string;
    openNewPd: string;
    conductPd: string;
    instructorLabel: string;
    instructorDefaultHint: string;
    assignedFilterAll: string;
    assignedFilterMine: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptySub: string;
    emptyNoEmpSub: string;
    colCode: string;
    colAccused: string;
    colInfractionInstructor: string;
    colPhase: string;
    colProgress: string;
    colStatus: string;
    generatePhaseAi: string;
    generatingPhaseAi: string;
    savePhase: string;
    saveAndAdvance: string;
    completePd: string;
    emitA4: string;
    backToList: string;
    readOnlyNotice: string;
    deadlinePrescription: string;
    deadlineConvocation: string;
    deadlineDecision: string;
    prescriptionOpened: string;
    defineKnowledgeDate: string;
    knowledgeDateLabel: string;
    pendingSchedule: string;
    compliantDays: string;
    attentionDays: string;
    awaitingInterview: string;
    withinDeadline: string;
    deadlineExceeded: string;
    measureLabel: string;
    measurePending: string;
    workingDays: string;
    days: string;
    lblInfractionDate: string;
    lblKnowledgeDate: string;
    lblPreventiveSuspension: string;
    lblFactsInput: string;
    lblConvocationDate: string;
    lblInterviewDate: string;
    lblInterviewTime: string;
    lblInterviewLocation: string;
    lblChargeDetails: string;
    lblWorkerPresent: string;
    lblAccompaniedBy: string;
    lblInterviewNotes: string;
    lblFinalMeasure: string;
    selectMeasure: string;
    lblDecisionDate: string;
    lblAdditionalReasoning: string;
    lblExtraAiNotes: string;
    emptyPreviewHint: string;
    modalNewSubtitle: string;
    lblWorkerAccused: string;
    lblCategory: string;
    lblSuspensionOpening: string;
    lblInitialFacts: string;
    meDefaultTag: string;
    deleteConfirmText: string;
    phases: Record<
      Exclude<PdPhase, 'concluido'>,
      { short: string; title: string; subtitle: string; lgtNote: string }
    >;
    concludedPhase: string;
  };
  reports: {
    title: string;
    subtitle: string;
    exportExcel: string;
    generateAiReport: string;
    generatingReport: string;
    periodAll: string;
    period30d: string;
    period90d: string;
    periodYear: string;
    kpiTotalOccurrences: string;
    kpiWarningsPeriod: string;
    kpiPdsPeriod: string;
    kpiDismissals: string;
    chartDeptTitle: string;
    chartDeptSub: string;
    chartDeptEmpty: string;
    chartMeasuresTitle: string;
    chartMeasuresSub: string;
    chartMeasuresEmpty: string;
    topCategoriesTitle: string;
    aiReportTitle: string;
    aiReportSub: string;
    aiReportEmptyHint: string;
    seriesWarnings: string;
    seriesProcesses: string;
    noDecisionYet: string;
  };
  settings: {
    title: string;
    subtitle: string;
    saveSettings: string;
    saved: string;
    companySection: string;
    teamSection: string;
    teamSubtitle: string;
    addInstructor: string;
    noInstructors: string;
    mySignatureSection: string;
    mySignatureSubtitle: string;
    saveMySignature: string;
    mySignatureSaved: string;
    identitySection: string;
    complianceSection: string;
    lblMyName: string;
    lblMyTitle: string;
    lblMySignature: string;
    lblCompanyName: string;
    lblNif: string;
    lblCity: string;
    lblAddress: string;
    lblPhone: string;
    lblEmail: string;
    lblWebsite: string;
    lblLegalRep: string;
    lblLegalRepRole: string;
    lblDefaultInstructor: string;
    lblLogo: string;
    lblCorpSignature: string;
    lblStamp: string;
    lblStampText: string;
    lblWarningPrefix: string;
    lblPdPrefix: string;
    lblNextWarning: string;
    lblNextPd: string;
    lblPrescriptionDays: string;
    lblConvocationMinDays: string;
    lblDecisionMaxDays: string;
    uploadImage: string;
    clearSignature: string;
    drawHere: string;
    memberModalAdd: string;
    memberModalEdit: string;
    lblMemberName: string;
    lblMemberEmail: string;
    lblMemberRole: string;
    lblMemberTitle: string;
    lblMemberDept: string;
    lblMemberActive: string;
    lblMemberSignature: string;
    activeLabel: string;
    inactiveLabel: string;
    hasSignatureLabel: string;
    noSignatureLabel: string;
    adminOnlyNotice: string;
  };
  gmail: {
    modalTitle: string;
    modalSubtitle: string;
    connectNeeded: string;
    connectButton: string;
    recipientsLabel: string;
    extraRecipientsLabel: string;
    subjectLabel: string;
    messageLabel: string;
    confirmNotice: string;
    confirmSend: string;
    sending: string;
    sentSuccess: string;
  };
  document: {
    previewSub: string;
    reference: string;
    date: string;
    employerSign: string;
    instructorSign: string;
    workerReceipt: string;
    receivedCopyOn: string;
    legalFooter: string;
  };
  assignments: {
    title: string;
    subtitle: string;
    newFollowUp: string;
    nominateInstructor: string;
    reassignInstructor: string;
    kpiInstructors: string;
    kpiInstructorsSub: string;
    kpiAssignedCases: string;
    kpiAssignedCasesSub: string;
    kpiPendingFollowUps: string;
    kpiOverdueCount: string;
    kpiNoOverdue: string;
    kpiCompletionRate: string;
    kpiCompletedCount: string;
    tabPortfolio: string;
    tabAgenda: string;
    tabTeam: string;
    workloadTitle: string;
    workloadSub: string;
    workloadAllInstructors: string;
    activeCasesShort: string;
    pendingShort: string;
    overdueShort: string;
    colProcessWorker: string;
    colAssignedInstructor: string;
    colPhaseProgress: string;
    colNextFollowUp: string;
    noFollowUpYet: string;
    overdueTag: string;
    dueTodayTag: string;
    logFollowUp: string;
    remindGmail: string;
    reassignAction: string;
    emptyPortfolioTitle: string;
    emptyPortfolioSub: string;
    emptyAgendaTitle: string;
    emptyAgendaSub: string;
    filterAllTypes: string;
    filterAllPriorities: string;
    markInProgress: string;
    markCompleted: string;
    reopenTask: string;
    modalReassignTitle: string;
    modalReassignSub: string;
    lblCurrentInstructor: string;
    lblNewInstructor: string;
    lblHandoffNotes: string;
    handoffPlaceholder: string;
    lblNextFollowUpDate: string;
    lblNotifyNewInstructor: string;
    confirmReassign: string;
    modalFollowUpNewTitle: string;
    modalFollowUpEditTitle: string;
    modalFollowUpSub: string;
    lblSelectProcess: string;
    lblEntryType: string;
    lblFollowUpTitle: string;
    followUpTitlePlaceholder: string;
    lblFollowUpNotes: string;
    followUpNotesPlaceholder: string;
    lblDueDate: string;
    lblPriority: string;
    lblResponsible: string;
    saveFollowUp: string;
    teamDirectoryTitle: string;
    teamDirectorySub: string;
    colInstructor: string;
    colDeptRole: string;
    colCaseload: string;
    colFollowUps: string;
    colSignature: string;
    timelineTitle: string;
    timelineSub: string;
    timelineEmpty: string;
    recordedBy: string;
    dueLabel: string;
    completedLabel: string;
    deleteFollowUpConfirm: string;
    dashboardPendingTitle: string;
    dashboardPendingSub: string;
    openAssignmentsCenter: string;
  };
  pwa: {
    installApp: string;
    installedLabel: string;
    installHint: string;
    iosModalTitle: string;
    iosModalSub: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
    offlineBanner: string;
    onlineRestored: string;
  };
  notifications: {
    centerTitle: string;
    centerSubtitle: string;
    unreadCount: string;
    allCaughtUp: string;
    emptyTitle: string;
    emptySub: string;
    markAllRead: string;
    pushTitle: string;
    pushEnabled: string;
    pushDisabled: string;
    pushBlocked: string;
    pushUnsupported: string;
    enablePush: string;
    disablePush: string;
    sendTest: string;
    testSentTitle: string;
    testSentBody: string;
    openAction: string;
    filterAll: string;
    filterCritical: string;
    filterDeadlines: string;
    filterFollowUps: string;
    pushEnabledToastTitle: string;
    pushEnabledToastBody: string;
    pushDeniedToastTitle: string;
    pushDeniedToastBody: string;
    digestTitle: string;
    digestBody: string;
    newAssignmentTitle: string;
    newFollowUpTitle: string;
    catPrescription: string;
    catConvocation: string;
    catInterview: string;
    catDecision: string;
    catFollowUp: string;
    catAssignment: string;
    prescriptionExpiredBody: string;
    prescriptionSoonBody: string;
    convocationShortBody: string;
    interviewTodayBody: string;
    interviewSoonBody: string;
    decisionExpiredBody: string;
    decisionSoonBody: string;
    followUpOverdueBody: string;
    followUpTodayBody: string;
  };
  themes: {
    label: string;
    popoverTitle: string;
    popoverSubtitle: string;
    settingsTitle: string;
    settingsSubtitle: string;
    darkSurfaceToggle: string;
    switchToDark: string;
    switchToLight: string;
    presets: {
      light: string;
      dark: string;
      red: string;
      amber: string;
      emerald: string;
      violet: string;
    };
  };
  lexina: {
    launcherLabel: string;
    subtitle: string;
    webBadge: string;
    greetingNamed: string;
    greetingGeneric: string;
    introBody: string;
    suggestionsLabel: string;
    prompt1: string;
    prompt2: string;
    prompt3: string;
    prompt4: string;
    inputPlaceholder: string;
    listeningPlaceholder: string;
    thinking: string;
    sourcesLabel: string;
    clearChat: string;
    expand: string;
    collapse: string;
    close: string;
    send: string;
    copyReply: string;
    startVoice: string;
    stopVoice: string;
    errorGeneric: string;
  };
  lexinaSettings: {
    tabGeneral: string;
    tabCompany: string;
    tabTeam: string;
    tabCompliance: string;
    tabAppearance: string;
    tabLexina: string;
    title: string;
    subtitle: string;
    activeEngineLabel: string;
    enableWidget: string;
    enableWidgetDesc: string;
    avatarSectionTitle: string;
    avatarSectionDesc: string;
    avatarUploadBtn: string;
    avatarRemoveBtn: string;
    avatarSaved: string;
    avatarAdminOnly: string;
    chooseEngineTitle: string;
    option1Label: string;
    modeGeminiTitle: string;
    modeGeminiDesc: string;
    tierLabel: string;
    tierFreeTitle: string;
    tierFreeDesc: string;
    tierPaidTitle: string;
    tierPaidDesc: string;
    geminiSecretsNote: string;
    option2Label: string;
    modeNativeTitle: string;
    modeNativeDesc: string;
    nativeStatusReady: string;
    nativeFeaturesNote: string;
    option3Label: string;
    modeExternalTitle: string;
    modeExternalDesc: string;
    providerLabel: string;
    modelLabel: string;
    customModelLabel: string;
    customModelPlaceholder: string;
    customBaseUrlLabel: string;
    customBaseUrlPlaceholder: string;
    externalSecretsNote: string;
    serverReady: string;
    serverNotConfigured: string;
    refreshStatus: string;
    behaviorTitle: string;
    behaviorSubtitle: string;
    allowAppData: string;
    allowAppDataDesc: string;
    allowWebSearch: string;
    allowWebSearchDesc: string;
    responseStyleLabel: string;
    styleHuman: string;
    styleHumanDesc: string;
    styleLegal: string;
    styleLegalDesc: string;
    styleExecutive: string;
    styleExecutiveDesc: string;
    testConnection: string;
    testing: string;
    testSuccess: string;
    testFailed: string;
    autoSavedNote: string;
    openLexinaSettings: string;
    engineShortGeminiFree: string;
    engineShortGeminiPaid: string;
    engineShortNative: string;
  };
  enums: {
    employeeStatus: Record<string, string>;
    warningStatus: Record<string, string>;
    warningSeverity: Record<string, string>;
    pdStatus: Record<string, string>;
    maritalStatus: Record<string, string>;
    contractType: Record<string, string>;
    followUpType: Record<string, string>;
    followUpPriority: Record<string, string>;
    followUpStatus: Record<string, string>;
  };
};

const BASE_I18N: Record<Exclude<AppLanguage, 'pt-ao'>, TranslationDict> = {
  pt: {
    nav: {
      inicio: 'Painel Inicial',
      base_dados: 'Dados dos Trabalhadores',
      portal_trabalhador: 'Portal do Trabalhador',
      documentos: 'Emissão de Documentos',
      advertencias: 'Advertência Escrita',
      processos: 'Processo Disciplinar',
      fecho_contas: 'Fecho de Contas',
      atribuicoes: 'Atribuição & Follow-Up',
      relatorios: 'Relatório',
      definicoes: 'Definições',
      suporte: 'Apoio Técnico',
      backoffice: 'Admin SaaS',
    },
    common: {
      languageLabel: 'Idioma',
      signOut: 'Terminar Sessão',
      signInWithGoogle: 'Entrar com Google',
      authenticating: 'A autenticar...',
      workspace: 'Espaço de Trabalho',
      myCompany: 'Minha Empresa',
      invitedTeam: 'Equipa Convidada',
      adminRole: 'Administrador',
      instructorRole: 'Instrutor',
      teamMemberRole: 'Membro de Equipa',
      lgtBadge: 'Conforme Legislação Laboral Vigente',
      save: 'Guardar',
      saving: 'A guardar...',
      saved: 'Guardado',
      cancel: 'Cancelar',
      close: 'Fechar',
      delete: 'Eliminar',
      confirmDelete: 'Confirmar Eliminação',
      edit: 'Editar',
      view: 'Visualizar',
      printA4: 'Imprimir',
      downloadPdf: 'Baixar PDF',
      downloadDocx: 'Baixar DOCX',
      exporting: 'A exportar...',
      copyText: 'Copiar Texto',
      copied: 'Copiado',
      notifyGmail: 'Notificar via Gmail',
      translateAi: 'Adaptar Idioma (IA)',
      translating: 'A adaptar juridicamente...',
      formattedPreview: 'Pré-visualização Formatada',
      editText: 'Editar Texto',
      all: 'Todos',
      allDepartments: 'Todos os Departamentos',
      mine: 'Meus Processos',
      byInstructor: 'Instrutor',
      search: 'Pesquisar',
      actions: 'Ações',
      status: 'Estado',
      date: 'Data',
      code: 'Código',
      employee: 'Trabalhador',
      department: 'Departamento',
      role: 'Função',
      phone: 'Contacto',
      email: 'Email',
      none: 'Nenhum',
      recordAudio: 'Gravar Áudio',
      stopAudio: 'Parar',
      uploadAudio: 'Carregar Áudio',
      transcribingAudio: 'A transcrever áudio...',
      signatureReady: 'Assinatura pronta',
      openMenu: 'Abrir menu lateral',
      closeMenu: 'Fechar menu',
    },
    login: {
      kicker: 'Plataforma Corporativa de RH & Compliance · Legislação Laboral Vigente',
      headline: 'Gestão disciplinar, documentos de RH e fecho de contas numa só plataforma.',
      subtitle:
        'Conduza processos disciplinares em 6 fases, emita 32 modelos oficiais de RH por texto, ficheiro ou voz e conte com um Sistema Offline Inteligente ligado à sua biblioteca de Legislação.',
      feature1Title: '6 Fases da Legislação Laboral Vigente',
      feature1Desc: 'Despacho, Convocatória, Entrevista, Acta, Relatório e Decisão Final.',
      feature2Title: 'Sistema Offline Inteligente, Voz & Legislação',
      feature2Desc: 'Lê textos, PDF/DOCX/XLSX e áudios, cruza a Legislação carregada e redige com naturalidade.',
      feature3Title: 'Fecho de Contas, Assinaturas & Exportação',
      feature3Desc: 'Cálculo legal em Kz, assinatura remota por e-mail e exportação PDF, DOCX e Excel.',
      panelTitle: 'Aceder à Plataforma',
      panelSubtitle: 'Inicie sessão ou crie a sua conta corporativa.',
      footerNote: 'Dados estritamente isolados por organização com controlo de acessos e auditoria.',
    },
    dashboard: {
      title: 'Painel Inicial',
      emitWarning: 'Emitir Advertência',
      newPd: 'Novo Processo Disciplinar',
      kpiEmployees: 'Trabalhadores',
      kpiActiveEmployees: 'ativos na base de dados',
      kpiActivePds: 'Processos em Curso',
      kpiCompletedTotal: 'concluídos · total',
      kpiWarnings: 'Advertências Escritas',
      kpiIssuedSigned: 'emitidas / assinadas',
      kpiCompliance: 'Conformidade — Legislação Laboral Vigente',
      allDeadlinesOk: 'Todos os prazos legais sob controlo',
      deadlineAlertsCount: 'alerta(s) de prazo legal',
      alertsTitle: 'Alertas de Prazos Legais — Conforme Legislação Laboral Vigente',
      recentPds: 'Processos Disciplinares Recentes',
      recentPdsSub: '',
      viewAll: 'Ver todos',
      emptyPdsTitle: 'Nenhum processo disciplinar registado',
      emptyPdsSub: 'Crie o primeiro processo disciplinar para iniciar a instrução.',
      loadEmployeesFirst: 'Carregar Trabalhadores Primeiro',
      colProcess: 'Processo',
      colWorkerInstructor: 'Trabalhador / Instrutor',
      colPhase: 'Fase',
      colProgress: 'Progresso',
      phaseChartTitle: 'Processos por Fase (Conforme Legislação Laboral Vigente)',
      phaseChartSub: '',
      chartLabelProcesses: 'Processos',
      recentWarnings: 'Últimas Advertências Escritas',
      manage: 'Gerir',
      emptyWarnings: 'Nenhuma advertência escrita registada.',
      openProcess: 'Abrir Processo',
      assignedTo: 'Instrutor',
      instructorsCount: 'instrutor(es)',
    },
    employees: {
      title: 'Dados dos Trabalhadores',
      subtitle: '',
      bulkImport: 'Importar em Massa',
      newEmployee: 'Novo Trabalhador',
      searchPlaceholder: 'Pesquisar por Nº mecanográfico, nome, função, BI...',
      emptyTitle: 'Ainda não existem trabalhadores registados',
      emptyFilteredTitle: 'Nenhum trabalhador encontrado',
      emptySub: 'Registe trabalhadores individualmente, importe a sua folha Excel/CSV usando o modelo integrado ou carregue exemplos.',
      emptyFilteredSub: 'Ajuste os critérios de pesquisa ou filtro para visualizar outros colaboradores.',
      addEmployee: 'Adicionar Trabalhador',
      importExcelCsv: 'Importar Excel / CSV',
      loadDemo: 'Carregar 4 Exemplos',
      colMec: 'Nº Mec.',
      colWorker: 'Trabalhador',
      colRoleDept: 'Função / Dept.',
      colAdmission: 'Admissão',
      colContact: 'Contacto',
      colHistory: 'Histórico',
      noRecords: 'Sem registos',
      modalCreateTitle: 'Registar Novo Trabalhador',
      modalEditTitle: 'Editar Ficha de Trabalhador',
      modalSubtitle: 'Dados essenciais para gestão laboral e procedimentos disciplinares (Conforme Legislação Laboral Vigente).',
      saveChanges: 'Guardar Alterações',
      registerEmployee: 'Registar Trabalhador',
      secIdentification: 'Identificação e Vínculo Laboral',
      secPersonal: 'Dados Pessoais, Documentação e Contactos',
      lblMec: 'Nº Mecanográfico *',
      lblFullName: 'Nome Completo *',
      lblAdmission: 'Data de Admissão',
      lblRole: 'Função',
      lblCategory: 'Categoria Profissional',
      lblDepartment: 'Departamento',
      lblContractType: 'Tipo de Contrato',
      lblStatus: 'Estado do Vínculo',
      lblMaritalStatus: 'Estado Civil',
      lblPhone: 'Contacto Telefónico',
      lblEmail: 'Email',
      lblBi: 'Bilhete de Identidade (BI)',
      lblNif: 'NIF',
      lblInss: 'Nº Segurança Social (INSS)',
      lblWorkLocation: 'Local de Trabalho',
      lblSupervisor: 'Superior Hierárquico',
      lblBaseSalary: 'Salário Base (AOA)',
      lblAddress: 'Morada de Residência',
      lblNotes: 'Observações Relevantes',
      sheetTitlePrefix: 'Ficha do Trabalhador',
      newWarningAction: 'Nova Advertência Escrita',
      startPdAction: 'Instaurar Processo Disciplinar',
      bulkTitle: 'Importação em Massa de Trabalhadores',
      bulkSubtitle: 'Descarregue o modelo oficial (.xlsx ou .csv), preencha e carregue para importar até 200 colaboradores de uma vez.',
      bulkStep1: '1. Descarregar Modelo Oficial',
      bulkStep2: '2. Carregar Ficheiro Preenchido (.xlsx / .csv)',
      downloadExcelTemplate: 'Modelo Excel (.xlsx)',
      downloadCsvTemplate: 'Modelo CSV (.csv)',
      selectFile: 'Selecionar Ficheiro',
      confirmImport: 'Confirmar Importação',
      importing: 'A importar...',
      deleteTitle: 'Eliminar Trabalhador',
      deleteConfirmText: 'Pretende eliminar permanentemente a ficha deste trabalhador?',
    },
    warnings: {
      title: 'Advertência Escrita',
      subtitle: '',
      newWarning: 'Nova Advertência Escrita',
      templatesTitle: 'Modelos de Advertência (Conforme Legislação Laboral Vigente)',
      templatesSub: '',
      searchPlaceholder: 'Pesquisar por código, trabalhador, modelo...',
      emptyTitle: 'Nenhuma advertência escrita registada',
      emptySub: 'Seleccione um modelo ou clique em «Nova Advertência Escrita».',
      emptyNoEmpSub: 'Registe primeiro trabalhadores em Dados dos Trabalhadores.',
      colCode: 'Código',
      colWorker: 'Trabalhador',
      colTemplate: 'Modelo / Tipologia',
      colSeverity: 'Gravidade',
      colDate: 'Data',
      colStatus: 'Estado',
      generateAi: 'Gerar Advertência Formatada (IA)',
      generatingAi: 'A redigir advertência...',
      saveAndEmit: 'Guardar e Emitir A4',
      saveDraft: 'Guardar Rascunho',
      officialTextTitle: 'Documento Oficial da Advertência Escrita',
      officialTextSub: '',
      modalNewTitle: 'Nova Advertência Escrita',
      modalEditTitle: 'Editar Advertência Escrita',
      lblWorker: 'Trabalhador *',
      selectWorker: 'Selecionar trabalhador...',
      lblTemplate: 'Modelo de Infração',
      lblSeverity: 'Gravidade',
      lblInfractionDate: 'Data da Infração',
      lblIssuedDate: 'Data de Emissão',
      lblStatus: 'Estado',
      lblLegalBasis: 'Enquadramento Legal (Conforme Legislação Laboral Vigente)',
      lblSummary: 'Descrição dos Factos (Texto ou Áudio) *',
      summaryPlaceholder: 'Descreva a ocorrência, datas, horas e impacto...',
      emptyPreviewHint: 'Clique no botão acima para gerar o documento.',
      deleteTitle: 'Eliminar Advertência Escrita',
      deleteConfirmText: 'Pretende eliminar definitivamente esta advertência escrita?',
    },
    processes: {
      title: 'Processos Disciplinares (PD)',
      subtitle: '',
      openNewPd: 'Instaurar Processo Disciplinar',
      conductPd: 'Conduzir PD',
      instructorLabel: 'Instrutor do Processo',
      instructorDefaultHint: 'Padrão: Utilizador Atual',
      assignedFilterAll: 'Todos os Processos',
      assignedFilterMine: 'Atribuídos a Mim',
      searchPlaceholder: 'Pesquisar por código PD, trabalhador, instrutor, categoria...',
      emptyTitle: 'Nenhum processo disciplinar encontrado',
      emptySub: 'Inicie um novo procedimento disciplinar com o utilizador atual como instrutor padrão ou delegue a um membro da equipa.',
      emptyNoEmpSub: 'Adicione primeiro trabalhadores em Dados dos Trabalhadores para poder instaurar um Processo Disciplinar.',
      colCode: 'Código',
      colAccused: 'Trabalhador Arguido',
      colInfractionInstructor: 'Infração / Instrutor',
      colPhase: 'Fase Atual',
      colProgress: 'Progresso',
      colStatus: 'Estado',
      generatePhaseAi: 'Gerar Documento Formatado (IA)',
      generatingPhaseAi: 'A redigir documento...',
      savePhase: 'Guardar Fase',
      saveAndAdvance: 'Guardar e Avançar Fase',
      completePd: 'Concluir Processo Disciplinar',
      emitA4: 'Emitir / Baixar (PDF & DOCX)',
      backToList: 'Voltar à lista de processos',
      readOnlyNotice: 'Modo de visualização: apenas o instrutor atribuído ou o Administrador podem editar este processo.',
      deadlinePrescription: 'Caducidade de Instauração (Conforme Legislação Laboral Vigente)',
      deadlineConvocation: 'Antecedência da Convocatória',
      deadlineDecision: 'Prazo de Decisão Pós-Entrevista',
      prescriptionOpened: 'Abertura instaurada dentro do registo',
      defineKnowledgeDate: 'Definir data de conhecimento',
      knowledgeDateLabel: 'Conhecimento',
      pendingSchedule: 'Pendente de agendamento',
      compliantDays: 'Conforme',
      attentionDays: 'Atenção: prazo insuficiente',
      awaitingInterview: 'Aguarda realização da entrevista',
      withinDeadline: 'Dentro do prazo',
      deadlineExceeded: 'Prazo excedido',
      measureLabel: 'Medida',
      measurePending: 'Por deliberar',
      workingDays: 'dias úteis',
      days: 'dias',
      lblInfractionDate: 'Data da Infração',
      lblKnowledgeDate: 'Data de Conhecimento',
      lblPreventiveSuspension: 'Aplicar suspensão preventiva durante a instrução (Conforme Legislação Laboral Vigente)',
      lblFactsInput: 'Relato dos Factos (Escrito ou Áudio)',
      lblConvocationDate: 'Data da Convocatória',
      lblInterviewDate: 'Data da Entrevista',
      lblInterviewTime: 'Hora da Entrevista',
      lblInterviewLocation: 'Local da Entrevista',
      lblChargeDetails: 'Detalhamento de Factos / Provas para Nota de Culpa',
      lblWorkerPresent: 'Trabalhador compareceu à entrevista disciplinar',
      lblAccompaniedBy: 'Acompanhante (Representante Sindical / Colega)',
      lblInterviewNotes: 'Declarações da Entrevista (Texto ou Áudio)',
      lblFinalMeasure: 'Medida Disciplinar Proposta / Aplicada (Conforme Legislação Laboral Vigente)',
      selectMeasure: 'Selecionar medida disciplinar...',
      lblDecisionDate: 'Data da Decisão / Comunicação',
      lblAdditionalReasoning: 'Fundamentação Adicional ou Parecer (Texto ou Áudio)',
      lblExtraAiNotes: 'Instruções Adicionais para a IA (Opcional)',
      emptyPreviewHint: 'Clique no botão acima para gerar o documento.',
      modalNewSubtitle: 'O instrutor é designado na geração do Despacho Disciplinar.',
      lblWorkerAccused: 'Trabalhador Arguido *',
      lblCategory: 'Categoria da Infração Disciplinar (Conforme Legislação Laboral Vigente)',
      lblSuspensionOpening: 'Determinar suspensão preventiva no Despacho de Abertura',
      lblInitialFacts: 'Relato Inicial dos Factos (Escrito ou Áudio) *',
      meDefaultTag: 'Eu · Padrão',
      deleteConfirmText: 'Pretende eliminar definitivamente este processo disciplinar?',
      phases: {
        abertura: {
          short: 'Despacho de Abertura',
          title: '01. Despacho de Abertura do Processo Disciplinar',
          subtitle: 'Instauração formal, verificação de tempestividade e designação do Instrutor.',
          lgtNote: 'Prazo (Conforme Legislação Laboral Vigente): instaurar até 22 dias úteis após conhecimento da infração.',
        },
        convocatoria: {
          short: 'Convocatória',
          title: '02. Convocatória e Nota de Culpa',
          subtitle: 'Notificação escrita com factos imputados, data/hora/local e direitos de defesa.',
          lgtNote: 'Prazo (Conforme Legislação Laboral Vigente): antecedência mínima de 3 dias úteis antes da entrevista.',
        },
        entrevista: {
          short: 'Guião da Entrevista',
          title: '03. Guião da Entrevista Disciplinar',
          subtitle: 'Guião técnico, presença, acompanhante e declarações (texto ou áudio).',
          lgtNote: 'Garantia (Conforme Legislação Laboral Vigente): audição obrigatória com direito a acompanhante de confiança.',
        },
        acta: {
          short: 'Acta de Entrevista',
          title: '04. Emissão da Acta de Entrevista',
          subtitle: 'Formalização oficial das declarações em audiência para assinatura.',
          lgtNote: 'Prova documental essencial do princípio do contraditório.',
        },
        relatorio: {
          short: 'Relatório do PD',
          title: '05. Relatório Final do Processo Disciplinar',
          subtitle: 'Análise probatória, auditoria de compliance e proposta fundamentada de medida.',
          lgtNote: 'Fundamentação jurídica e proporcionalidade conforme a Legislação Laboral Vigente.',
        },
        decisao: {
          short: 'Decisão Final',
          title: '06. Comunicação da Decisão Final',
          subtitle: 'Notificação formal da deliberação ao trabalhador e encerramento.',
          lgtNote: 'Prazo (Conforme Legislação Laboral Vigente): comunicar por escrito até 30 dias após a entrevista.',
        },
      },
      concludedPhase: 'Concluído',
    },
    reports: {
      title: 'Relatórios & Auditoria',
      subtitle: '',
      exportExcel: 'Exportar Excel (.xlsx)',
      generateAiReport: 'Gerar Relatório Executivo IA',
      generatingReport: 'A gerar parecer...',
      periodAll: 'Todo o Histórico',
      period30d: 'Últimos 30 dias',
      period90d: 'Últimos 90 dias',
      periodYear: 'Ano Atual',
      kpiTotalOccurrences: 'Total de Ocorrências',
      kpiWarningsPeriod: 'Advertências no Período',
      kpiPdsPeriod: 'Processos Disciplinares',
      kpiDismissals: 'Despedimentos / Sanções Graves',
      chartDeptTitle: 'Incidência por Departamento',
      chartDeptSub: '',
      chartDeptEmpty: 'Sem ocorrências no período selecionado.',
      chartMeasuresTitle: 'Medidas Disciplinares Aplicadas',
      chartMeasuresSub: '',
      chartMeasuresEmpty: 'Sem processos disciplinares no período.',
      topCategoriesTitle: 'Principais Tipologias de Infrações Registadas',
      aiReportTitle: 'Relatório Executivo de Compliance (Conforme Legislação Laboral Vigente)',
      aiReportSub: '',
      aiReportEmptyHint: 'Gere o relatório executivo para consolidar os indicadores disciplinares.',
      seriesWarnings: 'Advertências',
      seriesProcesses: 'Processos (PD)',
      noDecisionYet: 'Em Instrução / Sem Decisão',
    },
    settings: {
      title: 'Definições',
      subtitle: '',
      saveSettings: 'Guardar Definições',
      saved: 'Definições guardadas',
      companySection: 'Dados da Entidade Empregadora',
      teamSection: 'Equipa & Instrutores',
      teamSubtitle: '',
      addInstructor: 'Membro de Equipa',
      noInstructors: 'Nenhum instrutor adicional registado.',
      mySignatureSection: 'A Minha Assinatura Digital',
      mySignatureSubtitle: '',
      saveMySignature: 'Guardar a Minha Assinatura',
      mySignatureSaved: 'Assinatura guardada',
      identitySection: 'Logotipo, Assinatura Institucional e Carimbo Oficial',
      complianceSection: 'Numeração Automática e Prazos Legais (Conforme Legislação Laboral Vigente)',
      lblMyName: 'O Meu Nome',
      lblMyTitle: 'Cargo / Qualidade na Instrução',
      lblMySignature: 'Assinatura Digital (Desenhar ou Carregar PNG)',
      lblCompanyName: 'Denominação Social da Empresa',
      lblNif: 'NIF',
      lblCity: 'Cidade / Província',
      lblAddress: 'Endereço da Sede',
      lblPhone: 'Telefone',
      lblEmail: 'Email Institucional / Compliance',
      lblWebsite: 'Website',
      lblLegalRep: 'Representante Legal / Direção',
      lblLegalRepRole: 'Cargo do Representante',
      lblDefaultInstructor: 'Instrutor Institucional Padrão',
      lblLogo: 'Logotipo da Empresa',
      lblCorpSignature: 'Assinatura do Representante Legal da Empresa (Ex.: CEO ou DG)',
      lblStamp: 'Carimbo Oficial da Empresa',
      lblStampText: 'Texto do Carimbo Digital (Fallback)',
      lblWarningPrefix: 'Prefixo de Advertências',
      lblPdPrefix: 'Prefixo de Processos (PD)',
      lblNextWarning: 'Próximo N.º Advertência',
      lblNextPd: 'Próximo N.º Processo',
      lblPrescriptionDays: 'Caducidade Instauração (dias úteis)',
      lblConvocationMinDays: 'Antecedência Convocatória (dias úteis)',
      lblDecisionMaxDays: 'Prazo Máx. Decisão (dias)',
      uploadImage: 'Carregar Imagem',
      clearSignature: 'Limpar',
      drawHere: 'Desenhe a assinatura aqui',
      memberModalAdd: 'Adicionar Membro de Equipa',
      memberModalEdit: 'Editar Membro de Equipa',
      lblMemberName: 'Nome Completo *',
      lblMemberEmail: 'Email Google do Membro *',
      lblMemberRole: 'Perfil de Acesso',
      lblMemberTitle: 'Cargo / Função',
      lblMemberDept: 'Departamento',
      lblMemberActive: 'Membro ativo (com acesso ao espaço de trabalho)',
      lblMemberSignature: 'Assinatura Digital do Instrutor',
      activeLabel: 'Ativo',
      inactiveLabel: 'Inativo',
      hasSignatureLabel: 'Com assinatura',
      noSignatureLabel: 'Sem assinatura',
      adminOnlyNotice: 'Apenas o Administrador pode alterar os dados institucionais da empresa e gerir a lista de instrutores.',
    },
    gmail: {
      modalTitle: 'Enviar Notificação Oficial via Gmail',
      modalSubtitle: 'Reveja os destinatários e o conteúdo antes de confirmar o envio a partir da sua conta Gmail.',
      connectNeeded: 'Para enviar e-mails diretamente pelo Gmail, autorize o acesso à sua conta Google nesta sessão.',
      connectButton: 'Ligar Gmail com Google',
      recipientsLabel: 'Destinatários sugeridos',
      extraRecipientsLabel: 'Outros destinatários (separados por vírgula)',
      subjectLabel: 'Assunto do E-mail',
      messageLabel: 'Mensagem da Notificação',
      confirmNotice: 'Confirmação obrigatória: este e-mail será enviado em seu nome através do Gmail para os destinatários listados acima.',
      confirmSend: 'Confirmar e Enviar via Gmail',
      sending: 'A enviar pelo Gmail...',
      sentSuccess: 'Notificação enviada com sucesso via Gmail.',
    },
    document: {
      previewSub: 'Documento oficial A4 pronto para impressão ou download em PDF e Word (.docx)',
      reference: 'Referência',
      date: 'Data',
      employerSign: 'Pela Entidade Empregadora',
      instructorSign: 'O Instrutor do Processo',
      workerReceipt: 'Receção e Tomada de Conhecimento pelo Trabalhador',
      receivedCopyOn: 'Recebi cópia em: ____ / ____ / ________',
      legalFooter: 'Documento emitido em conformidade com a Legislação Laboral Vigente.',
    },
    assignments: {
      title: 'Atribuição de Processos & Follow-Up',
      subtitle: '',
      newFollowUp: 'Registar Follow-Up',
      nominateInstructor: 'Membro de Equipa',
      reassignInstructor: 'Reatribuir Instrutor',
      kpiInstructors: 'Instrutores Ativos',
      kpiInstructorsSub: 'membros aptos para instrução',
      kpiAssignedCases: 'Processos em Instrução',
      kpiAssignedCasesSub: 'casos ativos sob acompanhamento',
      kpiPendingFollowUps: 'Follow-Ups Pendentes',
      kpiOverdueCount: 'em atraso',
      kpiNoOverdue: 'sem atrasos registados',
      kpiCompletionRate: 'Taxa de Cumprimento',
      kpiCompletedCount: 'follow-ups concluídos',
      tabPortfolio: 'Carteira & Atribuições',
      tabAgenda: 'Agenda de Follow-Up',
      tabTeam: 'Equipa de Instrutores',
      workloadTitle: 'Carga Processual por Instrutor',
      workloadSub: 'Clique num instrutor para filtrar os respetivos processos atribuídos e pendências.',
      workloadAllInstructors: 'Ver Todos os Instrutores',
      activeCasesShort: 'ativos',
      pendingShort: 'pendentes',
      overdueShort: 'em atraso',
      colProcessWorker: 'Processo / Trabalhador',
      colAssignedInstructor: 'Instrutor Designado',
      colPhaseProgress: 'Fase & Progresso',
      colNextFollowUp: 'Último / Próximo Follow-Up',
      noFollowUpYet: 'Sem follow-up registado',
      overdueTag: 'Em atraso',
      dueTodayTag: 'Vence hoje',
      logFollowUp: 'Follow-Up',
      remindGmail: 'Cobrar via Gmail',
      reassignAction: 'Reatribuir',
      emptyPortfolioTitle: 'Nenhum processo disciplinar neste filtro',
      emptyPortfolioSub: 'Altere o filtro de instrutor ou instaure um novo Processo Disciplinar para iniciar o acompanhamento.',
      emptyAgendaTitle: 'Nenhum follow-up ou diligência registada',
      emptyAgendaSub: 'Registe acompanhamentos periódicos, diligências ou cobranças para controlar cada etapa dos instrutores.',
      filterAllTypes: 'Todos os Tipos',
      filterAllPriorities: 'Todas as Prioridades',
      markInProgress: 'Em Andamento',
      markCompleted: 'Concluir',
      reopenTask: 'Reabrir',
      modalReassignTitle: 'Indicar / Reatribuir Instrutor do Processo',
      modalReassignSub: 'A alteração fica registada automaticamente no histórico de acompanhamento do processo.',
      lblCurrentInstructor: 'Instrutor Atual',
      lblNewInstructor: 'Novo Instrutor Designado *',
      lblHandoffNotes: 'Orientações / Motivo da Atribuição',
      handoffPlaceholder: 'Indique instruções específicas, prioridade ou motivo da transferência de instrução...',
      lblNextFollowUpDate: 'Data do Próximo Follow-Up (Opcional)',
      lblNotifyNewInstructor: 'Abrir notificação Gmail ao novo instrutor após guardar',
      confirmReassign: 'Confirmar Atribuição',
      modalFollowUpNewTitle: 'Registar Acompanhamento / Follow-Up',
      modalFollowUpEditTitle: 'Editar Acompanhamento / Follow-Up',
      modalFollowUpSub: 'Documente diligências, pontos de situação ou cobranças ligadas ao processo disciplinar.',
      lblSelectProcess: 'Processo Disciplinar *',
      lblEntryType: 'Tipo de Registo',
      lblFollowUpTitle: 'Assunto / Diligência *',
      followUpTitlePlaceholder: 'Ex.: Confirmar entrega da convocatória e assinatura de receção',
      lblFollowUpNotes: 'Detalhes, Parecer ou Próximos Passos',
      followUpNotesPlaceholder: 'Registe o ponto de situação do instrutor, evidências pendentes ou orientações...',
      lblDueDate: 'Prazo / Data do Follow-Up',
      lblPriority: 'Prioridade',
      lblResponsible: 'Responsável (Instrutor)',
      saveFollowUp: 'Guardar Follow-Up',
      teamDirectoryTitle: 'Gestão da Equipa & Instrutores',
      teamDirectorySub: 'Adicione membros à equipa da app, defina perfis, menus autorizados, assinaturas digitais e controle o estado de acesso.',
      colInstructor: 'Instrutor / Email',
      colDeptRole: 'Perfil / Departamento',
      colCaseload: 'Processos Ativos',
      colFollowUps: 'Follow-Ups Abertos',
      colSignature: 'Assinatura',
      timelineTitle: 'Histórico de Atribuição & Follow-Up',
      timelineSub: 'Registo cronológico de indicações de instrutor, diligências e cobranças deste processo.',
      timelineEmpty: 'Ainda não existem registos de follow-up para este processo.',
      recordedBy: 'Registado por',
      dueLabel: 'Prazo',
      completedLabel: 'Concluído em',
      deleteFollowUpConfirm: 'Pretende eliminar este registo de follow-up?',
      dashboardPendingTitle: 'Acompanhamentos & Follow-Ups Pendentes',
      dashboardPendingSub: 'Diligências atribuídas aos instrutores que requerem seguimento.',
      openAssignmentsCenter: 'Gerir Atribuições & Follow-Up',
    },
    pwa: {
      installApp: 'Instalar Aplicação (PWA)',
      installedLabel: 'Aplicação instalada',
      installHint: 'Acesso rápido e notificações de prazos',
      iosModalTitle: 'Instalar Lexylabora no iOS',
      iosModalSub: 'Adicione ao ecrã inicial para acesso nativo e alertas.',
      iosStep1: 'Toque no botão Partilhar na barra do Safari.',
      iosStep2: 'Deslize e escolha "Adicionar ao Ecrã Inicial".',
      iosStep3: 'Confirme tocando em "Adicionar" no canto superior direito.',
      offlineBanner: 'Modo offline ativo — as alterações serão sincronizadas assim que a ligação regressar.',
      onlineRestored: 'Ligação à internet restabelecida. Dados sincronizados.',
    },
    notifications: {
      centerTitle: 'Central de Notificações',
      centerSubtitle: 'Alertas automáticos de prazos da Legislação Laboral Vigente e acompanhamentos.',
      unreadCount: 'por ler',
      allCaughtUp: 'Todos os alertas estão lidos',
      emptyTitle: 'Sem alertas ativos neste filtro',
      emptySub: 'Todos os prazos legais da Legislação Laboral Vigente e follow-ups encontram-se em conformidade.',
      markAllRead: 'Marcar lidas',
      pushTitle: 'Notificações Push do Sistema',
      pushEnabled: 'Ativas — alertas de prazos e entrevistas em tempo real',
      pushDisabled: 'Desativadas — ative para receber alertas no dispositivo',
      pushBlocked: 'Bloqueadas no navegador — permita nas definições do site',
      pushUnsupported: 'Este navegador não suporta notificações Push nativas',
      enablePush: 'Ativar Push',
      disablePush: 'Pausar',
      sendTest: 'Testar notificação Push & Toast',
      testSentTitle: 'Notificação Push Lexylabora Ativa',
      testSentBody: 'Os alertas de prazos da Legislação Laboral Vigente, entrevistas e follow-ups estão operacionais neste dispositivo.',
      openAction: 'Abrir',
      filterAll: 'Todos',
      filterCritical: 'Críticos',
      filterDeadlines: 'Prazos LGT',
      filterFollowUps: 'Follow-Ups',
      pushEnabledToastTitle: 'Notificações Push ativadas',
      pushEnabledToastBody: 'Receberá alertas automáticos de caducidade, convocatórias, entrevistas e follow-ups.',
      pushDeniedToastTitle: 'Permissão Push bloqueada',
      pushDeniedToastBody: 'Ative as notificações nas definições do navegador para receber alertas do sistema.',
      digestTitle: 'Alertas de Compliance e Prazos',
      digestBody: 'Existem {count} alerta(s) ativo(s) de prazos da Legislação Laboral Vigente e acompanhamentos pendentes.',
      newAssignmentTitle: 'Novo Processo Disciplinar Atribuído',
      newFollowUpTitle: 'Novo Follow-Up Registado',
      catPrescription: 'Caducidade (Legislação Laboral Vigente)',
      catConvocation: 'Prazo de Convocatória',
      catInterview: 'Entrevista Disciplinar',
      catDecision: 'Prazo de Decisão Final',
      catFollowUp: 'Follow-Up / Diligência',
      catAssignment: 'Atribuição de Processo',
      prescriptionExpiredBody: '{employee}: {elapsed} dias úteis decorridos desde o conhecimento (limite legal: {limit} dias úteis).',
      prescriptionSoonBody: '{employee}: restam apenas {remaining} dia(s) útil(eis) para instaurar o Despacho de Abertura.',
      convocationShortBody: '{employee}: apenas {gap} dia(s) útil(eis) entre convocatória e entrevista (mínimo legal: {min}).',
      interviewTodayBody: 'Entrevista disciplinar com {employee} agendada para hoje às {time}.',
      interviewSoonBody: 'Entrevista disciplinar com {employee} agendada dentro de {days} dia(s) ({date}).',
      decisionExpiredBody: '{employee}: decorreram {elapsed} dias após a entrevista (limite legal: {limit} dias).',
      decisionSoonBody: '{employee}: restam {remaining} dia(s) para comunicar a Decisão Final.',
      followUpOverdueBody: '"{title}" ({assignee}) venceu em {date} e continua pendente.',
      followUpTodayBody: '"{title}" ({assignee}) tem prazo para hoje.',
    },
    themes: {
      label: 'Tema',
      popoverTitle: 'Aparência & Temas',
      popoverSubtitle: 'Escolha a paleta de cores e o modo de visualização.',
      settingsTitle: 'Aparência & Temas da Plataforma',
      settingsSubtitle: 'Personalize o tema visual da aplicação (Claro, Escuro, Vermelho, Amarelo, Verde ou Roxo). Os documentos oficiais A4 mantêm sempre o papel branco.',
      darkSurfaceToggle: 'Superfície Escura',
      switchToDark: 'Ativar Modo Escuro',
      switchToLight: 'Ativar Modo Claro',
      presets: {
        light: 'Claro',
        dark: 'Escuro',
        red: 'Vermelho',
        amber: 'Amarelo',
        emerald: 'Verde',
        violet: 'Roxo',
      },
    },
    lexina: {
      launcherLabel: 'Conversar com a Lexxina',
      subtitle: 'Assistente Laboral & App · Pesquisa Web',
      webBadge: 'Web ativa',
      greetingNamed: 'Olá, {name}! Sou a Lexxina.',
      greetingGeneric: 'Olá! Sou a Lexxina.',
      introBody:
        'Tenho acesso em tempo real a todos os dados e menus da sua plataforma e também pesquiso na internet legislação laboral atualizada de Angola (Conforme Legislação Laboral Vigente, decretos, INSS, IRT e jurisprudência). Em que posso ajudar hoje?',
      suggestionsLabel: 'Experimente perguntar',
      prompt1: 'Faz um resumo dos processos ativos, prazos críticos e follow-ups pendentes.',
      prompt2: 'O que diz a Legislação Laboral Vigente de Angola sobre os prazos do processo disciplinar e despedimento?',
      prompt3: 'Quais trabalhadores registados têm advertências ou processos disciplinares?',
      prompt4: 'Explica passo a passo como emitir uma convocatória, baixar em DOCX e notificar por Gmail.',
      inputPlaceholder: 'Fale com a Lexxina sobre processos, trabalhadores, menus ou leis...',
      listeningPlaceholder: 'A ouvir a sua voz...',
      thinking: 'Lexxina está a consultar os dados da app e a legislação...',
      sourcesLabel: 'Fontes consultadas na web',
      clearChat: 'Limpar conversa',
      expand: 'Expandir janela',
      collapse: 'Reduzir janela',
      close: 'Fechar Lexxina',
      send: 'Enviar mensagem',
      copyReply: 'Copiar resposta',
      startVoice: 'Falar por voz',
      stopVoice: 'Parar gravação',
      errorGeneric: 'Não foi possível obter resposta da Lexxina neste momento. Tente novamente.',
    },
    lexinaSettings: {
      tabGeneral: 'Empresa, Equipa & Compliance',
      tabCompany: 'Empresa & Marca',
      tabTeam: 'Equipa & Assinaturas',
      tabCompliance: 'Compliance & Numeração',
      tabAppearance: 'Aparência & Temas',
      tabLexina: 'Gestão da Lexxina',
      title: 'Gestão da Assistente Lexxina',
      subtitle: 'Personalize a foto do botão da Lexxina, escolha o motor de inteligência, controle o acesso aos dados e a pesquisa legislativa.',
      activeEngineLabel: 'Motor ativo',
      enableWidget: 'Ativar assistente Lexxina na plataforma',
      enableWidgetDesc: 'Mostra o botão flutuante da Lexxina em todos os menus da aplicação.',
      avatarSectionTitle: 'Foto do Botão da Lexxina',
      avatarSectionDesc: 'Carregue uma foto ou avatar personalizado para aparecer no botão flutuante e no cabeçalho do chat da Lexxina para toda a organização.',
      avatarUploadBtn: 'Carregar Foto',
      avatarRemoveBtn: 'Remover Foto',
      avatarSaved: 'Foto da Lexxina atualizada',
      avatarAdminOnly: 'Apenas o Administrador da organização pode alterar a foto da Lexxina.',
      chooseEngineTitle: 'Motor de Inteligência da Lexxina',
      option1Label: '1.ª Opção',
      modeGeminiTitle: 'Ligar ao Google Gemini',
      modeGeminiDesc: 'Conversação natural avançada com acesso em tempo real à pesquisa Google para legislação angolana e leitura completa dos menus da app.',
      tierLabel: 'Plano do Gemini',
      tierFreeTitle: 'Plano Gratuito',
      tierFreeDesc: 'Resposta rápida e económica com raciocínio equilibrado e pesquisa web integrada.',
      tierPaidTitle: 'Plano Pago (Raciocínio Profundo)',
      tierPaidDesc: 'Máxima profundidade analítica para casos disciplinares complexos e enquadramento jurídico detalhado.',
      geminiSecretsNote: 'O Google Gemini já está ligado através do servidor seguro da plataforma — não precisa de introduzir chaves no navegador.',
      option2Label: '2.ª Opção',
      modeNativeTitle: 'Configuração da Lexxina da App',
      modeNativeDesc: 'Motor nativo integrado na Lexylabora que consulta diretamente os seus processos, trabalhadores, prazos e a base da Legislação Laboral Vigente sem precisar de API externa.',
      nativeStatusReady: 'Integrado · Sem API externa',
      nativeFeaturesNote: 'Funciona imediatamente sem custos de API, analisa prazos críticos e trabalhadores em tempo real e pode consultar fontes públicas na web quando ativado.',
      option3Label: '3.ª Opção',
      modeExternalTitle: 'Ligar a Outras IAs (ChatGPT, Claude, DeepSeek e Outros)',
      modeExternalDesc: 'Conecte a Lexxina a fornecedores externos como OpenAI (ChatGPT), Anthropic (Claude), DeepSeek, Mistral, Groq, Grok (xAI), OpenRouter, Perplexity ou qualquer servidor compatível com OpenAI.',
      providerLabel: 'Fornecedor de IA',
      modelLabel: 'Modelo',
      customModelLabel: 'ID do modelo personalizado (opcional)',
      customModelPlaceholder: 'Ex.: gpt-4o-mini, claude-3-5-sonnet-latest, llama-3.3-70b...',
      customBaseUrlLabel: 'URL Base da API (HTTPS)',
      customBaseUrlPlaceholder: 'https://api.groq.com/openai/v1',
      externalSecretsNote: 'Configure aqui o fornecedor, modelo e URL. Por segurança da plataforma, a chave secreta ({envVar}) é lida exclusivamente no ambiente seguro do servidor.',
      serverReady: 'Configurado no servidor',
      serverNotConfigured: 'Chave pendente no servidor',
      refreshStatus: 'Atualizar estado',
      behaviorTitle: 'Privacidade, Dados & Estilo de Conversa',
      behaviorSubtitle: 'Defina o que a Lexxina pode consultar e como deve comunicar com a sua equipa.',
      allowAppData: 'Acesso completo aos dados da aplicação',
      allowAppDataDesc: 'Permite à Lexxina consultar trabalhadores, processos, advertências, follow-ups e prazos críticos.',
      allowWebSearch: 'Pesquisa na internet para leis atualizadas',
      allowWebSearchDesc: 'Permite verificar alterações à Lei Geral do Trabalho, decretos e referências legais atualizadas.',
      responseStyleLabel: 'Estilo de resposta',
      styleHuman: 'Natural e humano',
      styleHumanDesc: 'Caloroso, claro e prático, como uma colega especialista em RH.',
      styleLegal: 'Técnico jurídico',
      styleLegalDesc: 'Focado em rigor normativo, artigos da Legislação Laboral Vigente e fundamentação.',
      styleExecutive: 'Executivo e direto',
      styleExecutiveDesc: 'Resumos objetivos em tópicos curtos para decisão rápida.',
      testConnection: 'Testar ligação da Lexxina',
      testing: 'A testar ligação...',
      testSuccess: 'Ligação validada com sucesso',
      testFailed: 'Falha ao testar ligação',
      autoSavedNote: 'Alterações guardadas automaticamente',
      openLexinaSettings: 'Gerir motor da Lexxina',
      engineShortGeminiFree: 'Gemini · Gratuito',
      engineShortGeminiPaid: 'Gemini · Pago',
      engineShortNative: 'Lexxina da App',
    },
    enums: {
      employeeStatus: { Ativo: 'Ativo', Suspenso: 'Suspenso', Cessado: 'Cessado' },
      warningStatus: { Rascunho: 'Rascunho', Emitida: 'Emitida', Assinada: 'Assinada', Arquivada: 'Arquivada', Cancelada: 'Cancelada', Anulada: 'Anulada' },
      warningSeverity: { Leve: 'Leve', Moderada: 'Moderada', Grave: 'Grave' },
      pdStatus: { 'Em Curso': 'Em Curso', Suspenso: 'Suspenso', Concluído: 'Concluído', Arquivado: 'Arquivado', Cancelado: 'Cancelado', Anulado: 'Anulado' },
      maritalStatus: {
        'Solteiro(a)': 'Solteiro(a)',
        'Casado(a)': 'Casado(a)',
        'Divorciado(a)': 'Divorciado(a)',
        'Viúvo(a)': 'Viúvo(a)',
        'União de Facto': 'União de Facto',
      },
      contractType: {
        'Tempo Indeterminado': 'Tempo Indeterminado',
        'Tempo Determinado': 'Tempo Determinado',
        Estágio: 'Estágio',
        'Comissão de Serviço': 'Comissão de Serviço',
      },
      followUpType: {
        Atribuição: 'Atribuição',
        Acompanhamento: 'Acompanhamento',
        Diligência: 'Diligência',
        Cobrança: 'Cobrança',
        Conclusão: 'Conclusão',
      },
      followUpPriority: { Normal: 'Normal', Alta: 'Alta', Urgente: 'Urgente' },
      followUpStatus: { Pendente: 'Pendente', 'Em Andamento': 'Em Andamento', Concluído: 'Concluído' },
    },
  },

  en: {
    nav: {
      inicio: 'Dashboard',
      base_dados: 'Employee Data',
      portal_trabalhador: 'Worker Portal',
      documentos: 'HR Documents',
      advertencias: 'Written Warning',
      processos: 'Disciplinary Proceedings',
      fecho_contas: 'Final Settlement',
      atribuicoes: 'Assignments & Follow-Up',
      relatorios: 'Reports',
      definicoes: 'Settings',
      suporte: 'Technical Support',
      backoffice: 'SaaS Admin',
    },
    common: {
      languageLabel: 'Language',
      signOut: 'Sign Out',
      signInWithGoogle: 'Sign in with Google',
      authenticating: 'Signing in...',
      workspace: 'Workspace',
      myCompany: 'My Company',
      invitedTeam: 'Invited Team',
      adminRole: 'Administrator',
      instructorRole: 'Investigator',
      teamMemberRole: 'Team Member',
      lgtBadge: 'In Accordance with Applicable Labour Legislation',
      save: 'Save',
      saving: 'Saving...',
      saved: 'Saved',
      cancel: 'Cancel',
      close: 'Close',
      delete: 'Delete',
      confirmDelete: 'Confirm Deletion',
      edit: 'Edit',
      view: 'View',
      printA4: 'Print',
      downloadPdf: 'Download PDF',
      downloadDocx: 'Download DOCX',
      exporting: 'Exporting...',
      copyText: 'Copy Text',
      copied: 'Copied',
      notifyGmail: 'Notify via Gmail',
      translateAi: 'Legal Adapt (AI)',
      translating: 'Adapting legally...',
      formattedPreview: 'Formatted Preview',
      editText: 'Edit Text',
      all: 'All',
      allDepartments: 'All Departments',
      mine: 'Assigned to Me',
      byInstructor: 'Investigator',
      search: 'Search',
      actions: 'Actions',
      status: 'Status',
      date: 'Date',
      code: 'Code',
      employee: 'Employee',
      department: 'Department',
      role: 'Role',
      phone: 'Contact',
      email: 'Email',
      none: 'None',
      recordAudio: 'Record Audio',
      stopAudio: 'Stop',
      uploadAudio: 'Upload Audio',
      transcribingAudio: 'Transcribing audio...',
      signatureReady: 'Signature ready',
      openMenu: 'Open sidebar menu',
      closeMenu: 'Close menu',
    },
    login: {
      kicker: 'Corporate HR & Labour Compliance Platform · Applicable Labour Legislation',
      headline: 'Disciplinary proceedings, HR documents, and final settlements in one workspace.',
      subtitle:
        'Run 6-phase statutory disciplinary cases, issue 32 official HR templates by text, file, or voice, and rely on an upgraded Offline Engine grounded in your Legislation library.',
      feature1Title: '6 Statutory Phases',
      feature1Desc: 'Initiation Order, Hearing Notice, Interview, Minutes, Final Report & Decision.',
      feature2Title: 'Smart Offline Engine, Voice & Legislation',
      feature2Desc: 'Reads text, PDF/DOCX/XLSX, and audio, cross-checks Legislation, and drafts natural legal prose.',
      feature3Title: 'Settlements, Signatures & Exports',
      feature3Desc: 'Statutory termination calculations, remote email signatures, and PDF/DOCX/Excel output.',
      panelTitle: 'Access Platform',
      panelSubtitle: 'Sign in or create your corporate account.',
      footerNote:
        'All employee records and case files are strictly isolated with Admin and Investigator role controls.',
    },
    dashboard: {
      title: 'Disciplinary Compliance Dashboard',
      emitWarning: 'Issue Warning',
      newPd: 'New Disciplinary Case',
      kpiEmployees: 'Employees',
      kpiActiveEmployees: 'active in registry',
      kpiActivePds: 'Active Proceedings',
      kpiCompletedTotal: 'completed · total',
      kpiWarnings: 'Written Warnings',
      kpiIssuedSigned: 'issued / signed',
      kpiCompliance: 'Compliance — Conforme Legislação Laboral Vigente',
      allDeadlinesOk: 'All statutory deadlines on track',
      deadlineAlertsCount: 'statutory deadline alert(s)',
      alertsTitle: 'Statutory Deadline Alerts — Conforme Legislação Laboral Vigente',
      recentPds: 'Recent Disciplinary Proceedings',
      recentPdsSub: 'Track assigned investigator, statutory phase, and completion status.',
      viewAll: 'View all',
      emptyPdsTitle: 'No disciplinary proceedings recorded',
      emptyPdsSub: 'Once you initiate a disciplinary case, all 6 statutory phases of Legislação Laboral Vigente will appear here.',
      loadEmployeesFirst: 'Add Employees First',
      colProcess: 'Case',
      colWorkerInstructor: 'Employee / Investigator',
      colPhase: 'Phase',
      colProgress: 'Progress',
      phaseChartTitle: 'Proceedings by Statutory Phase',
      phaseChartSub: 'Current distribution across the 6 procedural phases.',
      chartLabelProcesses: 'Cases',
      recentWarnings: 'Latest Written Warnings',
      manage: 'Manage',
      emptyWarnings: 'No written warnings issued yet.',
      openProcess: 'Open Case',
      assignedTo: 'Investigator',
      instructorsCount: 'investigator(s)',
    },
    employees: {
      title: 'Employee Data',
      subtitle: 'Centralized workforce registry, contract profiles, and individual disciplinary records.',
      bulkImport: 'Bulk Import',
      newEmployee: 'Add Employee',
      searchPlaceholder: 'Search by Employee ID, name, role, ID number...',
      emptyTitle: 'No employees registered yet',
      emptyFilteredTitle: 'No matching employees found',
      emptySub: 'Register employees individually, upload your Excel/CSV spreadsheet using the built-in template, or load sample records.',
      emptyFilteredSub: 'Adjust your search criteria or filters to view other employees.',
      addEmployee: 'Add Employee',
      importExcelCsv: 'Import Excel / CSV',
      loadDemo: 'Load 4 Sample Employees',
      colMec: 'Emp. ID',
      colWorker: 'Employee',
      colRoleDept: 'Role / Dept.',
      colAdmission: 'Hire Date',
      colContact: 'Contact',
      colHistory: 'History',
      noRecords: 'No records',
      modalCreateTitle: 'Register New Employee',
      modalEditTitle: 'Edit Employee Profile',
      modalSubtitle: 'Essential workforce data for HR compliance and disciplinary proceedings (Conforme Legislação Laboral Vigente).',
      saveChanges: 'Save Changes',
      registerEmployee: 'Register Employee',
      secIdentification: 'Identification & Employment Terms',
      secPersonal: 'Personal Details, Documentation & Contact',
      lblMec: 'Employee ID *',
      lblFullName: 'Full Name *',
      lblAdmission: 'Hire Date',
      lblRole: 'Job Title',
      lblCategory: 'Professional Category',
      lblDepartment: 'Department',
      lblContractType: 'Contract Type',
      lblStatus: 'Employment Status',
      lblMaritalStatus: 'Marital Status',
      lblPhone: 'Phone Number',
      lblEmail: 'Email',
      lblBi: 'National ID (BI)',
      lblNif: 'Tax ID (NIF)',
      lblInss: 'Social Security No. (INSS)',
      lblWorkLocation: 'Work Location',
      lblSupervisor: 'Line Manager',
      lblBaseSalary: 'Base Salary (AOA)',
      lblAddress: 'Residential Address',
      lblNotes: 'Compliance Notes',
      sheetTitlePrefix: 'Employee File',
      newWarningAction: 'New Written Warning',
      startPdAction: 'Initiate Disciplinary Case',
      bulkTitle: 'Bulk Employee Import',
      bulkSubtitle: 'Download the official template (.xlsx or .csv), fill it in, and upload to import up to 200 employees at once.',
      bulkStep1: '1. Download Official Template',
      bulkStep2: '2. Upload Completed Spreadsheet (.xlsx / .csv)',
      downloadExcelTemplate: 'Excel Template (.xlsx)',
      downloadCsvTemplate: 'CSV Template (.csv)',
      selectFile: 'Select File',
      confirmImport: 'Confirm Import',
      importing: 'Importing...',
      deleteTitle: 'Delete Employee',
      deleteConfirmText: 'Are you sure you want to permanently delete this employee record?',
    },
    warnings: {
      title: 'Written Warnings',
      subtitle: 'Built-in templates (Conforme Legislação Laboral Vigente) with AI legal formatting, company logo, signature, stamp, and Gmail notices.',
      newWarning: 'New Written Warning',
      templatesTitle: 'Built-In Warning Templates (Conforme Legislação Laboral Vigente)',
      templatesSub: 'Select a template to start drafting with statutory grounds pre-populated.',
      searchPlaceholder: 'Search by code, employee, template...',
      emptyTitle: 'No written warnings recorded',
      emptySub: 'Select one of the templates above or click "New Written Warning".',
      emptyNoEmpSub: 'Add employees to the Employee Database before issuing warnings.',
      colCode: 'Code',
      colWorker: 'Employee',
      colTemplate: 'Template / Type',
      colSeverity: 'Severity',
      colDate: 'Date',
      colStatus: 'Status',
      generateAi: 'Generate Formatted Warning (AI)',
      generatingAi: 'Drafting warning...',
      saveAndEmit: 'Save & Issue A4',
      saveDraft: 'Save Draft',
      officialTextTitle: 'Official Written Warning Document',
      officialTextSub: 'Formatted with legal bold/italic emphasis and company letterhead for PDF & DOCX export.',
      modalNewTitle: 'New Written Warning',
      modalEditTitle: 'Edit Written Warning',
      lblWorker: 'Employee *',
      selectWorker: 'Select employee...',
      lblTemplate: 'Infraction Template',
      lblSeverity: 'Severity',
      lblInfractionDate: 'Infraction Date',
      lblIssuedDate: 'Issue Date',
      lblStatus: 'Status',
      lblLegalBasis: 'Legal Grounds (Conforme Legislação Laboral Vigente)',
      lblSummary: 'Statement of Facts (Text or Audio) *',
      summaryPlaceholder: 'Objectively describe the incident, dates, times, and operational impact...',
      emptyPreviewHint: 'Click "Generate Formatted Warning (AI)" to draft the formatted document with company letterhead.',
      deleteTitle: 'Delete Written Warning',
      deleteConfirmText: 'Are you sure you want to permanently delete this written warning?',
    },
    processes: {
      title: 'Disciplinary Proceedings (DP)',
      subtitle: 'End-to-end 6-phase workflow compliant with Applicable Labour Legislation (Conforme Legislação Laboral Vigente): investigator delegation, personal signatures, text/audio input, and Gmail notices.',
      openNewPd: 'Initiate Disciplinary Proceeding',
      conductPd: 'Manage Case',
      instructorLabel: 'Case Investigator',
      instructorDefaultHint: 'Default: Current User',
      assignedFilterAll: 'All Cases',
      assignedFilterMine: 'Assigned to Me',
      searchPlaceholder: 'Search by case code, employee, investigator, category...',
      emptyTitle: 'No disciplinary proceedings found',
      emptySub: 'Open a new disciplinary proceeding with yourself as default investigator or delegate it to a team member.',
      emptyNoEmpSub: 'Add employees to the Employee Registry first before initiating a proceeding.',
      colCode: 'Code',
      colAccused: 'Subject Employee',
      colInfractionInstructor: 'Allegation / Investigator',
      colPhase: 'Current Phase',
      colProgress: 'Progress',
      colStatus: 'Status',
      generatePhaseAi: 'Generate Formatted Document (AI)',
      generatingPhaseAi: 'Drafting document...',
      savePhase: 'Save Phase',
      saveAndAdvance: 'Save & Advance Phase',
      completePd: 'Conclude Disciplinary Case',
      emitA4: 'Issue / Download (PDF & DOCX)',
      backToList: 'Back to proceedings list',
      readOnlyNotice: 'Read-only mode: only the assigned investigator or the Administrator may edit this case.',
      deadlinePrescription: 'Initiation Time-Bar (Conforme Legislação Laboral Vigente)',
      deadlineConvocation: 'Hearing Notice Lead Time',
      deadlineDecision: 'Post-Hearing Decision Window',
      prescriptionOpened: 'Initiation order logged in case file',
      defineKnowledgeDate: 'Set employer knowledge date',
      knowledgeDateLabel: 'Knowledge',
      pendingSchedule: 'Pending scheduling',
      compliantDays: 'Compliant',
      attentionDays: 'Warning: insufficient lead time',
      awaitingInterview: 'Awaiting hearing completion',
      withinDeadline: 'Within statutory limit',
      deadlineExceeded: 'Statutory limit exceeded',
      measureLabel: 'Measure',
      measurePending: 'Pending deliberation',
      workingDays: 'working days',
      days: 'days',
      lblInfractionDate: 'Date of Infraction',
      lblKnowledgeDate: 'Date of Employer Knowledge',
      lblPreventiveSuspension: 'Order preventive suspension during investigation (Conforme Legislação Laboral Vigente)',
      lblFactsInput: 'Statement of Facts (Text or Audio)',
      lblConvocationDate: 'Notice Issue Date',
      lblInterviewDate: 'Hearing Date',
      lblInterviewTime: 'Hearing Time',
      lblInterviewLocation: 'Hearing Venue',
      lblChargeDetails: 'Detailed Allegations & Evidence for Statement of Charges',
      lblWorkerPresent: 'Employee attended the disciplinary hearing',
      lblAccompaniedBy: 'Representative (Union Rep / Trusted Colleague)',
      lblInterviewNotes: 'Hearing Statements (Text or Audio)',
      lblFinalMeasure: 'Recommended / Applied Disciplinary Measure (Conforme Legislação Laboral Vigente)',
      selectMeasure: 'Select disciplinary measure...',
      lblDecisionDate: 'Decision / Notice Date',
      lblAdditionalReasoning: 'Additional Legal Reasoning or Voice Notes',
      lblExtraAiNotes: 'Additional Instructions for AI (Optional)',
      emptyPreviewHint: 'Click the button above to generate this document formatted with bold, italics, and company letterhead.',
      modalNewSubtitle: 'By default, the signed-in user is appointed as Case Investigator on the Initiation Order. Admins can delegate to any team member.',
      lblWorkerAccused: 'Subject Employee *',
      lblCategory: 'Disciplinary Infraction Category (Conforme Legislação Laboral Vigente)',
      lblSuspensionOpening: 'Include preventive suspension in the Initiation Order',
      lblInitialFacts: 'Initial Statement of Facts (Text or Audio) *',
      meDefaultTag: 'Me · Default',
      deleteConfirmText: 'Are you sure you want to permanently delete this disciplinary proceeding?',
      phases: {
        abertura: {
          short: 'Initiation Order',
          title: '01. Disciplinary Proceeding Initiation Order',
          subtitle: 'Formal opening, statutory time-bar check, and investigator appointment.',
          lgtNote: 'Conforme Legislação Laboral Vigente limit: initiate within 22 working days from employer knowledge.',
        },
        convocatoria: {
          short: 'Hearing Notice',
          title: '02. Hearing Summons & Statement of Charges',
          subtitle: 'Written notice detailing allegations, hearing schedule, and defence rights.',
          lgtNote: 'Conforme Legislação Laboral Vigente rule: minimum 3 working days advance notice prior to hearing.',
        },
        entrevista: {
          short: 'Interview Guide',
          title: '03. Disciplinary Interview Guide',
          subtitle: 'Structured examination script, attendance, representative, and text/audio record.',
          lgtNote: 'Conforme Legislação Laboral Vigente safeguard: mandatory hearing with right to a trusted representative.',
        },
        acta: {
          short: 'Hearing Minutes',
          title: '04. Official Hearing Minutes',
          subtitle: 'Formal record of statements made during the disciplinary hearing for signature.',
          lgtNote: 'Essential evidentiary record of due process and right to be heard.',
        },
        relatorio: {
          short: 'Final Report',
          title: '05. Investigator Final Report',
          subtitle: 'Evidentiary findings, compliance audit, and reasoned sanction recommendation.',
          lgtNote: 'Legal reasoning and proportionality review (Conforme Legislação Laboral Vigente).',
        },
        decisao: {
          short: 'Final Decision',
          title: '06. Notice of Final Disciplinary Decision',
          subtitle: 'Formal written decision communicated to the employee and case closure.',
          lgtNote: 'Conforme Legislação Laboral Vigente limit: deliver written decision within 30 days after hearing.',
        },
      },
      concludedPhase: 'Concluded',
    },
    reports: {
      title: 'Compliance Reports & Audit',
      subtitle: 'Automated metrics, AI executive compliance briefs, and Excel, PDF & Word (.docx) exports.',
      exportExcel: 'Export Excel (.xlsx)',
      generateAiReport: 'Generate AI Executive Report',
      generatingReport: 'Drafting executive brief...',
      periodAll: 'All Time',
      period30d: 'Last 30 Days',
      period90d: 'Last 90 Days',
      periodYear: 'Current Year',
      kpiTotalOccurrences: 'Total Incidents',
      kpiWarningsPeriod: 'Warnings in Period',
      kpiPdsPeriod: 'Disciplinary Cases',
      kpiDismissals: 'Dismissals / Severe Sanctions',
      chartDeptTitle: 'Incidents by Department',
      chartDeptSub: 'Comparison of written warnings and disciplinary cases per department.',
      chartDeptEmpty: 'No incidents recorded for the selected period.',
      chartMeasuresTitle: 'Disciplinary Measures Applied',
      chartMeasuresSub: 'Breakdown of outcomes across disciplinary proceedings.',
      chartMeasuresEmpty: 'No disciplinary proceedings in this period.',
      topCategoriesTitle: 'Top Recorded Infraction Categories',
      aiReportTitle: 'Automated Executive Compliance Report (AI · Conforme Legislação Laboral Vigente)',
      aiReportSub: 'Executive brief ready for senior leadership review and internal audit.',
      aiReportEmptyHint: 'Generate the AI executive report to consolidate disciplinary metrics, labour liability exposure, and preventive actions.',
      seriesWarnings: 'Warnings',
      seriesProcesses: 'Proceedings (DP)',
      noDecisionYet: 'Under Investigation / Pending',
    },
    settings: {
      title: 'Company, Team & Compliance Settings',
      subtitle: 'Configure corporate details, designated investigators with personal signatures, logo, official stamp, and Conforme Legislação Laboral Vigente limits.',
      saveSettings: 'Save Settings',
      saved: 'Settings saved',
      companySection: 'Employer Corporate Details',
      teamSection: 'Team & Disciplinary Investigators',
      teamSubtitle: 'Administrators can appoint team members as investigators, store their digital signatures, and monitor delegated cases.',
      addInstructor: 'Team Member',
      noInstructors: 'No additional investigators registered yet. Add team members to delegate cases.',
      mySignatureSection: 'My Personal Signature (Investigator / User)',
      mySignatureSubtitle: 'Automatically placed alongside the corporate stamp on documents issued under your instruction.',
      saveMySignature: 'Save My Signature',
      mySignatureSaved: 'Signature saved',
      identitySection: 'Company Logo, Corporate Signature & Official Stamp',
      complianceSection: 'Document Numbering & Statutory Deadlines (Conforme Legislação Laboral Vigente)',
      lblMyName: 'My Name',
      lblMyTitle: 'Title / Capacity',
      lblMySignature: 'Digital Signature (Draw or Upload PNG)',
      lblCompanyName: 'Legal Company Name',
      lblNif: 'Tax ID (NIF)',
      lblCity: 'City / Province',
      lblAddress: 'Headquarters Address',
      lblPhone: 'Phone',
      lblEmail: 'Corporate / Compliance Email',
      lblWebsite: 'Website',
      lblLegalRep: 'Legal Representative / Management',
      lblLegalRepRole: 'Representative Title',
      lblDefaultInstructor: 'Default Corporate Investigator',
      lblLogo: 'Company Logo',
      lblCorpSignature: 'Signature of the Company Legal Representative (e.g., CEO or MD)',
      lblStamp: 'Official Corporate Stamp',
      lblStampText: 'Digital Stamp Label (Fallback)',
      lblWarningPrefix: 'Warning Code Prefix',
      lblPdPrefix: 'Proceeding Code Prefix',
      lblNextWarning: 'Next Warning No.',
      lblNextPd: 'Next Case No.',
      lblPrescriptionDays: 'Initiation Limit (working days)',
      lblConvocationMinDays: 'Min. Hearing Notice (working days)',
      lblDecisionMaxDays: 'Max. Decision Window (days)',
      uploadImage: 'Upload Image',
      clearSignature: 'Clear',
      drawHere: 'Draw your signature here',
      memberModalAdd: 'Add Team Member',
      memberModalEdit: 'Edit Team Member',
      lblMemberName: 'Full Name *',
      lblMemberEmail: 'Member Google Email *',
      lblMemberRole: 'Access Role',
      lblMemberTitle: 'Job Title',
      lblMemberDept: 'Department',
      lblMemberActive: 'Active member (can access workspace)',
      lblMemberSignature: 'Investigator Digital Signature',
      activeLabel: 'Active',
      inactiveLabel: 'Inactive',
      hasSignatureLabel: 'Signature saved',
      noSignatureLabel: 'No signature',
      adminOnlyNotice: 'Only the Administrator can modify corporate settings and manage the team directory.',
    },
    gmail: {
      modalTitle: 'Send Official Notification via Gmail',
      modalSubtitle: 'Review recipients and message content before confirming dispatch from your Gmail account.',
      connectNeeded: 'To send notifications directly via Gmail, please connect your Google account for this session.',
      connectButton: 'Connect Gmail with Google',
      recipientsLabel: 'Suggested recipients',
      extraRecipientsLabel: 'Additional recipients (comma-separated)',
      subjectLabel: 'Email Subject',
      messageLabel: 'Notification Body',
      confirmNotice: 'Explicit confirmation required: this email will be sent on your behalf via Gmail to the recipients listed above.',
      confirmSend: 'Confirm & Send via Gmail',
      sending: 'Sending via Gmail...',
      sentSuccess: 'Notification sent successfully via Gmail.',
    },
    document: {
      previewSub: 'Official A4 document ready to print or download as PDF and Word (.docx)',
      reference: 'Reference',
      date: 'Date',
      employerSign: 'For the Employer',
      instructorSign: 'Disciplinary Investigator',
      workerReceipt: 'Employee Acknowledgement of Receipt',
      receivedCopyOn: 'Copy received on: ____ / ____ / ________',
      legalFooter: 'Issued in accordance with the General Labour Law of Angola — Applicable Labour Legislation of 27 December.',
    },
    assignments: {
      title: 'Case Assignments & Follow-Up',
      subtitle: 'Appoint investigators, monitor active caseloads, log procedural follow-ups, and dispatch Gmail reminders.',
      newFollowUp: 'Log Follow-Up',
      nominateInstructor: 'Team Member',
      reassignInstructor: 'Reassign Investigator',
      kpiInstructors: 'Active Investigators',
      kpiInstructorsSub: 'team members eligible to lead cases',
      kpiAssignedCases: 'Assigned Active Cases',
      kpiAssignedCasesSub: 'proceedings currently under oversight',
      kpiPendingFollowUps: 'Pending Follow-Ups',
      kpiOverdueCount: 'overdue',
      kpiNoOverdue: 'no overdue follow-ups',
      kpiCompletionRate: 'Follow-Up Completion',
      kpiCompletedCount: 'follow-ups completed',
      tabPortfolio: 'Caseload & Assignments',
      tabAgenda: 'Follow-Up Queue',
      tabTeam: 'Investigator Roster',
      workloadTitle: 'Caseload by Investigator',
      workloadSub: 'Select an investigator to filter their assigned cases and open follow-ups.',
      workloadAllInstructors: 'Show All Investigators',
      activeCasesShort: 'active',
      pendingShort: 'pending',
      overdueShort: 'overdue',
      colProcessWorker: 'Case / Employee',
      colAssignedInstructor: 'Assigned Investigator',
      colPhaseProgress: 'Phase & Progress',
      colNextFollowUp: 'Latest / Next Follow-Up',
      noFollowUpYet: 'No follow-up logged yet',
      overdueTag: 'Overdue',
      dueTodayTag: 'Due today',
      logFollowUp: 'Follow-Up',
      remindGmail: 'Remind via Gmail',
      reassignAction: 'Reassign',
      emptyPortfolioTitle: 'No disciplinary cases match this filter',
      emptyPortfolioSub: 'Switch the investigator filter or initiate a new Disciplinary Proceeding to begin oversight.',
      emptyAgendaTitle: 'No follow-ups or procedural tasks recorded',
      emptyAgendaSub: 'Log status check-ins, action items, or deadline reminders to track every case milestone.',
      filterAllTypes: 'All Types',
      filterAllPriorities: 'All Priorities',
      markInProgress: 'In Progress',
      markCompleted: 'Complete',
      reopenTask: 'Reopen',
      modalReassignTitle: 'Appoint / Reassign Case Investigator',
      modalReassignSub: 'This assignment change is automatically recorded in the case follow-up audit trail.',
      lblCurrentInstructor: 'Current Investigator',
      lblNewInstructor: 'New Designated Investigator *',
      lblHandoffNotes: 'Directives / Reason for Assignment',
      handoffPlaceholder: 'Provide handover instructions, deadlines, or reason for reassignment...',
      lblNextFollowUpDate: 'Next Follow-Up Date (Optional)',
      lblNotifyNewInstructor: 'Open Gmail notice to the new investigator after saving',
      confirmReassign: 'Confirm Assignment',
      modalFollowUpNewTitle: 'Log Follow-Up / Action Item',
      modalFollowUpEditTitle: 'Edit Follow-Up Entry',
      modalFollowUpSub: 'Record progress reviews, procedural tasks, or compliance reminders tied to this case.',
      lblSelectProcess: 'Disciplinary Proceeding *',
      lblEntryType: 'Entry Type',
      lblFollowUpTitle: 'Subject / Action Item *',
      followUpTitlePlaceholder: 'e.g., Confirm delivery of hearing notice and worker signature',
      lblFollowUpNotes: 'Notes, Review Findings, or Next Steps',
      followUpNotesPlaceholder: 'Document investigator feedback, pending evidence, or compliance directives...',
      lblDueDate: 'Follow-Up Due Date',
      lblPriority: 'Priority',
      lblResponsible: 'Responsible Investigator',
      saveFollowUp: 'Save Follow-Up',
      teamDirectoryTitle: 'Team & Investigators Management',
      teamDirectorySub: 'Review active caseloads, digital signature readiness, and appoint new investigators.',
      colInstructor: 'Investigator / Email',
      colDeptRole: 'Role / Department',
      colCaseload: 'Active Cases',
      colFollowUps: 'Open Follow-Ups',
      colSignature: 'Signature',
      timelineTitle: 'Assignment & Follow-Up Trail',
      timelineSub: 'Chronological record of investigator appointments, diligences, and check-ins for this case.',
      timelineEmpty: 'No follow-up records logged for this case yet.',
      recordedBy: 'Recorded by',
      dueLabel: 'Due',
      completedLabel: 'Completed on',
      deleteFollowUpConfirm: 'Do you want to permanently delete this follow-up record?',
      dashboardPendingTitle: 'Pending Follow-Ups & Case Oversight',
      dashboardPendingSub: 'Open actions assigned to investigators that require follow-up.',
      openAssignmentsCenter: 'Manage Assignments & Follow-Up',
    },
    pwa: {
      installApp: 'Install App (PWA)',
      installedLabel: 'App installed',
      installHint: 'Quick access and statutory deadline alerts',
      iosModalTitle: 'Install Lexylabora on iOS',
      iosModalSub: 'Add to your Home Screen for native access and alerts.',
      iosStep1: 'Tap the Share button in the Safari toolbar.',
      iosStep2: 'Scroll down and tap "Add to Home Screen".',
      iosStep3: 'Confirm by tapping "Add" in the top right corner.',
      offlineBanner: 'Offline mode active — changes will sync automatically when you reconnect.',
      onlineRestored: 'Connection restored. Workspace data is back in sync.',
    },
    notifications: {
      centerTitle: 'Notification Center',
      centerSubtitle: 'Automated Conforme Legislação Laboral Vigente statutory deadline and follow-up alerts.',
      unreadCount: 'unread',
      allCaughtUp: 'All alerts read',
      emptyTitle: 'No active alerts in this view',
      emptySub: 'All Conforme Legislação Laboral Vigente statutory deadlines and follow-ups are currently on track.',
      markAllRead: 'Mark all read',
      pushTitle: 'System Push Notifications',
      pushEnabled: 'Active — real-time deadline and hearing alerts enabled',
      pushDisabled: 'Paused — enable to receive OS alerts on this device',
      pushBlocked: 'Blocked by browser — allow notifications in site settings',
      pushUnsupported: 'This browser does not support native Push notifications',
      enablePush: 'Enable Push',
      disablePush: 'Pause',
      sendTest: 'Test Push & Toast notification',
      testSentTitle: 'Lexylabora Push Notifications Ready',
      testSentBody: 'Conforme Legislação Laboral Vigente deadline, hearing, and follow-up alerts are active on this device.',
      openAction: 'Open',
      filterAll: 'All',
      filterCritical: 'Critical',
      filterDeadlines: 'Deadlines',
      filterFollowUps: 'Follow-Ups',
      pushEnabledToastTitle: 'Push notifications enabled',
      pushEnabledToastBody: 'You will receive automatic alerts for statutory deadlines, interviews, and follow-ups.',
      pushDeniedToastTitle: 'Push permission blocked',
      pushDeniedToastBody: 'Enable notifications in your browser site settings to receive system push alerts.',
      digestTitle: 'Compliance & Deadline Alerts',
      digestBody: 'There are {count} active statutory deadline or follow-up alert(s) requiring review.',
      newAssignmentTitle: 'New Disciplinary Case Assigned',
      newFollowUpTitle: 'New Follow-Up Recorded',
      catPrescription: 'Statutory Limitation',
      catConvocation: 'Hearing Notice Lead Time',
      catInterview: 'Disciplinary Interview',
      catDecision: 'Final Decision Deadline',
      catFollowUp: 'Follow-Up / Action',
      catAssignment: 'Case Assignment',
      prescriptionExpiredBody: '{employee}: {elapsed} working days elapsed since knowledge date (limit: {limit} working days).',
      prescriptionSoonBody: '{employee}: only {remaining} working day(s) remaining to issue the Initiation Order.',
      convocationShortBody: '{employee}: only {gap} working day(s) between notice and hearing (minimum: {min}).',
      interviewTodayBody: 'Disciplinary hearing with {employee} scheduled for today at {time}.',
      interviewSoonBody: 'Disciplinary hearing with {employee} scheduled in {days} day(s) ({date}).',
      decisionExpiredBody: '{employee}: {elapsed} days elapsed since the hearing (statutory limit: {limit} days).',
      decisionSoonBody: '{employee}: {remaining} day(s) remaining to serve the Final Decision.',
      followUpOverdueBody: '"{title}" ({assignee}) was due on {date} and remains open.',
      followUpTodayBody: '"{title}" ({assignee}) is due today.',
    },
    themes: {
      label: 'Theme',
      popoverTitle: 'Appearance & Themes',
      popoverSubtitle: 'Choose your workspace color palette and display mode.',
      settingsTitle: 'Platform Appearance & Themes',
      settingsSubtitle: 'Customize your workspace theme (Light, Dark, Red, Yellow, Green, or Purple). Printed A4 legal documents always preserve crisp white paper.',
      darkSurfaceToggle: 'Dark Surface',
      switchToDark: 'Switch to Dark Mode',
      switchToLight: 'Switch to Light Mode',
      presets: {
        light: 'Light',
        dark: 'Dark',
        red: 'Red',
        amber: 'Yellow',
        emerald: 'Green',
        violet: 'Purple',
      },
    },
    lexina: {
      launcherLabel: 'Chat with Lexxina',
      subtitle: 'Labour Law & App Assistant · Live Web',
      webBadge: 'Web live',
      greetingNamed: 'Hi {name}, I’m Lexxina.',
      greetingGeneric: 'Hi! I’m Lexxina.',
      introBody:
        'I have real-time access to all your workspace records and menus, and I can search the web for up-to-date Angolan labour legislation (Conforme Legislação Laboral Vigente, decrees, INSS, IRT, and case guidance). How can I help you today?',
      suggestionsLabel: 'Try asking',
      prompt1: 'Summarize our active disciplinary cases, critical deadlines, and pending follow-ups.',
      prompt2: 'What does Angola’s Labour Law (Conforme Legislação Laboral Vigente) say about disciplinary deadlines and dismissal?',
      prompt3: 'Which employees currently have written warnings or disciplinary proceedings?',
      prompt4: 'Walk me through issuing a hearing notice, downloading DOCX, and sending via Gmail.',
      inputPlaceholder: 'Ask Lexxina about cases, employees, app features, or labour law...',
      listeningPlaceholder: 'Listening to your voice...',
      thinking: 'Lexxina is reviewing your workspace and checking legislation...',
      sourcesLabel: 'Web sources',
      clearChat: 'Clear conversation',
      expand: 'Expand window',
      collapse: 'Compact window',
      close: 'Close Lexxina',
      send: 'Send message',
      copyReply: 'Copy reply',
      startVoice: 'Speak your question',
      stopVoice: 'Stop recording',
      errorGeneric: 'Lexxina could not respond right now. Please try again.',
    },
    lexinaSettings: {
      tabGeneral: 'Company, Team & Compliance',
      tabCompany: 'Company & Brand',
      tabTeam: 'Team & Signatures',
      tabCompliance: 'Compliance & Numbering',
      tabAppearance: 'Appearance & Themes',
      tabLexina: 'Lexxina Management',
      title: 'Lexxina Assistant Management',
      subtitle: 'Customize Lexxina’s button photo, choose her intelligence engine, control workspace data access, and configure legal web lookups.',
      activeEngineLabel: 'Active engine',
      enableWidget: 'Enable Lexxina assistant across the app',
      enableWidgetDesc: 'Displays the floating Lexxina chat launcher on all application screens.',
      avatarSectionTitle: 'Lexxina Button Photo',
      avatarSectionDesc: 'Upload a custom photo or avatar to appear on Lexxina’s floating button and chat header for your entire workspace.',
      avatarUploadBtn: 'Upload Photo',
      avatarRemoveBtn: 'Remove Photo',
      avatarSaved: 'Lexxina photo updated',
      avatarAdminOnly: 'Only the workspace Admin can change Lexxina’s photo.',
      chooseEngineTitle: 'Lexxina Intelligence Engine',
      option1Label: 'Option 1',
      modeGeminiTitle: 'Connect to Google Gemini',
      modeGeminiDesc: 'Natural human-like conversation with real-time Google Search grounding for labour law and full visibility into workspace menus.',
      tierLabel: 'Gemini Plan',
      tierFreeTitle: 'Free Plan',
      tierFreeDesc: 'Fast, lightweight responses with balanced reasoning and live web search.',
      tierPaidTitle: 'Paid Plan (Deep Reasoning)',
      tierPaidDesc: 'Maximum analytical depth for complex disciplinary cases and thorough legal framing.',
      geminiSecretsNote: 'Google Gemini is already connected securely via the platform server—no browser API key needed.',
      option2Label: 'Option 2',
      modeNativeTitle: 'Use Built-In App Lexxina',
      modeNativeDesc: 'Native engine built directly into Lexylabora that inspects your live cases, employees, deadlines, and Conforme Legislação Laboral Vigente guidance with zero external AI API.',
      nativeStatusReady: 'Built-in · No external API',
      nativeFeaturesNote: 'Works immediately with zero API costs, reads live deadlines and employee records, and optionally checks public web references.',
      option3Label: 'Option 3',
      modeExternalTitle: 'Connect Other AIs (ChatGPT, Claude, DeepSeek & Others)',
      modeExternalDesc: 'Route Lexxina through external providers such as OpenAI (ChatGPT), Anthropic (Claude), DeepSeek, Mistral, Groq, Grok (xAI), OpenRouter, Perplexity, or any OpenAI-compatible endpoint.',
      providerLabel: 'AI Provider',
      modelLabel: 'Model',
      customModelLabel: 'Custom model ID (optional)',
      customModelPlaceholder: 'e.g. gpt-4o-mini, claude-3-5-sonnet-latest, llama-3.3-70b...',
      customBaseUrlLabel: 'API Base URL (HTTPS)',
      customBaseUrlPlaceholder: 'https://api.groq.com/openai/v1',
      externalSecretsNote: 'Configure provider, model, and endpoint here. For platform security, the secret key ({envVar}) is read strictly from the server environment.',
      serverReady: 'Configured on server',
      serverNotConfigured: 'Server key not set',
      refreshStatus: 'Refresh status',
      behaviorTitle: 'Privacy, Data & Conversation Style',
      behaviorSubtitle: 'Control what Lexxina can inspect and how she communicates with your team.',
      allowAppData: 'Full access to live workspace data',
      allowAppDataDesc: 'Allows Lexxina to read employees, disciplinary cases, warnings, follow-ups, and statutory deadlines.',
      allowWebSearch: 'Internet search for updated labour laws',
      allowWebSearchDesc: 'Allows checking current Angolan labour legislation, decrees, and official legal updates.',
      responseStyleLabel: 'Response style',
      styleHuman: 'Natural & human',
      styleHumanDesc: 'Warm, approachable, and clear—like a senior HR colleague.',
      styleLegal: 'Legal & technical',
      styleLegalDesc: 'Focused on statutory rigor, Conforme Legislação Laboral Vigente citations, and legal grounding.',
      styleExecutive: 'Executive & concise',
      styleExecutiveDesc: 'Short, action-oriented bullet summaries for quick decisions.',
      testConnection: 'Test Lexxina connection',
      testing: 'Testing connection...',
      testSuccess: 'Connection verified',
      testFailed: 'Connection test failed',
      autoSavedNote: 'Changes saved automatically',
      openLexinaSettings: 'Manage Lexxina engine',
      engineShortGeminiFree: 'Gemini · Free',
      engineShortGeminiPaid: 'Gemini · Paid',
      engineShortNative: 'App Offline',
    },
    enums: {
      employeeStatus: { Ativo: 'Active', Suspenso: 'Suspended', Cessado: 'Terminated' },
      warningStatus: { Rascunho: 'Draft', Emitida: 'Issued', Assinada: 'Signed', Arquivada: 'Archived', Cancelada: 'Cancelled', Anulada: 'Annulled' },
      warningSeverity: { Leve: 'Minor', Moderada: 'Moderate', Grave: 'Severe' },
      pdStatus: { 'Em Curso': 'In Progress', Suspenso: 'Suspended', Concluído: 'Concluded', Arquivado: 'Archived', Cancelado: 'Cancelled', Anulado: 'Annulled' },
      maritalStatus: {
        'Solteiro(a)': 'Single',
        'Casado(a)': 'Married',
        'Divorciado(a)': 'Divorced',
        'Viúvo(a)': 'Widowed',
        'União de Facto': 'Civil Partnership',
      },
      contractType: {
        'Tempo Indeterminado': 'Permanent',
        'Tempo Determinado': 'Fixed-Term',
        Estágio: 'Internship',
        'Comissão de Serviço': 'Executive Secondment',
      },
      followUpType: {
        Atribuição: 'Assignment',
        Acompanhamento: 'Check-In',
        Diligência: 'Action Item',
        Cobrança: 'Reminder',
        Conclusão: 'Closure',
      },
      followUpPriority: { Normal: 'Normal', Alta: 'High', Urgente: 'Urgent' },
      followUpStatus: { Pendente: 'Pending', 'Em Andamento': 'In Progress', Concluído: 'Completed' },
    },
  },

  fr: {
    nav: {
      inicio: 'Tableau de bord',
      base_dados: 'Données des Travailleurs',
      portal_trabalhador: 'Portail du Travailleur',
      documentos: 'Émission de Documents',
      advertencias: 'Avertissement Écrit',
      processos: 'Procédure Disciplinaire',
      fecho_contas: 'Solde de Tout Compte',
      atribuicoes: 'Affectations & Suivi',
      relatorios: 'Rapports',
      definicoes: 'Paramètres',
      suporte: 'Support Technique',
      backoffice: 'Admin SaaS',
    },
    common: {
      languageLabel: 'Langue',
      signOut: 'Déconnexion',
      signInWithGoogle: 'Se connecter avec Google',
      authenticating: 'Connexion en cours...',
      workspace: 'Espace de travail',
      myCompany: 'Mon Entreprise',
      invitedTeam: 'Équipe Invitée',
      adminRole: 'Administrateur',
      instructorRole: 'Instructeur',
      teamMemberRole: 'Membre d’Équipe',
      lgtBadge: 'Conformément à la Législation du Travail en Vigueur',
      save: 'Enregistrer',
      saving: 'Enregistrement...',
      saved: 'Enregistré',
      cancel: 'Annuler',
      close: 'Fermer',
      delete: 'Supprimer',
      confirmDelete: 'Confirmer la suppression',
      edit: 'Modifier',
      view: 'Consulter',
      printA4: 'Imprimer',
      downloadPdf: 'Télécharger PDF',
      downloadDocx: 'Télécharger DOCX',
      exporting: 'Exportation...',
      copyText: 'Copier le texte',
      copied: 'Copié',
      notifyGmail: 'Notifier par Gmail',
      translateAi: 'Adapter la langue (IA)',
      translating: 'Adaptation juridique...',
      formattedPreview: 'Aperçu mis en forme',
      editText: 'Modifier le texte',
      all: 'Tous',
      allDepartments: 'Tous les Départements',
      mine: 'Mes dossiers',
      byInstructor: 'Instructeur',
      search: 'Rechercher',
      actions: 'Actions',
      status: 'Statut',
      date: 'Date',
      code: 'Code',
      employee: 'Salarié',
      department: 'Département',
      role: 'Fonction',
      phone: 'Contact',
      email: 'Courriel',
      none: 'Aucun',
      recordAudio: 'Enregistrer Audio',
      stopAudio: 'Arrêter',
      uploadAudio: 'Importer Audio',
      transcribingAudio: 'Transcription audio...',
      signatureReady: 'Signature prête',
      openMenu: 'Ouvrir le menu',
      closeMenu: 'Fermer le menu',
    },
    login: {
      kicker: 'Plateforme RH & Conformité Sociale · Législation du Travail en Vigueur',
      headline: 'Procédures disciplinaires, documents RH et soldes de tout compte réunis.',
      subtitle:
        'Pilotez les procédures en 6 phases, émettez 32 modèles RH officiels par texte, fichier ou voix et appuyez-vous sur un Système Hors-Ligne Intelligent connecté à votre Législation.',
      feature1Title: '6 Phases Légales',
      feature1Desc: 'Décision d’ouverture, Convocation, Entretien, Procès-verbal, Rapport et Sanction.',
      feature2Title: 'Système Hors-Ligne Intelligent, Voix & Législation',
      feature2Desc: 'Lit textes, PDF/DOCX/XLSX et audio, croise votre Législation et rédige avec cohérence.',
      feature3Title: 'Soldes, Signatures & Exports',
      feature3Desc: 'Calculs légaux de fin de contrat, signatures par e-mail et exports PDF, DOCX et Excel.',
      panelTitle: 'Accéder à la Plateforme',
      panelSubtitle: 'Connectez-vous ou créez votre compte professionnel.',
      footerNote:
        'Les données RH et pièces disciplinaires restent strictement isolées avec gestion des rôles Administrateur et Instructeur.',
    },
    dashboard: {
      title: 'Tableau de Bord de Conformité Disciplinaire',
      emitWarning: 'Émettre un Avertissement',
      newPd: 'Nouvelle Procédure',
      kpiEmployees: 'Collaborateurs',
      kpiActiveEmployees: 'actifs dans le registre',
      kpiActivePds: 'Procédures en Cours',
      kpiCompletedTotal: 'clôturées · total',
      kpiWarnings: 'Avertissements Écrits',
      kpiIssuedSigned: 'émis / signés',
      kpiCompliance: 'Conformité Conforme Legislação Laboral Vigente',
      allDeadlinesOk: 'Tous les délais légaux sont maîtrisés',
      deadlineAlertsCount: 'alerte(s) de délai légal',
      alertsTitle: 'Alertes de Délais Légaux — Conforme Legislação Laboral Vigente',
      recentPds: 'Procédures Disciplinaires Récentes',
      recentPdsSub: 'Suivi de l’instructeur désigné, de l’étape et de l’avancement.',
      viewAll: 'Voir tout',
      emptyPdsTitle: 'Aucune procédure disciplinaire enregistrée',
      emptyPdsSub: 'Lorsque vous ouvrez une procédure disciplinaire, les 6 phases légales de la Legislação Laboral Vigente apparaissent ici.',
      loadEmployeesFirst: 'Ajouter d’abord des collaborateurs',
      colProcess: 'Dossier',
      colWorkerInstructor: 'Salarié / Instructeur',
      colPhase: 'Étape',
      colProgress: 'Avancement',
      phaseChartTitle: 'Procédures par Étape Légale',
      phaseChartSub: 'Répartition actuelle sur les 6 phases réglementaires.',
      chartLabelProcesses: 'Procédures',
      recentWarnings: 'Derniers Avertissements Écrits',
      manage: 'Gérer',
      emptyWarnings: 'Aucun avertissement écrit émis pour le moment.',
      openProcess: 'Ouvrir le dossier',
      assignedTo: 'Instructeur',
      instructorsCount: 'instructeur(s)',
    },
    employees: {
      title: 'Données des Travailleurs',
      subtitle: 'Registre centralisé des travailleurs, contrats et historique disciplinaire individuel.',
      bulkImport: 'Importation en Masse',
      newEmployee: 'Nouveau Collaborateur',
      searchPlaceholder: 'Rechercher par matricule, nom, fonction, pièce d’identité...',
      emptyTitle: 'Aucun collaborateur enregistré',
      emptyFilteredTitle: 'Aucun collaborateur trouvé',
      emptySub: 'Ajoutez vos collaborateurs individuellement, importez votre fichier Excel/CSV avec le modèle intégré ou chargez des exemples.',
      emptyFilteredSub: 'Modifiez vos filtres ou votre recherche pour afficher d’autres collaborateurs.',
      addEmployee: 'Ajouter un Collaborateur',
      importExcelCsv: 'Importer Excel / CSV',
      loadDemo: 'Charger 4 Exemples',
      colMec: 'Matricule',
      colWorker: 'Salarié',
      colRoleDept: 'Fonction / Dépt.',
      colAdmission: 'Entrée',
      colContact: 'Contact',
      colHistory: 'Historique',
      noRecords: 'Aucun acte',
      modalCreateTitle: 'Enregistrer un Collaborateur',
      modalEditTitle: 'Modifier la Fiche Salarié',
      modalSubtitle: 'Informations essentielles pour la gestion RH et les procédures disciplinaires (Conforme Legislação Laboral Vigente).',
      saveChanges: 'Enregistrer les modifications',
      registerEmployee: 'Enregistrer',
      secIdentification: 'Identification et Contrat de Travail',
      secPersonal: 'Données Personnelles, Pièces et Coordonnées',
      lblMec: 'Matricule *',
      lblFullName: 'Nom Complet *',
      lblAdmission: 'Date d’Entrée',
      lblRole: 'Fonction',
      lblCategory: 'Catégorie Professionnelle',
      lblDepartment: 'Département',
      lblContractType: 'Type de Contrat',
      lblStatus: 'Statut du Contrat',
      lblMaritalStatus: 'État Civil',
      lblPhone: 'Téléphone',
      lblEmail: 'Courriel',
      lblBi: 'Pièce d’Identité (BI)',
      lblNif: 'NIF',
      lblInss: 'N° Sécurité Sociale (INSS)',
      lblWorkLocation: 'Lieu de Travail',
      lblSupervisor: 'Responsable Hiérarchique',
      lblBaseSalary: 'Salaire de Base (AOA)',
      lblAddress: 'Adresse de Résidence',
      lblNotes: 'Observations de Conformité',
      sheetTitlePrefix: 'Fiche du Salarié',
      newWarningAction: 'Nouvel Avertissement Écrit',
      startPdAction: 'Ouvrir une Procédure Disciplinaire',
      bulkTitle: 'Importation en Masse du Personnel',
      bulkSubtitle: 'Téléchargez le modèle officiel (.xlsx ou .csv), complétez-le et importez jusqu’à 200 salariés simultanément.',
      bulkStep1: '1. Télécharger le Modèle Officiel',
      bulkStep2: '2. Importer le Fichier Complété (.xlsx / .csv)',
      downloadExcelTemplate: 'Modèle Excel (.xlsx)',
      downloadCsvTemplate: 'Modèle CSV (.csv)',
      selectFile: 'Sélectionner un Fichier',
      confirmImport: 'Confirmer l’Importation',
      importing: 'Importation...',
      deleteTitle: 'Supprimer le Collaborateur',
      deleteConfirmText: 'Voulez-vous supprimer définitivement la fiche de ce collaborateur ?',
    },
    warnings: {
      title: 'Avertissement Écrit',
      subtitle: 'Modèles intégrés conformes à la Legislação Laboral Vigente avec mise en forme juridique par IA, logo, signature, cachet et envoi Gmail.',
      newWarning: 'Nouvel Avertissement Écrit',
      templatesTitle: 'Modèles d’Avertissement Intégrés (Conforme Legislação Laboral Vigente)',
      templatesSub: 'Sélectionnez un modèle pour démarrer la rédaction juridique.',
      searchPlaceholder: 'Rechercher par code, salarié, modèle...',
      emptyTitle: 'Aucun avertissement écrit enregistré',
      emptySub: 'Sélectionnez un modèle ci-dessus ou cliquez sur « Nouvel Avertissement Écrit ».',
      emptyNoEmpSub: 'Ajoutez d’abord des salariés dans la Base du Personnel.',
      colCode: 'Code',
      colWorker: 'Salarié',
      colTemplate: 'Modèle / Motif',
      colSeverity: 'Gravité',
      colDate: 'Date',
      colStatus: 'Statut',
      generateAi: 'Générer l’Avertissement Mis en Forme (IA)',
      generatingAi: 'Rédaction en cours...',
      saveAndEmit: 'Enregistrer et Émettre A4',
      saveDraft: 'Enregistrer le Brouillon',
      officialTextTitle: 'Acte Officiel d’Avertissement Écrit',
      officialTextSub: 'Mis en forme avec gras, italiques et en-tête officiel prêt pour PDF et DOCX.',
      modalNewTitle: 'Nouvel Avertissement Écrit',
      modalEditTitle: 'Modifier l’Avertissement Écrit',
      lblWorker: 'Salarié *',
      selectWorker: 'Sélectionner un salarié...',
      lblTemplate: 'Modèle d’Infraction',
      lblSeverity: 'Gravité',
      lblInfractionDate: 'Date des Faits',
      lblIssuedDate: 'Date d’Émission',
      lblStatus: 'Statut',
      lblLegalBasis: 'Fondement Légal (Conforme Legislação Laboral Vigente)',
      lblSummary: 'Exposé des Faits (Texte ou Audio) *',
      summaryPlaceholder: 'Décrivez objectivement les faits, dates, horaires et impacts...',
      emptyPreviewHint: 'Cliquez sur « Générer l’Avertissement Mis en Forme (IA) » pour rédiger l’acte avec logo et mise en forme.',
      deleteTitle: 'Supprimer l’Avertissement',
      deleteConfirmText: 'Voulez-vous supprimer définitivement cet avertissement écrit ?',
    },
    processes: {
      title: 'Procédures Disciplinaires (PD)',
      subtitle: 'Pilotage des 6 phases de la Legislação Laboral Vigente : désignation d’instructeurs, signatures individuelles, saisie écrite/audio et Gmail.',
      openNewPd: 'Ouvrir une Procédure Disciplinaire',
      conductPd: 'Instruire le dossier',
      instructorLabel: 'Instructeur du Dossier',
      instructorDefaultHint: 'Par défaut : Utilisateur actuel',
      assignedFilterAll: 'Toutes les Procédures',
      assignedFilterMine: 'Mes Dossiers Attribués',
      searchPlaceholder: 'Rechercher par code, salarié, instructeur, catégorie...',
      emptyTitle: 'Aucune procédure disciplinaire trouvée',
      emptySub: 'Ouvrez une nouvelle procédure avec votre compte par défaut ou déléguez-la à un instructeur.',
      emptyNoEmpSub: 'Ajoutez d’abord des salariés dans la Base du Personnel.',
      colCode: 'Code',
      colAccused: 'Salarié Concerné',
      colInfractionInstructor: 'Grief / Instructeur',
      colPhase: 'Phase Actuelle',
      colProgress: 'Avancement',
      colStatus: 'Statut',
      generatePhaseAi: 'Générer l’Acte Mis en Forme (IA)',
      generatingPhaseAi: 'Rédaction juridique...',
      savePhase: 'Enregistrer l’étape',
      saveAndAdvance: 'Enregistrer et Passer à l’Étape Suivante',
      completePd: 'Clôturer la Procédure',
      emitA4: 'Émettre / Télécharger (PDF & DOCX)',
      backToList: 'Retour à la liste des procédures',
      readOnlyNotice: 'Lecture seule : seul l’instructeur attribué ou l’Administrateur peut modifier ce dossier.',
      deadlinePrescription: 'Prescription d’Ouverture (Conforme Legislação Laboral Vigente)',
      deadlineConvocation: 'Préavis de Convocation',
      deadlineDecision: 'Délai de Décision Post-Entretien',
      prescriptionOpened: 'Décision d’ouverture enregistrée au dossier',
      defineKnowledgeDate: 'Définir la date de connaissance',
      knowledgeDateLabel: 'Connaissance',
      pendingSchedule: 'En attente de planification',
      compliantDays: 'Conforme',
      attentionDays: 'Attention : délai insuffisant',
      awaitingInterview: 'En attente de l’entretien',
      withinDeadline: 'Dans les délais légaux',
      deadlineExceeded: 'Délai dépassé',
      measureLabel: 'Sanction',
      measurePending: 'À délibérer',
      workingDays: 'jours ouvrables',
      days: 'jours',
      lblInfractionDate: 'Date de l’Infraction',
      lblKnowledgeDate: 'Date de Connaissance',
      lblPreventiveSuspension: 'Prononcer une mise à pied conservatoire (Conforme Legislação Laboral Vigente)',
      lblFactsInput: 'Exposé des Faits (Texte ou Audio)',
      lblConvocationDate: 'Date de Convocation',
      lblInterviewDate: 'Date de l’Entretien',
      lblInterviewTime: 'Heure de l’Entretien',
      lblInterviewLocation: 'Lieu de l’Entretien',
      lblChargeDetails: 'Détail des Griefs et Preuves',
      lblWorkerPresent: 'Le salarié s’est présenté à l’entretien',
      lblAccompaniedBy: 'Assistant (Représentant Syndical / Collègue)',
      lblInterviewNotes: 'Déclarations d’Entretien (Texte ou Audio)',
      lblFinalMeasure: 'Sanction Proposée / Appliquée (Conforme Legislação Laboral Vigente)',
      selectMeasure: 'Sélectionner une sanction...',
      lblDecisionDate: 'Date de Décision / Notification',
      lblAdditionalReasoning: 'Motivation Complémentaire (Texte ou Audio)',
      lblExtraAiNotes: 'Instructions Complémentaires pour l’IA (Optionnel)',
      emptyPreviewHint: 'Cliquez sur le bouton ci-dessus pour générer cet acte mis en forme avec gras, italiques et logo.',
      modalNewSubtitle: 'Par défaut, l’utilisateur connecté est désigné Instructeur. L’Administrateur peut assigner tout membre de l’équipe.',
      lblWorkerAccused: 'Salarié Concerné *',
      lblCategory: 'Catégorie de Faute Disciplinaire (Conforme Legislação Laboral Vigente)',
      lblSuspensionOpening: 'Inclure la mise à pied conservatoire dans la décision d’ouverture',
      lblInitialFacts: 'Exposé Initial des Faits (Texte ou Audio) *',
      meDefaultTag: 'Moi · Par défaut',
      deleteConfirmText: 'Voulez-vous supprimer définitivement cette procédure disciplinaire ?',
      phases: {
        abertura: {
          short: 'Décision d’Ouverture',
          title: '01. Décision d’Ouverture et Nomination de l’Instructeur',
          subtitle: 'Engagement formel, contrôle de prescription et désignation de l’instructeur.',
          lgtNote: 'Délai Conforme Legislação Laboral Vigente : engager dans les 22 jours ouvrables suivant la connaissance des faits.',
        },
        convocatoria: {
          short: 'Convocation',
          title: '02. Convocation à l’Entretien et Exposé des Griefs',
          subtitle: 'Notification écrite des faits reprochés, date/lieu et droits de la défense.',
          lgtNote: 'Délai Conforme Legislação Laboral Vigente : préavis minimal de 3 jours ouvrables avant l’entretien.',
        },
        entrevista: {
          short: 'Guide d’Entretien',
          title: '03. Guide d’Entretien Disciplinaire',
          subtitle: 'Guide d’entretien, présence, assistant du salarié et notes écrites ou audio.',
          lgtNote: 'Garantie Conforme Legislação Laboral Vigente : audition obligatoire avec droit d’assistance.',
        },
        acta: {
          short: 'Procès-verbal',
          title: '04. Procès-verbal d’Entretien Disciplinaire',
          subtitle: 'Consignation fidèle des déclarations recueillies en audience pour signature.',
          lgtNote: 'Preuve documentaire essentielle du respect du contradictoire.',
        },
        relatorio: {
          short: 'Rapport Final',
          title: '05. Rapport Final d’Instruction Disciplinaire',
          subtitle: 'Analyse probatoire, contrôle de conformité et proposition motivée de sanction.',
          lgtNote: 'Motivation juridique et proportionnalité selon la Legislação Laboral Vigente.',
        },
        decisao: {
          short: 'Décision Finale',
          title: '06. Notification de la Décision Disciplinaire Finale',
          subtitle: 'Communication écrite de la décision au salarié et clôture du dossier.',
          lgtNote: 'Délai Conforme Legislação Laboral Vigente : notifier par écrit dans les 30 jours suivant l’entretien.',
        },
      },
      concludedPhase: 'Clôturée',
    },
    reports: {
      title: 'Rapports & Audit de Conformité',
      subtitle: 'Indicateurs automatisés, synthèse exécutive IA et export Excel, PDF et Word (.docx).',
      exportExcel: 'Exporter Excel (.xlsx)',
      generateAiReport: 'Générer le Rapport Exécutif IA',
      generatingReport: 'Rédaction de la synthèse...',
      periodAll: 'Tout l’Historique',
      period30d: '30 derniers jours',
      period90d: '90 derniers jours',
      periodYear: 'Année en cours',
      kpiTotalOccurrences: 'Total des Incidents',
      kpiWarningsPeriod: 'Avertissements',
      kpiPdsPeriod: 'Procédures Disciplinaires',
      kpiDismissals: 'Licenciements / Sanctions Graves',
      chartDeptTitle: 'Incidence par Département',
      chartDeptSub: 'Comparatif des avertissements et procédures disciplinaires par service.',
      chartDeptEmpty: 'Aucun incident sur la période sélectionnée.',
      chartMeasuresTitle: 'Sanctions Disciplinaires Appliquées',
      chartMeasuresSub: 'Répartition des décisions rendues.',
      chartMeasuresEmpty: 'Aucune procédure sur cette période.',
      topCategoriesTitle: 'Principales Typologies d’Infractions',
      aiReportTitle: 'Rapport Exécutif Automatisé de Conformité (IA · Conforme Legislação Laboral Vigente)',
      aiReportSub: 'Synthèse analytique prête pour la Direction et l’audit interne.',
      aiReportEmptyHint: 'Générez le rapport exécutif IA pour consolider vos indicateurs, risques juridiques et plan de prévention.',
      seriesWarnings: 'Avertissements',
      seriesProcesses: 'Procédures (PD)',
      noDecisionYet: 'En Instruction / Sans Décision',
    },
    settings: {
      title: 'Paramètres de l’Entreprise, Équipe & Conformité',
      subtitle: 'Configurez l’entité employeur, les instructeurs avec leurs signatures, le logo, le cachet officiel et les délais Conforme Legislação Laboral Vigente.',
      saveSettings: 'Enregistrer les Paramètres',
      saved: 'Paramètres enregistrés',
      companySection: 'Informations de l’Entité Employeur',
      teamSection: 'Équipe & Instructeurs Disciplinaires',
      teamSubtitle: 'L’administrateur désigne les instructeurs, gère leurs signatures individuelles et supervise les dossiers délégués.',
      addInstructor: 'Membre d’Équipe',
      noInstructors: 'Aucun instructeur supplémentaire. Ajoutez des membres de votre équipe pour déléguer des dossiers.',
      mySignatureSection: 'Ma Signature Personnelle (Instructeur / Utilisateur)',
      mySignatureSubtitle: 'Apposée automatiquement aux côtés du cachet officiel sur les actes émis sous votre instruction.',
      saveMySignature: 'Enregistrer ma Signature',
      mySignatureSaved: 'Signature enregistrée',
      identitySection: 'Logo, Signature Institutionnelle et Cachet Officiel',
      complianceSection: 'Numérotation Automatique et Délais Légaux (Conforme Legislação Laboral Vigente)',
      lblMyName: 'Mon Nom',
      lblMyTitle: 'Fonction / Qualité',
      lblMySignature: 'Signature Numérique (Dessiner ou Importer PNG)',
      lblCompanyName: 'Raison Sociale',
      lblNif: 'NIF',
      lblCity: 'Ville / Province',
      lblAddress: 'Adresse du Siège',
      lblPhone: 'Téléphone',
      lblEmail: 'Courriel Institutionnel / Conformité',
      lblWebsite: 'Site Web',
      lblLegalRep: 'Représentant Légal / Direction',
      lblLegalRepRole: 'Qualité du Représentant',
      lblDefaultInstructor: 'Instructeur par Défaut',
      lblLogo: 'Logo de l’Entreprise',
      lblCorpSignature: 'Signature du Représentant Légal de l’Entreprise (ex. : PDG ou DG)',
      lblStamp: 'Cachet Officiel de l’Entreprise',
      lblStampText: 'Mention du Cachet Numérique',
      lblWarningPrefix: 'Préfixe Avertissements',
      lblPdPrefix: 'Préfixe Procédures (PD)',
      lblNextWarning: 'Prochain N° Avertissement',
      lblNextPd: 'Prochain N° Procédure',
      lblPrescriptionDays: 'Prescription d’ouverture (jours ouvr.)',
      lblConvocationMinDays: 'Préavis Convocation (jours ouvr.)',
      lblDecisionMaxDays: 'Délai Max. Décision (jours)',
      uploadImage: 'Importer une Image',
      clearSignature: 'Effacer',
      drawHere: 'Dessinez votre signature ici',
      memberModalAdd: 'Ajouter un Membre d’Équipe',
      memberModalEdit: 'Modifier le Membre d’Équipe',
      lblMemberName: 'Nom Complet *',
      lblMemberEmail: 'Courriel Google du Membre *',
      lblMemberRole: 'Rôle d’Accès',
      lblMemberTitle: 'Fonction',
      lblMemberDept: 'Département',
      lblMemberActive: 'Membre actif (accès à l’espace de travail)',
      lblMemberSignature: 'Signature Numérique de l’Instructeur',
      activeLabel: 'Actif',
      inactiveLabel: 'Inactif',
      hasSignatureLabel: 'Signature enregistrée',
      noSignatureLabel: 'Sans signature',
      adminOnlyNotice: 'Seul l’Administrateur peut modifier les paramètres de l’entreprise et gérer l’équipe.',
    },
    gmail: {
      modalTitle: 'Envoyer une Notification Officielle par Gmail',
      modalSubtitle: 'Vérifiez les destinataires et le contenu avant de confirmer l’envoi depuis votre compte Gmail.',
      connectNeeded: 'Pour envoyer des courriels via Gmail, veuillez autoriser l’accès à votre compte Google pour cette session.',
      connectButton: 'Connecter Gmail avec Google',
      recipientsLabel: 'Destinataires suggérés',
      extraRecipientsLabel: 'Autres destinataires (séparés par une virgule)',
      subjectLabel: 'Objet du courriel',
      messageLabel: 'Contenu de la notification',
      confirmNotice: 'Confirmation obligatoire : ce courriel sera envoyé en votre nom via Gmail aux destinataires indiqués ci-dessus.',
      confirmSend: 'Confirmer et Envoyer via Gmail',
      sending: 'Envoi via Gmail...',
      sentSuccess: 'Notification envoyée avec succès via Gmail.',
    },
    document: {
      previewSub: 'Acte officiel A4 prêt à imprimer ou télécharger en PDF et Word (.docx)',
      reference: 'Référence',
      date: 'Date',
      employerSign: 'Pour l’Employeur',
      instructorSign: 'L’Instructeur de la Procédure',
      workerReceipt: 'Accusé de Réception du Salarié',
      receivedCopyOn: 'Copie reçue le : ____ / ____ / ________',
      legalFooter: 'Document établi conformément à la Législation du Travail en Vigueur.',
    },
    assignments: {
      title: 'Affectation des Dossiers & Suivi (Follow-Up)',
      subtitle: 'Désignez des instructeurs, suivez la charge par membre, consignez les diligences et envoyez des relances via Gmail.',
      newFollowUp: 'Enregistrer un Suivi',
      nominateInstructor: 'Membre d’Équipe',
      reassignInstructor: 'Réaffecter l’Instructeur',
      kpiInstructors: 'Instructeurs Actifs',
      kpiInstructorsSub: 'membres habilités à instruire',
      kpiAssignedCases: 'Dossiers en Instruction',
      kpiAssignedCasesSub: 'procédures actives sous supervision',
      kpiPendingFollowUps: 'Suivis en Attente',
      kpiOverdueCount: 'en retard',
      kpiNoOverdue: 'aucun retard',
      kpiCompletionRate: 'Taux d’Exécution',
      kpiCompletedCount: 'suivis clôturés',
      tabPortfolio: 'Portefeuille & Affectations',
      tabAgenda: 'Agenda de Suivi',
      tabTeam: 'Équipe d’Instructeurs',
      workloadTitle: 'Charge par Instructeur',
      workloadSub: 'Cliquez sur un instructeur pour filtrer ses dossiers attribués et ses diligences.',
      workloadAllInstructors: 'Tous les Instructeurs',
      activeCasesShort: 'actifs',
      pendingShort: 'en attente',
      overdueShort: 'en retard',
      colProcessWorker: 'Dossier / Salarié',
      colAssignedInstructor: 'Instructeur Désigné',
      colPhaseProgress: 'Phase & Avancement',
      colNextFollowUp: 'Dernier / Prochain Suivi',
      noFollowUpYet: 'Aucun suivi enregistré',
      overdueTag: 'En retard',
      dueTodayTag: 'Échéance aujourd’hui',
      logFollowUp: 'Suivi',
      remindGmail: 'Relancer par Gmail',
      reassignAction: 'Réaffecter',
      emptyPortfolioTitle: 'Aucune procédure pour ce filtre',
      emptyPortfolioSub: 'Modifiez le filtre d’instructeur ou ouvrez une nouvelle Procédure Disciplinaire.',
      emptyAgendaTitle: 'Aucun suivi ou diligence enregistré',
      emptyAgendaSub: 'Consignez des points de suivi, diligences ou relances pour piloter chaque étape.',
      filterAllTypes: 'Tous les Types',
      filterAllPriorities: 'Toutes les Priorités',
      markInProgress: 'En Cours',
      markCompleted: 'Clôturer',
      reopenTask: 'Rouvrir',
      modalReassignTitle: 'Désigner / Réaffecter l’Instructeur',
      modalReassignSub: 'Cette réaffectation est automatiquement enregistrée dans le journal de suivi du dossier.',
      lblCurrentInstructor: 'Instructeur Actuel',
      lblNewInstructor: 'Nouvel Instructeur Désigné *',
      lblHandoffNotes: 'Directives / Motif de l’Affectation',
      handoffPlaceholder: 'Précisez les consignes, priorités ou motif du transfert d’instruction...',
      lblNextFollowUpDate: 'Date du Prochain Suivi (Optionnel)',
      lblNotifyNewInstructor: 'Ouvrir une notification Gmail au nouvel instructeur après enregistrement',
      confirmReassign: 'Confirmer l’Affectation',
      modalFollowUpNewTitle: 'Enregistrer un Suivi / Diligence',
      modalFollowUpEditTitle: 'Modifier le Suivi',
      modalFollowUpSub: 'Documentez les points d’avancement, diligences ou relances liés au dossier.',
      lblSelectProcess: 'Procédure Disciplinaire *',
      lblEntryType: 'Type de Suivi',
      lblFollowUpTitle: 'Objet / Diligence *',
      followUpTitlePlaceholder: 'Ex. : Vérifier la remise de la convocation et l’accusé de réception',
      lblFollowUpNotes: 'Détails, Observations ou Prochaines Étapes',
      followUpNotesPlaceholder: 'Consignez le retour de l’instructeur, les pièces attendues ou vos consignes...',
      lblDueDate: 'Échéance du Suivi',
      lblPriority: 'Priorité',
      lblResponsible: 'Instructeur Responsable',
      saveFollowUp: 'Enregistrer le Suivi',
      teamDirectoryTitle: 'Gestion de l’Équipe & Instructeurs',
      teamDirectorySub: 'Consultez la charge active, les signatures prêtes et désignez de nouveaux instructeurs.',
      colInstructor: 'Instructeur / Courriel',
      colDeptRole: 'Profil / Département',
      colCaseload: 'Dossiers Actifs',
      colFollowUps: 'Suivis Ouverts',
      colSignature: 'Signature',
      timelineTitle: 'Historique d’Affectation & Suivi',
      timelineSub: 'Journal chronologique des nominations d’instructeurs, diligences et relances de ce dossier.',
      timelineEmpty: 'Aucun suivi enregistré pour ce dossier.',
      recordedBy: 'Enregistré par',
      dueLabel: 'Échéance',
      completedLabel: 'Clôturé le',
      deleteFollowUpConfirm: 'Voulez-vous supprimer définitivement ce suivi ?',
      dashboardPendingTitle: 'Suivis & Diligences en Attente',
      dashboardPendingSub: 'Actions attribuées aux instructeurs nécessitant un suivi.',
      openAssignmentsCenter: 'Gérer les Affectations & Suivis',
    },
    pwa: {
      installApp: 'Installer l’Application (PWA)',
      installedLabel: 'Application installée',
      installHint: 'Accès rapide et alertes de délais légaux',
      iosModalTitle: 'Installer Lexylabora sur iOS',
      iosModalSub: 'Ajoutez à l’écran d’accueil pour un accès direct et des alertes.',
      iosStep1: 'Touchez le bouton Partager dans la barre Safari.',
      iosStep2: 'Faites défiler et choisissez « Sur l’écran d’accueil ».',
      iosStep3: 'Confirmez en appuyant sur « Ajouter » en haut à droite.',
      offlineBanner: 'Mode hors ligne actif — les modifications seront synchronisées au retour de la connexion.',
      onlineRestored: 'Connexion rétablie. Les données sont de nouveau synchronisées.',
    },
    notifications: {
      centerTitle: 'Centre de Notifications',
      centerSubtitle: 'Alertes automatiques des délais Conforme Legislação Laboral Vigente et suivis.',
      unreadCount: 'non lue(s)',
      allCaughtUp: 'Toutes les alertes sont lues',
      emptyTitle: 'Aucune alerte active dans ce filtre',
      emptySub: 'Tous les délais légaux Conforme Legislação Laboral Vigente et suivis sont conformes.',
      markAllRead: 'Tout marquer lu',
      pushTitle: 'Notifications Push Système',
      pushEnabled: 'Actives — alertes de délais et entretiens en temps réel',
      pushDisabled: 'En pause — activez pour recevoir les alertes sur cet appareil',
      pushBlocked: 'Bloquées par le navigateur — autorisez dans les paramètres du site',
      pushUnsupported: 'Ce navigateur ne prend pas en charge les notifications Push',
      enablePush: 'Activer Push',
      disablePush: 'Pause',
      sendTest: 'Tester notification Push & Toast',
      testSentTitle: 'Notifications Push Lexylabora Actives',
      testSentBody: 'Les alertes de délais Conforme Legislação Laboral Vigente, entretiens et suivis sont opérationnelles.',
      openAction: 'Ouvrir',
      filterAll: 'Toutes',
      filterCritical: 'Critiques',
      filterDeadlines: 'Délais LGT',
      filterFollowUps: 'Suivis',
      pushEnabledToastTitle: 'Notifications Push activées',
      pushEnabledToastBody: 'Vous recevrez les alertes automatiques de délais légaux, entretiens et suivis.',
      pushDeniedToastTitle: 'Autorisation Push bloquée',
      pushDeniedToastBody: 'Activez les notifications dans les paramètres du navigateur pour recevoir les alertes.',
      digestTitle: 'Alertes de Conformité & Délais',
      digestBody: '{count} alerte(s) active(s) de délais Conforme Legislação Laboral Vigente ou de suivi nécessitent votre attention.',
      newAssignmentTitle: 'Nouveau Dossier Disciplinaire Attribué',
      newFollowUpTitle: 'Nouveau Suivi Enregistré',
      catPrescription: 'Prescription Conforme Legislação Laboral Vigente',
      catConvocation: 'Délai de Convocation',
      catInterview: 'Entretien Disciplinaire',
      catDecision: 'Délai de Décision Finale',
      catFollowUp: 'Suivi / Diligence',
      catAssignment: 'Affectation de Dossier',
      prescriptionExpiredBody: '{employee} : {elapsed} jours ouvrables écoulés depuis la connaissance (limite : {limit}).',
      prescriptionSoonBody: '{employee} : il reste {remaining} jour(s) ouvrable(s) pour émettre la décision d’ouverture.',
      convocationShortBody: '{employee} : seulement {gap} jour(s) ouvrable(s) avant l’entretien (minimum : {min}).',
      interviewTodayBody: 'Entretien disciplinaire avec {employee} prévu aujourd’hui à {time}.',
      interviewSoonBody: 'Entretien disciplinaire avec {employee} prévu dans {days} jour(s) ({date}).',
      decisionExpiredBody: '{employee} : {elapsed} jours écoulés après l’entretien (limite légale : {limit} jours).',
      decisionSoonBody: '{employee} : il reste {remaining} jour(s) pour notifier la Décision Finale.',
      followUpOverdueBody: '« {title} » ({assignee}) était dû le {date} et reste en attente.',
      followUpTodayBody: '« {title} » ({assignee}) arrive à échéance aujourd’hui.',
    },
    themes: {
      label: 'Thème',
      popoverTitle: 'Apparence & Thèmes',
      popoverSubtitle: 'Choisissez la palette de couleurs et le mode d’affichage.',
      settingsTitle: 'Apparence & Thèmes de la Plateforme',
      settingsSubtitle: 'Personnalisez le thème visuel (Clair, Sombre, Rouge, Jaune, Vert ou Violet). Les documents officiels A4 conservent toujours un fond blanc.',
      darkSurfaceToggle: 'Surface Sombre',
      switchToDark: 'Activer le Mode Sombre',
      switchToLight: 'Activer le Mode Clair',
      presets: {
        light: 'Clair',
        dark: 'Sombre',
        red: 'Rouge',
        amber: 'Jaune',
        emerald: 'Vert',
        violet: 'Violet',
      },
    },
    lexina: {
      launcherLabel: 'Discuter avec Lexxina',
      subtitle: 'Assistante Droit Social & App · Web',
      webBadge: 'Web actif',
      greetingNamed: 'Bonjour {name}, je suis Lexxina.',
      greetingGeneric: 'Bonjour ! Je suis Lexxina.',
      introBody:
        'J’ai accès en temps réel à toutes les données et menus de votre espace, et j’effectue des recherches sur le web pour la législation du travail angolaise à jour (Conforme Legislação Laboral Vigente, décrets, INSS, IRT). Comment puis-je vous aider ?',
      suggestionsLabel: 'Suggestions',
      prompt1: 'Fais un résumé des dossiers actifs, des délais critiques et des suivis en attente.',
      prompt2: 'Que prévoit la Legislação Laboral Vigente d’Angola sur les délais disciplinaires et le licenciement ?',
      prompt3: 'Quels employés ont actuellement des avertissements ou des procédures disciplinaires ?',
      prompt4: 'Explique-moi comment émettre une convocation, l’exporter en DOCX et l’envoyer par Gmail.',
      inputPlaceholder: 'Parlez à Lexxina des dossiers, employés, menus ou lois...',
      listeningPlaceholder: 'Écoute vocale en cours...',
      thinking: 'Lexxina consulte vos données et la législation...',
      sourcesLabel: 'Sources web consultées',
      clearChat: 'Effacer la conversation',
      expand: 'Agrandir',
      collapse: 'Réduire',
      close: 'Fermer Lexxina',
      send: 'Envoyer',
      copyReply: 'Copier la réponse',
      startVoice: 'Dicter une question',
      stopVoice: 'Arrêter l’enregistrement',
      errorGeneric: 'Lexxina n’a pas pu répondre pour le moment. Veuillez réessayer.',
    },
    lexinaSettings: {
      tabGeneral: 'Entreprise, Équipe & Conformité',
      tabCompany: 'Entreprise & Marque',
      tabTeam: 'Équipe & Signatures',
      tabCompliance: 'Conformité & Numérotation',
      tabAppearance: 'Apparence & Thèmes',
      tabLexina: 'Gestion de Lexxina',
      title: 'Gestion de l’Assistante Lexxina',
      subtitle: 'Personnalisez la photo du bouton Lexxina, choisissez le moteur d’IA, contrôlez l’accès aux données et la recherche juridique.',
      activeEngineLabel: 'Moteur actif',
      enableWidget: 'Activer l’assistante Lexxina dans l’application',
      enableWidgetDesc: 'Affiche le bouton flottant de Lexxina sur tous les écrans.',
      avatarSectionTitle: 'Photo du Bouton Lexxina',
      avatarSectionDesc: 'Téléchargez une photo ou un avatar personnalisé affiché sur le bouton flottant et l’en-tête de Lexxina pour toute l’équipe.',
      avatarUploadBtn: 'Télécharger une photo',
      avatarRemoveBtn: 'Supprimer la photo',
      avatarSaved: 'Photo de Lexxina mise à jour',
      avatarAdminOnly: 'Seul l’Administrateur peut modifier la photo de Lexxina.',
      chooseEngineTitle: 'Moteur d’Intelligence de Lexxina',
      option1Label: '1re Option',
      modeGeminiTitle: 'Connecter à Google Gemini',
      modeGeminiDesc: 'Conversation naturelle avancée avec recherche Google en temps réel sur le droit du travail et accès complet aux menus.',
      tierLabel: 'Forfait Gemini',
      tierFreeTitle: 'Forfait Gratuit',
      tierFreeDesc: 'Réponses rapides et fluides avec raisonnement équilibré et recherche web.',
      tierPaidTitle: 'Forfait Payant (Raisonnement Approfondi)',
      tierPaidDesc: 'Analyse approfondie maximale pour les dossiers disciplinaires complexes.',
      geminiSecretsNote: 'Google Gemini est déjà connecté de manière sécurisée via le serveur de la plateforme.',
      option2Label: '2e Option',
      modeNativeTitle: 'Configuration Lexxina de l’Application',
      modeNativeDesc: 'Moteur natif intégré à Lexylabora consultant directement vos dossiers, employés, délais et la Legislação Laboral Vigente sans API externe.',
      nativeStatusReady: 'Intégré · Sans API externe',
      nativeFeaturesNote: 'Fonctionne immédiatement sans frais d’API, analyse vos délais critiques en direct et peut consulter des sources web publiques.',
      option3Label: '3e Option',
      modeExternalTitle: 'Connecter d’Autres IA (ChatGPT, Claude, DeepSeek et Autres)',
      modeExternalDesc: 'Connectez Lexxina à OpenAI (ChatGPT), Anthropic (Claude), DeepSeek, Mistral, Groq, Grok (xAI), OpenRouter, Perplexity ou tout fournisseur compatible OpenAI.',
      providerLabel: 'Fournisseur d’IA',
      modelLabel: 'Modèle',
      customModelLabel: 'ID de modèle personnalisé (optionnel)',
      customModelPlaceholder: 'Ex. : gpt-4o-mini, claude-3-5-sonnet-latest...',
      customBaseUrlLabel: 'URL de base de l’API (HTTPS)',
      customBaseUrlPlaceholder: 'https://api.groq.com/openai/v1',
      externalSecretsNote: 'Configurez ici le fournisseur, le modèle et l’URL. Par sécurité, la clé secrète ({envVar}) reste exclusivement côté serveur.',
      serverReady: 'Configuré sur le serveur',
      serverNotConfigured: 'Clé serveur absente',
      refreshStatus: 'Actualiser le statut',
      behaviorTitle: 'Confidentialité, Données & Style',
      behaviorSubtitle: 'Définissez ce que Lexxina peut consulter et son ton de communication.',
      allowAppData: 'Accès complet aux données de l’application',
      allowAppDataDesc: 'Permet à Lexxina de consulter employés, dossiers, avertissements, suivis et délais.',
      allowWebSearch: 'Recherche internet pour les lois à jour',
      allowWebSearchDesc: 'Permet de vérifier les mises à jour de la LGT et des décrets du travail.',
      responseStyleLabel: 'Style de réponse',
      styleHuman: 'Naturel et humain',
      styleHumanDesc: 'Chaleureux, clair et pratique, comme une collègue RH.',
      styleLegal: 'Juridique technique',
      styleLegalDesc: 'Centré sur la rigueur légale et les articles de la Legislação Laboral Vigente.',
      styleExecutive: 'Exécutif et concis',
      styleExecutiveDesc: 'Résumés courts et orientés action pour décider vite.',
      testConnection: 'Tester la connexion de Lexxina',
      testing: 'Test en cours...',
      testSuccess: 'Connexion vérifiée',
      testFailed: 'Échec du test de connexion',
      autoSavedNote: 'Modifications enregistrées automatiquement',
      openLexinaSettings: 'Gérer le moteur de Lexxina',
      engineShortGeminiFree: 'Gemini · Gratuit',
      engineShortGeminiPaid: 'Gemini · Payant',
      engineShortNative: 'Lexxina Intégrée',
    },
    enums: {
      employeeStatus: { Ativo: 'Actif', Suspenso: 'Suspendu', Cessado: 'Sorti' },
      warningStatus: { Rascunho: 'Brouillon', Emitida: 'Émis', Assinada: 'Signé', Arquivada: 'Archivé', Cancelada: 'Annulé', Anulada: 'Invalidé' },
      warningSeverity: { Leve: 'Légère', Moderada: 'Modérée', Grave: 'Grave' },
      pdStatus: { 'Em Curso': 'En Cours', Suspenso: 'Suspendue', Concluído: 'Clôturée', Arquivado: 'Archivée', Cancelado: 'Annulée', Anulado: 'Invalidée' },
      maritalStatus: {
        'Solteiro(a)': 'Célibataire',
        'Casado(a)': 'Marié(e)',
        'Divorciado(a)': 'Divorcé(e)',
        'Viúvo(a)': 'Veuf / Veuve',
        'União de Facto': 'Union Libre',
      },
      contractType: {
        'Tempo Indeterminado': 'CDI',
        'Tempo Determinado': 'CDD',
        Estágio: 'Stage',
        'Comissão de Serviço': 'Détachement',
      },
      followUpType: {
        Atribuição: 'Affectation',
        Acompanhamento: 'Suivi',
        Diligência: 'Diligence',
        Cobrança: 'Relance',
        Conclusão: 'Clôture',
      },
      followUpPriority: { Normal: 'Normale', Alta: 'Haute', Urgente: 'Urgente' },
      followUpStatus: { Pendente: 'En attente', 'Em Andamento': 'En cours', Concluído: 'Terminé' },
    },
  },

  es: {
    nav: {
      inicio: 'Inicio',
      base_dados: 'Datos de Trabajadores',
      portal_trabalhador: 'Portal del Trabajador',
      documentos: 'Emisión de Documentos',
      advertencias: 'Amonestación Escrita',
      processos: 'Expediente Disciplinario',
      fecho_contas: 'Finiquito',
      atribuicoes: 'Asignaciones y Seguimiento',
      relatorios: 'Informes',
      definicoes: 'Configuración',
      suporte: 'Soporte Técnico',
      backoffice: 'Admin SaaS',
    },
    common: {
      languageLabel: 'Idioma',
      signOut: 'Cerrar Sesión',
      signInWithGoogle: 'Iniciar sesión con Google',
      authenticating: 'Autenticando...',
      workspace: 'Espacio de trabajo',
      myCompany: 'Mi Empresa',
      invitedTeam: 'Equipo Invitado',
      adminRole: 'Administrador',
      instructorRole: 'Instructor',
      teamMemberRole: 'Miembro de Equipo',
      lgtBadge: 'Conforme a la Legislación Laboral Vigente',
      save: 'Guardar',
      saving: 'Guardando...',
      saved: 'Guardado',
      cancel: 'Cancelar',
      close: 'Cerrar',
      delete: 'Eliminar',
      confirmDelete: 'Confirmar Eliminación',
      edit: 'Editar',
      view: 'Ver',
      printA4: 'Imprimir',
      downloadPdf: 'Descargar PDF',
      downloadDocx: 'Descargar DOCX',
      exporting: 'Exportando...',
      copyText: 'Copiar Texto',
      copied: 'Copiado',
      notifyGmail: 'Notificar por Gmail',
      translateAi: 'Adaptar Idioma (IA)',
      translating: 'Adaptando jurídicamente...',
      formattedPreview: 'Vista Previa Formateada',
      editText: 'Editar Texto',
      all: 'Todos',
      allDepartments: 'Todos los Departamentos',
      mine: 'Mis Expedientes',
      byInstructor: 'Instructor',
      search: 'Buscar',
      actions: 'Acciones',
      status: 'Estado',
      date: 'Fecha',
      code: 'Código',
      employee: 'Trabajador',
      department: 'Departamento',
      role: 'Cargo',
      phone: 'Contacto',
      email: 'Correo',
      none: 'Ninguno',
      recordAudio: 'Grabar Audio',
      stopAudio: 'Detener',
      uploadAudio: 'Subir Audio',
      transcribingAudio: 'Transcribiendo audio...',
      signatureReady: 'Firma lista',
      openMenu: 'Abrir menú lateral',
      closeMenu: 'Cerrar menú',
    },
    login: {
      kicker: 'Plataforma Corporativa de RR. HH. y Cumplimiento · Legislación Laboral Vigente',
      headline: 'Expedientes disciplinarios, documentos de RR. HH. y finiquitos en un solo lugar.',
      subtitle:
        'Gestione procesos disciplinarios en 6 fases, emita 32 modelos oficiales por texto, archivo o voz y apóyese en un Sistema Offline Inteligente conectado a su biblioteca de Legislación.',
      feature1Title: '6 Fases Legales',
      feature1Desc: 'Auto de apertura, Citación, Audiencia, Acta, Informe Final y Resolución.',
      feature2Title: 'Sistema Offline Inteligente, Voz y Legislación',
      feature2Desc: 'Lee textos, PDF/DOCX/XLSX y audio, cruza la Legislación y redacta con naturalidad.',
      feature3Title: 'Finiquitos, Firmas y Exportación',
      feature3Desc: 'Cálculos legales de liquidación, firma por correo y exportación PDF, DOCX y Excel.',
      panelTitle: 'Acceder a la Plataforma',
      panelSubtitle: 'Inicie sesión o cree su cuenta corporativa.',
      footerNote:
        'Los datos laborales y expedientes quedan protegidos en su organización con roles de Administrador e Instructor.',
    },
    dashboard: {
      title: 'Panel General de Cumplimiento Disciplinario',
      emitWarning: 'Emitir Amonestación',
      newPd: 'Nuevo Expediente',
      kpiEmployees: 'Trabajadores',
      kpiActiveEmployees: 'activos en el registro',
      kpiActivePds: 'Expedientes en Curso',
      kpiCompletedTotal: 'concluidos · total',
      kpiWarnings: 'Amonestaciones Escritas',
      kpiIssuedSigned: 'emitidas / firmadas',
      kpiCompliance: 'Cumplimiento Conforme Legislação Laboral Vigente',
      allDeadlinesOk: 'Todos los plazos legales bajo control',
      deadlineAlertsCount: 'alerta(s) de plazo legal',
      alertsTitle: 'Alertas de Plazos Legales — Conforme Legislação Laboral Vigente',
      recentPds: 'Expedientes Disciplinarios Recientes',
      recentPdsSub: 'Seguimiento del instructor asignado, fase y progreso.',
      viewAll: 'Ver todos',
      emptyPdsTitle: 'Ningún expediente disciplinario registrado',
      emptyPdsSub: 'Al incoar un expediente disciplinario, las 6 fases legales de la Legislação Laboral Vigente aparecerán aquí.',
      loadEmployeesFirst: 'Cargar Trabajadores Primero',
      colProcess: 'Expediente',
      colWorkerInstructor: 'Trabajador / Instructor',
      colPhase: 'Fase',
      colProgress: 'Progreso',
      phaseChartTitle: 'Expedientes por Fase Legal',
      phaseChartSub: 'Distribución actual en las 6 fases del procedimiento.',
      chartLabelProcesses: 'Expedientes',
      recentWarnings: 'Últimas Amonestaciones Escritas',
      manage: 'Gestionar',
      emptyWarnings: 'Ninguna amonestación escrita emitida hasta el momento.',
      openProcess: 'Abrir Expediente',
      assignedTo: 'Instructor',
      instructorsCount: 'instructor(es)',
    },
    employees: {
      title: 'Datos de Trabajadores',
      subtitle: 'Registro centralizado de personal, perfil contractual e historial disciplinario.',
      bulkImport: 'Importación Masiva',
      newEmployee: 'Nuevo Trabajador',
      searchPlaceholder: 'Buscar por n.º mecanográfico, nombre, cargo, documento...',
      emptyTitle: 'Aún no hay trabajadores registrados',
      emptyFilteredTitle: 'Ningún trabajador encontrado',
      emptySub: 'Registre trabajadores individualmente, importe su hoja Excel/CSV con la plantilla integrada o cargue ejemplos.',
      emptyFilteredSub: 'Ajuste los criterios de búsqueda o filtros para ver otros colaboradores.',
      addEmployee: 'Añadir Trabajador',
      importExcelCsv: 'Importar Excel / CSV',
      loadDemo: 'Cargar 4 Ejemplos',
      colMec: 'N.º Mec.',
      colWorker: 'Trabajador',
      colRoleDept: 'Cargo / Depto.',
      colAdmission: 'Ingreso',
      colContact: 'Contacto',
      colHistory: 'Historial',
      noRecords: 'Sin registros',
      modalCreateTitle: 'Registrar Nuevo Trabajador',
      modalEditTitle: 'Editar Ficha de Trabajador',
      modalSubtitle: 'Datos esenciales para gestión laboral y procedimientos disciplinarios (Conforme Legislação Laboral Vigente).',
      saveChanges: 'Guardar Cambios',
      registerEmployee: 'Registrar Trabajador',
      secIdentification: 'Identificación y Vínculo Laboral',
      secPersonal: 'Datos Personales, Documentación y Contactos',
      lblMec: 'N.º Mecanográfico *',
      lblFullName: 'Nombre Completo *',
      lblAdmission: 'Fecha de Ingreso',
      lblRole: 'Cargo',
      lblCategory: 'Categoría Profesional',
      lblDepartment: 'Departamento',
      lblContractType: 'Tipo de Contrato',
      lblStatus: 'Estado Contractual',
      lblMaritalStatus: 'Estado Civil',
      lblPhone: 'Teléfono',
      lblEmail: 'Correo Electrónico',
      lblBi: 'Documento de Identidad (BI)',
      lblNif: 'NIF',
      lblInss: 'N.º Seguridad Social (INSS)',
      lblWorkLocation: 'Centro de Trabajo',
      lblSupervisor: 'Superior Jerárquico',
      lblBaseSalary: 'Salario Base (AOA)',
      lblAddress: 'Domicilio',
      lblNotes: 'Observaciones Relevantes',
      sheetTitlePrefix: 'Ficha del Trabajador',
      newWarningAction: 'Nueva Amonestación Escrita',
      startPdAction: 'Incoar Expediente Disciplinario',
      bulkTitle: 'Importación Masiva de Trabajadores',
      bulkSubtitle: 'Descargue la plantilla oficial (.xlsx o .csv), complétela y súbala para importar hasta 200 trabajadores de una vez.',
      bulkStep1: '1. Descargar Plantilla Oficial',
      bulkStep2: '2. Subir Archivo Completado (.xlsx / .csv)',
      downloadExcelTemplate: 'Plantilla Excel (.xlsx)',
      downloadCsvTemplate: 'Plantilla CSV (.csv)',
      selectFile: 'Seleccionar Archivo',
      confirmImport: 'Confirmar Importación',
      importing: 'Importando...',
      deleteTitle: 'Eliminar Trabajador',
      deleteConfirmText: '¿Desea eliminar permanentemente la ficha de este trabajador?',
    },
    warnings: {
      title: 'Amonestación Escrita',
      subtitle: 'Plantillas Conforme Legislação Laboral Vigente con redacción formateada por IA, logotipo, firma, sello y notificación por Gmail.',
      newWarning: 'Nueva Amonestación Escrita',
      templatesTitle: 'Plantillas de Amonestación Integradas (Conforme Legislação Laboral Vigente)',
      templatesSub: 'Seleccione una plantilla para redactar con fundamento jurídico predefinido.',
      searchPlaceholder: 'Buscar por código, trabajador, plantilla...',
      emptyTitle: 'Ninguna amonestación escrita registrada',
      emptySub: 'Seleccione una plantilla arriba o pulse «Nueva Amonestación Escrita».',
      emptyNoEmpSub: 'Registre primero trabajadores en la Base de Datos.',
      colCode: 'Código',
      colWorker: 'Trabajador',
      colTemplate: 'Plantilla / Tipología',
      colSeverity: 'Gravedad',
      colDate: 'Fecha',
      colStatus: 'Estado',
      generateAi: 'Generar Amonestación Formateada (IA)',
      generatingAi: 'Redactando amonestación...',
      saveAndEmit: 'Guardar y Emitir A4',
      saveDraft: 'Guardar Borrador',
      officialTextTitle: 'Documento Oficial de Amonestación Escrita',
      officialTextSub: 'Formateado con negritas, cursivas y membrete institucional para descargar en PDF y DOCX.',
      modalNewTitle: 'Nueva Amonestación Escrita',
      modalEditTitle: 'Editar Amonestación Escrita',
      lblWorker: 'Trabajador *',
      selectWorker: 'Seleccionar trabajador...',
      lblTemplate: 'Plantilla de Infracción',
      lblSeverity: 'Gravedad',
      lblInfractionDate: 'Fecha de la Infracción',
      lblIssuedDate: 'Fecha de Emisión',
      lblStatus: 'Estado',
      lblLegalBasis: 'Fundamento Legal (Conforme Legislação Laboral Vigente)',
      lblSummary: 'Descripción de los Hechos (Texto o Audio) *',
      summaryPlaceholder: 'Describa objetivamente los hechos, fechas, horas e impacto...',
      emptyPreviewHint: 'Pulse «Generar Amonestación Formateada (IA)» para redactar el documento con logotipo y formato jurídico.',
      deleteTitle: 'Eliminar Amonestación',
      deleteConfirmText: '¿Desea eliminar definitivamente esta amonestación escrita?',
    },
    processes: {
      title: 'Expedientes Disciplinarios (PD)',
      subtitle: 'Gestión integral de las 6 fases de la Legislação Laboral Vigente con asignación de instructores, firmas individuales, entrada escrita/audio y Gmail.',
      openNewPd: 'Incoar Expediente Disciplinario',
      conductPd: 'Instruir Expediente',
      instructorLabel: 'Instructor del Expediente',
      instructorDefaultHint: 'Predeterminado: Usuario Actual',
      assignedFilterAll: 'Todos los Expedientes',
      assignedFilterMine: 'Asignados a Mí',
      searchPlaceholder: 'Buscar por código, trabajador, instructor, categoría...',
      emptyTitle: 'Ningún expediente disciplinario encontrado',
      emptySub: 'Incoe un nuevo expediente con su usuario como instructor predeterminado o deléguelo a un miembro del equipo.',
      emptyNoEmpSub: 'Añada primero trabajadores en la Base de Datos.',
      colCode: 'Código',
      colAccused: 'Trabajador Implicado',
      colInfractionInstructor: 'Infracción / Instructor',
      colPhase: 'Fase Actual',
      colProgress: 'Progreso',
      colStatus: 'Estado',
      generatePhaseAi: 'Generar Documento Formateado (IA)',
      generatingPhaseAi: 'Redactando documento...',
      savePhase: 'Guardar Fase',
      saveAndAdvance: 'Guardar y Avanzar Fase',
      completePd: 'Concluir Expediente Disciplinario',
      emitA4: 'Emitir / Descargar (PDF y DOCX)',
      backToList: 'Volver a la lista de expedientes',
      readOnlyNotice: 'Solo lectura: únicamente el instructor asignado o el Administrador pueden editar este expediente.',
      deadlinePrescription: 'Caducidad de Incoación (Conforme Legislação Laboral Vigente)',
      deadlineConvocation: 'Antelación de Citación',
      deadlineDecision: 'Plazo de Resolución Post-Audiencia',
      prescriptionOpened: 'Auto de apertura registrado en el expediente',
      defineKnowledgeDate: 'Definir fecha de conocimiento',
      knowledgeDateLabel: 'Conocimiento',
      pendingSchedule: 'Pendiente de programación',
      compliantDays: 'Conforme',
      attentionDays: 'Atención: plazo insuficiente',
      awaitingInterview: 'A la espera de la audiencia',
      withinDeadline: 'Dentro del plazo legal',
      deadlineExceeded: 'Plazo excedido',
      measureLabel: 'Medida',
      measurePending: 'Por resolver',
      workingDays: 'días hábiles',
      days: 'días',
      lblInfractionDate: 'Fecha de la Infracción',
      lblKnowledgeDate: 'Fecha de Conocimiento',
      lblPreventiveSuspension: 'Aplicar suspensión preventiva durante la instrucción (Conforme Legislação Laboral Vigente)',
      lblFactsInput: 'Relato de los Hechos (Texto o Audio)',
      lblConvocationDate: 'Fecha de Citación',
      lblInterviewDate: 'Fecha de Audiencia',
      lblInterviewTime: 'Hora de Audiencia',
      lblInterviewLocation: 'Lugar de Audiencia',
      lblChargeDetails: 'Detalle de Cargos y Pruebas',
      lblWorkerPresent: 'El trabajador compareció a la audiencia',
      lblAccompaniedBy: 'Acompañante (Representante Sindical / Compañero)',
      lblInterviewNotes: 'Declaraciones de Audiencia (Texto o Audio)',
      lblFinalMeasure: 'Medida Disciplinaria Propuesta / Aplicada (Conforme Legislação Laboral Vigente)',
      selectMeasure: 'Seleccionar medida disciplinaria...',
      lblDecisionDate: 'Fecha de Resolución / Comunicación',
      lblAdditionalReasoning: 'Fundamentación Adicional (Texto o Audio)',
      lblExtraAiNotes: 'Instrucciones Adicionales para la IA (Opcional)',
      emptyPreviewHint: 'Pulse el botón superior para generar este documento ya formateado con negritas, cursivas y logotipo.',
      modalNewSubtitle: 'Por defecto, el usuario autenticado asume como Instructor. El Administrador puede delegar a cualquier miembro del equipo.',
      lblWorkerAccused: 'Trabajador Implicado *',
      lblCategory: 'Categoría de Infracción Disciplinaria (Conforme Legislação Laboral Vigente)',
      lblSuspensionOpening: 'Determinar suspensión preventiva en el Auto de Apertura',
      lblInitialFacts: 'Relato Inicial de los Hechos (Texto o Audio) *',
      meDefaultTag: 'Yo · Predeterminado',
      deleteConfirmText: '¿Desea eliminar definitivamente este expediente disciplinario?',
      phases: {
        abertura: {
          short: 'Auto de Apertura',
          title: '01. Resolución de Apertura y Nombramiento de Instructor',
          subtitle: 'Incoación formal, control de caducidad y designación de instructor.',
          lgtNote: 'Plazo Conforme Legislação Laboral Vigente: incoar en un máximo de 22 días hábiles desde el conocimiento.',
        },
        convocatoria: {
          short: 'Citación',
          title: '02. Citación a Audiencia y Pliego de Cargos',
          subtitle: 'Notificación escrita de hechos imputados, fecha/lugar y derechos de defensa.',
          lgtNote: 'Plazo Conforme Legislação Laboral Vigente: antelación mínima de 3 días hábiles antes de la audiencia.',
        },
        entrevista: {
          short: 'Guion de Entrevista',
          title: '03. Guion de Entrevista Disciplinaria',
          subtitle: 'Guion de preguntas, comparecencia, acompañante y registro escrito o de audio.',
          lgtNote: 'Garantía (Conforme Legislação Laboral Vigente): audiencia obligatoria con derecho a acompañante de confianza.',
        },
        acta: {
          short: 'Acta de Audiencia',
          title: '04. Emisión del Acta de Entrevista',
          subtitle: 'Formalización fiel de las declaraciones prestadas para su firma.',
          lgtNote: 'Prueba documental esencial del principio de contradicción.',
        },
        relatorio: {
          short: 'Informe Final',
          title: '05. Informe Final del Instructor',
          subtitle: 'Valoración probatoria, auditoría de plazos y propuesta motivada de sanción.',
          lgtNote: 'Fundamentación jurídica y proporcionalidad Conforme Legislação Laboral Vigente.',
        },
        decisao: {
          short: 'Resolución Final',
          title: '06. Comunicación de la Resolución Disciplinaria Final',
          subtitle: 'Notificación escrita de la decisión al trabajador y cierre del expediente.',
          lgtNote: 'Plazo Conforme Legislação Laboral Vigente: comunicar por escrito en un máximo de 30 días tras la audiencia.',
        },
      },
      concludedPhase: 'Concluido',
    },
    reports: {
      title: 'Informes y Auditoría de Cumplimiento',
      subtitle: 'Métricas automatizadas, informe ejecutivo IA y exportación en Excel, PDF y Word (.docx).',
      exportExcel: 'Exportar Excel (.xlsx)',
      generateAiReport: 'Generar Informe Ejecutivo IA',
      generatingReport: 'Generando informe...',
      periodAll: 'Todo el Historial',
      period30d: 'Últimos 30 días',
      period90d: 'Últimos 90 días',
      periodYear: 'Año Actual',
      kpiTotalOccurrences: 'Total de Incidencias',
      kpiWarningsPeriod: 'Amonestaciones',
      kpiPdsPeriod: 'Expedientes Disciplinarios',
      kpiDismissals: 'Despidos / Sanciones Graves',
      chartDeptTitle: 'Incidencia por Departamento',
      chartDeptSub: 'Comparativa entre amonestaciones y expedientes disciplinarios por área.',
      chartDeptEmpty: 'Sin incidencias en el periodo seleccionado.',
      chartMeasuresTitle: 'Medidas Disciplinarias Aplicadas',
      chartMeasuresSub: 'Distribución de resoluciones en los expedientes.',
      chartMeasuresEmpty: 'Sin expedientes en este periodo.',
      topCategoriesTitle: 'Principales Tipologías de Infracciones',
      aiReportTitle: 'Informe Ejecutivo Automatizado de Cumplimiento (IA · Conforme Legislação Laboral Vigente)',
      aiReportSub: 'Síntesis analítica lista para la Dirección y auditoría interna.',
      aiReportEmptyHint: 'Genere el informe ejecutivo con IA para consolidar indicadores, riesgos laborales y plan preventivo.',
      seriesWarnings: 'Amonestaciones',
      seriesProcesses: 'Expedientes (PD)',
      noDecisionYet: 'En Instrucción / Sin Resolución',
    },
    settings: {
      title: 'Configuración de Empresa, Equipo y Cumplimiento',
      subtitle: 'Configure datos corporativos, equipo de instructores con firma individual, logotipo, sello oficial y plazos Conforme Legislação Laboral Vigente.',
      saveSettings: 'Guardar Configuración',
      saved: 'Configuración guardada',
      companySection: 'Datos de la Entidad Empleadora',
      teamSection: 'Equipo e Instructores Disciplinarios',
      teamSubtitle: 'El administrador puede designar instructores, gestionar firmas individuales y supervisar los expedientes asignados.',
      addInstructor: 'Miembro de Equipo',
      noInstructors: 'No hay instructores adicionales registrados. Añada miembros de su equipo para delegar expedientes.',
      mySignatureSection: 'Mi Firma Digital Personal (Instructor / Usuario)',
      mySignatureSubtitle: 'Se inserta automáticamente junto al sello de la empresa en los documentos emitidos bajo su instrucción.',
      saveMySignature: 'Guardar Mi Firma',
      mySignatureSaved: 'Firma guardada',
      identitySection: 'Logotipo, Firma Institucional y Sello Oficial',
      complianceSection: 'Numeración Automática y Plazos Legales (Conforme Legislação Laboral Vigente)',
      lblMyName: 'Mi Nombre',
      lblMyTitle: 'Cargo / Función',
      lblMySignature: 'Firma Digital (Dibujar o Subir PNG)',
      lblCompanyName: 'Razón Social de la Empresa',
      lblNif: 'NIF',
      lblCity: 'Ciudad / Provincia',
      lblAddress: 'Dirección de la Sede',
      lblPhone: 'Teléfono',
      lblEmail: 'Correo Institucional / Cumplimiento',
      lblWebsite: 'Sitio Web',
      lblLegalRep: 'Representante Legal / Dirección',
      lblLegalRepRole: 'Cargo del Representante',
      lblDefaultInstructor: 'Instructor Institucional Predeterminado',
      lblLogo: 'Logotipo de la Empresa',
      lblCorpSignature: 'Firma del Representante Legal de la Empresa (Ej.: CEO o DG)',
      lblStamp: 'Sello Oficial de la Empresa',
      lblStampText: 'Texto del Sello Digital',
      lblWarningPrefix: 'Prefijo de Amonestaciones',
      lblPdPrefix: 'Prefijo de Expedientes (PD)',
      lblNextWarning: 'Siguiente N.º Amonestación',
      lblNextPd: 'Siguiente N.º Expediente',
      lblPrescriptionDays: 'Caducidad Incoación (días háb.)',
      lblConvocationMinDays: 'Antelación Citación (días háb.)',
      lblDecisionMaxDays: 'Plazo Máx. Resolución (días)',
      uploadImage: 'Subir Imagen',
      clearSignature: 'Borrar',
      drawHere: 'Dibuje su firma aquí',
      memberModalAdd: 'Añadir Miembro de Equipo',
      memberModalEdit: 'Editar Miembro de Equipo',
      lblMemberName: 'Nombre Completo *',
      lblMemberEmail: 'Correo Google del Miembro *',
      lblMemberRole: 'Rol de Acceso',
      lblMemberTitle: 'Cargo / Puesto',
      lblMemberDept: 'Departamento',
      lblMemberActive: 'Miembro activo (con acceso al espacio de trabajo)',
      lblMemberSignature: 'Firma Digital del Instructor',
      activeLabel: 'Activo',
      inactiveLabel: 'Inactivo',
      hasSignatureLabel: 'Con firma',
      noSignatureLabel: 'Sin firma',
      adminOnlyNotice: 'Solo el Administrador puede modificar los datos de la empresa y gestionar los instructores.',
    },
    gmail: {
      modalTitle: 'Enviar Notificación Oficial por Gmail',
      modalSubtitle: 'Revise los destinatarios y el contenido antes de confirmar el envío desde su cuenta de Gmail.',
      connectNeeded: 'Para enviar correos directamente por Gmail, conecte su cuenta de Google en esta sesión.',
      connectButton: 'Conectar Gmail con Google',
      recipientsLabel: 'Destinatarios sugeridos',
      extraRecipientsLabel: 'Otros destinatarios (separados por coma)',
      subjectLabel: 'Asunto del Correo',
      messageLabel: 'Cuerpo de la Notificación',
      confirmNotice: 'Confirmación obligatoria: este correo se enviará en su nombre mediante Gmail a los destinatarios indicados.',
      confirmSend: 'Confirmar y Enviar por Gmail',
      sending: 'Enviando por Gmail...',
      sentSuccess: 'Notificación enviada correctamente mediante Gmail.',
    },
    document: {
      previewSub: 'Documento oficial A4 listo para imprimir o descargar en PDF y Word (.docx)',
      reference: 'Referencia',
      date: 'Fecha',
      employerSign: 'Por la Entidad Empleadora',
      instructorSign: 'El Instructor del Expediente',
      workerReceipt: 'Acuse de Recibo del Trabajador',
      receivedCopyOn: 'Recibí copia el: ____ / ____ / ________',
      legalFooter: 'Documento emitido conforme a la Legislación Laboral Vigente.',
    },
    assignments: {
      title: 'Asignación de Expedientes y Follow-Up',
      subtitle: 'Designe instructores, supervise la carga de casos por miembro, registre diligencias y envíe recordatorios por Gmail.',
      newFollowUp: 'Registrar Follow-Up',
      nominateInstructor: 'Miembro de Equipo',
      reassignInstructor: 'Reasignar Instructor',
      kpiInstructors: 'Instructores Activos',
      kpiInstructorsSub: 'miembros habilitados para instruir',
      kpiAssignedCases: 'Expedientes en Instrucción',
      kpiAssignedCasesSub: 'casos activos bajo seguimiento',
      kpiPendingFollowUps: 'Follow-Ups Pendientes',
      kpiOverdueCount: 'vencidos',
      kpiNoOverdue: 'sin retrasos registrados',
      kpiCompletionRate: 'Cumplimiento de Follow-Up',
      kpiCompletedCount: 'seguimientos concluidos',
      tabPortfolio: 'Cartera y Asignaciones',
      tabAgenda: 'Agenda de Follow-Up',
      tabTeam: 'Equipo de Instructores',
      workloadTitle: 'Carga por Instructor',
      workloadSub: 'Pulse en un instructor para filtrar sus expedientes asignados y pendientes.',
      workloadAllInstructors: 'Ver Todos los Instructores',
      activeCasesShort: 'activos',
      pendingShort: 'pendientes',
      overdueShort: 'vencidos',
      colProcessWorker: 'Expediente / Trabajador',
      colAssignedInstructor: 'Instructor Designado',
      colPhaseProgress: 'Fase y Progreso',
      colNextFollowUp: 'Último / Próximo Follow-Up',
      noFollowUpYet: 'Sin follow-up registrado',
      overdueTag: 'Vencido',
      dueTodayTag: 'Vence hoy',
      logFollowUp: 'Follow-Up',
      remindGmail: 'Recordar por Gmail',
      reassignAction: 'Reasignar',
      emptyPortfolioTitle: 'Ningún expediente en este filtro',
      emptyPortfolioSub: 'Cambie el filtro de instructor o incoe un nuevo Expediente Disciplinario.',
      emptyAgendaTitle: 'Ningún follow-up o diligencia registrada',
      emptyAgendaSub: 'Registre seguimientos periódicos, diligencias o recordatorios para controlar cada fase.',
      filterAllTypes: 'Todos los Tipos',
      filterAllPriorities: 'Todas las Prioridades',
      markInProgress: 'En Curso',
      markCompleted: 'Concluir',
      reopenTask: 'Reabrir',
      modalReassignTitle: 'Designar / Reasignar Instructor del Expediente',
      modalReassignSub: 'El cambio quedará registrado automáticamente en el historial de seguimiento del expediente.',
      lblCurrentInstructor: 'Instructor Actual',
      lblNewInstructor: 'Nuevo Instructor Designado *',
      lblHandoffNotes: 'Directrices / Motivo de la Asignación',
      handoffPlaceholder: 'Indique instrucciones específicas, prioridad o motivo del relevo de instrucción...',
      lblNextFollowUpDate: 'Fecha del Próximo Follow-Up (Opcional)',
      lblNotifyNewInstructor: 'Abrir notificación Gmail al nuevo instructor tras guardar',
      confirmReassign: 'Confirmar Asignación',
      modalFollowUpNewTitle: 'Registrar Seguimiento / Follow-Up',
      modalFollowUpEditTitle: 'Editar Seguimiento / Follow-Up',
      modalFollowUpSub: 'Documente diligencias, avances o recordatorios vinculados al expediente disciplinario.',
      lblSelectProcess: 'Expediente Disciplinario *',
      lblEntryType: 'Tipo de Registro',
      lblFollowUpTitle: 'Asunto / Diligencia *',
      followUpTitlePlaceholder: 'Ej.: Confirmar entrega de citación y acuse de recibo firmado',
      lblFollowUpNotes: 'Detalles, Valoración o Próximos Pasos',
      followUpNotesPlaceholder: 'Anote el estado reportado por el instructor, pruebas pendientes o directrices...',
      lblDueDate: 'Plazo / Fecha de Follow-Up',
      lblPriority: 'Prioridad',
      lblResponsible: 'Instructor Responsable',
      saveFollowUp: 'Guardar Follow-Up',
      teamDirectoryTitle: 'Gestión de Equipo e Instructores',
      teamDirectorySub: 'Revise la carga activa, firmas disponibles y designe nuevos instructores.',
      colInstructor: 'Instructor / Correo',
      colDeptRole: 'Perfil / Departamento',
      colCaseload: 'Expedientes Activos',
      colFollowUps: 'Follow-Ups Abiertos',
      colSignature: 'Firma',
      timelineTitle: 'Historial de Asignación y Follow-Up',
      timelineSub: 'Registro cronológico de designaciones de instructor, diligencias y recordatorios de este expediente.',
      timelineEmpty: 'Aún no hay registros de follow-up para este expediente.',
      recordedBy: 'Registrado por',
      dueLabel: 'Plazo',
      completedLabel: 'Concluido el',
      deleteFollowUpConfirm: '¿Desea eliminar permanentemente este registro de follow-up?',
      dashboardPendingTitle: 'Seguimientos y Follow-Ups Pendientes',
      dashboardPendingSub: 'Diligencias asignadas a los instructores que requieren seguimiento.',
      openAssignmentsCenter: 'Gestionar Asignaciones y Follow-Up',
    },
    pwa: {
      installApp: 'Instalar Aplicación (PWA)',
      installedLabel: 'Aplicación instalada',
      installHint: 'Acceso rápido y alertas de plazos legales',
      iosModalTitle: 'Instalar Lexylabora en iOS',
      iosModalSub: 'Añade a la pantalla de inicio para acceso directo y alertas.',
      iosStep1: 'Pulsa el botón Compartir en la barra de Safari.',
      iosStep2: 'Desliza y selecciona «Añadir a pantalla de inicio».',
      iosStep3: 'Confirma pulsando «Añadir» en la esquina superior derecha.',
      offlineBanner: 'Modo sin conexión activo — los cambios se sincronizarán al recuperar la red.',
      onlineRestored: 'Conexión restablecida. Datos sincronizados correctamente.',
    },
    notifications: {
      centerTitle: 'Centro de Notificaciones',
      centerSubtitle: 'Alertas automáticas de plazos Conforme Legislação Laboral Vigente y seguimientos.',
      unreadCount: 'sin leer',
      allCaughtUp: 'Todas las alertas leídas',
      emptyTitle: 'Sin alertas activas en este filtro',
      emptySub: 'Todos los plazos legales de la Legislação Laboral Vigente y seguimientos están al día.',
      markAllRead: 'Marcar leídas',
      pushTitle: 'Notificaciones Push del Sistema',
      pushEnabled: 'Activas — alertas de plazos y entrevistas en tiempo real',
      pushDisabled: 'Pausadas — activa para recibir alertas en este dispositivo',
      pushBlocked: 'Bloqueadas en el navegador — permite en la configuración del sitio',
      pushUnsupported: 'Este navegador no admite notificaciones Push nativas',
      enablePush: 'Activar Push',
      disablePush: 'Pausar',
      sendTest: 'Probar notificación Push y Toast',
      testSentTitle: 'Notificaciones Push Lexylabora Activas',
      testSentBody: 'Las alertas de plazos Conforme Legislação Laboral Vigente, entrevistas y seguimientos funcionan correctamente.',
      openAction: 'Abrir',
      filterAll: 'Todas',
      filterCritical: 'Críticas',
      filterDeadlines: 'Plazos LGT',
      filterFollowUps: 'Follow-Ups',
      pushEnabledToastTitle: 'Notificaciones Push activadas',
      pushEnabledToastBody: 'Recibirás alertas automáticas de caducidad, convocatorias, entrevistas y seguimientos.',
      pushDeniedToastTitle: 'Permiso Push bloqueado',
      pushDeniedToastBody: 'Habilita las notificaciones en la configuración del navegador para recibir alertas.',
      digestTitle: 'Alertas de Cumplimiento y Plazos',
      digestBody: 'Hay {count} alerta(s) activa(s) de plazos Conforme Legislação Laboral Vigente y seguimientos pendientes.',
      newAssignmentTitle: 'Nuevo Expediente Disciplinario Asignado',
      newFollowUpTitle: 'Nuevo Follow-Up Registrado',
      catPrescription: 'Caducidad Conforme Legislação Laboral Vigente',
      catConvocation: 'Plazo de Convocatoria',
      catInterview: 'Entrevista Disciplinaria',
      catDecision: 'Plazo de Decisión Final',
      catFollowUp: 'Follow-Up / Diligencia',
      catAssignment: 'Asignación de Expediente',
      prescriptionExpiredBody: '{employee}: {elapsed} días hábiles desde el conocimiento (límite legal: {limit}).',
      prescriptionSoonBody: '{employee}: quedan {remaining} día(s) hábil(es) para emitir el Auto de Apertura.',
      convocationShortBody: '{employee}: solo {gap} día(s) hábil(es) entre convocatoria y entrevista (mínimo: {min}).',
      interviewTodayBody: 'Entrevista disciplinaria con {employee} programada para hoy a las {time}.',
      interviewSoonBody: 'Entrevista disciplinaria con {employee} en {days} día(s) ({date}).',
      decisionExpiredBody: '{employee}: han pasado {elapsed} días tras la entrevista (límite legal: {limit} días).',
      decisionSoonBody: '{employee}: quedan {remaining} día(s) para notificar la Decisión Final.',
      followUpOverdueBody: '«{title}» ({assignee}) venció el {date} y sigue pendiente.',
      followUpTodayBody: '«{title}» ({assignee}) vence hoy.',
    },
    themes: {
      label: 'Tema',
      popoverTitle: 'Apariencia y Temas',
      popoverSubtitle: 'Elige la paleta de colores y el modo de visualización.',
      settingsTitle: 'Apariencia y Temas de la Plataforma',
      settingsSubtitle: 'Personaliza el tema visual (Claro, Oscuro, Rojo, Amarillo, Verde o Morado). Los documentos oficiales A4 mantienen siempre el fondo blanco.',
      darkSurfaceToggle: 'Superficie Oscura',
      switchToDark: 'Activar Modo Oscuro',
      switchToLight: 'Activar Modo Claro',
      presets: {
        light: 'Claro',
        dark: 'Oscuro',
        red: 'Rojo',
        amber: 'Amarillo',
        emerald: 'Verde',
        violet: 'Morado',
      },
    },
    lexina: {
      launcherLabel: 'Hablar con Lexxina',
      subtitle: 'Asistente Laboral y App · Web en vivo',
      webBadge: 'Web activa',
      greetingNamed: '¡Hola, {name}! Soy Lexxina.',
      greetingGeneric: '¡Hola! Soy Lexxina.',
      introBody:
        'Tengo acceso en tiempo real a todos los datos y menús de tu plataforma y consulto internet para obtener legislación laboral actualizada de Angola (Conforme Legislação Laboral Vigente, decretos, INSS, IRT y jurisprudencia). ¿En qué te ayudo hoy?',
      suggestionsLabel: 'Prueba preguntar',
      prompt1: 'Haz un resumen de los expedientes activos, plazos críticos y seguimientos pendientes.',
      prompt2: '¿Qué establece la Legislação Laboral Vigente de Angola sobre los plazos disciplinarios y el despido?',
      prompt3: '¿Qué trabajadores tienen amonestaciones o expedientes disciplinarios registrados?',
      prompt4: 'Explícame paso a paso cómo emitir una citación, descargar DOCX y enviar por Gmail.',
      inputPlaceholder: 'Pregunta a Lexxina sobre expedientes, personal, menús o leyes...',
      listeningPlaceholder: 'Escuchando tu voz...',
      thinking: 'Lexxina está consultando tus datos y la legislación...',
      sourcesLabel: 'Fuentes web consultadas',
      clearChat: 'Limpiar conversación',
      expand: 'Ampliar ventana',
      collapse: 'Reducir ventana',
      close: 'Cerrar Lexxina',
      send: 'Enviar mensaje',
      copyReply: 'Copiar respuesta',
      startVoice: 'Dictar por voz',
      stopVoice: 'Detener grabación',
      errorGeneric: 'Lexxina no pudo responder en este momento. Inténtalo de nuevo.',
    },
    lexinaSettings: {
      tabGeneral: 'Empresa, Equipo y Cumplimiento',
      tabCompany: 'Empresa y Marca',
      tabTeam: 'Equipo y Firmas',
      tabCompliance: 'Cumplimiento y Numeración',
      tabAppearance: 'Apariencia y Temas',
      tabLexina: 'Gestión de Lexxina',
      title: 'Gestión de la Asistente Lexxina',
      subtitle: 'Personaliza la foto del botón de Lexxina, elige su motor de inteligencia, controla el acceso a los datos y la búsqueda legal.',
      activeEngineLabel: 'Motor activo',
      enableWidget: 'Activar la asistente Lexxina en la aplicación',
      enableWidgetDesc: 'Muestra el botón flotante de Lexxina en todas las pantallas.',
      avatarSectionTitle: 'Foto del Botón de Lexxina',
      avatarSectionDesc: 'Sube una foto o avatar personalizado que aparecerá en el botón flotante y en el encabezado de Lexxina para todo el equipo.',
      avatarUploadBtn: 'Subir Foto',
      avatarRemoveBtn: 'Quitar Foto',
      avatarSaved: 'Foto de Lexxina actualizada',
      avatarAdminOnly: 'Solo el Administrador puede cambiar la foto de Lexxina.',
      chooseEngineTitle: 'Motor de Inteligencia de Lexxina',
      option1Label: '1.ª Opción',
      modeGeminiTitle: 'Conectar con Google Gemini',
      modeGeminiDesc: 'Conversación natural avanzada con búsqueda de Google en tiempo real para legislación laboral y acceso a todos los menús.',
      tierLabel: 'Plan de Gemini',
      tierFreeTitle: 'Plan Gratuito',
      tierFreeDesc: 'Respuestas rápidas y ágiles con razonamiento equilibrado y búsqueda web.',
      tierPaidTitle: 'Plan de Pago (Razonamiento Profundo)',
      tierPaidDesc: 'Máxima profundidad analítica para expedientes disciplinarios complejos.',
      geminiSecretsNote: 'Google Gemini ya está conectado de forma segura a través del servidor de la plataforma.',
      option2Label: '2.ª Opción',
      modeNativeTitle: 'Configuración de Lexxina de la App',
      modeNativeDesc: 'Motor nativo integrado en Lexylabora que consulta en directo tus expedientes, trabajadores, plazos y la Legislação Laboral Vigente sin API externa.',
      nativeStatusReady: 'Integrado · Sin API externa',
      nativeFeaturesNote: 'Funciona al instante sin costes de API, analiza plazos críticos en vivo y puede consultar referencias web públicas.',
      option3Label: '3.ª Opción',
      modeExternalTitle: 'Conectar con Otras IAs (ChatGPT, Claude, DeepSeek y Otros)',
      modeExternalDesc: 'Conecta Lexxina con OpenAI (ChatGPT), Anthropic (Claude), DeepSeek, Mistral, Groq, Grok (xAI), OpenRouter, Perplexity o cualquier proveedor compatible con OpenAI.',
      providerLabel: 'Proveedor de IA',
      modelLabel: 'Modelo',
      customModelLabel: 'ID de modelo personalizado (opcional)',
      customModelPlaceholder: 'Ej.: gpt-4o-mini, claude-3-5-sonnet-latest...',
      customBaseUrlLabel: 'URL Base de la API (HTTPS)',
      customBaseUrlPlaceholder: 'https://api.groq.com/openai/v1',
      externalSecretsNote: 'Configura aquí el proveedor, modelo y URL. Por seguridad, la clave secreta ({envVar}) permanece exclusivamente en el servidor.',
      serverReady: 'Configurado en el servidor',
      serverNotConfigured: 'Clave pendiente en servidor',
      refreshStatus: 'Actualizar estado',
      behaviorTitle: 'Privacidad, Datos y Estilo de Conversación',
      behaviorSubtitle: 'Controla qué puede consultar Lexxina y cómo se comunica con tu equipo.',
      allowAppData: 'Acceso completo a los datos de la aplicación',
      allowAppDataDesc: 'Permite a Lexxina consultar trabajadores, expedientes, advertencias, seguimientos y plazos.',
      allowWebSearch: 'Búsqueda en internet de leyes actualizadas',
      allowWebSearchDesc: 'Permite verificar cambios recientes en la LGT y decretos laborales.',
      responseStyleLabel: 'Estilo de respuesta',
      styleHuman: 'Natural y humano',
      styleHumanDesc: 'Cercano, claro y práctico, como una compañera experta en RRHH.',
      styleLegal: 'Técnico jurídico',
      styleLegalDesc: 'Centrado en rigor normativo y artículos de la Legislação Laboral Vigente.',
      styleExecutive: 'Ejecutivo y directo',
      styleExecutiveDesc: 'Resúmenes breves en puntos clave para decisiones rápidas.',
      testConnection: 'Probar conexión de Lexxina',
      testing: 'Probando conexión...',
      testSuccess: 'Conexión verificada',
      testFailed: 'Error al probar la conexión',
      autoSavedNote: 'Cambios guardados automáticamente',
      openLexinaSettings: 'Gestionar motor de Lexxina',
      engineShortGeminiFree: 'Gemini · Gratuito',
      engineShortGeminiPaid: 'Gemini · Pago',
      engineShortNative: 'Lexxina de la App',
    },
    enums: {
      employeeStatus: { Ativo: 'Activo', Suspenso: 'Suspendido', Cessado: 'Cesado' },
      warningStatus: { Rascunho: 'Borrador', Emitida: 'Emitida', Assinada: 'Firmada', Arquivada: 'Archivada', Cancelada: 'Cancelada', Anulada: 'Anulada' },
      warningSeverity: { Leve: 'Leve', Moderada: 'Moderada', Grave: 'Grave' },
      pdStatus: { 'Em Curso': 'En Curso', Suspenso: 'Suspendido', Concluído: 'Concluido', Arquivado: 'Archivado', Cancelado: 'Cancelado', Anulado: 'Anulado' },
      maritalStatus: {
        'Solteiro(a)': 'Soltero(a)',
        'Casado(a)': 'Casado(a)',
        'Divorciado(a)': 'Divorciado(a)',
        'Viúvo(a)': 'Viudo(a)',
        'União de Facto': 'Unión de Hecho',
      },
      contractType: {
        'Tempo Indeterminado': 'Indefinido',
        'Tempo Determinado': 'Plazo Fijo',
        Estágio: 'Prácticas',
        'Comissão de Serviço': 'Comisión de Servicio',
      },
      followUpType: {
        Atribuição: 'Asignación',
        Acompanhamento: 'Seguimiento',
        Diligência: 'Diligencia',
        Cobrança: 'Recordatorio',
        Conclusão: 'Cierre',
      },
      followUpPriority: { Normal: 'Normal', Alta: 'Alta', Urgente: 'Urgente' },
      followUpStatus: { Pendente: 'Pendiente', 'Em Andamento': 'En Curso', Concluído: 'Concluido' },
    },
  },
};

export const I18N: Record<AppLanguage, TranslationDict> = {
  'pt-ao': deepConvertToAngolaPreAO90(BASE_I18N.pt),
  ...BASE_I18N,
};

export function tEnum(
  lang: AppLanguage,
  group: keyof TranslationDict['enums'],
  value: string
): string {
  return (I18N[lang] || I18N['pt-ao']).enums[group][value] || value;
}
