import { createSchema, min5MinDefinition } from '../CustomSchema';

// float8 = bytes / throughput / raw counters; bare strings default to float4 (percent).
const def8 = { type: 'float8' as const };

export const MorpheusCluster = createSchema({
  schema: 'metrics',
  name: 'metrics_morpheus_cluster',
  override: min5MinDefinition,
  columns: {
    // --- CPU ---------------------------------------------------------------
    // After the 2026 Sum->Mean remap, cpu_usage_percent stores ws.cpuUsageAvg
    // (mean across hosts, 0-100%). Historical rows predating the remap hold the
    // legacy Sum value and will visually step-change downwards in charts.
    cpu_usage_percent: {},
    cpu_usage_peak_percent: {},
    // cpu_usage_avg_percent: legacy column, no longer written by ClusterProcessor
    // (cpu_usage_percent now carries the mean). Kept for historical reads.
    cpu_usage_avg_percent: {},
    // used_cpu retained as a reserved column - historical data preserved.
    // In HVM/KVM clusters this field is always 0 (Morpheus workerStats limitation),
    // so it is no longer populated by ClusterProcessor and hidden from the UI.
    used_cpu: {},
    // Absolute CPU view. cpu_cores = sum of host.maxCores across cluster (physical capacity).
    // cpu_cores_used = cpu_usage_percent * cpu_cores / 100 (load expressed in cores).
    // Enables size-aware cluster comparison that the percentage-only column hides.
    cpu_cores: {},
    cpu_cores_used: {},

    // --- Host inventory ----------------------------------------------------
    host_count: {},
    running_host_count: {},
    vm_count: {},
    running_vm_count: {},

    // --- Memory - absolute -------------------------------------------------
    memory_used: def8,
    memory_total: def8,
    reserved_memory: def8,
    host_reserved_memory: def8,
    // Derived commit breakdown (symmetric with HostProcessor).
    reserved_memory_unused: def8,
    memory_free_uncommitted: def8,

    // --- Memory - percent --------------------------------------------------
    memory_used_percent: {},
    memory_committed_percent: {},

    // --- Storage -----------------------------------------------------------
    // Aggregated from unique cluster datastores (via locations[].refId).
    capacity_used: def8,
    capacity_total: def8,
    capacity_used_percent: {},

    // --- Network / IO rates -----------------------------------------------
    // Summed across cluster hosts. Rate metrics (byte/s, ops/s) sum cleanly
    // unlike CPU % where per-host sum would exceed 100%.
    // network_bandwidth intentionally absent - Morpheus does not publish it.
    transmitted: def8,
    received: def8,
    read_iops: def8,
    write_iops: def8,
    total_iops: def8,
  },
  tmpColumns: { avg: [0, 9] },
});
