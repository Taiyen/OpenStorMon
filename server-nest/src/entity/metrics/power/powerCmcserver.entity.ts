import { createSchema } from '../CustomSchema';

export const PowerCmcserver = createSchema({
  schema: 'metrics',
  name: 'metrics_power_cmcserver',
  columns: {
    proc_available: {}, proc_installed: {},
    mem_available: {}, mem_installed: {},
    base_anyoscores: {},
    utilizedProcUnits: {}, totalProcUnits: {},
    base_memory: {},
    base_core_any_os: {}, base_core_linuxvios: {}, base_core_rhel: {}, base_core_rhcos: {}, base_core_sles: {}, base_core_aix: {}, base_core_ibmi: {},
    core_aix: {}, core_ibmi: {}, core_rhelcoreos: {}, core_rhel: {}, core_sles: {}, core_other_linux: {}, core_vios: {},
    core_total: {},
    mem_aix: {}, mem_ibmi: {}, mem_rhelcoreos: {}, mem_rhel: {}, mem_sles: {}, mem_other_linux: {}, mem_vios: {},
    mem_system_other: {}, mem_total: {},
  },
  tmpColumns: { avg: [0, 7] },
});
