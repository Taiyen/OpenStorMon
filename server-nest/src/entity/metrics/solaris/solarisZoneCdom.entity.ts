import { createSchema } from '../CustomSchema';

export const SolarisZoneCdom = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_zone_cdom',
  columns: {
    total_memory: {},
    used_memory: {},
    cpu_used_in_cores: {},
    cpu_used_in_perc: {},
    cap_memory_used_in_perc: {},
    memory_used_in_perc: {},
    virt_memory_used_in_perc: {},
    net_used_in_perc: {},
  },
  tmpColumns: { avg: [0, 7] },
});
