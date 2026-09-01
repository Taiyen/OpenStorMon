import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const QnapRaidGroup = createSchema({
  schema: 'metrics',
  name: 'metrics_qnap_raid_group',
  override: defaultStorageDefinition,
  columns: {
    data_rate: {},
    io_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
