import { getPlatformProfile } from './platforms/profiles.js';
import {
  buildOptionIndexSnippet,
  buildSupportArtifacts,
  buildSpiderArtifact,
  buildSpiderIndexSnippet,
  getExportName,
} from './templates/spiderTemplate.js';
import type { GenerationInput, GenerationResult, OptionBucket, RequirementExtraction } from '../shared/types.js';

function extractHints(extraction: RequirementExtraction, input: GenerationInput): string[] {
  return [
    ...(extraction.summaryLines ?? []),
    ...input.outputFields.map((item) => `字段: ${item}`),
    ...(input.requestUrl ? [`接口: ${input.requestMethod ?? 'POST'} ${input.requestUrl}`] : []),
  ].slice(0, 10);
}

function buildSpiderImportPath(featureName: string, fallbacks: string[], preset: GenerationInput['generatorPreset']): string {
  const exportName = getExportName(featureName, fallbacks, preset);
  if (preset?.startsWith('phzjx_')) {
    return `./private/${exportName}`;
  }
  return `./${exportName}`;
}

function inferBucketFromInput(input: GenerationInput): OptionBucket {
  const source = [
    input.featureName,
    input.menuPath,
    input.businessMeaning,
    input.frequencyText,
    input.dimensionText,
    input.requestUrl,
    input.generatorPreset,
  ]
    .filter(Boolean)
    .join('\n');

  if (/私有|我的|结算|售电公司|用户侧|用电侧|发电侧/.test(source)) {
    if (/年|年度/.test(source)) {
      return 'privateYearlyDataOptions';
    }
    if (/月|月度/.test(source)) {
      return 'privateMonthlyDataOptions';
    }
    if (/发电侧/.test(source)) {
      return 'privateGenerationDailyDataOptions';
    }
    if (/用电侧|用户侧/.test(source)) {
      return 'privateConsumptionDailyDataOptions';
    }
    return 'privateDailyDataOptions';
  }
  if (/实时|日内/.test(source)) {
    return 'realTimeDataOptions';
  }
  if (/季|季度/.test(source)) {
    return 'quarterlyDataOptions';
  }
  if (/年|年度/.test(source)) {
    return 'yearlyDataOptions';
  }
  if (/月|月度/.test(source)) {
    return 'monthlyDataOptions';
  }
  return 'dailyDataOptions';
}

function defaultDateRangeForBucket(bucket: OptionBucket): string {
  switch (bucket) {
    case 'realTimeDataOptions':
      return '[-1, 0]';
    case 'monthlyDataOptions':
    case 'privateMonthlyDataOptions':
      return '[-2, 1]';
    case 'yearlyDataOptions':
    case 'privateYearlyDataOptions':
      return '[-1, 0]';
    default:
      return '[-7, 1]';
  }
}

function resolveDateRangeHint(input: GenerationInput, bucket: OptionBucket): string {
  if (!input.dateRangeHint?.trim()) {
    return defaultDateRangeForBucket(bucket);
  }
  if (input.targetBucket !== bucket) {
    return defaultDateRangeForBucket(bucket);
  }
  return input.dateRangeHint;
}

export function generateCrawlerDraft(input: GenerationInput, extraction: RequirementExtraction): GenerationResult {
  const resolvedBucket = inferBucketFromInput(input);
  const normalizedInput: GenerationInput = {
    ...input,
    targetBucket: resolvedBucket,
    dateRangeHint: resolveDateRangeHint(input, resolvedBucket),
  };
  const profile = getPlatformProfile(input.platformId);
  const namingHints = [normalizedInput.menuPath ?? '', normalizedInput.requestUrl ?? '', ...normalizedInput.responseFieldHints];
  const artifacts = [
    buildSpiderArtifact(normalizedInput, profile),
    ...buildSupportArtifacts(normalizedInput, profile),
    buildSpiderIndexSnippet(normalizedInput, profile),
    buildOptionIndexSnippet(normalizedInput, profile),
  ];

  return {
    input: normalizedInput,
    profile,
    extraction,
    analysis: {
      assumptions: [
        '已根据导入文档自动推断功能名称、菜单路径、字段和目标菜单数组，写入前仍建议查看 diff。',
        '模板优先贴近现有 spiderFunc 风格，但真实接口参数、字段映射仍需要按线上返回值核实。',
        '省份 index.ts 会按目标 bucket 自动插入注册项，若文档分类判断错误，可在界面改 bucket 后重新生成。',
      ],
      extractedHints: extractHints(extraction, normalizedInput),
      warnings: extraction.warnings,
    },
    registration: {
      exportName: getExportName(normalizedInput.featureName, namingHints, normalizedInput.generatorPreset),
      displayName: normalizedInput.featureName,
      optionBucket: normalizedInput.targetBucket,
      dateRangeHint: normalizedInput.dateRangeHint,
      spiderImportPath: buildSpiderImportPath(normalizedInput.featureName, namingHints, normalizedInput.generatorPreset),
    },
    artifacts,
    nextSteps: [
      '在 diff 里重点确认 spiderFunc/index.ts 的 import/export 插入位置。',
      '核对省份 index.ts 里自动落到的 bucket 是否符合业务频率。',
      '拿一份真实响应补齐 FIELD_MAPPING 和请求参数后，再去 frontend_monkey 做联调验证。',
    ],
  };
}
