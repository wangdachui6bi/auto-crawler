import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCrawlerDraft } from '../generator/index.js';
import { importRequirementDocument } from './services/documentParser.js';
import { applyWritePlan, previewWritePlan, resolveAppContext } from './services/writePlan.js';
import type { GenerationInput } from '../shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#f2efe8',
    webPreferences: {
      preload: path.resolve(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const rendererHtml = path.resolve(__dirname, '../../dist/renderer/index.html');
  void win.loadFile(rendererHtml);
}

app.whenReady().then(() => {
  ipcMain.handle('app:get-context', async () => {
    return resolveAppContext();
  });

  ipcMain.handle('dialog:pick-requirement', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        { name: 'Requirement Documents', extensions: ['docx', 'xlsx', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('requirement:import', async (_event: unknown, filePath: string) => {
    return importRequirementDocument(filePath);
  });

  ipcMain.handle('generator:run', async (_event: unknown, payload: GenerationInput) => {
    const importResult = await importRequirementDocument(payload.docPath);
    return generateCrawlerDraft(payload, importResult.extraction);
  });

  ipcMain.handle('write-plan:preview', async (_event: unknown, payload: GenerationInput) => {
    const importResult = await importRequirementDocument(payload.docPath);
    const result = generateCrawlerDraft(payload, importResult.extraction);
    return previewWritePlan(result);
  });

  ipcMain.handle('write-plan:apply', async (_event: unknown, payload: GenerationInput) => {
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
