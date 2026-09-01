import { createSchema } from '../CustomSchema';

export const LinuxNfsIostat = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_nfs_iostat',
  columns: {
    read_iops: {},
    read_data: {},
    read_retrans: {},
    read_exec_ms: {},
    read_queue_ms: {},
    read_errors: {},
    write_iops: {},
    write_data: {},
    write_retrans: {},
    write_exec_ms: {},
    write_queue_ms: {},
    write_errors: {},
  },
  tmpColumns: { avg: [0, 8] },
});
