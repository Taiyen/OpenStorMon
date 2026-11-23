import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import { Manager } from './Manager';
import { LOCK_FILE, MANAGER_PROCESS_TITLE, getCoreWorkerDefinitions, getLogsPath, isManagerProcess } from './config';
import { WorkerDefinition } from './types';
import { writeShutdownReason } from './signalDiagnostics';
import { XBOT_HOST, XBOT_PORT } from '../service/pyxbotagent-bridge/agent/pyxbot-agent.address';
import { writeXbotStatus } from '../service/pyxbotagent-bridge/agent/pyxbot-agent-install';
import {
  getPyxbotAgentDefinition,
  resolvePyxbotAgentToken,
  skipPyxbotAgent,
} from '../service/pyxbotagent-bridge/agent/pyxbot-agent-worker';

require('dotenv').config({ path: path.resolve('.env'), quiet: true });

process.title = MANAGER_PROCESS_TITLE;

const _ts = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const _log = console.log.bind(console);
const _err = console.error.bind(console);
const _warn = console.warn.bind(console);
console.log   = (...a) => _log(`${_ts()}`, ...a);
console.error = (...a) => _err(`${_ts()}`, ...a);
console.warn  = (...a) => _warn(`${_ts()}`, ...a);

// Lock file location used by older versions that stored it relative to server-nest/
const LEGACY_LOCK_FILE = path.resolve('files/xormon-manager.lock');

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function killByLockFile(lockFile: string): Promise<void> {
  if (!fs.existsSync(lockFile)) return;

  const raw = fs.readFileSync(lockFile, 'utf8').trim();
  const pid = parseInt(raw, 10);
  if (!pid || isNaN(pid)) return;

  if (!isManagerProcess(pid)) {
    console.log(`[Manager] Removing stale lock file (PID ${pid} is not a running manager)`);
    try { fs.unlinkSync(lockFile); } catch { /* ignore */ }
    return;
  }

  console.log(`[Manager] Stopping existing instance (PID ${pid})...`);
  writeShutdownReason(pid, `replaced by a new xormon-manager instance (PID ${process.pid})`);
  process.kill(pid, 'SIGTERM');

  for (let i = 0; i < 100; i++) {
    await sleep(100);
    try {
      process.kill(pid, 0);
    } catch {
      console.log(`[Manager] Previous instance stopped`);
      return;
    }
  }

  console.log(`[Manager] Previous instance did not stop gracefully, sending SIGKILL`);
  try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
  await sleep(500);
}

async function checkExistingInstance(): Promise<void> {
  await killByLockFile(LOCK_FILE);
  // Also stop any instance still running from the old files/ location
  await killByLockFile(LEGACY_LOCK_FILE);
}

function isPortInUse(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.setTimeout(500);
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => resolve(false));
  });
}

// Nothing is killed to free the port: an agent left by a previous manager exits on its own once orphaned.
async function addPyxbotAgent(definitions: WorkerDefinition[]): Promise<void> {
  const xbot = getPyxbotAgentDefinition(getLogsPath());
  if (!xbot) {
    return;
  }
  if (await isPortInUse(XBOT_HOST, XBOT_PORT)) {
    skipPyxbotAgent(`The XBot agent was not started: ${XBOT_HOST}:${XBOT_PORT} was already in use when NG started; restart NG.`);
    return;
  }
  writeXbotStatus('started', null);
  definitions.push(xbot);
}

async function buildWorkerDefinitions(): Promise<WorkerDefinition[]> {
  const definitions = getCoreWorkerDefinitions();
  await addPyxbotAgent(definitions);
  return definitions;
}

async function main(): Promise<void> {
  await checkExistingInstance();
  resolvePyxbotAgentToken(); // before any worker starts: the backends inherit it

  const manager = new Manager();
  await manager.start(await buildWorkerDefinitions());

  console.log('[Manager] Running. Press Ctrl+C to stop.');
}

main().catch((err) => {
  console.error('[Manager] Fatal error:', err);
  process.exit(1);
});
