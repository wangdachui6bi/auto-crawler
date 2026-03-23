import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { PlatformLoginInput, PlatformLoginProgress, PlatformLoginResult } from '../../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROCESS_TIMEOUT_MS = 100_000;

let activeChild: ChildProcess | null = null;

export function cancelPlatformLogin(): boolean {
  if (!activeChild || activeChild.killed) {
    return false;
  }
  activeChild.kill('SIGTERM');
  setTimeout(() => {
    if (activeChild && !activeChild.killed) {
      activeChild.kill('SIGKILL');
    }
  }, 3000);
  return true;
}

function parseJsonLine(stdout: string) {
  const match = stdout.match(/^\[json\](.+)$/m);
  if (!match) {
    throw new Error('登录脚本没有输出 JSON 结果。');
  }
  return JSON.parse(match[1]) as PlatformLoginResult;
}

function summarizeRawOutput(rawOutput: string) {
  const withoutJson = rawOutput
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('[json]'))
    .join('\n');
  if (withoutJson.length <= 6000) {
    return withoutJson;
  }
  return `${withoutJson.slice(0, 2500)}\n...\n${withoutJson.slice(-2500)}`;
}

function normalizeProgressLogLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }
  if (
    trimmed.startsWith('[json]') ||
    trimmed.startsWith('[shot]') ||
    trimmed.startsWith('[final-status]')
  ) {
    return null;
  }
  if (trimmed.startsWith('[token-ok]')) {
    return 'Lumin 登录票据已获取';
  }
  if (trimmed.startsWith('[selected-account]')) {
    return trimmed.replace(/^\[selected-account\]\s*/, '已选择账号 ');
  }
  if (trimmed.length > 220) {
    return `${trimmed.slice(0, 200)}...`;
  }
  return trimmed;
}

function compactLoginResult(result: PlatformLoginResult): PlatformLoginResult {
  const compactSuggestedTrace = result.suggestedTrace
    ? {
        ...result.suggestedTrace,
        responseFieldPaths: result.suggestedTrace.responseFieldPaths.slice(0, 12),
        responseBodySnippet: undefined,
      }
    : null;
  return {
    ...result,
    traces: [],
    suggestedTrace: compactSuggestedTrace,
    logs: result.logs.slice(-6),
    rawOutput: '',
    screenshotPath: undefined,
  };
}

async function writeRunLog(rawOutput: string) {
  const logsDir = path.resolve(__dirname, '../../../logs/platform-login');
  await fs.mkdir(logsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logFilePath = path.join(logsDir, `${stamp}.log`);
  const latestPath = path.join(logsDir, 'latest.log');
  await fs.writeFile(logFilePath, rawOutput || '(empty log)\n', 'utf8');
  await fs.writeFile(latestPath, rawOutput || '(empty log)\n', 'utf8');
  return { logFilePath, latestPath };
}

export async function runPlatformLogin(
  input: PlatformLoginInput,
  onProgress?: (progress: PlatformLoginProgress) => void,
): Promise<PlatformLoginResult> {
  const scriptPath = path.resolve(__dirname, '../../../scripts/login_jspec_dashboard.js');
  const args = [
    scriptPath,
    '--lumin-user',
    input.luminUser,
    '--lumin-pass',
    input.luminPass,
    '--platform-url',
    input.platformUrl,
    '--market-id',
    input.marketId,
    '--username',
    input.username,
    '--json',
  ];

  if (input.menuPath?.trim()) {
    args.push('--menu-path', input.menuPath.trim());
  }
  if (input.featureName?.trim()) {
    args.push('--feature-name', input.featureName.trim());
  }
  if (input.outputFields?.length) {
    args.push('--output-fields', input.outputFields.join('\n'));
  }

  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];

  const result = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: path.resolve(__dirname, '../../..'),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChild = child;

    const killTimer = setTimeout(() => {
      if (!child.killed) {
        onProgress?.({
          step: 'error',
          message: `分析超时（${PROCESS_TIMEOUT_MS / 1000}s），正在终止`,
          at: new Date().toISOString(),
        });
        child.kill('SIGTERM');
        setTimeout(() => {
          if (!child.killed) {
            child.kill('SIGKILL');
          }
        }, 3000);
      }
    }, PROCESS_TIMEOUT_MS);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdoutChunks.push(chunk);
      const lines = String(chunk).split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const match = line.match(/^\[progress\]\s+([a-z]+)\|(.+)$/i);
        if (match) {
          onProgress?.({
            step: match[1] as PlatformLoginProgress['step'],
            message: match[2].trim(),
            at: new Date().toISOString(),
          });
          continue;
        }
        const normalized = normalizeProgressLogLine(line);
        if (normalized) {
          onProgress?.({
            step: 'log',
            message: normalized,
            at: new Date().toISOString(),
          });
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderrChunks.push(chunk);
      const lines = String(chunk).split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const normalized = normalizeProgressLogLine(line);
        if (normalized) {
          onProgress?.({
            step: 'log',
            message: normalized,
            at: new Date().toISOString(),
          });
        }
      }
    });
    child.on('error', (err) => {
      clearTimeout(killTimer);
      activeChild = null;
      reject(err);
    });
    child.on('close', (code, signal) => {
      clearTimeout(killTimer);
      activeChild = null;
      resolve({ code, signal });
    });
  });

  const stdout = stdoutChunks.join('');
  const stderr = stderrChunks.join('');
  const combined = `${stdout}${stderr ? `\n${stderr}` : ''}`.trim();

  const hasJsonOutput = /^\[json\].+$/m.test(stdout);

  if (result.code !== 0 && !hasJsonOutput) {
    onProgress?.({
      step: 'error',
      message: '登录脚本执行失败',
      at: new Date().toISOString(),
    });
    throw new Error(
      [
        `登录脚本执行失败（code=${result.code}, signal=${result.signal ?? 'none'}）。`,
        combined || '没有拿到脚本输出。',
      ].join('\n'),
    );
  }

  if (hasJsonOutput && result.code !== 0) {
    console.warn(
      `[Crawler Studio] 脚本非正常退出（code=${result.code}, signal=${result.signal}）但已输出 JSON，继续处理`,
    );
  }

  const parsed = parseJsonLine(stdout);
  parsed.rawOutput = combined;
  const { latestPath } = await writeRunLog(combined);
  parsed.logFilePath = latestPath;
  onProgress?.({
    step: 'done',
    message: `接口结果已回传并写入日志，可直接生成代码草稿`,
    at: new Date().toISOString(),
  });
  return compactLoginResult(parsed);
}
