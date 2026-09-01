import { createSchema } from '../CustomSchema';

export const SolarisOsAgent = createSchema({
  schema: 'metrics',
  name: 'metrics_solaris_osagent',
  columns: {
    cpu_idle: {},
    cpu_entitled: {},
    cpu_system: {},
    cpu_user: {},
    cpu_wait: {},
    load: {},
    virtual_p: {},
    blocked_p: {},
    mem_size: {},
    mem_used: {},
    mem_free: {},
    mem_in_use_client: {},
    pgs1: {},
    pgs2: {},
    pgs3: {},
    pgs4: {},
    load_avrg_perc: {},
    mem_percent: {},
  },
  tmpColumns: { avg: [2, 7] },
});
