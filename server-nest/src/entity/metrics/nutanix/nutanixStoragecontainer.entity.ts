import { createSchema } from '../CustomSchema';

export const NutanixStoragecontainer = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_storage_container',
  columns: {
    read_io_bandwidth: {},
    write_io_bandwidth: {},
    total_io_latency: {},
    read_io: {},
    write_io: {},
    total_io: {},
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [4, 7] },
});
