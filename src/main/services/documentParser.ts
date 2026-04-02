import fs from 'node:fs/promises';
import path from 'node:path';
import yauzl from 'yauzl';
import type {
  ImportResult,
  OptionBucket,
  PlatformId,
  RequirementExtraction,
  RequirementSourceType,
  RequirementTask,
} from '../../shared/types.js';

const FIELD_KEYWORDS = ['输出字段', '展示字段', '返回字段', '字段列表', '表头', '字段名称'];
const FEATURE_KEYWORDS = ['需求名称', '功能名称', '功能点', '需求标题', '名称'];
const MENU_KEYWORDS = ['菜单路径', '菜单层级', '菜单位置', '路径'];

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.trim();
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function splitCandidateValues(value: string): string[] {
  return value
    .split(/[、,，;；|/>\n]/)
    .map((item) => normalizeWhitespace(item))
    .filter((item) => item.length > 0 && item.length < 80);
}

function scoreFeatureCandidate(line: string): number {
  let score = 0;
  if (/需求|结果|信息|计划|容量|负荷|结算|价格|约束/.test(line)) {
    score += 2;
  }
  if (line.length >= 4 && line.length <= 36) {
    score += 2;
  }
  if (/[A-Za-z]/.test(line)) {
    score -= 1;
  }
  if (/菜单|字段|接口|请求|说明|序号/.test(line)) {
    score -= 2;
  }
  return score;
}

function inferBucket(rawText: string, menuPath?: string): OptionBucket {
  const source = `${rawText}\n${menuPath ?? ''}`;
  if (/私有|我的|结算单/.test(source)) {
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
  if (/年|年度|全年/.test(source)) {
    return 'yearlyDataOptions';
  }
  if (/月|月度/.test(source)) {
    return 'monthlyDataOptions';
  }
  return 'dailyDataOptions';
}

function inferDateRangeHint(bucket: OptionBucket): string {
  switch (bucket) {
    case 'realTimeDataOptions':
      return '[-1, 0]';
    case 'monthlyDataOptions':
    case 'privateMonthlyDataOptions':
      return '[-2, 1]';
    case 'yearlyDataOptions':
      return '[-1, 0]';
    default:
      return '[-7, 1]';
  }
}

function inferPlatformHints(_rawText: string): PlatformId[] {
  return [];
}

function normalizeTaskTitle(title: string): string {
  return normalizeWhitespace(title.replace(/^\d+\.\s*/, ''));
}

function toTaskId(title: string): string {
  return normalizeTaskTitle(title)
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function detectPhzjxPreset(title: string): RequirementTask['generatorPreset'] {
  if (title.includes('省内现货模拟月度结算_用电侧')) {
    return 'phzjx_monthly_in_province_spot_simulated_settlement_electricity_side';
  }
  if (title.includes('24时段结算明细')) {
    return 'phzjx_daily_in_province_spot_simulated_settlement_24_period_detail_electricity_side';
  }
  if (title.includes('现货日结算汇总')) {
    return 'phzjx_daily_in_province_spot_simulated_settlement_summary_electricity_side';
  }
  return 'generic';
}

function detectLegacySessionPreset(
  title: string,
  menuPath: string,
  frequencyText: string | undefined,
  dimensionText: string | undefined,
  outputFields: string[],
): RequirementTask['generatorPreset'] {
  const source = [title, menuPath, frequencyText ?? '', dimensionText ?? '', outputFields.join('、')].join('\n');

  const looksLikeDisclosure =
    /披露中心|信息披露|综合查询/.test(source) || /^综合查询\s*\/|^电网运行\s*\//.test(menuPath);
  const looksLikeChart =
    /曲线|潮流|负荷|出力|预测|趋势|96点|24点|时刻/.test(source) &&
    outputFields.length > 0 &&
    outputFields.length <= 4;

  if (looksLikeDisclosure && looksLikeChart) {
    return 'sessionid_info_disclosure_chart';
  }

  if (looksLikeDisclosure && outputFields.length >= 2) {
    return 'sessionid_info_disclosure_table';
  }

  const looksLikeOldFrTable =
    outputFields.length >= 3 &&
    /时刻|节点|机组|电厂|电价|电力|潮流|负荷|联络线|断面|名称/.test(source);
  if (looksLikeOldFrTable) {
    return 'sessionid_homepage_fr_table';
  }

  return 'generic';
}

function inferTaskBucket(title: string, frequencyText?: string): OptionBucket {
  const source = `${title}\n${frequencyText ?? ''}`;
  if (/月|月度/.test(source)) {
    return 'monthlyDataOptions';
  }
  return 'dailyDataOptions';
}

function inferTaskDateRange(title: string): string {
  if (/月|月度/.test(title)) {
    return '[-2, 1]';
  }
  return '[-7, 1]';
}

function inferTemplateKind(contentText?: string, outputFields: string[] = []): RequirementTask['templateKind'] {
  if (contentText?.includes('文件')) {
    return 'file';
  }
  if (outputFields.length === 1 && outputFields[0] === '文件') {
    return 'file';
  }
  return 'csv';
}

function inferTaskRequestUrl(title: string): string | undefined {
  const preset = detectPhzjxPreset(title);
  if (preset === 'phzjx_monthly_in_province_spot_simulated_settlement_electricity_side') {
    return '/px-jx-settlement-out//SpotSbsMonth/loadYdc';
  }
  if (preset === 'phzjx_daily_in_province_spot_simulated_settlement_summary_electricity_side') {
    return '/px-jx-settlement-out//SpotYdcSbsDay/loadSbsDay';
  }
  if (preset === 'phzjx_daily_in_province_spot_simulated_settlement_24_period_detail_electricity_side') {
    return '/px-jx-settlement-out//SpotYdcSbsDay/loadSbs24Seg';
  }
  return undefined;
}

function buildTaskMenuPath(title: string): string {
  const normalized = normalizeTaskTitle(title);
  return normalized
    .split('-')
    .map((item) => normalizeWhitespace(item))
    .filter(Boolean)
    .join(' / ');
}

function getLastMenuLeaf(title: string): string {
  const normalized = normalizeTaskTitle(title);
  const parts = normalized
    .split('-')
    .map((item) => normalizeWhitespace(item))
    .filter(Boolean);
  return parts[parts.length - 1] ?? normalized;
}

function parseTaskSections(rawText: string): RequirementTask[] {
  const lines = rawText
    .split('\n')
    .map((line) => normalizeWhitespace(line))
    .filter(Boolean);

  const taskBlocks: Array<{ title: string; lines: string[] }> = [];
  let currentTask: { title: string; lines: string[] } | null = null;

  for (const line of lines) {
    if (/^\d+\.\s+/.test(line)) {
      if (currentTask) {
        taskBlocks.push(currentTask);
      }
      currentTask = {
        title: normalizeTaskTitle(line),
        lines: [],
      };
      continue;
    }
    if (currentTask) {
      currentTask.lines.push(line);
    }
  }
  if (currentTask) {
    taskBlocks.push(currentTask);
  }

  return taskBlocks.map((taskBlock) => {
    const dataLine = taskBlock.lines.find((line) => line.startsWith('数据项：'));
    const rawOutputFields = dataLine ? splitCandidateValues(dataLine.replace(/^数据项：/, '')) : [];
    const notes = taskBlock.lines.filter((line) => /合计|全市场合计|去除|接入/.test(line));
    const frequencyText = taskBlock.lines.find((line) => line.startsWith('频率：'))?.replace(/^频率：/, '');
    const businessMeaning = taskBlock.lines.find((line) => line.startsWith('业务含义：'))?.replace(/^业务含义：/, '');
    const dimensionText = taskBlock.lines.find((line) => line.startsWith('维度：'))?.replace(/^维度：/, '');
    const contentText = taskBlock.lines.find((line) => line.startsWith('内容：'))?.replace(/^内容：/, '');
    const templateKind = inferTemplateKind(contentText, rawOutputFields);
    const outputFields = templateKind === 'file' ? [] : rawOutputFields;
    const menuPath = buildTaskMenuPath(taskBlock.title);
    const phzjxPreset = detectPhzjxPreset(taskBlock.title);
    const generatorPreset =
      phzjxPreset !== 'generic'
        ? phzjxPreset
        : detectLegacySessionPreset(taskBlock.title, menuPath, frequencyText, dimensionText, outputFields);
    const recommendedBucket = inferTaskBucket(taskBlock.title, frequencyText);

    return {
      id: toTaskId(taskBlock.title),
      title: taskBlock.title,
      menuPath,
      featureName: getLastMenuLeaf(taskBlock.title),
      businessMeaning,
      frequencyText,
      dimensionText,
      contentText,
      outputFields,
      notes,
      recommendedPlatformId: undefined,
      recommendedBucket,
      dateRangeHint: inferTaskDateRange(taskBlock.title),
      requestMethod: inferTaskRequestUrl(taskBlock.title) ? 'POST' : undefined,
      requestUrl: inferTaskRequestUrl(taskBlock.title),
      responseFieldHints: [],
      generatorPreset,
      templateKind,
    };
  });
}

function extractFirstByKeywords(lines: string[], keywords: string[]): string | undefined {
  for (const keyword of keywords) {
    const exact = lines.find((line) => new RegExp(`${keyword}\\s*[:：]`).test(line));
    if (exact) {
      return normalizeWhitespace(exact.replace(new RegExp(`.*${keyword}\\s*[:：]\\s*`), ''));
    }
  }
  return undefined;
}

function guessFeatureName(lines: string[], menuPath?: string): string | undefined {
  const direct = extractFirstByKeywords(lines, FEATURE_KEYWORDS);
  if (direct) {
    return direct;
  }

  const menuLeaf = menuPath
    ?.split(/[/>＞-]/)
    .map((item) => normalizeWhitespace(item))
    .filter(Boolean)
    .pop();
  if (menuLeaf) {
    return menuLeaf;
  }

  const candidate = [...lines]
    .map((line) => ({ line, score: scoreFeatureCandidate(line) }))
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score)[0];
  return candidate?.line;
}

function guessMenuPath(lines: string[]): string | undefined {
  const direct = extractFirstByKeywords(lines, MENU_KEYWORDS);
  if (direct) {
    return direct.replace(/\s*[>＞/]+\s*/g, ' / ');
  }

  const inlineCandidate = lines.find((line) => {
    const separators = line.match(/[>＞/]/g)?.length ?? 0;
    return separators >= 2 && line.length <= 120;
  });
  if (inlineCandidate) {
    return inlineCandidate.replace(/\s*[>＞/]+\s*/g, ' / ');
  }
  return undefined;
}

function extractFieldsFromText(lines: string[], tables: string[][]): string[] {
  const fromKeywords = lines.flatMap((line) => {
    if (!FIELD_KEYWORDS.some((keyword) => line.includes(keyword))) {
      return [];
    }
    const cleaned = line.replace(/^.*[:：]\s*/, '');
    return splitCandidateValues(cleaned);
  });

  const fromTables = tables.flatMap((row) => {
    const [first, second] = row;
    if (!first) {
      return [];
    }
    if (/字段|表头|列名/.test(first) && second) {
      return splitCandidateValues(second);
    }
    if (row.length >= 3 && /字段|列名/.test(row[0])) {
      return splitCandidateValues(row.slice(1).join(' / '));
    }
    return [];
  });

  const genericHeader = tables
    .filter((row) => row.length >= 2 && row.length <= 12)
    .find((row) => row.some((cell) => /日期|时刻|电量|电价|容量|负荷|约束|名称/.test(cell)));

  return uniqueStrings([...fromKeywords, ...fromTables, ...(genericHeader ?? [])]).slice(0, 12);
}

function extractResponseFieldHints(rawText: string): string[] {
  const matches = rawText.match(/\b[a-zA-Z_][a-zA-Z0-9_]{2,}\b/g) ?? [];
  return uniqueStrings(matches.filter((item) => !/^(GET|POST|PUT|DELETE|HTTP|xlsx|docx)$/i.test(item))).slice(0, 12);
}

function extractRequest(rawText: string): { method?: string; url?: string } {
  const method = rawText.match(/\b(GET|POST|PUT|DELETE)\b/i)?.[1]?.toUpperCase();
  const url = rawText.match(/\/[A-Za-z0-9_./-]+/)?.[0];
  return { method, url };
}

function buildExtraction(rawText: string, tables: string[][], sourceType: RequirementSourceType): RequirementExtraction {
  const lines = uniqueStrings(
    rawText
      .split('\n')
      .map((line) => normalizeWhitespace(line))
      .filter(Boolean),
  );
  const menuPath = guessMenuPath(lines);
  const featureName = guessFeatureName(lines, menuPath);
  const outputFields = extractFieldsFromText(lines, tables);
  const request = extractRequest(rawText);
  const recommendedBucket = inferBucket(rawText, menuPath);
  const tasks = parseTaskSections(rawText);
  const warnings: string[] = [];

  if (!featureName) {
    warnings.push('未能稳定识别功能名称，建议导入后人工确认。');
  }
  if (!menuPath) {
    warnings.push('未能稳定识别菜单路径，建议补充路径后再生成。');
  }
  if (outputFields.length === 0) {
    warnings.push('未提取到明确输出字段，将使用默认字段占位。');
  }

  return {
    sourceType,
    rawText,
    summaryLines: lines.slice(0, 8),
    tables,
    featureName,
    menuPath,
    outputFields,
    requestMethod: request.method,
    requestUrl: request.url,
    responseFieldHints: extractResponseFieldHints(rawText),
    recommendedBucket,
    dateRangeHint: inferDateRangeHint(recommendedBucket),
    platformHints: inferPlatformHints(rawText),
    warnings,
    tasks,
  };
}

function openZip(filePath: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(filePath, { lazyEntries: true }, (error, zipFile) => {
      if (error || !zipFile) {
        reject(error ?? new Error(`无法打开压缩包: ${filePath}`));
        return;
      }
      resolve(zipFile);
    });
  });
}

function readZipTextEntries(filePath: string, patterns: RegExp[]): Promise<Map<string, string>> {
  return new Promise(async (resolve, reject) => {
    const result = new Map<string, string>();
    const zipFile = await openZip(filePath).catch(reject);
    if (!zipFile) {
      return;
    }

    zipFile.readEntry();
    zipFile.on('entry', (entry) => {
      if (!patterns.some((pattern) => pattern.test(entry.fileName))) {
        zipFile.readEntry();
        return;
      }

      zipFile.openReadStream(entry, (error, stream) => {
        if (error || !stream) {
          reject(error ?? new Error(`无法读取压缩项: ${entry.fileName}`));
          return;
        }

        const chunks: Buffer[] = [];
        stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        stream.on('end', () => {
          result.set(entry.fileName, Buffer.concat(chunks).toString('utf8'));
          zipFile.readEntry();
        });
        stream.on('error', reject);
      });
    });

    zipFile.once('end', () => resolve(result));
    zipFile.once('error', reject);
  });
}

function parseDocxDocumentXml(documentXml: string): { rawText: string; tables: string[][] } {
  const paragraphText = decodeXmlEntities(
    documentXml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/w:tr>/g, '\n')
      .replace(/<\/w:tc>/g, '\t')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  );

  const tables = paragraphText
    .split('\n')
    .map((line) => line.split('\t').map((cell) => normalizeWhitespace(cell)).filter(Boolean))
    .filter((row) => row.length > 1);

  return {
    rawText: paragraphText,
    tables,
  };
}

function columnToIndex(column: string): number {
  return column.split('').reduce((sum, char) => sum * 26 + char.charCodeAt(0) - 64, 0) - 1;
}

function parseSharedStrings(xml?: string): string[] {
  if (!xml) {
    return [];
  }
  const items = [...xml.matchAll(/<si[^>]*>([\s\S]*?)<\/si>/g)];
  return items.map((match) =>
    decodeXmlEntities(
      (match[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? [])
        .map((item) => item.replace(/<[^>]+>/g, ''))
        .join(''),
    ),
  );
}

function parseWorksheet(xml: string, sharedStrings: string[]): string[][] {
  const rows = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)];
  return rows.map((rowMatch) => {
    const rowCells: string[] = [];
    const cells = [...rowMatch[1].matchAll(/<c[^>]*r="([A-Z]+)\d+"[^>]*?(?:t="([^"]+)")?[^>]*>([\s\S]*?)<\/c>/g)];

    cells.forEach((cellMatch) => {
      const cellIndex = columnToIndex(cellMatch[1]);
      const cellType = cellMatch[2];
      const cellXml = cellMatch[3];
      const rawValue =
        cellType === 'inlineStr'
          ? cellXml.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1]
          : cellXml.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1];
      let value = rawValue ? decodeXmlEntities(rawValue) : '';
      if (cellType === 's' && rawValue) {
        value = sharedStrings[Number(rawValue)] ?? '';
      }
      rowCells[cellIndex] = normalizeWhitespace(value);
    });

    return rowCells.filter((cell) => cell !== undefined).filter(Boolean);
  });
}

async function parseDocx(filePath: string): Promise<RequirementExtraction> {
  const entries = await readZipTextEntries(filePath, [/word\/document\.xml$/]);
  const xml = entries.get('word/document.xml');
  if (!xml) {
    throw new Error('未在 docx 中找到 word/document.xml');
  }
  const parsed = parseDocxDocumentXml(xml);
  return buildExtraction(parsed.rawText, parsed.tables, 'docx');
}

async function parseXlsx(filePath: string): Promise<RequirementExtraction> {
  const entries = await readZipTextEntries(filePath, [/xl\/sharedStrings\.xml$/, /xl\/worksheets\/sheet\d+\.xml$/]);
  const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml'));
  const sheetTables = [...entries.entries()]
    .filter(([entryName]) => /xl\/worksheets\/sheet\d+\.xml$/.test(entryName))
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([, content]) => parseWorksheet(content, sharedStrings));
  const rawText = sheetTables.map((row) => row.join('\t')).join('\n');
  return buildExtraction(rawText, sheetTables, 'xlsx');
}

export async function importRequirementDocument(filePath: string): Promise<ImportResult> {
  const extension = path.extname(filePath).toLowerCase();
  let extraction: RequirementExtraction;

  if (extension === '.docx') {
    extraction = await parseDocx(filePath);
  } else if (extension === '.xlsx') {
    extraction = await parseXlsx(filePath);
  } else {
    const rawText = await fs.readFile(filePath, 'utf8');
    extraction = buildExtraction(rawText, [], extension === '.txt' ? 'text' : 'unknown');
  }

  return {
    filePath,
    extraction,
    suggestedInput: {
      docPath: filePath,
      templateKind: extraction.tasks[0]?.templateKind ?? 'csv',
      selectedTaskId: extraction.tasks[0]?.id,
      featureName: extraction.tasks[0]?.featureName ?? extraction.featureName ?? '',
      menuPath: extraction.tasks[0]?.menuPath ?? extraction.menuPath ?? '',
      businessMeaning: extraction.tasks[0]?.businessMeaning,
      frequencyText: extraction.tasks[0]?.frequencyText,
      dimensionText: extraction.tasks[0]?.dimensionText,
      requirementText: extraction.rawText,
      outputFields: extraction.tasks[0]?.outputFields ?? extraction.outputFields,
      requestMethod: extraction.tasks[0]?.requestMethod ?? extraction.requestMethod,
      requestUrl: extraction.tasks[0]?.requestUrl ?? extraction.requestUrl,
      responseFieldHints: extraction.tasks[0]?.responseFieldHints ?? extraction.responseFieldHints,
      targetBucket: extraction.tasks[0]?.recommendedBucket ?? extraction.recommendedBucket,
      dateRangeHint: extraction.tasks[0]?.dateRangeHint ?? extraction.dateRangeHint,
      notes: extraction.tasks[0]?.notes ?? [],
      generatorPreset: extraction.tasks[0]?.generatorPreset ?? 'generic',
    },
  };
}
