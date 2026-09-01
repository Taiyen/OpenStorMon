import { createJobMetricsSchema } from './BaseCommvaultJobSchema';

// Fallback for unknown job types
export const CommvaultOtherBackupJob = createJobMetricsSchema('metrics_commvault_otherbackup');

