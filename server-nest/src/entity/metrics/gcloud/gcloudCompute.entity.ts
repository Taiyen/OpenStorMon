import { createSchema } from '../CustomSchema';

export const GcloudCompute = createSchema({
  schema: 'metrics',
  name: 'metrics_gcloud_compute',
  columns: {
    cpu_util: {},
    read_bytes: {},
    write_bytes: {},
    read_ops: {},
    write_ops: {},
    received_bytes: {},
    sent_bytes: {},
  },
  tmpColumns: { avg: [0, 7] },
});
