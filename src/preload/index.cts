const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');
import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  WritePlanApplyResult,
  WritePlanPreview,
} from '../shared/types';

contextBridge.exposeInMainWorld('crawlerStudio', {
  getContext(): Promise<AppContext> {
    return ipcRenderer.invoke('app:get-context');
  },
  pickRequirementFile(): Promise<string | null> {
    return ipcRenderer.invoke('dialog:pick-requirement');
  },
  importRequirement(filePath: string): Promise<ImportResult> {
    return ipcRenderer.invoke('requirement:import', filePath);
  },
  generateDraft(payload: GenerationInput): Promise<GenerationResult> {
    return ipcRenderer.invoke('generator:run', payload);
  },
  previewWritePlan(payload: GenerationInput): Promise<WritePlanPreview> {
    return ipcRenderer.invoke('write-plan:preview', payload);
  },
  applyWritePlan(payload: GenerationInput): Promise<WritePlanApplyResult> {
    return ipcRenderer.invoke('write-plan:apply', payload);
  },
});
