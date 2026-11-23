import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';
import { ManagerState, WorkerInfo, WorkerState } from './types';
import { CMD_FILE, CORE_SERVICE_NAMES, LOCK_FILE, STATE_FILE, isManagerProcess } from './config';
import { describeSelf, writeShutdownReason } from './signalDiagnostics';

function readProcCpuSeconds(pid: number | null): number | undefined {
  if (process.platform !== 'linux' || !pid) return undefined;
  try {
    const fields = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ');
    return (parseInt(fields[13], 10) + parseInt(fields[14], 10)) / 100;
  } catch {
    return undefined;
  }
}

function readProcMemKb(pid: number | null): number | undefined {
  if (process.platform !== 'linux' || !pid) return undefined;
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const match = status.match(/^VmRSS:\s+(\d+)/m);
    return match ? parseInt(match[1], 10) : undefined;
  } catch {
    return undefined;
  }
}

function formatMem(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / 1024 / 1024).toFixed(1)}g`;
  if (kb >= 1024) return `${Math.round(kb / 1024)}m`;
  return `${kb}k`;
}

const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  white: '\x1b[37m',
};

function color(text: string, ...codes: string[]): string {
  return codes.join('') + text + COLORS.reset;
}

function stateColor(state: WorkerState): string {
  switch (state) {
    case 'running': return color(state, COLORS.bold, COLORS.green);
    case 'starting':
    case 'restarting': return color(state, COLORS.yellow);
    case 'stopping':
    case 'stopped': return color(state, COLORS.gray);
    case 'crashed': return color(state, COLORS.bold, COLORS.red);
    case 'failed': return color(state, COLORS.red);
    default: return color(state, COLORS.gray);
  }
}

function formatUptime(startedAt: number | null): string {
  if (!startedAt) return color('—', COLORS.gray);
  const secs = Math.floor((Date.now() - startedAt) / 1000);
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h`;
  return `${Math.floor(secs / 86400)}d`;
}

function pad(str: string, width: number, right = false): string {
  // strip ANSI codes for length calc
  const plain = str.replace(/\x1b\[[0-9;]*m/g, '');
  const spaces = Math.max(0, width - plain.length);
  return right
    ? ' '.repeat(spaces) + str
    : str + ' '.repeat(spaces);
}

function formatCpuTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function readVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    return pkg.version ?? '';
  } catch {
    return '';
  }
}

function liveTotalCpuSeconds(state: ManagerState): number | undefined {
  if (process.platform !== 'linux') return undefined;
  const pids = [state.managerPid, ...state.workers.map(w => w.pid).filter((p): p is number => p !== null)];
  let ticks = 0;
  for (const pid of pids) {
    try {
      const fields = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ');
      ticks += parseInt(fields[13], 10) + parseInt(fields[14], 10);
    } catch { /* process may have exited */ }
  }
  return ticks / 100;
}

function printStatus(state: ManagerState): void {
  const totalCpu = liveTotalCpuSeconds(state);
  const cpuPart = totalCpu !== undefined
    ? `  •  cpu ${formatCpuTime(totalCpu)}`
    : '';

  const version = readVersion();
  // xormon.sh sources .env without exporting it, so the CLI's own env can't be trusted
  const envStr = state.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const envColor = envStr === 'production' ? COLORS.green : COLORS.yellow;

  console.log('');
  console.log(color(' XorMon ', COLORS.bold, COLORS.cyan) + (version ? color(` v${version}`, COLORS.gray) : ''));
  console.log(' ' + color(envStr, envColor) + color(`  •  PID ${state.managerPid}  •  uptime ${formatUptime(new Date(state.startedAt).getTime())}${cpuPart}`, COLORS.gray));
  console.log('');

  const cols = [
    { label: 'name', width: 18 },
    { label: 'id', width: 4, right: true },
    { label: 'pid', width: 8, right: true },
    { label: 'status', width: 14 },
    { label: 'uptime', width: 8, right: true },
    { label: 'cpu time', width: 9, right: true },
    { label: 'mem', width: 7, right: true },
    { label: 'restarts', width: 9, right: true },
  ];

  const header = cols.map(c => pad(color(c.label, COLORS.bold, COLORS.white), c.width, c.right)).join('  ');
  const divider = cols.map(c => '─'.repeat(c.width)).join('  ');

  console.log('  ' + header);
  console.log('  ' + color(divider, COLORS.gray));

  if (state.workers.length === 0) {
    console.log(color('  no services', COLORS.gray));
  }

  for (const w of state.workers) {
    const row = [
      pad(w.name, cols[0].width),
      pad(String(w.instanceId), cols[1].width, true),
      pad(w.pid ? String(w.pid) : color('—', COLORS.gray), cols[2].width, true),
      pad(stateColor(w.state), cols[3].width),
      pad(formatUptime(w.startedAt), cols[4].width, true),
      pad((() => { const c = readProcCpuSeconds(w.pid); return c !== undefined ? formatCpuTime(c) : color('—', COLORS.gray); })(), cols[5].width, true),
      pad((() => { const m = readProcMemKb(w.pid); return m !== undefined ? formatMem(m) : color('—', COLORS.gray); })(), cols[6].width, true),
      pad(String(w.restarts), cols[7].width, true),
    ];
    console.log('  ' + row.join('  '));
  }

  console.log('');
}

function cmdStatus(): void {
  if (!fs.existsSync(STATE_FILE)) {
    console.log(color('\n  xormon-manager is not running  (no state file found)\n', COLORS.yellow));
    process.exit(0);
  }
  try {
    const state: ManagerState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    printStatus(state);
  } catch (e) {
    console.error(color('  Failed to read state file: ' + e, COLORS.red));
    process.exit(1);
  }
}

function cmdControlService(action: 'stop' | 'restart' | 'start', name: string): void {
  if (CORE_SERVICE_NAMES.includes(name)) {
    console.error(color(`  '${name}' is a core service and cannot be stopped or restarted via CLI`, COLORS.red));
    process.exit(1);
  }

  if (!fs.existsSync(STATE_FILE) || !fs.existsSync(LOCK_FILE)) {
    console.log(color('  xormon-manager is not running', COLORS.yellow));
    process.exit(1);
  }

  let state: ManagerState;
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (e) {
    console.error(color('  Failed to read state file: ' + e, COLORS.red));
    process.exit(1);
  }

  if (!state!.workers.some((w) => w.name === name)) {
    console.error(color(`  Service '${name}' not found`, COLORS.red));
    process.exit(1);
  }

  const pid = parseInt(fs.readFileSync(LOCK_FILE, 'utf8').trim(), 10);
  if (!pid || isNaN(pid)) {
    console.error(color('  Invalid lock file', COLORS.red));
    process.exit(1);
  }

  if (!isManagerProcess(pid)) {
    console.error(color(`  xormon-manager is not running (stale lock file, PID ${pid})`, COLORS.red));
    process.exit(1);
  }

  fs.writeFileSync(CMD_FILE, JSON.stringify({ action, name, by: describeSelf() }));
  try {
    process.kill(pid, 'SIGUSR1');
  } catch {
    fs.unlinkSync(CMD_FILE);
    console.error(color(`  Failed to signal manager (PID ${pid})`, COLORS.red));
    process.exit(1);
  }

  const deadline = Date.now() + 10_000;
  const poll = setInterval(() => {
    try {
      const s: ManagerState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      const workers = s.workers.filter((w) => w.name === name);
      const done = action === 'stop'
        ? workers.every((w) => w.state === 'stopped')
        : workers.some((w) => w.state === 'running');
      if (done) {
        clearInterval(poll);
        const verb = action === 'stop' ? 'stopped' : action === 'start' ? 'started' : 'restarted';
        console.log(color(`  '${name}' ${verb}`, COLORS.green));
        process.exit(0);
      }
    } catch { /* state file being written */ }
    if (Date.now() > deadline) {
      clearInterval(poll);
      console.error(color(`  Timeout waiting for '${name}' to ${action}`, COLORS.red));
      process.exit(1);
    }
  }, 300);
}

function cmdRestart(name: string): void {
  cmdControlService('restart', name);
}

function cmdLogs(filterNames: string[]): void {
  const LOG_COLORS = [COLORS.cyan, '\x1b[35m', '\x1b[34m', '\x1b[33m', '\x1b[32m', '\x1b[36m'];

  if (!fs.existsSync(STATE_FILE)) {
    console.log(color('\n  xormon-manager is not running\n', COLORS.yellow));
    process.exit(0);
  }

  let state: ManagerState;
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (e) {
    console.error(color('  Failed to read state file: ' + e, COLORS.red));
    process.exit(1);
  }

  // Collect per-instance log files (each worker instance has its own file)
  const seenPaths = new Set<string>();
  const entries: { file: string; label: string; isError: boolean; }[] = [];
  const workerNames = [...new Set(state.workers.map((w) => w.name))];

  if (state.managerLogFile && (!filterNames.length || filterNames.includes('manager'))) {
    if (!seenPaths.has(state.managerLogFile)) {
      seenPaths.add(state.managerLogFile);
      entries.push({ file: state.managerLogFile, label: color('[manager]', COLORS.bold), isError: false });
    }
  }

  state.workers.forEach((worker) => {
    if (filterNames.length && !filterNames.includes(worker.name)) return;
    const nameIdx = workerNames.indexOf(worker.name);
    const labelColor = LOG_COLORS[nameIdx % LOG_COLORS.length];
    const isMultiInstance = state.workers.filter((w) => w.name === worker.name).length > 1;
    const tag = isMultiInstance ? `${worker.name}/${worker.workerIndex}` : worker.name;

    if (worker.logFile && !seenPaths.has(worker.logFile)) {
      seenPaths.add(worker.logFile);
      entries.push({ file: worker.logFile, label: color(`[${tag}]`, labelColor), isError: false });
    }
    if (worker.errorLogFile && !seenPaths.has(worker.errorLogFile)) {
      seenPaths.add(worker.errorLogFile);
      entries.push({ file: worker.errorLogFile, label: color(`[${tag}/err]`, COLORS.red), isError: true });
    }
  });

  if (entries.length === 0) {
    const filterDesc = filterNames.length ? ` for '${filterNames.join(', ')}'` : '';
    console.log(color('  No log files found' + filterDesc, COLORS.gray));
    process.exit(0);
  }

  const shown = filterNames.length ? filterNames.map((n) => `'${n}'`).join(', ') : `${entries.length} log files`;
  console.log(color(`  Tailing ${shown}. Press Ctrl+C to exit.\n`, COLORS.cyan));

  const tails: ReturnType<typeof spawn>[] = [];

  for (const entry of entries) {
    if (!fs.existsSync(entry.file)) {
      try { fs.mkdirSync(path.dirname(entry.file), { recursive: true }); } catch { }
      fs.writeFileSync(entry.file, '');
    }

    const tail = spawn('tail', ['-f', '-n', '30', entry.file], { stdio: ['ignore', 'pipe', 'ignore'] });
    tails.push(tail);

    let buf = '';
    tail.stdout!.on('data', (chunk: Buffer) => {
      buf += chunk.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        process.stdout.write(`${entry.label}  ${line}\n`);
      }
    });

    tail.on('error', () => { /* tail not available */ });
  }

  process.on('SIGINT', () => {
    tails.forEach((t) => { try { t.kill(); } catch { } });
    process.exit(0);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Guards against PID reuse: the PID must still belong to a process whose command line contains `marker`.
function isOwnProcess(pid: number, markers: string[]): boolean {
  if (!isAlive(pid)) return false;
  if (process.platform !== 'linux') return true;
  try {
    const cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
    return markers.some((m) => cmdline.includes(m));
  } catch {
    return false;
  }
}

// Without a (valid) lock file the manager and its workers may still be alive, e.g. after the lock was deleted
// or the manager was SIGKILLed. Kill whatever from the last state file is still running.
async function killFromStateFile(): Promise<void> {
  if (!fs.existsSync(STATE_FILE)) return;
  let state: ManagerState;
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return;
  }

  const alive: { pid: number; label: string; group: boolean; }[] = [];
  if (state.managerPid && isOwnProcess(state.managerPid, ['XorMon Process Manager', 'process-manager/index.js'])) {
    alive.push({ pid: state.managerPid, label: 'xormon-manager', group: false });
  }
  for (const w of state.workers ?? []) {
    if (w.pid && isOwnProcess(w.pid, [w.script])) {
      alive.push({ pid: w.pid, label: `${w.name}[${w.instanceId}]`, group: true });
    }
  }

  if (alive.length === 0) {
    try { fs.unlinkSync(STATE_FILE); } catch { /* ignore */ }
    return;
  }

  // Workers are process-group leaders (detached:true), so -pid kills any subprocesses they spawned too.
  const kill = (p: { pid: number; group: boolean; }, signal: NodeJS.Signals) => {
    if (p.group) {
      try { process.kill(-p.pid, signal); return; } catch { /* not a group leader */ }
    }
    try { process.kill(p.pid, signal); } catch { /* already gone */ }
  };

  for (const p of alive) {
    console.log(color(`  Killing orphaned ${p.label} (PID ${p.pid}) from ${STATE_FILE}`, COLORS.yellow));
    writeShutdownReason(p.pid, `orphaned ${p.label} killed by the CLI (manager was not running)`);
    kill(p, 'SIGTERM');
  }

  const deadline = Date.now() + 10_000;
  while (alive.some((p) => isAlive(p.pid)) && Date.now() < deadline) {
    await sleep(300);
  }
  for (const p of alive.filter((p) => isAlive(p.pid))) {
    console.error(color(`  ${p.label} (PID ${p.pid}) did not stop, sending SIGKILL`, COLORS.red));
    kill(p, 'SIGKILL');
  }

  try { fs.unlinkSync(STATE_FILE); } catch { /* ignore */ }
}

async function cmdStop(): Promise<void> {
  if (!fs.existsSync(LOCK_FILE)) {
    console.log(color('  xormon-manager is not running  (no lock file found)', COLORS.yellow));
    await killFromStateFile();
    process.exit(0);
  }
  const raw = fs.readFileSync(LOCK_FILE, 'utf8').trim();
  const pid = parseInt(raw, 10);
  if (!pid || isNaN(pid)) {
    console.error(color('  Invalid lock file content: ' + raw, COLORS.red));
    process.exit(1);
  }
  if (!isManagerProcess(pid)) {
    console.log(color(`  Process ${pid} is not a running xormon-manager, removing stale lock file`, COLORS.yellow));
    fs.unlinkSync(LOCK_FILE);
    await killFromStateFile();
    process.exit(0);
  }
  console.log(`  Sending SIGTERM to xormon-manager (PID ${pid})...`);
  writeShutdownReason(pid, `CLI stop (${process.argv.slice(2).join(' ')})`);
  process.kill(pid, 'SIGTERM');

  // Wait up to 15s for manager to exit
  const deadline = Date.now() + 15_000;
  while (isAlive(pid)) {
    if (Date.now() > deadline) {
      console.error(color('  Timeout waiting for manager to stop, sending SIGKILL', COLORS.red));
      try { process.kill(pid, 'SIGKILL'); } catch { }
      // The killed manager could not stop its workers
      await sleep(500);
      await killFromStateFile();
      process.exit(1);
    }
    await sleep(300);
  }
  console.log(color('  xormon-manager stopped', COLORS.green));
  process.exit(0);
}

function cmdWatch(): void {
  const INTERVAL_MS = 1000;
  let lastJson = '';

  const tick = () => {
    if (!fs.existsSync(STATE_FILE)) {
      process.stdout.write('\x1b[2J\x1b[H');  // clear screen
      console.log(color('\n  xormon-manager is not running\n', COLORS.yellow));
      return;
    }
    try {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      if (raw === lastJson) return;  // no change, skip redraw
      lastJson = raw;
      const state: ManagerState = JSON.parse(raw);
      process.stdout.write('\x1b[2J\x1b[H');  // clear screen
      printStatus(state);
      const allUp = state.workers.every((w) => w.state === 'running');
      const anyCrashed = state.workers.some((w) => w.state === 'crashed');
      if (allUp) {
        console.log(color('  All services running. Press Ctrl+C to exit.\n', COLORS.green));
      } else if (anyCrashed) {
        console.log(color('  Some services crashed. Watching for changes...\n', COLORS.red));
      } else {
        console.log(color('  Starting up... watching for changes.\n', COLORS.yellow));
      }
    } catch { /* transient read during write */ }
  };

  tick();
  const timer = setInterval(tick, INTERVAL_MS);
  process.on('SIGINT', () => { clearInterval(timer); process.exit(0); });
}

function cmdStartBg(): void {
  fs.mkdirSync('logs', { recursive: true });
  fs.mkdirSync('files', { recursive: true });

  const logPath = path.resolve('logs/manager.log');
  const out = fs.openSync(logPath, 'a');
  const managerScript = path.resolve(__dirname, 'index.js');

  const child = spawn(process.execPath, [managerScript], {
    detached: true,
    stdio: ['ignore', out, out],
    cwd: process.cwd(),
  });
  child.unref();
  fs.closeSync(out);

  console.log(`Manager started in background (PID ${child.pid}), log: ${logPath}`);
}

function main(): void {
  const cmd = process.argv[2] ?? 'status';
  const name = process.argv[3];

  switch (cmd) {
    case 'status': cmdStatus(); break;
    case 'watch': cmdWatch(); break;
    case 'stop': void cmdStop(); break;
    case 'stop-service': cmdControlService('stop', name ?? ''); break;
    case 'start-service': cmdControlService('start', name ?? ''); break;
    case 'restart': cmdRestart(name ?? ''); break;
    case 'logs': cmdLogs(process.argv.slice(3)); break;
    case 'start-bg': cmdStartBg(); break;
    default:
      console.error(`Unknown command: ${cmd}`);
      console.error('Usage: node dist/process-manager/cli.js [status|watch|stop|stop-service <name>|restart <name>|logs [<name>]|start-bg]');
      process.exit(1);
  }
}

main();
