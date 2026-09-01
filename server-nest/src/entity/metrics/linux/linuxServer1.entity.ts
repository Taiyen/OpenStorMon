import { createSchema } from '../CustomSchema';

// TMP 16 and 17 are for SUM metrics
// TMP 18 and 19 are for MAX metrics
export const LinuxServer = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_server_1',
  columns: {
    phys_processors: {},
    hit_percent: {},
    ioh_percent: {},
    miss_percent: {},
    l2hit_percent: {},
    l2miss_percent: {},
    l2miss_pref: {},
    load_avrg_perc: {},
    psi_cpu_full: {},
    psi_cpu_some: {},
    psi_io_full: {},
    psi_io_some: {},
    psi_memory_full: {},
    psi_memory_some: {},
  },
  tmpColumns: { avg: [13, 15], sum: [16, 17], max: [18, 19] },
});
