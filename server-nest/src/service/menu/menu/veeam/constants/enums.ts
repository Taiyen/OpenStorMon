export enum DataType {
  BackupServer = 'backupServer',
  Proxies = 'proxies',
  Jobs = 'jobs',
  Repositories = 'repositories',
  Overall = 'overall',
  Alarms = 'alarms',
  TapeServers = 'tapeServers',
  Conf = 'conf'
}

export enum JobStatusEnum {
  Unknown = 0,
  None = 1,
  Success = 2,
  Warning = 3,
  Failed = 4,
  Running = 5
}

export enum RepositorySubsystem {
  BackupRepository = 'backuprepositoryfolder',
  ObjectStorage = 'objectstoragefolder',
  TenantBackupRepository = 'tenantbackuprepositoryfolder'
}