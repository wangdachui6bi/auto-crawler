import fs from 'node:fs/promises';
import path from 'node:path';
import type { AppContext, FileDiff, GenerationResult, OptionBucket, WritePlanApplyResult, WritePlanPreview } from '../../shared/types.js';

const FRONTEND_MONKEY_CANDIDATES = [
  path.resolve(process.cwd(), '../luminai-crawler-frontend/frontend_monkey'),
  path.resolve(process.cwd(), '../frontend_monkey'),
];

function splitLines(value: string): string[] {
  return value.split('\n');
}

function buildDiff(oldText: string, newText: string): string {
  if (oldText === newText) {
    return 'No changes';
  }

  const left = splitLines(oldText);
  const right = splitLines(newText);
  const rows = left.length;
  const cols = right.length;
  const dp = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));

  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      dp[i][j] = left[i] === right[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const chunks: string[] = ['@@'];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (left[i] === right[j]) {
      chunks.push(` ${left[i]}`);
      i += 1;
      j += 1;
      continue;
    }
    if (dp[i + 1][j] >= dp[i][j + 1]) {
      chunks.push(`-${left[i]}`);
      i += 1;
      continue;
    }
    chunks.push(`+${right[j]}`);
    j += 1;
  }
  while (i < rows) {
    chunks.push(`-${left[i]}`);
    i += 1;
  }
  while (j < cols) {
    chunks.push(`+${right[j]}`);
    j += 1;
  }

  return chunks.join('\n');
}

function normalizeImportPath(importPath: string): string {
  return importPath.replace(/\\/g, '/').replace(/\.ts$/, '');
}

function findMatchingBrace(content: string, objectStart: number): number {
  let depth = 0;
  for (let index = objectStart; index < content.length; index += 1) {
    const char = content[index];
    if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function shouldIncludeDateRange(bucket: OptionBucket): boolean {
  return [
    'dailyDataOptions',
    'realTimeDataOptions',
    'privateDailyDataOptions',
    'privateGenerationDailyDataOptions',
    'privateConsumptionDailyDataOptions',
  ].includes(bucket);
}

function insertSpiderIndex(content: string, importPath: string, exportName: string): string {
  let next = content;
  const importStatement = `import ${exportName} from '${normalizeImportPath(importPath)}';`;
  if (!next.includes(importStatement)) {
    const importMatches = [...next.matchAll(/^import\s.+;$/gm)];
    const lastImport = importMatches.at(-1);
    const insertAt = lastImport ? lastImport.index! + lastImport[0].length + 1 : 0;
    next = `${next.slice(0, insertAt)}${importStatement}\n${next.slice(insertAt)}`;
  }

  const exportBlockStart = next.indexOf('export default {');
  if (exportBlockStart < 0) {
    throw new Error('未找到 spiderFunc/index.ts 中的 export default 对象');
  }
  const objectStart = next.indexOf('{', exportBlockStart);
  const objectEnd = findMatchingBrace(next, objectStart);
  if (objectStart < 0 || objectEnd < 0) {
    throw new Error('无法解析 spiderFunc/index.ts 的 export default 对象');
  }

  const body = next.slice(objectStart + 1, objectEnd);
  const tail = next.slice(objectEnd + 1);
  const strayEntries = [
    ...[...tail.matchAll(/;\s*([A-Za-z_$][\w$]*)\s*,/g)].map((item) => item[1]),
    ...[...tail.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*,\s*$/gm)].map((item) => item[1]),
  ];
  const cleanedTail = tail
    .replace(/;\s*[A-Za-z_$][\w$]*\s*,/g, ';')
    .replace(/^\s*[A-Za-z_$][\w$]*,\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n');
  const existingEntries = new Set<string>([
    ...[...body.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*,\s*$/gm)].map((item) => item[1]),
    ...strayEntries,
  ]);
  const entriesToAppend = strayEntries.filter((item, index) => strayEntries.indexOf(item) === index);
  if (!existingEntries.has(exportName)) {
    entriesToAppend.push(exportName);
  }
  if (entriesToAppend.length === 0) {
    return `${next.slice(0, objectEnd + 1)}${cleanedTail}`;
  }

  const normalizedBody = body.replace(/\s+$/, '');
  const appendedBody = `${normalizedBody}${normalizedBody.endsWith('\n') ? '' : '\n'}${entriesToAppend
    .map((item) => `  ${item},`)
    .join('\n')}\n`;
  next = `${next.slice(0, objectStart + 1)}${appendedBody}${next.slice(objectEnd, objectEnd + 1)}${cleanedTail}`;

  return next;
}

function findMatchingBracket(content: string, arrayStart: number): number {
  let depth = 0;
  for (let index = arrayStart; index < content.length; index += 1) {
    const char = content[index];
    if (char === '[') {
      depth += 1;
    } else if (char === ']') {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function buildOptionBlock(bucket: OptionBucket, displayName: string, exportName: string, dateRangeHint: string): string {
  const lines = [
    '  {',
    `    name: '${displayName}',`,
    `    value: spiderFunc.${exportName},`,
  ];
  if (shouldIncludeDateRange(bucket)) {
    lines.push(`    dateRange: ${dateRangeHint},`);
  }
  lines.push('  },');
  return `${lines.join('\n')}\n`;
}

function insertOptionIndex(content: string, bucket: OptionBucket, displayName: string, exportName: string, dateRangeHint: string): string {
  const bucketStart = content.indexOf(`export const ${bucket} = [`);
  if (bucketStart < 0) {
    throw new Error(`未找到菜单数组 ${bucket}`);
  }
  const arrayStart = content.indexOf('[', bucketStart);
  const arrayEnd = findMatchingBracket(content, arrayStart);
  if (arrayEnd < 0) {
    throw new Error(`无法解析菜单数组 ${bucket}`);
  }
  const arrayBody = content.slice(arrayStart + 1, arrayEnd);
  if (arrayBody.includes(`value: spiderFunc.${exportName}`)) {
    return content;
  }
  const optionBlock = buildOptionBlock(bucket, displayName, exportName, dateRangeHint);
  return `${content.slice(0, arrayEnd)}${optionBlock}${content.slice(arrayEnd)}`;
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function loadFile(targetPath: string): Promise<string> {
  return (await fileExists(targetPath)) ? fs.readFile(targetPath, 'utf8') : '';
}

function buildFileDiff(targetPath: string, before: string, after: string): FileDiff {
  return {
    path: targetPath,
    relativePath: path.relative(process.cwd(), targetPath),
    kind: before ? 'update' : 'create',
    before,
    after,
    diff: buildDiff(before, after),
  };
}

export async function resolveAppContext(): Promise<AppContext> {
  const existing: string[] = [];
  for (const candidate of FRONTEND_MONKEY_CANDIDATES) {
    if (await fileExists(candidate)) {
      existing.push(candidate);
    }
  }
  return {
    frontendMonkeyRoot: existing[0] ?? null,
    candidateRoots: FRONTEND_MONKEY_CANDIDATES,
  };
}

export async function previewWritePlan(result: GenerationResult): Promise<WritePlanPreview> {
  const context = await resolveAppContext();
  const warnings = [...result.analysis.warnings];
  if (!context.frontendMonkeyRoot) {
    warnings.push('未找到 frontend_monkey 根目录，当前只能生成预览，无法直接写入。');
    return {
      frontendMonkeyRoot: null,
      canWrite: false,
      warnings,
      diffs: [],
    };
  }

  const fileArtifacts = result.artifacts.filter((item) => item.kind === 'spider' || item.kind === 'support');
  const spiderArtifact = fileArtifacts.find((item) => item.kind === 'spider');
  if (!spiderArtifact) {
    throw new Error('缺少 spider 生成结果');
  }

  const fileDiffs: FileDiff[] = [];
  for (const artifact of fileArtifacts) {
    const targetPath = path.resolve(context.frontendMonkeyRoot, artifact.path);
    const before = await loadFile(targetPath);
    fileDiffs.push(buildFileDiff(targetPath, before, artifact.content));
  }

  const spiderIndexPath = path.resolve(context.frontendMonkeyRoot, result.profile.spiderIndexPath);
  const spiderIndexBefore = await loadFile(spiderIndexPath);
  const spiderIndexAfter = insertSpiderIndex(
    spiderIndexBefore,
    result.registration.spiderImportPath,
    result.registration.exportName,
  );

  const optionIndexPath = path.resolve(context.frontendMonkeyRoot, result.profile.optionIndexPath);
  const optionIndexBefore = await loadFile(optionIndexPath);
  const optionIndexAfter = insertOptionIndex(
    optionIndexBefore,
    result.registration.optionBucket,
    result.registration.displayName,
    result.registration.exportName,
    result.registration.dateRangeHint,
  );

  return {
    frontendMonkeyRoot: context.frontendMonkeyRoot,
    canWrite: true,
    warnings,
    diffs: [
      ...fileDiffs,
      buildFileDiff(spiderIndexPath, spiderIndexBefore, spiderIndexAfter),
      buildFileDiff(optionIndexPath, optionIndexBefore, optionIndexAfter),
    ],
  };
}

export async function applyWritePlan(result: GenerationResult): Promise<WritePlanApplyResult> {
  const preview = await previewWritePlan(result);
  if (!preview.canWrite || !preview.frontendMonkeyRoot) {
    throw new Error('frontend_monkey 根目录不可写或不存在');
  }

  for (const diff of preview.diffs) {
    await fs.mkdir(path.dirname(diff.path), { recursive: true });
    await fs.writeFile(diff.path, diff.after, 'utf8');
  }

  return {
    frontendMonkeyRoot: preview.frontendMonkeyRoot,
    writtenFiles: preview.diffs.map((item) => item.path),
  };
}
