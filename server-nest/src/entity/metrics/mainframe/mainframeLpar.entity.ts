import { createSchema } from '../CustomSchema';

export const CmcServeros = createSchema({
  schema: 'metrics',
  name: 'metrics_mainframe_lpar',
  columns: {
    processor_usage: {},
    zvm_paging_rate: {},
    cp_processor_usage: {},
    ifl_processor_usage: {},
    icf_processor_usage: {},
    iip_processor_usage: {},
    network_usage: {},
    storage_usage: {},
    accelerator_usage: {},
    crypto_usage: {},
  },
  tmpColumns: { avg: [4, 11] },
});
