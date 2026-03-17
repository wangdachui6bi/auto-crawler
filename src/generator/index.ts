import { getPlatformProfile } from './platforms/profiles.js';
import {
  buildOptionIndexSnippet,
  buildSupportArtifacts,
  buildSpiderArtifact,
  buildSpiderIndexSnippet,
  getExportName,
} from './templates/spiderTemplate.js';
import type { GenerationInput, GenerationResult, RequirementExtraction } from '../shared/types.js';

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

export function generateCrawlerDraft(input: GenerationInput, extraction: RequirementExtraction): GenerationResult {
  const profile = getPlatformProfile(input.platformId);
  const namingHints = [input.requestUrl ?? '', ...input.responseFieldHints];
  const artifacts = [
    buildSpiderArtifact(input, profile),
    ...buildSupportArtifacts(input, profile),
    buildSpiderIndexSnippet(input, profile),
    buildOptionIndexSnippet(input, profile),
  ];

  return {
    profile,
    extraction,
    analysis: {
      assumptions: [
        '已根据导入文档自动推断功能名称、菜单路径、字段和目标菜单数组，写入前仍建议查看 diff。',
        '模板优先贴近现有 spiderFunc 风格，但真实接口参数、字段映射仍需要按线上返回值核实。',
        '省份 index.ts 会按目标 bucket 自动插入注册项，若文档分类判断错误，可在界面改 bucket 后重新生成。',
      ],
      extractedHints: extractHints(extraction, input),
      warnings: extraction.warnings,
    },
    registration: {
      exportName: getExportName(input.featureName, namingHints, input.generatorPreset),
      displayName: input.featureName,
      optionBucket: input.targetBucket,
      dateRangeHint: input.dateRangeHint,
      spiderImportPath: buildSpiderImportPath(input.featureName, namingHints, input.generatorPreset),
    },
    artifacts,
    nextSteps: [
      '在 diff 里重点确认 spiderFunc/index.ts 的 import/export 插入位置。',
      '核对省份 index.ts 里自动落到的 bucket 是否符合业务频率。',
      '拿一份真实响应补齐 FIELD_MAPPING 和请求参数后，再去 frontend_monkey 做联调验证。',
    ],
  };
}
