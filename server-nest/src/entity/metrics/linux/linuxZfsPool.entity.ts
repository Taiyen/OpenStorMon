import { createSchema } from '../CustomSchema';

export const LinuxZfsPool = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_zfs_pool',
  columns: {
    memory_size: {},
    memory_allocated: {},
    memory_free: {},
    capacity_used_percent: {},
    fragmentation_percent: {},
    read_iops: {},
    write_iops: {},
    read_data: {},
    write_data: {},
  },
  tmpColumns: { avg: [1, 13], sum: [16, 17], max: [18, 19] },
});
