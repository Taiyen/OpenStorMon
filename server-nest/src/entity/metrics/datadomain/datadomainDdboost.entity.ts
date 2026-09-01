import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const DatadomainDdboost = createSchema({
  schema: 'metrics',
  name: 'metrics_datadomain_ddboost',
  override: defaultStorageDefinition,
  columns: {
    read_net: {},
    write_net: {},
    net_rate: {},
    read: {},
    write: {},
    data_rate: {},
    inbound_net: {},
    outbound_net: {},
    inbound_pre_comp: {},
    outbound_pre_comp: {},
  },
  tmpColumns: { avg: [0, 7] },
});
