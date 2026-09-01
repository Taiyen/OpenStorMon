import { createSchema } from '../CustomSchema';

export const As400Asp = createSchema({
  schema: 'metrics',
  name: 'metrics_as400_asp',
  columns: {
    mem_alloc: {},
    mem_alloc_perc: {},
    mem_free: {},
    io_to_memory: {},
    io_from_memory: {},
    data_to_memory: {},
    data_from_memory: {},
    disk_io_aggreg: {},
    disk_busy: {},
    svc_time: {},
    wait_time: {},
    latency_time: {},
  },
  tmpColumns: { avg: [4, 7] },
});
