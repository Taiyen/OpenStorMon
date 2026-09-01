import { createSchema } from '../CustomSchema';

export const WindowsVm = createSchema({
  schema: 'metrics',
  name: 'metrics_windows_vm',
  override: { withoutMinValues: true },
  columns: {
    cpu_utilization_cores: { automaticMax: true },
    host_hz: {},
    memory_total: {},
    memory_used: {},
    disk_bytes_persec: {},
    disk_read_bytes_persec: {},
    disk_reads_persec: {},
    disk_tranfers_persec: {},
    disk_write_bytes_persec: {},
    disk_writes_persec: {},
    bytes_received_persec: {},
    bytes_sent_persec: {},
    bytes_total_persec: {},
    vmCPU: {},
    cpu_usage_perc: {},
    memory_usage_perc: {},
  },
  tmpColumns: { avg: [2, 7] },
});
