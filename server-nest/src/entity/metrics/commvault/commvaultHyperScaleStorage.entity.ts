import { createStorageSchema } from './BaseCommvaultStorageSchema';

/**
 * HyperScale Storage Performance Metrics
 *
 * Future enhancement - Node-level metrics:
 * tmp0: nodes_total (total number of nodes)
 * tmp1: nodes_online (number of online nodes)
 * tmp2: nodes_offline (number of offline nodes)
 */
export const CommvaultHyperScaleStorage = createStorageSchema('metrics_commvault_hyperscalestorage');
