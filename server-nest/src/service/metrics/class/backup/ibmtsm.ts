import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";
import { backupConfigurations } from './common/configurations';

export const ibmtsm: ITechnologyHwType<IDefaultSubsystem> = {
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
            { Device: backupConfigurations.Device },
            { server_name: backupConfigurations.server_name },
            { platform: backupConfigurations.platform },
            { version: backupConfigurations.version },
            { server_hla: backupConfigurations.server_hla },
            { server_lla: backupConfigurations.server_lla },
            { crossdefine: backupConfigurations.crossdefine },
            { database_name: backupConfigurations.database_name },
            { last_reorg: backupConfigurations.last_reorg },
            { last_backup_date: backupConfigurations.last_backup_date },
          ],
        },
        nodeevent: {
          label: "Node Event",
          properties: [
            { node_name: backupConfigurations.node_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { schedule_name: backupConfigurations.schedule_name },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        nodeeventhour: {
          label: "Node Event Day",
          properties: [
            { node_name: backupConfigurations.node_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { schedule_name: backupConfigurations.schedule_name },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        nodeeventday: {
          label: "Node Event Week",
          properties: [
            { node_name: backupConfigurations.node_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { schedule_name: backupConfigurations.schedule_name },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        nodeeventweek: {
          label: "Node Event Month",
          properties: [
            { node_name: backupConfigurations.node_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { schedule_name: backupConfigurations.schedule_name },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        adminevent: {
          label: "Admin Event",
          properties: [
            { schedule_name: backupConfigurations.schedule_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        admineventhour: {
          label: "Admin Event Day",
          properties: [
            { schedule_name: backupConfigurations.schedule_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        admineventday: {
          label: "Admin Event Week",
          properties: [
            { schedule_name: backupConfigurations.schedule_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        admineventweek: {
          label: "Admin Event Month",
          properties: [
            { schedule_name: backupConfigurations.schedule_name },
            { scheduled_start: backupConfigurations.scheduled_start },
            { elaptime: backupConfigurations.elaptime },
            { status: backupConfigurations.status },
          ],
        },
        winvirtual: {
          label: "VM Events",
          properties: [
            { node_name: backupConfigurations.node_name },
            { domain: backupConfigurations.domain },
            { start_time: backupConfigurations.start_time },
            { end_time: backupConfigurations.end_time },
            { successful: backupConfigurations.successful },
            { failed: backupConfigurations.failed },
            { completion_code: backupConfigurations.completion_code },
          ],
        },
        winvirtualhour: {
          label: "VM Events Day",
          properties: [
            { node_name: backupConfigurations.node_name },
            { domain: backupConfigurations.domain },
            { start_time: backupConfigurations.start_time },
            { end_time: backupConfigurations.end_time },
            { successful: backupConfigurations.successful },
            { failed: backupConfigurations.failed },
            { completion_code: backupConfigurations.completion_code },
          ],
        },
        winvirtualday: {
          label: "VM Events Week",
          properties: [
            { node_name: backupConfigurations.node_name },
            { domain: backupConfigurations.domain },
            { start_time: backupConfigurations.start_time },
            { end_time: backupConfigurations.end_time },
            { successful: backupConfigurations.successful },
            { failed: backupConfigurations.failed },
            { completion_code: backupConfigurations.completion_code },
          ],
        },
        winvirtualweek: {
          label: "VM Events Month",
          properties: [
            { node_name: backupConfigurations.node_name },
            { domain: backupConfigurations.domain },
            { start_time: backupConfigurations.start_time },
            { end_time: backupConfigurations.end_time },
            { successful: backupConfigurations.successful },
            { failed: backupConfigurations.failed },
            { completion_code: backupConfigurations.completion_code },
          ],
        },
        driveusagehour: {
          label: "Drive Usage Day",
          properties: [
            { drive_name: backupConfigurations.drive_name },
            { start_time: backupConfigurations.start_time },
            { end_time: backupConfigurations.end_time },
            { minutes: backupConfigurations.minutes },
          ],
        },
        monstatus: {
          label: "Status Events",
          properties: [
            { server_name: backupConfigurations.server_name },
            { activity_date: backupConfigurations.activity_date },
            { activity_name: backupConfigurations.activity_name },
            { element_name: backupConfigurations.element_name },
            { element_state: backupConfigurations.element_state },
            { element_string: backupConfigurations.element_string },
          ],
        },
        filespaces: {
          label: "Filespaces",
          properties: [
            { filespace_name: backupConfigurations.filespace_name },
            { node_name: backupConfigurations.node_name },
            { filespace_id: backupConfigurations.filespace_id },
            { filespace_type: backupConfigurations.filespace_type },
            { capacity: backupConfigurations.capacity },
            { utilization_percent: backupConfigurations.utilization_percent },
            { backup_start: backupConfigurations.backup_start },
            { backup_end: backupConfigurations.backup_end },
            { filespace_hexname: backupConfigurations.filespace_hexname },
            { last_backup_complete: backupConfigurations.last_backup_complete },
            { last_archive_complete: backupConfigurations.last_archive_complete },
            { last_snapshot_complete: backupConfigurations.last_snapshot_complete },
            { macaddr: backupConfigurations.macaddr },
          ],
        },
        fullpath: {
          label: "Path",
          properties: [
            { source_name: backupConfigurations.source_name },
            { library: backupConfigurations.library },
            { drive: backupConfigurations.drive },
            { serial: backupConfigurations.serial },
            { device: backupConfigurations.device },
            { drive_state: backupConfigurations.drive_state },
            { volume: backupConfigurations.volume },
            { drive_online: backupConfigurations.drive_online },
            { path_online: backupConfigurations.path_online },
          ],
        },
        drives: {
          label: "Drives",
          properties: [
            { library_name: backupConfigurations.library_name },
            { drive_name: backupConfigurations.drive_name },
            { device_type: backupConfigurations.device_type },
            { online: backupConfigurations.online },
            { acs_drive_id: backupConfigurations.acs_drive_id },
            { drive_state: backupConfigurations.drive_state },
            { allocated_to: backupConfigurations.allocated_to },
            { last_update: backupConfigurations.last_update },
            { drive_serial: backupConfigurations.drive_serial },
            { volume_name: backupConfigurations.volume_name },
            { wwn: backupConfigurations.wwn },
          ],
        },
        node: {
          label: "Node",
          properties: [
            { node_name: backupConfigurations.node_name },
            { node_id: backupConfigurations.node_id },
            { platform: backupConfigurations.platform },
            { domain_name: backupConfigurations.domain_name },
            { compression: backupConfigurations.compression },
            { archdelete: backupConfigurations.archdelete },
            { backdelete: backupConfigurations.backdelete },
            { locked: backupConfigurations.locked },
            { lastacc_time: backupConfigurations.lastacc_time },
            { lastsess_duration: backupConfigurations.lastsess_duration },
            { lastsess_mediawait: backupConfigurations.lastsess_mediawait },
            { client_version: backupConfigurations.client_version },
            { client_release: backupConfigurations.client_release },
            { client_level: backupConfigurations.client_level },
            { client_sublevel: backupConfigurations.client_sublevel },
            { client_os_level: backupConfigurations.client_os_level },
            { nodetype: backupConfigurations.nodetype },
            { tcp_name: backupConfigurations.tcp_name },
            { tcp_address: backupConfigurations.tcp_address },
            { guid: backupConfigurations.guid },
            { collocgroup_name: backupConfigurations.collocgroup_name },
            { macaddr: backupConfigurations.macaddr },
          ],
        }
      },
      configuration: {
        ...backupConfigurations,
        admin_schedules: {
          label: "Admin Schedule names",
        },
      },
      label: "Device",
      aliases: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['server_name', 'platform', 'version', 'server_hla', 'server_lla', 'crossdefine', 'database_name', 'last_reorg', 'last_backup_date'] }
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
          }, {
            label: "Device - Scratch Ratio",
            partialMetrics: [{
              metric: 'scratch_ratio',
              type: 'area',
              stacked: true
            },
            ],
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
        vms_errored: {
          metric: "vms_errored",
          label: "Errored VMs",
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
        node_domains: {
          label: "Errored VMs",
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
        vms_errored: {
          metric: 'vms_errored',
          label: 'Errored VMs',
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
};
