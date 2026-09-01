import { createVeeamBRJobMetricsSchema } from './BaseVeeamBRJobSchema';

// File and Object Storage backup jobs (FileBackup, ObjectStorageBackup)
export const VeeamBRFileBackup = createVeeamBRJobMetricsSchema('metrics_veeambr_filebackup');
