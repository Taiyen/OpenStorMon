import { createSchema } from '../CustomSchema';

export const OraclevmServerDisk = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclevm_server_disk',
  columns: {
    disk_read: {},
    disk_write: {},
  },
  tmpColumns: { avg: [0, 7] },
});
