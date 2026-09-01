import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const IbmcossManager = createSchema({
  schema: 'metrics',
  name: 'metrics_ibmcoss_manager',
  override: defaultStorageDefinition,
  columns: {
    cpu_busy: {},
    cpu_user: {},
    cpu_system: {},
    cpu_wait: {},
    system_memory_total: {},
    system_memory_used: {},
    onheap_memory_total: {},
    onheap_memory_used: {},
    offheap_memory_total: {},
    offheap_memory_used: {},
    network_rx: {},
    network_tx: {},
    network_rate: {},
    tcp_timeouts: {},
    os_r: {},
    os_w: {},
    os_total: {},
  },
  tmpColumns: { avg: [0, 7] },
});
