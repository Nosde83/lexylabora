import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Cpu,
  FileCheck2,
  FileText,
  Globe,
  Lock,
  Mic,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { AppLanguage } from '../types';
import { isAiEngineAllowed, usePlanAccess } from './PlanAccessContext';
import {
  DEFAULT_AUTOMATION_CONFIG,
  readAutomationConfig,
  saveAutomationConfig,
  subscribeAutomationConfig,
  type AutomationConfig,
  type DocumentEngineMode,
  type OfflineDraftingStyle,
} from '../utils/automationConfig';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';

interface AutomationSettingsPanelProps {
  language: AppLanguage;
}

export const AutomationSettingsPanel: React.FC<AutomationSettingsPanelProps> = ({ language }) => {
  const { allowedAiEngines, onOpenUpgradePlan } = usePlanAccess();
  const offlineAllowed = isAiEngineAllowed('offline', allowedAiEngines);
  const geminiAllowed = isAiEngineAllowed('gemini', allowedAiEngines);

  const [config, setConfig] = useState<AutomationConfig>(() => readAutomationConfig());
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    return subscribeAutomationConfig((next) => setConfig(next));
  }, []);

  const updateConfig = (patch: Partial<AutomationConfig>) => {
    const next = saveAutomationConfig({ ...config, ...patch });
    setConfig(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleResetDefault = () => {
    const next = saveAutomationConfig({ ...DEFAULT_AUTOMATION_CONFIG });
    setConfig(next);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const copy = useMemo(() => {
    if (language === 'en') {
      return {
        title: 'Document Generation Automation',
        subtitle:
          'Choose how Lexylabora automatically drafts Written Warnings, all 6 Disciplinary Process documents, and Executive Compliance Reports.',
        saved: 'Saved automatically',
        resetBtn: 'Restore Default (Offline)',
        engineHeading: 'Automatic Document Generation Engine',
        engineSub: 'Select the primary engine used whenever you click "Generate Document".',
        offlineTitle: 'Offline System',
        offlineBadge: 'Default',
        offlineDesc:
          'Smart autonomous drafting engine independent of external AI APIs. Reads texts & files (PDF/DOCX/XLSX), listens to & interprets voice audio, cross-checks your «Legislation» library and contextual internet references when online, and drafts natural, coherent, logically reasoned documents with zero quota limits.',
        offlinePoints: [
          'Reads texts, PDF/DOCX/XLSX files & listens/interprets audio locally',
          'Cross-checks app «Legislation» library & optional internet research',
          'Natural, coherent legal prose with sharp reasoning & 0 API quota errors',
        ],
        geminiTitle: 'AI System via API (Gemini)',
        geminiBadge: 'Generative AI',
        geminiDesc:
          'Uses Google Gemini API to dynamically draft customized legal narratives with real-time streaming based on the case facts and context.',
        geminiPoints: [
          'Adaptive contextual legal prose via Gemini API',
          'Live progress streaming during drafting',
          'Requires active internet connection & API quota',
        ],
        optionsHeading: 'Automation & Drafting Options',
        optionsSub: 'Fine-tune how documents are automatically assembled and safeguarded.',
        offlineLegTitle: 'Cross-Check App «Legislation» Library Automatically',
        offlineLegDesc:
          'Searches diplomas, regulations, and articles uploaded under Settings → Legislation and embeds grounded legal citations into Offline System drafts.',
        offlineWebTitle: 'Contextual Public Internet Research (When Online)',
        offlineWebDesc:
          'When connected to the internet, consults public legal references (without ever sending personal employee data) to enrich doctrinal framing; falls back seamlessly when offline.',
        offlineAudioDocTitle: 'Local Voice Listening & File Reading (PDF, DOCX, XLSX, TXT)',
        offlineAudioDocDesc:
          'Enables local voice recognition & prose polishing during audio recording and instant in-browser document reading across Warnings, Disciplinary Cases, and HR Documents.',
        fallbackTitle: 'Automatic Fallback to Offline System',
        fallbackDesc:
          'When using Gemini API mode, automatically switch to the Offline System if the API reaches quota limits or loses connection so generation never fails.',
        lgtCitationsTitle: 'Automatic Conforme Legislação Laboral Vigente Legal Citations & Deadlines',
        lgtCitationsDesc:
          'Insert Angolan Labour Law (Applicable Labour Legislation) references and automatic verification of statutory deadlines (22 working days, 3 working days, 30 days).',
        signaturesTitle: 'Automatic Signature & Witness Blocks',
        signaturesDesc:
          'Append structured signature fields for Employer, Instructor, Worker receipt, and two Witnesses for refusal cases.',
        checklistTitle: 'Statutory Compliance Notes & Checklists',
        checklistDesc:
          'Include built-in Conforme Legislação Laboral Vigente procedural compliance guidance and delivery notes at the end of generated pieces.',
        styleTitle: 'Offline Drafting Tone',
        styleFormal: 'Formal Legal (LGT)',
        styleFormalDesc: 'Detailed institutional prose with full procedural framing.',
        styleDirect: 'Executive & Direct',
        styleDirectDesc: 'Concise, objective legal text focused on facts and determination.',
        coverageTitle: 'Documents Covered by Automation',
        coverageItems: [
          'Written Warnings (Recorded Admonition)',
          '01. Opening Order (Despacho de Abertura)',
          '02. Notice of Hearing & Charges (Convocatória)',
          '03. Structured Interview Guide (Guião)',
          '04. Interview Minutes (Acta de Entrevista)',
          '05. Final Process Report (Relatório Final)',
          '06. Final Decision Notice (Decisão Final)',
          'Executive Compliance Report',
        ],
      };
    }

    if (language === 'fr') {
      return {
        title: 'Automatisation de la Génération de Documents',
        subtitle:
          'Choisissez comment Lexylabora rédige automatiquement les Avertissements Écrits, les 6 pièces de la Procédure Disciplinaire et les Rapports Exécutifs.',
        saved: 'Enregistré automatiquement',
        resetBtn: 'Restaurer par défaut (Hors ligne)',
        engineHeading: 'Moteur de Génération Automatique de Documents',
        engineSub:
          'Sélectionnez le système principal utilisé lors de la génération automatique.',
        offlineTitle: 'Système Hors Ligne',
        offlineBadge: 'Par défaut',
        offlineDesc:
          'Moteur intelligent autonome indépendant des API externes. Lit textes et fichiers (PDF/DOCX/XLSX), écoute et interprète l’audio, croise votre bibliothèque « Législation » et la recherche web contextuelle en ligne, et rédige avec naturel, logique et cohérence sans quota.',
        offlinePoints: [
          'Lit textes, fichiers PDF/DOCX/XLSX et écoute/interprète la voix localement',
          'Croise la bibliothèque « Législation » et la recherche contextuelle en ligne',
          'Rédaction juridique naturelle, logique et cohérente sans erreur de quota',
        ],
        geminiTitle: 'Système IA par API (Gemini)',
        geminiBadge: 'IA Générative',
        geminiDesc:
          'Utilise l’API Google Gemini pour rédiger des textes juridiques contextuels en streaming à partir des faits du dossier.',
        geminiPoints: [
          'Rédaction juridique contextuelle via l’API Gemini',
          'Streaming en temps réel avec progression',
          'Nécessite Internet et un quota API disponible',
        ],
        optionsHeading: 'Options d’Automatisation Documentaire',
        optionsSub: 'Personnalisez l’assemblage automatique et la continuité de service.',
        offlineLegTitle: 'Croisement Automatique avec la Bibliothèque « Législation »',
        offlineLegDesc:
          'Recherche les textes et articles chargés dans Paramètres → Législation et les intègre dans la motivation juridique.',
        offlineWebTitle: 'Recherche Web Contextuelle Publique (Si Connecté)',
        offlineWebDesc:
          'Consulte des références juridiques publiques lorsque la connexion est active (sans jamais transmettre de données personnelles).',
        offlineAudioDocTitle: 'Écoute Audio Locale et Lecture de Fichiers (PDF/DOCX/XLSX)',
        offlineAudioDocDesc:
          'Active l’interprétation vocale locale et l’extraction directe de fichiers dans les Avertissements, Procédures et Documents RH.',
        fallbackTitle: 'Bascule Automatique vers le Système Hors Ligne',
        fallbackDesc:
          'En mode API Gemini, bascule automatiquement vers le Système Hors Ligne en cas de quota atteint ou de coupure réseau.',
        lgtCitationsTitle: 'Citations Légales et Délais Conforme Legislação Laboral Vigente Automatiques',
        lgtCitationsDesc:
          'Insère automatiquement les références à la Legislação Laboral Vigente et le calcul des délais légaux (22 jours ouvrés, 3 jours ouvrés, 30 jours).',
        signaturesTitle: 'Blocs de Signatures et Témoins Automatiques',
        signaturesDesc:
          'Ajoute les zones de signature de l’Employeur, de l’Instructeur, du Salarié et de deux Témoins.',
        checklistTitle: 'Notes et Checklists de Conformité',
        checklistDesc:
          'Intègre des rappels de conformité procédurale Conforme Legislação Laboral Vigente dans les pièces générées.',
        styleTitle: 'Style de Rédaction Hors Ligne',
        styleFormal: 'Formel Juridique (LGT)',
        styleFormalDesc: 'Rédaction institutionnelle complète et détaillée.',
        styleDirect: 'Exécutif et Direct',
        styleDirectDesc: 'Texte concis et objectif centré sur les faits et la décision.',
        coverageTitle: 'Documents Couverts par l’Automatisation',
        coverageItems: [
          'Avertissements Écrits',
          '01. Décision d’Ouverture',
          '02. Convocation et Exposé des Faits',
          '03. Guide d’Entretien Disciplinaire',
          '04. Procès-Verbal d’Entretien (Acta)',
          '05. Rapport Final du Processus',
          '06. Notification de Décision Finale',
          'Rapport Exécutif de Conformité',
        ],
      };
    }

    if (language === 'es') {
      return {
        title: 'Automatización de Generación de Documentos',
        subtitle:
          'Configure cómo Lexylabora genera automáticamente Advertencias Escritas, las 6 piezas del Proceso Disciplinario e Informes Ejecutivos.',
        saved: 'Guardado automáticamente',
        resetBtn: 'Restaurar Predeterminado (Offline)',
        engineHeading: 'Motor de Generación Automática de Documentos',
        engineSub:
          'Seleccione el sistema principal utilizado al pulsar «Generar Documento».',
        offlineTitle: 'Sistema Offline',
        offlineBadge: 'Predeterminado',
        offlineDesc:
          'Motor inteligente autónomo independiente de APIs externas. Lee textos y archivos (PDF/DOCX/XLSX), escucha e interpreta audio, contrasta su biblioteca «Legislación» e investigación en internet cuando hay conexión, y redacta con naturalidad, coherencia y lógica sin cuotas.',
        offlinePoints: [
          'Lee textos, archivos PDF/DOCX/XLSX y escucha/interpreta audio localmente',
          'Cruza la biblioteca «Legislación» e investigación contextual en internet',
          'Redacción natural, coherente y razonada sin errores de cuota API',
        ],
        geminiTitle: 'Sistema IA por API (Gemini)',
        geminiBadge: 'IA Generativa',
        geminiDesc:
          'Utiliza la API de Google Gemini para redactar narrativa jurídica adaptada a los hechos del caso en tiempo real.',
        geminiPoints: [
          'Redacción jurídica contextual mediante API Gemini',
          'Progreso en tiempo real durante la generación',
          'Requiere conexión a Internet y cuota API activa',
        ],
        optionsHeading: 'Opciones de Automatización Documental',
        optionsSub: 'Ajuste el contenido automático y la protección contra fallos.',
        offlineLegTitle: 'Cruce Automático con la Biblioteca «Legislación»',
        offlineLegDesc:
          'Busca diplomas y artículos cargados en Configuración → Legislación e integra la fundamentación en los documentos offline.',
        offlineWebTitle: 'Investigación Contextual en Internet (Con Conexión)',
        offlineWebDesc:
          'Consulta referencias jurídicas públicas cuando hay conexión (sin enviar nunca datos personales de trabajadores).',
        offlineAudioDocTitle: 'Escucha de Audio y Lectura Local de Archivos (PDF/DOCX/XLSX)',
        offlineAudioDocDesc:
          'Activa interpretación de voz local y lectura directa de documentos en Advertencias, Procesos y Documentos de RR. HH.',
        fallbackTitle: 'Respaldo Automático al Sistema Offline',
        fallbackDesc:
          'En modo API Gemini, cambia automáticamente al Sistema Offline si se agota la cuota o falla la red, evitando errores.',
        lgtCitationsTitle: 'Citas Legales y Plazos Conforme Legislação Laboral Vigente Automáticos',
        lgtCitationsDesc:
          'Incluye referencias a la Legislación Laboral Vigente y verificación automática de plazos (22 días hábiles, 3 días hábiles, 30 días).',
        signaturesTitle: 'Bloques de Firmas y Testigos Automáticos',
        signaturesDesc:
          'Añade bloques formales para Empleador, Instructor, recibí del Trabajador y dos Testigos.',
        checklistTitle: 'Notas y Checklist de Conformidad',
        checklistDesc:
          'Incluye recordatorios de cumplimiento procedimental Conforme Legislação Laboral Vigente en los documentos.',
        styleTitle: 'Estilo de Redacción Offline',
        styleFormal: 'Formal Jurídico (LGT)',
        styleFormalDesc: 'Prosa institucional completa y detallada.',
        styleDirect: 'Ejecutivo y Directo',
        styleDirectDesc: 'Texto conciso y objetivo centrado en hechos y resolución.',
        coverageTitle: 'Documentos Cubiertos por la Automatización',
        coverageItems: [
          'Advertencias Escritas',
          '01. Auto de Apertura',
          '02. Convocatoria y Relación de Hechos',
          '03. Guion de Entrevista Disciplinaria',
          '04. Acta de Entrevista',
          '05. Informe Final del Proceso',
          '06. Notificación de Decisión Final',
          'Informe Ejecutivo de Cumplimiento',
        ],
      };
    }

    const ptCopy = {
      title: 'Automação de Geração de Documentos',
      subtitle:
        'Escolha o motor e as regras de automação usadas pela app para gerar Advertências Escritas, as 6 peças do Processo Disciplinar e Relatórios Executivos.',
      saved: 'Guardado automaticamente',
      resetBtn: 'Restaurar Padrão (Offline)',
      engineHeading: 'Sistema de Geração Automática de Documentos',
      engineSub:
        'Selecione o motor principal utilizado sempre que gerar automaticamente qualquer peça documental.',
      offlineTitle: 'Sistema Offline',
      offlineBadge: 'Padrão',
      offlineDesc:
        'Motor autónomo inteligente que não depende de API externa. Lê textos e ficheiros (PDF, DOCX, XLSX), ouve e interpreta áudios localmente, pesquisa na biblioteca «Legislação» da app e na internet (quando ligado) e redige documentos com naturalidade, coerência, lógica e raciocínio jurídico apurado — 100% operacional offline e sem limites de quota.',
      offlinePoints: [
        'Lê textos, ficheiros (PDF/DOCX/XLSX/TXT) e ouve/interpreta áudios localmente',
        'Cruza os diplomas carregados em «Legislação» e pesquisa contextual na internet',
        'Redacção natural, coerente e fundamentada Conforme Legislação Laboral Vigente com zero erros de quota',
      ],
      geminiTitle: 'Sistema AI por API (Gemini)',
      geminiBadge: 'IA Generativa',
      geminiDesc:
        'Utiliza a API Google Gemini para redigir narrativas jurídicas personalizadas em tempo real com base nos factos e contexto do processo.',
      geminiPoints: [
        'Redação jurídica contextual via API Google Gemini',
        'Streaming em tempo real com progresso percentual',
        'Requer ligação à internet e quota de API disponível',
      ],
      optionsHeading: 'Opções de Automação Documental',
      optionsSub:
        'Personalize os elementos inseridos automaticamente nos documentos e as capacidades cognitivas do Sistema Offline.',
      offlineLegTitle: 'Cruzamento Automático com a Biblioteca «Legislação»',
      offlineLegDesc:
        'Pesquisa diplomas, regulamentos e artigos carregados em Definições → Legislação e enquadra os excertos directamente nos documentos gerados pelo Sistema Offline.',
      offlineWebTitle: 'Pesquisa Contextual na Internet (quando ligado)',
      offlineWebDesc:
        'Quando existe ligação à internet, consulta referências jurídicas públicas (sem nunca enviar dados pessoais de trabalhadores) para enriquecer o enquadramento; funciona 100% offline se não houver rede.',
      offlineAudioDocTitle: 'Escuta de Áudio e Leitura Local de Ficheiros (PDF, DOCX, XLSX, TXT)',
      offlineAudioDocDesc:
        'Activa a escuta e interpretação vocal local em directo e a leitura imediata de ficheiros nas Advertências, Processos Disciplinares e Emissão de Documentos.',
      fallbackTitle: 'Contingência Automática para Sistema Offline',
      fallbackDesc:
        'Quando estiver no modo API Gemini, se houver falha de rede ou limite de quota (429), a app conclui automaticamente pelo Sistema Offline sem apresentar erro.',
      lgtCitationsTitle: 'Citação Automática da Legislação Laboral Vigente e Verificação de Prazos',
      lgtCitationsDesc:
        'Insere enquadramento legal da Legislação Laboral Vigente e valida automaticamente os prazos de 22 dias úteis (abertura), 3 dias úteis (convocatória) e 30 dias (decisão).',
      signaturesTitle: 'Blocos de Assinatura e Testemunhas Automáticos',
      signaturesDesc:
        'Adiciona automaticamente campos de assinatura da Entidade Empregadora, Instrutor, recibo do Trabalhador e 2 Testemunhas para casos de recusa.',
      checklistTitle: 'Notas e Checklist de Conformidade Legal',
      checklistDesc:
        'Inclui orientações práticas e checklist de conformidade processual Conforme Legislação Laboral Vigente nos documentos gerados.',
      styleTitle: 'Estilo de Redação do Sistema Offline',
      styleFormal: 'Formal Jurídico (LGT)',
      styleFormalDesc: 'Redação institucional completa, solene e fundamentada.',
      styleDirect: 'Executivo e Direto',
      styleDirectDesc: 'Texto mais conciso e objetivo, focado nos factos e na deliberação.',
      coverageTitle: 'Documentos Abrangidos pela Automação',
      coverageItems: [
        'Advertências Escritas (Admoestação Registada)',
        '01. Despacho de Abertura do Processo',
        '02. Convocatória e Descrição dos Factos',
        '03. Guião de Entrevista Disciplinar',
        '04. Acta de Entrevista Disciplinar',
        '05. Relatório Final do Processo',
        '06. Comunicação da Decisão Final',
        'Relatório Executivo de Compliance',
      ],
    };
    return language === 'pt-ao' ? deepConvertToAngolaPreAO90(ptCopy) : ptCopy;
  }, [language]);

  const selectEngine = (mode: DocumentEngineMode) => {
    const allowed = mode === 'offline' ? offlineAllowed : geminiAllowed;
    if (!allowed) {
      onOpenUpgradePlan?.();
      return;
    }
    updateConfig({ documentEngine: mode });
  };

  const selectStyle = (style: OfflineDraftingStyle) => {
    updateConfig({ draftingStyle: style });
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-900 shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{copy.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                {copy.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                {copy.saved}
              </span>
            )}
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {copy.resetBtn}
            </button>
          </div>
        </div>

        {/* Engine Selection Cards */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{copy.engineHeading}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{copy.engineSub}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Option 1: Offline System (Default) */}
            <button
              type="button"
              onClick={() => selectEngine('offline')}
              aria-pressed={offlineAllowed && config.documentEngine === 'offline'}
              className={`text-left p-5 rounded-xl border-2 transition-all space-y-3 ${
                !offlineAllowed
                  ? 'border-slate-200 bg-slate-50/70 opacity-65 hover:opacity-90'
                  : config.documentEngine === 'offline'
                    ? 'border-blue-900 bg-blue-50/40 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      offlineAllowed && config.documentEngine === 'offline'
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {offlineAllowed ? <WifiOff className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {copy.offlineTitle}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${
                          offlineAllowed
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {offlineAllowed ? copy.offlineBadge : 'Outro plano'}
                      </span>
                    </div>
                  </div>
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    offlineAllowed && config.documentEngine === 'offline'
                      ? 'border-blue-900 bg-blue-900 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {offlineAllowed && config.documentEngine === 'offline' && (
                    <Check className="w-3 h-3" />
                  )}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{copy.offlineDesc}</p>

              <ul className="space-y-1.5 pt-1">
                {copy.offlinePoints.map((pt) => (
                  <li
                    key={pt}
                    className="flex items-start gap-2 text-xs text-slate-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </button>

            {/* Option 2: AI System via API (Gemini) */}
            <button
              type="button"
              onClick={() => selectEngine('gemini_api')}
              aria-pressed={geminiAllowed && config.documentEngine === 'gemini_api'}
              className={`text-left p-5 rounded-xl border-2 transition-all space-y-3 ${
                !geminiAllowed
                  ? 'border-slate-200 bg-slate-50/70 opacity-65 hover:opacity-90'
                  : config.documentEngine === 'gemini_api'
                    ? 'border-blue-900 bg-blue-50/40 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      geminiAllowed && config.documentEngine === 'gemini_api'
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {geminiAllowed ? <Sparkles className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {copy.geminiTitle}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${
                          geminiAllowed
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {geminiAllowed ? copy.geminiBadge : 'Outro plano'}
                      </span>
                    </div>
                  </div>
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                    geminiAllowed && config.documentEngine === 'gemini_api'
                      ? 'border-blue-900 bg-blue-900 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {geminiAllowed && config.documentEngine === 'gemini_api' && (
                    <Check className="w-3 h-3" />
                  )}
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{copy.geminiDesc}</p>

              <ul className="space-y-1.5 pt-1">
                {copy.geminiPoints.map((pt) => (
                  <li
                    key={pt}
                    className="flex items-start gap-2 text-xs text-slate-700"
                  >
                    <Cpu className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </button>
          </div>
        </div>
      </section>

      {/* Granular Automation Options */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">{copy.optionsHeading}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{copy.optionsSub}</p>
        </div>

        <div className="divide-y divide-slate-100">
          {/* Option: Cross-check Legislation library */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.offlineLegTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.offlineLegDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.enableOfflineLegislationLookup}
              onChange={(e) =>
                updateConfig({ enableOfflineLegislationLookup: e.target.checked })
              }
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>

          {/* Option: Contextual public web research when online */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.offlineWebTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.offlineWebDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.enableOfflineWebResearch}
              onChange={(e) => updateConfig({ enableOfflineWebResearch: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>

          {/* Option: Local voice listening and file reading */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.offlineAudioDocTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.offlineAudioDocDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.enableOfflineAudioAndDocParsing}
              onChange={(e) =>
                updateConfig({ enableOfflineAudioAndDocParsing: e.target.checked })
              }
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>

          {/* Option: Auto fallback to Offline when Gemini API fails */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.fallbackTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.fallbackDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.autoFallbackToOffline}
              onChange={(e) => updateConfig({ autoFallbackToOffline: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>

          {/* Option: Include Conforme Legislação Laboral Vigente legal citations */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.lgtCitationsTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.lgtCitationsDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.includeLgtCitations}
              onChange={(e) => updateConfig({ includeLgtCitations: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>

          {/* Option: Automatic signature blocks */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.signaturesTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.signaturesDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.includeSignatureBlocks}
              onChange={(e) => updateConfig({ includeSignatureBlocks: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>

          {/* Option: Compliance checklist notes */}
          <label className="flex items-start justify-between gap-4 py-3.5 cursor-pointer">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-900 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {copy.checklistTitle}
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed pl-6">
                {copy.checklistDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={config.includeComplianceChecklist}
              onChange={(e) => updateConfig({ includeComplianceChecklist: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
            />
          </label>
        </div>

        {/* Offline Drafting Style Selector */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            {copy.styleTitle}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => selectStyle('formal_juridico')}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                config.draftingStyle === 'formal_juridico'
                  ? 'border-blue-900 bg-blue-50/40'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs font-bold text-slate-900">{copy.styleFormal}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{copy.styleFormalDesc}</p>
            </button>
            <button
              type="button"
              onClick={() => selectStyle('executivo_direto')}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                config.draftingStyle === 'executivo_direto'
                  ? 'border-blue-900 bg-blue-50/40'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs font-bold text-slate-900">{copy.styleDirect}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{copy.styleDirectDesc}</p>
            </button>
          </div>
        </div>
      </section>

      {/* Covered Documents Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">{copy.coverageTitle}</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {copy.coverageItems.map((label, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 px-3 py-2 border border-slate-200/80 bg-slate-50 rounded-lg text-xs text-slate-700"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate" title={label}>
                {label}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
