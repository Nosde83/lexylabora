import { useEffect, useState } from 'react';

export type DocumentEngineMode = 'offline' | 'gemini_api';
export type OfflineDraftingStyle = 'formal_juridico' | 'executivo_direto';

export interface AutomationConfig {
  /** Primary document generation system. Default is 'offline' (independent of AI). */
  documentEngine: DocumentEngineMode;
  /** When using 'gemini_api', fall back to Offline engine automatically on quota/network errors. */
  autoFallbackToOffline: boolean;
  /** Automatically include Legislação Laboral Vigente legal articles and statutory deadline citations. */
  includeLgtCitations: boolean;
  /** Automatically append formal signature blocks (Employer, Instructor, Worker, Witnesses). */
  includeSignatureBlocks: boolean;
  /** Automatically append statutory compliance checklist/notes to generated pieces. */
  includeComplianceChecklist: boolean;
  /** Tone/density for offline deterministic document templates. */
  draftingStyle: OfflineDraftingStyle;
  /** Cross-check diplomas and articles loaded in the app «Legislação» library during offline generation. */
  enableOfflineLegislationLookup: boolean;
  /** When online, enrich Offline System documents with verified public contextual web references. */
  enableOfflineWebResearch: boolean;
  /** Enable local audio voice listening/interpretation and PDF/DOCX/XLSX/TXT reading in Offline System. */
  enableOfflineAudioAndDocParsing: boolean;
}

const STORAGE_KEY = 'lexlabora_automation_config_v1';

export const DEFAULT_AUTOMATION_CONFIG: AutomationConfig = {
  documentEngine: 'offline',
  autoFallbackToOffline: true,
  includeLgtCitations: true,
  includeSignatureBlocks: true,
  includeComplianceChecklist: true,
  draftingStyle: 'formal_juridico',
  enableOfflineLegislationLookup: true,
  enableOfflineWebResearch: true,
  enableOfflineAudioAndDocParsing: true,
};

type Listener = (config: AutomationConfig) => void;
const listeners = new Set<Listener>();

export function readAutomationConfig(): AutomationConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTOMATION_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AutomationConfig>;
    return {
      documentEngine:
        parsed.documentEngine === 'gemini_api' ? 'gemini_api' : 'offline',
      autoFallbackToOffline:
        typeof parsed.autoFallbackToOffline === 'boolean'
          ? parsed.autoFallbackToOffline
          : DEFAULT_AUTOMATION_CONFIG.autoFallbackToOffline,
      includeLgtCitations:
        typeof parsed.includeLgtCitations === 'boolean'
          ? parsed.includeLgtCitations
          : DEFAULT_AUTOMATION_CONFIG.includeLgtCitations,
      includeSignatureBlocks:
        typeof parsed.includeSignatureBlocks === 'boolean'
          ? parsed.includeSignatureBlocks
          : DEFAULT_AUTOMATION_CONFIG.includeSignatureBlocks,
      includeComplianceChecklist:
        typeof parsed.includeComplianceChecklist === 'boolean'
          ? parsed.includeComplianceChecklist
          : DEFAULT_AUTOMATION_CONFIG.includeComplianceChecklist,
      draftingStyle:
        parsed.draftingStyle === 'executivo_direto'
          ? 'executivo_direto'
          : 'formal_juridico',
      enableOfflineLegislationLookup:
        typeof parsed.enableOfflineLegislationLookup === 'boolean'
          ? parsed.enableOfflineLegislationLookup
          : DEFAULT_AUTOMATION_CONFIG.enableOfflineLegislationLookup,
      enableOfflineWebResearch:
        typeof parsed.enableOfflineWebResearch === 'boolean'
          ? parsed.enableOfflineWebResearch
          : DEFAULT_AUTOMATION_CONFIG.enableOfflineWebResearch,
      enableOfflineAudioAndDocParsing:
        typeof parsed.enableOfflineAudioAndDocParsing === 'boolean'
          ? parsed.enableOfflineAudioAndDocParsing
          : DEFAULT_AUTOMATION_CONFIG.enableOfflineAudioAndDocParsing,
    };
  } catch {
    return { ...DEFAULT_AUTOMATION_CONFIG };
  }
}

export function saveAutomationConfig(next: AutomationConfig): AutomationConfig {
  const sanitized: AutomationConfig = {
    documentEngine: next.documentEngine === 'gemini_api' ? 'gemini_api' : 'offline',
    autoFallbackToOffline: Boolean(next.autoFallbackToOffline),
    includeLgtCitations: Boolean(next.includeLgtCitations),
    includeSignatureBlocks: Boolean(next.includeSignatureBlocks),
    includeComplianceChecklist: Boolean(next.includeComplianceChecklist),
    draftingStyle:
      next.draftingStyle === 'executivo_direto' ? 'executivo_direto' : 'formal_juridico',
    enableOfflineLegislationLookup: Boolean(next.enableOfflineLegislationLookup),
    enableOfflineWebResearch: Boolean(next.enableOfflineWebResearch),
    enableOfflineAudioAndDocParsing: Boolean(next.enableOfflineAudioAndDocParsing),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
  listeners.forEach((fn) => fn(sanitized));
  return sanitized;
}

export function subscribeAutomationConfig(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAutomationConfig(): AutomationConfig {
  const [config, setConfig] = useState<AutomationConfig>(() => readAutomationConfig());
  useEffect(() => subscribeAutomationConfig(setConfig), []);
  return config;
}
