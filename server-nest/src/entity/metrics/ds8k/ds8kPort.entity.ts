import { createSchema, defaultStorageDefinition } from '../CustomSchema';

export const Ds8kPort = createSchema({
  schema: 'metrics',
  name: 'metrics_ds8k_port',
  override: { ...defaultStorageDefinition, withoutMinValues: true },
  columns: {
    io_rate: {},
    data_rate: { automaticMax: true },
    resp_t: {},
    block_size: {},
    crc: {},
    buffer_zore_r: {},
    buffer_zore_w: {},
    sfp_power_tx: {},
    sfp_power_rx: {},
    pprc_read_io: {},
    pprc_write_io: {},
    pprc_io_rate: {},
    pprc_data_read: {},
    pprc_data_write: {},
    pprc_data_rate: {},
    pprc_resp_t_r: {},
    pprc_resp_t_w: {},
    pprc_resp_t: {},
  },
  tmpColumns: { avg: [0, 13] },
});
