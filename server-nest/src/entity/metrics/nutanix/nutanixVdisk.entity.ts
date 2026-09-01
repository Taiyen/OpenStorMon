import { createSchema } from '../CustomSchema';

export const NutanixVdisk = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_vdisk',
  columns: {
    read_io_bandwidth: {},
    write_io_bandwidth: {},
    total_io_latency: {},
    write_io: {},
    read_io: {},
    total_io: {},
  },
  tmpColumns: { avg: [0, 7] },
});
