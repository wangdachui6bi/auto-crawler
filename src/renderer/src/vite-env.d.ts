/// <reference types="vite/client" />

import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  PlatformAnalyzeGenerateInput,
  PlatformAnalyzeGenerateResult,
  PlatformLoginInput,
  PlatformLoginProgress,
  PlatformLoginResult,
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
      loginPlatform(payload: PlatformLoginInput): Promise<PlatformLoginResult>;
      analyzeAndGenerate(payload: PlatformAnalyzeGenerateInput): Promise<PlatformAnalyzeGenerateResult>;
      cancelPlatformLogin(): Promise<boolean>;
      onPlatformLoginProgress(callback: (progress: PlatformLoginProgress) => void): () => void;
    };
  }
}

export {};
