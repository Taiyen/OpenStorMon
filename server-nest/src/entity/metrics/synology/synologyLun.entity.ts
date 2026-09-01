import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const SynologyLun = createSchema({
  schema: 'metrics',
  name: 'metrics_synology_lun',
  override: defaultStorageDefinition,
  columns: {
    write: {},
    read: {},
    read_io: {},
    write_io: {},
    resp_t_r: {},
    resp_t_w: {},
    resp_t: {},
    disk_resp_t: {},
    port_resp_t: {},
    disk_resp_t_r: {},
    disk_resp_t_w: {},
    port_resp_t_r: {},
    port_resp_t_w: {},
    io_rate: {},
    data_rate: {},
  },
  tmpColumns: { avg: [0, 7] },
});
