import { createVeeamBRJobMetricsSchema } from './BaseVeeamBRJobSchema';

// VM Replication jobs (VSphereReplica)
export const VeeamBRVmReplica = createVeeamBRJobMetricsSchema('metrics_veeambr_vmreplica');
