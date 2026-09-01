import { createSchema } from '../CustomSchema';

export const DockerContainer = createSchema({
  schema: 'metrics',
  name: 'metrics_docker_container',
  columns: {
    cpu_usage: { type: 'int2' },
    cpu_cores_usage: {},
    memory_used: {},
    memory_free: {},
    memory_available: {},
    read_bytes: {},
    write_bytes: {},
    read_io: {},
    write_io: {},
    tx_bytes: {},
    rx_bytes: {},
    size_rw: {},
    size_root_fs: {},
  },
  tmpColumns: { avg: [0, 7] },
});
