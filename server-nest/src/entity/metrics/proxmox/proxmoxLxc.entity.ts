import { createSchema } from '../CustomSchema';

export const ProxmoxLxc = createSchema({
  schema: "metrics",
  name: "metrics_proxmox_lxc",
  columns: {
    cpu: {},
    cpucores: {},
    maxcpu: {},
    maxmem: {},
    mem: {},
    memfree: {},
    diskread: {},
    diskwrite: {},
    netin: {},
    netout: {},
    psi_cpu_full: {},
    psi_cpu_some: {},
    psi_io_full: {},
    psi_io_some: {},
    psi_memory_full: {},
    psi_memory_some: {},
    mem_util_host: {},
    snapshot_count: {},
  },
  // Original table had tmp0..tmp7; tmp0..tmp5 -> psi_* (ProxmoxPressure),
  // tmp6 -> mem_util_host, tmp7 -> snapshot_count (ProxmoxMemoryAndSnapshotLayout).
  // No tmp columns remain in the DB.
});
