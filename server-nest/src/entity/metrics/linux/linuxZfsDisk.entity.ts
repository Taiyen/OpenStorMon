import { createSchema } from '../CustomSchema';

export const LinuxZfsDisk = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_zfs_disk',
  columns: {
    read_iops: {},
    write_iops: {},
    read_data: {},
    write_data: {},
  },
  tmpColumns: { avg: [1, 13] },
});
