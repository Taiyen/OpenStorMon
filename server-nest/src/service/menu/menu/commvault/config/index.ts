import {
  deviceSubsystem,
  alertSubsystem,
  eventSubsystem,
  mediaAgentSubsystem,
  diskStorageSubsystem,
  storagePoolSubsystem,
  cloudStorageSubsystem,
  hyperScaleStorageSubsystem,
  tapeStorageSubsystem,
  localStorageSubsystem,
  librarySubsystem,
  clientSubsystem,
  agentSubsystem,
  instanceSubsystem,
  // Job subsystems
  vmBackupSubsystem,
  sqlBackupSubsystem,
  oracleBackupSubsystem,
  fileSystemBackupSubsystem,
  exchangeBackupSubsystem,
  mysqlBackupSubsystem,
  postgresqlBackupSubsystem,
  activeDirectoryBackupSubsystem,
  sapBackupSubsystem,
  microsoft365BackupSubsystem,
  hypervBackupSubsystem,
  sharepointBackupSubsystem,
  otherBackupSubsystem,
  // Special subsystems
  jobTimelineSubsystem
} from './subsystems';

/**
 * Commvault technology configuration for Backup.ts
 *
 * Usage in Backup.ts:
 * import { commvaultTechnology } from '../menu/menu/commvault/config';
 *
 * Backup.technology = {
 *   commvault: commvaultTechnology
 * }
 */
export const commvaultTechnology = {
  label: 'Commvault',
  order: 2,
  cmdbConf: {
    excludedSubsystems: ['event', 'alert', 'mediaagent', 'storagepool', 'tapestorage', 'hypervbackup'],
  },
  subsystems: {
    device: deviceSubsystem,
    alert: alertSubsystem,
    event: eventSubsystem,
    mediaagent: mediaAgentSubsystem,
    diskstorage: diskStorageSubsystem,
    storagepool: storagePoolSubsystem,
    cloudstorage: cloudStorageSubsystem,
    hyperscalestorage: hyperScaleStorageSubsystem,
    tapestorage: tapeStorageSubsystem,
    localstorage: localStorageSubsystem,
    library: librarySubsystem,
    client: clientSubsystem,
    agent: agentSubsystem,
    instance: instanceSubsystem,
    // Job subsystems
    vmbackup: vmBackupSubsystem,
    sqlbackup: sqlBackupSubsystem,
    oraclebackup: oracleBackupSubsystem,
    filesystembackup: fileSystemBackupSubsystem,
    exchangebackup: exchangeBackupSubsystem,
    mysqlbackup: mysqlBackupSubsystem,
    postgresqlbackup: postgresqlBackupSubsystem,
    activedirectorybackup: activeDirectoryBackupSubsystem,
    sapbackup: sapBackupSubsystem,
    microsoft365backup: microsoft365BackupSubsystem,
    hypervbackup: hypervBackupSubsystem,
    sharepointbackup: sharepointBackupSubsystem,
    otherbackup: otherBackupSubsystem,
    // Special subsystems
    jobtimeline: jobTimelineSubsystem  // For Gantt timeline visualization
  }
};

// Export individual subsystems (optional - for flexibility)
export * from './subsystems';
export * from './metrics';

