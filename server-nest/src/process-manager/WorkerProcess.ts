import type { Worker as ClusterWorker } from 'cluster';
import { ChildProcess, fork, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { IpcMessage, WorkerDefinition, WorkerInfo, WorkerState } from './types';
import { LogWriter } from './LogWriter';
import { clearShutdownReason, workerSignalExitReport, writeShutdownReason } from './signalDiagnostics';

export type WorkerMessageHandler = (worker: WorkerProcess, msg: IpcMessage) => void;
export type WorkerStateHandler = (worker: WorkerProcess) => void;

const WORKER_PRELOAD = path.join(__dirname, 'workerPreload.js');

export function inheritedEnv(definition: WorkerDefinition, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const drop = definition.dropInheritedEnv ?? [];
  return Object.fromEntries(Object.entries(base).filter(([key]) => !drop.some((prefix) => key.startsWith(prefix))));
}

export class WorkerProcess {
  readonly name: string;
  readonly instanceId: number;    // globally unique process ID
  readonly workerIndex: number;   // per-service 0-based index (master = 0)

  private readonly definition: WorkerDefinition;
  private handle: ChildProcess | null = null;
  private clusterHandle: ClusterWorker | null = null;
  private logger: LogWriter;
  private state: WorkerState = 'pending';
  private restarts = 0;
  private consecutiveRestarts = 0;
  private startedAt: number | null = null;
  private restartTimer: NodeJS.Timeout | null = null;
  private isStopping = false;
  private reportsOwnSigterm = false; // Node worker with workerPreload – logs its own [signal-diag] on SIGTERM

  private watchers: fs.FSWatcher[] = [];
  private watchDebounce: NodeJS.Timeout | null = null;

  private readonly onMessage: WorkerMessageHandler;
  private readonly onStateChange: WorkerStateHandler;

  constructor(
    definition: WorkerDefinition,
    instanceId: number,
    workerIndex: number,
    onMessage: WorkerMessageHandler,
    onStateChange: WorkerStateHandler,
  ) {
    this.name = definition.name;
    this.instanceId = instanceId;
    this.workerIndex = workerIndex;
    this.definition = definition;
    this.onMessage = onMessage;
    this.onStateChange = onStateChange;
    const forwardToStdout = process.env.XORMON_LOG_STDOUT === '1';
    const isCluster = definition.execMode === 'cluster';
    this.logger = new LogWriter(
      WorkerProcess.instanceLog(definition.logFile, workerIndex, isCluster),
      WorkerProcess.instanceLog(definition.errorLogFile, workerIndex, isCluster),
      definition.logTimestamp ?? true,
      forwardToStdout ? process.stdout as NodeJS.WriteStream : undefined,
      forwardToStdout ? process.stderr as NodeJS.WriteStream : undefined,
      forwardToStdout ? `[${definition.name}${definition.execMode === 'cluster' ? `:${workerIndex}` : ''}] ` : '',
    );
  }

  start(): void {
    if (this.isStopping) return;
    this.logger.open();
    this.setState('starting');

    const logFile      = WorkerProcess.instanceLog(this.definition.logFile, this.workerIndex, this.definition.execMode === 'cluster');
    const errorLogFile = WorkerProcess.instanceLog(this.definition.errorLogFile, this.workerIndex, this.definition.execMode === 'cluster');
    const env: NodeJS.ProcessEnv = {
      ...inheritedEnv(this.definition),
      XORMON_PROCESS_ID: String(this.instanceId),
      XORMON_WORKER_INDEX: String(this.workerIndex),
      XORMON_WORKER_NAME: this.name,
      // PM2 compatibility — some Perl/Python scripts read these
      pm_out_log_path: logFile,
      pm_err_log_path: errorLogFile,
      ...this.definition.env,
    };

    const scriptPath = path.resolve(this.definition.script);
    const cwd = this.definition.cwd ? path.resolve(this.definition.cwd) : process.cwd();
    const execArgv = [
      ...(process.env.NODE_ENV !== 'production' ? ['--trace-warnings'] : []),
      '--require', WORKER_PRELOAD,
    ];

    // Only fork()/cluster workers get WORKER_PRELOAD (interpreter-spawned ones, incl. ts-node, do not)
    this.reportsOwnSigterm = this.definition.execMode === 'cluster' || (!this.definition.interpreter && scriptPath.endsWith('.js'));
    if (this.definition.execMode === 'cluster') {
      this.startCluster(scriptPath, env, cwd, execArgv);
    } else if (this.definition.interpreter) {
      if (path.isAbsolute(this.definition.interpreter) && !fs.existsSync(this.definition.interpreter)) {
        this.logger.write(`[ERROR] Interpreter not found: ${this.definition.interpreter}\n`, true);
        this.setState('failed');
        this.logger.close();
        return;
      }
      const interpreterArgs = this.definition.interpreterArgs
        ? this.definition.interpreterArgs.split(' ').filter(Boolean)
        : [];
      this.handle = spawn(this.definition.interpreter, [...interpreterArgs, scriptPath], {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true
      });
      this.attachHandleListeners();
    } else if (scriptPath.endsWith('.js')) {
      // Node.js script — fork() for IPC channel
      this.handle = fork(scriptPath, [], {
        cwd,
        env,
        execArgv,
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        detached: true
      });
      this.attachHandleListeners();
    } else {
      // Native executable (Go binary, etc.) — spawn directly
      this.handle = spawn(scriptPath, [], {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true
      });
      this.attachHandleListeners();
    }

    if (this.definition.watchPaths?.length && this.watchers.length === 0) {
      this.startWatchers();
    }
  }

  private startCluster(scriptPath: string, env: NodeJS.ProcessEnv, cwd: string, execArgv: string[] = []): void {
    // setupPrimary is global state — only safe because workers start sequentially (200ms apart)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const clusterModule = require('cluster') as { setupPrimary(s: any): void; fork(e?: any): ClusterWorker };
    clusterModule.setupPrimary({ exec: scriptPath, silent: true, cwd, execArgv });
    const worker = clusterModule.fork(env);
    this.clusterHandle = worker;
    this.handle = worker.process as ChildProcess;

    this.startedAt = Date.now();
    worker.process.stdout?.on('data', (chunk: Buffer) => this.logger.write(chunk, false));
    worker.process.stderr?.on('data', (chunk: Buffer) => this.logger.write(chunk, true));
    worker.on('message', (msg: IpcMessage) => this.onMessage(this, msg));

    let done = false;
    const finish = (code: number | null, signal: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(startupTimer);
      this.handleExit(code, signal);
    };
    const startupTimer = setTimeout(() => {
      if (this.state === 'starting') {
        this.logger.write('[ERROR] cluster startup timeout\n', true);
        finish(null, null);
      }
    }, 30_000);

    worker.once('online', () => {
      clearTimeout(startupTimer);
      this.setState('running');
    });
    worker.once('exit', (code, signal) => finish(code ?? null, signal ?? null));
    worker.process.once('error', (err) => {
      this.logger.write(`[ERROR] ${err.message}\n`, true);
      finish(null, null);
    });
  }

  private attachHandleListeners(): void {
    const h = this.handle!;
    this.startedAt = Date.now();
    h.stdout?.on('data', (chunk: Buffer) => this.logger.write(chunk, false));
    h.stderr?.on('data', (chunk: Buffer) => this.logger.write(chunk, true));
    if (h.channel) {
      h.on('message', (msg: IpcMessage) => this.onMessage(this, msg));
    }

    let done = false;
    const finish = (code: number | null, signal: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(startupTimer);
      this.handleExit(code, signal);
    };
    const startupTimer = setTimeout(() => {
      if (this.state === 'starting') {
        this.logger.write('[ERROR] startup timeout\n', true);
        finish(null, null);
      }
    }, 30_000);

    h.once('spawn', () => {
      clearTimeout(startupTimer);
      this.setState('running');
    });
    h.once('exit', (code, signal) => finish(code, signal));
    h.once('error', (err) => {
      this.logger.write(`[ERROR] ${err.message}\n`, true);
      finish(null, null);
    });
  }

  send(msg: unknown): boolean {
    if (this.state !== 'running') return false;
    if (this.clusterHandle) {
      return this.clusterHandle.send(msg as any);
    }
    if (this.handle?.channel) {
      return this.handle.send(msg as any);
    }
    return false;
  }

  private startWatchers(): void {
    for (const watchPath of this.definition.watchPaths!) {
      this.watchDir(path.resolve(watchPath));
    }
    console.log(`[Manager] ${this.name}[${this.instanceId}] watching ${this.definition.watchPaths!.join(', ')}`);
  }

  private watchDir(dir: string): void {
    if (this.definition.watchExclude?.includes(path.basename(dir))) return;
    try {
      // Watch directory for file creation/deletion (fires on all platforms)
      this.watchers.push(fs.watch(dir, (_, filename) => {
        if (filename && !this.definition.watchExclude?.includes(filename)) this.debounceRestart(path.join(dir, filename));
      }));
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          this.watchDir(full);
        } else if (entry.isFile()) {
          // Watch individual files for modifications (required on Linux — directory watch
          // does not fire for in-place file modifications via inotify)
          this.watchers.push(fs.watch(full, () => this.debounceRestart(full)));
        }
      }
    } catch { /* path doesn't exist yet */ }
  }

  private lastWatchRestart = 0;
  private lastChangedFile: string | undefined;

  private debounceRestart(filename?: string): void {
    if (filename) this.lastChangedFile = filename;
    if (this.watchDebounce) clearTimeout(this.watchDebounce);
    this.watchDebounce = setTimeout(() => {
      this.watchDebounce = null;
      if (this.isStopping) return;
      // After a restart, ignore trailing editor events (temp file renames, atomic writes, etc.)
      if (Date.now() - this.lastWatchRestart < 3000) return;
      this.lastWatchRestart = Date.now();
      console.log(`[Manager] ${this.name}[${this.instanceId}] file change detected, restarting`);
      // stopProcess() keeps watchers alive — they are not re-registered on start()
      this.stopProcess(`restart – watched file changed (${this.lastChangedFile ?? '?'})`).then(() => {
        this.isStopping = false;
        this.start();
      });
    }, 3000);
  }

  private closeWatchers(): void {
    for (const w of this.watchers) {
      try { w.close(); } catch { /* ignore */ }
    }
    this.watchers = [];
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce);
      this.watchDebounce = null;
    }
  }

  // Worker was started with detached:true, making it a process-group leader (pgid === pid).
  private killGroup(signal: NodeJS.Signals): void {
    const pid = this.handle?.pid;
    if (!pid) return;
    try {
      process.kill(-pid, signal);
    } catch {
      try { this.handle?.kill(signal); } catch { /* already dead */ }
    }
  }

  private stopProcess(reason: string): Promise<void> {
    this.isStopping = true;
    this.clearRestartTimer();
    return new Promise((resolve) => {
      if (!this.handle || this.state === 'stopped') {
        this.setState('stopped');
        resolve();
        return;
      }
      this.setState('stopping');
      const pid = this.handle.pid;
      console.log(`[Manager] ${this.name}[${this.instanceId}] PID=${pid} stopping (SIGTERM): ${reason}`);
      // Read by the worker's signal handler (signalDiagnostics) so it can log why it is being stopped
      writeShutdownReason(pid, reason);
      const killTimeout = setTimeout(() => {
        console.log(`[Manager] ${this.name}[${this.instanceId}] PID=${pid} did not exit within 10s, sending SIGKILL`);
        this.killGroup('SIGKILL');
        resolve();
      }, 10_000);
      this.handle.once('exit', () => {
        clearTimeout(killTimeout);
        resolve();
      });
      if (this.clusterHandle) {
        this.clusterHandle.kill('SIGTERM');
      } else {
        this.killGroup('SIGTERM');
      }
    });
  }

  stop(reason: string): Promise<void> {
    this.closeWatchers();
    return this.stopProcess(reason);
  }

  restart(reason: string): Promise<void> {
    return this.stopProcess(`restart – ${reason}`).then(() => {
      this.isStopping = false;
      this.consecutiveRestarts = 0;
      this.start();
    });
  }

  getInfo(): WorkerInfo {
    return {
      name: this.name,
      instanceId: this.instanceId,
      workerIndex: this.workerIndex,
      pid: this.handle?.pid ?? null,
      script: this.definition.script,
      state: this.state,
      restarts: this.restarts,
      startedAt: this.startedAt,
      cpuSeconds: WorkerProcess.readCpuSeconds(this.handle?.pid ?? null),
      logFile: WorkerProcess.instanceLog(this.definition.logFile, this.workerIndex, this.definition.execMode === 'cluster'),
      errorLogFile: WorkerProcess.instanceLog(this.definition.errorLogFile, this.workerIndex, this.definition.execMode === 'cluster'),
    };
  }

  private static readCpuSeconds(pid: number | null): number | undefined {
    if (process.platform !== 'linux' || !pid) return undefined;
    try {
      const fields = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ');
      return (parseInt(fields[13], 10) + parseInt(fields[14], 10)) / 100;
    } catch {
      return undefined;
    }
  }

  private static instanceLog(base: string, workerIndex: number, isCluster = false): string {
    if (!isCluster) return base;
    const dot = base.lastIndexOf('.');
    if (dot === -1) return `${base}-${workerIndex}`;
    return `${base.slice(0, dot)}-${workerIndex}${base.slice(dot)}`;
  }

  getDefinition(): WorkerDefinition {
    return this.definition;
  }

  get currentState(): WorkerState {
    return this.state;
  }

  get pid(): number | null {
    return this.handle?.pid ?? null;
  }

  private handleExit(code: number | null, signal: string | null): void {
    const pid = this.handle?.pid;
    clearShutdownReason(pid); // in case the worker died before reading it
    this.handle = null;
    this.clusterHandle = null;
    const ranFor = this.startedAt !== null ? Date.now() - this.startedAt : 0;
    this.startedAt = null;

    if (this.isStopping) {
      this.setState('stopped');
      this.logger.close();
      return;
    }

    // Killed by a signal the manager did not send – log who could have sent it
    if (signal) {
      const who = `${this.name}[${this.instanceId}]`;
      if (this.reportsOwnSigterm && signal === 'SIGTERM') {
        console.log(`[Manager] ${who} PID=${pid} got an external SIGTERM – see [signal-diag] in ${this.getInfo().errorLogFile}`);
      } else {
        console.log(workerSignalExitReport(who, pid, signal, Math.round(ranFor / 1000)));
      }
    }

    const stableThreshold = this.definition.restartResetAfter ?? 60 * 60_000;
    if (stableThreshold > 0 && ranFor >= stableThreshold) {
      this.consecutiveRestarts = 0;
    }
    this.restarts++;
    this.consecutiveRestarts++;
    const max = this.definition.maxRestarts ?? 20;
    if (max !== -1 && this.consecutiveRestarts >= max) {
      console.log(`[Manager] ${this.name}[${this.instanceId}] reached max consecutive restarts (${max}), giving up`);
      this.setState('failed');
      this.logger.close();
      return;
    }

    this.setState('crashed');
    console.log(`[Manager] ${this.name}[${this.instanceId}] exited (code=${code} signal=${signal}), restart in ${this.definition.restartDelay}ms (#${this.restarts})`);

    this.restartTimer = setTimeout(() => {
      if (!this.isStopping) this.start();
    }, this.definition.restartDelay);
  }

  private setState(state: WorkerState): void {
    this.state = state;
    this.onStateChange(this);
  }

  private clearRestartTimer(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }
}
