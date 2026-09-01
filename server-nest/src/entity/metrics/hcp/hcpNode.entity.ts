import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const HcpNode = createSchema({
  schema: 'metrics',
  name: 'metrics_hcp_node',
  override: defaultStorageDefinition,
  columns: {
    cpu_user: {},
    cpu_system: { automaticMax: true },
    cpu_wait: {},
    lun_utilization: {},
    lun_read: {},
    lun_write: {},
    lun_data_rate: {},
    capacity_used: {},
    capacity_free: {},
    capacity_total: {},
    capacity_used_percent: {},
    network_tx: {},
    network_rx: {},
    network_rate: {},
    network_tx_b: {},
    network_rx_b: {},
    network_rate_b: {},
    swap_out: {},
  },
  tmpColumns: { avg: [0, 15] },
});
