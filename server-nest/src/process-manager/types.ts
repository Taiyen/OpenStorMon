export type WorkerState =
  | 'pending'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'stopped'
  | 'crashed'
  | 'restarting'
  | 'failed';

export interface WorkerDefinition {
  name: string;
  script: string;
  cwd?: string;
  instances: number;
  restartDelay: number;
  logFile: string;
  errorLogFile: string;
  env?: Record<string, string>;
  dropInheritedEnv?: string[]; // prefixes of the manager's variables the worker does not inherit; `env` still sets them
  interpreter?: string;
  interpreterArgs?: string;
  execMode?: 'fork' | 'cluster';
  maxRestarts?: number;        // -1 = unlimited, default 20
  restartResetAfter?: number;  // ms; if process ran this long before crash, reset restart counter (default 60min)
  logTimestamp?: boolean; // default true; set false when the service logs its own timestamps
  watchPaths?: string[];   // paths to watch for file changes and auto-restart
  watchExclude?: string[]; // directory names to skip while watching (e.g. ['data'])
}

export interface WorkerInfo {
  name: string;
  instanceId: number;   // globally unique process ID
  workerIndex: number;  // per-service 0-based index
  pid: number | null;
  script: string;
  state: WorkerState;
  restarts: number;
  startedAt: number | null;
  cpuSeconds?: number;
  logFile: string;
  errorLogFile: string;
}

export interface ManagerState {
  managerPid: number;
  startedAt: string;
  managerLogFile: string;
  nodeEnv?: string;
  workers: WorkerInfo[];
  totalCpuSeconds?: number;
}

export interface IpcRequest {
  type: 'request';
  id: string;
  method: string;
  name?: string;
  data?: any;
  count?: number;
}

export interface IpcResponse {
  type: 'response';
  id: string;
  result?: any;
  error?: string;
}

export interface IpcRouteMessage {
  type: 'route';
  target: string;
  data: any;
}

export interface IpcWorkerEvent {
  type: 'event';
  event: 'online' | 'crashed' | 'stopped';
  name: string;
  instanceId: number;
  pid?: number;
}

export type IpcMessage = IpcRequest | IpcResponse | IpcRouteMessage | IpcWorkerEvent;
