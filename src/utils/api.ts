import type {
  AppLanguage,
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  HrDocumentType,
  PlanAiEngineId,
} from '../types';
import { readAutomationConfig, type AutomationConfig } from './automationConfig';
import { buildLegislationPromptContext } from './legislationStore';
import {
  buildOfflineEnrichmentContext,
  type OfflineEnrichmentBundle,
} from './offlineCognitiveSynthesizer';
import {
  generateOfflineExecutiveReport,
  generateOfflinePdDocument,
  generateOfflineWarningDocument,
  translateOfflineDocument,
} from './offlineDocumentGenerator';
import { developHrDocumentOffline } from './offlineHrDocumentDeveloper';
import { deepConvertToAngolaPreAO90 } from './ptAngolaOrthography';

import { readLexinaConfig } from './lexinaConfig';

export type DocumentEngineChoice = 'offline' | 'gemini' | 'other_external' | 'other_manual';

let enforcedPlanAiEngines: PlanAiEngineId[] | null = null;

export function setEnforcedPlanAiEngines(engines: PlanAiEngineId[] | null): void {
  enforcedPlanAiEngines = engines ? [...engines] : null;
}

export function isEnginePermittedByPlan(engine: DocumentEngineChoice): boolean {
  if (engine === 'other_manual') return true;
  if (!enforcedPlanAiEngines) return true;
  return enforcedPlanAiEngines.includes(engine);
}

export interface DocumentProgressUpdate {
  percent: number;
  stage: string;
  partialText?: string;
}

export interface StreamOptions {
  onProgress?: (update: DocumentProgressUpdate) => void;
  signal?: AbortSignal;
  engineOverride?: DocumentEngineChoice;
}

function getOfflineStageLabels(language: AppLanguage) {
  if (language === 'en') {
    return {
      step1: 'Reading text, voice notes & workspace Legislation library...',
      step2: 'Cross-checking applicable legislation & contextual research...',
      step3: 'Structuring logical reasoning & natural institutional A4 prose...',
      step4: 'Finalizing signature blocks & legal compliance checks...',
      done: 'Document ready (Smart Offline System)',
      fallback: 'API unavailable — completing via Smart Offline System...',
    };
  }
  if (language === 'fr') {
    return {
      step1: 'Lecture des textes, voix et bibliothèque « Législation »...',
      step2: 'Croisement législatif et recherche contextuelle...',
      step3: 'Structuration du raisonnement logique et rédaction naturelle A4...',
      step4: 'Finalisation des signatures et contrôles de conformité...',
      done: 'Document prêt (Système Hors Ligne Intelligent)',
      fallback: 'API indisponible — génération via le Système Hors Ligne...',
    };
  }
  if (language === 'es') {
    return {
      step1: 'Leyendo textos, voz y biblioteca «Legislación»...',
      step2: 'Contrastando legislación aplicable e investigación contextual...',
      step3: 'Estructurando razonamiento lógico y redacción natural A4...',
      step4: 'Finalizando bloques de firma y conformidad legal...',
      done: 'Documento listo (Sistema Offline Inteligente)',
      fallback: 'API no disponible — completando con Sistema Offline...',
    };
  }
  const ptLabels = {
    step1: 'A ler texto, áudio e biblioteca «Legislação» da aplicação...',
    step2: 'A cruzar diplomas aplicáveis e pesquisa contextual...',
    step3: 'A estruturar raciocínio lógico e redacção natural A4...',
    step4: 'A finalizar blocos de assinatura e verificação de conformidade...',
    done: 'Documento concluído (Sistema Offline Inteligente)',
    fallback: 'API indisponível — a concluir pelo Sistema Offline Inteligente...',
  };
  return language === 'pt-ao' ? deepConvertToAngolaPreAO90(ptLabels) : ptLabels;
}

interface OfflineEnrichmentInput {
  topic: string;
  rawText: string;
  skipWebResearch?: boolean;
}

async function runOfflineDocumentGeneration(
  buildFn: (config: AutomationConfig, enrichment?: OfflineEnrichmentBundle) => string | Promise<string>,
  language: AppLanguage,
  options?: StreamOptions,
  isFallback = false,
  enrichmentInput?: OfflineEnrichmentInput
): Promise<string> {
  const config = readAutomationConfig();
  const labels = getOfflineStageLabels(language);
  const signal = options?.signal;

  const checkAbort = () => {
    if (signal?.aborted) {
      throw new Error('Geração cancelada pelo utilizador.');
    }
  };

  const pause = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Geração cancelada pelo utilizador.'));
        return;
      }
      const id = window.setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        window.clearTimeout(id);
        reject(new Error('Geração cancelada pelo utilizador.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });

  checkAbort();
  options?.onProgress?.({
    percent: isFallback ? 56 : 14,
    stage: isFallback ? labels.fallback : labels.step1,
  });

  let enrichment: OfflineEnrichmentBundle | undefined;
  if (enrichmentInput) {
    enrichment = await buildOfflineEnrichmentContext({
      topic: enrichmentInput.topic,
      rawText: enrichmentInput.rawText,
      language,
      config,
      signal,
      skipWebResearch: enrichmentInput.skipWebResearch,
    });
  }

  checkAbort();
  options?.onProgress?.({
    percent: isFallback ? 70 : 42,
    stage: labels.step2,
  });

  const content = await buildFn(config, enrichment);
  const lines = content.split('\n');
  const third = Math.max(1, Math.floor(lines.length / 3));
  const twoThirds = Math.max(third + 1, Math.floor((lines.length * 2) / 3));

  await pause(90);
  checkAbort();
  options?.onProgress?.({
    percent: isFallback ? 84 : 72,
    stage: labels.step3,
    partialText: lines.slice(0, twoThirds).join('\n'),
  });

  await pause(80);
  checkAbort();
  options?.onProgress?.({
    percent: 95,
    stage: labels.step4,
    partialText: lines.slice(0, Math.max(third, lines.length)).join('\n'),
  });

  await pause(60);
  checkAbort();
  options?.onProgress?.({
    percent: 100,
    stage: labels.done,
    partialText: content,
  });

  return content;
}

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Erro na comunicação com o servidor (${res.status}).`);
  }
  return data as T;
}

function getStageLabels(language: AppLanguage, isTranslation = false) {
  if (language === 'en') {
    return {
      connecting: isTranslation ? 'Connecting to legal translation engine...' : 'Connecting to Gemini AI legal engine...',
      retrying: 'Reconnecting to server...',
      finalizing: 'Finalizing A4 legal formatting...',
      done: 'Document ready',
    };
  }
  if (language === 'fr') {
    return {
      connecting: isTranslation ? 'Connexion au moteur de traduction juridique...' : 'Connexion au moteur IA Gemini...',
      retrying: 'Nouvelle tentative de connexion...',
      finalizing: 'Finalisation de la mise en page A4...',
      done: 'Document prêt',
    };
  }
  if (language === 'es') {
    return {
      connecting: isTranslation ? 'Conectando al motor de traducción jurídica...' : 'Conectando al motor IA Gemini...',
      retrying: 'Reintentando conexión con el servidor...',
      finalizing: 'Finalizando formato oficial A4...',
      done: 'Documento listo',
    };
  }
  const ptLabels = {
    connecting: isTranslation
      ? 'A ligar ao motor de adaptação jurídica...'
      : 'A ligar à API Gemini para redação Conforme Legislação Laboral Vigente...',
    retrying: 'A restabelecer ligação segura ao servidor...',
    finalizing: 'A finalizar formatação oficial A4...',
    done: 'Documento concluído',
  };
  return language === 'pt-ao' ? deepConvertToAngolaPreAO90(ptLabels) : ptLabels;
}

/**
 * Streams document generation over SSE (`text/event-stream`) with live `%` progress,
 * zero proxy 504 timeouts, rAF-throttled UI updates, and automatic retry on transient errors.
 */
async function postDocumentStream(
  url: string,
  body: unknown,
  language: AppLanguage,
  options?: StreamOptions,
  isTranslation = false
): Promise<string> {
  const labels = getStageLabels(language, isTranslation);
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const externalSignal = options?.signal;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new Error('Geração cancelada pelo utilizador.');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    // Generous 150s client timeout (server sends SSE heartbeats every 3.5s)
    const timeoutId = window.setTimeout(() => controller.abort(), 150_000);

    let lastEmittedPercent = attempt === 1 ? 4 : 8;
    let pendingUpdate: DocumentProgressUpdate | null = null;
    let rafId: number | null = null;

    const flushProgress = (force = false) => {
      if (!pendingUpdate || !options?.onProgress) return;
      const payload = pendingUpdate;
      pendingUpdate = null;
      if (force) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        options.onProgress(payload);
        return;
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (pendingUpdate) {
            const latest = pendingUpdate;
            pendingUpdate = null;
            options.onProgress?.(latest);
          }
        });
      }
      options.onProgress(payload);
    };

    const emitProgress = (percent: number, stage: string, partialText?: string, force = false) => {
      const safePct = Math.max(lastEmittedPercent, Math.min(100, Math.round(percent)));
      lastEmittedPercent = safePct;
      pendingUpdate = { percent: safePct, stage, partialText };
      if (force) {
        flushProgress(true);
      } else if (rafId === null && options?.onProgress) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (pendingUpdate) {
            const latest = pendingUpdate;
            pendingUpdate = null;
            options.onProgress?.(latest);
          }
        });
      }
    };

    emitProgress(
      attempt === 1 ? 5 : 10,
      attempt === 1 ? labels.connecting : labels.retrying,
      undefined,
      true
    );

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';

      // Non-streaming JSON fallback (or immediate HTTP error before stream start)
      if (!contentType.includes('text/event-stream')) {
        const data = (await res.json().catch(() => ({}))) as { content?: string; error?: string };
        if (!res.ok) {
          const isRetryable = res.status >= 500 || res.status === 408;
          if (isRetryable && attempt < maxAttempts) {
            await new Promise((r) => window.setTimeout(r, 900 * attempt));
            continue;
          }
          throw new Error(data?.error || `Erro na comunicação com o servidor (${res.status}).`);
        }
        const finalText = (data.content || '').trim();
        if (!finalText) {
          throw new Error('Sem conteúdo gerado pela IA.');
        }
        emitProgress(100, labels.done, finalText, true);
        return finalText;
      }

      if (!res.body) {
        throw new Error('Resposta do servidor sem fluxo de dados.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let finalContent = '';
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE frames are delimited by blank line (\n\n)
        let boundaryIdx = buffer.indexOf('\n\n');
        while (boundaryIdx !== -1) {
          const rawEvent = buffer.slice(0, boundaryIdx);
          buffer = buffer.slice(boundaryIdx + 2);
          boundaryIdx = buffer.indexOf('\n\n');

          const lines = rawEvent.split(/\r?\n/);
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const evt = JSON.parse(jsonStr) as {
                type?: string;
                percent?: number;
                stage?: string;
                text?: string;
                content?: string;
                error?: string;
              };
              if (evt.type === 'progress') {
                emitProgress(evt.percent ?? lastEmittedPercent, evt.stage || labels.connecting);
              } else if (evt.type === 'delta') {
                if (evt.text) accumulated += evt.text;
                emitProgress(
                  evt.percent ?? lastEmittedPercent,
                  evt.stage || labels.finalizing,
                  accumulated
                );
              } else if (evt.type === 'done') {
                finalContent = (evt.content ?? accumulated).trim();
                emitProgress(100, evt.stage || labels.done, finalContent, true);
              } else if (evt.type === 'error') {
                streamError = evt.error || 'Erro ao gerar documento.';
              }
            } catch {
              // Ignore malformed partial comment/chunk
            }
          }
        }
      }

      if (streamError) {
        const isTransient =
          !accumulated &&
          attempt < maxAttempts &&
          !streamError.includes('429') &&
          !streamError.toLowerCase().includes('quota') &&
          !streamError.toLowerCase().includes('inválid');
        if (isTransient) {
          await new Promise((r) => window.setTimeout(r, 900 * attempt));
          continue;
        }
        throw new Error(streamError);
      }

      const result = (finalContent || accumulated).trim();
      if (!result) {
        if (attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 900 * attempt));
          continue;
        }
        throw new Error('O servidor não devolveu conteúdo para este documento. Tente novamente.');
      }

      emitProgress(100, labels.done, result, true);
      return result;
    } catch (err: unknown) {
      if (externalSignal?.aborted) {
        throw new Error('Geração cancelada pelo utilizador.');
      }
      const isAbortTimeout = err instanceof DOMException && err.name === 'AbortError';
      const isNetworkError =
        err instanceof TypeError && err.message.toLowerCase().includes('fetch');

      if ((isAbortTimeout || isNetworkError) && attempt < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 1000 * attempt));
        continue;
      }

      if (isAbortTimeout) {
        throw new Error('Tempo limite excedido na geração do documento. Tente novamente.');
      }
      throw err instanceof Error ? err : new Error('Erro inesperado ao gerar documento.');
    } finally {
      window.clearTimeout(timeoutId);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw new Error('Não foi possível concluir a geração do documento após nova tentativa.');
}

async function generateWithConfiguredEngine(
  apiUrl: string,
  body: Record<string, unknown>,
  language: AppLanguage,
  offlineBuilder: (config: AutomationConfig, enrichment?: OfflineEnrichmentBundle) => string | Promise<string>,
  options?: StreamOptions,
  manualBuilder?: () => string,
  enrichmentInput?: OfflineEnrichmentInput
): Promise<string> {
  const config = readAutomationConfig();
  const engine = options?.engineOverride;

  // 1. Explicit "Outro -> Modelo Estruturado (Manual)"
  if (engine === 'other_manual') {
    const template = manualBuilder ? manualBuilder() : await offlineBuilder(config);
    options?.onProgress?.({
      percent: 100,
      stage: 'Modelo estruturado pronto para edição manual',
      partialText: template,
    });
    return template;
  }

  // 2. Explicit "Outro -> Provedor IA Externo"
  if (engine === 'other_external') {
    if (!isEnginePermittedByPlan('other_external')) {
      throw new Error('O motor de IA Externa não está incluído no seu plano actual.');
    }
    const lexinaCfg = readLexinaConfig();
    options?.onProgress?.({
      percent: 15,
      stage: `A ligar ao provedor externo (${lexinaCfg.externalProvider.toUpperCase()})...`,
    });
    const res = await postJson<{ content: string }>(
      '/api/ai/generate-external-document',
      {
        targetEndpoint: apiUrl,
        payload: body,
        language,
        externalProvider: lexinaCfg.externalProvider,
        externalModel: lexinaCfg.externalModel,
        externalBaseUrl: lexinaCfg.externalBaseUrl,
      },
      options?.signal
    );
    const content = (res.content || '').trim();
    if (!content) {
      throw new Error('O provedor externo não devolveu conteúdo. Verifique a configuração nas Definições.');
    }
    options?.onProgress?.({
      percent: 100,
      stage: 'Documento concluído (Motor Externo)',
      partialText: content,
    });
    return content;
  }

  // 3. Explicit "Lexina Offline" OR default configured offline engine
  if (engine === 'offline') {
    if (!isEnginePermittedByPlan('offline')) {
      throw new Error('O motor Lexxina Offline não está incluído no seu plano actual.');
    }
    return runOfflineDocumentGeneration(offlineBuilder, language, options, false, enrichmentInput);
  }

  if (!engine && config.documentEngine === 'offline') {
    if (isEnginePermittedByPlan('offline')) {
      return runOfflineDocumentGeneration(offlineBuilder, language, options, false, enrichmentInput);
    }
    if (!isEnginePermittedByPlan('gemini')) {
      if (manualBuilder) {
        const template = manualBuilder();
        options?.onProgress?.({
          percent: 100,
          stage: 'Modelo estruturado pronto para edição manual',
          partialText: template,
        });
        return template;
      }
      throw new Error('Nenhum motor de IA está incluído no seu plano actual. Actualize o seu plano para gerar automaticamente.');
    }
  }

  // 4. Explicit "Gemini online" OR default configured Gemini engine
  if (!isEnginePermittedByPlan('gemini')) {
    if (engine === 'gemini') {
      throw new Error('O motor Gemini Online não está incluído no seu plano actual.');
    }
    if (isEnginePermittedByPlan('offline')) {
      return runOfflineDocumentGeneration(offlineBuilder, language, options, false, enrichmentInput);
    }
    throw new Error('Nenhum motor de IA está incluído no seu plano actual. Actualize o seu plano para gerar automaticamente.');
  }

  try {
    return await postDocumentStream(apiUrl, body, language, options);
  } catch (err) {
    if (options?.signal?.aborted) {
      throw err;
    }
    // If user explicitly chose "Gemini online", surface the error clearly rather than silently running offline
    if (engine === 'gemini') {
      throw err;
    }
    if (config.autoFallbackToOffline && isEnginePermittedByPlan('offline')) {
      return runOfflineDocumentGeneration(offlineBuilder, language, options, true, enrichmentInput);
    }
    throw err;
  }
}

export async function transcribeAudioApi(params: {
  audioBase64: string;
  mimeType: string;
  context?: string;
  language?: AppLanguage;
}): Promise<string> {
  const data = await postJson<{ transcript: string }>('/api/ai/transcribe', params);
  return data.transcript;
}

export async function generateWarningApi(
  params: {
    company: Partial<CompanySettings>;
    employee: Partial<Employee>;
    templateType: string;
    severity: string;
    infractionDate: string;
    infractionSummary: string;
    legalBasis: string;
    code: string;
    language: AppLanguage;
    issuerName?: string;
  },
  options?: StreamOptions
): Promise<string> {
  const legislationContext = buildLegislationPromptContext(
    `${params.templateType} ${params.infractionSummary}`,
    11000
  );
  return generateWithConfiguredEngine(
    '/api/ai/generate-warning',
    { ...params, legislationContext },
    params.language,
    (cfg, enrichment) => generateOfflineWarningDocument({ ...params, enrichment }, cfg),
    options,
    () =>
      [
        `**ADVERTÊNCIA ESCRITA — REF. ${params.code || 'ADV'}**`,
        '',
        `**Destinatário:** ${params.employee.fullName || '[Nome do Trabalhador]'}`,
        `**Nº Mecanográfico:** ${params.employee.mecNumber || '—'} | **Função:** ${params.employee.role || '—'} | **Departamento:** ${params.employee.department || '—'}`,
        `**Assunto:** ${params.templateType || 'Advertência Escrita'} (Gravidade: ${params.severity || 'Moderada'})`,
        '',
        `**1. EXPOSIÇÃO DOS FACTOS**`,
        params.infractionSummary || '[Descreva aqui os factos ocorridos, data, local e testemunhas.]',
        '',
        `**2. ENQUADRAMENTO LEGAL**`,
        params.legalBasis || 'Conforme Legislação Laboral Vigente e Regulamento Interno da Empresa.',
        '',
        `**3. MEDIDA DISCIPLINAR E ADVERTÊNCIA**`,
        `Fica V. Exa. formalmente advertido(a) por escrito, nos termos da Legislação Laboral Vigente, *devendo abster-se de reincidir sob pena de aplicação de sanção disciplinar mais gravosa*.`,
        '',
        `**4. DIREITO DE RESPOSTA**`,
        `Nos termos legais, assiste-lhe o direito de apresentar resposta ou reclamação escrita.`,
        '',
        `${params.company.city || 'Luanda'}, ${params.infractionDate || new Date().toISOString().slice(0, 10)}.`,
      ].join('\n'),
    {
      topic: `Advertência Escrita ${params.templateType || ''}`,
      rawText: `${params.infractionSummary || ''} ${params.legalBasis || ''}`,
    }
  );
}

export async function generatePdDocumentApi(
  params: {
    phase: 'abertura' | 'convocatoria' | 'entrevista' | 'acta' | 'relatorio' | 'decisao';
    company: Partial<CompanySettings>;
    employee?: Partial<Employee>;
    process: Partial<DisciplinaryProcess>;
    extraInput?: string;
    language: AppLanguage;
  },
  options?: StreamOptions
): Promise<string> {
  const legislationContext = buildLegislationPromptContext(
    `${params.process.infractionCategory || ''} ${params.process.factsInput || ''}`,
    11000
  );
  const phaseTitles: Record<string, string> = {
    abertura: 'DESPACHO DE ABERTURA DE PROCESSO DISCIPLINAR E NOMEAÇÃO DE INSTRUTOR',
    convocatoria: 'CONVOCATÓRIA PARA ENTREVISTA DISCIPLINAR (NOTA DE CULPA)',
    entrevista: 'GUIÃO DE ENTREVISTA DISCIPLINAR',
    acta: 'ACTA DE ENTREVISTA DISCIPLINAR',
    relatorio: 'RELATÓRIO FINAL DO INSTRUTOR',
    decisao: 'COMUNICAÇÃO DE DECISÃO FINAL DO PROCESSO DISCIPLINAR',
  };
  return generateWithConfiguredEngine(
    '/api/ai/generate-pd-document',
    { ...params, legislationContext },
    params.language,
    (cfg, enrichment) => generateOfflinePdDocument({ ...params, enrichment }, cfg),
    options,
    () =>
      [
        `**${phaseTitles[params.phase] || 'DOCUMENTO DISCIPLINAR'}**`,
        `**Processo Disciplinar Nº:** ${params.process.code || 'PD'}`,
        '',
        `**Entidade Empregadora:** ${params.company.companyName || '[Nome da Empresa]'}`,
        `**Trabalhador Arguido:** ${params.employee?.fullName || params.process.employeeName || '[Nome do Trabalhador]'} (Nº Mec.: ${params.employee?.mecNumber || params.process.employeeMec || '—'})`,
        `**Instrutor Designado:** ${params.process.instructorName || '[Nome do Instrutor]'}`,
        `**Categoria da Infracção:** ${params.process.infractionCategory || '—'}`,
        '',
        `**1. ENQUADRAMENTO E FACTOS**`,
        params.process.factsInput || '[Redija aqui os factos circunstanciados da fase processual.]',
        '',
        `**2. FUNDAMENTAÇÃO LEGAL**`,
        `Conforme Legislação Laboral Vigente e normas internas aplicáveis.`,
        '',
        `**3. DETERMINAÇÃO / CONCLUSÃO**`,
        params.extraInput || '[Insira aqui as determinações, declarações ou deliberação final.]',
        '',
        `${params.company.city || 'Luanda'}, ${new Date().toISOString().slice(0, 10)}.`,
      ].join('\n'),
    {
      topic: `Processo Disciplinar ${params.phase} ${params.process.infractionCategory || ''}`,
      rawText: [params.process.factsInput, params.process.interviewNotes, params.extraInput]
        .filter(Boolean)
        .join('\n\n'),
    }
  );
}

export async function generateHrDocumentApi(
  params: {
    docType: HrDocumentType;
    docTitle: string;
    code: string;
    issueDate: string;
    company: CompanySettings;
    employee: Employee | null;
    recipientName?: string;
    extraFields: Record<string, string>;
    customInstructions?: string;
    language: AppLanguage;
  },
  options?: StreamOptions
): Promise<string> {
  const baseDraft = developHrDocumentOffline({
    docType: params.docType,
    docTitle: params.docTitle,
    code: params.code,
    issueDate: params.issueDate,
    company: params.company,
    employee: params.employee,
    recipientName: params.recipientName || '',
    extraFields: params.extraFields,
    customInstructions: params.customInstructions,
    language: params.language,
  });

  const legislationContext = buildLegislationPromptContext(
    `${params.docTitle} ${params.customInstructions || ''}`
  );

  return generateWithConfiguredEngine(
    '/api/ai/generate-hr-document',
    {
      docType: params.docType,
      docTitle: params.docTitle,
      code: params.code,
      issueDate: params.issueDate,
      company: params.company,
      employee: params.employee || {},
      recipientName: params.recipientName || '',
      extraFields: params.extraFields,
      customInstructions: params.customInstructions || '',
      baseDraft,
      legislationContext,
    },
    params.language,
    (cfg, enrichment) =>
      developHrDocumentOffline({
        docType: params.docType,
        docTitle: params.docTitle,
        code: params.code,
        issueDate: params.issueDate,
        company: params.company,
        employee: params.employee,
        recipientName: params.recipientName || '',
        extraFields: params.extraFields,
        customInstructions: params.customInstructions,
        language: params.language,
        config: cfg,
        enrichment,
      }),
    options,
    () => baseDraft,
    {
      topic: params.docTitle,
      rawText: [
        params.customInstructions,
        params.extraFields?.details,
        params.extraFields?.purpose,
        params.extraFields?.contactAttempts,
        params.extraFields?.strengths,
      ]
        .filter(Boolean)
        .join('\n\n'),
      skipWebResearch: true,
    }
  );
}

export async function translateDocumentApi(
  params: {
    content: string;
    targetLanguage: AppLanguage;
    documentType?: string;
  },
  options?: StreamOptions
): Promise<string> {
  const config = readAutomationConfig();
  const offlinePermitted = isEnginePermittedByPlan('offline');
  const geminiPermitted = isEnginePermittedByPlan('gemini');

  if (!offlinePermitted && !geminiPermitted) {
    throw new Error('Nenhum motor de IA está incluído no seu plano actual para traduzir documentos.');
  }

  if ((config.documentEngine === 'offline' && offlinePermitted) || !geminiPermitted) {
    return runOfflineDocumentGeneration(
      () => translateOfflineDocument(params),
      params.targetLanguage,
      options,
      false
    );
  }
  try {
    return await postDocumentStream(
      '/api/ai/translate-document',
      params,
      params.targetLanguage,
      options,
      true
    );
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    if (config.autoFallbackToOffline && offlinePermitted) {
      return runOfflineDocumentGeneration(
        () => translateOfflineDocument(params),
        params.targetLanguage,
        options,
        true
      );
    }
    throw err;
  }
}

export async function generateExecutiveReportApi(
  params: {
    company: Partial<CompanySettings>;
    periodLabel: string;
    stats: Record<string, unknown>;
    language: AppLanguage;
  },
  options?: StreamOptions
): Promise<string> {
  return generateWithConfiguredEngine(
    '/api/ai/generate-report',
    params,
    params.language,
    (cfg, enrichment) => generateOfflineExecutiveReport({ ...params, enrichment }, cfg),
    options,
    undefined,
    {
      topic: 'Relatório Executivo de Compliance Laboral e Processos Disciplinares',
      rawText: params.periodLabel,
    }
  );
}
