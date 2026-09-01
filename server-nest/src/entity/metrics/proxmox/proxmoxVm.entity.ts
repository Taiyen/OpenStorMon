import { createSchema } from '../CustomSchema';

export const ProxmoxVm = createSchema({
  schema: "metrics",
  name: "metrics_proxmox_vm",
  columns: {
    cpu_utilization_percent: { automaticMax: true },
    cpu_utilization_cores: { automaticMax: true },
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
    memhost: {},
    mem_util_host: {},
  },
  // Original table had tmp0..tmp7; tmp0..tmp5 -> psi_* (ProxmoxPressure),
  // tmp6 -> memhost, tmp7 -> mem_util_host (ProxmoxMemoryAndSnapshotLayout).
  // No tmp columns remain on the main table — `snapshot_count` lives in the
  // overflow table metrics_proxmox_vm_1 (see proxmoxVm1.entity.ts).
});
