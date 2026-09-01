import { createSchema } from '../CustomSchema';

export const LinuxZfsVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_zfs_volume',
  columns: {
    memory_allocated: {},
    memory_free: {},
    read_iops: {},
    write_iops: {},
    read_data: {},
    write_data: {},
  },
  tmpColumns: { avg: [1, 13], sum: [16, 17], max: [18, 19] },
});
