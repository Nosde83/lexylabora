import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Cpu,
  Edit3,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Scale,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { LegislationSource } from '../types';
import { ConfirmActionModal } from './ConfirmActionModal';
import { FloatingActionButton } from './FloatingActionButton';
import {
  DEFAULT_LEXINA_AGENT_CONFIG,
  LEXINA_AGENT_MAX_CUSTOM_RULES,
  sanitizeLexinaAgentConfig,
  type LexinaAgentConfig,
  type LexinaAgentCustomRule,
  type LexinaAgentLegislationPriority,
  type LexinaAgentReasoningProfile,
  type LexinaAgentWritingStyle,
} from '../utils/lexinaAgentConfig';

interface LexinaAgentPanelProps {
  isAdmin: boolean;
  initialConfig: LexinaAgentConfig;
  legislationSources: LegislationSource[];
  saving: boolean;
  saved: boolean;
  saveError: string | null;
  onSaveConfig: (nextConfig: LexinaAgentConfig) => Promise<void>;
}

const PROFILE_OPTIONS: {
  id: LexinaAgentReasoningProfile;
  title: string;
  desc: string;
}[] = [
  {
    id: 'equilibrado',
    title: 'Equilibrado (Conforme Legislação Laboral Vigente)',
    desc: 'Ponderação neutra entre os deveres do Art. 85.º e a proporcionalidade do Art. 93.º.',
  },
  {
    id: 'preventivo',
    title: 'Preventivo / Pedagógico',
    desc: 'Prioriza correcção progressiva e medidas conservadoras antes de sanções gravosas.',
  },
  {
    id: 'rigoroso',
    title: 'Rigoroso / Contencioso',
    desc: 'Reforça blindagem probatória, prazos peremptórios e defesa perante IGT ou tribunais.',
  },
];

const STYLE_OPTIONS: {
  id: LexinaAgentWritingStyle;
  title: string;
  desc: string;
}[] = [
  {
    id: 'formal_juridico',
    title: 'Formal Jurídico',
    desc: 'Linguagem processual laboral angolana clássica e fundamentada.',
  },
  {
    id: 'executivo_directo',
    title: 'Executivo Directo',
    desc: 'Síntese objectiva por artigos e tópicos essenciais.',
  },
  {
    id: 'detalhado_analitico',
    title: 'Analítico Detalhado',
    desc: 'Subsunção alargada incluindo directrizes internas da peça.',
  },
];

const PRIORITY_OPTIONS: {
  id: LexinaAgentLegislationPriority;
  title: string;
  desc: string;
}[] = [
  {
    id: 'lgt_primeiro',
    title: 'Legislação Laboral Vigente Prioritária',
    desc: 'Legislação Laboral Vigente em primeiro plano, complementada pela legislação carregada.',
  },
  {
    id: 'combinado',
    title: 'Combinado',
    desc: 'Integra artigos da LGT e regras internas em sequência equilibrada.',
  },
  {
    id: 'interno_reforcado',
    title: 'Normas Internas em Destaque',
    desc: 'Evidencia o Regulamento Interno e diplomas carregados antes dos artigos gerais da LGT.',
  },
];

const EMPTY_RULE_FORM = {
  title: '',
  keywords: '',
  legalCitation: '',
  guidance: '',
  recommendedMeasure: '',
};

export const LexinaAgentPanel: React.FC<LexinaAgentPanelProps> = ({
  isAdmin,
  initialConfig,
  legislationSources,
  saving,
  saved,
  saveError,
  onSaveConfig,
}) => {
  const [draft, setDraft] = useState<LexinaAgentConfig>(() =>
    sanitizeLexinaAgentConfig(initialConfig)
  );
  const [dirty, setDirty] = useState(false);

  // Custom Rule CRUD state
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<LexinaAgentCustomRule | null>(null);
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState(EMPTY_RULE_FORM);
  const [ruleFormError, setRuleFormError] = useState<string | null>(null);

  const initialSerialized = useMemo(() => JSON.stringify(initialConfig), [initialConfig]);
  useEffect(() => {
    setDraft(sanitizeLexinaAgentConfig(initialConfig));
    setDirty(false);
  }, [initialSerialized, initialConfig]);

  const activeLegislationCount = useMemo(
    () => legislationSources.filter((s) => s.active).length,
    [legislationSources]
  );

  const updateDraft = (updater: (prev: LexinaAgentConfig) => LexinaAgentConfig) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  const handleSave = async () => {
    if (!isAdmin) return;
    await onSaveConfig(sanitizeLexinaAgentConfig(draft));
    setDirty(false);
  };

  const handleResetDefaults = () => {
    if (!isAdmin) return;
    setDraft(sanitizeLexinaAgentConfig(DEFAULT_LEXINA_AGENT_CONFIG));
    setDirty(true);
  };

  const openNewRuleForm = () => {
    setEditingRuleId(null);
    setRuleForm(EMPTY_RULE_FORM);
    setRuleFormError(null);
    setRuleFormOpen(true);
  };

  const openEditRuleForm = (rule: LexinaAgentCustomRule) => {
    setEditingRuleId(rule.id);
    setRuleForm({
      title: rule.title,
      keywords: rule.keywords,
      legalCitation: rule.legalCitation,
      guidance: rule.guidance,
      recommendedMeasure: rule.recommendedMeasure,
    });
    setRuleFormError(null);
    setRuleFormOpen(true);
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!ruleForm.title.trim() || !ruleForm.keywords.trim()) {
      setRuleFormError('Indique o título da regra e pelo menos uma palavra-chave.');
      return;
    }
    if (!editingRuleId && draft.customRules.length >= LEXINA_AGENT_MAX_CUSTOM_RULES) {
      setRuleFormError(`Limite máximo de ${LEXINA_AGENT_MAX_CUSTOM_RULES} regras personalizadas atingido.`);
      return;
    }

    const nextRule: LexinaAgentCustomRule = {
      id: editingRuleId || `rule_${Date.now().toString(36)}`,
      title: ruleForm.title.trim().slice(0, 140),
      keywords: ruleForm.keywords.trim().slice(0, 360),
      legalCitation: ruleForm.legalCitation.trim().slice(0, 240),
      guidance: ruleForm.guidance.trim().slice(0, 500),
      recommendedMeasure: ruleForm.recommendedMeasure.trim().slice(0, 120),
      active: true,
    };

    updateDraft((prev) => ({
      ...prev,
      customRules: editingRuleId
        ? prev.customRules.map((r) => (r.id === editingRuleId ? { ...nextRule, active: r.active } : r))
        : [...prev.customRules, nextRule],
    }));

    setRuleFormOpen(false);
    setEditingRuleId(null);
    setRuleForm(EMPTY_RULE_FORM);
    setRuleFormError(null);
  };

  const handleToggleRule = (id: string) => {
    if (!isAdmin) return;
    updateDraft((prev) => ({
      ...prev,
      customRules: prev.customRules.map((r) => (r.id === id ? { ...r, active: !r.active } : r)),
    }));
  };

  const handleDeleteRule = (id: string) => {
    if (!isAdmin) return;
    updateDraft((prev) => ({
      ...prev,
      customRules: prev.customRules.filter((r) => r.id !== id),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Persistence Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4 text-blue-900" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Lexxina Agent — Instruções &amp; Raciocínio Jurídico (Conforme Legislação Laboral Vigente)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Configure como a mini IA interna analisa factos, enquadra artigos da Legislação Laboral Vigente,
                cruza a legislação carregada ({activeLegislationCount} fonte(s) activa(s)) e redige
                peças disciplinares sem custos externos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {saved && !dirty && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                Directrizes guardadas
              </span>
            )}
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Repor Padrões LGT
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {saving ? 'A guardar...' : 'Guardar Directrizes'}
                </button>
              </>
            )}
          </div>
        </div>

        {!isAdmin && (
          <div className="p-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg">
            Apenas o Administrador da organização pode alterar as directrizes globais do Lexxina Agent.
            Pode consultar as regras activas e testar cenários no simulador abaixo.
          </div>
        )}

        {saveError && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{saveError}</span>
          </div>
        )}
      </section>

      {/* Section 1: Reasoning Profile, Writing Style & Legislative Priority */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-start gap-2.5 pb-4 border-b border-slate-100">
          <Scale className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Perfil de Raciocínio, Estilo Redaccional &amp; Hierarquia de Fontes
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Define a postura jurídica e o formato de redacção aplicados em Advertências, Processos
              Disciplinares e respostas locais da Lexxina.
            </p>
          </div>
        </div>

        {/* Reasoning Profile */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            Perfil de Raciocínio Jurídico (Conforme Legislação Laboral Vigente)
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PROFILE_OPTIONS.map((opt) => {
              const selected = draft.reasoningProfile === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => updateDraft((p) => ({ ...p, reasoningProfile: opt.id }))}
                  className={`text-left p-3.5 rounded-xl border transition-colors ${
                    selected
                      ? 'border-blue-900 bg-blue-50/70'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  } disabled:opacity-70`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{opt.title}</span>
                    {selected && <Check className="w-4 h-4 text-blue-900 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Writing Style */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">Estilo Redaccional</label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {STYLE_OPTIONS.map((opt) => {
              const selected = draft.writingStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => updateDraft((p) => ({ ...p, writingStyle: opt.id }))}
                  className={`text-left p-3.5 rounded-xl border transition-colors ${
                    selected
                      ? 'border-blue-900 bg-blue-50/70'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  } disabled:opacity-70`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{opt.title}</span>
                    {selected && <Check className="w-4 h-4 text-blue-900 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Legislative Priority */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            Prioridade das Fontes Legislativas
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PRIORITY_OPTIONS.map((opt) => {
              const selected = draft.legislationPriority === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => updateDraft((p) => ({ ...p, legislationPriority: opt.id }))}
                  className={`text-left p-3.5 rounded-xl border transition-colors ${
                    selected
                      ? 'border-blue-900 bg-blue-50/70'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  } disabled:opacity-70`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{opt.title}</span>
                    {selected && <Check className="w-4 h-4 text-blue-900 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Compliance — Conforme Legislação Laboral Vigente Reasoning Toggles */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
          <ShieldCheck className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Controlos de Raciocínio &amp; Conformidade — Legislação Laboral Vigente
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Active ou desactive verificações automáticas que o Lexxina Agent inclui durante a
              análise e redacção.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {(
            [
              {
                key: 'enforceAngolanPreAO90',
                title: 'Ortografia Oficial Angolana (Pré-AO90)',
                desc: 'Normaliza automaticamente todas as peças geradas em português para a grafia vigente em Angola (facto, acto, direcção, acção).',
              },
              {
                key: 'citeProceduralDeadlines',
                title: 'Citação Automática de Prazos Imperativos da LGT',
                desc: 'Insere expressamente os prazos legais de caducidade (22 dias úteis — Art. 91.º), convocatória (3 dias úteis — Art. 88.º) e decisão (30 dias — Art. 90.º).',
              },
              {
                key: 'includeProportionalityMatrix',
                title: 'Matriz de Proporcionalidade (Artigo 93.º da LGT)',
                desc: 'Fundamenta cada caso ponderando gravidade, grau de culpa, prejuízo/risco operacional e antecedentes/reincidência.',
              },
              {
                key: 'includeCustomLegislation',
                title: `Cruzar Legislação Carregada nas Definições (${activeLegislationCount} activa(s))`,
                desc: 'Pesquisa automaticamente excertos e artigos nos anexos, regulamentos internos e diplomas carregados no separador Legislação.',
              },
              {
                key: 'highlightJustCauseThresholds',
                title: 'Sinalizar Limiares de Justa Causa (Artigo 282.º da LGT)',
                desc: 'Emite nota de alerta jurídico quando os factos indiciam infracção grave susceptível de despedimento disciplinar.',
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="py-3 flex items-start justify-between gap-4 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={draft[item.key]}
                onChange={(e) => updateDraft((p) => ({ ...p, [item.key]: e.target.checked }))}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900 shrink-0"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Section 3: Master Instructions & Document-Type Directives */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-2.5 pb-3 border-b border-slate-100">
          <FileText className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Instruções Mestras &amp; Directrizes por Tipo de Peça
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Orientações institucionais aplicadas pelo Lexxina Agent no enquadramento e na redacção
              de cada peça disciplinar.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700">
              Instruções Mestras do Lexxina Agent
            </label>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {draft.masterInstructions.length}/2000
            </span>
          </div>
          <textarea
            rows={3}
            maxLength={2000}
            disabled={!isAdmin}
            value={draft.masterInstructions}
            onChange={(e) => updateDraft((p) => ({ ...p, masterInstructions: e.target.value }))}
            placeholder="Ex.: Fundamentar sempre com referência ao Regulamento Interno da empresa e aos artigos da Legislação Laboral Vigente..."
            className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(
            [
              {
                key: 'warning',
                label: 'Advertência Escrita (Art. 87.º, n.º 1, al. b))',
              },
              {
                key: 'abertura',
                label: 'Despacho de Abertura (Arts. 88.º e 91.º)',
              },
              {
                key: 'convocatoria',
                label: 'Convocatória & Nota de Culpa (Arts. 88.º e 89.º)',
              },
              {
                key: 'entrevista_acta',
                label: 'Guião & Acta de Entrevista (Art. 89.º)',
              },
              {
                key: 'relatorio_decisao',
                label: 'Relatório Final & Decisão (Arts. 90.º, 93.º e 282.º)',
              },
            ] as const
          ).map((dir) => (
            <div key={dir.key} className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">{dir.label}</label>
              <textarea
                rows={2}
                maxLength={600}
                disabled={!isAdmin}
                value={draft.documentDirectives[dir.key]}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    documentDirectives: {
                      ...p.documentDirectives,
                      [dir.key]: e.target.value,
                    },
                  }))
                }
                className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900 disabled:bg-slate-50 leading-relaxed"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: Custom Infraction Mapping Rules */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <BookOpen className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Regras Personalizadas de Enquadramento ({draft.customRules.length}/
                {LEXINA_AGENT_MAX_CUSTOM_RULES})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ensine o Lexxina Agent a reconhecer infracções específicas da empresa (ex.: frota,
                caixa, confidencialidade, turnos) e mapear automaticamente aos artigos aplicáveis.
              </p>
            </div>
          </div>
        </div>

        {isAdmin && (
          <FloatingActionButton
            label="Nova Regra"
            shortLabel="Nova Regra"
            onClick={openNewRuleForm}
            disabled={draft.customRules.length >= LEXINA_AGENT_MAX_CUSTOM_RULES}
            hidden={ruleFormOpen}
            environment="hr"
          />
        )}

        {ruleFormOpen && isAdmin && (
          <form
            onSubmit={handleSaveRule}
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
          >
            <p className="text-xs font-semibold text-slate-900">
              {editingRuleId ? 'Editar Regra Personalizada' : 'Adicionar Regra Personalizada'}
            </p>

            {ruleFormError && (
              <p className="text-xs text-red-700 font-medium">{ruleFormError}</p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Título da Infracção / Tema *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={ruleForm.title}
                  onChange={(e) => setRuleForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex.: Uso indevido de viatura da empresa"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Palavras-chave (separadas por vírgula) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={360}
                  value={ruleForm.keywords}
                  onChange={(e) => setRuleForm((p) => ({ ...p, keywords: e.target.value }))}
                  placeholder="Ex.: viatura, carro, gps, combustivel, fora de servico"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Enquadramento Legal (Artigos LGT / Regulamento Interno)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={ruleForm.legalCitation}
                  onChange={(e) => setRuleForm((p) => ({ ...p, legalCitation: e.target.value }))}
                  placeholder="Ex.: Art. 85.º, n.º 1, al. f) da Legislação Laboral Vigente e Cláusula 12.ª do Reg. Frota"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Medida Disciplinar de Referência
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={ruleForm.recommendedMeasure}
                  onChange={(e) =>
                    setRuleForm((p) => ({ ...p, recommendedMeasure: e.target.value }))
                  }
                  placeholder="Ex.: Advertência Escrita ou Processo Disciplinar"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Orientação de Raciocínio do Agente
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={ruleForm.guidance}
                onChange={(e) => setRuleForm((p) => ({ ...p, guidance: e.target.value }))}
                placeholder="Ex.: Verificar registo GPS, autorização prévia da chefia e eventual prejuízo patrimonial."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRuleFormOpen(false);
                  setEditingRuleId(null);
                  setRuleFormError(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                {editingRuleId ? 'Actualizar Regra' : 'Adicionar Regra'}
              </button>
            </div>
          </form>
        )}

        {draft.customRules.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Nenhuma regra personalizada configurada. O Lexxina Agent utiliza automaticamente todas as
            regras nativas da Legislação Laboral Vigente (Faltas, Desobediência, Probidade/Sigilo, Segurança/EPI,
            Urbanidade e Negligência).
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {draft.customRules.map((rule) => (
              <div
                key={rule.id}
                className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        rule.active ? 'text-slate-900' : 'text-slate-400 line-through'
                      }`}
                    >
                      {rule.title}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        rule.active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {rule.active ? 'Activa' : 'Inactiva'}
                    </span>
                  </div>
                  {rule.legalCitation && (
                    <p className="text-[11px] font-medium text-blue-900">{rule.legalCitation}</p>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Palavras-chave: <span className="font-mono">{rule.keywords}</span>
                    {rule.recommendedMeasure ? ` · Medida ref.: ${rule.recommendedMeasure}` : ''}
                  </p>
                  {rule.guidance && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">{rule.guidance}</p>
                  )}
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleRule(rule.id)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      {rule.active ? 'Desactivar' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditRuleForm(rule)}
                      aria-label="Editar regra"
                      className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-blue-50 rounded-md"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteRuleTarget(rule)}
                      aria-label="Apagar regra"
                      className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmActionModal
        open={Boolean(deleteRuleTarget)}
        onClose={() => setDeleteRuleTarget(null)}
        title="Confirmar Eliminação de Regra"
        message={
          <span>
            Tem a certeza que pretende eliminar a regra personalizada{' '}
            <strong>{deleteRuleTarget?.title}</strong>?
          </span>
        }
        onConfirm={() => {
          if (deleteRuleTarget) {
            handleDeleteRule(deleteRuleTarget.id);
            setDeleteRuleTarget(null);
          }
        }}
      />
    </div>
  );
};
