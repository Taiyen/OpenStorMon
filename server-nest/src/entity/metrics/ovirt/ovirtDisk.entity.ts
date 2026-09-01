import { createSchema } from '../CustomSchema';

export const OvirtDisk = createSchema({
  schema: 'metrics',
  name: 'metrics_ovirt_disk',
  columns: {
    disk_write: {},
    disk_read: {},
    disk_write_latency: {},
    disk_read_latency: {},
    disk_write_iops: {},
    disk_read_iops: {},
    size: {},
    capacity_total: {},
    capacity_free: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [4, 7] },
});
