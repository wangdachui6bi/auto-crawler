import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { generateCrawlerDraft } from '../generator/index.js';
import { importRequirementDocument } from './services/documentParser.js';
import { applyWritePlan, previewWritePlan, resolveAppContext } from './services/writePlan.js';
import type { GenerationInput } from '../shared/types.js';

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
