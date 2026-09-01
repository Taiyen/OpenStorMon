import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IbmcossVault = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmcoss_vault',
  override: defaultStorageDefinition,
  columns: {
    capacity_used: {},
    rebuild_bytes_in: {},
    rebuild_bytes_out: {},
    rebuild_bytes_total: {},
    rebuild_writes_in: {},
    rebuild_writes_out: {},
    rebuild_writes_total: {},
    rebuild_deletes_in: {},
    rebuild_deletes_out: {},
    rebuild_deletes_total: {},
    scanned_srcs: {},
    client_in: {},
    client_out: {},
    client_total: {},
    slicestor_in: {},
    slicestor_out: {},
    slicestor_total: {},
  },
  tmpColumns: { avg: [0, 7] },
});
