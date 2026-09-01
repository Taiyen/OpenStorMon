import { createSchema, min5MinDefinition } from '../CustomSchema';

const def8 = { type: 'float8' as const };

export const MorpheusVm = createSchema({
  schema: 'metrics',
  name: 'metrics_morpheus_vm',
  override: min5MinDefinition,
  columns: {
    cpu_usage_percent: {},
    cpu_usage_avg_percent: {},
    cpu_user_percent: {},
    cpu_system_percent: {},
    cpu_cores: {},
    // Absolute CPU load in vCPU cores (cpu_usage_percent * cpu_cores / 100) -- complements
    // the relative percentage view; lets VMs of different sizes be compared on the same axis.
    cpu_cores_used: {},
    memory_used_percent: {},
    memory_used: def8,
    free_memory: def8,
    memory_total: def8,
    cache_memory: def8,
    capacity_used: def8,
    capacity_total: def8,
    capacity_used_percent: {},
    transmitted: def8,
    received: def8,
    read_iops: {},
    write_iops: {},
    total_iops: {},
  },
  tmpColumns: { avg: [0, 9] },
});
