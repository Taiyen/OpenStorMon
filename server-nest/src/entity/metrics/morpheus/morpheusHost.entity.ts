import { createSchema, min5MinDefinition } from '../CustomSchema';

// float8 = bytes / throughput / raw counters; bare strings default to float4 (percent).
const def8 = { type: 'float8' as const };

export const MorpheusHost = createSchema({
  schema: 'metrics',
  name: 'metrics_morpheus_host',
  override: min5MinDefinition,
  columns: {
    // --- CPU ---------------------------------------------------------------
    cpu_cores: {},
    // Absolute CPU load in cores (cpu_usage_percent * cpu_cores / 100). Sits next to
    // cpu_usage_percent so the size-aware view lines up with the relative one.
    cpu_cores_used: {},
    cpu_user_time: def8,
    cpu_system_time: def8,
    cpu_idle_time: def8,
    cpu_total_time: def8,
    cpu_user_percent: {},
    cpu_system_percent: {},
    cpu_idle_percent: {},
    cpu_usage_percent: {},

    // --- Memory ------------------------------------------------------------
    // Raw counters from Morpheus server.stats.
    memory_used: def8,
    free_memory: def8,
    memory_total: def8,
    cache_memory: def8,
    // Commit counters (VM reservations + hypervisor OS overhead).
    reserved_memory: def8,
    host_reserved_memory: def8,
    // Derived commit breakdown for the stacked Reserved subtab.
    reserved_memory_unused: def8,
    memory_free_uncommitted: def8,
    // Percentages.
    memory_used_percent: {},
    memory_committed_percent: {},

    // --- Swap --------------------------------------------------------------
    used_swap: def8,
    free_swap: def8,
    swap_used_percent: {},

    // --- Storage -----------------------------------------------------------
    // Raw counters.
    capacity_used: def8,
    capacity_total: def8,
    reserved_storage: def8,
    // Derived breakdown.
    storage_free_physical: def8,
    reserved_storage_unused: def8,
    storage_free: def8,
    // Percentages.
    storage_used_percent: {},
    storage_committed_percent: {},

    // --- Network (LAN) -----------------------------------------------------
    transmitted: def8,
    received: def8,
    network_bandwidth: def8,

    // --- IO ----------------------------------------------------------------
    read_iops: {},
    write_iops: {},
    total_iops: {},
  },
  tmpColumns: { avg: [0, 9] },
});
