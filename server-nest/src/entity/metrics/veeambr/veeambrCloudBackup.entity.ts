import { createVeeamBRJobMetricsSchema } from './BaseVeeamBRJobSchema';

// Cloud backup jobs (CloudBackupAzure, CloudBackupAWS, CloudBackupGoogle)
export const VeeamBRCloudBackup = createVeeamBRJobMetricsSchema('metrics_veeambr_cloudbackup');
