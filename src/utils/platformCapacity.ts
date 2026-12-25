import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ClientSubscription,
  PlatformAiBillingPolicy,
  PlatformInfraConfig,
  PlatformInfraTierId,
  SubscriptionPlan,
} from '../types';
import { getEffectiveClientAccess } from './adminApi';

export interface InfraTierSpec {
  id: PlatformInfraTierId;
  name: string;
  shortName: string;
  firebasePlanLabel: string;
  minClients: number;
  maxRecommendedClients: number;
  maxRecommendedEmployeesPerClient: number;
  dailyReadsCapacityLabel: string;
  estimatedMonthlyUsdNoAi: string;
  estimatedMonthlyUsdWithAi: string;
  recommendedClientsPageSize: number;
  recommendedEmployeesBatchSize: number;
  recommendedBudgetAlertUsd: number;
  summary: string;
  checklist: string[];
}

export const INFRA_TIER_SPECS: InfraTierSpec[] = [
  {
    id: 'spark_pilot',
    name: 'Arranque · Firebase Spark (Gratuito)',
    shortName: 'Arranque (Spark)',
    firebasePlanLabel: 'Firebase Spark (Gratuito)',
    minClients: 0,
    maxRecommendedClients: 25,
    maxRecommendedEmployeesPerClient: 250,
    dailyReadsCapacityLabel: 'Até 50.000 leituras/dia',
    estimatedMonthlyUsdNoAi: '$0 / mês',
    estimatedMonthlyUsdWithAi: '$0 – $15 / mês',
    recommendedClientsPageSize: 100,
    recommendedEmployeesBatchSize: 250,
    recommendedBudgetAlertUsd: 25,
    summary:
      'Ideal para validação comercial, fase piloto e primeiras 20–25 empresas activas dentro da quota gratuita diária do Firestore.',
    checklist: [
      'Quota gratuita diária: 50k leituras, 20k escritas e 1 GB de armazenamento',
      'Motor nativo Lexxina activo sem custos adicionais de IA',
      'Migrar para Blaze assim que ultrapassar 20 empresas activas diárias',
    ],
  },
  {
    id: 'blaze_growth',
    name: 'Crescimento · Firebase Blaze Inicial',
    shortName: 'Crescimento (Blaze)',
    firebasePlanLabel: 'Firebase Blaze (Pay-as-you-go)',
    minClients: 26,
    maxRecommendedClients: 250,
    maxRecommendedEmployeesPerClient: 750,
    dailyReadsCapacityLabel: 'Sem tecto diário (escalável)',
    estimatedMonthlyUsdNoAi: '$15 – $80 / mês',
    estimatedMonthlyUsdWithAi: '$45 – $180 / mês',
    recommendedClientsPageSize: 250,
    recommendedEmployeesBatchSize: 500,
    recommendedBudgetAlertUsd: 120,
    summary:
      'Sem bloqueios diários de quota. Suporta crescimento comercial acelerado com excelente fluidez e custo controlado por utilização real.',
    checklist: [
      'Activar plano Blaze no Firebase / Google Cloud Billing',
      'Definir alerta de orçamento mensal ($100 – $150 USD)',
      'Permitir chave Gemini própria nos planos base para proteger margem',
    ],
  },
  {
    id: 'blaze_scale',
    name: 'Escala Comercial · 1.000 Empresas × 2.000 Trab.',
    shortName: 'Escala Comercial',
    firebasePlanLabel: 'Firebase Blaze + Optimização',
    minClients: 251,
    maxRecommendedClients: 1000,
    maxRecommendedEmployeesPerClient: 2000,
    dailyReadsCapacityLabel: 'Alta escala (até 2M fichas)',
    estimatedMonthlyUsdNoAi: '$120 – $280 / mês',
    estimatedMonthlyUsdWithAi: '$250 – $480 / mês',
    recommendedClientsPageSize: 100,
    recommendedEmployeesBatchSize: 250,
    recommendedBudgetAlertUsd: 450,
    summary:
      'Preparado para até 1.000 empresas clientes e 2.000 trabalhadores por conta, com controlo apertado de lotes de leitura e política híbrida de IA.',
    checklist: [
      'Reduzir lote do Backoffice para 50–100 clientes por consulta',
      'Usar política híbrida de IA (Gemini incluído nos planos Pro/Enterprise)',
      'Definir alerta de orçamento na Google Cloud ($400 – $500 USD)',
    ],
  },
  {
    id: 'enterprise_national',
    name: 'Enterprise Nacional · +1.000 Empresas',
    shortName: 'Enterprise (+1.000)',
    firebasePlanLabel: 'Firebase Blaze Enterprise',
    minClients: 1001,
    maxRecommendedClients: 10000,
    maxRecommendedEmployeesPerClient: 5000,
    dailyReadsCapacityLabel: 'Multi-milhão de registos',
    estimatedMonthlyUsdNoAi: '$350 – $750 / mês',
    estimatedMonthlyUsdWithAi: '$550 – $1.200+ / mês',
    recommendedClientsPageSize: 50,
    recommendedEmployeesBatchSize: 150,
    recommendedBudgetAlertUsd: 1000,
    summary:
      'Operação nacional multi-empresa com milhares de organizações simultâneas, instâncias Cloud Run escaláveis e gestão dedicada de quotas.',
    checklist: [
      'Lotes compactos (50 clientes / 150 trabalhadores) para minimizar leituras',
      'Monitorização mensal de custos por cliente activo na Google Cloud',
      'Serviço SMTP dedicado para avisos de expiração e 2FA em grande volume',
    ],
  },
];

export const AI_BILLING_POLICY_SPECS: {
  id: PlatformAiBillingPolicy;
  label: string;
  costBadge: string;
  description: string;
}[] = [
  {
    id: 'native_or_client_key',
    label: 'Motor Nativo Lexxina / Chave Própria do Cliente',
    costBadge: '$0 IA central',
    description:
      'Os clientes usam a Lexxina nativa offline ou conectam a sua própria chave Gemini nas Definições. Máxima margem operacional.',
  },
  {
    id: 'shared_pro_only',
    label: 'Híbrido (Gemini Incluído apenas em Planos Pro / Enterprise)',
    costBadge: 'Equilíbrio ideal',
    description:
      'Planos económicos usam motor nativo/chave própria; planos superiores usufruem da API Gemini incluída na plataforma.',
  },
  {
    id: 'shared_all',
    label: 'Gemini Incluído para Todos os Clientes',
    costBadge: 'Maior consumo IA',
    description:
      'A plataforma absorve o custo de API Gemini para todas as contas activas. Requer orçamento mensal dedicado na Google AI / Cloud.',
  },
];

export function defaultPlatformInfraConfig(): PlatformInfraConfig {
  return {
    id: 'infra_plan',
    activeTier: 'spark_pilot',
    aiBillingPolicy: 'shared_pro_only',
    monthlyBudgetAlertUsd: 50,
    clientsPageSize: 100,
    employeesBatchSize: 250,
    targetMaxClients: 1000,
    targetMaxEmployeesPerClient: 2000,
    notes: '',
    updatedByEmail: '',
  };
}

export function getInfraTierSpec(tierId: PlatformInfraTierId): InfraTierSpec {
  return INFRA_TIER_SPECS.find((t) => t.id === tierId) || INFRA_TIER_SPECS[0];
}

export function recommendInfraTier(
  activeOrTotalClients: number,
  maxEmployeesPerClient: number
): InfraTierSpec {
  if (activeOrTotalClients > 1000 || maxEmployeesPerClient > 2000) {
    return INFRA_TIER_SPECS[3];
  }
  if (activeOrTotalClients > 250 || maxEmployeesPerClient > 750) {
    return INFRA_TIER_SPECS[2];
  }
  if (activeOrTotalClients > 25 || maxEmployeesPerClient > 250) {
    return INFRA_TIER_SPECS[1];
  }
  return INFRA_TIER_SPECS[0];
}

export interface CostSimulationInput {
  clientsCount: number;
  avgEmployeesPerClient: number;
  aiPolicy: PlatformAiBillingPolicy;
  aiIntensity: 'moderate' | 'high';
  employeesBatchSize: number;
  avgMonthlyFeeUsd: number;
}

export interface CostSimulationResult {
  totalEmployeesEstimate: number;
  estimatedDailyReads: number;
  sparkQuotaPercent: number;
  firebaseMonthlyUsd: number;
  cloudRunMonthlyUsd: number;
  geminiMonthlyUsd: number;
  emailInfraMonthlyUsd: number;
  totalMonthlyUsd: number;
  costPerClientUsd: number;
  estimatedMonthlyRevenueUsd: number;
  estimatedNetMarginUsd: number;
  estimatedMarginPercent: number;
  recommendedTier: InfraTierSpec;
}

export function simulatePlatformCapacityCosts(input: CostSimulationInput): CostSimulationResult {
  const clients = Math.max(0, Math.round(input.clientsCount));
  const avgEmp = Math.max(0, Math.round(input.avgEmployeesPerClient));
  const batch = Math.max(50, Math.min(2000, Math.round(input.employeesBatchSize || 250)));

  const totalEmployeesEstimate = clients * avgEmp;

  // Realistic HR usage: ~2.5 sessions/day per active company; reads proportional to loaded batch + processes/warnings
  const readsPerSession = Math.min(avgEmp, batch) + 120;
  const estimatedDailyReads = Math.round(clients * 2.5 * readsPerSession);
  const sparkQuotaPercent = Math.round((estimatedDailyReads / 50_000) * 100);

  // Monthly billable reads above 50k/day free tier (~$0.06 per 100k multi-region / ~$0.03 single-region; use conservative $0.05)
  const billableDailyReads = Math.max(0, estimatedDailyReads - 50_000);
  const monthlyBillableReads = billableDailyReads * 24; // ~24 active working days/month
  const firestoreReadsUsd = (monthlyBillableReads / 100_000) * 0.05;

  // Monthly writes (~80 writes/client/day across active days) above 20k/day free tier
  const billableDailyWrites = Math.max(0, clients * 45 - 20_000);
  const firestoreWritesUsd = ((billableDailyWrites * 24) / 100_000) * 0.14;

  // Storage (~1.8 KB per employee + processes/docs) above 1 GiB free
  const totalStorageGb = (totalEmployeesEstimate * 2.2) / 1_000_000;
  const firestoreStorageUsd = Math.max(0, totalStorageGb - 1) * 0.18;

  const firebaseMonthlyUsd =
    clients <= 20 && estimatedDailyReads <= 50_000
      ? 0
      : Number((firestoreReadsUsd + firestoreWritesUsd + firestoreStorageUsd).toFixed(2));

  // Cloud Run hosting + egress (scales smoothly with concurrent companies)
  const cloudRunMonthlyUsd =
    clients <= 25
      ? 0
      : Number(Math.min(280, Math.max(8, clients * 0.065)).toFixed(2));

  // Gemini API estimate based on chosen AI billing policy
  let geminiPerClientUsd = 0;
  if (input.aiPolicy === 'shared_pro_only') {
    geminiPerClientUsd = input.aiIntensity === 'high' ? 0.22 : 0.10;
  } else if (input.aiPolicy === 'shared_all') {
    geminiPerClientUsd = input.aiIntensity === 'high' ? 0.48 : 0.20;
  }
  const geminiMonthlyUsd = Number((clients * geminiPerClientUsd).toFixed(2));

  // Transactional email / 2FA / domain overhead
  const emailInfraMonthlyUsd =
    clients <= 25 ? 0 : clients <= 250 ? 15 : clients <= 1000 ? 35 : 75;

  const totalMonthlyUsd = Number(
    (firebaseMonthlyUsd + cloudRunMonthlyUsd + geminiMonthlyUsd + emailInfraMonthlyUsd).toFixed(2)
  );
  const costPerClientUsd = clients > 0 ? Number((totalMonthlyUsd / clients).toFixed(2)) : 0;

  const feeUsd = Math.max(0, input.avgMonthlyFeeUsd || 0);
  const estimatedMonthlyRevenueUsd = Number((clients * feeUsd).toFixed(2));
  const estimatedNetMarginUsd = Number((estimatedMonthlyRevenueUsd - totalMonthlyUsd).toFixed(2));
  const estimatedMarginPercent =
    estimatedMonthlyRevenueUsd > 0
      ? Number(((estimatedNetMarginUsd / estimatedMonthlyRevenueUsd) * 100).toFixed(1))
      : 0;

  const recommendedTier = recommendInfraTier(clients, avgEmp);

  return {
    totalEmployeesEstimate,
    estimatedDailyReads,
    sparkQuotaPercent,
    firebaseMonthlyUsd,
    cloudRunMonthlyUsd,
    geminiMonthlyUsd,
    emailInfraMonthlyUsd,
    totalMonthlyUsd,
    costPerClientUsd,
    estimatedMonthlyRevenueUsd,
    estimatedNetMarginUsd,
    estimatedMarginPercent,
    recommendedTier,
  };
}

export interface LiveCapacitySnapshot {
  totalClients: number;
  activeClients: number;
  trialClients: number;
  blockedOrExpiredClients: number;
  contractedEmployeesCapacity: number;
  highestPlanEmployeeCap: number;
  avgContractedEmployeesPerClient: number;
  avgMonthlyRevenueUsdApprox: number;
  utilizationPercent: number;
  statusLevel: 'healthy' | 'warning' | 'upgrade_required';
  currentTier: InfraTierSpec;
  recommendedTier: InfraTierSpec;
  needsTierUpgrade: boolean;
  liveCostProjection: CostSimulationResult;
}

const AOA_TO_USD_APPROX = 920;

export function buildLiveCapacitySnapshot(params: {
  clients: ClientSubscription[];
  plans: SubscriptionPlan[];
  infraConfig: PlatformInfraConfig;
  serverTotalClients?: number | null;
}): LiveCapacitySnapshot {
  const { clients, plans, infraConfig, serverTotalClients } = params;
  const planById = new Map(plans.map((p) => [p.id, p]));
  const planByName = new Map(plans.map((p) => [p.name.trim().toLowerCase(), p]));

  let activeClients = 0;
  let trialClients = 0;
  let blockedOrExpiredClients = 0;
  let contractedEmployeesCapacity = 0;
  let highestPlanEmployeeCap = 0;
  let totalMonthlyUsdApprox = 0;
  let payingClientsCount = 0;

  for (const client of clients) {
    const access = getEffectiveClientAccess(client);
    if (access.blocked) {
      blockedOrExpiredClients++;
      continue;
    }
    if (access.effectiveStatus === 'trial') {
      trialClients++;
    } else {
      activeClients++;
    }

    const matchedPlan =
      (client.planId ? planById.get(client.planId) : undefined) ||
      planByName.get((client.planName || '').trim().toLowerCase());
    const empCap = matchedPlan && matchedPlan.maxEmployees > 0 ? matchedPlan.maxEmployees : 150;
    contractedEmployeesCapacity += empCap;
    if (empCap > highestPlanEmployeeCap) highestPlanEmployeeCap = empCap;

    if (client.priceAmount > 0) {
      payingClientsCount++;
      const durationDays = matchedPlan?.durationDays || 30;
      const monthlyRaw = (client.priceAmount / Math.max(1, durationDays)) * 30;
      const monthlyUsd =
        client.currency === 'USD'
          ? monthlyRaw
          : client.currency === 'EUR'
          ? monthlyRaw * 1.08
          : monthlyRaw / AOA_TO_USD_APPROX;
      totalMonthlyUsdApprox += monthlyUsd;
    }
  }

  const totalClients =
    typeof serverTotalClients === 'number' && serverTotalClients > clients.length
      ? serverTotalClients
      : clients.length;
  const activeTotal = activeClients + trialClients;
  const effectiveTrackedClients = Math.max(activeTotal, totalClients);

  const avgContractedEmployeesPerClient =
    activeTotal > 0 ? Math.round(contractedEmployeesCapacity / activeTotal) : 150;

  const avgMonthlyRevenueUsdApprox =
    payingClientsCount > 0 ? Number((totalMonthlyUsdApprox / payingClientsCount).toFixed(2)) : 38;

  const currentTier = getInfraTierSpec(infraConfig.activeTier);
  const recommendedTier = recommendInfraTier(effectiveTrackedClients, highestPlanEmployeeCap);

  const tierOrder: PlatformInfraTierId[] = [
    'spark_pilot',
    'blaze_growth',
    'blaze_scale',
    'enterprise_national',
  ];
  const currentIdx = tierOrder.indexOf(currentTier.id);
  const recommendedIdx = tierOrder.indexOf(recommendedTier.id);

  const utilizationPercent = Math.min(
    200,
    Math.round((effectiveTrackedClients / Math.max(1, currentTier.maxRecommendedClients)) * 100)
  );

  const needsTierUpgrade = recommendedIdx > currentIdx || utilizationPercent >= 100;
  const statusLevel: 'healthy' | 'warning' | 'upgrade_required' =
    needsTierUpgrade
      ? 'upgrade_required'
      : utilizationPercent >= 70
      ? 'warning'
      : 'healthy';

  const liveCostProjection = simulatePlatformCapacityCosts({
    clientsCount: effectiveTrackedClients,
    avgEmployeesPerClient: avgContractedEmployeesPerClient,
    aiPolicy: infraConfig.aiBillingPolicy,
    aiIntensity: 'moderate',
    employeesBatchSize: infraConfig.employeesBatchSize,
    avgMonthlyFeeUsd: avgMonthlyRevenueUsdApprox,
  });

  return {
    totalClients,
    activeClients,
    trialClients,
    blockedOrExpiredClients,
    contractedEmployeesCapacity,
    highestPlanEmployeeCap,
    avgContractedEmployeesPerClient,
    avgMonthlyRevenueUsdApprox,
    utilizationPercent,
    statusLevel,
    currentTier,
    recommendedTier,
    needsTierUpgrade,
    liveCostProjection,
  };
}

export function getPlatformCloudLinks() {
  const projectId = firebaseConfig.projectId || '';
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  return {
    projectId,
    databaseId,
    firebaseUpgradeUrl: `https://console.firebase.google.com/project/${encodeURIComponent(
      projectId
    )}/firestore/databases/${encodeURIComponent(databaseId)}/data?openUpgradeDialog=true`,
    firebaseUsageUrl: `https://console.firebase.google.com/project/${encodeURIComponent(
      projectId
    )}/usage`,
    gcpBillingUrl: `https://console.cloud.google.com/billing?project=${encodeURIComponent(
      projectId
    )}`,
    gcpBillingAccountUrl: `https://console.cloud.google.com/billing/linkedaccount?project=${encodeURIComponent(
      projectId
    )}`,
    gcpBudgetsUrl: `https://console.cloud.google.com/billing/budgets?project=${encodeURIComponent(
      projectId
    )}`,
    geminiApiBillingUrl: 'https://aistudio.google.com/app/billing',
    geminiApiKeysUrl: 'https://aistudio.google.com/app/apikey',
  };
}
