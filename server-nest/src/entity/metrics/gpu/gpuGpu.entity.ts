import { createSchema } from '../CustomSchema';

export const GpuGpu = createSchema({
  schema: 'metrics',
  name: 'metrics_gpu_gpu',
  columns: {
    fan_speed: {},
    encoder_utilization: {},
    decoder_utilization: {},
    memory_total: {},
    memory_free: {},
    memory_used: {},
    memory_reserved: {},
    gpu_util: {},
    memory_util_gpu: {},
    memory_activity: {},
    temperature: {},
    power_usage: {},
    power_usage_cap: {},
    pcie_linkgen: {},
    pcie_linkwidth: {},
    graphics_clock: {},
    sm_clock: {},
    memory_clock: {},
    pcie_rx: {},
    pcie_tx: {},
  },
  tmpColumns: { avg: [3, 14] },
});
