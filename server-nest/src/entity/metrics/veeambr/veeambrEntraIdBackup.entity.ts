import { createVeeamBRJobMetricsSchema } from './BaseVeeamBRJobSchema';

// Entra ID (Azure AD) backup jobs (EntraIDTenantBackup, EntraIDAuditLogBackup, EntraIDTenantBackupCopy)
export const VeeamBREntraIdBackup = createVeeamBRJobMetricsSchema('metrics_veeambr_entraidbackup');
