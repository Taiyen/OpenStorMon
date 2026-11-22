import { WorkerProcess } from './WorkerProcess';
import { IpcMessage, IpcResponse } from './types';

export class IpcRouter {
  private workers: WorkerProcess[] = [];

  setWorkers(workers: WorkerProcess[]): void {
    this.workers = workers;
  }

  routeToWorkers(targetName: string, data: unknown): void {
    for (const worker of this.workers) {
      if (worker.name === targetName && worker.currentState === 'running') {
        worker.send({ data });
      }
    }
  }

  broadcast(msg: IpcMessage): void {
    for (const worker of this.workers) {
      if (worker.currentState === 'running') {
        worker.send(msg);
      }
    }
  }

  respond(worker: WorkerProcess, response: IpcResponse): void {
    worker.send(response);
  }
}
