import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { WorkerDefinition } from './types';

export function getLogsPath(): string {
  try {
    const pathConfig = require('../../path.json');
    return pathConfig?.LOGS_PATH || 'logs';
  } catch {
    return 'logs';
  }
}

export const XORMON_HOME = path.join(os.homedir(), '.xormon');

export const LOCK_FILE  = path.join(XORMON_HOME, 'manager.lock');
export const STATE_FILE = path.join(XORMON_HOME, 'manager-state.json');
export const CMD_FILE   = path.join(XORMON_HOME, 'manager.cmd');
export const MANAGER_LOG_FILE = path.resolve('logs/manager.log');

export const MANAGER_PROCESS_TITLE = 'XorMon Process Manager';

// A lock file can outlive its PID (container restart, reboot) and the PID gets reused - in Docker
// typically by the npm/sh parent of the new manager, so signalling it blindly kills ourselves.
export function isManagerProcess(pid: number): boolean {
  if (pid === process.pid || pid === process.ppid) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  let cmdline: string;
  try {
    // Thread IDs share the PID space and /proc/<tid> answers with the process's cmdline, so a reused
    // PID can be one of our own threads - kill() on it would terminate us. A manager PID is a thread group leader.
    const tgid = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^Tgid:\s*(\d+)/m)?.[1];
    if (tgid && Number(tgid) !== pid) return false;
    cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
  } catch {
    return process.platform !== 'linux'; // no /proc to check against: trust the lock file
  }
  return cmdline.includes(MANAGER_PROCESS_TITLE) || cmdline.includes('process-manager/index');
}

export const CORE_SERVICE_NAMES = ['backend', 'metrics-server', 'tasks-server', 'health-monitor', 'netflow-collector'];

export function getCoreWorkerDefinitions(): WorkerDefinition[] {
  const logsPath = getLogsPath();
  return [
    {
      name: 'backend',
      script: 'dist/main.js',
      instances: 2,
      restartDelay: 5000,
      maxRestarts: -1,
      logTimestamp: false,
      logFile: `${logsPath}/backend.log`,
      errorLogFile: `${logsPath}/backend-error.log`,
      execMode: 'cluster',
    },
    {
      name: 'metrics-server',
      script: 'dist/metrics-server/main.js',
      instances: 2,
      restartDelay: 5000,
      maxRestarts: -1,
      logTimestamp: false,
      logFile: `${logsPath}/metrics-server.log`,
      errorLogFile: `${logsPath}/metrics-server-error.log`,
      execMode: 'cluster',
    },
    {
      name: 'tasks-server',
      script: 'dist/tasks-server/main.js',
      instances: 1,
      restartDelay: 5000,
      maxRestarts: -1,
      logTimestamp: true,
      logFile: `${logsPath}/tasks-server.log`,
      errorLogFile: `${logsPath}/tasks-server-error.log`,
    },
    {
      name: 'health-monitor',
      script: 'dist/health-monitor/main.js',
      instances: 1,
      restartDelay: 5000,
      maxRestarts: -1,
      logTimestamp: true,
      logFile: `${logsPath}/health-monitor.log`,
      errorLogFile: `${logsPath}/health-monitor-error.log`,
    },
    {
      name: 'netflow-collector',
      script: 'dist/netflow-collector/main.js',
      instances: 1,
      restartDelay: 5000,
      maxRestarts: -1,
      logTimestamp: true,
      logFile: `${logsPath}/netflow-collector.log`,
      errorLogFile: `${logsPath}/netflow-collector-error.log`,
    },
  ];
}
