import { createSchema } from '../CustomSchema';

export const VmwareDatastoreVm = createSchema({
  schema: 'metrics',
  name: 'metrics_vmware_datastore_vm',
  columns: {
    iops_read: {},
    iops_write: {},
    provisioned_space: {},
    used_space: {},
  },
  tmpColumns: { avg: [2, 3] },
});
