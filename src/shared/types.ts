export type PlatformId = 'PHDJS' | 'PHBSD' | 'PHZJX';

export type RequirementSourceType = 'docx' | 'xlsx' | 'text' | 'unknown';

export type OptionBucket =
  | 'dailyDataOptions'
  | 'monthlyDataOptions'
  | 'yearlyDataOptions'
  | 'realTimeDataOptions'
  | 'privateDailyDataOptions'
  | 'privateMonthlyDataOptions'
  | 'privateGenerationDailyDataOptions'
  | 'privateConsumptionDailyDataOptions';

export interface PlatformProfile {
  id: PlatformId;
  name: string;
  provinceDir: string;
  summary: string;
  menuDiscovery: string[];
  implementationPattern: string[];
  validationChecklist: string[];
  spiderIndexPath: string;
  optionIndexPath: string;
}

export interface RequirementExtraction {
  sourceType: RequirementSourceType;
  rawText: string;
  summaryLines: string[];
  tables: string[][];
  featureName?: string;
  menuPath?: string;
  outputFields: string[];
  requestMethod?: string;
  requestUrl?: string;
  responseFieldHints: string[];
  recommendedBucket: OptionBucket;
  dateRangeHint: string;
  platformHints: PlatformId[];
  warnings: string[];
}

export interface GenerationInput {
  docPath: string;
  platformId: PlatformId;
  featureName: string;
  menuPath: string;
  requirementText: string;
  outputFields: string[];
  requestMethod?: string;
  requestUrl?: string;
  responseFieldHints: string[];
  targetBucket: OptionBucket;
  dateRangeHint: string;
}

export interface GeneratedArtifact {
  kind: 'spider' | 'spiderIndex' | 'optionIndex';
  path: string;
  content: string;
  description: string;
}

export interface GenerationRegistration {
  exportName: string;
  displayName: string;
  optionBucket: OptionBucket;
  dateRangeHint: string;
  spiderImportPath: string;
}

export interface GenerationResult {
  profile: PlatformProfile;
  analysis: {
    assumptions: string[];
    extractedHints: string[];
    warnings: string[];
  };
  extraction: RequirementExtraction;
  registration: GenerationRegistration;
  artifacts: GeneratedArtifact[];
  nextSteps: string[];
}

export interface ImportResult {
  filePath: string;
  extraction: RequirementExtraction;
  suggestedInput: Partial<GenerationInput>;
}

export interface AppContext {
  frontendMonkeyRoot: string | null;
  candidateRoots: string[];
}

export interface FileDiff {
  path: string;
  relativePath: string;
  kind: 'create' | 'update';
  before: string;
  after: string;
  diff: string;
}

export interface WritePlanPreview {
  frontendMonkeyRoot: string | null;
  canWrite: boolean;
  warnings: string[];
  diffs: FileDiff[];
}

export interface WritePlanApplyResult {
  frontendMonkeyRoot: string;
  writtenFiles: string[];
}
