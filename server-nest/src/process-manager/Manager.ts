import * as fs from 'fs';
import * as path from 'path';
import { IpcRequest, IpcWorkerEvent, ManagerState, WorkerDefinition } from './types';
import { WorkerProcess } from './WorkerProcess';
import { IpcRouter } from './IpcRouter';
import { CMD_FILE, LOCK_FILE, MANAGER_LOG_FILE, STATE_FILE } from './config';
import { signalReport, writeShutdownReason } from './signalDiagnostics';

export class Manager {
  private workers: WorkerProcess[] = [];
  private router = new IpcRouter();
  private shuttingDown = false;
  private startedAt = new Date().toISOString();
  private nextProcessId = 0;
  // IPC routes are counted and logged as a summary once a minute; XORMON_PM_DEBUG=1 logs every message
  private readonly logEveryRoute = process.env.XORMON_PM_DEBUG === '1';
  private routeCounts = new Map<string, number>();

  async start(definitions: WorkerDefinition[]): Promise<void> {
    this.writeLock();
    this.setupSignalHandlers();
    this.cleanupStaleWorkers();

    for (const def of definitions) {
      for (let i = 0; i < def.instances; i++) {
        this.workers.push(this.createWorker(def, i));
      }
    }
    this.router.setWorkers(this.workers);
    this.persistState();
    setInterval(() => this.persistState(), 30_000);
    setInterval(() => this.flushRouteStats(), ROUTE_STATS_INTERVAL_MS);

    for (let i = 0; i < this.workers.length; i++) {
      this.workers[i].start();
      if (i < this.workers.length - 1) {
        await sleep(200);
      }
    }

    console.log(`[Manager] Started ${this.workers.length} services`);
  }

  registerDynamic(def: WorkerDefinition, requestedBy = 'unknown'): void {
    this.stopAndRemoveByName(def.name, `service '${def.name}' re-registered by ${requestedBy}`).then(() => {
      for (let i = 0; i < def.instances; i++) {
        const worker = this.createWorker(def, i);
        this.workers.push(worker);
        worker.start();
      }
      this.syncRouter();
    });
  }

  async stopWorker(name: string, reason: string): Promise<void> {
    const targets = this.workers.filter((w) => w.name === name);
    await Promise.all(targets.map((w) => w.stop(reason)));
    this.persistState();
  }

  async deleteWorker(name: string, reason: string): Promise<void> {
    await this.stopAndRemoveByName(name, reason);
  }

  async restartWorker(name: string, reason: string): Promise<void> {
    const targets = this.workers.filter((w) => w.name === name);
    await Promise.all(targets.map((w) => w.restart(reason)));
    this.persistState();
  }

  scaleWorker(name: string, count: number): void {
    const existing = this.workers.filter((w) => w.name === name);
    if (existing.length === 0) return;
    const def = existing[0].getDefinition();

    if (count > existing.length) {
      for (let i = existing.length; i < count; i++) {
        const worker = this.createWorker(def, i);
        this.workers.push(worker);
        worker.start();
      }
    } else if (count < existing.length) {
      const toRemove = existing.slice(count);
      toRemove.forEach((w) => w.stop(`scaled down to ${count} instance(s)`));
      this.workers = this.workers.filter((w) => !toRemove.includes(w));
    }
    this.syncRouter();
  }

  getStatus(name?: string) {
    const list = name ? this.workers.filter((w) => w.name === name) : this.workers;
    return list.map((w) => w.getInfo());
  }

  private createWorker(def: WorkerDefinition, workerIndex: number): WorkerProcess {
    const processId = this.nextProcessId++;
    return new WorkerProcess(
      def,
      processId,
      workerIndex,
      (worker, msg) => this.handleWorkerMessage(worker, msg),
      (worker) => {
        this.persistState();
        if (worker.currentState === 'running') {
          const event: IpcWorkerEvent = {
            type: 'event',
            event: 'online',
            name: worker.name,
            instanceId: worker.instanceId,
            pid: worker.pid,
          };
          this.router.broadcast(event);
        }
      },
    );
  }

  private handleWorkerMessage(worker: WorkerProcess, msg: any): void {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'route') {
      const action = msg.data?.action ?? '?';
      if (this.logEveryRoute) {
        console.log(`[Manager] route: ${worker.name}[${worker.instanceId}] → ${msg.target} { action: ${action} }`);
      } else {
        const key = `${worker.name} → ${msg.target} ${action}`;
        this.routeCounts.set(key, (this.routeCounts.get(key) ?? 0) + 1);
      }
      this.router.routeToWorkers(msg.target, msg.data);
    } else if (msg.type === 'request') {
      this.handleRequest(worker, msg as IpcRequest);
    }
  }

  private handleRequest(worker: WorkerProcess, req: IpcRequest): void {
    const requestedBy = `IPC '${req.method}' from ${worker.name}[${worker.instanceId}] PID=${worker.pid}`;
    let result: unknown;
    let error: string | undefined;

    try {
      switch (req.method) {
        case 'describe':
          result = this.getStatus(req.name);
          break;
        case 'list':
          result = this.getStatus();
          break;
        case 'start': {
          const targets = this.workers.filter((w) => w.name === req.name);
          targets.filter((w) => w.currentState !== 'running' && w.currentState !== 'starting')
                 .forEach((w) => w.restart(requestedBy).catch(console.error));
          result = true;
          break;
        }
        case 'register':
          if (req.data) this.registerDynamic(req.data as WorkerDefinition, requestedBy);
          result = true;
          break;
        case 'stop':
          this.stopWorker(req.name!, requestedBy).catch(console.error);
          result = true;
          break;
        case 'delete':
          this.deleteWorker(req.name!, requestedBy).catch(console.error);
          result = true;
          break;
        case 'restart':
          this.restartWorker(req.name!, requestedBy).catch(console.error);
          result = true;
          break;
        case 'scale':
          this.scaleWorker(req.name!, req.count!);
          result = true;
          break;
        case 'alive': {
          const instanceId = (req.data as any)?.instanceId;
          const w = this.workers.find((w) => w.instanceId === instanceId);
          result = w !== undefined && w.currentState !== 'stopped' && w.currentState !== 'failed';
          break;
        }
        default:
          error = `Unknown method: ${req.method}`;
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    this.router.respond(worker, { type: 'response', id: req.id, result, error });
  }

  private async stopAndRemoveByName(name: string, reason: string): Promise<void> {
    const targets = this.workers.filter((w) => w.name === name);
    if (targets.length === 0) return;
    await Promise.all(targets.map((w) => w.stop(reason)));
    this.workers = this.workers.filter((w) => w.name !== name);
    this.syncRouter();
  }

  private syncRouter(): void {
    this.router.setWorkers(this.workers);
    this.persistState();
  }

  private async shutdown(signal: NodeJS.Signals): Promise<void> {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    // Who stopped the manager: the CLI/new manager leave a reason file, anything else gets an external snapshot
    console.warn(signalReport(signal, 'xormon-manager'));
    this.flushRouteStats();
    console.log('[Manager] Shutting down...');
    await Promise.all(this.workers.map((w) => w.stop(`xormon-manager is shutting down (received ${signal})`)));
    this.removeLock();
    console.log('[Manager] All services stopped');
    process.exit(0);
  }

  private flushRouteStats(): void {
    if (this.routeCounts.size === 0) return;
    const summary = [...this.routeCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => `${key} ×${count}`)
      .join(', ');
    this.routeCounts.clear();
    console.log(`[Manager] IPC routes (last ${ROUTE_STATS_INTERVAL_MS / 1000}s): ${summary}`);
  }

  private setupSignalHandlers(): void {
    process.on('SIGTERM', () => this.shutdown('SIGTERM'));
    process.on('SIGINT', () => this.shutdown('SIGINT'));
    process.on('SIGUSR1', () => this.handleCliCommand());
    process.on('uncaughtException', (err) => {
      console.error('[Manager] Uncaught exception:', err);
    });
  }

  private handleCliCommand(): void {
    try {
      const raw = fs.readFileSync(CMD_FILE, 'utf8');
      fs.unlinkSync(CMD_FILE);
      const cmd: { action: string; name: string; by?: string } = JSON.parse(raw);
      if (!cmd.action || !cmd.name) return;
      const requestedBy = `CLI '${cmd.action} ${cmd.name}' run by ${cmd.by ?? 'unknown'}`;
      if (cmd.action === 'stop') {
        console.log(`[Manager] CLI: stopping '${cmd.name}' (by ${cmd.by ?? 'unknown'})`);
        this.stopWorker(cmd.name, requestedBy).catch(console.error);
      } else if (cmd.action === 'restart' || cmd.action === 'start') {
        console.log(`[Manager] CLI: ${cmd.action}ing '${cmd.name}' (by ${cmd.by ?? 'unknown'})`);
        this.restartWorker(cmd.name, requestedBy).catch(console.error);
      }
    } catch { /* no cmd file or invalid JSON */ }
  }

  private cleanupStaleWorkers(): void {
    if (!fs.existsSync(STATE_FILE)) return;
    try {
      const state: ManagerState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      for (const worker of state.workers) {
        if (worker.pid) {
          try {
            process.kill(worker.pid, 0);
            // Process still alive — it's a stale worker from previous run
            console.log(`[Manager] Killing stale service ${worker.name}[${worker.instanceId}] PID=${worker.pid}`);
            writeShutdownReason(worker.pid, `stale service left by a previous xormon-manager (${state.managerPid}), killed by the new manager on startup`);
            // Workers are started as process-group leaders (detached:true), so -pid kills any subprocesses they spawned too.
            try { process.kill(-worker.pid, 'SIGTERM'); } catch { process.kill(worker.pid, 'SIGTERM'); }
          } catch {
            // Process already dead — nothing to do
          }
        }
      }
    } catch {
      // Corrupted state file — ignore
    }
  }

  private writeLock(): void {
    fs.mkdirSync(path.dirname(LOCK_FILE), { recursive: true });
    fs.writeFileSync(LOCK_FILE, String(process.pid));
  }

  private removeLock(): void {
    try { fs.unlinkSync(LOCK_FILE); } catch { /* ignore */ }
    try { fs.unlinkSync(STATE_FILE); } catch { /* ignore */ }
  }

  private readTotalCpuTime(): number | undefined {
    if (process.platform !== 'linux') return undefined;
    const CLK_TCK = 100; // standard on all modern Linux kernels
    let ticks = 0;
    const pids = [process.pid, ...this.workers.map((w) => w.pid).filter((p): p is number => p !== null)];
    for (const pid of pids) {
      try {
        const fields = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(' ');
        ticks += parseInt(fields[13], 10) + parseInt(fields[14], 10);
      } catch { /* process may have exited */ }
    }
    return ticks / CLK_TCK;
  }

  private persistState(): void {
    const state: ManagerState = {
      managerPid: process.pid,
      startedAt: this.startedAt,
      managerLogFile: MANAGER_LOG_FILE,
      nodeEnv: process.env.NODE_ENV,
      workers: this.workers.map((w) => w.getInfo()),
      totalCpuSeconds: this.readTotalCpuTime(),
    };
    try {
      fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
      fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(state, null, 2));
      fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
      if (!fs.existsSync(LOCK_FILE)) this.writeLock();
    } catch { /* non-critical */ }
  }
}

const ROUTE_STATS_INTERVAL_MS = 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
