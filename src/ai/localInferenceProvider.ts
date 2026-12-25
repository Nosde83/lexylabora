import { auth } from '../firebase';
import type {
  AiAuditLogEntry,
  LocalAiConfig,
  LocalAiProviderType,
  LocalProviderHealth,
} from './types';

const CONFIG_STORAGE_KEY = 'lexlabora_local_ai_config_v1';
const AUDIT_STORAGE_KEY = 'lexlabora_local_ai_audit_v1';

export const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfig = {
  provider: 'lexina_native',
  endpointUrl: 'http://127.0.0.1:11434',
  modelName: 'qwen2.5:7b-instruct',
  whisperEndpointUrl: 'http://127.0.0.1:9000/asr',
  whisperModel: 'whisper-medium',
  blockExternalFallback: true,
  strictEvidenceOnly: true,
  temperature: 0.15,
};

export const RECOMMENDED_LOCAL_MODELS: Array<{
  provider: LocalAiProviderType;
  model: string;
  vramOrRam: string;
  bestFor: string;
}> = [
  {
    provider: 'lexina_native',
    model: 'Lexxina Cognitiva Local (Sem GPU)',
    vramOrRam: '0 GB VRAM · Execução imediata no navegador',
    bestFor: 'Análise jurídica determinística, pesquisa semântica local e produção rastreável de 12 etapas sem servidor externo',
  },
  {
    provider: 'ollama',
    model: 'qwen2.5:7b-instruct',
    vramOrRam: '8 GB RAM / 6 GB VRAM (Q4_K_M)',
    bestFor: 'Excelente redacção em Português formal, análise documental estruturada e raciocínio jurídico-administrativo',
  },
  {
    provider: 'ollama',
    model: 'gemma2:9b-instruct',
    vramOrRam: '12 GB RAM / 8 GB VRAM (Q4_K_M)',
    bestFor: 'Elevada fidelidade factual, síntese equilibrada e baixa propensão a invenções textuais',
  },
  {
    provider: 'ollama',
    model: 'llama3.1:8b-instruct',
    vramOrRam: '8–10 GB RAM / 6 GB VRAM (Q4_K_M)',
    bestFor: 'Boa compreensão contextual longa e estruturação de relatórios de RH',
  },
  {
    provider: 'llama_cpp',
    model: 'qwen2.5-14b-instruct-q4_k_m.gguf',
    vramOrRam: '16 GB RAM / 10–12 GB VRAM',
    bestFor: 'Servidor privado corporativo de alta precisão jurídica e disciplina laboral',
  },
];

export function loadLocalAiConfig(): LocalAiConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_AI_CONFIG };
    const parsed = JSON.parse(raw) as Partial<LocalAiConfig>;
    return {
      ...DEFAULT_LOCAL_AI_CONFIG,
      ...parsed,
      // Always enforce privacy flag as boolean
      blockExternalFallback: parsed.blockExternalFallback !== false,
      strictEvidenceOnly: parsed.strictEvidenceOnly !== false,
    };
  } catch {
    return { ...DEFAULT_LOCAL_AI_CONFIG };
  }
}

export function saveLocalAiConfig(config: LocalAiConfig): LocalAiConfig {
  const sanitized: LocalAiConfig = {
    provider:
      config.provider === 'ollama' || config.provider === 'llama_cpp'
        ? config.provider
        : 'lexina_native',
    endpointUrl: (config.endpointUrl || DEFAULT_LOCAL_AI_CONFIG.endpointUrl).trim(),
    modelName: (config.modelName || DEFAULT_LOCAL_AI_CONFIG.modelName).trim(),
    whisperEndpointUrl: (config.whisperEndpointUrl || DEFAULT_LOCAL_AI_CONFIG.whisperEndpointUrl).trim(),
    whisperModel: (config.whisperModel || DEFAULT_LOCAL_AI_CONFIG.whisperModel).trim(),
    blockExternalFallback: config.blockExternalFallback !== false,
    strictEvidenceOnly: config.strictEvidenceOnly !== false,
    temperature: Math.min(0.6, Math.max(0, Number(config.temperature) || 0.15)),
  };
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota
  }
  return sanitized;
}

export function loadAiAuditLog(ownerId: string): AiAuditLogEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AiAuditLogEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry.ownerId === ownerId).slice(0, 120);
  } catch {
    return [];
  }
}

export function appendAiAuditLog(entry: Omit<AiAuditLogEntry, 'id' | 'timestampIso'>): AiAuditLogEntry {
  const full: AiAuditLogEntry = {
    ...entry,
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestampIso: new Date().toISOString(),
  };
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as AiAuditLogEntry[]) : [];
    const next = [full, ...(Array.isArray(existing) ? existing : [])].slice(0, 300);
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
  return full;
}

export function clearAiAuditLog(ownerId: string): void {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return;
    const existing = JSON.parse(raw) as AiAuditLogEntry[];
    const remaining = (Array.isArray(existing) ? existing : []).filter(
      (entry) => entry.ownerId !== ownerId
    );
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
}

async function getOptionalAuthHeader(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * Checks availability of the configured local inference engine.
 * NEVER sends data to external cloud AI services (Gemini/OpenAI).
 */
export async function checkLocalProviderHealth(
  config: LocalAiConfig
): Promise<LocalProviderHealth> {
  const started = Date.now();
  const checkedAtIso = new Date().toISOString();

  if (config.provider === 'lexina_native') {
    return {
      ok: true,
      provider: 'lexina_native',
      endpointUrl: 'local://browser-engine',
      availableModels: ['lexina-cognitiva-local-v2'],
      activeModel: 'Lexxina Cognitiva Local (100% Privada)',
      latencyMs: Date.now() - started,
      message:
        'Motor cognitivo interno operacional localmente no dispositivo, com pesquisa semântica vectorial e zero envio de dados para APIs externas.',
      checkedAtIso,
    };
  }

  try {
    const authHeader = await getOptionalAuthHeader();
    const resp = await fetch('/api/local-ai/health', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
      },
      body: JSON.stringify({
        provider: config.provider,
        endpointUrl: config.endpointUrl,
        modelName: config.modelName,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        provider: config.provider,
        endpointUrl: config.endpointUrl,
        availableModels: Array.isArray(data?.availableModels) ? data.availableModels : [],
        activeModel: config.modelName,
        latencyMs: Date.now() - started,
        message:
          data?.error ||
          `Servidor local ${config.provider} inacessível em ${config.endpointUrl}. Nenhum documento foi enviado para serviços externos.`,
        checkedAtIso,
      };
    }

    return {
      ok: true,
      provider: config.provider,
      endpointUrl: config.endpointUrl,
      availableModels: Array.isArray(data.availableModels) ? data.availableModels : [config.modelName],
      activeModel: data.activeModel || config.modelName,
      latencyMs: Date.now() - started,
      message: data.message || `Ligação local validada com ${config.provider}.`,
      checkedAtIso,
    };
  } catch (err) {
    return {
      ok: false,
      provider: config.provider,
      endpointUrl: config.endpointUrl,
      availableModels: [],
      activeModel: config.modelName,
      latencyMs: Date.now() - started,
      message:
        err instanceof Error
          ? `Falha de ligação ao servidor local (${err.message}). Nenhum dado foi enviado para serviços externos.`
          : 'Servidor local indisponível. Nenhum dado foi enviado para serviços externos.',
      checkedAtIso,
    };
  }
}

export interface LocalLlmCompletionResult {
  usedRemoteLocalServer: boolean;
  text: string;
  modelLabel: string;
  unavailableReason?: string;
}

/**
 * Invokes a configured local Ollama or llama.cpp server via our private proxy.
 * STRICT PRIVACY GUARANTEE:
 * - Never falls back silently to Gemini, OpenAI, or any external cloud API.
 * - If the local LLM daemon is unreachable, explicitly returns unavailableReason so the caller
 *   informs the user transparently.
 */
export async function invokeConfiguredLocalLlm(params: {
  config: LocalAiConfig;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}): Promise<LocalLlmCompletionResult> {
  const { config, systemPrompt, userPrompt, maxTokens = 2400 } = params;

  if (config.provider === 'lexina_native') {
    return {
      usedRemoteLocalServer: false,
      text: '',
      modelLabel: 'Lexxina Cognitiva Local (100% Privada)',
    };
  }

  try {
    const authHeader = await getOptionalAuthHeader();
    const resp = await fetch('/api/local-ai/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
      },
      body: JSON.stringify({
        provider: config.provider,
        endpointUrl: config.endpointUrl,
        modelName: config.modelName,
        systemPrompt,
        userPrompt,
        temperature: config.temperature,
        maxTokens,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.text) {
      return {
        usedRemoteLocalServer: false,
        text: '',
        modelLabel: `${config.provider}:${config.modelName} (Indisponível)`,
        unavailableReason:
          data?.error ||
          `O modelo local "${config.modelName}" (${config.provider}) em ${config.endpointUrl} não respondeu. Por segurança e privacidade, nenhum documento foi enviado para APIs externas (Gemini/OpenAI).`,
      };
    }

    return {
      usedRemoteLocalServer: true,
      text: String(data.text).trim(),
      modelLabel: `${config.provider === 'ollama' ? 'Ollama Local' : 'llama.cpp Local'} · ${data.model || config.modelName}`,
    };
  } catch {
    return {
      usedRemoteLocalServer: false,
      text: '',
      modelLabel: `${config.provider}:${config.modelName} (Indisponível)`,
      unavailableReason: `Não foi possível contactar o servidor local ${config.provider} (${config.endpointUrl}). Nenhum documento foi transmitido para serviços externos.`,
    };
  }
}

/**
 * Optional local Whisper ASR endpoint (never calls external cloud APIs).
 */
export async function transcribeWithLocalWhisper(params: {
  config: LocalAiConfig;
  audioBase64: string;
  mimeType: string;
  fileName?: string;
}): Promise<{ ok: boolean; transcript: string; error?: string }> {
  try {
    const authHeader = await getOptionalAuthHeader();
    const resp = await fetch('/api/local-ai/transcribe-whisper', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
      },
      body: JSON.stringify({
        whisperEndpointUrl: params.config.whisperEndpointUrl,
        whisperModel: params.config.whisperModel,
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        fileName: params.fileName || 'audio.webm',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.transcript) {
      return {
        ok: false,
        transcript: '',
        error:
          data?.error ||
          'Servidor local Whisper indisponível. Utilize o ditado local do navegador ou cole a transcrição sem enviar o áudio para APIs externas.',
      };
    }
    return { ok: true, transcript: String(data.transcript).trim() };
  } catch {
    return {
      ok: false,
      transcript: '',
      error:
        'Não foi possível contactar o servidor local Whisper. Nenhum áudio foi enviado para APIs externas.',
    };
  }
}
