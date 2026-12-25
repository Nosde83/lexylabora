import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, getCountFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { NumericInput } from './NumericInput';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  CreditCard,
  Database,
  DollarSign,
  Download,
  ExternalLink,
  Gauge,
  Layers,
  Loader2,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  clampNum,
  clampStr,
  type ClientSubscription,
  type PlatformInfraConfig,
  type PlatformInfraTierId,
  type SubscriptionPlan,
} from '../types';
import type { BillingServerStatus } from '../utils/adminApi';
import { exportRowsToCsv } from '../utils/adminBackofficeService';
import {
  AI_BILLING_POLICY_SPECS,
  buildLiveCapacitySnapshot,
  getInfraTierSpec,
  getPlatformCloudLinks,
  INFRA_TIER_SPECS,
  type InfraTierSpec,
} from '../utils/platformCapacity';

interface AdminCapacityMonitorPanelProps {
  currentUserEmail: string;
  clients: ClientSubscription[];
  plans: SubscriptionPlan[];
  infraConfig: PlatformInfraConfig;
  billingStatus: BillingServerStatus | null;
  onSelectClient?: (client: ClientSubscription) => void;
  onAuditInfraChange?: (summary: string, details: string) => void;
  onNotifyToast: (toast: {
    severity: 'info' | 'warning' | 'danger' | 'success';
    title: string;
    body: string;
  }) => void;
}

export function AdminCapacityMonitorPanel({
  currentUserEmail,
  clients,
  plans,
  infraConfig,
  billingStatus,
  onSelectClient,
  onAuditInfraChange,
  onNotifyToast,
}: AdminCapacityMonitorPanelProps) {
  const [form, setForm] = useState<PlatformInfraConfig>(infraConfig);
  const [saving, setSaving] = useState(false);
  const [switchingTierId, setSwitchingTierId] = useState<PlatformInfraTierId | null>(null);
  const [paymentModalTier, setPaymentModalTier] = useState<InfraTierSpec | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Real server aggregate counts (quota-efficient on-demand getCountFromServer)
  const [serverClientsCount, setServerClientsCount] = useState<number | null>(null);
  const [serverTxCount, setServerTxCount] = useState<number | null>(null);
  const [countingServer, setCountingServer] = useState(false);
  const [lastCountAt, setLastCountAt] = useState<string>('');
  const [countError, setCountError] = useState<string>('');

  // Real client usage filter state
  const [usageSearch, setUsageSearch] = useState('');
  const [usageFilter, setUsageFilter] = useState<'all' | 'alert' | 'over'>('all');

  useEffect(() => {
    setForm(infraConfig);
  }, [infraConfig]);

  const refreshServerCounts = useCallback(async () => {
    setCountingServer(true);
    setCountError('');
    try {
      const [clientsSnap, txSnap] = await Promise.all([
        getCountFromServer(collection(db, 'clientSubscriptions')),
        getCountFromServer(collection(db, 'paymentTransactions')),
      ]);
      setServerClientsCount(clientsSnap.data().count);
      setServerTxCount(txSnap.data().count);
      setLastCountAt(
        new Date().toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    } catch (err) {
      const msg = reportFirestoreError(err, OperationType.LIST, 'clientSubscriptions');
      setCountError(msg);
    } finally {
      setCountingServer(false);
    }
  }, []);

  useEffect(() => {
    void refreshServerCounts();
  }, [refreshServerCounts]);

  const snapshot = useMemo(
    () =>
      buildLiveCapacitySnapshot({
        clients,
        plans,
        infraConfig: form,
        serverTotalClients: serverClientsCount,
      }),
    [clients, plans, form, serverClientsCount]
  );

  const clientUsageRows = useMemo(() => {
    const planById = new Map<string, SubscriptionPlan>();
    const planByName = new Map<string, SubscriptionPlan>();
    for (const p of plans) {
      planById.set(p.id, p);
      planByName.set(p.name.trim().toLowerCase(), p);
    }

    return clients
      .map((client) => {
        const matchedPlan =
          (client.planId ? planById.get(client.planId) : undefined) ||
          planByName.get((client.planName || '').trim().toLowerCase());
        const maxEmployees = matchedPlan?.maxEmployees ?? 0;
        const usedEmployees = typeof client.usageEmployees === 'number' ? client.usageEmployees : 0;
        const usedPortals =
          typeof client.usageWorkerPortals === 'number' ? client.usageWorkerPortals : 0;
        const usedProcesses =
          typeof client.usageProcesses === 'number' ? client.usageProcesses : 0;
        const usedWarnings =
          typeof client.usageWarnings === 'number' ? client.usageWarnings : 0;
        const usedDocs =
          typeof client.usageHrDocuments === 'number' ? client.usageHrDocuments : 0;
        const pct =
          maxEmployees > 0 ? Math.round((usedEmployees / maxEmployees) * 100) : 0;
        const hasSynced = Boolean(client.usageUpdatedAtIso) || usedEmployees > 0 || usedProcesses > 0 || usedDocs > 0;
        return {
          client,
          maxEmployees,
          usedEmployees,
          usedPortals,
          usedProcesses,
          usedWarnings,
          usedDocs,
          pct,
          hasSynced,
          isOverLimit: maxEmployees > 0 && usedEmployees > maxEmployees,
          isNearLimit: maxEmployees > 0 && pct >= 80 && usedEmployees <= maxEmployees,
        };
      })
      .sort((a, b) => {
        if (b.pct !== a.pct) return b.pct - a.pct;
        return b.usedEmployees - a.usedEmployees;
      });
  }, [clients, plans]);

  const filteredUsageRows = useMemo(() => {
    const q = usageSearch.trim().toLowerCase();
    return clientUsageRows.filter((row) => {
      if (usageFilter === 'over' && !row.isOverLimit) return false;
      if (usageFilter === 'alert' && !(row.isOverLimit || row.isNearLimit)) return false;
      if (!q) return true;
      return (
        row.client.companyName.toLowerCase().includes(q) ||
        row.client.email.toLowerCase().includes(q) ||
        (row.client.planName || '').toLowerCase().includes(q)
      );
    });
  }, [clientUsageRows, usageSearch, usageFilter]);

  const usageSummary = useMemo(() => {
    let totalEmployees = 0;
    let totalPortals = 0;
    let totalProcesses = 0;
    let totalDocs = 0;
    let overCount = 0;
    let alertCount = 0;
    for (const r of clientUsageRows) {
      totalEmployees += r.usedEmployees;
      totalPortals += r.usedPortals;
      totalProcesses += r.usedProcesses;
      totalDocs += r.usedDocs;
      if (r.isOverLimit) overCount += 1;
      else if (r.isNearLimit) alertCount += 1;
    }
    return { totalEmployees, totalPortals, totalProcesses, totalDocs, overCount, alertCount };
  }, [clientUsageRows]);

  const handleExportUsageCsv = () => {
    exportRowsToCsv(
      `consumo-clientes-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Empresa',
        'E-mail',
        'Plano',
        'Estado',
        'Trabalhadores Reais',
        'Limite do Plano',
        'Ocupação (%)',
        'Portais Activos',
        'Processos',
        'Advertências',
        'Documentos RH',
        'Última Sincronização',
      ],
      filteredUsageRows.map((r) => [
        r.client.companyName,
        r.client.email,
        r.client.planName || '—',
        r.client.status,
        r.usedEmployees,
        r.maxEmployees > 0 ? r.maxEmployees : 'Ilimitado',
        r.maxEmployees > 0 ? `${r.pct}%` : '—',
        r.usedPortals,
        r.usedProcesses,
        r.usedWarnings,
        r.usedDocs,
        r.client.usageUpdatedAtIso ? r.client.usageUpdatedAtIso.slice(0, 16).replace('T', ' ') : 'Sem registo',
      ])
    );
  };

  const cloudLinks = useMemo(() => getPlatformCloudLinks(), []);

  const persistInfraConfig = async (
    nextConfig: PlatformInfraConfig,
    toastTitle: string,
    toastBody: string
  ) => {
    const safeEmail = currentUserEmail.trim().toLowerCase();
    const payload = {
      activeTier: nextConfig.activeTier,
      aiBillingPolicy: nextConfig.aiBillingPolicy,
      monthlyBudgetAlertUsd: clampNum(nextConfig.monthlyBudgetAlertUsd, 0, 100000, 50),
      clientsPageSize: clampNum(nextConfig.clientsPageSize, 25, 1000, 100),
      employeesBatchSize: clampNum(nextConfig.employeesBatchSize, 50, 2000, 250),
      targetMaxClients: clampNum(nextConfig.targetMaxClients, 1, 100000, 1000),
      targetMaxEmployeesPerClient: clampNum(nextConfig.targetMaxEmployeesPerClient, 10, 10000, 2000),
      notes: clampStr(nextConfig.notes, 1000),
      updatedByEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(safeEmail) ? safeEmail : '',
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'platformConfig', 'infra_plan'), payload, { merge: false });
      onAuditInfraChange?.(
        toastTitle,
        `Plano: ${nextConfig.activeTier} · Lote Clientes: ${payload.clientsPageSize} · Lote Trab.: ${payload.employeesBatchSize} · Alerta: $${payload.monthlyBudgetAlertUsd}/mês`
      );
      onNotifyToast({ severity: 'success', title: toastTitle, body: toastBody });
    } catch (err) {
      reportFirestoreError(err, OperationType.WRITE, 'platformConfig/infra_plan');
      onNotifyToast({
        severity: 'danger',
        title: 'Erro ao guardar plano de infraestrutura',
        body: err instanceof Error ? err.message : 'Verifique as permissões de administrador.',
      });
    }
  };

  const handleSwitchTier = async (spec: InfraTierSpec) => {
    setSwitchingTierId(spec.id);
    const updated: PlatformInfraConfig = {
      ...form,
      activeTier: spec.id,
      clientsPageSize: spec.recommendedClientsPageSize,
      employeesBatchSize: spec.recommendedEmployeesBatchSize,
      monthlyBudgetAlertUsd: spec.recommendedBudgetAlertUsd,
      targetMaxClients: Math.max(form.targetMaxClients, spec.maxRecommendedClients),
      targetMaxEmployeesPerClient: Math.max(
        form.targetMaxEmployeesPerClient,
        spec.maxRecommendedEmployeesPerClient
      ),
    };
    setForm(updated);
    await persistInfraConfig(
      updated,
      `Plano alterado para ${spec.shortName}`,
      `Lotes de consulta (${spec.recommendedClientsPageSize} clientes / ${spec.recommendedEmployeesBatchSize} trabalhadores) e alerta de orçamento ($${spec.recommendedBudgetAlertUsd}/mês) actualizados.`
    );
    setSwitchingTierId(null);
  };

  const handleSaveManualConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await persistInfraConfig(
      form,
      'Configuração de capacidade guardada',
      'As directrizes de infraestrutura, limites de consulta e alerta de orçamento estão activos.'
    );
    setSaving(false);
  };

  const budgetUsagePercent =
    form.monthlyBudgetAlertUsd > 0
      ? Math.round((snapshot.liveCostProjection.totalMonthlyUsd / form.monthlyBudgetAlertUsd) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {countError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>Contagem no servidor indisponível: {countError}</span>
          </span>
          <button
            type="button"
            onClick={() => void refreshServerCounts()}
            className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 font-semibold text-amber-900 hover:bg-amber-100 shrink-0"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Top Scalability Health / Action Banner */}
      <div
        className={`rounded-xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
          snapshot.statusLevel === 'upgrade_required'
            ? 'bg-rose-50 border-rose-200'
            : snapshot.statusLevel === 'warning'
            ? 'bg-amber-50 border-amber-200'
            : 'bg-emerald-50/70 border-emerald-200'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              snapshot.statusLevel === 'upgrade_required'
                ? 'bg-rose-600 text-white'
                : snapshot.statusLevel === 'warning'
                ? 'bg-amber-500 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            {snapshot.statusLevel === 'healthy' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900">
                {snapshot.statusLevel === 'upgrade_required'
                  ? `Recomendado mudar para ${snapshot.recommendedTier.shortName}`
                  : snapshot.statusLevel === 'warning'
                  ? `Volume a aproximar-se do limite de ${snapshot.currentTier.shortName}`
                  : `Infraestrutura saudável · Plano ${snapshot.currentTier.shortName}`}
              </h2>
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-white/80 border border-slate-200 text-slate-700">
                Ocupação: {snapshot.utilizationPercent}%
              </span>
            </div>
            <p className="text-xs text-slate-700 mt-1 leading-relaxed">
              {snapshot.statusLevel === 'upgrade_required'
                ? `Com ${snapshot.totalClients} cliente(s) registado(s) e tecto contratado até ${snapshot.highestPlanEmployeeCap.toLocaleString('pt-AO')} trabalhadores/empresa, o plano actual (${snapshot.currentTier.shortName}) já está abaixo das necessidades reais. Active o plano ${snapshot.recommendedTier.name} para manter o desempenho.`
                : snapshot.statusLevel === 'warning'
                ? `A plataforma atingiu ${snapshot.utilizationPercent}% da capacidade confortável do plano ${snapshot.currentTier.shortName} (${snapshot.currentTier.maxRecommendedClients} empresas). Prepare a mudança para o próximo nível antes de atingir bloqueios de quota.`
                : `Volume actual (${snapshot.totalClients} empresas registadas, ${snapshot.activeClients + snapshot.trialClients} activas/teste) dentro da faixa confortável do plano ${snapshot.currentTier.shortName} (até ${snapshot.currentTier.maxRecommendedClients.toLocaleString('pt-AO')} empresas).`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            onClick={() => void refreshServerCounts()}
            disabled={countingServer}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${countingServer ? 'animate-spin' : ''}`} />
            {lastCountAt ? `Actualizado ${lastCountAt}` : 'Actualizar Contagem'}
          </button>

          {snapshot.needsTierUpgrade && (
            <button
              type="button"
              disabled={switchingTierId !== null}
              onClick={() => void handleSwitchTier(snapshot.recommendedTier)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {switchingTierId === snapshot.recommendedTier.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <TrendingUp className="w-3.5 h-3.5" />
              )}
              Aplicar {snapshot.recommendedTier.shortName}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setPaymentModalTier(
                snapshot.recommendedTier.id === 'spark_pilot'
                  ? INFRA_TIER_SPECS[1]
                  : snapshot.recommendedTier
              )
            }
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors"
          >
            <CreditCard className="w-3.5 h-3.5" />
            Pagar Plano Firebase (Blaze)
          </button>
        </div>
      </div>

      {/* Live Capacity KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Empresas vs. Plano Actual</span>
            <Users className="w-4 h-4 text-blue-700" />
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {snapshot.totalClients.toLocaleString('pt-AO')}
            </p>
            <span className="text-xs text-slate-500 font-mono">
              / {snapshot.currentTier.maxRecommendedClients.toLocaleString('pt-AO')}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                snapshot.utilizationPercent >= 95
                  ? 'bg-rose-600'
                  : snapshot.utilizationPercent >= 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.min(100, snapshot.utilizationPercent)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            {snapshot.activeClients} pagas · {snapshot.trialClients} em teste ·{' '}
            {serverTxCount !== null ? `${serverTxCount} transacções` : 'servidor sincronizado'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Trabalhadores Contratados</span>
            <Layers className="w-4 h-4 text-indigo-700" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {snapshot.contractedEmployeesCapacity.toLocaleString('pt-AO')}
          </p>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Média de{' '}
            <strong className="text-slate-700">
              {snapshot.avgContractedEmployeesPerClient.toLocaleString('pt-AO')}
            </strong>{' '}
            trab./empresa · Maior plano activo:{' '}
            <strong className="text-slate-700">
              {snapshot.highestPlanEmployeeCap.toLocaleString('pt-AO')}
            </strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Leituras/Dia Estimadas</span>
            <Database className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {snapshot.liveCostProjection.estimatedDailyReads.toLocaleString('pt-AO')}
          </p>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                snapshot.liveCostProjection.sparkQuotaPercent >= 90
                  ? 'bg-rose-600'
                  : snapshot.liveCostProjection.sparkQuotaPercent >= 65
                  ? 'bg-amber-500'
                  : 'bg-blue-700'
              }`}
              style={{
                width: `${Math.min(100, snapshot.liveCostProjection.sparkQuotaPercent)}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            {snapshot.liveCostProjection.sparkQuotaPercent}% da quota diária gratuita Spark (50k)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Custo Estimado (Actual)</span>
            <DollarSign className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              ${snapshot.liveCostProjection.totalMonthlyUsd.toFixed(2)}
            </p>
            <span className="text-xs text-slate-500">/ mês</span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Alerta definido: <strong className="font-mono text-slate-700">${form.monthlyBudgetAlertUsd}</strong>{' '}
            ({budgetUsagePercent}%) ·{' '}
            <span className="font-mono">
              ${snapshot.liveCostProjection.costPerClientUsd.toFixed(2)}/cliente
            </span>
          </p>
        </div>
      </div>

      {/* Infrastructure Plan Switcher (4 Growth Tiers) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-blue-900" />
              Planos de Infraestrutura &amp; Mudança por Volume de Clientes
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Seleccione o escalão operacional conforme a base de clientes cresce. Ao mudar de
              plano, a plataforma ajusta automaticamente os lotes de consulta e metas de orçamento.
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-500 shrink-0">
            Plano recomendado agora:{' '}
            <strong className="text-blue-900">{snapshot.recommendedTier.shortName}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {INFRA_TIER_SPECS.map((tier) => {
            const isCurrent = form.activeTier === tier.id;
            const isRecommended = snapshot.recommendedTier.id === tier.id;
            const isSwitching = switchingTierId === tier.id;
            return (
              <div
                key={tier.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                  isCurrent
                    ? 'border-blue-900 bg-blue-50/40 ring-1 ring-blue-900/20'
                    : isRecommended
                    ? 'border-amber-300 bg-amber-50/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {tier.firebasePlanLabel}
                      </p>
                      <h4 className="font-display font-bold text-sm text-slate-900 mt-0.5">
                        {tier.shortName}
                      </h4>
                    </div>
                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-blue-900 text-white rounded">
                        <Check className="w-3 h-3" />
                        Activo
                      </span>
                    ) : isRecommended ? (
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200 rounded">
                        Recomendado
                      </span>
                    ) : null}
                  </div>

                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 space-y-1 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Clientes:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {tier.minClients === 0
                          ? `Até ${tier.maxRecommendedClients}`
                          : `${tier.minClients.toLocaleString('pt-AO')} – ${tier.maxRecommendedClients.toLocaleString('pt-AO')}`}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Trab./empresa:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        Até {tier.maxRecommendedEmployeesPerClient.toLocaleString('pt-AO')}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Sem IA paga:</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {tier.estimatedMonthlyUsdNoAi}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Com Gemini:</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {tier.estimatedMonthlyUsdWithAi}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{tier.summary}</p>

                  <ul className="space-y-1.5 text-[11px] text-slate-600">
                    {tier.checklist.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <button
                    type="button"
                    disabled={isCurrent || switchingTierId !== null}
                    onClick={() => void handleSwitchTier(tier)}
                    className={`w-full h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      isCurrent
                        ? 'bg-slate-100 text-slate-500 cursor-default'
                        : 'bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-60'
                    }`}
                  >
                    {isSwitching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isCurrent ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    )}
                    {isCurrent ? 'Plano Actual Seleccionado' : `Mudar para ${tier.shortName}`}
                  </button>
                  {tier.id !== 'spark_pilot' && (
                    <button
                      type="button"
                      onClick={() => setPaymentModalTier(tier)}
                      className="w-full h-8 px-2.5 rounded-lg text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Pagar / Activar Plano Firebase
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two-Column Lower Section: Operational Policy Form + Interactive Cost & Margin Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Operational Controls & Runtime Batch Limits */}
        <form
          onSubmit={handleSaveManualConfig}
          className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-900" />
              Política de IA, Limites de Carga &amp; Orçamento
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Estes parâmetros controlam os lotes de consulta do Backoffice e calibram os alertas de
              crescimento e orçamento mensal.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Política Comercial de Consumo de IA (Gemini vs. Motor Nativo Lexxina)
            </label>
            <div className="space-y-2">
              {AI_BILLING_POLICY_SPECS.map((opt) => {
                const selected = form.aiBillingPolicy === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, aiBillingPolicy: opt.id }));
                    }}
                    className={`w-full text-left rounded-lg border p-3 transition-colors ${
                      selected
                        ? 'border-blue-900 bg-blue-50/60'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">{opt.label}</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                          selected
                            ? 'bg-blue-900 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {opt.costBadge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lote de Clientes no Backoffice
              </label>
              <select
                value={form.clientsPageSize}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, clientsPageSize: Number(e.target.value) }))
                }
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
              >
                <option value={50}>50 clientes / carga (máx. economia)</option>
                <option value={100}>100 clientes / carga (equilibrado)</option>
                <option value={250}>250 clientes / carga</option>
                <option value={500}>500 clientes / carga (padrão)</option>
              </select>
              <p className="text-[10px] text-slate-400 mt-1">
                Aplicado directamente na consulta de clientes do Backoffice.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lote de Trabalhadores por Carga
              </label>
              <select
                value={form.employeesBatchSize}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, employeesBatchSize: Number(e.target.value) }))
                }
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
              >
                <option value={100}>100 trabalhadores / carga</option>
                <option value={150}>150 trabalhadores / carga</option>
                <option value={250}>250 trabalhadores / carga (recomendado)</option>
                <option value={500}>500 trabalhadores / carga</option>
              </select>
              <p className="text-[10px] text-slate-400 mt-1">
                Reduz leituras mensais em empresas com até 2.000 trabalhadores.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alerta de Orçamento Mensal (USD)
              </label>
              <NumericInput
                min={0}
                max={100000}
                allowDecimals
                value={form.monthlyBudgetAlertUsd}
                onValueChange={(next) =>
                  setForm((prev) => ({
                    ...prev,
                    monthlyBudgetAlertUsd: Math.max(0, Math.min(100000, next)),
                  }))
                }
                className="w-full h-9 px-3 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meta Comercial (Empresas / Trab.)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <NumericInput
                  min={1}
                  max={100000}
                  allowDecimals={false}
                  value={form.targetMaxClients}
                  onValueChange={(next) =>
                    setForm((prev) => ({
                      ...prev,
                      targetMaxClients: Math.max(1, Math.min(100000, Math.floor(next))),
                    }))
                  }
                  title="Meta de empresas clientes"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
                <NumericInput
                  min={10}
                  max={10000}
                  allowDecimals={false}
                  value={form.targetMaxEmployeesPerClient}
                  onValueChange={(next) =>
                    setForm((prev) => ({
                      ...prev,
                      targetMaxEmployeesPerClient: Math.max(10, Math.min(10000, Math.floor(next))),
                    }))
                  }
                  title="Meta de trabalhadores por empresa"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notas de Migração &amp; Registo de Upgrades
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Ex.: Plano Blaze activado na conta Google Cloud em DD/MM/AAAA com alerta de orçamento de $150/mês..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-400 truncate">
              {form.updatedByEmail
                ? `Última alteração por ${form.updatedByEmail}`
                : `Plano activo: ${getInfraTierSpec(form.activeTier).shortName}`}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 shrink-0"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Guardar Configuração
            </button>
          </div>
        </form>

        {/* Right: Real Client Consumption vs. Contracted Plan Limits */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-900" />
                Consumo Real por Cliente vs. Limite do Plano
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Métricas reais sincronizadas de cada empresa (trabalhadores, portais, processos e
                documentos) para controlo de quotas e oportunidades de upgrade.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportUsageCsv}
              disabled={filteredUsageRows.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
          </div>

          {/* Real Aggregate Mini-KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5">
              <p className="text-[10px] text-slate-500 font-medium">Trabalhadores Reais</p>
              <p className="font-mono font-bold text-slate-900 text-base tabular-nums mt-0.5">
                {usageSummary.totalEmployees.toLocaleString('pt-AO')}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5">
              <p className="text-[10px] text-slate-500 font-medium">Portais Activos</p>
              <p className="font-mono font-bold text-blue-900 text-base tabular-nums mt-0.5">
                {usageSummary.totalPortals.toLocaleString('pt-AO')}
              </p>
            </div>
            <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-2.5">
              <p className="text-[10px] text-amber-800 font-medium">Em Alerta (≥80%)</p>
              <p className="font-mono font-bold text-amber-700 text-base tabular-nums mt-0.5">
                {usageSummary.alertCount}
              </p>
            </div>
            <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-2.5">
              <p className="text-[10px] text-rose-800 font-medium">Acima do Limite</p>
              <p className="font-mono font-bold text-rose-700 text-base tabular-nums mt-0.5">
                {usageSummary.overCount}
              </p>
            </div>
          </div>

          {/* Search & Alert Filter */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={usageSearch}
                onChange={(e) => setUsageSearch(e.target.value)}
                placeholder="Filtrar empresa, e-mail ou plano..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-900"
              />
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 max-w-full overflow-x-auto sm:shrink-0">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'alert', label: '≥80%' },
                  { id: 'over', label: 'Excedidos' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUsageFilter(opt.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    usageFilter === opt.id
                      ? 'bg-blue-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Client Consumption List */}
          <div className="flex-1 max-h-[340px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {filteredUsageRows.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                Nenhuma empresa corresponde ao filtro de consumo seleccionado.
              </div>
            ) : (
              filteredUsageRows.slice(0, 40).map((row) => {
                const barColor = row.isOverLimit
                  ? 'bg-rose-600'
                  : row.isNearLimit
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';
                return (
                  <div
                    key={row.client.id}
                    className="p-3 hover:bg-slate-50/80 transition-colors space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {row.client.companyName}
                          </p>
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            {row.client.planName || 'Sem plano'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">{row.client.email}</p>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                        <span
                          className={`text-xs font-mono font-bold tabular-nums ${
                            row.isOverLimit
                              ? 'text-rose-700'
                              : row.isNearLimit
                                ? 'text-amber-700'
                                : 'text-slate-800'
                          }`}
                        >
                          {row.usedEmployees.toLocaleString('pt-AO')}
                          {row.maxEmployees > 0
                            ? ` / ${row.maxEmployees.toLocaleString('pt-AO')}`
                            : ' trab.'}
                        </span>
                        {onSelectClient && (
                          <button
                            type="button"
                            onClick={() => onSelectClient(row.client)}
                            className="text-[11px] font-semibold text-blue-900 hover:underline"
                          >
                            Gerir
                          </button>
                        )}
                      </div>
                    </div>

                    {row.maxEmployees > 0 && (
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.min(100, row.pct)}%` }}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span>
                        {row.usedPortals} portais · {row.usedProcesses} processos · {row.usedDocs}{' '}
                        docs RH
                      </span>
                      <span className="font-mono">
                        {row.maxEmployees > 0 ? `${row.pct}% do plano` : 'Sem limite definido'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {filteredUsageRows.length > 40 && (
            <p className="text-[11px] text-slate-400 text-right">
              A mostrar as 40 empresas com maior ocupação. Exporte CSV para a lista completa.
            </p>
          )}
        </div>
      </div>

      {/* Direct Cloud Console & Backend Service Access Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-900" />
              Acesso Directo à Consola Cloud &amp; Estado do Backend
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Projecto Firebase:{' '}
              <span className="font-mono font-semibold text-slate-700">{cloudLinks.projectId}</span>{' '}
              · Base de dados:{' '}
              <span className="font-mono font-semibold text-slate-700">
                {cloudLinks.databaseId}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Firestore Activo
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold ${
                billingStatus?.paypayGatewayConfigured
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {billingStatus?.paypayGatewayConfigured
                ? 'PayPay API Ligada'
                : 'Pagamentos Manuais / IBAN'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() =>
              setPaymentModalTier(
                snapshot.recommendedTier.id === 'spark_pilot'
                  ? INFRA_TIER_SPECS[1]
                  : snapshot.recommendedTier
              )
            }
            className="group text-left rounded-xl border border-emerald-200 bg-emerald-50/40 hover:border-emerald-400 hover:bg-emerald-50 p-3.5 transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <CreditCard className="w-4 h-4 text-emerald-700" />
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">Pagar Plano Firebase Blaze</p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Checkout oficial Blaze, cartão Visa/Mastercard e facturas Google Cloud.
              </p>
            </div>
          </button>

          <a
            href={cloudLinks.firebaseUsageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 p-3.5 transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <Database className="w-4 h-4 text-indigo-700" />
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-900" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">Quotas &amp; Leituras Reais</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Consultar leituras, escritas e armazenamento em tempo real.
              </p>
            </div>
          </a>

          <a
            href={cloudLinks.gcpBudgetsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 p-3.5 transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <DollarSign className="w-4 h-4 text-emerald-700" />
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-900" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">Orçamentos &amp; Alertas Cloud</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Configurar tecto mensal de facturação na Google Cloud.
              </p>
            </div>
          </a>

          <a
            href={cloudLinks.geminiApiBillingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 p-3.5 transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-900" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">Pagar / Facturação Gemini</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Gerir nível pago da API Gemini e limites por minuto.
              </p>
            </div>
          </a>
        </div>
      </div>

      {/* Guided Firebase Blaze & Google Cloud Billing Payment Modal */}
      {paymentModalTier && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden my-6">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold tracking-tight">
                    Pagamento &amp; Activação · {paymentModalTier.shortName}
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {paymentModalTier.firebasePlanLabel} · Estimativa {paymentModalTier.estimatedMonthlyUsdNoAi} (sem IA) ou {paymentModalTier.estimatedMonthlyUsdWithAi} (com Gemini)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalTier(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3 text-xs text-slate-700 leading-relaxed">
                Por segurança bancária (PCI-DSS), o registo de cartão Visa/Mastercard e o pagamento
                das facturas do <strong>Firebase Blaze</strong> e da <strong>API Gemini</strong> são
                concluídos directamente no portal seguro da Google Cloud associado a este projecto.
              </div>

              {/* Project & Database quick-copy reference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Project ID
                    </p>
                    <p className="font-mono font-semibold text-slate-800 truncate">
                      {cloudLinks.projectId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(cloudLinks.projectId);
                      setCopiedKey('project');
                      setTimeout(() => setCopiedKey(null), 1800);
                    }}
                    className="p-1.5 text-slate-500 hover:text-blue-900 rounded"
                    title="Copiar Project ID"
                  >
                    {copiedKey === 'project' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Database ID
                    </p>
                    <p className="font-mono font-semibold text-slate-800 truncate">
                      {cloudLinks.databaseId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(cloudLinks.databaseId);
                      setCopiedKey('db');
                      setTimeout(() => setCopiedKey(null), 1800);
                    }}
                    className="p-1.5 text-slate-500 hover:text-blue-900 rounded"
                    title="Copiar Database ID"
                  >
                    {copiedKey === 'db' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Direct Official Payment Action Steps */}
              <div className="space-y-2.5">
                <a
                  href={cloudLinks.firebaseUpgradeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-900 hover:bg-blue-800 text-white transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Cloud className="w-4 h-4 text-blue-200 shrink-0" />
                    <div className="text-left">
                      <p className="text-xs font-bold">
                        1. Activar / Pagar Plano Firebase Blaze
                      </p>
                      <p className="text-[11px] text-blue-200">
                        Abre directamente o diálogo de upgrade e pagamento desta base de dados
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>

                <a
                  href={cloudLinks.gcpBillingAccountUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CreditCard className="w-4 h-4 text-emerald-700 shrink-0" />
                    <div className="text-left">
                      <p className="text-xs font-bold">
                        2. Cartão Visa/Mastercard, Facturas &amp; Pagamento Manual
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Conta de facturação Google Cloud ligada a {cloudLinks.projectId}
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                </a>

                <a
                  href={cloudLinks.geminiApiBillingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                    <div className="text-left">
                      <p className="text-xs font-bold">
                        3. Facturação &amp; Nível Pago da API Gemini
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Gerir limites e pagamento da API Gemini no Google AI Studio
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                </a>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalTier(null)}
                  className="h-9 px-4 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  disabled={switchingTierId !== null}
                  onClick={async () => {
                    const target = paymentModalTier;
                    await handleSwitchTier(target);
                    setPaymentModalTier(null);
                  }}
                  className="h-9 px-4 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  {switchingTierId === paymentModalTier.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Já Activei o Blaze — Aplicar {paymentModalTier.shortName}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
