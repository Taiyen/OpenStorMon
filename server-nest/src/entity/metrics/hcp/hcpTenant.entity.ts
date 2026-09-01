import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HcpTenant = createSchema({
  schema: 'metrics',
  name: 'metrics_hcp_tenant',
  override: defaultStorageDefinition,
  columns: {
    read: {},
    write: {},
    data_rate: {},
    read_io: {},
    write_io: {},
    io_rate: {},
    object_total: {},
    capacity_ingested: {},
    size: {},
    soft_quota: {},
    hard_quota: {},
    capacity_free: {},
  },
  tmpColumns: { avg: [0, 15] },
});
