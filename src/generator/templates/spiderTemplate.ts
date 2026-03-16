import type { GenerationInput, PlatformProfile } from '@shared/types';

function escapeSingleQuotes(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function toCamelCase(tokens: string[]): string {
  return tokens
    .map((chunk, index) => {
      const lower = chunk.toLowerCase();
      if (index === 0) {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

function extractFallbackTokens(fallbacks: string[]): string[] {
  for (const fallback of fallbacks) {
    const urlSegment = fallback.split('/').filter(Boolean).pop();
    if (urlSegment && /[A-Za-z]/.test(urlSegment)) {
      const parts = urlSegment.split(/[^a-zA-Z0-9]+/).filter((chunk) => /[A-Za-z]/.test(chunk));
      if (parts.length > 0) {
        return parts;
      }
    }
  }

  const fieldHints = fallbacks
    .flatMap((item) => item.split(/[^a-zA-Z0-9]+/))
    .filter((chunk) => /[A-Za-z]/.test(chunk))
    .slice(0, 3);
  return fieldHints;
}

function toIdentifier(value: string, fallbacks: string[] = []): string {
  const cleaned = value
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((chunk) => /[A-Za-z0-9]/.test(chunk))
    .map((chunk) => chunk)
    .filter(Boolean);

  if (cleaned.length > 0) {
    return toCamelCase(cleaned);
  }

  const fallbackTokens = extractFallbackTokens(fallbacks);
  if (fallbackTokens.length > 0) {
    return toCamelCase(fallbackTokens);
  }

  return 'generatedFeature';
}

function toClassName(value: string, fallbacks: string[] = []): string {
  const identifier = toIdentifier(value, fallbacks);
  return identifier.charAt(0).toUpperCase() + identifier.slice(1);
}

function buildTitle(input: GenerationInput): string[] {
  const fields = input.outputFields.length > 0 ? input.outputFields : ['指标名称', '指标值'];
  return ['日期', ...fields.filter((item) => item !== '日期')];
}

function buildFieldMapping(title: string[], responseFieldHints: string[]): Array<[string, string]> {
  return title.map((label, index) => {
    if (label === '日期') {
      return [label, 'this.date'];
    }
    return [label, responseFieldHints[index - 1] ?? `TODO_${index}`];
  });
}

function renderMappingObject(mapping: Array<[string, string]>): string {
  return mapping
    .map(([label, value]) => `  '${escapeSingleQuotes(label)}': ${value === 'this.date' ? value : `'${escapeSingleQuotes(value)}'`},`)
    .join('\n');
}

function renderRowsSetter(title: string[]): string {
  return `  setData(rows: string[][]) {
    this.title.forEach((columnName, index) => {
      this.setColumnWithData(
        columnName,
        rows.map((row) => row[index] ?? '')
      );
    });
  }`;
}

function buildSharedBody(input: GenerationInput, profile: PlatformProfile): { functionName: string; className: string; content: string } {
  const namingHints = [input.requestUrl ?? '', ...input.responseFieldHints];
  const functionName = toIdentifier(input.featureName, namingHints);
  const className = toClassName(input.featureName, namingHints);
  const title = buildTitle(input);
  const titleCode = title.map((item) => `'${escapeSingleQuotes(item)}'`).join(', ');
  const aliasCode = title.map((item) => `['${escapeSingleQuotes(item)}']`).join(', ');
  const mappingCode = renderMappingObject(buildFieldMapping(title, input.responseFieldHints));
  const requestMethod = escapeSingleQuotes(input.requestMethod ?? 'POST');
  const requestUrl = escapeSingleQuotes(input.requestUrl ?? '/TODO/replace-with-real-api');
  const menuPath = escapeSingleQuotes(input.menuPath);
  const docPath = escapeSingleQuotes(input.docPath);
  const featureName = escapeSingleQuotes(input.featureName);

  if (profile.id === 'PHBSD') {
    return {
      functionName,
      className,
      content: `import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import { log_error, log_info } from '@/utils/common';
import { sdGmRequest } from '../utils/request';

const FIELD_MAPPING = {
${mappingCode}
};

class ${className} extends CsvTableBase {
  get title() {
    return [${titleCode}];
  }

  get alias() {
    return [${aliasCode}];
  }

  get exception() {
    return [];
  }

  get ignore() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;
  protected times: string[] = [];

  constructor(date: string, sendToStorage: boolean, csvName: string) {
    super(date, sendToStorage, csvName);
  }

  async getOriginData() {
    const response = await sdGmRequest({
      url: '${requestUrl}',
      method: '${requestMethod}',
      headers: {
        'X-Web-Path': '${menuPath || '/TODO/X-Web-Path'}',
      },
      data: {
        date: this.date,
      },
    });
    return response?.data?.data ?? [];
  }

  handleData(data: Record<string, any>[]) {
    return data.map((item) =>
      this.title.map((columnName) => {
        const fieldKey = FIELD_MAPPING[columnName as keyof typeof FIELD_MAPPING];
        return fieldKey === 'this.date' ? this.date : item[fieldKey] ?? '';
      })
    );
  }

${renderRowsSetter(title)}

  async work() {
    try {
      const data = await this.getOriginData();
      if (!data.length) {
        log_info('${featureName} 数据为空');
        this.setEmptyWithTitle();
        return;
      }
      const rows = this.handleData(data);
      this.rows = rows.length;
      this.init(false);
      this.setData(rows);
    } catch (error) {
      log_error('请求 ${featureName} 失败', error);
      this.setEmptyWithTitle();
    }
  }
}

export default function ${functionName}(selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${className}, '${featureName}');
}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
    };
  }

  if (profile.id === 'PHZJX') {
    return {
      functionName,
      className,
      content: `import { log_error, log_info } from '@/utils/common';
import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import request from '@/utils/request';

const FIELD_MAPPING = {
${mappingCode}
};

class ${className} extends CsvTableBase {
  get title() {
    return [${titleCode}];
  }

  get alias() {
    return [${aliasCode}];
  }

  get exception() {
    return [];
  }

  get ignore() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;
  protected times: string[] = [];

  constructor(date: string, sendToStorage: boolean, name: string) {
    super(date, sendToStorage, name);
  }

  async getOriginData() {
    const response = await request({
      url: '${requestUrl}',
      method: '${requestMethod}',
      headers: {
        currentRoute: '${menuPath || '/dashboard'}',
      },
      data: {
        sdate: this.date,
        edate: this.date,
        size: 9999,
        page: 1,
      },
    });
    return response?.data?.list ?? [];
  }

  handleData(data: Record<string, any>[]) {
    return data.map((item) =>
      this.title.map((columnName) => {
        const fieldKey = FIELD_MAPPING[columnName as keyof typeof FIELD_MAPPING];
        return fieldKey === 'this.date' ? this.date : item[fieldKey] ?? '';
      })
    );
  }

${renderRowsSetter(title)}

  async work() {
    try {
      const data = await this.getOriginData();
      if (!data.length) {
        log_info('${featureName} 数据为空');
        this.setEmptyWithTitle();
        return;
      }
      const rows = this.handleData(data);
      this.rows = rows.length;
      this.init(false);
      this.setData(rows);
    } catch (error) {
      log_error('请求 ${featureName} 失败', error);
      this.setEmptyWithTitle();
    }
  }
}

export default async function ${functionName}(selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${className}, '${featureName}');
}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
    };
  }

  return {
    functionName,
    className,
    content: `import CsvTableBase, { commonCrawlerFunc } from '@/utils/baseDanfo';
import { log_error, log_info } from '@/utils/common';
import { InfoNode } from '@/utils/base';

const FIELD_MAPPING = {
${mappingCode}
};

class ${className} extends CsvTableBase {
  get title() {
    return [${titleCode}];
  }

  get alias() {
    return [${aliasCode}];
  }

  get ignore() {
    return [];
  }

  get exception() {
    return [];
  }

  protected rows = 1;
  protected cols = this.title.length;
  protected times: string[] = [];

  constructor(date: string, sendToStorage: boolean, csvName: string) {
    super(date, sendToStorage, csvName);
  }

  async getOriginData() {
    const topLabel = '${escapeSingleQuotes(input.menuPath.split('/')[0]?.trim() || '市场运营')}';
    const label = '${escapeSingleQuotes(input.menuPath.split('/').pop()?.trim() || input.featureName)}';
    const menuGuid = await InfoNode.getMenuGuid(topLabel, label);
    if (!menuGuid) {
      log_error('获取菜单 guid 失败', topLabel, label);
      return [];
    }
    return (await InfoNode.queryMenuData(topLabel, label, menuGuid, this.date, 5)) ?? [];
  }

  handleData(data: Record<string, any>[]) {
    return data.map((item) =>
      this.title.map((columnName) => {
        const fieldKey = FIELD_MAPPING[columnName as keyof typeof FIELD_MAPPING];
        return fieldKey === 'this.date' ? this.date : item[fieldKey] ?? '';
      })
    );
  }

${renderRowsSetter(title)}

  async work() {
    try {
      const data = await this.getOriginData();
      if (!data.length) {
        log_info('${featureName} 数据为空');
        this.setEmptyWithTitle();
        return;
      }
      const rows = this.handleData(data);
      this.rows = rows.length;
      this.init(false);
      this.setData(rows);
    } catch (error) {
      log_error('请求 ${featureName} 失败', error);
      this.setEmptyWithTitle();
    }
  }
}

export default function ${functionName}(selectedRange: string[]) {
  return commonCrawlerFunc(selectedRange, ${className}, '${featureName}');
}
// 菜单路径: ${menuPath}
// 文档来源: ${docPath}
`,
  };
}

export function buildSpiderArtifact(input: GenerationInput, profile: PlatformProfile) {
  const { functionName, content } = buildSharedBody(input, profile);
  return {
    kind: 'spider' as const,
    path: `${profile.provinceDir}/spiderFunc/${functionName}.ts`,
    description: `建议新增 spiderFunc 文件到 ${profile.provinceDir}/spiderFunc`,
    content,
  };
}

export function buildSpiderIndexSnippet(input: GenerationInput, profile: PlatformProfile) {
  const functionName = toIdentifier(input.featureName, [input.requestUrl ?? '', ...input.responseFieldHints]);
  return {
    kind: 'spiderIndex' as const,
    path: profile.spiderIndexPath,
    description: '建议在 spiderFunc/index.ts 中增加 import 与导出项',
    content: `import ${functionName} from './${functionName}';\n\nexport default {\n  ${functionName},\n};\n`,
  };
}

export function buildOptionIndexSnippet(input: GenerationInput, profile: PlatformProfile) {
  const functionName = toIdentifier(input.featureName, [input.requestUrl ?? '', ...input.responseFieldHints]);
  return {
    kind: 'optionIndex' as const,
    path: profile.optionIndexPath,
    description: `建议在 ${input.targetBucket} 中增加菜单注册项`,
    content: `{\n  name: '${escapeSingleQuotes(input.featureName)}',\n  value: spiderFunc.${functionName},\n  dateRange: ${input.dateRangeHint},\n}\n`,
  };
}

export function getExportName(featureName: string, fallbacks: string[] = []): string {
  return toIdentifier(featureName, fallbacks);
}
