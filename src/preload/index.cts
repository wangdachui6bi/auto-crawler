const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');
import type {
  AppContext,
  GenerationInput,
  GenerationResult,
  ImportResult,
  LuminDirectoryInput,
  LuminDirectoryResult,
  PlatformAnalyzeGenerateInput,
  PlatformAnalyzeGenerateResult,
  PlatformLoginInput,
  PlatformLoginProgress,
  PlatformLoginResult,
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
  getLuminDirectory(payload: LuminDirectoryInput): Promise<LuminDirectoryResult> {
    return ipcRenderer.invoke('lumin:directory', payload);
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
  loginPlatform(payload: PlatformLoginInput): Promise<PlatformLoginResult> {
    return ipcRenderer.invoke('platform:login', payload);
  },
  analyzeAndGenerate(payload: PlatformAnalyzeGenerateInput): Promise<PlatformAnalyzeGenerateResult> {
    return ipcRenderer.invoke('platform:analyze-generate', payload);
  },
  cancelPlatformLogin(): Promise<boolean> {
    return ipcRenderer.invoke('platform:cancel');
  },
  onPlatformLoginProgress(callback: (progress: PlatformLoginProgress) => void): () => void {
    const listener = (_event: Electron.IpcRendererEvent, payload: PlatformLoginProgress) => callback(payload);
    ipcRenderer.on('platform:login-progress', listener);
    return () => ipcRenderer.removeListener('platform:login-progress', listener);
  },
});
