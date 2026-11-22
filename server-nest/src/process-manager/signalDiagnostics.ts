import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { XORMON_HOME } from './config';

/*
 * Who sent us a termination signal?
 *
 * Node never exposes the sender of a signal (siginfo.si_pid), so we combine two sources:
 * 1. Our own senders (xormon-manager, the CLI, a new manager replacing an old one) write a "shutdown reason"
 *    file keyed by the target PID right before they send the signal. The target reads it in its signal handler.
 * 2. When no reason file exists the signal came from outside. We log a snapshot of everything that can point
 *    to the sender: just-started processes, known "killer" commands, interactive sessions, our ancestry,
 *    systemd jobs, container markers and memory pressure.
 *
 * Kept free of Nest/TypeORM imports: it is loaded by workerPreload into every Node worker.
 */

const REASON_DIR = path.join(XORMON_HOME, 'shutdown-reasons');
const REASON_MAX_AGE_MS = 60_000;
const YOUNG_PROCESS_SEC = 15;
const MAX_LISTED = 40;
const CLK_TCK = 100;

// Executable names (/proc/<pid>/comm, max 15 chars) that typically stop or restart services
const SUSPECT_COMMANDS = new Set([
  'kill', 'pkill', 'killall', 'skill', 'timeout',
  'systemctl', 'service', 'shutdown', 'reboot', 'halt', 'poweroff', 'telinit', 'runlevel',
  'docker', 'dockerd', 'podman', 'conmon', 'kubectl', 'kubelet', 'crictl', 'containerd-shim',
  'apt', 'apt-get', 'dpkg', 'dnf', 'yum', 'rpm', 'zypper', 'unattended-upgr', 'needrestart', 'packagekitd',
  'logrotate', 'earlyoom', 'systemd-oomd', 'oomd', 'monit', 'supervisord', 'pm2', 'ansible', 'salt-minion', 'puppet',
]);
const SUSPECT_ARGS = /xormon\.sh|process-manager\/cli|update\.sh|upgrade/i;

export interface ShutdownReason {
  reason: string;
  sender: string;   // "<pid> <args>" of the process that wrote the reason, plus its ancestry
  signal: string;
  time: string;
}

interface ProcInfo {
  pid: number;
  ppid: number;
  pgrp: number;
  tty: number;
  uid: number;
  ageSec: number;
  comm: string;
  args: string;
}

const isLinux = process.platform === 'linux';

// ---------------------------------------------------------------------------------------------------------------
// Reason files (written by the sender, consumed by the target)
// ---------------------------------------------------------------------------------------------------------------

function reasonFile(pid: number): string {
  return path.join(REASON_DIR, `${pid}.json`);
}

/** Call right before sending `signal` to `pid` (or to its process group). Never throws. */
export function writeShutdownReason(pid: number | null | undefined, reason: string, signal: NodeJS.Signals = 'SIGTERM'): void {
  if (!pid) return;
  try {
    const data: ShutdownReason = { reason, sender: describeSelf(), signal, time: new Date().toISOString() };
    fs.mkdirSync(REASON_DIR, { recursive: true });
    pruneOldReasons();
    fs.writeFileSync(reasonFile(pid), JSON.stringify(data));
  } catch { /* diagnostics must never break stopping */ }
}

// Targets never delete their file (other members of the process group may still need it), so drop old ones here
function pruneOldReasons(): void {
  for (const name of fs.readdirSync(REASON_DIR)) {
    const file = path.join(REASON_DIR, name);
    try {
      if (Date.now() - fs.statSync(file).mtimeMs > REASON_MAX_AGE_MS) fs.unlinkSync(file);
    } catch { /* ignore */ }
  }
}

export function clearShutdownReason(pid: number | null | undefined): void {
  if (!pid) return;
  try { fs.unlinkSync(reasonFile(pid)); } catch { /* ignore */ }
}

/**
 * Reason written for this process, or for its process group leader (the manager signals the whole group -pgid).
 * Not deleted here: the leader would remove it before its group members read it. The manager deletes it when
 * the worker exits, other files are pruned by age.
 */
function findShutdownReason(): ShutdownReason | null {
  const own = readReason(process.pid);
  if (own) return own;
  const pgrp = isLinux ? readProc(process.pid)?.pgrp : undefined;
  return pgrp && pgrp !== process.pid ? readReason(pgrp) : null;
}

function readReason(pid: number): ShutdownReason | null {
  try {
    const file = reasonFile(pid);
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as ShutdownReason;
    if (Date.now() - Date.parse(data.time) > REASON_MAX_AGE_MS) return null; // left over from a reused PID
    return data;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// /proc helpers
// ---------------------------------------------------------------------------------------------------------------

let bootUptimeCache: number | undefined;

function uptimeSec(): number {
  try {
    return parseFloat(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]);
  } catch {
    return bootUptimeCache ?? 0;
  }
}

function readProc(pid: number, uptime = uptimeSec()): ProcInfo | null {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const close = stat.lastIndexOf(')');
    const comm = stat.slice(stat.indexOf('(') + 1, close);
    const f = stat.slice(close + 2).split(' ');
    const cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
    return {
      pid,
      ppid: parseInt(f[1], 10),
      pgrp: parseInt(f[2], 10),
      tty: parseInt(f[4], 10),
      uid: fs.statSync(`/proc/${pid}`).uid,
      ageSec: Math.max(0, Math.round(uptime - parseInt(f[19], 10) / CLK_TCK)),
      comm,
      args: cmdline.replace(/\0+$/, '').replace(/\0/g, ' '),
    };
  } catch {
    return null;
  }
}

function listProcs(): ProcInfo[] {
  const uptime = uptimeSec();
  const result: ProcInfo[] = [];
  let entries: string[] = [];
  try { entries = fs.readdirSync('/proc'); } catch { return result; }
  for (const e of entries) {
    if (!/^\d+$/.test(e)) continue;
    const p = readProc(parseInt(e, 10), uptime);
    if (p && p.args) result.push(p); // kernel threads have no cmdline
  }
  return result;
}

let userNames: Map<number, string> | undefined;

function userName(uid: number): string {
  if (!userNames) {
    userNames = new Map();
    try {
      for (const line of fs.readFileSync('/etc/passwd', 'utf8').split('\n')) {
        const [name, , id] = line.split(':');
        if (name && id) userNames.set(parseInt(id, 10), name);
      }
    } catch { /* ignore */ }
  }
  return userNames.get(uid) ?? String(uid);
}

function short(s: string, max = 160): string {
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function formatProc(p: ProcInfo, byPid?: Map<number, ProcInfo>): string {
  const parent = byPid?.get(p.ppid) ?? (isLinux ? readProc(p.ppid) : null);
  const parentText = parent ? `  <- ${parent.pid} ${parent.comm}: ${short(parent.args, 80)}` : `  <- ${p.ppid}`;
  return `pid=${p.pid} user=${userName(p.uid)} age=${p.ageSec}s ${p.tty ? 'tty ' : ''}${p.comm}: ${short(p.args)}${parentText}`;
}

/** Ancestry of a process up to PID 1, e.g. "123 node dist/main.js <- 100 node process-manager/index.js <- 1 systemd". */
function ancestry(pid: number): string {
  if (!isLinux) return `${pid} (ppid ${pid === process.pid ? process.ppid : '?'})`;
  const chain: string[] = [];
  const seen = new Set<number>();
  let current: number | undefined = pid;
  while (current && !seen.has(current) && chain.length < 12) {
    seen.add(current);
    const p = readProc(current);
    if (!p) {
      chain.push(String(current));
      break;
    }
    chain.push(`${p.pid} [${userName(p.uid)}] ${short(p.args, 100)}`);
    current = p.ppid;
  }
  return chain.join('  <-  ');
}

/** This process and its ancestors – identifies who ran a CLI command or started a stop. */
export function describeSelf(): string {
  return ancestry(process.pid);
}

function run(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, { timeout: 1500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e: any) {
    // e.g. `systemctl is-system-running` exits non-zero when degraded/stopping, the answer is still on stdout
    return (e?.stdout ?? '').toString().trim() || `(${cmd} unavailable)`;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------------------------------------------

/** Multi-line report about an incoming signal. Synchronous on purpose: it runs before async shutdown hooks. */
export function signalReport(signal: string, who: string): string {
  const lines: string[] = [];
  const reason = findShutdownReason();
  const uptime = Math.round(process.uptime());

  if (reason) {
    lines.push(`[signal-diag] ${who} PID=${process.pid} received ${signal} after ${uptime}s – sent by XorMon: ${reason.reason}`);
    lines.push(`[signal-diag]   requested by: ${reason.sender}`);
    return lines.join('\n');
  }

  lines.push(`[signal-diag] ${new Date().toISOString()} ${who} PID=${process.pid} received ${signal} after ${uptime}s – NOT sent by xormon-manager, sender is external`);
  lines.push(`[signal-diag]   ancestry: ${describeSelf()}`);
  appendExternalSnapshot(lines, process.pid, `own rss=${Math.round(process.memoryUsage().rss / 1048576)}MB`);
  return lines.join('\n');
}

/**
 * Report written by the manager when a worker died on a signal the manager did not send. Covers workers that
 * cannot report themselves (Perl, Python, Go, ts-node via interpreter) and SIGKILL, which nobody can catch.
 */
export function workerSignalExitReport(who: string, pid: number | null | undefined, signal: string, ranForSec: number): string {
  const lines: string[] = [];
  lines.push(`[signal-diag] ${new Date().toISOString()} ${who} PID=${pid ?? '?'} was killed by ${signal} after ${ranForSec}s – NOT sent by xormon-manager, sender is external`);
  if (signal === 'SIGKILL') {
    lines.push('[signal-diag]   SIGKILL is usually the kernel OOM killer – check: journalctl -k | grep -iE "out of memory|oom" (or dmesg -T)');
  }
  appendExternalSnapshot(lines, pid ?? -1);
  return lines.join('\n');
}

/** Everything that can point to an external sender: recent/suspicious processes, sessions, systemd, memory. */
function appendExternalSnapshot(lines: string[], excludePid: number, extraMemory = ''): void {
  if (!isLinux) return;

  try {
    const procs = listProcs();
    const byPid = new Map(procs.map((p) => [p.pid, p]));

    const young = procs.filter((p) => p.ageSec <= YOUNG_PROCESS_SEC && p.pid !== excludePid && p.pid !== process.pid).sort((a, b) => a.ageSec - b.ageSec);
    const suspects = procs.filter((p) => !young.includes(p) && (SUSPECT_COMMANDS.has(p.comm) || SUSPECT_ARGS.test(p.args)));
    const interactive = procs.filter((p) => p.tty !== 0 && !young.includes(p) && !suspects.includes(p));

    const section = (title: string, list: ProcInfo[]) => {
      lines.push(`[signal-diag]   ${title}: ${list.length === 0 ? 'none' : ''}`);
      list.slice(0, MAX_LISTED).forEach((p) => lines.push(`[signal-diag]     ${formatProc(p, byPid)}`));
      if (list.length > MAX_LISTED) lines.push(`[signal-diag]     … ${list.length - MAX_LISTED} more`);
    };
    section(`processes started in the last ${YOUNG_PROCESS_SEC}s`, young);
    section('running service/package/kill tools', suspects);
    section('processes with a terminal (logged-in users)', interactive);
  } catch (e: any) {
    lines.push(`[signal-diag]   process snapshot failed: ${e?.message ?? e}`);
  }

  // systemd: is the whole OS going down, or is a stop/restart job queued for our unit?
  try {
    const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8').trim().split('\n').pop() ?? '';
    lines.push(`[signal-diag]   cgroup: ${cgroup}`);
    if (/docker|kubepods|containerd|libpod|lxc/.test(cgroup) || fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv')) {
      lines.push('[signal-diag]   running in a container – SIGTERM usually comes from `docker stop`/`podman stop`/Kubernetes (check its events)');
    }
  } catch { /* ignore */ }
  if (fs.existsSync('/run/systemd/system')) {
    lines.push(`[signal-diag]   systemctl is-system-running: ${run('systemctl', ['is-system-running'])}`);
    const jobs = run('systemctl', ['list-jobs', '--no-pager', '--no-legend']);
    lines.push(`[signal-diag]   systemd jobs: ${jobs ? jobs.split('\n').slice(0, 10).join(' | ') : 'none'}`);
  }

  // Memory pressure (earlyoom & co. send SIGTERM before SIGKILL)
  try {
    const avail = fs.readFileSync('/proc/meminfo', 'utf8').match(/^MemAvailable:\s+(\d+)/m)?.[1];
    const psi = fs.existsSync('/proc/pressure/memory') ? fs.readFileSync('/proc/pressure/memory', 'utf8').split('\n')[0] : 'n/a';
    lines.push(`[signal-diag]   memory: available=${avail ? Math.round(parseInt(avail, 10) / 1024) : '?'}MB total=${Math.round(os.totalmem() / 1048576)}MB ${extraMemory ? extraMemory + ', ' : ''}PSI ${psi}, load ${os.loadavg().map((l) => l.toFixed(2)).join(' ')}`);
  } catch { /* ignore */ }

  lines.push('[signal-diag]   exact sender PID is visible only to the kernel – to record it, enable: auditctl -a always,exit -F arch=b64 -S kill,tkill,tgkill -F a1=15 -k sigterm');
}

// Only SIGTERM: a listener overrides an inherited SIG_IGN (nohup, `cmd &`), so adding SIGINT/SIGHUP could make
// workers die on signals they ignore today. Nest workers handle SIGINT/SIGHUP themselves anyway.
const DIAG_SIGNALS: NodeJS.Signals[] = ['SIGTERM'];

/**
 * Logs a report when a worker receives SIGTERM. Installed from workerPreload, i.e. before the app
 * registers its own handlers, so the report is written before Nest starts closing the app.
 * If the app has no handler of its own, the default action (terminate) is preserved by re-raising the signal.
 */
export function installSignalDiagnostics(who: string): void {
  if (isLinux) bootUptimeCache = uptimeSec();
  let reported = false;
  for (const signal of DIAG_SIGNALS) {
    const listener = () => {
      if (!reported) {
        reported = true;
        try {
          process.stderr.write(signalReport(signal, who) + '\n');
        } catch { /* ignore */ }
      }
      if (process.listenerCount(signal) === 1) {
        // Nobody else handles it (or Nest already removed its handler and re-raised it): terminate as by default
        process.removeListener(signal, listener);
        process.kill(process.pid, signal);
      }
    };
    process.on(signal, listener);
  }
}
