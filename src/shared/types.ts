export type PlatformId = string;

export type RequirementSourceType = 'docx' | 'xlsx' | 'text' | 'unknown';
export type GeneratorPresetId =
  | 'generic'
  | 'sessionid_info_disclosure_chart'
  | 'sessionid_info_disclosure_table'
  | 'sessionid_homepage_fr_table'
  | 'phzjx_monthly_in_province_spot_simulated_settlement_electricity_side'
  | 'phzjx_daily_in_province_spot_simulated_settlement_summary_electricity_side'
  | 'phzjx_daily_in_province_spot_simulated_settlement_24_period_detail_electricity_side';
export type TemplateKind = 'csv' | 'file';

export type OptionBucket =
  | 'dailyDataOptions'
  | 'monthlyDataOptions'
  | 'quarterlyDataOptions'
  | 'yearlyDataOptions'
  | 'realTimeDataOptions'
  | 'privateDailyDataOptions'
  | 'privateMonthlyDataOptions'
  | 'privateYearlyDataOptions'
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
  tasks: RequirementTask[];
}

export interface RequirementTask {
  id: string;
  title: string;
  menuPath: string;
  featureName: string;
  templateKind: TemplateKind;
  businessMeaning?: string;
  frequencyText?: string;
  dimensionText?: string;
  contentText?: string;
  outputFields: string[];
  notes: string[];
  recommendedPlatformId?: PlatformId;
  recommendedBucket: OptionBucket;
  dateRangeHint: string;
  requestMethod?: string;
  requestUrl?: string;
  responseFieldHints: string[];
  generatorPreset: GeneratorPresetId;
}

export interface GenerationInput {
  docPath: string;
  platformId: PlatformId;
  selectedTaskId?: string;
  templateKind: TemplateKind;
  featureName: string;
  menuPath: string;
  businessMeaning?: string;
  frequencyText?: string;
  dimensionText?: string;
  requirementText: string;
  outputFields: string[];
  requestMethod?: string;
  requestUrl?: string;
  responseRowsPath?: string;
  responseFieldHints: string[];
  targetBucket: OptionBucket;
  dateRangeHint: string;
  notes: string[];
  generatorPreset: GeneratorPresetId;
  capturedRequestData?: Record<string, string>;
}

export interface GeneratedArtifact {
  kind: 'spider' | 'spiderIndex' | 'optionIndex' | 'support';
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
  input: GenerationInput;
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

export interface PlatformLoginInput {
  platformUrl: string;
  marketId: string;
  username: string;
  luminUser: string;
  luminPass: string;
  menuPath?: string;
  screenshotPath?: string;
  featureName?: string;
  outputFields?: string[];
}

export interface LuminDirectoryInput {
  luminUser: string;
  luminPass: string;
}

export interface LuminProxyAccount {
  account: string;
  accountName: string;
  accountType?: number;
  loginEnabled?: boolean;
  sourceMarketId?: string;
  proxyIp?: string;
  proxyPort?: string | number;
  proxyAccount?: string;
  proxyPwd?: string;
}

export interface LuminMarketDirectory {
  marketId: string;
  marketName: string;
  marketUrl: string;
  marketHost: string;
  accountProxyList: LuminProxyAccount[];
}

export interface LuminDirectoryResult {
  markets: LuminMarketDirectory[];
  fetchedAt: string;
}

export interface PlatformRequestTrace {
  url: string;
  method: string;
  status?: number;
  resourceType: string;
  startedAt: string;
  finishedAt?: string;
  failureText?: string;
  contentType?: string;
  responseBodySnippet?: string;
  responseFieldPaths: string[];
  matchedFields: string[];
  score: number;
}

export interface TableSnapshot {
  headers: string[];
  rows: string[][];
}

export interface PlatformLoginResult {
  success: boolean;
  tokenOk: boolean;
  dashboardOk: boolean;
  selectedAccount?: string;
  selectedAccountName?: string;
  finalUrl: string;
  screenshotPath?: string;
  logFilePath?: string;
  menuPath?: string;
  menuNavigation: string[];
  traces: PlatformRequestTrace[];
  suggestedTrace: PlatformRequestTrace | null;
  logs: string[];
  rawOutput: string;
  sessionExpired?: boolean;
  cookies?: unknown;
  tableSnapshot?: TableSnapshot;
  suggestedTraceDataRows?: Record<string, unknown>[];
  suggestedRequestBody?: string;
}

export interface PlatformLoginProgress {
  step: 'auth' | 'account' | 'platform' | 'menu' | 'analyze' | 'done' | 'error' | 'log';
  message: string;
  at: string;
}

export interface PlatformAnalyzeGenerateInput {
  login: PlatformLoginInput;
  generation: GenerationInput;
}

export interface PlatformAnalyzeGenerateResult {
  login: PlatformLoginResult;
  generation: GenerationResult;
}
