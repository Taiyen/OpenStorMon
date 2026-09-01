import { createSchema } from '../CustomSchema';

export const ProxmoxNode = createSchema({
  schema: "metrics",
  name: "metrics_proxmox_node",
  columns: {
    cpu_utilization_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
    maxcpu: {},
    memtotal: {},
    memused: {},
    memfree: {},
    swaptotal: {},
    swapused: {},
    swapfree: {},
    roottotal: {},
    rootused: {},
    rootfree: {},
    netout: {},
    netin: {},
    iowait: {},
    psi_cpu_full: {},
    psi_cpu_some: {},
    psi_io_full: {},
    psi_io_some: {},
    psi_memory_full: {},
    psi_memory_some: {},
    memshared: {},
    arcsize: {},
  },
  // Original table had tmp0..tmp7; tmp0..tmp5 -> psi_* (ProxmoxPressure),
  // tmp6 -> memshared, tmp7 -> arcsize (ProxmoxMemoryAndSnapshotLayout).
  // No tmp columns remain on the main table — derived mem_util_host / swap_util
  // live in the overflow table metrics_proxmox_node_1 (see proxmoxNode1.entity.ts).
});
