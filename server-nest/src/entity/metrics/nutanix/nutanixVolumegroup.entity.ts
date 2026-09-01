import { createSchema } from '../CustomSchema';

export const NutanixVolumegroup = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_volume_group',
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
    total_io_bandwidth: {},
    read_io_latency: {},
    write_io_latency: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [7, 7] },
});
