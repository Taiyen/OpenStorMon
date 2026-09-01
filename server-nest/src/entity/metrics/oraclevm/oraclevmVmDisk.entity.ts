import { createSchema } from '../CustomSchema';

export const OraclevmVmDisk = createSchema({
  schema: 'metrics',
  name: 'metrics_oraclevm_vm_disk',
  columns: {
    disk_read: {},
    disk_write: {},
  },
  tmpColumns: { avg: [0, 7] },
});
