import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { generateCrawlerDraft } from '../generator/index.js';
import { importRequirementDocument } from './services/documentParser.js';
import { fetchLuminDirectory } from './services/luminDirectory.js';
import { cancelPlatformLogin, runPlatformLogin } from './services/platformLogin.js';
import { applyWritePlan, previewWritePlan, resolveAppContext } from './services/writePlan.js';
import type {
  GenerationInput,
  LuminDirectoryInput,
  PlatformAnalyzeGenerateInput,
  PlatformLoginInput,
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

function normalizeLabel(value: string) {
  return value
    .toLowerCase()
    .replace(/[（(].*?[）)]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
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

function inferRowKeys(paths: string[], rowsPath?: string): string[] {
  const prefix = rowsPath ? `${rowsPath}[].` : '';
  const keys = new Set<string>();
  for (const path of paths) {
    if (!prefix || !path.startsWith(prefix)) {
      continue;
    }
    const nested = path.slice(prefix.length);
    if (!nested) {
      continue;
    }
    keys.add(nested);
  }
  return [...keys];
}

function scoreKeyForLabel(label: string, key: string) {
  const normalizedLabel = normalizeLabel(label);
  const normalizedLeaf = normalizeLabel(label.split('-').pop() ?? label);
  const upperKey = key.toUpperCase();
  let score = 0;

  if (normalizedLeaf && normalizeLabel(key).includes(normalizedLeaf)) {
    score += 40;
  }

  const keywordRules: Array<[RegExp, RegExp]> = [
    [/日期|结算日|月份|月度/, /(DATE|DAY|MONTH|MDATE|SBS_DAY|SBS_MONTH)/i],
    [/时刻|时段/, /(PERIOD|TIME|KEY|SEG|POINT)/i],
    [/状态/, /(STATE|STATUS)/i],
    [/名称/, /(NAME|MC$|NAME$)/i],
    [/时间/, /(TIME|DATE|UTIME|CFM_TIME)/i],
    [/电量/, /(ENERGY|ENG|POWER|DL)/i],
    [/电价|均价/, /(PRICE|DJ|JG)/i],
    [/电费|费用|费/, /(FEE|FY|JE)/i],
    [/负荷/, /(LOAD|FH)/i],
    [/出力/, /(POWER|CL)/i],
    [/输电|通道|断面|线路/, /(LINE|SECTION|PATH|CHANNEL|FLOW|POWER|DM|TX)/i],
  ];

  for (const [labelPattern, keyPattern] of keywordRules) {
    if (labelPattern.test(label) && keyPattern.test(upperKey)) {
      score += 18;
    }
  }

  if (normalizedLabel && normalizeLabel(key).includes(normalizedLabel)) {
    score += 24;
  }

  return score;
}

function inferResponseFieldHints(outputFields: string[], paths: string[], rowsPath?: string): string[] {
  const rowKeys = inferRowKeys(paths, rowsPath);
  const used = new Set<string>();
  return outputFields
    .filter((field) => !['日期', '文件'].includes(field))
    .map((field) => {
      const scored = rowKeys
        .filter((key) => !used.has(key))
        .map((key) => ({ key, score: scoreKeyForLabel(field, key) }))
        .sort((a, b) => b.score - a.score);
      const winner = scored[0];
      if (winner && winner.score > 0) {
        used.add(winner.key);
        return winner.key;
      }
      const fallback = rowKeys.find((key) => !used.has(key));
      if (fallback) {
        used.add(fallback);
        return fallback;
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
      sendProgress({ step: 'auth', message: '正在校验 Lumin 账号并申请登录', at: new Date().toISOString() });
      return await runPlatformLogin(payload, sendProgress);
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
      sendProgress({ step: 'auth', message: '正在校验 Lumin 账号并申请登录', at: new Date().toISOString() });
      const login = await runPlatformLogin(payload.login, sendProgress);
      const responseRowsPath = inferResponseRowsPath(login.suggestedTrace?.responseFieldPaths ?? []);
      const responseFieldHints = login.suggestedTrace?.responseFieldPaths?.length
        ? inferResponseFieldHints(
            payload.generation.outputFields,
            login.suggestedTrace.responseFieldPaths,
            responseRowsPath,
          )
        : payload.generation.responseFieldHints;
      const nextGeneration = {
        ...payload.generation,
        requestMethod: login.suggestedTrace?.method ?? payload.generation.requestMethod,
        requestUrl: login.suggestedTrace?.url ?? payload.generation.requestUrl,
        responseRowsPath: responseRowsPath ?? payload.generation.responseRowsPath,
        responseFieldHints,
      };
      sendProgress({ step: 'done', message: '接口结果已收到，正在生成代码草稿', at: new Date().toISOString() });
      const importResult = await importRequirementDocument(nextGeneration.docPath);
      const generation = generateCrawlerDraft(nextGeneration, importResult.extraction);
      return { login, generation };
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
