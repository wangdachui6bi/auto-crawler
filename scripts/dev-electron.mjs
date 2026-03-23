import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const cwd = process.cwd();
const electronEntry = path.resolve(cwd, 'dist-electron/main/index.js');
const preloadEntry = path.resolve(cwd, 'dist-electron/preload/index.cjs');
const viteBin = path.resolve(cwd, 'node_modules/.bin/vite');
const tscBin = path.resolve(cwd, 'node_modules/.bin/tsc');
const electronBin = path.resolve(cwd, 'node_modules/.bin/electron');

let rendererReady = false;
let electronReady = false;
let electronProcess = null;
let restartTimer = null;
let shuttingDown = false;
let viteProcess = null;
let tscProcess = null;
let rendererUrl = '';
let rendererPort = 4174;
let lastElectronBundleStamp = '';

function log(scope, message) {
  console.log(`[${scope}] ${message}`);
}

function spawnProcess(command, args, extraEnv = {}) {
  return spawn(command, args, {
    cwd,
    env: {
      ...process.env,
      ...extraEnv,
    },
    stdio: 'inherit',
  });
}

function findFreePort(preferredPort) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => {
      server.close();
      resolve(findFreePort(preferredPort + 1));
    });
    server.listen(preferredPort, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : preferredPort;
      server.close(() => resolve(port));
    });
  });
}

async function waitForRenderer() {
  while (!shuttingDown) {
    try {
      const response = await fetch(rendererUrl);
      if (response.ok) {
        rendererReady = true;
        log('renderer', `ready at ${rendererUrl}`);
        maybeStartElectron();
        return;
      }
    } catch {
      // keep polling
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

function maybeStartElectron() {
  if (!rendererReady || !electronReady || electronProcess || shuttingDown) {
    return;
  }

  log('electron', 'starting desktop app');
  electronProcess = spawnProcess(electronBin, ['.'], {
    NODE_ENV: 'development',
    CRAWLER_STUDIO_DEV: '1',
    CRAWLER_STUDIO_RENDERER_URL: rendererUrl,
    ELECTRON_ENABLE_LOGGING: '1',
  });

  electronProcess.on('exit', (code, signal) => {
    log('electron', `stopped (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
    electronProcess = null;
    if (!shuttingDown) {
      setTimeout(() => maybeStartElectron(), 300);
    }
  });
}

function scheduleRestart() {
  if (shuttingDown) {
    return;
  }
  if (restartTimer) {
    clearTimeout(restartTimer);
  }
  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (!rendererReady || !electronReady) {
      return;
    }
    if (!electronProcess) {
      maybeStartElectron();
      return;
    }
    log('electron', 'restarting after main/preload rebuild');
    electronProcess.kill('SIGTERM');
  }, 250);
}

function getElectronBundleStamp() {
  const parts = [electronEntry, preloadEntry]
    .filter((filePath) => fs.existsSync(filePath))
    .map((filePath) => `${filePath}:${fs.statSync(filePath).mtimeMs}`);
  return parts.join('|');
}

function watchElectronOutput() {
  const watchRoot = path.resolve(cwd, 'dist-electron');
  if (!fs.existsSync(watchRoot)) {
    return;
  }

  fs.watch(watchRoot, { recursive: true }, (_eventType, filename) => {
    if (!filename || (!filename.endsWith('.js') && !filename.endsWith('.cjs'))) {
      return;
    }
    if (filename.includes('/main/') || filename.includes('/preload/') || filename.startsWith('main/') || filename.startsWith('preload/')) {
      electronReady = fs.existsSync(electronEntry);
      scheduleRestart();
    }
  });
}

function shutdown(code = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  log('dev', 'shutting down');
  if (electronProcess) {
    electronProcess.kill('SIGTERM');
  }
  viteProcess?.kill('SIGTERM');
  tscProcess?.kill('SIGTERM');
  setTimeout(() => process.exit(code), 200);
}

rendererPort = await findFreePort(4174);
rendererUrl = `http://127.0.0.1:${rendererPort}`;
log('renderer', `selected port ${rendererPort}`);

viteProcess = spawnProcess(viteBin, ['--host', '127.0.0.1', '--port', String(rendererPort), '--strictPort']);
tscProcess = spawnProcess(tscBin, ['-b', 'tsconfig.node.json', '--watch', '--preserveWatchOutput', '--force']);

viteProcess.on('exit', (code) => {
  log('renderer', `vite exited with code ${code ?? 'null'}`);
  shutdown(code ?? 1);
});

tscProcess.on('exit', (code) => {
  log('main', `tsc watch exited with code ${code ?? 'null'}`);
  shutdown(code ?? 1);
});

const entryPoll = setInterval(() => {
  if (fs.existsSync(electronEntry) && fs.existsSync(preloadEntry)) {
    const nextStamp = getElectronBundleStamp();
    electronReady = true;
    if (!lastElectronBundleStamp) {
      lastElectronBundleStamp = nextStamp;
      log('main', 'electron bundle ready');
      maybeStartElectron();
      return;
    }
    if (nextStamp !== lastElectronBundleStamp) {
      lastElectronBundleStamp = nextStamp;
      scheduleRestart();
    }
  }
}, 300);

watchElectronOutput();
void waitForRenderer();

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
