import { WorkerInfo } from '../../process-manager/types';
import { PM } from '@xormon/service/configuration/PM';

export function getCurrentProcessId(): number | null {
  const processId = Number(process.env.XORMON_PROCESS_ID);
  return Number.isNaN(processId) ? null : processId;
}

export async function getProcesses({ instanceStatus = [] }: { instanceStatus?: string[] } = {}): Promise<WorkerInfo[]> {
  const curId = getCurrentProcessId();
  if (curId === null) return [];

  const workerName = process.env.XORMON_WORKER_NAME;
  if (!workerName) return [];

  const infos = await PM.describeServiceCall(workerName);

  if (instanceStatus.length === 0) return infos;
  return infos.filter((i) => instanceStatus.includes(i.state));
}

export async function getProcessesIds(config: any = {}): Promise<number[]> {
  const curProcessId = getCurrentProcessId();
  if (curProcessId === null) {
    config.logger?.warn('Not running in process manager.');
    return [];
  }

  const processes = await getProcesses(config);

  if (processes.length === 0) {
    return [curProcessId];
  }

  return processes
    .map((p) => p.instanceId)
    .filter((id): id is number => id !== null);
}

export async function getMasterProcessId(config: any = {}): Promise<number | null> {
  const processesIds: number[] = await getProcessesIds(config);

  if (processesIds.length === 0) {
    return null;
  }

  return Math.min(...processesIds);
}
