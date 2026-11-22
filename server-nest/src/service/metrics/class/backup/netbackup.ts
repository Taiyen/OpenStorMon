import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";
import { UNIT_PREFIX } from "@const/pageResponse.constants";

export const netbackup: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Cohesity (Veritas) NetBackup',
  order: 1,
  cmdbConf: {
    excludedSubsystems: ['job']
  },
  subsystems: {
    device: {
      label: "Device",
      customLinks: true,
      // The summary only has simpleGraphs (one metric per graph), which
      // inheritFromSummary cannot use - hence an explicit compact template.
      template: {
        label: 'NetBackup Overview',
        graphs: [
          {
            label: 'Data', partialMetrics: [
              { metric: 'read', type: 'line' },
              { metric: 'write', type: 'line' }
            ]
          },
          {
            label: 'Data Rate', partialMetrics: [
              { metric: 'data_rate', type: 'line' }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: 'area', stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          },
          {
            label: 'Job Activities', partialMetrics: [
              { metric: 'jobs_success', type: 'line', aggregate: 'sum' },
              { metric: 'jobs_fail', type: 'line', aggregate: 'sum' },
              { metric: 'jobs_active', type: 'line', aggregate: 'sum' },
              { metric: 'jobs_partial', type: 'line', aggregate: 'sum' }
            ],
            childSubsystem: 'job'
          },
          {
            label: 'Storage Units Capacity Used', partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: true, aggregate: 'items' }
            ],
            childSubsystem: 'stu'
          },
          {
            label: 'Storage Units Data Rate', partialMetrics: [
              { metric: 'data_rate', type: 'area', stacked: true, aggregate: 'items' }
            ],
            childSubsystem: 'stu'
          }
        ]
      },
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
};
