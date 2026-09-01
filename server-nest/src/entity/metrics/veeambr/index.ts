/**
 * VeeamBR Entity Exports
 */

// Device
export * from './veeambrDevice.entity';

// Base schema for jobs
export * from './BaseVeeamBRJobSchema';

// Job entities (based on EJobType enum)
export * from './veeambrVmBackup.entity';       // VSphereBackup, HyperVBackup, CloudDirectorBackup
export * from './veeambrVmReplica.entity';      // VSphereReplica
export * from './veeambrAgentBackup.entity';    // WindowsAgentBackup, LinuxAgentBackup, *Policy
export * from './veeambrFileBackup.entity';     // FileBackup, ObjectStorageBackup
export * from './veeambrBackupCopy.entity';     // BackupCopy, FileBackupCopy, LegacyBackupCopy
export * from './veeambrCloudBackup.entity';    // CloudBackupAzure, CloudBackupAWS, CloudBackupGoogle
export * from './veeambrEntraIdBackup.entity';  // EntraIDTenantBackup, EntraIDAuditLogBackup, EntraIDTenantBackupCopy
export * from './veeambrSureBackup.entity';     // SureBackupContentScan

// Repository
export * from './veeambrRepository.entity';
export * from './veeambrObjectstorage.entity';
export * from './veeambrScaleoutrepository.entity';

// Backup
export * from './veeambrBackup.entity';
