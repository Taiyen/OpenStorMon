import { createSchema } from '../CustomSchema';

export const LinuxWlm = createSchema({
  schema: 'metrics',
  name: 'metrics_linux_wlm',
  columns: {
    wlm_cpu: {},
    wlm_mem: {},
    wlm_dkio: {},
  },
});
