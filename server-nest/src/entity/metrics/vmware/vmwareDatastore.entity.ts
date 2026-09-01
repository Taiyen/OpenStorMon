import { createSchema } from '../CustomSchema';

export const VmwareDatastore = createSchema({
  schema: 'metrics',
  name: 'metrics_vmware_datastore',
  columns: {
    free_space: {},
    disk_used: {},
    disk_provisioned: {},
    disk_capacity: {},
    read: {},
    write: {},
    read_avg: {},
    write_avg: {},
    read_latency: {},
    write_latency: {},
    max_depth: {},
    disk_percent_used: {},
    disk_percent_provisioned: {},
  },
  tmpColumns: { avg: [2, 7] },
});
