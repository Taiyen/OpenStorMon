import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { IConfiguration } from '@metrics/Classes';

export const backupConfigurations: IConfiguration = {
  domain: {
    label: "Datamover",
  },
  start_time: {
    label: "Start time",
  },
  end_time: {
    label: "End time",
  },
  successful: {
    label: "Successful",
  },
  failed: {
    label: "Failed",
  },
  completion_code: {
    label: "Completion code",
  },
  volume_name: {
    label: 'Volume',
    trim: false
  },
  library_name: {
    label: 'Library',
  },
  drive_name: {
    label: 'Drive',
  },
  online: {
    label: 'Online',
    valueChecker: {
      correct: ['yes'],
    }
  },
  drive_online: {
    label: 'Drive online',
    valueChecker: {
      correct: ['yes'],
    }
  },
  path_online: {
    label: 'Path online',
    valueChecker: {
      correct: ['yes'],
    },
    trim: false
  },
  access: {
    label: 'Access',
    valueChecker: {
      correct: ['readwrite'],
    }
  },
  stgpool_name: {
    label: 'Pool',
  },
  source_name: {
    label: 'Source',
  },
  destination_name: {
    label: 'Destination',
  },
  device: {
    label: 'Device',
  },
  source_type: {
    label: 'Source type',
  },
  destination_type: {
    label: 'Destination Type',
  },
  locked: {
    label: 'Locked',
    valueChecker: {
      correct: ['no'],
    }
  },
  write_errors: {
    label: 'Write Errors',
  },
  read_errors: {
    label: 'Read Errors',
  },
  status: {
    label: 'Status',
    valueChecker: {
      correct: ['completed'],
    }
  },
  wwn: {
    label: 'WWN',
  },
  drive_state: {
    label: 'State',
  },
  active_log_dir: {
    label: 'Active dir',
    trim: false
  },
  arch_log_dir: {
    label: 'Archive dir',
    trim: false
  },
  afailover_log_dir: {
    label: 'Failover dir',
    trim: false
  },
  mirror_log_dir: {
    label: 'Mirror dir',
    trim: false
  },
  database_name: {
    label: 'Database name',
  },
  date_time: {
    label: 'Date',
  },
  severity: {
    label: 'Severity',
  },
  message: {
    label: 'Message',
  },
  originator: {
    label: 'Originator',
  },
  ownername: {
    label: 'Owner name',
  },
  nodename: {
    label: 'Node name',
  },
  full_dev_class: {
    label: 'Dev class',
  },
  encrypt_db_backup: {
    label: 'Encrypt Backup',
  },
  compress_db_backups: {
    label: 'Compress Backups',
  },
  last_reorg: {
    label: 'Last reorg',
  },
  last_backup_date: {
    label: 'Last Backup',
  },
  node_name: {
    label: 'Node',
  },
  nodetype: {
    label: 'Node Type',
  },
  platform_name: {
    label: 'Platform',
  },
  client_version: {
    label: 'Version',
  },
  client_level: {
    label: 'Level',
  },
  client_os_level: {
    label: 'OS Level',
  },
  lastsess_duration: {
    label: 'Last Session Duration',
  },
  lastsess_mediawait: {
    label: 'Last Session Mediawait',
  },
  lastacc_time: {
    label: 'Last Access',
  },
  filespace_name: {
    label: 'Filespace',
  },
  filespace_type: {
    label: 'Type',
  },
  macaddr: {
    label: 'MAC address',
  },
  utilization_percent: {
    label: 'Ulitized',
    decimal: 0,
    unit: UNIT.percent,
  },
  pct_utilized: {
    label: 'Ulitized',
    decimal: 0,
    unit: UNIT.percent,
  },
  last_backup_complete: {
    label: 'Last Backup',
  },
  last_snapshot_complete: {
    label: 'Last Snapshot',
  },
  schedule_name: {
    label: 'Schedule',
  },
  domain_name: {
    label: 'Datamover',
  },
  chg_time: {
    label: 'Change',
  },
  server_name: {
    label: 'Server Name',
  },
  platform: {
    label: 'Platform',
  },
  version: {
    label: 'Version',
  },
  server_hla: {
    label: 'Server hla',
  },
  server_lla: {
    label: 'Server lla',
  },
  crossdefine: {
    label: 'Crossdefine',
  },
  licensecompliance: {
    label: 'License',
  },
  scheduled_start: {
    label: 'Schedule Start',
  },
  actual_start: {
    label: 'Actual Start',
  },
  element_name: {
    label: 'Element Name',
  },
  element: {
    label: 'Element',
  },
  element_string: {
    label: 'Element String',
  },
  activity_date: {
    label: 'Activity Date',
  },
  activity_name: {
    label: 'Activity Name',
  },
  element_state: {
    label: 'Element State',
  },
  minutes: {
    label: 'Minutes in use',
  },
  elaptime: {
    label: 'Elapsed time',
  },
  collocgroup_name: {
    label: 'Collocation Group Name',
  },
  guid: {
    label: 'GUID',
  },
  tcp_address: {
    label: 'TCP Address',
  },
  tcp_name: {
    label: 'TCP Name',
  },
  client_sublevel: {
    label: 'Client Sublevel',
  },
  backdelete: {
    label: 'Back Delete',
  },
  archdelete: {
    label: 'Client Level',
  },
  node_id: {
    label: 'ID',
  },
  drive_serial: {
    label: 'Serial',
  },
  last_update: {
    label: 'Last Update',
  },
  allocated_to: {
    label: 'Allocated To',
  },
  acs_drive_id: {
    label: 'ACS Drive ID',
  },
  drive_type: {
    label: 'Drive Type',
  },
  last_archive_complete: {
    label: 'Last Archive Complete',
  },
  backup_end: {
    label: 'Backup End',
  },
  backup_start: {
    label: 'Backup Start',
  },
  filespace_id: {
    label: 'ID',
  },
  filespace_hexname: {
    label: 'Hex Name',
  },
  drive: {
    label: 'Drive',
  },
  library: {
    label: 'Library',
  },
  serial: {
    label: 'Serial',
  },
  volume: {
    label: 'Volume',
  },
  capacity: {
    label: 'Capacity',
  },
  compression: {
    label: 'Compression',
  },
  client_release: {
    label: 'Release',
  },
  device_type: {
    label: 'Device Type',
  },
};
