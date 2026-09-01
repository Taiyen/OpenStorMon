import { createSchema } from '../CustomSchema';

export const NutanixStoragecontainerVm = createSchema({
  schema: 'metrics',
  name: 'metrics_nutanix_storage_container_vm',
  // Capacity is emitted as one sparse snapshot per collection cycle (not a dense
  // per-minute series), so the chained aggregates' default `HAVING count >= minValues`
  // rule would filter every bucket out (_5m needs 4 source rows). Disable it like
  // other snapshot/capacity tables (xenserverStorage, ds8kVolume, …).
  override: { withoutMinValues: true },
  columns: {
    provisioned_space: {},
    used_space: {},
  },
  tmpColumns: { avg: [0, 7] },
});
