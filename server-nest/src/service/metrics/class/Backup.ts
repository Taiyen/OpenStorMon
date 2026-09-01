import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IConfiguration, IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from "../Definitions";
import { Color } from "@const/color.constants";
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { commvaultTechnology } from '@xormon/service/menu/menu/commvault/config';
import { veeambrTechnology } from '@xormon/service/menu/menu/veeambr';

const commonVeeamJobMetrics = {
  jobs_avg_duration: {
    ...metricTypes.duration,
    label: 'AVG Duration',
    metric: 'jobs_avg_duration',
  },
  jobs_transferred: {
    ...metricTypes.transferred_bytes,
    metric: 'jobs_transferred',
    label: 'Transffered',
    longLabel: 'Transferred Data',
    color: Color.metric.write
  },
  // jobs_status: {
  //   ...metricTypes.jobs,
  //   unit: UNIT.jobs,
  //   metric: 'jobs_status',
  //   label: 'Status',
  //   longLabel: 'Job Status',
  //   color: Color.palette.green
  // },
  jobs_unknown: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_unknown',
    label: 'Unknown',
    longLabel: 'Status unknown',
    color: Color.palette.brown
  },
  // jobs_none: {
  //   ...metricTypes.jobs,
  //   unit: UNIT.jobs,
  //   metric: 'jobs_none',
  //   label: 'None',
  //   longLabel: 'Status none',
  //   color: Color.palette.black
  // },
  jobs_success: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_success',
    label: 'Success',
    longLabel: 'Status success',
    color: Color.palette.green
  },
  jobs_warning: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_warning',
    label: 'Warning',
    longLabel: 'Status warning',
    color: Color.palette.orange
  },
  jobs_fail: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_fail',
    label: 'Failed',
    longLabel: 'Status failed',
    color: Color.palette.red
  },
  jobs_active: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_active',
    label: 'Running',
    longLabel: 'Status running',
    color: Color.palette.blue
  },
};

export class Backup {

  static configurations: IConfiguration = {
    domain: {
      label: "Domain",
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

  static order: number = 8;
  static defaultGranularity = MetricGranularity.FIVE_MINUTES;
  static technology: ITechnology<IDefaultSubsystem> = {
    ibmtsm: {
      label: 'IBM Spectrum Protect (TSM)',
      order: 3,
      status: {
        explicit: 'device'
      },
      subsystems: {
        device: {
          customLinks: true,
          excluded: {
            reporter: [
              'volume_name',
              'library_name',
              'drive_name',
              'online',
              'drive_online',
              'path_online',
              'access',
              'stgpool_name',
              'source_name',
              'destination_name',
              'device',
              'source_type',
              'destination_type',
              'locked',
              'write_errors',
              'read_errors',
              'status',
              'wwn',
              'drive_state',
              'active_log_dir',
              'arch_log_dir',
              'afailover_log_dir',
              'mirror_log_dir',
              'full_dev_class',
              'encrypt_db_backup',
              'compress_db_backups',
              'node_name',
              'nodetype',
              'client_version',
              'client_level',
              'client_os_level',
              'lastsess_duration',
              'lastsess_mediawait',
              'lastacc_time',
              'filespace_name',
              'filespace_type',
              'macaddr',
              'utilization_percent',
              'last_backup_complete',
              'last_snapshot_complete',
              'schedule_name',
              'domain_name',
              'chg_time',
              'licensecompliance',
              'scheduled_start',
              'actual_start',
              'element_name',
              'element',
              'element_string',
              'activity_date',
              'activity_name',
              'element_state',
              'date_time',
              'severity',
              'message',
              'originator',
              'ownername',
              'nodename',
              'minutes',
              'start_time',
              'end_time',
              'successful',
              'failed',
              'completion_code',
              'domain_name',
              'domain',
              'elaptime',
              'utilization_percent',
              'collocgroup_name',
              'guid',
              'tcp_address',
              'tcp_name',
              'client_sublevel',
              'backdelete',
              'archdelete',
              'node_id',
              'drive_serial',
              'last_update',
              'allocated_to',
              'acs_drive_id',
              'drive_type',
              'last_archive_complete',
              'backup_end',
              'backup_start',
              'filespace_id',
              'filespace_hexname',
            ]
          },
          customTables: {
            device_configuration: {
              label: "Configuration",
              properties: [
                { Device: this.configurations.Device },
                { server_name: this.configurations.server_name },
                { platform: this.configurations.platform },
                { version: this.configurations.version },
                { server_hla: this.configurations.server_hla },
                { server_lla: this.configurations.server_lla },
                { crossdefine: this.configurations.crossdefine },
                { database_name: this.configurations.database_name },
                { last_reorg: this.configurations.last_reorg },
                { last_backup_date: this.configurations.last_backup_date },
              ],
            },
            nodeevent: {
              label: "Node Event",
              properties: [
                { node_name: this.configurations.node_name },
                { scheduled_start: this.configurations.scheduled_start },
                { schedule_name: this.configurations.schedule_name },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            nodeeventhour: {
              label: "Node Event Day",
              properties: [
                { node_name: this.configurations.node_name },
                { scheduled_start: this.configurations.scheduled_start },
                { schedule_name: this.configurations.schedule_name },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            nodeeventday: {
              label: "Node Event Week",
              properties: [
                { node_name: this.configurations.node_name },
                { scheduled_start: this.configurations.scheduled_start },
                { schedule_name: this.configurations.schedule_name },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            nodeeventweek: {
              label: "Node Event Month",
              properties: [
                { node_name: this.configurations.node_name },
                { scheduled_start: this.configurations.scheduled_start },
                { schedule_name: this.configurations.schedule_name },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            adminevent: {
              label: "Admin Event",
              properties: [
                { schedule_name: this.configurations.schedule_name },
                { scheduled_start: this.configurations.scheduled_start },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            admineventhour: {
              label: "Admin Event Day",
              properties: [
                { schedule_name: this.configurations.schedule_name },
                { scheduled_start: this.configurations.scheduled_start },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            admineventday: {
              label: "Admin Event Week",
              properties: [
                { schedule_name: this.configurations.schedule_name },
                { scheduled_start: this.configurations.scheduled_start },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            admineventweek: {
              label: "Admin Event Month",
              properties: [
                { schedule_name: this.configurations.schedule_name },
                { scheduled_start: this.configurations.scheduled_start },
                { elaptime: this.configurations.elaptime },
                { status: this.configurations.status },
              ],
            },
            winvirtual: {
              label: "VM Events",
              properties: [
                { node_name: this.configurations.node_name },
                { domain: this.configurations.domain },
                { start_time: this.configurations.start_time },
                { end_time: this.configurations.end_time },
                { successful: this.configurations.successful },
                { failed: this.configurations.failed },
                { completion_code: this.configurations.completion_code },
              ],
            },
            winvirtualhour: {
              label: "VM Events Day",
              properties: [
                { node_name: this.configurations.node_name },
                { domain: this.configurations.domain },
                { start_time: this.configurations.start_time },
                { end_time: this.configurations.end_time },
                { successful: this.configurations.successful },
                { failed: this.configurations.failed },
                { completion_code: this.configurations.completion_code },
              ],
            },
            winvirtualday: {
              label: "VM Events Week",
              properties: [
                { node_name: this.configurations.node_name },
                { domain: this.configurations.domain },
                { start_time: this.configurations.start_time },
                { end_time: this.configurations.end_time },
                { successful: this.configurations.successful },
                { failed: this.configurations.failed },
                { completion_code: this.configurations.completion_code },
              ],
            },
            winvirtualweek: {
              label: "VM Events Month",
              properties: [
                { node_name: this.configurations.node_name },
                { domain: this.configurations.domain },
                { start_time: this.configurations.start_time },
                { end_time: this.configurations.end_time },
                { successful: this.configurations.successful },
                { failed: this.configurations.failed },
                { completion_code: this.configurations.completion_code },
              ],
            },
            driveusagehour: {
              label: "Drive Usage Day",
              properties: [
                { drive_name: this.configurations.drive_name },
                { start_time: this.configurations.start_time },
                { end_time: this.configurations.end_time },
                { minutes: this.configurations.minutes },
              ],
            },
            monstatus: {
              label: "Status Events",
              properties: [
                { server_name: this.configurations.server_name },
                { activity_date: this.configurations.activity_date },
                { activity_name: this.configurations.activity_name },
                { element_name: this.configurations.element_name },
                { element_state: this.configurations.element_state },
                { element_string: this.configurations.element_string },
              ],
            },
            filespaces: {
              label: "Filespaces",
              properties: [
                { filespace_name: this.configurations.filespace_name },
                { node_name: this.configurations.node_name },
                { filespace_id: this.configurations.filespace_id },
                { filespace_type: this.configurations.filespace_type },
                { capacity: this.configurations.capacity },
                { utilization_percent: this.configurations.utilization_percent },
                { backup_start: this.configurations.backup_start },
                { backup_end: this.configurations.backup_end },
                { filespace_hexname: this.configurations.filespace_hexname },
                { last_backup_complete: this.configurations.last_backup_complete },
                { last_archive_complete: this.configurations.last_archive_complete },
                { last_snapshot_complete: this.configurations.last_snapshot_complete },
                { macaddr: this.configurations.macaddr },
              ],
            },
            fullpath: {
              label: "Path",
              properties: [
                { source_name: this.configurations.source_name },
                { library: this.configurations.library },
                { drive: this.configurations.drive },
                { serial: this.configurations.serial },
                { device: this.configurations.device },
                { drive_state: this.configurations.drive_state },
                { volume: this.configurations.volume },
                { drive_online: this.configurations.drive_online },
                { path_online: this.configurations.path_online },
              ],
            },
            drives: {
              label: "Drives",
              properties: [
                { library_name: this.configurations.library_name },
                { drive_name: this.configurations.drive_name },
                { device_type: this.configurations.device_type },
                { online: this.configurations.online },
                { acs_drive_id: this.configurations.acs_drive_id },
                { drive_state: this.configurations.drive_state },
                { allocated_to: this.configurations.allocated_to },
                { last_update: this.configurations.last_update },
                { drive_serial: this.configurations.drive_serial },
                { volume_name: this.configurations.volume_name },
                { wwn: this.configurations.wwn },
              ],
            },
            node: {
              label: "Node",
              properties: [
                { node_name: this.configurations.node_name },
                { node_id: this.configurations.node_id },
                { platform: this.configurations.platform },
                { domain_name: this.configurations.domain_name },
                { compression: this.configurations.compression },
                { archdelete: this.configurations.archdelete },
                { backdelete: this.configurations.backdelete },
                { locked: this.configurations.locked },
                { lastacc_time: this.configurations.lastacc_time },
                { lastsess_duration: this.configurations.lastsess_duration },
                { lastsess_mediawait: this.configurations.lastsess_mediawait },
                { client_version: this.configurations.client_version },
                { client_release: this.configurations.client_release },
                { client_level: this.configurations.client_level },
                { client_sublevel: this.configurations.client_sublevel },
                { client_os_level: this.configurations.client_os_level },
                { nodetype: this.configurations.nodetype },
                { tcp_name: this.configurations.tcp_name },
                { tcp_address: this.configurations.tcp_address },
                { guid: this.configurations.guid },
                { collocgroup_name: this.configurations.collocgroup_name },
                { macaddr: this.configurations.macaddr },
              ],
            }
          },
          configuration: {
            ...this.configurations,
            admin_schedules: {
              label: "Admin Schedule names",
            },
          },
          label: "Device",
          aliases: true,
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['server_name', 'platform', 'system_version', 'server_hla', 'server_lla', 'crossdefine', 'database_name', 'last_reorg', 'last_backup_date'] }
              },
              environment: ['pool', 'node', 'volume']
            }, graphs: [
              {
                label: "Device - Backup + Archived",
                partialMetrics: [{
                  metric: 'capacity_used',
                  type: 'area',
                  stacked: true
                }],
                childSubsystem: 'activity'
              }, {
                label: "Pool - Utilized",
                partialMetrics: [{
                  metric: 'utilization_percent',
                  type: 'line',
                  stacked: false
                },
                ],
                childSubsystem: 'pool'
              }, {
                label: "Node - Backup",
                partialMetrics: [{
                  metric: 'backup_capacity_total',
                  type: 'area',
                  stacked: true,
                },
                ],
                childSubsystem: 'node',
              }, {
                label: "Node - Archived",
                partialMetrics: [{
                  metric: 'archive_capacity_total',
                  type: 'area',
                  stacked: true
                },
                ],
                childSubsystem: 'node'
              }, {
                label: "Device - Locked Nodes",
                partialMetrics: [{
                  metric: 'nodes_count_locked',
                  type: 'area',
                  stacked: true
                },
                ],
                childSubsystem: 'node'
              }, {
                label: "Device - Scratch Ratio",
                partialMetrics: [{
                  metric: 'scratch_ratio',
                  type: 'area',
                  stacked: true
                },
                ],
                childSubsystem: 'node'
              }, {
                label: "Node - Errored Schedules",
                partialMetrics: [{
                  metric: 'schedule_errored',
                  type: 'area',
                  stacked: true
                },
                ],
                skipNull: true,
                childSubsystem: 'node'
              }, {
                label: "Errored Admin Schedules",
                partialMetrics: [{
                  metric: 'schedule_missed',
                  type: 'area',
                  stacked: true
                },
                ],
                skipNull: true,
              },
            ]
          },
          metrics: {
            totalsurocc: {
              metric: "totalsurocc",
              label: "Back-end Backup Capacity",
              ...metricTypes.capacity,
            },
            totalsurretocc: {
              metric: "totalsurretocc",
              label: "Back-end Archive Capacity",
              ...metricTypes.capacity,
            },
            frontend_cap: {
              metric: "frontend_cap",
              label: "Front-end Capacity",
              ...metricTypes.capacity,
            },
            db_capacity_total: {
              metric: "db_capacity_total",
              label: "Total",
              longLabel: "Database Total",
              ...metricTypes.capacity,
            },
            db_capacity_used: {
              metric: "db_capacity_used",
              label: "Used",
              longLabel: "Database Used",
              ...metricTypes.capacity,
            },
            db_capacity_free: {
              metric: "db_capacity_free",
              label: "Free",
              longLabel: "Database Free",
              ...metricTypes.capacity,
            },
            cache_hit_ration: {
              metric: "cache_hit_ration",
              label: "Cache",
              longLabel: "Package Cache Hit",
              ...metricTypes.percent,
            },
            buffer_hit_ratio: {
              metric: "buffer_hit_ratio",
              label: "Buffer",
              longLabel: "Buffer Hit",
              ...metricTypes.percent,
            },
            log_capacity_total: {
              metric: "log_capacity_total",
              label: "Total",
              longLabel: "Log Total",
              ...metricTypes.capacity,
            },
            log_capacity_used: {
              metric: "log_capacity_used",
              label: "Used",
              longLabel: "Log Used",
              ...metricTypes.capacity,
            },
            log_capacity_free: {
              metric: "log_capacity_free",
              label: "Free",
              longLabel: "Log Free",
              ...metricTypes.capacity,
            },
            active_capacity_total: {
              metric: "active_capacity_total",
              label: "Total",
              longLabel: "Active Total",
              ...metricTypes.capacity,
            },
            log_active_used: {
              metric: "log_active_used",
              label: "Used",
              longLabel: "Active Used",
              ...metricTypes.capacity,
            },
            active_capacity_free: {
              metric: "active_capacity_free",
              label: "Free",
              longLabel: "Active Free",
              ...metricTypes.capacity,
            },
            failover_capacity_total: {
              metric: "failover_capacity_total",
              label: "Total",
              longLabel: "Failover Total",
              ...metricTypes.capacity,
            },
            failover_capacity_used: {
              metric: "failover_capacity_used",
              label: "Used",
              longLabel: "Failover Used",
              ...metricTypes.capacity,
            },
            failover_capacity_free: {
              metric: "failover_capacity_free",
              label: "Free",
              longLabel: "Failover Free",
              ...metricTypes.capacity,
            },
            mirror_capacity_total: {
              metric: "mirror_capacity_total",
              label: "Total",
              longLabel: "Mirror Total",
              ...metricTypes.capacity,
            },
            mirror_capacity_used: {
              metric: "mirror_capacity_used",
              label: "Used",
              longLabel: "Mirror Used",
              ...metricTypes.capacity,
            },
            mirror_capacity_free: {
              metric: "mirror_capacity_free",
              label: "Free",
              longLabel: "Mirror Free",
              ...metricTypes.capacity,
            },
            archive_capacity_total: {
              metric: "archive_capacity_total",
              label: "Total",
              longLabel: "Archive Total",
              ...metricTypes.capacity,
            },
            archive_capacity_used: {
              metric: "archive_capacity_used",
              label: "Used",
              longLabel: "Archive Used",
              ...metricTypes.capacity,
            },
            archive_capacity_free: {
              metric: "archive_capacity_free",
              label: "Free",
              longLabel: "Archive Free",
              ...metricTypes.capacity,
            },
            volumes_count: {
              metric: 'volumes_count',
              label: 'Volumes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            volumes_count_error: {
              metric: 'volumes_count_error',
              label: 'Errored Volumes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            volumes_access: {
              metric: 'volumes_access',
              label: 'R/W Volumes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            volume_nonaccess: {
              metric: 'volume_nonaccess',
              label: 'Non-accesible Volumes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            active_backups: {
              metric: 'active_backups',
              label: 'Active Backups',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            inactive_backups: {
              metric: 'inactive_backups',
              label: 'Inactive Backups',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            nodes_count: {
              metric: 'nodes_count',
              label: 'Nodes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            node_locked: {
              metric: 'node_locked',
              label: 'Locked Nodes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            library_count: {
              metric: 'library_count',
              label: 'Libraries',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            scratch: {
              metric: 'scratch',
              label: 'Scratched Tapes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            library_total: {
              metric: 'library_total',
              label: 'Total Tapes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            private: {
              metric: 'private',
              label: 'Private Tapes',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            scratch_ratio: {
              metric: 'scratch_ratio',
              label: 'Scratch Ratio',
              ...metricTypes.percent,
            },
            node_count_locked: {
              metric: "node_count_locked",
              label: "Locked Nodes",
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            volumes_nonaccess: {
              metric: "volumes_nonaccess",
              label: "Non-accesible Volumes",
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            schedule_missed: {
              metric: "schedule_missed",
              label: "Admin Schedules errored",
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
          }
        },
        pool: {
          label: "Pool",
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            scratch_max: {
              label: 'Max Scratch',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'scratch_max',
            },
            scratch_used: {
              label: 'Scratch Used',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'scratch_used',
            },
            utilization_percent: {
              metric: 'utilization_percent',
              label: 'Utilized',
              ...metricTypes.percent,
            },
          }
        },
        volume: {
          label: "Volume",
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            utilization_percent: {
              metric: 'utilization_percent',
              label: 'Utilized',
              ...metricTypes.percent,
            },

          }
        },
        node: {
          label: "Node",
          configuration: {
            nodes_schedules: {
              label: "Schedule names",
            },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity_volume,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity_volume,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity_volume,
            },
            utilization_percent: {
              metric: 'utilization_percent',
              label: 'Utilized',
              ...metricTypes.percent,
            },
            files_count: {
              metric: 'files_count',
              label: 'Files',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            backup_capacity_total: {
              metric: 'backup_capacity_total',
              label: 'Backup',
              ...metricTypes.capacity_volume,
              defaultPrecision: 1,
            },
            archive_capacity_total: {
              metric: 'archive_capacity_total',
              label: 'Archived',
              ...metricTypes.capacity_volume,
            },
            admin_schedule_errored: {
              metric: 'admin_schedule_errored',
              label: 'Errored Admin Schedules',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
            schedule_errored: {
              metric: 'schedule_errored',
              label: 'Errored Schedules',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
            },
          }
        },
        activity: {
          label: "Activity",
          metrics: {
            capacity_used: {
              label: 'Used',
              ...metricTypes.capacity,
              metric: 'capacity_used',
            },
            files_failed: {
              label: 'Failed',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'files_failed',
            },
            files_examined: {
              label: 'Examined',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'files_examined',
            },
            files_affected: {
              label: 'Affected',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'files_affected',
            },
            capacity_protected: {
              label: 'Protected',
              ...metricTypes.capacity,
              metric: 'capacity_protected',
            },
            capacity_written: {
              label: 'Written',
              ...metricTypes.capacity,
              metric: 'capacity_written',
            },
            compression_saving: {
              label: 'Compress savings',
              ...metricTypes.capacity,
              metric: 'compression_saving',
            },
          }
        },
        library: {
          label: "Library",
          metrics: {
            private: {
              label: 'Private',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'private',
            },
            scratch: {
              label: 'Scratch',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'scratch',
            },
            scratch_ratio: {
              label: 'Scratch Ratio',
              ...metricTypes.percent,
              metric: 'scratch_ratio',
            },

          }
        },
        drive: {
          label: "Drive",
          metrics: {
            usage_max: {
              label: 'Usage',
              shortcut: SHORTCUT.quantity,
              unit: UNIT.quantity,
              metric: 'usage_max',
            },
          }
        },
      },
    },
    netbackup: {
      label: 'Cohesity (Veritas) NetBackup',
      order: 1,
      cmdbConf: {
        excludedSubsystems: ['job']
      },
      subsystems: {
        device: {
          label: "Device",
          customLinks: true,
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['name'] },
              },
              healthStatus: true,
              capacity: true,
              environment: ['pool', 'volume']
            },
            simpleGraphs: [
              { metric: 'data_rate', label: 'Data Rate' },
              { metric: 'read', label: 'Data Read' },
              { metric: 'write', label: 'Data Write' },
            ],
            performanceTable: {
              subsystem: 'volume',
              metrics: ['data_rate', 'read', 'write']
            }
          },
          configuration: {
            name:                { label: 'Device Name' },
            hostname:            { label: 'Hostname' },
            master_server:       { label: 'Master server' },
            servers:             { label: 'Servers' },
            nbu_version:         { label: 'NetBackup version' },
            nbu_release_version: { label: 'NetBackup release' },
            nbu_host_type:       { label: 'Host type' },
            uuid:                { label: 'UUID' },
            machine_type:        { label: 'Machine type' },
            hypervisor_type:     { label: 'Hypervisor' },
            os_type:             { label: 'OS' },
            os_version:          { label: 'OS version' },
            os_release:          { label: 'OS release' },
            cpu_architecture:    { label: 'CPU architecture' },
            hw_description:      { label: 'Hardware' },
            dte_client_mode:     { label: 'DTE client mode' },
            service_user:        { label: 'Service user' },
            created_time:        { label: 'Created' },
            last_update_time:    { label: 'Last updated' },
          },
          customTables: {
            jobtable_day: {
              label: 'Jobs (Day)',
              properties: [
                { client_name:      { label: 'Client' } },
                { job_type:         { label: 'Type' } },
                { policy_name:      { label: 'Policy' } },
                { lifecycle_policy: { label: 'Lifecycle Policy' } },
                { schedule_type:    { label: 'Schedule/Level Type' } },
                { schedule_name:    { label: 'Schedule Name' } },
                { start_time:       { label: 'Start Time',  type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] } },
                { end_time:         { label: 'Finish Time', type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] } },
                { duration:         { label: 'Duration [s]' } },
              ],
            },
            jobtable_week: {
              label: 'Jobs (Week)',
              properties: [
                { client_name:      { label: 'Client' } },
                { job_type:         { label: 'Type' } },
                { policy_name:      { label: 'Policy' } },
                { lifecycle_policy: { label: 'Lifecycle Policy' } },
                { schedule_type:    { label: 'Schedule/Level Type' } },
                { schedule_name:    { label: 'Schedule Name' } },
                { start_time:       { label: 'Start Time',  type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] } },
                { end_time:         { label: 'Finish Time', type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] } },
                { duration:         { label: 'Duration [s]' } },
              ],
            },
            jobtable_month: {
              label: 'Jobs (Month)',
              properties: [
                { client_name:      { label: 'Client' } },
                { job_type:         { label: 'Type' } },
                { policy_name:      { label: 'Policy' } },
                { lifecycle_policy: { label: 'Lifecycle Policy' } },
                { schedule_type:    { label: 'Schedule/Level Type' } },
                { schedule_name:    { label: 'Schedule Name' } },
                { start_time:       { label: 'Start Time',  type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] } },
                { end_time:         { label: 'Finish Time', type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] } },
                { duration:         { label: 'Duration [s]' } },
              ],
            },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          },
        },
        node: {
          label: "Node",
          configuration: {
            name: {
              label: 'Node name',
            },
            ip_address: {
              label: 'IP address',
            },
            version: {
              label: 'NetBackup version'
            }

          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          }
        },
        pool: {
          label: "Pool",
          configuration: {
            name:                { label: 'Pool name' },
            status:              { label: 'Status' },
            s_type:              { label: 'Storage type' },
            storage_category:    { label: 'Storage category' },
            capacity_total:      { label: 'Total', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_free:       { label: 'Free',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_used:       { label: 'Used',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            high_water_mark:     { label: 'High water mark' },
            low_water_mark:      { label: 'Low water mark' },
            max_io_streams:      { label: 'Max IO streams' },
            worm_capable:        { label: 'WORM capable' },
            read_only:           { label: 'Read only' },
            media_servers_count: { label: 'Media servers count' },
            volume_name:         { label: 'Volume name' },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          }
        },
        host: {
          label: "Host",
          configuration: {
            // Identity
            name:                  { label: 'Host name' },
            status:                { label: 'Status' },
            version:               { label: 'NetBackup version' },
            nbu_host_version:      { label: 'NBU host version' },
            s_type:                { label: 'Storage type' },
            storage_category:      { label: 'Storage category' },
            // Capacity (MSDP)
            capacity_total:        { label: 'Capacity total', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_used:         { label: 'Capacity used',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_free:         { label: 'Capacity free',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_reserved:     { label: 'Capacity reserved', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            // Security & features
            encryption_enabled:    { label: 'Encryption' },
            kms_enabled:           { label: 'KMS' },
            kms_key_group:         { label: 'KMS key group' },
            is_accelerator:        { label: 'Accelerator' },
            is_air_supported:      { label: 'Auto Image Replication' },
            is_worm_supported:     { label: 'WORM' },
            is_ushare_supported:   { label: 'uShare' },
            is_snapshot_supported: { label: 'Snapshot' },
            is_kerberos_supported: { label: 'Kerberos' },
            mvg_enabled:           { label: 'MVG' },
            storage_units:         { label: 'Storage units' },
            capabilities_count:    { label: 'Capabilities' },
            extended_capabilities_count: { label: 'Extended capabilities' },
            // MSDP attributes
            msdp_storage_path:        { label: 'MSDP storage path' },
            msdp_dedup_db_path:       { label: 'MSDP dedup DB path' },
            msdp_log_path:            { label: 'MSDP log path' },
            msdp_log_retention:       { label: 'MSDP log retention (days)' },
            msdp_network_iface:       { label: 'MSDP network interface' },
            msdp_fips_enabled:        { label: 'MSDP FIPS' },
            msdp_verbose_level:       { label: 'MSDP verbose level' },
            msdp_dedup_ratio:         { label: 'MSDP dedup ratio (%)' },
            msdp_catalog_size:        { label: 'MSDP catalog size',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            msdp_catalog_files:       { label: 'MSDP catalog files' },
            msdp_avail_disk:          { label: 'MSDP available disk', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            msdp_cloud_cache_total:   { label: 'MSDP cloud cache total',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            msdp_cloud_cache_max:     { label: 'MSDP cloud cache max',    decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            msdp_replication_target:  { label: 'MSDP replication target' },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
            dedup_ratio: {
              ...metricTypes.percent,
              metric: 'dedup_ratio',
              label: 'Dedup ratio',
              longLabel: 'MSDP deduplication ratio',
            },
            catalog_size: {
              ...metricTypes.capacity,
              metric: 'catalog_size',
              label: 'Catalog size',
              longLabel: 'MSDP catalog logical size',
            },
            catalog_files: {
              ...metricTypes.jobs,
              metric: 'catalog_files',
              label: 'Catalog files',
              longLabel: 'MSDP catalog file count',
            },
          }
        },
        mediaserver: {
          label: "Media Server",
          configuration: {
            // Identity
            name:               { label: 'Hostname' },
            uuid:               { label: 'UUID' },
            // Operational state
            status:             { label: 'Status' },
            status_raw:        { label: 'Status (raw)' },
            // NetBackup attributes
            version:            { label: 'NetBackup version' },
            machine_type:       { label: 'Machine type' },
            emm_server:         { label: 'EMM server' },
            dte_mode:           { label: 'DTE mode' },
            storage_categories: { label: 'Supported storage' },
            // OS
            os:                 { label: 'Operating system' },
            os_version:         { label: 'OS version' },
            os_release:         { label: 'OS release' },
          },
          metrics: {
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          }
        },
        stu: {
          label: "STU",
          configuration: {
            name:                    { label: 'STU name' },
            status:                  { label: 'Status' },
            storage_type:            { label: 'Storage type' },
            storage_sub_type:        { label: 'Storage sub-type' },
            storage_category:        { label: 'Storage category' },
            capacity_total:          { label: 'Total', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_used:           { label: 'Used',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            capacity_free:           { label: 'Free',  decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            high_water_mark:         { label: 'High water mark' },
            low_water_mark:          { label: 'Low water mark' },
            max_concurrent_drives:   { label: 'Max concurrent drives' },
            max_fragment_size_mb:    { label: 'Max fragment size (MB)' },
            multiplexing:            { label: 'Multiplexing' },
            transfer_throttle:       { label: 'Transfer throttle' },
            on_demand_only:          { label: 'On demand only' },
            use_any_media_server:    { label: 'Use any media server' },
            // Tape-specific
            robot_type:              { label: 'Robot type' },
            robot_number:            { label: 'Robot number' },
            density:                 { label: 'Tape density' },
            // Features
            accelerator:             { label: 'Accelerator' },
            replication_capable:     { label: 'Replication' },
            replication_source:      { label: 'Replication source' },
            replication_target:      { label: 'Replication target' },
            snapshot:                { label: 'Snapshot' },
            mirror:                  { label: 'Mirror' },
            instant_access:          { label: 'Instant access' },
            is_cloud:                { label: 'Cloud STU' },
            worm_capable:            { label: 'WORM capable' },
            use_worm:                { label: 'WORM in use' },
            enable_block_sharing:    { label: 'Block sharing' },
            file_system_export:      { label: 'File system export' },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          }
        },
        policy: {
          label: "Policy",
          configuration: {
            name:                { label: 'Policy name' },
            kind:                { label: 'Kind' },
            policy_type:         { label: 'Policy type' },
            slp_type:            { label: 'SLP type' },
            data_classification: { label: 'Data classification' },
            storage:             { label: 'Storage' },
            volume_pool:         { label: 'Volume pool' },
            media_owner:         { label: 'Media owner' },
            priority:            { label: 'Priority' },
            active:              { label: 'Active' },
            state:               { label: 'State' },
            version:             { label: 'Version' },
            job_limit:           { label: 'Job limit' },
            compression:         { label: 'Client compression' },
            encryption:          { label: 'Client encryption' },
            accelerator:         { label: 'Accelerator' },
            snapshot:            { label: 'Snapshot backup' },
            block_incremental:   { label: 'Block-level incremental' },
            granular_recovery:   { label: 'Granular recovery' },
            effective_date:      { label: 'Effective date' },
            keyword:             { label: 'Keyword' },
            clients_count:       { label: 'Clients' },
            schedules_count:     { label: 'Schedules' },
            includes_count:      { label: 'Includes' },
            excludes_count:      { label: 'Excludes' },
            operations_count:    { label: 'SLP operations' },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          }
        },
        volume: {
          label: "Volume",
          configuration: {
            name: {
              label: 'Volume name',
            },
            status: {
              label: 'Status',
            },
            capacity_total: {
              label: 'Total',
              decimal: 2,
              unit: UNIT.bytes,
              defaultPrefix: UNIT_PREFIX.gibi,
            },
            capacity_free: {
              label: 'Free',
              decimal: 2,
              unit: UNIT.bytes,
              defaultPrefix: UNIT_PREFIX.gibi
            },
            capacity_used: {
              label: 'Used',
              decimal: 2,
              unit: UNIT.bytes,
              defaultPrefix: UNIT_PREFIX.gibi
            },
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              ...metricTypes.capacity,
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
          }
        },
        job: {
          label: "Job",
          configuration: {
            client_name:      { label: 'Client' },
            job_type:         { label: 'Type' },
            policy_name:      { label: 'Policy' },
            lifecycle_policy: { label: 'Lifecycle Policy' },
            schedule_type:    { label: 'Schedule/Level Type' },
            schedule_name:    { label: 'Schedule Name' },
            start_time:       { label: 'Start Time',  type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] },
            end_time:         { label: 'Finish Time', type: 'timestamp', unit: UNIT.timestamp, shortcut: SHORTCUT[UNIT.timestamp] },
            duration:         { label: 'Duration' },
          },
          metrics: {
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.blue
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
            jobs_active: {
              ...metricTypes.jobs,
              metric: 'jobs_active',
              label: 'Active',
              longLabel: 'Jobs Active',
              color: Color.palette.green
            },
            jobs_partial: {
              ...metricTypes.jobs,
              metric: 'jobs_partial',
              label: 'Partial',
              longLabel: 'Jobs Partial',
              color: Color.palette.orange
            },
          }
        },
        tapepool: {
          label: "Tape Pool",
          configuration: {
            name:        { label: 'Volume Pool name' },
            description: { label: 'Description' },
            status:      { label: 'Status' },
          },
          metrics: {
            tape_count: {
              ...metricTypes.jobs,
              metric: 'tape_count',
              label: 'Tapes',
              longLabel: 'Tape count',
            },
            tape_active: {
              ...metricTypes.jobs,
              metric: 'tape_active',
              label: 'Active',
              longLabel: 'Active tapes',
            },
          }
        },
        tape: {
          label: "Tape",
          configuration: {
            name:                { label: 'Media ID' },
            barcode:             { label: 'Barcode' },
            pool_name:           { label: 'Volume Pool' },
            volume_group:        { label: 'Volume Group' },
            media_type:          { label: 'Media Type' },
            status:              { label: 'Status' },
            media_status:        { label: 'Media Status' },
            robot_id:            { label: 'Library' },
            slot:                { label: 'Slot' },
            mounts:              { label: 'Mounts (lifetime)' },
            max_mounts:          { label: 'Max Mounts' },
            utilization:         { label: 'Mount Utilization' },
            avg_bytes_per_mount: { label: 'Avg / Mount', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.mebi },
            used:                { label: 'Used (lifetime)', decimal: 1, unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.tebi },
            images:              { label: 'Images' },
            valid_images:        { label: 'Valid Images' },
            restores:            { label: 'Restores' },
            expiration:          { label: 'Expiration' },
            days_to_expire:      { label: 'Days to Expire' },
            last_write:          { label: 'Last Written' },
            first_mount:         { label: 'First Mount' },
            last_mount:          { label: 'Last Mount' },
            owner:               { label: 'Owner' },
            application:         { label: 'Application' },
          },
          metrics: {
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            mounts: {
              ...metricTypes.jobs,
              metric: 'mounts',
              label: 'Mounts',
              longLabel: 'Mount count (lifetime)',
            },
            used: {
              ...metricTypes.capacity,
              metric: 'used',
              label: 'Used',
              longLabel: 'Bytes used (lifetime)',
            },
            images: {
              ...metricTypes.jobs,
              metric: 'images',
              label: 'Images',
              longLabel: 'Backup images on tape',
            },
            restores: {
              ...metricTypes.jobs,
              metric: 'restores',
              label: 'Restores',
              longLabel: 'Restore count (lifetime)',
            },
            utilization: {
              ...metricTypes.percent,
              metric: 'utilization',
              label: 'Utilization',
              longLabel: 'Mount utilization (mounts / maxMounts)',
            },
          }
        },
        tapelibrary: {
          label: "Tape Library",
          configuration: {
            name:        { label: 'Library name' },
            robot_type:  { label: 'Robot type' },
            robot_num:   { label: 'Robot #' },
            device_host: { label: 'Device host' },
            status:      { label: 'Status' },
          },
          metrics: {
            drive_count: {
              ...metricTypes.jobs,
              metric: 'drive_count',
              label: 'Drives',
              longLabel: 'Drive count',
            },
            tape_count: {
              ...metricTypes.jobs,
              metric: 'tape_count',
              label: 'Tapes',
              longLabel: 'Tape count',
            },
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
          }
        },
        tapedrive: {
          label: "Tape Drive",
          configuration: {
            name:            { label: 'Drive name' },
            drive_type:      { label: 'Drive type' },
            inquiry:         { label: 'Drive model' },
            serial:          { label: 'Serial number' },
            library_id:      { label: 'Library' },
            robot_drive_num: { label: 'Drive index in robot' },
            host:            { label: 'Host' },
            mount_time:      { label: 'Mount time (raw)' },
            mount_seconds:   { label: 'Mount time' },
            mounted_media:   { label: 'Mounted media' },
            status:          { label: 'Status' },
          },
          metrics: {
            data_rate: {
              ...metricTypes.throughput,
              metric: 'data_rate',
              label: 'Data',
              color: Color.metric.read
            },
            read: {
              ...metricTypes.throughput,
              metric: 'read',
              label: 'Read',
              longLabel: 'Data Read',
              color: Color.metric.read
            },
            write: {
              ...metricTypes.throughput,
              metric: 'write',
              label: 'Write',
              longLabel: 'Data Write',
              color: Color.metric.write
            },
            mounts: {
              ...metricTypes.duration,
              metric: 'mounts',
              label: 'Mount Time',
              longLabel: 'Lifetime tape-mounted time',
            },
          }
        }
      }
    },
    veeam: {
      label: 'Veeam B&R',
      order: 4,
      subsystems: {
        device: {
          label: "Device",
          customLinks: true,
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['name', 'version', 'version_proxy', 'version_tape_servers'] }
              },
              capacity: true,
              healthStatus: true
            },
            graphs: [
              {
                label: "Backup Repository - Capacity Used %",
                partialMetrics: [{
                  metric: 'capacity_used_percent',
                  type: 'line'
                }],
                childSubsystem: ['backuprepositoryinfo', 'objectstorageinfo', 'scaleoutrepositoryinfo']
              },
              {
                label: "Job Activities",
                partialMetrics: [{
                  metric: "jobs_success",
                  color: Color.palette.blue,
                  type: 'line',
                  stacked: false,
                  aggregate: 'sum'
                },
                {
                  metric: "jobs_warning",
                  color: Color.palette.orange,
                  type: 'line',
                  stacked: false,
                  aggregate: 'sum'
                },
                {
                  metric: "jobs_fail",
                  color: Color.palette.red,
                  type: 'line',
                  stacked: false,
                  aggregate: 'sum'
                },
                {
                  metric: "jobs_active",
                  color: Color.palette.green,
                  type: 'line',
                  stacked: false,
                  aggregate: 'sum'
                }],
                childSubsystem: 'jobactivity'
              },
              {
                label: "Transferred Data",
                partialMetrics: [{
                  metric: 'jobs_transferred',
                  type: 'line',
                  aggregate: 'sum',
                  stacked: false,
                  color: Color.palette.red
                }],
                childSubsystem: 'jobactivity'
              }
            ]
          },
          configuration: {
            name: {
              label: 'Name'
            },
            version: {
              label: 'Version'
            },
            version_proxy: {
              label: 'Version Proxy'
            },
            version_tape_servers: {
              label: 'Version Tape Servers'
            },
            isCloudConnect: {
              label: 'Cloud Connect'
            },
            intelligentDiagnosticsEnabled: {
              label: 'Diagnostics Enabled'
            },
            remediationActionsEnabled: {
              label: 'Remediation Actions'
            }
          },
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              longLabel: 'Capacity Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              longLabel: 'Capacity Used',
              ...metricTypes.capacity,
            },
            capacity_used_percent: {
              metric: 'capacity_used_percent',
              label: 'Used',
              longLabel: 'Capacity Used Percent',
              ...metricTypes.percent,
            },
            jobs_transferred: {
              ...metricTypes.transferred_bytes,
              metric: 'jobs_transferred',
              label: 'Transferred',
              longLabel: 'Transferred data',
              color: Color.palette.blue
            },
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.green
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
            jobs_active: {
              ...metricTypes.jobs,
              metric: 'jobs_active',
              label: 'Active',
              longLabel: 'Jobs Active',
              color: Color.palette.blue
            },
            jobs_unknown: {
              ...metricTypes.jobs,
              metric: 'jobs_unknown',
              label: 'Unknown',
              longLabel: 'Jobs Unknown',
            },
            jobs_warning: {
              ...metricTypes.jobs,
              metric: 'jobs_warning',
              label: 'Warning',
              longLabel: 'Jobs Warning',
              color: Color.palette.orange
            }
          }
        },
        jobservertotals: {
          label: "Job Server Totals",
          metrics: {
            jobs_active: {
              ...metricTypes.jobs,
              metric: 'jobs_active',
              label: 'Running',
              longLabel: 'Jobs Running',
              color: Color.palette.blue
            },
            jobs_transferred: {
              ...metricTypes.transferred_bytes,
              metric: 'jobs_transferred',
              label: 'Transferred',
              longLabel: 'Jobs Transferred',
              color: Color.palette.blue
            }
          }
        },
        jobs: {
          label: "Jobs",
          metrics: {
            jobs_active: {
              ...metricTypes.jobs,
              metric: 'jobs_active',
              label: 'Running',
              longLabel: 'Jobs Running',
              color: Color.palette.blue
            }
          }
        },
        jobactivity: {
          label: "Job Activity",
          configuration: {
            jobs_names: {
              label: "Job names",
            },
          },
          metrics: {
            jobs_success: {
              ...metricTypes.jobs,
              metric: 'jobs_success',
              label: 'Success',
              longLabel: 'Jobs Success',
              color: Color.palette.green
            },
            jobs_fail: {
              ...metricTypes.jobs,
              metric: 'jobs_fail',
              label: 'Fail',
              longLabel: 'Jobs Fail',
              color: Color.palette.red
            },
            jobs_active: {
              ...metricTypes.jobs,
              metric: 'jobs_active',
              label: 'Active',
              longLabel: 'Jobs Active',
              color: Color.palette.blue
            },
            jobs_unknown: {
              ...metricTypes.jobs,
              metric: 'jobs_unknown',
              label: 'Unknown',
              longLabel: 'Jobs Unknown',
            },
            jobs_warning: {
              ...metricTypes.jobs,
              metric: 'jobs_warning',
              label: 'Warning',
              longLabel: 'Jobs Warning',
              color: Color.palette.orange
            },
            jobs_transferred: {
              ...metricTypes.transferred_bytes,
              metric: 'jobs_transferred',
              label: 'Transferred',
              longLabel: 'Jobs Transferred',
              color: Color.palette.blue
            },
          }
        },
        backuprepositoryinfo: {
          label: "Backup Repository Info",
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              longLabel: 'Capacity Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              longLabel: 'Capacity Used',
              ...metricTypes.capacity,
            },
            capacity_used_percent: {
              metric: 'capacity_used_percent',
              label: 'Used',
              longLabel: 'Capacity Used Percent',
              ...metricTypes.percent,
            },
          }
        },
        objectstorageinfo: {
          label: "Object Storage Info",
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              longLabel: 'Capacity Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              longLabel: 'Capacity Used',
              ...metricTypes.capacity,
            },
            capacity_used_percent: {
              metric: 'capacity_used_percent',
              label: 'Used',
              longLabel: 'Capacity Used Percent',
              ...metricTypes.percent,
            },
          }
        },
        scaleoutrepositoryinfo: {
          label: "Scale Out Repository Info",
          metrics: {
            capacity_total: {
              metric: 'capacity_total',
              label: 'Total',
              longLabel: 'Capacity Total',
              ...metricTypes.capacity,
            },
            capacity_free: {
              metric: 'capacity_free',
              label: 'Free',
              longLabel: 'Capacity Free',
              ...metricTypes.capacity,
            },
            capacity_used: {
              metric: 'capacity_used',
              label: 'Used',
              longLabel: 'Capacity Used',
              ...metricTypes.capacity,
            },
            capacity_used_percent: {
              metric: 'capacity_used_percent',
              label: 'Used',
              longLabel: 'Capacity Used Percent',
              ...metricTypes.percent,
            },
          }
        },
        vmbackupjob: {
          label: "VM Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        clouddirectorbackupjob: {
          label: "Cloud Director Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        vmreplicationjob: {
          label: "VM Replication Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        vmcopyjob: {
          label: "VM Copy Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        vmsnapshotonlyjob: {
          label: "VM Snapshot Only Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        backuptotapejob: {
          label: "Backup to Tape Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        filetotapejob: {
          label: "File to Tape Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        surebackupjob: {
          label: "Sure Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        agentbackupjob: {
          label: "Agent Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        applicationbackupjob: {
          label: "Application Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        transactionlogbackupjob: {
          label: "Transaction Log Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
        objectstoragebackupjob: {
          label: "Object Storage Backup Job",
          excludedTools: {
            reporter: {
              configuration: true
            }
          },
          metrics: {
            ...commonVeeamJobMetrics
          }
        },
      }
    },
    commvault: commvaultTechnology,
    veeambr: veeambrTechnology,
  }
}
