import { SubsystemConfigBuilder } from '@xormon/service/metrics/class/SubsystemConfigBuilder';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TABLE_STYLE_CLASS, UNIT_PREFIX } from '@xormon/common/constants/pageResponse.constants';
import { mediaAgentMetrics, storageMetrics, commvaultJobMetrics, libraryMetrics } from './metrics';
import { Color } from '@const/color.constants';

// ============================================================================
// DEVICE (CommCell) SUBSYSTEM
// ============================================================================

const deviceConfig = {
  commcell_name: { label: 'CommCell Name', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },
  cs_guid: { label: 'CommServe GUID', trim: true },
  hostname: { label: 'Hostname', trim: true },
  version: { label: 'Version', trim: true },
  cs_version_info: { label: 'CommServe Version Info', trim: true },
  release_name: { label: 'Release Name', trim: true },
  release_id: { label: 'Release ID', number: true },
  os_type: { label: 'OS Type', trim: true },
  timezone: { label: 'Time Zone', trim: true },
  timezone_id: { label: 'Time Zone ID', number: true },
  timezone_name: { label: 'Time Zone Name', trim: true },
  current_sp_version: { label: 'Current SP Version', number: true },
  installed_sp_version: { label: 'Installed SP Version', number: true }
};

export const deviceSubsystem = new SubsystemConfigBuilder('Device')
  .withConfiguration(deviceConfig)
  .withMetrics(storageMetrics)
  .withCustomLinks()
  .withViews({
    details: {
      title: 'Overview',
      keys: ['commcell_name', 'commcell_id', 'cs_guid', 'hostname', 'version', 'release_name', 'release_id', 'os_type', 'timezone', 'current_sp_version', 'installed_sp_version']
    }
  })
  .withOverview({
    sections: {
      configuration: {
        'System': { keys: ['commcell_name', 'hostname', 'version', 'os_type', 'timezone'] }
      },
      healthStatus: true,
      capacity: true,
    },
    graphs: [
      // Job Activities - aggregated from all job types
      {
        label: "Job Activities",
        partialMetrics: [
          { metric: 'jobs_completed', color: Color.metric.tertiary, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_failed', color: Color.metric.primary, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_killed', color: Color.metric.extended.fifth, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_pending', color: Color.metric.extended.first, type: 'line', aggregate: 'sum', stacked: false },
          { metric: 'jobs_running', color: Color.metric.secondary, type: 'line', aggregate: 'sum', stacked: false }
        ],
        childSubsystem: ['vmbackup', 'sqlbackup', 'oraclebackup', 'oracleracbackup', 'filesystembackup', 'exchangebackup', 'mysqlbackup', 'postgresqlbackup', 'sybasebackup', 'notesbackup', 'activedirectorybackup', 'sapbackup', 'microsoft365backup', 'hypervbackup', 'sharepointbackup', 'otherbackup']
      },
      // Active Jobs
      {
        label: "Active Jobs",
        partialMetrics: [
          { metric: 'jobs_running', color: Color.metric.primary, type: 'line', aggregate: 'sum', stacked: false }
        ],
        childSubsystem: ['vmbackup', 'sqlbackup', 'oraclebackup', 'oracleracbackup', 'filesystembackup', 'exchangebackup', 'mysqlbackup', 'postgresqlbackup', 'sybasebackup', 'notesbackup', 'activedirectorybackup', 'sapbackup', 'microsoft365backup', 'hypervbackup', 'sharepointbackup', 'otherbackup']
      },
      // Throughput
      {
        label: "Throughput",
        partialMetrics: [
          { metric: 'current_throughput_bps', color: Color.metric.primary, type: 'line', aggregate: 'sum', stacked: false }
        ],
        childSubsystem: ['vmbackup', 'sqlbackup', 'oraclebackup', 'oracleracbackup', 'filesystembackup', 'exchangebackup', 'mysqlbackup', 'postgresqlbackup', 'sybasebackup', 'notesbackup', 'activedirectorybackup', 'sapbackup', 'microsoft365backup', 'hypervbackup', 'sharepointbackup', 'otherbackup']
      },
      // Data Volume
      {
        label: "Data Volume",
        partialMetrics: [
          { metric: 'size_of_application', color: Color.metric.primary, type: 'line', aggregate: 'sum', stacked: false }
        ],
        childSubsystem: ['vmbackup', 'sqlbackup', 'oraclebackup', 'oracleracbackup', 'filesystembackup', 'exchangebackup', 'mysqlbackup', 'postgresqlbackup', 'sybasebackup', 'notesbackup', 'activedirectorybackup', 'sapbackup', 'microsoft365backup', 'hypervbackup', 'sharepointbackup', 'otherbackup']
      },
      // Files Transferred
      {
        label: "Files Transferred",
        partialMetrics: [
          { metric: 'num_of_files_transferred', color: Color.metric.primary, type: 'line', aggregate: 'sum', stacked: false }
        ],
        childSubsystem: ['vmbackup', 'sqlbackup', 'oraclebackup', 'oracleracbackup', 'filesystembackup', 'exchangebackup', 'mysqlbackup', 'postgresqlbackup', 'sybasebackup', 'notesbackup', 'activedirectorybackup', 'sapbackup', 'microsoft365backup', 'hypervbackup', 'sharepointbackup', 'otherbackup']
      },
      // File Transfer Rate
      {
        label: "File Rate",
        partialMetrics: [
          { metric: 'files_per_second', color: Color.metric.primary, type: 'line', aggregate: 'sum', stacked: false }
        ],
        childSubsystem: ['vmbackup', 'sqlbackup', 'oraclebackup', 'oracleracbackup', 'filesystembackup', 'exchangebackup', 'mysqlbackup', 'postgresqlbackup', 'sybasebackup', 'notesbackup', 'activedirectorybackup', 'sapbackup', 'microsoft365backup', 'hypervbackup', 'sharepointbackup', 'otherbackup']
      },
      // Storage Capacity
      {
        label: "Storage Capacity",
        partialMetrics: [
          { metric: 'capacity_used', color: Color.metric.data.capacity.used, type: 'area', aggregate: 'sum', stacked: true, order: 0 },
          { metric: 'capacity_free', color: Color.metric.data.capacity.free, type: 'area', aggregate: 'sum', stacked: true, order: 1 },
          { metric: 'size_on_disk', color: Color.metric.secondary, type: 'line', aggregate: 'sum', stacked: false, order: 3 },
          { metric: 'capacity_total', color: Color.metric.data.capacity.total, type: 'line', aggregate: 'sum', stacked: false, order: 4 }
        ],
        childSubsystem: ['diskstorage', 'cloudstorage', 'hyperscalestorage', 'localstorage']
      }

    ]
  })
  .build();

// ============================================================================
// ALERT SUBSYSTEM
// ============================================================================

const alertConfig = {
  alert_id: { label: 'Alert ID', number: true },
  severity: { label: 'Severity', trim: true },
  detected_criterion: { label: 'Detection Criterion', trim: true },
  alert_type: { label: 'Alert Type', trim: true },
  info: { label: 'Alert Message', trim: true },
  notes: { label: 'Notes', trim: true },
  detected_time: { label: 'Detected Time', number: true, unit: UNIT.timestamp },
  client_id: { label: 'Client ID', number: true },
  client_name: { label: 'Client Name', trim: true },
  job_id: { label: 'Job ID', number: true },
  read_status: { label: 'Read Status', trim: true },
  pin_status: { label: 'Pin Status', trim: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  commcell_display_name: { label: 'CommCell Display Name', trim: true }
};

export const alertSubsystem = SubsystemConfigBuilder.withoutMetrics('Alert')
  .withExcludedTools({
    alerting: true,
    customGroup: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(alertConfig)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['severity', 'alert_type', 'info', 'detected_criterion', 'detected_time', 'client_name', 'read_status', 'pin_status', 'notes']
    },
    details: {
      title: 'Details',
      keys: ['alert_id', 'severity', 'detected_criterion', 'alert_type', 'info', 'notes', 'read_status', 'pin_status', 'client_name', 'job_id', 'commcell_name']
    }
  })
  .build();

// ============================================================================
// EVENT SUBSYSTEM
// ============================================================================

const eventConfig = {
  event_id: { label: 'Event ID', number: true },
  severity: { label: 'Severity', number: true },
  event_code: { label: 'Event Code', trim: true },
  description: { label: 'Description', trim: true },
  subsystem: { label: 'Subsystem', trim: true },
  time_source: { label: 'Event Time', number: true, unit: UNIT.timestamp },
  acknowledge: { label: 'Acknowledged', number: true },
  client_id: { label: 'Client ID', number: true },
  client_name: { label: 'Client Name', trim: true },
  job_id: { label: 'Job ID', number: true },
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const eventSubsystem = SubsystemConfigBuilder.withoutMetrics('Event')
  .withExcludedTools({
    alerting: true,
    customGroup: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(eventConfig)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['severity', 'description', 'time_source', 'client_name', 'acknowledge']
    },
    details: {
      title: 'Details',
      keys: ['event_id', 'event_code', 'subsystem', 'time_source', 'acknowledge', 'client_id', 'client_name', 'job_id']
    }
  })
  .build();

// ============================================================================
// MEDIAAGENT SUBSYSTEM
// ============================================================================

// MediaAgent Configuration (v4 API fields)
const mediaAgentConfig = {
  media_agent_id: { label: 'MediaAgent ID', number: true },
  media_agent_name: { label: 'MediaAgent Name', trim: true },
  display_name: { label: 'Display Name', trim: true },
  description: { label: 'Description', trim: true },
  net_host_name: { label: 'Network Hostname', trim: true },
  status: { label: 'Status', trim: true }, // ONLINE, OFFLINE, MAINTENANCE
  offline_reason: { label: 'Offline Reason', trim: true }, // Human-readable
  offline_reason_value: { label: 'Offline Reason Code', number: true },
  os_id: { label: 'OS ID', number: true },
  os_name: { label: 'OS Name', trim: true },
  os_type: { label: 'OS Type', trim: true },
  version: { label: 'Service Pack Version', trim: true },
  release_id: { label: 'Release ID', number: true },
  is_unlicensed_ma: { label: 'Unlicensed', trim: true, transform: 'booleanToYesNo' },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  timestamp: { label: 'Last Update', number: true, unit: UNIT.timestamp }
};

export const mediaAgentSubsystem = SubsystemConfigBuilder.withoutMetrics('MediaAgent')
  .withExcludedTools({
    alerting: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(mediaAgentConfig)
  .withViews({
    overview: {
      title: 'Configuration',
      keys: ['os_name', 'os_type', 'version', 'net_host_name', 'company_name', 'is_unlicensed_ma', 'offline_reason']
    }
  })
  .build();

// ============================================================================
// DISK STORAGE SUBSYSTEM
// ============================================================================

const diskStorageConfig = {
  disk_storage_name: { label: 'Disk Storage Name', trim: true },
  disk_storage_id: { label: 'Disk Storage ID', number: true },
  disk_storage_guid: { label: 'Disk Storage GUID', trim: true },
  storage_type: { label: 'Storage Type', trim: true },
  storage_pool_type: { label: 'Storage Pool Type', trim: true },
  status: { label: 'Status', trim: true },
  capacity: { label: 'Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  free_space: { label: 'Free Space', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_on_disk: { label: 'Size on Disk', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  library_vendor_type: { label: 'Library Vendor Type', number: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  dedupe_savings_percent: { label: 'Deduplication Savings %', number: true },
  encryption_enabled: { label: 'Encryption Enabled', trim: true, transform: 'booleanToYesNo' },
  encryption_key_length: { label: 'Encryption Key Length', number: true },
  encryption_cipher: { label: 'Encryption Cipher', trim: true },
  encryption_key_provider_id: { label: 'Key Provider ID', number: true },
  encryption_key_provider_name: { label: 'Key Provider Name', trim: true },
  backup_locations: { label: 'Backup Locations', trim: true },
  associated_plans: { label: 'Associated Plans', trim: true },
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const diskStorageSubsystem = new SubsystemConfigBuilder('Disk Storage')
  .withConfiguration(diskStorageConfig)
  .withMetrics(storageMetrics)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['disk_storage_id', 'disk_storage_guid', 'storage_type',
        'storage_pool_type', 'library_vendor_type', 'encryption_enabled', 'encryption_key_length',
        'encryption_cipher', 'encryption_key_provider_name', 'backup_locations',
        'associated_plans']
    }
  })
  .withModalGenerators({
    backup_locations: {
      title: 'Backup Locations',
      type: 'table',
      columns: [
        { key: 'id', label: 'ID', number: true },
        { key: 'name', label: 'Name', trim: true },
        { key: 'status', label: 'Status', trim: true }
      ]
    },
    associated_plans: {
      title: 'Associated Plans',
      type: 'table',
      columns: [
        { key: 'id', label: 'Plan ID', number: true },
        { key: 'name', label: 'Plan Name', trim: true }
      ]
    }
  })
  .build();

// ============================================================================
// CLIENT SUBSYSTEM (simplified - full config is very large)
// ============================================================================

const clientConfig = {
  client_name: { label: 'Client Name', trim: true },
  client_id: { label: 'Client ID', number: true },
  hostname: { label: 'Hostname', trim: true },
  display_name: { label: 'Display Name', trim: true },
  client_guid: { label: 'Client GUID', trim: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  iscsi_port: { label: 'iSCSI Port', number: true },
  evmgrc_port: { label: 'EVMGRC Port', number: true },
  cvd_port: { label: 'CVD Port', number: true },
  cluster_type: { label: 'Cluster Type', number: true },
  is_deleted_client: { label: 'Deleted Client', trim: true, transform: 'booleanToYesNo' },
  client_description: { label: 'Description', trim: true },
  install_directory: { label: 'Install Directory', trim: true },
  version: { label: 'Version', trim: true },
  update_status: { label: 'Update Status', number: true },
  galaxy_release: { label: 'Release', trim: true },
  os_type: { label: 'OS Type', trim: true },
  os_subtype: { label: 'OS Subtype', trim: true },
  os_id: { label: 'OS ID', number: true },
  os_name: { label: 'OS Name', trim: true },
  processor_type: { label: 'Processor Type', trim: true },
  clock_skew_seconds: { label: 'Clock Skew (seconds)', number: true },
  timezone_id: { label: 'Timezone ID', number: true },
  timezone_name: { label: 'Timezone', trim: true },
  timezone_set_by_user: { label: 'Timezone Set By User', trim: true, transform: 'booleanToYesNo' },
  client_interface: { label: 'Client Interface', trim: true },
  byte_order: { label: 'Byte Order', trim: true },
  configure_firewall: { label: 'Configure Firewall', trim: true, transform: 'booleanToYesNo' },
  is_trivial_config: { label: 'Trivial Config', trim: true, transform: 'booleanToYesNo' },
  is_roaming_client: { label: 'Roaming Client', trim: true, transform: 'booleanToYesNo' },
  is_dmz: { label: 'DMZ Client', trim: true, transform: 'booleanToYesNo' },
  firewall_lockdown: { label: 'Firewall Lockdown', trim: true, transform: 'booleanToYesNo' },
  force_ssl: { label: 'Force SSL', trim: true, transform: 'booleanToYesNo' },
  tunnel_port: { label: 'Tunnel Port', number: true },
  is_commserver: { label: 'CommServe Server', trim: true, transform: 'booleanToYesNo' },
  is_media_agent: { label: 'MediaAgent', trim: true, transform: 'booleanToYesNo' },
  is_virtual_client: { label: 'Virtual Client', trim: true, transform: 'booleanToYesNo' },
  is_personal_workstation: { label: 'Personal Workstation', trim: true, transform: 'booleanToYesNo' },
  client_no_physical_machine: { label: 'No Physical Machine', trim: true, transform: 'booleanToYesNo' },
  is_1touch_client: { label: '1-Touch Client', trim: true, transform: 'booleanToYesNo' },
  perform_client_side_dedup: { label: 'Client-Side Dedup', trim: true, transform: 'booleanToYesNo' },
  client_side_dedup_type: { label: 'Dedup Type', number: true },
  enable_client_disk_cache: { label: 'Client Disk Cache', trim: true, transform: 'booleanToYesNo' },
  enable_high_latency_opt: { label: 'High Latency Optimization', trim: true, transform: 'booleanToYesNo' },
  cache_buffer_size_mb: { label: 'Cache Buffer Size (MB)', number: true },
  max_cache_db: { label: 'Max Cache DB', number: true },
  cache_source: { label: 'Cache Source', number: true },
  is_remote_cache_enabled: { label: 'Remote Cache Enabled', trim: true, transform: 'booleanToYesNo' },
  dm2_cache_threshold_mb: { label: 'DM2 Cache Threshold (MB)', number: true },
  dm2_cache_retention_days: { label: 'DM2 Cache Retention (days)', number: true },
  dm2_cache_dir: { label: 'DM2 Cache Directory', trim: true },
  block_level_cache_dir: { label: 'Block Level Cache Dir', trim: true },
  job_priority: { label: 'Job Priority', number: true },
  job_results_threshold_mb: { label: 'Job Results Threshold (MB)', number: true },
  job_results_retention_days: { label: 'Job Results Retention (days)', number: true },
  job_results_dir: { label: 'Job Results Directory', trim: true },
  queue_jobs_if_conflicting: { label: 'Queue Conflicting Jobs', trim: true, transform: 'booleanToYesNo' },
  enable_network_throttle: { label: 'Network Throttle', trim: true, transform: 'booleanToYesNo' },
  enable_retry_on_network_error: { label: 'Retry On Network Error', trim: true, transform: 'booleanToYesNo' },
  retry_count_on_network_error: { label: 'Retry Count', number: true },
  retry_frequency_seconds: { label: 'Retry Frequency (seconds)', number: true },
  encryption_settings: { label: 'Encryption Settings', number: true },
  cipher_type: { label: 'Cipher Type', number: true },
  encrypt_key_length: { label: 'Encryption Key Length', number: true },
  enable_access_control: { label: 'Access Control', trim: true, transform: 'booleanToYesNo' },
  restore_access_flag: { label: 'Restore Access Flag', number: true },
  enable_snap_backups: { label: 'Snap Backups', trim: true, transform: 'booleanToYesNo' },
  snap_backup_ma_installed: { label: 'Snap Backup MA Installed', trim: true, transform: 'booleanToYesNo' },
  is_qsnap_installed: { label: 'QSnap Installed', trim: true, transform: 'booleanToYesNo' },
  enable_content_indexing: { label: 'Content Indexing', trim: true, transform: 'booleanToYesNo' },
  content_index_engine_installed: { label: 'Content Index Engine', trim: true, transform: 'booleanToYesNo' },
  is_indexing_v2: { label: 'Indexing V2', trim: true, transform: 'booleanToYesNo' },
  optimize_data_for_search: { label: 'Optimize For Search', trim: true, transform: 'booleanToYesNo' },
  is_web_server_installed: { label: 'Web Server Installed', trim: true, transform: 'booleanToYesNo' },
  is_web_search_server_installed: { label: 'Web Search Server', trim: true, transform: 'booleanToYesNo' },
  is_dc_installed: { label: 'Data Classification', trim: true, transform: 'booleanToYesNo' },
  file_level_analytics_license: { label: 'File Level Analytics', trim: true, transform: 'booleanToYesNo' },
  auto_update_location: { label: 'Auto Update Location', trim: true },
  store_patch_locally: { label: 'Store Patch Locally', trim: true, transform: 'booleanToYesNo' },
  binary_set_id: { label: 'Binary Set ID', number: true },
  rpo_minutes: { label: 'RPO (minutes)', number: true },
  rto_minutes: { label: 'RTO (minutes)', number: true },
  exclude_from_sla: { label: 'Exclude From SLA', trim: true, transform: 'booleanToYesNo' },
  enable_data_recovery: { label: 'Data Recovery', trim: true, transform: 'booleanToYesNo' },
  enable_data_management: { label: 'Data Management', trim: true, transform: 'booleanToYesNo' },
  enable_online_content_index: { label: 'Online Content Index', trim: true, transform: 'booleanToYesNo' }
};

export const clientSubsystem = SubsystemConfigBuilder.withoutMetrics('Client')
  .withExcludedTools({
    alerting: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(clientConfig)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['client_name', 'hostname', 'os_name', 'version', 'clock_skew_seconds']
    },
    system: {
      title: 'System',
      keys: ['client_id', 'client_guid', 'commcell_name', 'client_description', 'install_directory', 'galaxy_release', 'update_status', 'os_type', 'os_subtype', 'processor_type', 'timezone_name', 'timezone_set_by_user', 'is_commserver', 'is_media_agent', 'is_virtual_client', 'is_personal_workstation', 'cluster_type']
    },
    network: {
      title: 'Network',
      keys: ['evmgrc_port', 'cvd_port', 'tunnel_port', 'client_interface', 'configure_firewall', 'is_trivial_config', 'is_dmz', 'is_roaming_client', 'firewall_lockdown', 'force_ssl', 'enable_network_throttle', 'enable_retry_on_network_error', 'retry_count_on_network_error']
    },
    backup: {
      title: 'Backup',
      keys: ['perform_client_side_dedup', 'client_side_dedup_type', 'enable_client_disk_cache', 'enable_high_latency_opt', 'cache_buffer_size_mb', 'max_cache_db', 'dm2_cache_threshold_mb', 'dm2_cache_retention_days', 'dm2_cache_dir', 'job_priority', 'job_results_retention_days', 'queue_jobs_if_conflicting', 'enable_snap_backups', 'is_qsnap_installed']
    },
    security_sla: {
      title: 'Security & SLA',
      keys: ['encryption_settings', 'cipher_type', 'encrypt_key_length', 'enable_access_control', 'restore_access_flag', 'rpo_minutes', 'rto_minutes', 'exclude_from_sla', 'enable_data_recovery', 'enable_data_management', 'file_level_analytics_license', 'is_dc_installed']
    }
  })
  .build();

// ============================================================================
// AGENT SUBSYSTEM
// ============================================================================

const agentConfig = {
  application_id: { label: 'Application ID', number: true },
  app_name: { label: 'Agent Type', trim: true },
  client_id: { label: 'Client ID', number: true },
  client_name: { label: 'Client Name', trim: true },
  agent_version: { label: 'Version', trim: true },
  install_date: { label: 'Install Date', number: true, unit: UNIT.timestamp },
  is_marked_deleted: { label: 'Marked Deleted', trim: true, transform: 'booleanToYesNo' },
  comm_cell_id: { label: 'CommCell ID', number: true }
};

export const agentSubsystem = SubsystemConfigBuilder.withoutMetrics('Agent')
  .withExcludedTools({
    alerting: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(agentConfig)
  .withViews({
    overview: {
      title: 'Agents',
      keys: ['app_name', 'agent_version', 'install_date']
    },
    details: {
      title: 'Details',
      keys: ['application_id', 'app_name', 'client_id', 'client_name', 'agent_version', 'install_date', 'comm_cell_id']
    }
  })
  .build();

// ============================================================================
// INSTANCE SUBSYSTEM
// ============================================================================

const instanceConfig = {
  instance_id: { label: 'Instance ID', number: true },
  instance_name: { label: 'Instance Name', trim: true },
  server: { label: 'Server', trim: true },
  client_id: { label: 'Client ID', number: true },
  client_name: { label: 'Client Name', trim: true },
  vendor: { label: 'Vendor', trim: true },
  database_engine: { label: 'Database Engine', trim: true },
  status: { label: 'Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  not_ready_reason: { label: 'Not Ready Reason', trim: true },
  last_backup_job_id: { label: 'Last Backup Job ID', number: true },
  last_backup_status: { label: 'Last Backup Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  last_backup_time: { label: 'Last Backup Time', number: true, unit: UNIT.timestamp },
  last_backup_failure_reason: { label: 'Failure Reason', trim: true },
  sla_status: { label: 'SLA Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  application_size: { label: 'Application Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  plan_id: { label: 'Plan ID', number: true },
  plan_name: { label: 'Plan Name', trim: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_name: { label: 'CommCell Name', trim: true }
};

export const instanceSubsystem = SubsystemConfigBuilder.withoutMetrics('Instance')
  .withExcludedTools({
    alerting: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(instanceConfig)
  .withViews({
    overview: {
      title: 'Instances',
      keys: ['instance_name', 'database_engine', 'status', 'last_backup_status', 'last_backup_time', 'sla_status', 'application_size']
    },
    details: {
      title: 'Details',
      keys: ['instance_id', 'instance_name', 'server', 'client_name', 'vendor', 'database_engine', 'status', 'not_ready_reason', 'last_backup_job_id', 'last_backup_status', 'last_backup_time', 'last_backup_failure_reason', 'sla_status', 'application_size', 'plan_name', 'company_name', 'commcell_name']
    }
  })
  .build();

// ============================================================================
// STORAGE POOL SUBSYSTEM
// ============================================================================

const storagePoolConfig = {
  // Basic identification
  storage_pool_name: { label: 'Storage Pool Name', trim: true },
  storage_pool_id: { label: 'Storage Pool ID', number: true },
  storage_pool_guid: { label: 'Storage Pool GUID', trim: true },

  // Status
  status: { label: 'Status', trim: true },
  status_code: { label: 'Status Code', number: true },

  // Type and structure
  storage_pool_type: { label: 'Storage Pool Type', number: true },
  storage_type: { label: 'Storage Type', trim: true },
  number_of_nodes: { label: 'Number of Nodes', number: true },

  // Capacity
  total_capacity: { label: 'Total Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  total_free_space: { label: 'Total Free Space', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_on_disk: { label: 'Size on Disk', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  application_size: { label: 'Application Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },

  // Storage configuration
  device_path: { label: 'Device Path', trim: true },
  retention: { label: 'Retention', trim: true },
  nodes_per_block: { label: 'Nodes Per Block', number: true },
  redundancy_factor: { label: 'Redundancy Factor', number: true },
  disperse_factor: { label: 'Disperse Factor', number: true },

  // Media information
  num_of_media: { label: 'Number of Media', number: true },
  num_of_cleaning_media: { label: 'Number of Cleaning Media', number: true },
  num_of_spare_media: { label: 'Number of Spare Media', number: true },

  // Performance
  last_day_throughput: { label: 'Last Day Throughput', trim: true },

  // Dedup DB Details
  store_name: { label: 'Store Name', trim: true },
  store_name_alias: { label: 'Store Name Alias', trim: true },
  store_id: { label: 'Store ID', number: true },
  ddb_version: { label: 'Dedup DB Version', number: true },
  no_of_partitions: { label: 'Number of Partitions', number: true },
  dedup_flags: { label: 'Dedup Flags', number: true },
  store_flags: { label: 'Store Flags', number: true },
  max_allowed_connections: { label: 'Max Allowed Connections', number: true },
  number_of_jobs: { label: 'Number of Jobs', number: true },
  unique_blocks_of_store: { label: 'Unique Blocks of Store', number: true },
  commcell_id: { label: 'CommCell ID', number: true },
  baseline_size: { label: 'Baseline Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  total_data_size: { label: 'Total Data Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  fragmented_space_size: { label: 'Fragmented Space Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  baseline_application_size: { label: 'Baseline Application Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  total_app_size: { label: 'Total App Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  primary_records_percentage: { label: 'Primary Records Percentage', number: true },
  prune_pending: { label: 'Prune Pending', number: true },
  dedup_saving_percent: { label: 'Dedup Saving Percent', trim: true },
  dedup_saving_size: { label: 'Dedup Saving Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_on_media: { label: 'Size on Media', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  sealed_time: { label: 'Sealed Time', number: true, unit: UNIT.timestamp },
  creation_time: { label: 'Creation Time', number: true, unit: UNIT.timestamp },
  max_avg_qi_time: { label: 'Max Avg QI Time', number: true },
  avg_qi_time_of_store: { label: 'Avg QI Time of Store', number: true },
  retention_cycles_for_copy: { label: 'Retention Cycles for Copy', number: true },
  retention_days_for_copy: { label: 'Retention Days for Copy', number: true },
  free_space_on_library: { label: 'Free Space on Library', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },

  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const storagePoolSubsystem = SubsystemConfigBuilder.withoutMetrics('Storage Pool')
  .withExcludedTools({
    alerting: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(storagePoolConfig)
  //.withMetrics(storageMetrics)
  .withViews({
    overview: {
      title: 'Storage Pool Overview',
      keys: ['status', 'storage_type', 'storage_pool_type', 'number_of_nodes']
    },
    properties: {
      title: 'Properties',
      keys: ['storage_pool_name', 'storage_pool_id', 'storage_pool_guid', 'storage_type', 'storage_pool_type', 'number_of_nodes', 'status']
    },
    configuration: {
      title: 'Configuration',
      keys: ['device_path', 'retention', 'nodes_per_block', 'redundancy_factor', 'disperse_factor', 'num_of_media', 'num_of_cleaning_media', 'num_of_spare_media', 'last_day_throughput']
    },
    dedup: {
      title: 'Deduplication',
      keys: ['store_name', 'store_name_alias', 'ddb_version', 'no_of_partitions', 'dedup_saving_percent', 'dedup_saving_size', 'unique_blocks_of_store', 'fragmented_space_size', 'prune_pending']
    },
    details: {
      title: 'Details',
      keys: ['storage_pool_name', 'storage_pool_id', 'storage_pool_guid', 'storage_type', 'status', 'device_path', 'retention', 'redundancy_factor', 'disperse_factor', 'num_of_media', 'store_name', 'ddb_version']
    }
  })
  .build();

// ============================================================================
// CLOUD STORAGE SUBSYSTEM
// ============================================================================

const cloudStorageConfig = {
  cloud_storage_name: { label: 'Cloud Storage Name', trim: true },
  cloud_storage_id: { label: 'Cloud Storage ID', number: true },
  cloud_storage_guid: { label: 'Cloud Storage GUID', trim: true },
  storage_type: { label: 'Storage Type', trim: true },
  storage_pool_type: { label: 'Storage Pool Type', trim: true },
  status: { label: 'Status', trim: true },
  capacity: { label: 'Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  free_space: { label: 'Free Space', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_on_disk: { label: 'Size on Disk', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  cloud_storage_class_id: { label: 'Cloud Storage Class ID', number: true },
  cloud_storage_class_name: { label: 'Cloud Storage Class', trim: true },
  region_id: { label: 'Region ID', number: true },
  region_name: { label: 'Region Name', trim: true },
  region_display_name: { label: 'Region Display Name', trim: true },
  library_vendor_type: { label: 'Library Vendor Type', number: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  dedupe_savings_percent: { label: 'Deduplication Savings %', number: true },
  encryption_enabled: { label: 'Encryption Enabled', trim: true, transform: 'booleanToYesNo' },
  encryption_key_length: { label: 'Encryption Key Length', number: true },
  encryption_cipher: { label: 'Encryption Cipher', trim: true },
  encryption_key_provider_id: { label: 'Key Provider ID', number: true },
  encryption_key_provider_name: { label: 'Key Provider Name', trim: true },
  backup_locations: { label: 'Backup Locations', trim: true },
  associated_plans: { label: 'Associated Plans', trim: true },
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const cloudStorageSubsystem = new SubsystemConfigBuilder('Cloud Storage')
  .withConfiguration(cloudStorageConfig)
  .withMetrics(storageMetrics)
  .withViews({
    overview: {
      title: 'Cloud Storage Overview',
      keys: ['status', 'storage_pool_type', 'region_display_name', 'cloud_storage_class_name']
    },
    properties: {
      title: 'Properties',
      keys: ['cloud_storage_name', 'cloud_storage_id', 'storage_type', 'storage_pool_type', 'region_display_name', 'cloud_storage_class_name', 'company_name', 'commcell_name']
    },
    configuration: {
      title: 'Configuration',
      keys: ['encryption_enabled', 'encryption_cipher', 'encryption_key_provider_name', 'backup_locations', 'associated_plans']
    },
    details: {
      title: 'Details',
      keys: ['cloud_storage_name', 'cloud_storage_id', 'cloud_storage_guid', 'storage_type', 'storage_pool_type', 'region_display_name', 'cloud_storage_class_name', 'encryption_enabled', 'encryption_key_length', 'encryption_cipher', 'encryption_key_provider_name', 'backup_locations', 'associated_plans', 'company_name', 'commcell_name']
    }
  })
  .withModalGenerators({
    backup_locations: {
      title: 'Backup Locations',
      type: 'table',
      columns: [
        { key: 'id', label: 'ID', number: true },
        { key: 'name', label: 'Name', trim: true },
        { key: 'status', label: 'Status', trim: true }
      ]
    },
    associated_plans: {
      title: 'Associated Plans',
      type: 'table',
      columns: [
        { key: 'id', label: 'Plan ID', number: true },
        { key: 'name', label: 'Plan Name', trim: true }
      ]
    }
  })
  .build();

// ============================================================================
// HYPERSCALE STORAGE SUBSYSTEM
// ============================================================================

const hyperScaleStorageConfig = {
  hyper_scale_storage_name: { label: 'HyperScale Storage Name', trim: true },
  hyper_scale_storage_id: { label: 'HyperScale Storage ID', number: true },
  hyper_scale_storage_guid: { label: 'HyperScale Storage GUID', trim: true },
  storage_type: { label: 'Storage Type', trim: true },
  storage_pool_type: { label: 'Storage Pool Type', trim: true },
  status: { label: 'Status', trim: true },
  capacity: { label: 'Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  free_space: { label: 'Free Space', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_on_disk: { label: 'Size on Disk', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  library_name: { label: 'Library Name', trim: true },
  device_path: { label: 'Device Path', trim: true },
  total_capacity: { label: 'Total Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  total_free_space: { label: 'Total Free Space', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  resiliency: { label: 'Resiliency', trim: true },
  deduplication_savings: { label: 'Deduplication Savings', trim: true },
  nodes: { label: 'Nodes', trim: true },
  nodes_count: { label: 'Nodes Count', number: true },
  library_vendor_type: { label: 'Library Vendor Type', number: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  encryption_enabled: { label: 'Encryption Enabled', trim: true, transform: 'booleanToYesNo' },
  encryption_key_length: { label: 'Encryption Key Length', number: true },
  encryption_cipher: { label: 'Encryption Cipher', trim: true },
  encryption_key_provider_id: { label: 'Key Provider ID', number: true },
  encryption_key_provider_name: { label: 'Key Provider Name', trim: true },
  associated_plans: { label: 'Associated Plans', trim: true },
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const hyperScaleStorageSubsystem = new SubsystemConfigBuilder('HyperScale Storage')
  .withConfiguration(hyperScaleStorageConfig)
  .withMetrics(storageMetrics)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['status', 'storage_pool_type', 'nodes_count']
    },
    nodes: {
      title: 'Nodes',
      keys: ['nodes']
    },
    properties: {
      title: 'Properties',
      keys: ['hyper_scale_storage_name', 'hyper_scale_storage_id', 'storage_type', 'storage_pool_type', 'library_name', 'device_path', 'resiliency', 'deduplication_savings', 'nodes_count', 'company_name', 'commcell_name']
    },
    configuration: {
      title: 'Configuration',
      keys: ['encryption_enabled', 'encryption_cipher', 'encryption_key_provider_name', 'associated_plans']
    },
    details: {
      title: 'Details',
      keys: ['hyper_scale_storage_name', 'hyper_scale_storage_id', 'storage_type', 'storage_pool_type', 'library_name', 'device_path', 'resiliency', 'deduplication_savings', 'nodes_count', 'encryption_enabled', 'encryption_key_length', 'encryption_cipher', 'encryption_key_provider_name', 'associated_plans', 'company_name', 'commcell_name']
    }
  })
  .withModalGenerators({
    nodes: {
      title: 'Node',
      type: 'table',
      columns: [
        { key: 'id', label: 'ID', number: true },
        { key: 'name', label: 'Node Name', trim: true },
        { key: 'status', label: 'Status', trim: true }
      ]
    },
    associated_plans: {
      title: 'Associated Plans',
      type: 'table',
      columns: [
        { key: 'id', label: 'Plan ID', number: true },
        { key: 'name', label: 'Plan Name', trim: true }
      ]
    }
  })
  .build();

// ============================================================================
// TAPE STORAGE SUBSYSTEM
// ============================================================================

const tapeStorageConfig = {
  tape_storage_name: { label: 'Tape Storage Name', trim: true },
  tape_storage_id: { label: 'Tape Storage ID', number: true },
  tape_storage_guid: { label: 'Tape Storage GUID', trim: true },
  storage_type: { label: 'Storage Type', trim: true },
  status: { label: 'Status', trim: true },
  manufacturer: { label: 'Manufacturer', trim: true },
  model: { label: 'Model', trim: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const tapeStorageSubsystem = new SubsystemConfigBuilder('Tape Storage')
  .withExcludedTools({
    alerting: true,
    reporter: {
      performance: true
    },
    exporter: {
      performance: true
    }
  })
  .withConfiguration(tapeStorageConfig)
  .withViews({
    overview: {
      title: 'Tape Storage Overview',
      keys: ['status', 'storage_type', 'manufacturer', 'model']
    },
    properties: {
      title: 'Properties',
      keys: ['tape_storage_name', 'tape_storage_id', 'storage_type', 'status', 'manufacturer', 'model', 'company_name', 'commcell_name']
    },
    details: {
      title: 'Details',
      keys: ['tape_storage_name', 'tape_storage_id', 'tape_storage_guid', 'storage_type', 'status', 'manufacturer', 'model', 'company_name', 'commcell_name']
    }
  })
  .build();

// ============================================================================
// LOCAL STORAGE SUBSYSTEM
// ============================================================================

const localStorageConfig = {
  local_storage_name: { label: 'Local Storage Name', trim: true },
  local_storage_id: { label: 'Local Storage ID', number: true },
  local_storage_guid: { label: 'Local Storage GUID', trim: true },
  storage_type: { label: 'Storage Type', trim: true },
  status: { label: 'Status', trim: true },
  manufacturer: { label: 'Manufacturer', trim: true },
  model: { label: 'Model', trim: true },
  capacity: { label: 'Capacity', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  free_space: { label: 'Free Space', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_on_disk: { label: 'Size on Disk', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  dedupe_savings_percent: { label: 'Deduplication Savings %', number: true },
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company Name', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },
  commcell_name: { label: 'CommCell Name', trim: true },
  encryption_enabled: { label: 'Encryption Enabled', trim: true, transform: 'booleanToYesNo' },
  encryption_key_length: { label: 'Encryption Key Length', number: true },
  encryption_cipher: { label: 'Encryption Cipher', trim: true },
  encryption_key_provider_id: { label: 'Key Provider ID', number: true },
  encryption_key_provider_name: { label: 'Key Provider Name', trim: true },
  backup_locations: { label: 'Backup Locations', trim: true },
  associated_plans: { label: 'Associated Plans', trim: true },
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

export const localStorageSubsystem = new SubsystemConfigBuilder('Local Storage')
  .withConfiguration(localStorageConfig)
  .withMetrics(storageMetrics)
  .withViews({
    overview: {
      title: 'Local Storage Overview',
      keys: ['status', 'storage_type', 'manufacturer', 'model']
    },
    capacity: {
      title: 'Capacity',
      keys: ['capacity', 'free_space', 'size_on_disk', 'dedupe_savings_percent']
    },
    usage: {
      title: 'Usage',
      keys: ['capacity', 'free_space', 'size_on_disk']
    },
    properties: {
      title: 'Properties',
      keys: ['local_storage_name', 'local_storage_id', 'storage_type', 'status', 'manufacturer', 'model', 'company_name', 'commcell_name']
    },
    configuration: {
      title: 'Configuration',
      keys: ['encryption_enabled', 'encryption_cipher', 'encryption_key_provider_name', 'backup_locations', 'associated_plans']
    },
    details: {
      title: 'Details',
      keys: ['local_storage_name', 'local_storage_id', 'local_storage_guid', 'storage_type', 'status', 'manufacturer', 'model', 'encryption_enabled', 'encryption_key_length', 'encryption_cipher', 'encryption_key_provider_name', 'backup_locations', 'associated_plans', 'company_name', 'commcell_name']
    }
  })
  .withModalGenerators({
    backup_locations: {
      title: 'Backup Locations',
      type: 'table',
      columns: [
        { key: 'id', label: 'ID', number: true },
        { key: 'name', label: 'Name', trim: true },
        { key: 'status', label: 'Status', trim: true }
      ]
    },
    associated_plans: {
      title: 'Associated Plans',
      type: 'table',
      columns: [
        { key: 'id', label: 'Plan ID', number: true },
        { key: 'name', label: 'Plan Name', trim: true }
      ]
    }
  })
  .build();

// ============================================================================
// LIBRARY SUBSYSTEM
// ============================================================================

const libraryConfig = {
  library_name: { label: 'Library Name', trim: true },
  library_id: { label: 'Library ID', number: true },
  library_type: { label: 'Library Type', number: true, transform: 'formatLibraryType' },
  library_vendor_id: { label: 'Library Vendor ID', number: true },
  description: { label: 'Description', trim: true },
  status: { label: 'Status', trim: true },
  is_online: { label: 'Online', trim: true, transform: 'booleanToYesNo' },
  offline_reason: { label: 'Offline Reason', trim: true },
  is_enabled: { label: 'Enabled', trim: true, transform: 'booleanToYesNo' },
  manufacturer: { label: 'Manufacturer', trim: true },
  model: { label: 'Model', trim: true },
  vendor: { label: 'Vendor', trim: true },
  firmware_revision: { label: 'Firmware Revision', trim: true },
  serial_number: { label: 'Serial Number', trim: true },
  controller: { label: 'Controller', trim: true },
  barcode_reader: { label: 'Barcode Reader', trim: true },

  // Media counts
  num_of_media: { label: 'Number of Media', number: true },
  num_of_cleaning_media: { label: 'Cleaning Media', number: true },
  num_of_spare_media: { label: 'Spare Media', number: true },
  num_of_full_media: { label: 'Full Media', number: true },
  num_of_aged_media: { label: 'Aged Media', number: true },
  num_of_appendable_media: { label: 'Appendable Media', number: true },
  num_of_active_media: { label: 'Active Media', number: true },
  num_of_media_exporting: { label: 'Media Exporting', number: true },

  // Slots & Drives
  num_of_slots: { label: 'Total Slots', number: true },
  num_of_reg_slots: { label: 'Regular Slots', number: true },
  num_of_reg_slot_occupied: { label: 'Regular Slots Occupied', number: true },
  num_of_ie_slots: { label: 'IE Slots', number: true },
  num_of_ie_slot_occupied: { label: 'IE Slots Occupied', number: true },
  num_of_drives: { label: 'Total Drives', number: true },
  num_of_drives_offline: { label: 'Drives Offline', number: true },

  // Mount Paths
  num_of_mount_path: { label: 'Mount Paths', number: true },
  associated_media_agents: { label: 'Associated MediaAgents', trim: true },
  online_mount_paths: { label: 'Online Mount Paths', trim: true },
  mount_path_usage: { label: 'Mount Path Usage', trim: true },

  // Capacity (for disk libraries)
  total_capacity: { label: 'Total Capacity', trim: true },
  total_free_space: { label: 'Total Free Space', trim: true },
  total_available_space: { label: 'Total Available Space', trim: true },

  // Throughput & Activity
  last_backup_time: { label: 'Last Backup Time', trim: true },
  last_restore_time: { label: 'Last Restore Time', trim: true },
  last_day_throughput: { label: 'Last Day Throughput', trim: true },
  last_hour_throughput: { label: 'Last Hour Throughput', trim: true },
  bytes_backed_up_in_last_1h: { label: 'Bytes Backed Up (1h)', trim: true },
  bytes_backed_up_in_last_24h: { label: 'Bytes Backed Up (24h)', trim: true },

  // Storage configuration
  storage_pool_type: { label: 'Storage Pool Type', number: true },
  extended_attributes: { label: 'Extended Attributes', number: true },

  // Reservations
  backup_reservations: { label: 'Backup Reservations', number: true },
  auxiliary_copy_write_reservations: { label: 'Auxiliary Copy Reservations', number: true },
  total_number_of_write_reservations: { label: 'Total Write Reservations', number: true }
};

export const librarySubsystem = new SubsystemConfigBuilder('Library')
  .withConfiguration(libraryConfig)
  .withMetrics(libraryMetrics)
  .withViews({
    overview: {
      title: 'Overview',
      keys: ['library_type', 'manufacturer', 'model', 'is_online', 'last_backup_time']
    },
    capacity: {
      title: 'Capacity',
      keys: ['total_capacity', 'total_free_space', 'total_available_space', 'num_of_media', 'num_of_full_media', 'num_of_appendable_media', 'num_of_slots', 'num_of_reg_slots', 'num_of_reg_slot_occupied', 'num_of_ie_slots', 'num_of_ie_slot_occupied']
    },
    performance: {
      title: 'Performance',
      keys: ['num_of_drives', 'num_of_drives_offline', 'num_of_active_media', 'last_day_throughput', 'last_hour_throughput', 'bytes_backed_up_in_last_1h', 'bytes_backed_up_in_last_24h']
    },
    deduplication: {
      title: 'Media & Data',
      keys: ['num_of_media', 'num_of_full_media', 'num_of_appendable_media', 'num_of_spare_media', 'num_of_aged_media', 'num_of_cleaning_media', 'num_of_active_media']
    },
    mountpaths: {
      title: 'Mount Paths',
      keys: ['num_of_mount_path', 'online_mount_paths', 'mount_path_usage', 'associated_media_agents']
    },
    activity: {
      title: 'Activity',
      keys: ['last_backup_time', 'last_restore_time', 'last_day_throughput', 'last_hour_throughput', 'bytes_backed_up_in_last_1h', 'bytes_backed_up_in_last_24h', 'backup_reservations', 'auxiliary_copy_write_reservations', 'total_number_of_write_reservations']
    },
    hardware: {
      title: 'Hardware',
      keys: ['manufacturer', 'model', 'vendor', 'firmware_revision', 'serial_number', 'controller', 'barcode_reader', 'description']
    },
    details: {
      title: 'Details',
      keys: ['library_id', 'library_type', 'library_vendor_id', 'manufacturer', 'model', 'vendor', 'firmware_revision', 'serial_number', 'controller', 'barcode_reader', 'is_online', 'is_enabled', 'offline_reason']
    }
  })
  .build();

// ============================================================================
// JOB SUBSYSTEMS - Based on BaseCommvaultJobSchema
// ============================================================================

/**
 * Common job configuration columns
 * These match ALL fields from generateConfiguration() - flat structure
 * All units in base SI: bytes, bytes/second, seconds
 */
const jobConfig = {
  // === Job Identification ===
  job_id: { label: 'Job ID', number: true },
  job_type: { label: 'Job Type', trim: true },
  localized_operation_name: { label: 'Operation', trim: true },
  op_type: { label: 'Operation Type', number: true },
  app_type_name: { label: 'Application Type', trim: true },

  // === Status & Alerts ===
  status: { label: 'Status', trim: true, styleClass: TABLE_STYLE_CLASS.healthStatus },
  localized_status: { label: 'Localized Status', trim: true },
  status_color: { label: 'Status Color', trim: true },
  alert_color_level: { label: 'Alert Level', number: true },
  error_type: { label: 'Error Type', number: true },
  pending_reason: { label: 'Pending Reason', trim: true },
  pending_reason_error_code: { label: 'Pending Error Code', trim: true },

  // === Backup Level ===
  backup_level: { label: 'Backup Level', number: true },
  backup_level_name: { label: 'Backup Level Name', trim: true },
  localized_backup_level_name: { label: 'Backup Level (Localized)', trim: true },
  backup_set_name: { label: 'Backup Set', trim: true },

  // === Timing ===
  job_start_time: { label: 'Start Time', number: true, unit: UNIT.timestamp },
  job_end_time: { label: 'End Time', number: true, unit: UNIT.timestamp },
  job_elapsed_time: { label: 'Elapsed Time', number: true, unit: UNIT.second },
  attempt_start_time: { label: 'Attempt Start Time', number: true, unit: UNIT.timestamp },
  last_update_time: { label: 'Last Update', number: true, unit: UNIT.timestamp },

  // === Progress & Phase ===
  percent_complete: { label: 'Progress %', number: true, unit: UNIT.percent },
  current_phase: { label: 'Current Phase', number: true },
  current_phase_name: { label: 'Phase Name', trim: true },
  current_phase_type: { label: 'Phase Type', number: true },
  phase_percentages_list: { label: 'Phase Percentages', trim: true },
  phase_timings_list: { label: 'Phase Timings', trim: true },

  // === Size & Data ===
  size_of_application: { label: 'Source Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  size_of_media_on_disk: { label: 'Backup Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  est_media_size: { label: 'Estimated Size', number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 },
  percent_savings: { label: 'Savings %', number: true, unit: UNIT.percent },

  // === Throughput (bytes/second, displayed as MB/s) ===
  current_throughput_bps: { label: 'Current Throughput', number: true, unit: UNIT.bytes_per_second, prefix: UNIT_PREFIX.mega },
  average_throughput_bps: { label: 'Average Throughput', number: true, unit: UNIT.bytes_per_second, prefix: UNIT_PREFIX.mega },

  // === Files & Folders ===
  total_num_of_files: { label: 'Total Files', number: true },
  total_failed_files: { label: 'Failed Files', number: true },
  total_failed_folders: { label: 'Failed Folders', number: true },
  num_of_files_transferred: { label: 'Files Transferred', number: true },

  // === Job Attributes & Flags ===
  is_visible: { label: 'Visible', trim: true, transform: 'booleanToYesNo' },
  is_aged: { label: 'Aged', trim: true, transform: 'booleanToYesNo' },
  is_preemptable: { label: 'Preemptable', trim: true, transform: 'booleanToYesNo' },
  job_attributes: { label: 'Job Attributes', number: true },
  job_attributes_ex: { label: 'Job Attributes Ex', number: true },
  job_submit_error_code: { label: 'Submit Error Code', number: true },
  distributed_apps_cluster_type: { label: 'Cluster Type', number: true },
  vsa_parent_job_id: { label: 'Parent Job ID', number: true },

  // === Subclient (from nested object - now flat) ===
  client_id: { label: 'Client ID', number: true },
  client_name: { label: 'Client Name', trim: true },
  instance_id: { label: 'Instance ID', number: true },
  instance_name: { label: 'Instance Name', trim: true },
  backupset_id: { label: 'Backup Set ID', number: true },
  backupset_name: { label: 'Backup Set Name', trim: true },
  subclient_id: { label: 'Subclient ID', number: true },
  subclient_name: { label: 'Subclient Name', trim: true },
  application_id: { label: 'Application ID', number: true },
  app_name: { label: 'Application', trim: true },
  workload_id: { label: 'Workload ID', number: true },
  commcell_name: { label: 'CommCell Name', trim: true },

  // === Destination Client ===
  dest_client_id: { label: 'Destination Client ID', number: true },
  dest_client_name: { label: 'Destination Client', trim: true },
  dest_client_display_name: { label: 'Destination Display Name', trim: true },
  dest_display_client_id: { label: 'Destination Display Client ID', number: true },

  // === Storage Policy ===
  storage_policy_id: { label: 'Storage Policy ID', number: true },
  storage_policy_name: { label: 'Storage Policy', trim: true },

  // === Plan ===
  plan_id: { label: 'Plan ID', number: true },
  plan_name: { label: 'Plan Name', trim: true },

  // === Data Source ===
  data_source_id: { label: 'Data Source ID', number: true },

  // === Company ===
  company_id: { label: 'Company ID', number: true },
  company_name: { label: 'Company', trim: true },
  commcell_id: { label: 'CommCell ID', number: true },

  // === User ===
  user_id: { label: 'User ID', number: true },
  user_name: { label: 'User', trim: true },

  // === Client Groups (JSON string) ===
  client_groups: { label: 'Client Groups', trim: true },

  // === Metadata ===
  timestamp: { label: 'Timestamp', number: true, unit: UNIT.timestamp }
};

/**
 * Common views definition for all job subsystems
 * Organized into logical sections for better UX
 */
const jobViews = {
  overview: {
    title: 'Overview',
    keys: ['job_id', 'job_type', 'status', 'backup_level_name', 'percent_complete', 'client_name', 'instance_name', 'job_start_time', 'job_elapsed_time']
  },
  progress: {
    title: 'Progress & Performance',
    keys: ['percent_complete', 'current_phase_name', 'job_elapsed_time', 'current_throughput_bps', 'average_throughput_bps', 'num_of_files_transferred', 'last_update_time']
  },
  data: {
    title: 'Data & Files',
    keys: ['size_of_application', 'size_of_media_on_disk', 'est_media_size', 'percent_savings', 'total_num_of_files', 'num_of_files_transferred', 'total_failed_files', 'total_failed_folders']
  },
  timing: {
    title: 'Timing',
    keys: ['job_start_time', 'job_end_time', 'job_elapsed_time', 'attempt_start_time', 'last_update_time']
  },
  relationships: {
    title: 'Relationships',
    keys: ['client_name', 'client_id', 'instance_name', 'instance_id', 'backupset_name', 'subclient_name', 'storage_policy_name', 'plan_name', 'dest_client_name', 'user_name', 'company_name', 'commcell_name']
  },
  status: {
    title: 'Status & Alerts',
    keys: ['status', 'localized_status', 'alert_color_level', 'error_type', 'pending_reason', 'pending_reason_error_code', 'current_phase_name', 'current_phase_type']
  },
  advanced: {
    title: 'Advanced',
    keys: ['job_attributes', 'job_attributes_ex', 'is_visible', 'is_aged', 'is_preemptable', 'distributed_apps_cluster_type', 'vsa_parent_job_id', 'workload_id', 'phase_percentages_list', 'phase_timings_list']
  },
  details: {
    title: 'Complete Details',
    keys: ['job_id', 'job_type', 'localized_operation_name', 'op_type', 'app_type_name', 'status', 'localized_status', 'backup_level_name', 'backup_set_name', 'job_start_time', 'job_end_time', 'job_elapsed_time', 'percent_complete', 'size_of_application', 'size_of_media_on_disk', 'percent_savings', 'client_name', 'instance_name', 'storage_policy_name']
  },
  jobDetails: {
    title: 'Job Details',
    sections: {
      jobOverview: {
        title: 'Job Overview',
        keys: [
          'job_id', 'job_type', 'status', 'localized_status', 'backup_level_name',
          'current_phase_name', 'percent_complete', 'job_start_time', 'job_end_time',
          'job_elapsed_time', 'last_update_time'
        ]
      },
      performanceData: {
        title: 'Performance & Data',
        keys: [
          'current_throughput_bps', 'average_throughput_bps', 'size_of_application',
          'size_of_media_on_disk', 'percent_savings', 'num_of_files_transferred',
          'total_failed_files', 'total_failed_folders'
        ]
      },
      environmentResources: {
        title: 'Environment & Resources',
        keys: [
          'client_name', 'instance_name', 'backupset_name', 'subclient_name',
          'storage_policy_name', 'plan_name', 'commcell_name'
        ]
      }
    }
  }
};

/**
 * VM Backup subsystem (VMware, Hyper-V, Azure — applicationId 106)
 */
export const vmBackupSubsystem = new SubsystemConfigBuilder('VM Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * SQL Backup subsystem
 */
export const sqlBackupSubsystem = new SubsystemConfigBuilder('SQL Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Oracle Backup subsystem
 */
export const oracleBackupSubsystem = new SubsystemConfigBuilder('Oracle Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * File System Backup subsystem
 */
export const fileSystemBackupSubsystem = new SubsystemConfigBuilder('File System Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Exchange Backup subsystem
 */
export const exchangeBackupSubsystem = new SubsystemConfigBuilder('Exchange Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * MySQL Backup subsystem
 */
export const mysqlBackupSubsystem = new SubsystemConfigBuilder('MySQL Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * PostgreSQL Backup subsystem
 */
export const postgresqlBackupSubsystem = new SubsystemConfigBuilder('PostgreSQL Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Active Directory Backup subsystem
 */
export const activeDirectoryBackupSubsystem = new SubsystemConfigBuilder('Active Directory Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * SAP Backup subsystem
 */
export const sapBackupSubsystem = new SubsystemConfigBuilder('SAP Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Microsoft 365 Backup subsystem
 */
export const microsoft365BackupSubsystem = new SubsystemConfigBuilder('Microsoft 365 Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Hyper-V Backup subsystem — legacy placeholder.
 * Commvault Virtual Server jobs (incl. Hyper-V) use applicationId 106 → vmbackup.
 * Kept for schema/entity compatibility; hidden from alerting, reporting, search, CMDB.
 */
export const hypervBackupSubsystem = new SubsystemConfigBuilder('Hyper-V Backup')
  .withExcludedTools({
    alerting: true,
    customGroup: true,
    reporter: true,
    exporter: true,
  })
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * SharePoint Backup subsystem
 */
export const sharepointBackupSubsystem = new SubsystemConfigBuilder('SharePoint Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Oracle RAC Backup subsystem
 */
export const oracleRacBackupSubsystem = new SubsystemConfigBuilder('Oracle RAC Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Sybase Backup subsystem
 */
export const sybaseBackupSubsystem = new SubsystemConfigBuilder('Sybase Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Notes Backup subsystem (Lotus Notes/Domino)
 */
export const notesBackupSubsystem = new SubsystemConfigBuilder('Notes Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

/**
 * Other Backup subsystem (fallback for unknown types)
 */
export const otherBackupSubsystem = new SubsystemConfigBuilder('Other Backup')
  .withMetrics(commvaultJobMetrics)
  .withConfiguration(jobConfig)
  .withViews(jobViews)
  .build();

// ============================================================================
// JOB TIMELINE SUBSYSTEM - for Gantt diagram visualization
// ============================================================================

/**
 * Job Timeline configuration columns for Gantt diagram
 */
const jobTimelineConfig = {
  job_name: { label: 'Job Name', trim: true },
  job_status: { label: 'Job Status', number: true }
};

/**
 * Job Timeline metrics for Gantt diagram visualization
 */
const jobTimelineMetrics = {
  job_status: {
    label: 'Job Status',
    unit: UNIT.empty,
    decimal: 0,
    number: true,
    trim: false
  },
  job_name: {
    label: 'Job Name',
    unit: UNIT.empty,
    decimal: 0,
    number: false,
    trim: true
  }
};

/**
 * Job Timeline subsystem - used exclusively for Gantt diagram timeline visualization
 * Not a regular job type, but a special subsystem for tracking job states over time
 */
export const jobTimelineSubsystem = new SubsystemConfigBuilder('Job Timeline')
  .withMetrics(jobTimelineMetrics)
  .withConfiguration(jobTimelineConfig)
  .build();

// ============================================================================
// EXPORT ALL SUBSYSTEMS
// ============================================================================

export const allSubsystems = {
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

  // Job subsystems
  vmbackup: vmBackupSubsystem,
  sqlbackup: sqlBackupSubsystem,
  oraclebackup: oracleBackupSubsystem,
  oracleracbackup: oracleRacBackupSubsystem,
  filesystembackup: fileSystemBackupSubsystem,
  exchangebackup: exchangeBackupSubsystem,
  mysqlbackup: mysqlBackupSubsystem,
  postgresqlbackup: postgresqlBackupSubsystem,
  sybasebackup: sybaseBackupSubsystem,
  notesbackup: notesBackupSubsystem,
  activedirectorybackup: activeDirectoryBackupSubsystem,
  sapbackup: sapBackupSubsystem,
  microsoft365backup: microsoft365BackupSubsystem,
  hypervbackup: hypervBackupSubsystem,
  sharepointbackup: sharepointBackupSubsystem,
  otherbackup: otherBackupSubsystem,

  // Special subsystems
  jobtimeline: jobTimelineSubsystem  // For Gantt diagram timeline visualization
};

