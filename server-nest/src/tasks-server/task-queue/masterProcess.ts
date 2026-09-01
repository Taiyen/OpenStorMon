import { ProcessDescription } from 'pm2';
import pm2 from "pm2";
import { promisify } from 'util';

const baseConfig = {
  instanceStatus: ["online"]
}

const initConnection = (function () {
  let isConnected = null;
  return (): Promise<void> => {
    if (isConnected) return isConnected;
    pm2.connect(true, (err: unknown) => {
      isConnected = err ? false : true;
    });
    global.pm2Connected = isConnected;
    return isConnected;
  }
})()

const isConnected = () => {
  return global.pm2Connected;
}

function getProcessId(process: ProcessDescription): number | null {
  const processId = Number(process.pm_id ?? (process.pm2_env as any)?.pm_id);
  return Number.isNaN(processId) ? null : processId;
}

export function getCurrentProcessId(): number | null {
  const processId = Number(process.env.pm_id);
  return Number.isNaN(processId) ? null : processId;
}

export async function getProcesses({ instanceStatus = [] }): Promise<ProcessDescription[]> {
  // Connection to PM2 daemon is global
  if (!isConnected()) {
    await initConnection()
  }

  const processes: ProcessDescription[] = await promisify(pm2.list).bind(pm2)();

  // Running in a fork mode
  if (processes.length === 0) {
    return [];
  }

  const curProcessId = getCurrentProcessId();
  const curProcess: ProcessDescription | undefined = processes.find(
    (process) => getProcessId(process) === curProcessId,
  );

  if (!curProcess?.name) {
    throw new Error(`Invalid instance name in pm2!`);
  }

  return processes
    .filter((process) => process.name === curProcess.name)
    .filter((process) => instanceStatus.length === 0 || instanceStatus.includes(process.pm2_env?.status!))
}

export async function getProcessesIds(config: any = baseConfig): Promise<number[]> {

  const curProcessId = getCurrentProcessId();
  if (curProcessId === null) {
    config.logger.warn('Not running in PM2.');
    return [];
  }

  const processes = await getProcesses(config)

  if (processes.length === 0) {
    return [curProcessId]
  }

  return processes
    .map(getProcessId)
    .filter((id): id is number => id !== null);
}

export async function getMasterProcessId(config: any = baseConfig): Promise<number | null> {
  const processesIds: number[] = await getProcessesIds(config);

  // Not PM2
  if (processesIds.length === 0) {
    return null;
  }

  // Cluster mode
  return Math.min(...processesIds)
}