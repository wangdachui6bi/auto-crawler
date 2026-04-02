import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { generateCrawlerDraft } from '../generator/index.js';
import { importRequirementDocument } from './services/documentParser.js';
import { fetchLuminDirectory } from './services/luminDirectory.js';
import { cancelPlatformLogin, compactLoginResult, runPlatformLogin } from './services/platformLogin.js';
import { applyWritePlan, previewWritePlan, resolveAppContext } from './services/writePlan.js';
import type {
  GenerationInput,
  GeneratorPresetId,
  LuminDirectoryInput,
  PlatformAnalyzeGenerateInput,
  PlatformLoginInput,
  PlatformRequestTrace,
  PlatformLoginProgress,
} from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.disableHardwareAcceleration();

const isDev = process.env.NODE_ENV === 'development' || process.env.CRAWLER_STUDIO_DEV === '1';
const devServerUrl = process.env.CRAWLER_STUDIO_RENDERER_URL;

function handleIpc<Args extends unknown[], Result>(
  channel: string,
  handler: (...args: Args) => Promise<Result> | Result,
) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return await handler(...(args as Args));
    } catch (error) {
      console.error(`[Crawler Studio][${channel}]`, error);
      throw error;
    }
  });
}

const DATE_VALUE_PATTERN = /^\d{4}[-/]?\d{2}([-/]?\d{2})?$/;

function toRelativeUrl(absoluteUrl: string): string {
  try {
    const parsed = new URL(absoluteUrl);
    return parsed.pathname;
  } catch {
    return absoluteUrl;
  }
}

function extractUrlQueryParams(absoluteUrl: string): Record<string, string> {
  try {
    const parsed = new URL(absoluteUrl);
    const params: Record<string, string> = {};
    parsed.searchParams.forEach((value, key) => {
      params[key] = value;
    });
    return params;
  } catch {
    return {};
  }
}

function parseRequestBody(body: string | undefined): Record<string, string> {
  if (!body) {
    return {};
  }
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).map(([k, v]) => [k, String(v ?? '')]),
      );
    }
  } catch { /* not JSON */ }

  try {
    const params = new URLSearchParams(body);
    const result: Record<string, string> = {};
    for (const [key, value] of params) {
      result[key] = value;
    }
    if (Object.keys(result).length > 0) {
      return result;
    }
  } catch { /* not form-encoded */ }

  return {};
}

function substituteDateValues(params: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (DATE_VALUE_PATTERN.test(value.trim())) {
      result[key] = 'this.date';
    } else {
      result[key] = value;
    }
  }
  return result;
}

function inferResponseRowsPath(paths: string[]): string | undefined {
  const candidates = new Map<string, number>();
  for (const path of paths) {
    const marker = path.indexOf('[]');
    if (marker === -1) {
      continue;
    }
    const prefix = path.slice(0, marker + 2).replace(/\[\]$/, '');
    candidates.set(prefix, (candidates.get(prefix) ?? 0) + 1);
  }
  return [...candidates.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function isDisclosureMenuPath(menuPath: string | undefined): boolean {
  if (!menuPath) {
    return false;
  }
  return /披露中心|信息披露|综合查询/.test(menuPath);
}

function isChartTrace(trace: PlatformRequestTrace | null | undefined): boolean {
  if (!trace) {
    return false;
  }
  const pathText = trace.responseFieldPaths.join(' ');
  if (/chartAttr(\.series)?/i.test(pathText)) {
    return true;
  }
  const urlText = `${trace.url} ${trace.responseBodySnippet ?? ''}`;
  return /op=chart|writer_out_html|chartAttr/i.test(urlText);
}

function inferLegacySessionPreset(
  generation: GenerationInput,
  suggestedTrace: PlatformRequestTrace | null | undefined,
  tableSnapshot: { headers: string[]; rows: string[][] },
): GeneratorPresetId | undefined {
  const hasTableSnapshot = tableSnapshot.headers.length > 0 || tableSnapshot.rows.length > 0;
  const disclosure = isDisclosureMenuPath(generation.menuPath);

  if (disclosure && isChartTrace(suggestedTrace)) {
    return 'sessionid_info_disclosure_chart';
  }

  if (disclosure && hasTableSnapshot) {
    return 'sessionid_info_disclosure_table';
  }

  if (hasTableSnapshot) {
    return 'sessionid_homepage_fr_table';
  }

  return undefined;
}

function buildColumnToKeyMap(
  tableRows: string[][],
  apiDataRows: Record<string, unknown>[],
): Map<number, string> {
  const columnToKey = new Map<number, string>();
  if (!apiDataRows.length || !tableRows.length) {
    return columnToKey;
  }

  const apiKeys = Object.keys(apiDataRows[0]);
  const colCount = Math.max(...tableRows.map((row) => row.length), 0);
  const usedKeys = new Set<string>();

  for (let colIdx = 0; colIdx < colCount; colIdx++) {
    let bestKey = '';
    let bestMatchCount = 0;

    for (const key of apiKeys) {
      if (usedKeys.has(key)) {
        continue;
      }
      let matchCount = 0;
      for (let rowIdx = 0; rowIdx < Math.min(tableRows.length, apiDataRows.length); rowIdx++) {
        const cellValue = String(tableRows[rowIdx]?.[colIdx] ?? '').trim();
        const apiValue = String(apiDataRows[rowIdx]?.[key] ?? '').trim();
        if (cellValue && apiValue && cellValue === apiValue) {
          matchCount++;
        }
      }
      if (matchCount > bestMatchCount) {
        bestMatchCount = matchCount;
        bestKey = key;
      }
    }

    if (bestKey && bestMatchCount > 0) {
      columnToKey.set(colIdx, bestKey);
      usedKeys.add(bestKey);
    }
  }

  return columnToKey;
}

function findMatchingColumnIndex(
  outputField: string,
  headers: string[],
  usedIndices: Set<number>,
): number {
  const leaf = outputField.split('-').map((s) => s.trim()).filter(Boolean).pop() ?? outputField;

  for (let i = 0; i < headers.length; i++) {
    if (usedIndices.has(i)) continue;
    if (headers[i] === outputField) return i;
  }

  for (let i = 0; i < headers.length; i++) {
    if (usedIndices.has(i)) continue;
    if (headers[i] === leaf) return i;
  }

  for (let i = 0; i < headers.length; i++) {
    if (usedIndices.has(i)) continue;
    if (headers[i].includes(leaf) || leaf.includes(headers[i])) return i;
  }

  return -1;
}

function inferResponseFieldHints(
  outputFields: string[],
  tableSnapshot: { headers: string[]; rows: string[][] },
  apiDataRows: Record<string, unknown>[],
): string[] {
  const { headers, rows: tableRows } = tableSnapshot;
  const columnToKey = buildColumnToKeyMap(tableRows, apiDataRows);
  const usedIndices = new Set<number>();

  return outputFields
    .filter((field) => !['日期', '文件'].includes(field))
    .map((field) => {
      const colIdx = findMatchingColumnIndex(field, headers, usedIndices);
      if (colIdx >= 0) {
        const apiKey = columnToKey.get(colIdx);
        if (apiKey) {
          usedIndices.add(colIdx);
          return apiKey;
        }
      }
      return field;
    });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function renderLoadFailurePage(win: BrowserWindow, reason: string, details: string) {
  const html = `<!doctype html>
  <html lang="zh-CN">
    <head>
      <meta charset="UTF-8" />
      <title>Crawler Studio Load Error</title>
      <style>
        body {
          margin: 0;
          font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif;
          background: linear-gradient(180deg, #f7efe6 0%, #efe2d4 100%);
          color: #2f251c;
        }
        main {
          max-width: 920px;
          margin: 48px auto;
          padding: 0 24px 48px;
        }
        section {
          margin-top: 20px;
          padding: 20px 22px;
          border-radius: 20px;
          border: 1px solid rgba(47, 37, 28, 0.14);
          background: rgba(255, 251, 245, 0.95);
        }
        h1 { margin: 0 0 12px; font-size: 30px; }
        h2 { margin: 0 0 10px; font-size: 18px; }
        pre {
          overflow: auto;
          white-space: pre-wrap;
          background: #211a16;
          color: #f9eee3;
          border-radius: 16px;
          padding: 16px;
        }
        code {
          padding: 2px 6px;
          border-radius: 8px;
          background: rgba(179, 92, 46, 0.12);
        }
      </style>
    </head>
    <body>
      <main>
        <h1>Crawler Studio 没能成功加载页面</h1>
        <section>
          <h2>原因</h2>
          <p>${escapeHtml(reason)}</p>
        </section>
        <section>
          <h2>详情</h2>
          <pre>${escapeHtml(details)}</pre>
        </section>
        <section>
          <h2>排查建议</h2>
          <p>开发模式请确认 <code>Vite</code> 已经启动并监听 <code>${escapeHtml(devServerUrl ?? 'http://127.0.0.1:4174')}</code>。</p>
          <p>生产模式请确认 <code>dist/renderer/index.html</code> 和 <code>assets</code> 目录已经构建完成。</p>
        </section>
      </main>
    </body>
  </html>`;

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

async function loadRenderer(win: BrowserWindow) {
  if (isDev && devServerUrl) {
    await win.loadURL(devServerUrl);
    return;
  }

  const rendererHtml = path.resolve(__dirname, '../../dist/renderer/index.html');
  await fs.access(rendererHtml);
  await win.loadFile(rendererHtml);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#f2efe8',
    webPreferences: {
      preload: path.resolve(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    win.webContents.openDevTools({ mode: 'detach' });
  }

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedUrl) => {
    console.error('[Crawler Studio] did-fail-load', { errorCode, errorDescription, validatedUrl });
    void renderLoadFailurePage(
      win,
      '渲染进程页面加载失败',
      `errorCode: ${errorCode}\nerrorDescription: ${errorDescription}\nurl: ${validatedUrl}`,
    );
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Crawler Studio] render-process-gone', details);
    void renderLoadFailurePage(win, '渲染进程异常退出', JSON.stringify(details, null, 2));
  });

  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const levelLabel = ['debug', 'info', 'warn', 'error'][level] ?? String(level);
    console.log(`[Renderer:${levelLabel}] ${sourceId}:${line} ${message}`);
  });

  void loadRenderer(win).catch((error) => {
    console.error('[Crawler Studio] loadRenderer failed', error);
    void renderLoadFailurePage(
      win,
      '主进程加载渲染页面时抛错',
      error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error),
    );
  });
}

app.whenReady().then(() => {
  handleIpc('app:get-context', async () => {
    return resolveAppContext();
  });

  handleIpc('dialog:pick-requirement', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'Requirement Documents', extensions: ['docx', 'xlsx', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return result.canceled ? null : result.filePaths[0];
  });

  handleIpc('requirement:import', async (filePath: string) => {
    return importRequirementDocument(filePath);
  });

  handleIpc('lumin:directory', async (payload: LuminDirectoryInput) => {
    return fetchLuminDirectory(payload);
  });

  handleIpc('generator:run', async (payload: GenerationInput) => {
    const importResult = await importRequirementDocument(payload.docPath);
    return generateCrawlerDraft(payload, importResult.extraction);
  });

  handleIpc('write-plan:preview', async (payload: GenerationInput) => {
    const importResult = await importRequirementDocument(payload.docPath);
    const result = generateCrawlerDraft(payload, importResult.extraction);
    return previewWritePlan(result);
  });

  handleIpc('write-plan:apply', async (payload: GenerationInput) => {
    const importResult = await importRequirementDocument(payload.docPath);
    const result = generateCrawlerDraft(payload, importResult.extraction);
    return applyWritePlan(result);
  });

  ipcMain.handle('platform:cancel', () => {
    return cancelPlatformLogin();
  });

  ipcMain.handle('platform:login', async (event, payload: PlatformLoginInput) => {
    try {
      const sendProgress = (progress: PlatformLoginProgress) => {
        event.sender.send('platform:login-progress', progress);
      };
      sendProgress({ step: 'auth', message: '正在准备平台会话...', at: new Date().toISOString() });
      const fullResult = await runPlatformLogin(payload, sendProgress);
      return compactLoginResult(fullResult);
    } catch (error) {
      console.error('[Crawler Studio][platform:login]', error);
      throw error;
    }
  });

  ipcMain.handle('platform:analyze-generate', async (event, payload: PlatformAnalyzeGenerateInput) => {
    try {
      const sendProgress = (progress: PlatformLoginProgress) => {
        event.sender.send('platform:login-progress', progress);
      };
      sendProgress({ step: 'auth', message: '正在准备平台会话...', at: new Date().toISOString() });
      const login = await runPlatformLogin(payload.login, sendProgress);

      const suggestedTrace = login.suggestedTrace;
      const responseRowsPath = inferResponseRowsPath(suggestedTrace?.responseFieldPaths ?? []);
      const isFileType = payload.generation.templateKind === 'file';
      const tableSnapshot = login.tableSnapshot ?? { headers: [], rows: [] };
      const inferredLegacyPreset = inferLegacySessionPreset(payload.generation, suggestedTrace, tableSnapshot);

      let responseFieldHints: string[];
      if (isFileType) {
        responseFieldHints = [];
      } else {
        const apiDataRows = login.suggestedTraceDataRows ?? [];
        responseFieldHints = (apiDataRows.length > 0 && tableSnapshot.headers.length > 0)
          ? inferResponseFieldHints(payload.generation.outputFields, tableSnapshot, apiDataRows)
          : payload.generation.outputFields.filter((f) => !['日期', '文件'].includes(f));
      }

      const rawUrl = suggestedTrace?.url;
      const requestUrl = rawUrl ? toRelativeUrl(rawUrl) : payload.generation.requestUrl;
      const urlParams = rawUrl ? extractUrlQueryParams(rawUrl) : {};
      const bodyParams = parseRequestBody(login.suggestedRequestBody);
      const mergedParams = { ...urlParams, ...bodyParams };
      const capturedRequestData = Object.keys(mergedParams).length > 0
        ? substituteDateValues(mergedParams)
        : undefined;

      const nextGeneration = {
        ...payload.generation,
        generatorPreset: inferredLegacyPreset ?? payload.generation.generatorPreset,
        requestMethod: suggestedTrace?.method ?? payload.generation.requestMethod,
        requestUrl: inferredLegacyPreset ? '' : (requestUrl ?? payload.generation.requestUrl),
        responseRowsPath: inferredLegacyPreset ? '' : (responseRowsPath ?? payload.generation.responseRowsPath),
        responseFieldHints,
        capturedRequestData: inferredLegacyPreset ? undefined : capturedRequestData,
      };
      sendProgress({ step: 'done', message: '接口结果已收到，正在生成代码草稿', at: new Date().toISOString() });
      const importResult = await importRequirementDocument(nextGeneration.docPath);
      const generation = generateCrawlerDraft(nextGeneration, importResult.extraction);
      return { login: compactLoginResult(login), generation };
    } catch (error) {
      console.error('[Crawler Studio][platform:analyze-generate]', error);
      throw error;
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
