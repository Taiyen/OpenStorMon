import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HcpVolume = createSchema({
  schema: 'metrics',
  name: 'metrics_hcp_volume',
  override: defaultStorageDefinition,
  columns: {
    lun_utilization: {},
    lun_read: {},
    lun_write: {},
    lun_data_rate: {},
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    capacity_used_percent: {},
  },
  tmpColumns: { avg: [0, 15] },
});
