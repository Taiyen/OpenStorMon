import * as path from 'path';
import { AlertWS, WebsocketGrafanaData, WebsocketLicenseData, WebsocketSessionTimeoutData } from "@xormon/common/websocketMessage.dto";
import { WorkerInfo } from '../../process-manager/types';

export interface ServiceDefinition {
  name: string;
  script: string;
  cwd?: string;
  error_file: string;
  out_file: string;
  interpreter?: string;
  log_date_format?: string;
  interpreter_args?: string;
  restart_delay?: number;
  env?: {};
  watch_paths?: string[];
  watch_exclude?: string[];
}

export interface ServiceInfo {
  active: boolean;
  pid: number | null;
  version: string;
}

export interface ProcessMessage {
  id: string;
  type: string;
  data: ProcessMessageData | ProcessTaskMessageData;
  topic: string;
}

export interface ProcessMessageData {
  action: string;
  data?: WebsocketLicenseData | WebsocketGrafanaData | WebsocketSessionTimeoutData | AlertWS;
  userId?: number;
  excludeWsToken?: string;
}

export interface ProcessTaskMessageData extends ProcessMessageData {
  taskPayload: any;
  taskType: string;
  number_of_items?: number;
}

const IPC_TIMEOUT = 10_000;
let _requestCounter = 0;
let _ipcListenerAttached = false;

interface PendingRequest {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

const _pending = new Map<string, PendingRequest>();
const _routeHandlers = new Map<string, (data: ProcessMessageData) => void>();

function ensureIpcListener(): void {
  if (_ipcListenerAttached) return;
  _ipcListenerAttached = true;
  process.on('message', (msg: any) => {
    if (msg?.type === 'response' && msg.id) {
      const req = _pending.get(msg.id);
      if (req) {
        clearTimeout(req.timer);
        _pending.delete(msg.id);
        if (msg.error) req.reject(new Error(msg.error));
        else req.resolve(msg.result);
      }
    } else if (msg?.type === 'event' && msg.event === 'online') {
      process.emit('xormon:worker:online' as any, msg);
    } else if (msg?.data?.action) {
      const handler = _routeHandlers.get(msg.data.action);
      if (handler) handler(msg.data as ProcessMessageData);
    }
  });
}

function nextId(): string {
  return `pm_${process.pid}_${++_requestCounter}`;
}

function ipcRequest<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!process.send) {
      reject(new Error('No IPC channel — not running under xormon-manager'));
      return;
    }

    ensureIpcListener();

    const id = nextId();
    const timer = setTimeout(() => {
      _pending.delete(id);
      reject(new Error(`IPC timeout for method '${method}'`));
    }, IPC_TIMEOUT);

    _pending.set(id, { resolve, reject, timer });
    process.send({ type: 'request', id, method, ...params });
  });
}

const EMPTY_INFO: ServiceInfo = {
  active: false,
  pid: null,
  version: null,
};

export class PM {

  static async describeService(name: string): Promise<ServiceInfo> {
    if (!PM.isRunning()) return EMPTY_INFO;
    const infos = await ipcRequest<WorkerInfo[]>('describe', { name });
    const running = infos?.find((i) => i.state === 'running');
    if (!running) return EMPTY_INFO;
    return {
      active: true,
      pid: running.pid,
      version: process.version,
    };
  }

  static async startService(service: string): Promise<void> {
    if (!PM.isRunning()) return;
    await ipcRequest('start', { name: service });
  }

  static async stopService(service: string): Promise<void> {
    if (!PM.isRunning()) return;
    await ipcRequest('stop', { name: service });
  }

  static async restartService(service: string): Promise<void> {
    if (!PM.isRunning()) return;
    await ipcRequest('restart', { name: service });
  }

  static async deleteService(service: string): Promise<void> {
    if (!PM.isRunning()) return;
    await ipcRequest('delete', { name: service });
  }

  static async listServices(): Promise<WorkerInfo[]> {
    if (!PM.isRunning()) return [];
    return await ipcRequest<WorkerInfo[]>('list') ?? [];
  }

  static async describeServiceCall(name: string): Promise<WorkerInfo[]> {
    if (!PM.isRunning()) return [];
    return await ipcRequest<WorkerInfo[]>('describe', { name }) ?? [];
  }

  static async subscribeRestartListener() {
    if (!process.send) return true;
    ensureIpcListener();
    return true;
  }

  static onAction(action: string, handler: (data: ProcessMessageData) => void): void {
    ensureIpcListener();
    _routeHandlers.set(action, handler);
  }

  static async registerService(data: ServiceDefinition) {
    if (!PM.isRunning()) return;
    await ipcRequest('register', { data: PM.toWorkerDefinition(data) });
  }

  static async getProcessId(name: string): Promise<number[]> {
    if (!PM.isRunning()) return [];
    const infos = await ipcRequest<WorkerInfo[]>('describe', { name });
    return (infos ?? []).map((i) => i.instanceId);
  }

  static isRunning(): boolean {
    return process.env.XORMON_PROCESS_ID !== undefined;
  }

  static isMasterBackend(): boolean {
    return process.env.XORMON_WORKER_NAME === 'backend' && process.env.XORMON_WORKER_INDEX === '0';
  }

  static async shouldILive(): Promise<boolean> {
    if (!PM.isRunning()) return true;
    const instanceId = Number(process.env.XORMON_PROCESS_ID);
    if (Number.isNaN(instanceId)) return true;
    try {
      const alive = await ipcRequest<boolean>('alive', { data: { instanceId } });
      if (!alive) {
        console.log(`[PM] shouldILive: instanceId ${instanceId} not found in manager, exiting`);
        process.exit(1);
      }
      return true;
    } catch {
      // IPC failed (manager gone/busy) — stay alive
      return true;
    }
  }

  static async commitSuicide(): Promise<void> {
    console.error('[PM] commitSuicide — exiting');
    process.exit(1);
  }

  static async sendMessage(processName: string, data: ProcessMessageData | ProcessTaskMessageData): Promise<void> {
    if (!PM.isRunning() || !process.send) {
      // no manager to route through, so this process holds whatever handles the action
      _routeHandlers.get(data.action)?.(data);
      return;
    }
    process.send({ type: 'route', target: processName, data });
  }

  static parseMessage(message: ProcessMessage): ProcessMessageData {
    return message.data;
  }

  static parseMessageTask(message: ProcessMessage): ProcessTaskMessageData {
    return message.data as ProcessTaskMessageData;
  }

  static async scale(service: 'backend' | 'metrics-server' | 'tasks-server', count: number | string): Promise<void> {
    if (!PM.isRunning()) return;
    await ipcRequest('scale', { name: service, count: Number(count) });
  }

  private static toWorkerDefinition(data: ServiceDefinition) {
    return {
      name: data.name,
      script: data.script,
      cwd: data.cwd ?? path.dirname(path.resolve(data.script)),
      instances: 1,
      restartDelay: data.restart_delay ?? 3000,
      logFile: data.out_file,
      errorLogFile: data.error_file,
      interpreter: data.interpreter,
      interpreterArgs: data.interpreter_args,
      env: data.env,
      watchPaths: data.watch_paths,
      watchExclude: data.watch_exclude,
    };
  }
}
