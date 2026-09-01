import { SubsystemConfigBuilder } from '@xormon/service/metrics/class/SubsystemConfigBuilder';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TABLE_STYLE_CLASS, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { repositoryMetrics, proxyMetrics, veeambrJobMetrics, deviceMetrics } from './metrics';
import { Color } from '@const/color.constants';

// ============================================================================
// DEVICE SUBSYSTEM
// ============================================================================

// Note: server metadata (name, version, platform, database, VBR id, registration)
// is sourced from the Admin-only /api/v1/serverInfo endpoint, which XorMon does
// not call (monitoring uses the Backup Viewer role). Those keys are intentionally
// omitted from the device configuration.
const deviceConfig = {
  jobs_total: { label: 'Total Jobs', number: true },
  jobs_running: { label: 'Running Jobs', number: true },
  jobs_success: { label: 'Successful Jobs', number: true },
  jobs_warning: { label: 'Warning Jobs', number: true },
  jobs_failed: { label: 'Failed Jobs', number: true },
  repositories_total: { label: 'Total Repositories', number: true },
  capacity_total_gb: { label: 'Total Capacity (GB)', number: true, detection: true },
  capacity_used_gb: { label: 'Used Capacity (GB)', number: true },
  capacity_free_gb: { label: 'Free Capacity (GB)', number: true },
  capacity_used_percent: { label: 'Capacity Used %', number: true },
  proxies_total: { label: 'Total Proxies', number: true },
  proxies_online: { label: 'Online Proxies', number: true },
  managed_servers_total: { label: 'Total Managed Servers', number: true },
  backups_total: { label: 'Total Backups', number: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const deviceSubsystem = new SubsystemConfigBuilder('Device')
  .withConfiguration(deviceConfig)
  .withMetrics(deviceMetrics)
  .withAliases()
  .withCustomLinks()
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['jobs_total', 'jobs_running', 'jobs_success', 'jobs_warning', 'jobs_failed', 'repositories_total', 'proxies_total', 'proxies_online', 'managed_servers_total', 'backups_total']
    }
  })
  .withOverview({
    sections: {
      configuration: {
        'Jobs': { keys: ['jobs_total', 'jobs_running', 'jobs_success', 'jobs_warning', 'jobs_failed'] },
        'Infrastructure': { keys: ['repositories_total', 'proxies_total', 'proxies_online', 'managed_servers_total', 'backups_total'] }
      },
      healthStatus: true,
      capacity: true,
    },
    graphs: [
      {
        label: 'Job Status',
        partialMetrics: [
          { metric: 'jobs_success', color: Color.veeam.job.success, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_warning', color: Color.veeam.job.warning, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_fail', color: Color.veeam.job.fail, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_active', color: Color.veeam.job.active, type: 'line', aggregate: 'sum', stacked: false }
        ]
      },
      {
        label: "Backup Repository - Capacity Used %",
        partialMetrics: [{
          metric: 'capacity_used_percent',
          type: 'line'
        }],
        childSubsystem: ['repository', 'scaleoutrepository', 'objectstorage']
      },
      {
        label: 'Jobs - Transferred Data',
        partialMetrics: [{
          metric: 'jobs_transferred',
          type: 'line'
        }],
        childSubsystem: [
          'vmbackup', 'agentbackup', 'backupcopy', 'cloudbackup',
          'vmreplica', 'filebackup', 'surebackup', 'entraidbackup'
        ]
      },
      {
        label: 'Jobs - Read Data',
        partialMetrics: [{
          metric: 'jobs_read',
          type: 'line'
        }],
        childSubsystem: [
          'vmbackup', 'agentbackup', 'backupcopy', 'cloudbackup',
          'vmreplica', 'filebackup', 'surebackup', 'entraidbackup'
        ]
      },
      {
        label: 'Jobs - Throughput',
        partialMetrics: [{
          metric: 'jobs_processing_rate',
          type: 'line'
        }],
        childSubsystem: [
          'vmbackup', 'agentbackup', 'backupcopy', 'cloudbackup',
          'vmreplica', 'filebackup', 'surebackup', 'entraidbackup'
        ]
      },
    ]
  })
  .build();

// ============================================================================
// REPOSITORY SUBSYSTEM
// ============================================================================

const repositoryConfig = {
  repository_id: { label: 'Repository ID', trim: true },
  name: { label: 'Name', trim: true },
  type: { label: 'Type', trim: true },
  type_label: { label: 'Type Label', trim: true },
  description: { label: 'Description', trim: true },
  host_id: { label: 'Host ID', trim: true },
  host_name: { label: 'Host Name', trim: true },
  path: { label: 'Path', trim: true },
  capacity_gb: { label: 'Capacity (GB)', number: true, detection: true },
  used_space_gb: { label: 'Used Space (GB)', number: true },
  free_space_gb: { label: 'Free Space (GB)', number: true },
  used_percent: { label: 'Used %', number: true },
  max_concurrent_tasks: { label: 'Max Concurrent Tasks', number: true },
  max_archive_tasks_count: { label: 'Max Archive Tasks', number: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const repositorySubsystem = new SubsystemConfigBuilder('Repository')
  .withConfiguration(repositoryConfig)
  .withMetrics(repositoryMetrics)
  .withAliases()
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['name', 'type_label', 'host_name', 'path']
    },
    capacity: {
      title: 'Capacity',
      keys: ['capacity_gb', 'used_space_gb', 'free_space_gb', 'used_percent']
    },
    configuration: {
      title: 'Configuration',
      keys: ['max_concurrent_tasks', 'max_archive_tasks_count']
    }
  })
  .build();

// ============================================================================
// OBJECT STORAGE REPOSITORY SUBSYSTEM
// ============================================================================

export const objectStorageSubsystem = new SubsystemConfigBuilder('Object Storage Repository')
  .withConfiguration(repositoryConfig)  // Same config as repository
  .withMetrics(repositoryMetrics)       // Same metrics as repository
  .withAliases()
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['name', 'type_label', 'description']
    },
    capacity: {
      title: 'Capacity',
      keys: ['capacity_gb', 'used_space_gb', 'free_space_gb', 'used_percent']
    }
  })
  .build();

// ============================================================================
// SCALE-OUT REPOSITORY SUBSYSTEM
// ============================================================================

const scaleOutRepositoryConfig = {
  repository_id: { label: 'Repository ID', trim: true },
  name: { label: 'Name', trim: true },
  description: { label: 'Description', trim: true },
  performance_extents_count: { label: 'Performance Extents', number: true },
  capacity_extent_enabled: { label: 'Capacity Extent Enabled', trim: true },
  capacity_extent_offload_type: { label: 'Offload Type', trim: true },
  archive_extent_enabled: { label: 'Archive Extent Enabled', trim: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const scaleOutRepositorySubsystem = new SubsystemConfigBuilder('Scale-Out Repository')
  .withConfiguration(scaleOutRepositoryConfig)
  .withMetrics(repositoryMetrics)  // Same metrics as repository
  .withAliases()
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['name', 'description', 'performance_extents_count']
    },
    tiers: {
      title: 'Tiers',
      keys: ['capacity_extent_enabled', 'capacity_extent_offload_type', 'archive_extent_enabled']
    }
  })
  .build();

// ============================================================================
// PROXY SUBSYSTEM
// ============================================================================

const proxyConfig = {
  proxy_id: { label: 'Proxy ID', trim: true },
  name: { label: 'Name', trim: true },
  type: { label: 'Type', trim: true },
  type_label: { label: 'Type Label', trim: true },
  description: { label: 'Description', trim: true },
  server_id: { label: 'Server ID', trim: true },
  server_name: { label: 'Server Name', trim: true },
  server_type: { label: 'Server Type', trim: true },
  max_tasks_count: { label: 'Max Tasks', number: true },
  transport_mode: { label: 'Transport Mode', trim: true },
  failover_to_network: { label: 'Failover to Network', trim: true },
  host_to_proxy_encryption: { label: 'Encryption', trim: true },
  status: { label: 'Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const proxySubsystem = new SubsystemConfigBuilder('Proxy')
  .withConfiguration(proxyConfig)
  .withMetrics(proxyMetrics)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['name', 'type_label', 'server_name', 'status']
    },
    configuration: {
      title: 'Configuration',
      keys: ['max_tasks_count', 'transport_mode', 'failover_to_network', 'host_to_proxy_encryption']
    }
  })
  .build();

// ============================================================================
// MANAGED SERVER SUBSYSTEM (Swagger ManagedServerModel)
// ============================================================================

const managedServerConfig = {
  server_id: { label: 'Server ID', trim: true },
  name: { label: 'Name', trim: true },
  type: { label: 'Type', trim: true },
  type_label: { label: 'Type Label', trim: true },
  description: { label: 'Description', trim: true },
  status: { label: 'Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  credentials_id: { label: 'Credentials ID', trim: true },
  port: { label: 'Port', number: true },
  vi_host_type: { label: 'VI Host Type', trim: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const managedServerSubsystem = SubsystemConfigBuilder.withoutMetrics('Managed Server')
  .withConfiguration(managedServerConfig)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['name', 'type_label', 'status']
    },
    connection: {
      title: 'Connection',
      keys: ['port', 'vi_host_type', 'credentials_id']
    }
  })
  .build();

// ============================================================================
// JOB SUBSYSTEMS (Swagger JobStateModel)
// ============================================================================

const jobConfig = {
  job_id: { label: 'Job ID', trim: true },
  name: { label: 'Name', trim: true },
  type: { label: 'Type', trim: true },
  type_label: { label: 'Type Label', trim: true },
  description: { label: 'Description', trim: true },
  is_disabled: { label: 'Disabled', trim: true },
  status: { label: 'Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  last_result: { label: 'Last Result', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  progress_percent: { label: 'Progress %', number: true },
  last_run: { label: 'Last Run', number: true, unit: UNIT.timestamp },
  next_run: { label: 'Next Run', number: true, unit: UNIT.timestamp },
  next_run_policy: { label: 'Next Run Policy', trim: true },
  workload: { label: 'Workload', trim: true },
  objects_count: { label: 'Protected Objects', number: true },
  high_priority: { label: 'High Priority', trim: true },
  repository_id: { label: 'Repository ID', trim: true },
  repository_name: { label: 'Repository Name', trim: true },
  session_id: { label: 'Session ID', trim: true },
  storage_id: { label: 'Storage ID', trim: true },
  // Session performance
  last_session_duration: { label: 'Duration', trim: true },
  last_session_processing_rate: { label: 'Throughput', trim: true },
  last_session_bottleneck: { label: 'Bottleneck', trim: true },
  last_session_processed_bytes: { label: 'Processed Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 2, multiplier: 1024 },
  last_session_read_bytes: { label: 'Read Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 2, multiplier: 1024 },
  last_session_transferred_bytes: { label: 'Transferred Data', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.tera, decimal: 2, multiplier: 1024 },
  // Retention & storage settings
  retention_type: { label: 'Retention Type', trim: true },
  retention_quantity: { label: 'Retention Quantity', number: true },
  retention_label: { label: 'Retention Policy', trim: true },
  backup_mode_type: { label: 'Backup Mode', trim: true },
  // Protection settings
  encryption_enabled: { label: 'Encryption', trim: true, transform: 'booleanToYesNo' },
  app_aware_processing_enabled: { label: 'App-Aware Processing', trim: true, transform: 'booleanToYesNo' },
  guest_fs_indexing_enabled: { label: 'Guest FS Indexing', trim: true, transform: 'booleanToYesNo' },
  vm_count: { label: 'VM Count', number: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

const jobViews = {
  overview: {
    title: 'Overview',
    keys: ['name', 'type_label', 'status', 'last_result', 'last_run']
  },
  schedule: {
    title: 'Schedule',
    keys: ['next_run', 'next_run_policy', 'is_disabled', 'high_priority']
  },
  storage: {
    title: 'Storage',
    keys: ['repository_name', 'repository_id', 'storage_id']
  },
  details: {
    title: 'Details',
    keys: ['workload', 'objects_count', 'session_id']
  },
  // Job Timeline views
  timeline_summary: {
    title: 'Backup Jobs Summary',
    keys: ['name', 'type_label', 'status', 'last_result', 'progress_percent', 'objects_count', 'last_run', 'repository_name']
  },
  session_performance: {
    title: 'Session Performance',
    keys: ['name', 'last_session_duration', 'last_session_processing_rate', 'last_session_bottleneck', 'last_session_processed_bytes', 'last_session_read_bytes', 'last_session_transferred_bytes']
  },
  storage_retention: {
    title: 'Storage & Retention',
    keys: ['name', 'repository_name', 'retention_label', 'backup_mode_type', 'encryption_enabled']
  },
  protection: {
    title: 'Protection Settings',
    keys: ['encryption_enabled', 'app_aware_processing_enabled', 'guest_fs_indexing_enabled', 'vm_count']
  }
};

const jobModalGenerators = {
  virtual_machines: {
    title: 'Virtual Machines',
    type: 'table',
    columns: [
      { key: 'name', label: 'VM Name', trim: true },
      { key: 'host', label: 'Host', trim: true },
      { key: 'type', label: 'Type', trim: true },
      { key: 'object_id', label: 'Object ID', trim: true },
      { key: 'size', label: 'Size', trim: true }
    ]
  },
  fs_indexing_settings: {
    title: 'FS Indexing Settings',
    type: 'table',
    columns: [
      { key: 'vmName', label: 'VM Name', trim: true },
      { key: 'vmObjectId', label: 'Object ID', trim: true },
      { key: 'windowsMode', label: 'Windows Mode', trim: true },
      { key: 'windowsPaths', label: 'Windows Paths', trim: true },
      { key: 'linuxMode', label: 'Linux Mode', trim: true },
      { key: 'linuxPaths', label: 'Linux Paths', trim: true }
    ]
  }
};

function buildJobSubsystem(label: string) {
  return new SubsystemConfigBuilder(label)
    .withMetrics(veeambrJobMetrics)
    .withConfiguration(jobConfig)
    .withViews(jobViews)
    .withModalGenerators(jobModalGenerators)
    .withAliases()
    .build();
}

export const vmBackupSubsystem = buildJobSubsystem('VM Backup');
export const agentBackupSubsystem = buildJobSubsystem('Agent Backup');
export const backupCopySubsystem = buildJobSubsystem('Backup Copy');
export const cloudBackupSubsystem = buildJobSubsystem('Cloud Backup');
export const vmReplicaSubsystem = buildJobSubsystem('VM Replica');
export const fileBackupSubsystem = buildJobSubsystem('File Backup');
export const sureBackupSubsystem = buildJobSubsystem('SureBackup');
export const entraIdBackupSubsystem = buildJobSubsystem('Entra ID Backup');

// ============================================================================
// BACKUP SUBSYSTEM
// ============================================================================

const backupConfig = {
  backup_id: { label: 'Backup ID', trim: true },
  name: { label: 'Name', trim: true },
  type: { label: 'Type', trim: true },
  job_id: { label: 'Job ID', trim: true },
  job_name: { label: 'Job Name', trim: true },
  platform_name: { label: 'Platform', trim: true },
  vm_count: { label: 'VM Count', number: true },
  restore_points_count: { label: 'Restore Points', number: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const backupSubsystem = SubsystemConfigBuilder.withoutMetrics('Backup')
  .withConfiguration(backupConfig)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['name', 'type', 'platform_name', 'job_name']
    },
    details: {
      title: 'Details',
      keys: ['vm_count', 'restore_points_count']
    }
  })
  .build();

// ============================================================================
// EXPORT ALL SUBSYSTEMS
// ============================================================================

export const allSubsystems = {
  device: deviceSubsystem,
  repository: repositorySubsystem,
  objectstorage: objectStorageSubsystem,
  scaleoutrepository: scaleOutRepositorySubsystem,
  //proxy: proxySubsystem,
  managedserver: managedServerSubsystem,
  //backup: backupSubsystem,
  // Job subsystems
  vmbackup: vmBackupSubsystem,
  agentbackup: agentBackupSubsystem,
  backupcopy: backupCopySubsystem,
  cloudbackup: cloudBackupSubsystem,
  vmreplica: vmReplicaSubsystem,
  filebackup: fileBackupSubsystem,
  surebackup: sureBackupSubsystem,
  entraidbackup: entraIdBackupSubsystem
};
