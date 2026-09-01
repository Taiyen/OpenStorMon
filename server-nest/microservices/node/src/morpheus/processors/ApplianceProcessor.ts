import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { BaseProcessor } from './BaseProcessor';
import type { MorpheusFetchedData } from '../Types';

function str(v: unknown): string {
  if (v === null || v === undefined) {
    return '';
  }
  return String(v);
}

// Morpheus /api/health returns some ratios in 0-1 scale (memoryPercent, systemMemoryPercent,
// swapPercent, innodb bufferHitRate). Xormon expects percents in 0-100. Normalize here.
function pctToHundred(v: unknown): number | null {
  if (v === null || v === undefined) {
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) {
    return null;
  }
  return n * 100;
}

function pctToHundredStr(v: unknown): string {
  const n = pctToHundred(v);
  return n === null ? '' : String(n);
}

export class ApplianceProcessor extends BaseProcessor {
  constructor(
    hostcfgId: string,
    logger: import('../../ts-modules/ServiceLogger').ServiceLogger,
    private readonly alias: string
  ) {
    super(hostcfgId, logger);
  }

  generateArchitecture(data: MorpheusFetchedData): ReturnType<typeof ObjectHierarchyHelper.createNode>[] {
    const hId = this.hostcfgId;
    const nodes = [ObjectHierarchyHelper.createNode(hId, this.alias, 'device', hId, [])];

    const storage = data.health?.['storage'] as Record<string, unknown> | undefined;
    const files = Array.isArray(storage?.['files']) ? (storage!['files'] as Record<string, unknown>[]) : [];
    for (const fs of files) {
      const path = str(fs['path']) || str(fs['name']);
      if (!path) continue;
      const fsId = this.filesystemItemId(hId, path);
      const label = str(fs['name']) || path;
      nodes.push(ObjectHierarchyHelper.createNode(fsId, label, 'filesystem', fsId, [hId]));
    }
    return nodes;
  }

  private filesystemItemId(deviceId: string, path: string): string {
    // Normalise mount path to a safe suffix: replace non-alphanumeric chars with underscores,
    // collapse repeated underscores, strip leading/trailing underscores.
    const safePath = path.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'root';
    return `${deviceId}_filesystem_${safePath}`;
  }

  generateConf(data: MorpheusFetchedData): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const { health, instanceStats } = data;
    const conf: Record<string, string> = {};

    if (health) {
      conf.build_version = str(health['buildVersion']);
      conf.appliance_url = str(health['applianceUrl']);
      const cpu = health['cpu'] as Record<string, unknown> | undefined;
      const memory = health['memory'] as Record<string, unknown> | undefined;
      const threads = health['threads'] as Record<string, unknown> | undefined;
      const database = health['database'] as Record<string, unknown> | undefined;
      const storage = health['storage'] as Record<string, unknown> | undefined;
      const innodb = database?.['innodbStats'] as Record<string, unknown> | undefined;

      conf.health_cpu_status = str(cpu?.['status']);
      conf.health_cpu_load = str(cpu?.['cpuLoad']);
      conf.health_memory_status = str(memory?.['status']);
      // memoryPercent comes as 0-1, normalize to 0-100 for UI consistency
      conf.health_memory_percent = pctToHundredStr(memory?.['memoryPercent']);
      conf.health_threads_status = str(threads?.['status']);
      conf.health_threads_total = str(threads?.['totalThreads']);
      conf.health_database_status = str(database?.['status']);
      conf.health_database_connections = `${database?.['usedConnections'] ?? ''}/${
        database?.['maxConnections'] ?? ''
      }`;
      conf.health_elastic_status = str((health['elastic'] as Record<string, unknown>)?.['status']);
      conf.health_rabbit_status = str((health['rabbit'] as Record<string, unknown>)?.['status']);

      // CPU (percents already in 0-100)
      conf.cpu_load = str(cpu?.['cpuLoad']);
      conf.cpu_total_load = str(cpu?.['cpuTotalLoad']);
      conf.processor_count = str(cpu?.['processorCount']);
      conf.process_time = str(cpu?.['processTime']);
      conf.system_load = str(cpu?.['systemLoad']);

      // JVM / Morpheus process memory (bytes)
      conf.memory_used = str(memory?.['usedMemory']);
      conf.memory_total = str(memory?.['totalMemory']);
      conf.memory_free = str(memory?.['freeMemory']);
      conf.memory_committed = str(memory?.['committedMemory']);

      // Memory/swap percents arrive as 0-1, normalize to 0-100
      conf.memory_percent = pctToHundredStr(memory?.['memoryPercent']);
      conf.system_memory_percent = pctToHundredStr(memory?.['systemMemoryPercent']);
      conf.swap_percent = pctToHundredStr(memory?.['swapPercent']);

      // System memory and swap (bytes). Morpheus JSON lacks explicit "used" fields - compute.
      const systemMemory = this.toNumberOrNull(memory?.['systemMemory']);
      const systemFreeMemory = this.toNumberOrNull(memory?.['systemFreeMemory']);
      const systemSwap = this.toNumberOrNull(memory?.['systemSwap']);
      const systemFreeSwap = this.toNumberOrNull(memory?.['systemFreeSwap']);
      conf.system_memory_total = str(systemMemory);
      conf.system_memory_free = str(systemFreeMemory);
      conf.system_memory_used = str(
        systemMemory !== null && systemFreeMemory !== null ? systemMemory - systemFreeMemory : null
      );
      conf.system_swap_total = str(systemSwap);
      conf.system_swap_free = str(systemFreeSwap);
      conf.system_swap_used = str(
        systemSwap !== null && systemFreeSwap !== null ? systemSwap - systemFreeSwap : null
      );

      // Appliance storage aggregate. Morpheus JSON uses: used / available / total / percent.
      // Note: previous code used non-existent keys (usedStorage/totalStorage/freeStorage/filesystemCount/usedStoragePercent).
      const storageFiles = Array.isArray(storage?.['files'])
        ? (storage!['files'] as Record<string, unknown>[])
        : [];
      conf.filesystem_count = str(storageFiles.length);
      conf.storage_used = str(storage?.['used']);
      conf.storage_total = str(storage?.['total']);
      conf.storage_free = str(storage?.['available']);
      conf.storage_percent_used = str(storage?.['percent']);

      // Database
      conf.db_used_connections = str(database?.['usedConnections']);
      conf.db_max_connections = str(database?.['maxConnections']);
      conf.db_inserts_per_second = str(innodb?.['insertsPerSecond']);
      // bufferHitRate arrives as 0-1, normalize to 0-100
      conf.db_buffer_hit_rate = pctToHundredStr(innodb?.['bufferHitRate']);
    }
    if (instanceStats) {
      conf.instances_running = str(instanceStats['running']);
      conf.instances_total = str(instanceStats['total']);
      conf.max_cpu = str(instanceStats['maxCpu']);
      conf.max_cores = str(instanceStats['maxCores']);
      conf.cpu_usage_average = str(instanceStats['cpuUsageAverage']);
      conf.cpu_usage_peak = str(instanceStats['cpuUsagePeak']);
      conf.stats_memory_used = str(instanceStats['usedMemory']);
      conf.stats_memory_total = str(instanceStats['maxMemory']);
      conf.stats_capacity_used = str(instanceStats['usedStorage']);
      conf.stats_capacity_total = str(instanceStats['maxStorage']);
      conf.total_containers = str(instanceStats['totalContainers']);
    }
    const result: Record<string, Record<string, string>> = { [hId]: conf };

    // Each filesystem mount point gets its own ObjectItem (subsystem 'filesystem', created in
    // generateArchitecture). Properties match the technology.ts filesystem configurationTable.
    const storageForConf = health?.['storage'] as Record<string, unknown> | undefined;
    const filesForConf = Array.isArray(storageForConf?.['files'])
      ? (storageForConf!['files'] as Record<string, unknown>[])
      : [];
    for (const fs of filesForConf) {
      const path = str(fs['path']) || str(fs['name']);
      if (!path) continue;
      result[this.filesystemItemId(hId, path)] = {
        name: str(fs['name']),
        path: str(fs['path']),
        total: str(fs['total']),
        used: str(fs['used']),
        available: str(fs['available']),
        percent: str(fs['percent']),
      };
    }
    return result;
  }

  generatePerf(data: MorpheusFetchedData, timestamp: number): Record<string, Record<string, Record<number, Record<string, number | null>>>> {
    const hId = this.hostcfgId;
    const { health, instanceStats } = data;
    const metrics: Record<string, number | null> = {};
    const cpu = health?.['cpu'] as Record<string, unknown> | undefined;
    const memory = health?.['memory'] as Record<string, unknown> | undefined;
    const threads = health?.['threads'] as Record<string, unknown> | undefined;
    const database = health?.['database'] as Record<string, unknown> | undefined;
    const storage = health?.['storage'] as Record<string, unknown> | undefined;
    const innodb = database?.['innodbStats'] as Record<string, unknown> | undefined;

    if (cpu) {
      metrics.cpu_load = this.toNumberOrNull(cpu['cpuLoad']);
      metrics.cpu_total_load = this.toNumberOrNull(cpu['cpuTotalLoad']);
      metrics.processor_count = this.toNumberOrNull(cpu['processorCount']);
      metrics.process_time = this.toNumberOrNull(cpu['processTime']);
      metrics.system_load = this.toNumberOrNull(cpu['systemLoad']);
    }
    if (memory) {
      // Percent-based metrics: Morpheus sends 0-1, convert to 0-100 for xormon charts
      metrics.memory_percent = pctToHundred(memory['memoryPercent']);
      metrics.system_memory_percent = pctToHundred(memory['systemMemoryPercent']);
      metrics.swap_percent = pctToHundred(memory['swapPercent']);

      // JVM heap memory (bytes)
      metrics.memory_used = this.toNumberOrNull(memory['usedMemory']);
      metrics.memory_total = this.toNumberOrNull(memory['totalMemory']);
      metrics.memory_free = this.toNumberOrNull(memory['freeMemory']);
      metrics.memory_committed = this.toNumberOrNull(memory['committedMemory']);

      // System memory & swap (bytes). Used is computed because Morpheus omits explicit used fields.
      const systemMemory = this.toNumberOrNull(memory['systemMemory']);
      const systemFreeMemory = this.toNumberOrNull(memory['systemFreeMemory']);
      const systemSwap = this.toNumberOrNull(memory['systemSwap']);
      const systemFreeSwap = this.toNumberOrNull(memory['systemFreeSwap']);
      metrics.system_memory_total = systemMemory;
      metrics.system_memory_free = systemFreeMemory;
      metrics.system_memory_used =
        systemMemory !== null && systemFreeMemory !== null ? systemMemory - systemFreeMemory : null;
      metrics.system_swap_total = systemSwap;
      metrics.system_swap_free = systemFreeSwap;
      metrics.system_swap_used =
        systemSwap !== null && systemFreeSwap !== null ? systemSwap - systemFreeSwap : null;
    }
    if (storage) {
      // Appliance storage timeseries (was missing entirely before).
      metrics.storage_used = this.toNumberOrNull(storage['used']);
      metrics.storage_total = this.toNumberOrNull(storage['total']);
      metrics.storage_free = this.toNumberOrNull(storage['available']);
      metrics.storage_percent_used = this.toNumberOrNull(storage['percent']);
      metrics.filesystem_count = Array.isArray(storage['files']) ? (storage['files'] as unknown[]).length : null;
    }
    if (threads) {
      metrics.total_threads = this.toNumberOrNull(threads['totalThreads']);
      metrics.running_web_threads = this.toNumberOrNull(threads['runningWebThreads']);
      metrics.total_cpu_time = this.toNumberOrNull(threads['totalCpuTime']);
    }
    if (database) {
      metrics.db_used_connections = this.toNumberOrNull(database['usedConnections']);
      metrics.db_max_connections = this.toNumberOrNull(database['maxConnections']);
      metrics.db_inserts_per_second = this.toNumberOrNull(innodb?.['insertsPerSecond']);
      // Buffer hit rate arrives as 0-1, store as 0-100
      metrics.db_buffer_hit_rate = pctToHundred(innodb?.['bufferHitRate']);
    }
    if (instanceStats) {
      metrics.max_cpu = this.toNumberOrNull(instanceStats['maxCpu']);
      metrics.max_cores = this.toNumberOrNull(instanceStats['maxCores']);
      metrics.cpu_usage_average = this.toNumberOrNull(instanceStats['cpuUsageAverage']);
      metrics.cpu_usage_peak = this.toNumberOrNull(instanceStats['cpuUsagePeak']);
      metrics.stats_memory_used = this.toNumberOrNull(instanceStats['usedMemory']);
      metrics.stats_memory_total = this.toNumberOrNull(instanceStats['maxMemory']);
      metrics.stats_capacity_used = this.toNumberOrNull(instanceStats['usedStorage']);
      metrics.stats_capacity_total = this.toNumberOrNull(instanceStats['maxStorage']);
      metrics.instances_running = this.toNumberOrNull(instanceStats['running']);
      metrics.instances_total = this.toNumberOrNull(instanceStats['total']);
      metrics.total_containers = this.toNumberOrNull(instanceStats['totalContainers']);
    }
    return {
      device: {
        [hId]: { [timestamp]: metrics },
      },
    };
  }

  private toNumberOrNull(v: unknown): number | null {
    if (v === null || v === undefined) {
      return null;
    }
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  generateHealthStatus(data: MorpheusFetchedData): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    const health = data.health as Record<string, unknown> | null;
    if (!health) {
      return [{ item_id: hId, label: this.alias, status: 'unknown', data: 'No health data from appliance' }];
    }
    const subsystemDefs = [
      { key: 'cpu', label: 'CPU' },
      { key: 'memory', label: 'Memory' },
      // { key: 'threads', label: 'Threads' },
      // { key: 'database', label: 'Database' },
      // { key: 'elastic', label: 'Elastic' },
      // { key: 'rabbit', label: 'RabbitMQ' },
    ] as const;
    const problems: string[] = [];
    let overall: 'ok' | 'warning' | 'error' | 'unknown' = 'ok';

    for (const def of subsystemDefs) {
      const sub = health[def.key] as { status?: string } | undefined;
      const mapped = StatusMapper.mapHealthSubsystem(sub?.status);
      if (mapped === 'error') {
        overall = 'error';
        problems.push(`${def.label}: ${sub?.status ?? 'error'}`);
      } else if (mapped === 'warning') {
        if (overall !== 'error') overall = 'warning';
        problems.push(`${def.label}: ${sub?.status ?? 'warning'}`);
      }
    }
    return [{ item_id: hId, label: this.alias, status: overall, data: problems.join('; ') }];
  }
}
