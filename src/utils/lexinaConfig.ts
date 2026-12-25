import type { AppLanguage } from '../types';
import type { LexinaAction, LexinaSource } from './lexinaContext';
import {
  runEnhancedHrLexinaNative,
  type HrNativeContextShape,
} from './lexinaNativeReasoning';

export type LexinaEngineMode = 'gemini' | 'app_native' | 'external';
export type GeminiTier = 'free' | 'paid';
export type ExternalAiProvider =
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'mistral'
  | 'groq'
  | 'xai'
  | 'openrouter'
  | 'perplexity'
  | 'custom';
export type LexinaResponseStyle = 'human' | 'legal' | 'executive';

export const DEFAULT_LEXINA_AVATAR_URL =
  '/src/assets/images/lexina_lawyer_silhouette_1797250536236.jpg';

export interface LexinaEngineConfig {
  enabled: boolean;
  mode: LexinaEngineMode;
  geminiTier: GeminiTier;
  externalProvider: ExternalAiProvider;
  externalModel: string;
  externalBaseUrl: string;
  allowWebSearch: boolean;
  allowAppDataAccess: boolean;
  responseStyle: LexinaResponseStyle;
}

export interface ProviderAvailability {
  gemini: boolean;
  openai: boolean;
  anthropic: boolean;
  deepseek: boolean;
  mistral: boolean;
  groq: boolean;
  xai: boolean;
  openrouter: boolean;
  perplexity: boolean;
  custom: boolean;
}

export interface ExternalProviderMeta {
  id: ExternalAiProvider;
  name: string;
  envVar: string;
  defaultModel: string;
  models: { id: string; label: string }[];
}

export const EXTERNAL_AI_PROVIDERS: ExternalProviderMeta[] = [
  {
    id: 'openai',
    name: 'ChatGPT (OpenAI)',
    envVar: 'OPENAI_API_KEY',
    defaultModel: 'gpt-4o-mini',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'o3-mini', label: 'OpenAI o3-mini' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    envVar: 'ANTHROPIC_API_KEY',
    defaultModel: 'claude-3-5-sonnet-latest',
    models: [
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku' },
      { id: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    envVar: 'DEEPSEEK_API_KEY',
    defaultModel: 'deepseek-chat',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (V3)' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1)' },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    envVar: 'MISTRAL_API_KEY',
    defaultModel: 'mistral-large-latest',
    models: [
      { id: 'mistral-small-latest', label: 'Mistral Small' },
      { id: 'mistral-large-latest', label: 'Mistral Large' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq (Llama / Mixtral Ultrarrápido)',
    envVar: 'GROQ_API_KEY',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
      { id: 'qwen-qwq-32b', label: 'Qwen QwQ 32B' },
    ],
  },
  {
    id: 'xai',
    name: 'Grok (xAI)',
    envVar: 'XAI_API_KEY',
    defaultModel: 'grok-2-latest',
    models: [
      { id: 'grok-2-latest', label: 'Grok 2' },
      { id: 'grok-beta', label: 'Grok Beta' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Multi-Modelos)',
    envVar: 'OPENROUTER_API_KEY',
    defaultModel: 'openai/gpt-4o-mini',
    models: [
      { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o mini' },
      { id: 'anthropic/claude-3.5-sonnet', label: 'Anthropic Claude 3.5 Sonnet' },
      { id: 'deepseek/deepseek-chat', label: 'DeepSeek V3' },
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Meta Llama 3.3 70B' },
    ],
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI (Sonar)',
    envVar: 'PERPLEXITY_API_KEY',
    defaultModel: 'sonar-pro',
    models: [
      { id: 'sonar-pro', label: 'Sonar Pro (Web Grounded)' },
      { id: 'sonar', label: 'Sonar Standard' },
    ],
  },
  {
    id: 'custom',
    name: 'Outro Servidor (OpenAI-Compatible)',
    envVar: 'CUSTOM_AI_API_KEY',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
      { id: 'qwen-2.5-72b-instruct', label: 'Qwen 2.5 72B' },
      { id: 'gpt-4o-mini', label: 'Compatível OpenAI' },
    ],
  },
];

const LEXINA_CONFIG_STORAGE_KEY = 'lexlabora_lexina_config_v1';

export const DEFAULT_LEXINA_CONFIG: LexinaEngineConfig = {
  enabled: true,
  mode: 'app_native',
  geminiTier: 'free',
  externalProvider: 'openai',
  externalModel: 'gpt-4o-mini',
  externalBaseUrl: '',
  allowWebSearch: true,
  allowAppDataAccess: true,
  responseStyle: 'human',
};

export function readLexinaConfig(): LexinaEngineConfig {
  if (typeof window === 'undefined') return DEFAULT_LEXINA_CONFIG;
  try {
    const raw = window.localStorage.getItem(LEXINA_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_LEXINA_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LexinaEngineConfig>;
    const validModes: LexinaEngineMode[] = ['gemini', 'app_native', 'external'];
    const validProviders: ExternalAiProvider[] = [
      'openai',
      'anthropic',
      'deepseek',
      'mistral',
      'groq',
      'xai',
      'openrouter',
      'perplexity',
      'custom',
    ];
    const validStyles: LexinaResponseStyle[] = ['human', 'legal', 'executive'];

    const provider =
      parsed.externalProvider && validProviders.includes(parsed.externalProvider)
        ? parsed.externalProvider
        : DEFAULT_LEXINA_CONFIG.externalProvider;
    const providerMeta =
      EXTERNAL_AI_PROVIDERS.find((p) => p.id === provider) || EXTERNAL_AI_PROVIDERS[0];

    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      mode: parsed.mode && validModes.includes(parsed.mode) ? parsed.mode : 'app_native',
      geminiTier: parsed.geminiTier === 'paid' ? 'paid' : 'free',
      externalProvider: provider,
      externalModel:
        typeof parsed.externalModel === 'string' && parsed.externalModel.trim()
          ? parsed.externalModel.trim()
          : providerMeta.defaultModel,
      externalBaseUrl:
        typeof parsed.externalBaseUrl === 'string' ? parsed.externalBaseUrl.trim() : '',
      allowWebSearch:
        typeof parsed.allowWebSearch === 'boolean' ? parsed.allowWebSearch : true,
      allowAppDataAccess:
        typeof parsed.allowAppDataAccess === 'boolean' ? parsed.allowAppDataAccess : true,
      responseStyle:
        parsed.responseStyle && validStyles.includes(parsed.responseStyle)
          ? parsed.responseStyle
          : 'human',
    };
  } catch {
    return DEFAULT_LEXINA_CONFIG;
  }
}

export function saveLexinaConfig(config: LexinaEngineConfig): void {
  try {
    window.localStorage.setItem(LEXINA_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

/**
 * Motor local da Lexxina da App ("Lexxina Offline").
 * Utiliza raciocínio cognitivo multi-etapa com histórico conversacional,
 * leitura integral de dados da organização e raciocínio jurídico LGT 12/23 sem APIs externas.
 */
export function runLexinaNativeResponse(params: {
  message: string;
  language: AppLanguage;
  appContext: HrNativeContextShape | null;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  webSnippets?: { title: string; snippet: string; uri: string }[];
}): { text: string; actions: LexinaAction[]; sources: LexinaSource[] } {
  return runEnhancedHrLexinaNative(params);
}
