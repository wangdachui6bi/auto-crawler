/// <reference types="vite/client" />

import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  WritePlanApplyResult,
  WritePlanPreview,
} from '@shared/types';

declare global {
  interface Window {
    crawlerStudio: {
      getContext(): Promise<AppContext>;
      pickRequirementFile(): Promise<string | null>;
      importRequirement(filePath: string): Promise<ImportResult>;
      generateDraft(payload: GenerationInput): Promise<GenerationResult>;
      previewWritePlan(payload: GenerationInput): Promise<WritePlanPreview>;
      applyWritePlan(payload: GenerationInput): Promise<WritePlanApplyResult>;
    };
  }
}

export {};
