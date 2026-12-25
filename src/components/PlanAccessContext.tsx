import React, { createContext, useContext } from 'react';
import { PLAN_AI_ENGINE_IDS, type PlanAiEngineId } from '../types';

export interface PlanAccessContextValue {
  allowedAiEngines: PlanAiEngineId[];
  allowLexinaChatbot: boolean;
  onOpenUpgradePlan?: () => void;
}

const DEFAULT_PLAN_ACCESS: PlanAccessContextValue = {
  allowedAiEngines: [...PLAN_AI_ENGINE_IDS],
  allowLexinaChatbot: true,
};

export const PlanAccessContext = createContext<PlanAccessContextValue>(DEFAULT_PLAN_ACCESS);

export function usePlanAccess(): PlanAccessContextValue {
  return useContext(PlanAccessContext);
}

export function isAiEngineAllowed(
  engineId: PlanAiEngineId,
  allowedAiEngines: PlanAiEngineId[]
): boolean {
  return allowedAiEngines.includes(engineId);
}
