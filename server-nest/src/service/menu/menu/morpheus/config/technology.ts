import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import { IDefaultSubsystem } from '@xormon/service/metrics/Classes';
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';

// Inline "count" metric type: metricTypes has no 'count' preset but UNIT.count exists.
const countMetricType = {
  metricTypeLabel: 'Count',
  unit: UNIT.count,
  shortcut: SHORTCUT.count,
  defaultPrecision: 0,
};

/**
 * Morpheus CMP -- metrics/UI definition (matches microservice perf keys).
 */
export const morpheusTechnologyDefinition: {
  label: string;
  order: number;
  subsystems: Record<string, IDefaultSubsystem>;
} = {
  label: 'HPE Morpheus VME',
  order: 3,
  subsystems: {
    device: {
      label: 'Appliance',
      healthStatus: true,
      heatmap: [
        { label: 'CPU', key: 'cpu_total_load', percent: 'cpu_total_load' },
        { label: 'Memory', key: 'memory_percent', percent: 'memory_percent' },
      ],
      configuration: {
        build_version: { label: 'Build Version', detection: true },
        appliance_url: { label: 'Appliance URL' },
        cpu_load: { label: 'HPE VME CPU', unit: UNIT.percent, decimal: 1 },
        cpu_total_load: { label: 'System CPU', unit: UNIT.percent, decimal: 1 },
        processor_count: { label: 'Processor Count', unit: UNIT.count, decimal: 0 },
        process_time: { label: 'Process Time', decimal: 0 },
        system_load: { label: 'System Load Average', unit: UNIT.percent, decimal: 1 },
        memory_percent: { label: 'HPE VME Memory Usage', unit: UNIT.percent, decimal: 1 },
        system_memory_percent: { label: 'System Memory Usage', unit: UNIT.percent, decimal: 1 },
        // Paging terminology mirrors HPE VME UI; the underlying metric name (swap_percent)
        // is kept for backwards compatibility with historical data and external integrations.
        swap_percent: { label: 'Paging Usage', unit: UNIT.percent, decimal: 1 },
        memory_used: {
          label: 'HPE VME Memory Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        memory_total: {
          label: 'HPE VME Memory Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        memory_free: {
          label: 'HPE VME Memory Free',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        memory_committed: {
          label: 'HPE VME Memory Committed',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        system_memory_total: {
          label: 'System Memory Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        system_memory_used: {
          label: 'System Memory Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        system_memory_free: {
          label: 'System Memory Free',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        system_swap_total: {
          label: 'Paging Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        system_swap_used: {
          label: 'Paging Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        system_swap_free: {
          label: 'Paging Free',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        filesystem_count: { label: 'Filesystem Count', unit: UNIT.count, decimal: 0 },
        storage_percent_used: { label: 'Appliance Storage Utilization', unit: UNIT.percent, decimal: 1 },
        storage_used: {
          label: 'Appliance Storage Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        storage_total: {
          label: 'Appliance Storage Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        storage_free: {
          label: 'Appliance Storage Free',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        db_used_connections: { label: 'DB Used Connections', unit: UNIT.count, decimal: 0 },
        db_max_connections: { label: 'DB Max Connections', unit: UNIT.count, decimal: 0 },
        db_inserts_per_second: { label: 'DB Inserts/s', unit: UNIT.IOPS, decimal: 1 },
        db_buffer_hit_rate: { label: 'DB Buffer Hit Rate', unit: UNIT.percent, decimal: 1 },
        max_cpu: { label: 'Instances Max CPU', unit: UNIT.count, decimal: 1 },
        max_cores: { label: 'Instances Max Cores', unit: UNIT.count, decimal: 1 },
        cpu_usage_average: { label: 'Instances CPU Avg', unit: UNIT.percent, decimal: 1 },
        cpu_usage_peak: { label: 'Instances CPU Peak', unit: UNIT.percent, decimal: 1 },
        stats_memory_used: {
          label: 'Instances Memory Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        stats_memory_total: {
          label: 'Instances Memory Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        stats_capacity_used: {
          label: 'Instances Storage Used',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        stats_capacity_total: {
          label: 'Instances Storage Total',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        instances_running: { label: 'Instances Running', unit: UNIT.count, decimal: 0 },
        instances_total: { label: 'Instances Total', unit: UNIT.count, decimal: 0 },
        total_containers: { label: 'Total Containers', unit: UNIT.count, decimal: 0 },
        filesystems: { label: 'Filesystems' },
      },
      metrics: {
        cpu_load: { ...metricTypes.percent, metric: 'cpu_load', longLabel: 'HPE VME CPU', label: 'HPE VME CPU' },
        cpu_total_load: { ...metricTypes.percent, metric: 'cpu_total_load', label: 'System CPU' },
        processor_count: { ...countMetricType, metric: 'processor_count', label: 'Processors' },
        process_time: { ...metricTypes.session, metric: 'process_time', label: 'Process Time' },
        system_load: { ...metricTypes.percent, metric: 'system_load', label: 'Load Avg' },
        // Memory % summary graph shows memory_percent + system_memory_percent only.
        // swap_percent (paging) lives on its own Paging % graph -- mixing it in here was
        // misleading because paging is conceptually a different signal from RAM usage.
        memory_percent: { ...metricTypes.percent, metric: 'memory_percent', label: 'HPE VME Used' },
        system_memory_percent: { ...metricTypes.percent, metric: 'system_memory_percent', label: 'System Used' },
        swap_percent: {
          ...metricTypes.percent,
          metric: 'swap_percent',
          label: 'Paging Used',
          longLabel: 'Paging Used %',
          customGroupLabel: 'Paging Used %',
        },
        // Byte-capacity metrics below live each on its own stacked graph (one subsystem per
        // graph). Subsystem context comes from the graphLabel, so plain Used/Total/Free
        // labels are enough -- and the literal 'Total' suppresses the frontend
        // auto-injected total row (see GraphPlotUtil KTM.ITEM_TOTAL check).
        // CG tabs: customGroupLabel > longLabel > label. Alerting uses handleLongLabel (longLabel > label).
        // Keep label "Total" for graphs; set longLabel to the short picker name (match customGroupLabel when set).
        memory_used: { ...metricTypes.memory, metric: 'memory_used', label: 'JVM Used' },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'JVM Memory Total',
          customGroupLabel: 'JVM Memory Total',
        },
        memory_free: { ...metricTypes.memory, metric: 'memory_free', label: 'JVM Free' },
        memory_committed: { ...metricTypes.memory, metric: 'memory_committed', label: 'JVM Committed' },
        system_memory_total: {
          ...metricTypes.memory,
          metric: 'system_memory_total',
          label: 'Total',
          longLabel: 'System Memory Total',
          customGroupLabel: 'System Memory Total',
        },
        system_memory_used: { ...metricTypes.memory, metric: 'system_memory_used', label: 'System Memory Used' },
        system_memory_free: { ...metricTypes.memory, metric: 'system_memory_free', label: 'System Memory Free' },
        // Paging byte metrics: kept for the Configuration tab (Paging section) -- no longer
        // graphed because the Paging % single-line view replaced the bytes stacked graph.
        system_swap_total: {
          ...metricTypes.memory,
          metric: 'system_swap_total',
          label: 'Total',
          longLabel: 'Paging Space Total',
          customGroupLabel: 'Paging Space Total',
        },
        system_swap_used: {
          ...metricTypes.memory,
          metric: 'system_swap_used',
          label: 'Paging Used',
          longLabel: 'Paging Space Used',
          customGroupLabel: 'Paging Space Used',
        },
        system_swap_free: { ...metricTypes.memory, metric: 'system_swap_free', label: 'Paging Free' },
        storage_used: { ...metricTypes.capacity, metric: 'storage_used', label: 'Appliance Disk Used' },
        storage_total: {
          ...metricTypes.capacity,
          metric: 'storage_total',
          label: 'Total',
          longLabel: 'Appliance Disk Total',
          customGroupLabel: 'Appliance Disk Total',
        },
        storage_free: { ...metricTypes.capacity, metric: 'storage_free', label: 'Appliance Disk Free' },
        storage_percent_used: { ...metricTypes.percent, metric: 'storage_percent_used', label: 'Appliance Storage' },
        filesystem_count: { ...countMetricType, metric: 'filesystem_count', label: 'Filesystems' },
        total_threads: { ...countMetricType, metric: 'total_threads', label: 'Threads' },
        running_web_threads: { ...countMetricType, metric: 'running_web_threads', label: 'Web' },
        total_cpu_time: { ...metricTypes.session, metric: 'total_cpu_time', label: 'CPU Time' },
        db_used_connections: { ...countMetricType, metric: 'db_used_connections', label: 'DB Used' },
        db_max_connections: { ...countMetricType, metric: 'db_max_connections', label: 'DB Max' },
        db_inserts_per_second: { ...metricTypes.iops, metric: 'db_inserts_per_second', label: 'Inserts/s' },
        db_buffer_hit_rate: { ...metricTypes.percent, metric: 'db_buffer_hit_rate', label: 'Buffer Hit' },
        // Instance stats come from /api/instances/stats (aggregated workloads managed by the appliance),
        // not from /api/health. Kept here only for the Configuration tab; no graphs in Summary / no Instances tab.
        max_cpu: { ...countMetricType, metric: 'max_cpu', defaultPrecision: 1, label: 'Max CPU' },
        max_cores: { ...countMetricType, metric: 'max_cores', defaultPrecision: 1, label: 'Max Cores' },
        cpu_usage_average: { ...metricTypes.percent, metric: 'cpu_usage_average', label: 'CPU Avg' },
        cpu_usage_peak: { ...metricTypes.percent, metric: 'cpu_usage_peak', label: 'CPU Peak' },
        stats_memory_used: { ...metricTypes.memory, metric: 'stats_memory_used', label: 'Inst Mem Used' },
        stats_memory_total: { ...metricTypes.memory, metric: 'stats_memory_total', label: 'Inst Mem Total' },
        stats_capacity_used: { ...metricTypes.capacity, metric: 'stats_capacity_used', label: 'Inst Stor Used' },
        stats_capacity_total: { ...metricTypes.capacity, metric: 'stats_capacity_total', label: 'Inst Stor Total' },
        instances_running: { ...countMetricType, metric: 'instances_running', label: 'Running' },
        instances_total: { ...countMetricType, metric: 'instances_total', label: 'Total Inst.' },
        total_containers: { ...countMetricType, metric: 'total_containers', label: 'Containers' },
      },
      overview: {
        sections: {
          configuration: {
            Appliance: { keys: ['build_version', 'appliance_url'] },
          },
          healthStatus: true,
        },
        graphs: [
          {
            label: 'CPU load %',
            partialMetrics: [
              { metric: 'cpu_load', type: 'line', stacked: false, color: Color.morpheus.metrics.cpu.used },
              { metric: 'cpu_total_load', type: 'line', stacked: false, color: Color.morpheus.metrics.cpu.total },
              //{ metric: 'system_load', type: 'line', stacked: false, color: Color.palette.blue },
            ],
          },
          {
            // Distinct colour family per metric -- avoids monochrome-red legend.
            // swap_percent (paging) moved to its own Paging % graph below.
            label: 'Memory %',
            partialMetrics: [
              { metric: 'memory_percent', type: 'line', stacked: false, color: Color.morpheus.metrics.memory.used },
              { metric: 'system_memory_percent', type: 'line', stacked: false, color: Color.morpheus.metrics.memory.sys },
            ],
          },
          {
            // Stacked area graphs keep an explicit *_total line (label 'Total') to prevent
            // the frontend GraphPlotUtil from injecting its own auto "Total" row -- see
            // device.metrics comment and ui-react GraphPlotUtil KTM.ITEM_TOTAL check.
            label: 'HPE VME memory (JVM heap)',
            partialMetrics: [
              { metric: 'memory_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.memory.vme.used },
              { metric: 'memory_free', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.memory.vme.free },
              { metric: 'memory_total', type: 'line', stacked: false, order: 2, color: Color.morpheus.metrics.memory.vme.total },
            ],
          },
          {
            label: 'System memory',
            partialMetrics: [
              { metric: 'system_memory_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.memory.system.used },
              { metric: 'system_memory_free', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.memory.system.free },
              { metric: 'system_memory_total', type: 'line', stacked: false, order: 2, color: Color.morpheus.metrics.memory.system.total },
            ],
          },
          {
            // Paging % -- single percent line. Paging is a yes/no admin signal; a stacked
            // Used/Free/Total bytes graph (the previous "Swap" tab) added visual noise
            // without conveying more information. Matches the Storage % single-line design.
            label: 'Paging %',
            partialMetrics: [
              { metric: 'swap_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary },
            ],
          },
          {
            label: 'Appliance storage',
            partialMetrics: [
              { metric: 'storage_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.storage.used },
              { metric: 'storage_free', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.storage.free },
              { metric: 'storage_total', type: 'line', stacked: false, order: 2, color: Color.morpheus.metrics.storage.total },
            ],
          },
          {
            label: 'Appliance storage %',
            partialMetrics: [
              { metric: 'storage_percent_used', type: 'line', stacked: false, color: Color.metric.primary },
            ],
          },
          // Instance aggregates (cpu_usage_*/max_*/stats_*/instances_*/total_containers) come from
          // /api/instances/stats - managed workload metrics, not appliance health. Intentionally not
          // graphed here; they remain only in the Configuration tab for reference.
        ],
        configurationTable: {
          label: 'Filesystems',
          subsystem: 'filesystem',
          properties: ['name', 'path', 'total', 'used', 'available', 'percent'],
        },
      },
    },
    filesystem: {
      label: 'Filesystem',
      excludedTools: { all: true },
      configuration: {
        name: { label: 'Device' },
        path: { label: 'Mount Point' },
        total: { label: 'Total', unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.gibi, decimal: 1 },
        used: { label: 'Used', unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.gibi, decimal: 1 },
        available: { label: 'Free', unit: UNIT.bytes, defaultPrefix: UNIT_PREFIX.gibi, decimal: 1 },
        percent: { label: 'Usage %', unit: UNIT.percent, decimal: 1 },
      },
    },
    cluster: {
      label: 'Cluster',
      aliases: true,
      customLinks: true,
      healthStatus: true,
      configuration: {
        name: { label: 'Name' },
        type: { label: 'Type' },
        cluster_type_code: { label: 'Cluster Type Code' },
        status: { label: 'Status', detection: true },
        status_message: { label: 'Status Message' },
        layout: { label: 'Layout' },
        zone_name: { label: 'Cloud' },
        cloud_type: { label: 'Cloud Type' },
        visibility: { label: 'Visibility' },
        managed: { label: 'Managed' },
        provision_complete: { label: 'Provision Complete' },
        inventory_level: { label: 'Inventory Level' },
        tenant_name: { label: 'Tenant' },
        owner_name: { label: 'Owner' },
        created_by: { label: 'Created By' },
        servers_count: { label: 'Hosts', unit: UNIT.count, decimal: 0, detection: true },
        last_sync: { label: 'Last Sync' },
        last_updated: { label: 'Last Updated' },
        date_created: { label: 'Date Created' },
        description: { label: 'Description' },
      },
      metrics: {
        // Morpheus workerStats CPU semantics (empirically verified on real data, e.g. cluster with
        // 3 hosts reporting cpuUsage=10.65, cpuUsageAvg=3.55, cpuUsagePeak=7.04 -> cpuUsage == avg*3
        // i.e. per-host sum, while peak == max(host)):
        //   cpuUsage     = arithmetic sum of per-host utilisation (can exceed 100% in multi-host)
        //   cpuUsageAvg  = mean of per-host utilisation (0-100%) - the cleanest cluster utilisation metric
        //   cpuUsagePeak = utilisation of the most loaded host (0-100%) - hot-spot indicator
        // ClusterProcessor persists cpuUsageAvg as cpu_usage_percent and cpuUsagePeak as
        // cpu_usage_peak_percent. The former SUM value is no longer stored.
        cpu_usage_percent: {
          ...metricTypes.percent,
          metric: 'cpu_usage_percent',
          label: 'CPU Mean',
          longLabel: 'CPU Mean',
        },
        cpu_usage_peak_percent: {
          ...metricTypes.percent,
          metric: 'cpu_usage_peak_percent',
          label: 'CPU Hot Spot Host',
          longLabel: 'CPU Hot Spot Host',
        },
        // Absolute CPU view: total cluster capacity and the part currently used (cluster-level
        // sum derived from host maxCores * cpu_usage_percent). Avoids the "size-blind" effect
        // of percentage-only graphs when comparing clusters of different sizes.
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          label: 'Total Cores',
          longLabel: 'Total Cores',
        },
        cpu_cores_used: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores_used',
          label: 'Cores Used',
          longLabel: 'Cores Used',
        },
        // used_cpu: Morpheus HVM/KVM clusters report this as always 0.0. Retained as a metric for
        // backwards compatibility but never graphed in the overview.
        used_cpu: { ...metricTypes.cpu_core, metric: 'used_cpu', label: 'Used CPU' },
        host_count: { ...countMetricType, metric: 'host_count', label: 'Hosts' },
        running_host_count: { ...countMetricType, metric: 'running_host_count', label: 'Running Hosts' },
        vm_count: { ...countMetricType, metric: 'vm_count', label: 'VMs' },
        running_vm_count: { ...countMetricType, metric: 'running_vm_count', label: 'Running VMs' },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Used',
          longLabel: 'Memory Used %',
          customGroupLabel: 'Memory Used %',
        },
        memory_committed_percent: {
          ...metricTypes.percent,
          metric: 'memory_committed_percent',
          label: 'Committed',
          longLabel: 'Memory Committed %',
          customGroupLabel: 'Memory Committed %',
        },
        // Cluster memory metrics: precision 1 instead of metricTypes.memory default 0.
        // Cluster aggregates can be large (TiB-scale), but the unit prefix stays GiB to
        // match host/VM legends; precision 1 keeps small clusters readable.
        memory_used: {
          ...metricTypes.memory,
          metric: 'memory_used',
          label: 'Used',
          longLabel: 'Memory Used',
          customGroupLabel: 'Memory Used',
          defaultPrecision: 1,
        },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'Memory Total',
          customGroupLabel: 'Memory Total',
          defaultPrecision: 1,
        },
        reserved_memory: {
          ...metricTypes.memory,
          metric: 'reserved_memory',
          label: 'Reserved',
          longLabel: 'Reserved',
          defaultPrecision: 1,
        },
        host_reserved_memory: {
          ...metricTypes.memory,
          metric: 'host_reserved_memory',
          label: 'Host Reserved',
          longLabel: 'Host Reserved',
          defaultPrecision: 1,
        },
        reserved_memory_unused: {
          ...metricTypes.memory,
          metric: 'reserved_memory_unused',
          label: 'Reserved Unused',
          longLabel: 'Reserved Unused',
          defaultPrecision: 1,
        },
        memory_free_uncommitted: {
          ...metricTypes.memory,
          metric: 'memory_free_uncommitted',
          label: 'Free',
          longLabel: 'Memory Free',
          defaultPrecision: 1,
        },
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Storage Used',
          customGroupLabel: 'Storage Used',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Storage Total',
          customGroupLabel: 'Storage Total',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Storage Used %',
          customGroupLabel: 'Storage Used %',
        },
        // Rate metrics aggregated across cluster hosts (SUM is semantically
        // correct for byte/s and ops/s). network_bandwidth omitted - Morpheus
        // does not publish it at host level.
        transmitted: {
          ...metricTypes.throughput,
          metric: 'transmitted',
          label: 'Out',
          longLabel: 'LAN Out',
        },
        received: {
          ...metricTypes.throughput,
          metric: 'received',
          label: 'In',
          longLabel: 'LAN In',
        },
        read_iops: { ...metricTypes.iops, metric: 'read_iops', label: 'Read' },
        write_iops: { ...metricTypes.iops, metric: 'write_iops', label: 'Write' },
        total_iops: {
          ...metricTypes.iops,
          metric: 'total_iops',
          label: 'Total',
          longLabel: 'Disk IOPS',
          customGroupLabel: 'Disk IOPS',
        },
      },
      overview: {
        sections: {
          configuration: {
            Cluster: { keys: ['name', 'type',  'layout', 'zone_name'] },
          },
          healthStatus: true,
        },
        graphs: [
          {
            // Primary CPU chart: cluster mean (cpu_usage_percent now sourced from
            // workerStats.cpuUsageAvg) plus hot-spot host (max across hosts). Both 0-100%.
            label: 'CPU %',
            partialMetrics: [
              { metric: 'cpu_usage_percent', type: 'line', stacked: false, color: Color.morpheus.metrics.cluster.cpu.used },
              { metric: 'cpu_usage_peak_percent', type: 'line', stacked: false, color: Color.morpheus.metrics.cluster.cpu.peak },
            ],
          },
          {
            // Cluster memory dashboard: non-stacked overlay. usedMemory is a SUBSET of reservedMemory,
            // so stacking them would double-count. Total is a line ceiling.
            label: 'Memory',
            partialMetrics: [
              { metric: 'memory_used', type: 'area', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.memory.used },
              { metric: 'reserved_memory', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.cluster.memory.reserved },
              { metric: 'host_reserved_memory', type: 'line', stacked: false, order: 2, color: Color.morpheus.metrics.cluster.memory.hostReserved },
              { metric: 'memory_total', type: 'line', stacked: false, order: 3, color: Color.morpheus.metrics.cluster.memory.total },
            ],
          },
          {
            // Memory % - two lines: Active (usedMemory/max) and Committed ((reserved+hostReserved)/max).
            label: 'Memory %',
            partialMetrics: [
              { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.memory.used },
              { metric: 'memory_committed_percent', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.cluster.memory.reserved },
            ],
          },
          {
            label: 'Storage',
            partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: false, order: 0, color: Color.morpheus.metrics.cluster.storage.used },
              { metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.cluster.storage.total },
            ],
          },
        ],
      },
      top: { CPU: ['cpu_usage_percent'], Memory: ['memory_used'], Storage: ['capacity_used'] },
      heatmap: [
        { label: 'CPU', key: 'cpu_usage_percent', percent: 'cpu_usage_percent' },
        { label: 'Memory', key: 'memory_used', percent: 'memory_used_percent' },
      ],
    },
    host: {
      label: 'Host',
      aliases: true,
      customLinks: true,
      parent: 'cluster',
      healthStatus: true,
      configuration: {
        // Identity
        name: { label: 'Name' },
        hostname: { label: 'Hostname' },
        status: { label: 'Status', detection: true },
        status_message: { label: 'Status Message' },
        server_type: { label: 'Server Type' },
        plan: { label: 'Plan' },
        maintenance_mode: { label: 'Maintenance Mode', detection: true },
        power_state: { label: 'Power State', detection: true },
        agent_installed: { label: 'Agent' },
        agent_version: { label: 'Agent Version', detection: true },
        // OS
        os_type: { label: 'OS Type' },
        platform: { label: 'Platform' },
        platform_version: { label: 'Platform Version', detection: true },
        // Network
        ip_address: { label: 'IP Address', detection: true },
        external_ip: { label: 'External IP' },
        internal_ip: { label: 'Internal IP' },
        // Sizing
        max_cores: { label: 'CPU Cores', decimal: 0, detection: true },
        max_sockets: { label: 'CPU Sockets', unit: UNIT.count, decimal: 0 },
        cores_per_socket: { label: 'Cores per Socket', unit: UNIT.count, decimal: 0 },
        max_memory: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        max_storage: {
          label: 'Storage',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        // Hardware
        vendor: { label: 'Vendor' },
        hardware_model: { label: 'Hardware Model' },
        cpu_model: { label: 'CPU Model' },
        cpu_frequency: { label: 'CPU Frequency' },
        // Boot security
        uefi: { label: 'UEFI' },
        secure_boot: { label: 'Secure Boot' },
        tpm: { label: 'TPM' },
        // Hierarchy / tenancy
        tenant_name: { label: 'Tenant' },
        owner_name: { label: 'Owner' },
        cloud_name: { label: 'Cloud' },
        cluster_name: { label: 'Cluster' },
        // Lifecycle
        last_agent_update: { label: 'Last Agent Update' },
        status_date: { label: 'Status Date' },
        date_created: { label: 'Date Created' },
        last_updated: { label: 'Last Updated' },
      },
      metrics: {
        cpu_usage_percent: {
          ...metricTypes.percent,
          metric: 'cpu_usage_percent',
          label: 'CPU %',
          longLabel: 'CPU %',
        },
        cpu_user_percent: {
          ...metricTypes.percent,
          metric: 'cpu_user_percent',
          label: 'CPU User %',
          longLabel: 'CPU User %',
        },
        cpu_system_percent: {
          ...metricTypes.percent,
          metric: 'cpu_system_percent',
          label: 'CPU System %',
          longLabel: 'CPU System %',
        },
        cpu_idle_percent: {
          ...metricTypes.percent,
          metric: 'cpu_idle_percent',
          label: 'CPU Idle %',
          longLabel: 'CPU Idle %',
        },
        // Absolute CPU load alongside the percentage view -- lets users compare hosts of
        // different sizes (20% of 64 cores vs 80% of 4 cores) on the same axis.
        cpu_cores: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores',
          label: 'Total Cores',
          longLabel: 'Total Cores',
        },
        cpu_cores_used: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores_used',
          label: 'CPU cores used',
          longLabel: 'CPU cores used',
        },
        // Host memory metrics: precision 1 instead of metricTypes.memory default 0.
        // Hosts have larger memory than VMs, but precision 1 keeps fractional GiB
        // visible (e.g. 12.3 GiB) and matches capacity_used styling.
        memory_used: { ...metricTypes.memory, metric: 'memory_used', label: 'Memory Used', defaultPrecision: 1 },
        free_memory: { ...metricTypes.memory, metric: 'free_memory', label: 'Memory Free', defaultPrecision: 1 },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'Host Memory Total',
          customGroupLabel: 'Host Memory Total',
          defaultPrecision: 1,
        },
        memory_used_percent: {
          ...metricTypes.percent,
          metric: 'memory_used_percent',
          label: 'Memory Used',
          longLabel: 'Memory Used',
        },
        cache_memory: { ...metricTypes.memory, metric: 'cache_memory', label: 'Cache', defaultPrecision: 1 },
        reserved_memory: {
          ...metricTypes.memory,
          metric: 'reserved_memory',
          label: 'Reserved',
          longLabel: 'Reserved',
          defaultPrecision: 1,
        },
        host_reserved_memory: {
          ...metricTypes.memory,
          metric: 'host_reserved_memory',
          label: 'OS Reserved',
          longLabel: 'OS Reserved',
          defaultPrecision: 1,
        },
        reserved_memory_unused: {
          ...metricTypes.memory,
          metric: 'reserved_memory_unused',
          label: 'Reserved Unused',
          longLabel: 'Reserved Unused',
          defaultPrecision: 1,
        },
        memory_free_uncommitted: {
          ...metricTypes.memory,
          metric: 'memory_free_uncommitted',
          label: 'Memory unreserved',
          longLabel: 'Memory unreserved',
          defaultPrecision: 1,
        },
        memory_committed_percent: {
          ...metricTypes.percent,
          metric: 'memory_committed_percent',
          label: 'Committed',
          longLabel: 'Committed',
        },
        used_swap: { ...metricTypes.memory, metric: 'used_swap', label: 'Swap Used', defaultPrecision: 1 },
        free_swap: { ...metricTypes.memory, metric: 'free_swap', label: 'Swap Free', defaultPrecision: 1 },
        swap_used_percent: {
          ...metricTypes.percent,
          metric: 'swap_used_percent',
          label: 'Swap %',
          longLabel: 'Swap %',
        },
        capacity_used: { ...metricTypes.capacity, metric: 'capacity_used', label: 'Disk Used' },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Host Storage Total',
          customGroupLabel: 'Host Storage Total',
        },
        storage_free_physical: {
          ...metricTypes.capacity,
          metric: 'storage_free_physical',
          label: 'Disk free (physical)',
          longLabel: 'Disk free (physical)',
        },
        storage_used_percent: {
          ...metricTypes.percent,
          metric: 'storage_used_percent',
          label: 'Disk %',
          longLabel: 'Disk %',
        },
        reserved_storage: {
          ...metricTypes.capacity,
          metric: 'reserved_storage',
          label: 'Reserved',
          longLabel: 'Reserved',
        },
        reserved_storage_unused: {
          ...metricTypes.capacity,
          metric: 'reserved_storage_unused',
          label: 'Reserved Unused',
          longLabel: 'Reserved Unused',
        },
        storage_free: {
          ...metricTypes.capacity,
          metric: 'storage_free',
          label: 'Disk free (thin)',
          longLabel: 'Disk free (thin)',
        },
        storage_committed_percent: {
          ...metricTypes.percent,
          metric: 'storage_committed_percent',
          label: 'Committed',
          longLabel: 'Committed',
        },
        transmitted: { ...metricTypes.throughput, metric: 'transmitted', label: 'Out', longLabel: 'LAN Out' },
        received: { ...metricTypes.throughput, metric: 'received', label: 'In', longLabel: 'LAN In' },
        network_bandwidth: { ...metricTypes.throughput, metric: 'network_bandwidth', label: 'LAN Total' },
        read_iops: { ...metricTypes.iops, metric: 'read_iops', label: 'Read' },
        write_iops: { ...metricTypes.iops, metric: 'write_iops', label: 'Write' },
        total_iops: {
          ...metricTypes.iops,
          metric: 'total_iops',
          label: 'Total',
          longLabel: 'Host Disk IOPS',
          customGroupLabel: 'Host Disk IOPS',
        },
      },
      overview: {
        sections: {
          configuration: {
            System: { keys: ['hostname', 'ip_address', 'os_type', 'max_cores', 'max_memory'] },
            Agent: { keys: ['agent_installed', 'agent_version'] },
          },
          healthStatus: true,
        },
        graphs: [
          {
            label: 'CPU %',
            partialMetrics: [
              { metric: 'cpu_user_percent', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.host.cpu.user },
              { metric: 'cpu_system_percent', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.host.cpu.system },
              { metric: 'cpu_idle_percent', type: 'area', stacked: true, order: 2, color: Color.morpheus.metrics.host.cpu.idle },
            ],
          },
          {
            // Committed memory footprint; Total is capacity ceiling (matches host-detail Reserved view).
            label: 'Memory',
            partialMetrics: [
              { metric: 'memory_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.host.memory.used },
              { metric: 'reserved_memory_unused', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.host.memory.reservedFree },
              { metric: 'host_reserved_memory', type: 'area', stacked: true, order: 2, color: Color.morpheus.metrics.host.memory.reserved },
              { metric: 'memory_total', type: 'line', stacked: false, order: 3, color: Color.morpheus.metrics.host.memory.total },
            ],
          },
          {
            label: 'Memory %',
            partialMetrics: [
              { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.host.memory.usedPercent },
              { metric: 'memory_committed_percent', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.host.memory.committedPercent },
            ],
          },
          {
            // Committed storage footprint; Total is capacity ceiling (matches host-detail Reserved view).
            label: 'Storage',
            partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.host.storage.used },
              { metric: 'reserved_storage_unused', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.host.storage.reservedFree },
              { metric: 'capacity_total', type: 'line', stacked: false, order: 2, color: Color.morpheus.metrics.host.storage.total },
            ],
          },
          {
            label: 'Storage %',
            partialMetrics: [
              { metric: 'storage_used_percent', type: 'line', stacked: false, order: 0, color: Color.morpheus.metrics.host.storage.usedPercent },
              { metric: 'storage_committed_percent', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.host.storage.committedPercent },
            ],
          },
          {
            label: 'IO',
            partialMetrics: [
              { metric: 'read_iops', type: 'line', stacked: false, order: -1, color: Color.metric.iops.read },
              { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write },
            ],
          },
          {
            label: 'LAN',
            partialMetrics: [
              { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read },
              { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write },
            ],
          },
          {
            label: 'Swap',
            partialMetrics: [
              { metric: 'used_swap', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.host.swap.used },
              { metric: 'free_swap', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.host.swap.free },
            ],
          },
          {
            label: 'Swap %',
            partialMetrics: [
              { metric: 'swap_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary },
            ],
          },
        ],
      },
      top: {
        CPU: ['cpu_usage_percent'],
        Memory: ['memory_used'],
        Storage: ['capacity_used'],
        IOPS: ['read_iops', 'write_iops'],
        Network: ['transmitted', 'received'],
      },
      heatmap: [
        { label: 'CPU', key: 'cpu_usage_percent', percent: 'cpu_usage_percent' },
        { label: 'Memory', key: 'memory_used', total: 'memory_total', free: 'free_memory' },
      ],
    },
    instance: {
      label: 'Instance',
      aliases: true,
      excludedTools: { all: true },
      // Intentionally empty: Instance has no own time-series (stats are aggregated from child VMs),
      // but declaring `metrics` signals the item has a detail page so legend "Instance" columns
      // in parent-grouped graphs render as clickable links. No entity/DB table is created -
      // Morpheus entities are declared explicitly under src/entity/metrics/morpheus.
      metrics: {},
      configuration: {
        name: { label: 'Name' },
        display_name: { label: 'Display Name' },
        tenant_name: { label: 'Tenant' },
        environment: { label: 'Environment' },
        layout_name: { label: 'Layout' },
        provision_type_code: { label: 'Provision Type' },
        connection_ip: { label: 'Connection IP' },
        connection_port: { label: 'Connection Port' },
        resource_pool_id: { label: 'Resource Pool' },
        status: { label: 'Status', detection: true },
        plan: { label: 'Plan' },
        group_name: { label: 'Group' },
        cloud_name: { label: 'Cloud' },
        cluster_name: { label: 'Cluster' },
        host_name: { label: 'Host' },
        max_cores: { label: 'vCPU', decimal: 0, detection: true },
        max_memory: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        last_updated: { label: 'Last Updated' },
      },
      overview: {
        sections: {
          configuration: {
            Instance: {
              keys: [
                'name',
                'display_name',
                'tenant_name',
                'environment',
                'layout_name',
                'provision_type_code',
                'connection_ip',
                'connection_port',
                'resource_pool_id',
                'plan',
                'group_name',
                'cloud_name',
                'cluster_name',
                'host_name',
                'max_cores',
                'max_memory',
                'last_updated',
              ],
            },
          },
          healthStatus: true,
        },
        // Aggregate VM perf series for workloads under this instance (instance item has no metrics table).
        graphs: [
          {
            label: 'CPU %',
            childSubsystem: 'vm',
            partialMetrics: [
              { metric: 'cpu_user_percent', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.instance.cpu.user },
              { metric: 'cpu_system_percent', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.instance.cpu.system },
            ],
          },
          // {
          //   label: 'Memory',
          //   childSubsystem: 'vm',
          //   partialMetrics: [
          //     { metric: 'memory_used', type: 'area', stacked: true, order: 0, color: Color.palette.red },
          //     { metric: 'free_memory', type: 'area', stacked: true, order: 1, color: Color.palette.green },
          //     { metric: 'cache_memory', type: 'area', stacked: true, order: 2, color: Color.palette.cyan },
          //     { metric: 'memory_total', type: 'line', stacked: false, order: 3, color: Color.palette.black },
          //   ],
          // },
          {
            label: 'Memory %',
            childSubsystem: 'vm',
            partialMetrics: [
              { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary }
            ],
          },
          {
            label: 'Storage',
            childSubsystem: 'vm',
            partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: false, order: 0, color: Color.morpheus.metrics.instance.storage.used },
              { metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.instance.storage.total },
            ],
          },
          {
            label: 'IO',
            childSubsystem: 'vm',
            partialMetrics: [
              { metric: 'read_iops', type: 'line', stacked: false, order: -1, color: Color.metric.iops.read },
              { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write },
              //{ metric: 'total_iops', type: 'line', stacked: false, order: 0, color: Color.palette.black },
            ],
          },
          {
            label: 'LAN',
            childSubsystem: 'vm',
            partialMetrics: [
              { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read },
              { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write },
            ],
          },
        ],
      },
    },
    vm: {
      label: 'VM',
      aliases: true,
      customLinks: true,
      parent: 'host',
      configuration: {
        // Identity
        name: { label: 'Name', detection: true },
        display_name: { label: 'Display Name', detection: true },
        instance_name: { label: 'Instance Name' },
        instance_type: { label: 'Type', detection: true },
        uuid: { label: 'UUID' },
        external_id: { label: 'External ID' },
        hostname: { label: 'Hostname', detection: true },
        // Status / power
        status: { label: 'Status', detection: true },
        status_message: { label: 'Status Message' },
        power_state: { label: 'Power State', detection: true },
        // Network
        ip_address: { label: 'IP Address', detection: true },
        internal_ip: { label: 'Internal IP' },
        mac_address: { label: 'MAC Address', detection: true },
        // Agent
        agent_installed: { label: 'Agent' },
        agent_version: { label: 'Agent Version', detection: true },
        tools_status: { label: 'Tools Status', detection: true },
        // OS
        os_type: { label: 'OS Type' },
        platform: { label: 'Platform' },
        platform_version: { label: 'Platform Version', detection: true },
        // Sizing
        max_cores: { label: 'vCPU', decimal: 0, detection: true },
        cores_per_socket: { label: 'Cores per Socket', unit: UNIT.count, decimal: 0 },
        max_memory: {
          label: 'Memory',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        max_storage: {
          label: 'Storage',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 0,
          detection: true,
        },
        // Hierarchy / tenancy
        plan: { label: 'Plan' },
        group_name: { label: 'Group' },
        cloud_name: { label: 'Cloud' },
        cluster_name: { label: 'Cluster', detection: true },
        host_name: { label: 'Host' },
        tenant_name: { label: 'Tenant' },
        owner_name: { label: 'Owner' },
        // Lifecycle
        date_created: { label: 'Date Created' },
        last_updated: { label: 'Last Updated' },
      },
      metrics: {
        cpu_usage_percent: { ...metricTypes.percent, metric: 'cpu_usage_percent', label: 'CPU', longLabel: 'CPU Usage %' },
        cpu_usage_avg_percent: { ...metricTypes.percent, metric: 'cpu_usage_avg_percent', label: 'CPU Avg' },
        cpu_user_percent: { ...metricTypes.percent, metric: 'cpu_user_percent', label: 'CPU User' },
        cpu_system_percent: { ...metricTypes.percent, metric: 'cpu_system_percent', label: 'CPU System' },
        cpu_cores: { ...metricTypes.cpu_core, metric: 'cpu_cores', label: 'Cores' },
        // Absolute CPU load in vCPU cores -- complements the relative percentage so VMs of
        // different sizes can be compared on the same axis (1% of 32 vCPU > 50% of 1 vCPU).
        cpu_cores_used: {
          ...metricTypes.cpu_core,
          metric: 'cpu_cores_used',
          label: 'vCPU cores used',
          longLabel: 'vCPU cores used',
        },
        memory_used_percent: { ...metricTypes.percent, metric: 'memory_used_percent', label: 'Memory Used', longLabel: 'Memory Used %' },
        // VM memory values are typically small (hundreds of MiB to a few GiB). Default
        // precision 0 from metricTypes.memory would round 0.36 GiB -> "0" in the VM TOP
        // table; precision 2 keeps small VMs visible (0.36 GiB stays "0.36").
        memory_used: { ...metricTypes.memory, metric: 'memory_used', label: 'Memory Used', defaultPrecision: 2 },
        free_memory: { ...metricTypes.memory, metric: 'free_memory', label: 'Memory Free', defaultPrecision: 2 },
        memory_total: {
          ...metricTypes.memory,
          metric: 'memory_total',
          label: 'Total',
          longLabel: 'VM Memory Total',
          customGroupLabel: 'VM Memory Total',
          defaultPrecision: 2,
        },
        cache_memory: { ...metricTypes.memory, metric: 'cache_memory', label: 'Memory Cache', defaultPrecision: 2 },
        capacity_used: { ...metricTypes.capacity, metric: 'capacity_used', label: 'Disk Used' },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'VM Disk Total',
          customGroupLabel: 'VM Disk Total',
        },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Disk Used %',
          customGroupLabel: 'Disk Used %',
        },
        transmitted: { ...metricTypes.throughput, metric: 'transmitted', label: 'Out', longLabel: 'LAN Out' },
        received: { ...metricTypes.throughput, metric: 'received', label: 'In', longLabel: 'LAN In' },
        read_iops: { ...metricTypes.iops, metric: 'read_iops', label: 'Read' },
        write_iops: { ...metricTypes.iops, metric: 'write_iops', label: 'Write' },
        total_iops: {
          ...metricTypes.iops,
          metric: 'total_iops',
          label: 'Total',
          longLabel: 'VM Disk IOPS',
          customGroupLabel: 'VM Disk IOPS',
        },
      },
      overview: {
        sections: {
          configuration: {
            VM: {
              keys: [
                'name',
                'instance_type',
                'plan',
                'group_name',
                'cloud_name',
                'cluster_name',
                'host_name',
                'max_cores',
                'max_memory',
              ],
            },
          },
          healthStatus: true,
        },
        graphs: [
          {
            label: 'CPU %',
            partialMetrics: [
              { metric: 'cpu_user_percent', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.vm.cpu.user },
              { metric: 'cpu_system_percent', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.vm.cpu.system },
            ],
          },
          {
            label: 'Memory',
            partialMetrics: [
              { metric: 'memory_used', type: 'area', stacked: true, order: 0, color: Color.morpheus.metrics.vm.memory.used },
              { metric: 'free_memory', type: 'area', stacked: true, order: 1, color: Color.morpheus.metrics.vm.memory.free },
              //{ metric: 'cache_memory', type: 'area', stacked: true, order: 2, color: Color.palette.cyan },
              { metric: 'memory_total', type: 'line', stacked: false, order: 3, color: Color.morpheus.metrics.vm.memory.total },
            ],
          },
          {
            label: 'Storage',
            partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: false, order: 0, color: Color.morpheus.metrics.vm.storage.used },
              { metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.vm.storage.total },
            ],
          },
          {
            label: 'IO',
            partialMetrics: [
              { metric: 'read_iops', type: 'line', stacked: false, order: -1, color: Color.metric.iops.read },
              { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write },
            //  { metric: 'total_iops', type: 'line', stacked: false, order: 0, color: Color.palette.black },
            ],
          },
          {
            label: 'LAN',
            partialMetrics: [
              { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read },
              { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write },
            ],
          },
        ],
      },
      top: {
        CPU: ['cpu_usage_percent'],
        Memory: ['memory_used'],
        Data: ['read_iops', 'write_iops'],
        LAN: ['transmitted', 'received'],
      },
      heatmap: [
        { label: 'CPU', key: 'cpu_usage_percent', percent: 'cpu_usage_percent' },
        { label: 'Memory', key: 'memory_used', percent: 'memory_used_percent' },
      ],
    },
    cloud: {
      label: 'Cloud',
      excludedTools: { all: true },
      configuration: {
        // Identity
        name: { label: 'Name' },
        code: { label: 'Code' },
        zone_type: { label: 'Cloud Type' },
        enabled: { label: 'Enabled', detection: true },
        region_code: { label: 'Region' },
        visibility: { label: 'Visibility' },
        location: { label: 'Location' },
        domain_name: { label: 'Domain' },
        uuid: { label: 'UUID' },
        external_id: { label: 'External ID' },
        // Counters
        server_count_all: { label: 'Servers Total', unit: UNIT.count, decimal: 0 },
        server_count_host: { label: 'Hosts', unit: UNIT.count, decimal: 0 },
        server_count_hypervisor: { label: 'Hypervisors', unit: UNIT.count, decimal: 0 },
        server_count_vm: { label: 'VMs', unit: UNIT.count, decimal: 0 },
        server_count_baremetal: { label: 'Baremetal', unit: UNIT.count, decimal: 0 },
        server_count_container_host: { label: 'Container Hosts', unit: UNIT.count, decimal: 0 },
        server_count_unmanaged: { label: 'Unmanaged', unit: UNIT.count, decimal: 0 },
        // Lifecycle / sync
        status: { label: 'Status', detection: true },
        status_message: { label: 'Status Message' },
        status_date: { label: 'Status Date' },
        last_sync: { label: 'Last Sync' },
        last_sync_duration: { label: 'Last Sync Duration', unit: UNIT.second, decimal: 0 },
        next_run_date: { label: 'Next Run' },
        // Costing
        cost_status: { label: 'Cost Status' },
        cost_status_date: { label: 'Cost Status Date' },
        cost_last_sync: { label: 'Cost Last Sync' },
        costing_mode: { label: 'Costing Mode' },
        // Policy
        inventory_level: { label: 'Inventory Level' },
        agent_mode: { label: 'Agent Mode' },
        security_mode: { label: 'Security Mode' },
        auto_recover_power_state: { label: 'Auto Recover Power State' },
        scale_priority: { label: 'Scale Priority' },
        // Tenancy
        tenant_name: { label: 'Tenant' },
        owner_name: { label: 'Owner' },
        // Timestamps
        date_created: { label: 'Date Created' },
        last_updated: { label: 'Last Updated' },
      },
      autoConfiguration: [
        'name', 'zone_type', 'enabled', 'visibility',
        'server_count_all', 'server_count_host', 'server_count_hypervisor',
        'server_count_vm', 'server_count_baremetal', 'server_count_container_host',
        'server_count_unmanaged',
      ],
    },
    resourcePool: {
      label: 'Resource Pool',
      excludedTools: { all: true },
      configuration: {
        name: { label: 'Name' },
        type: { label: 'Type' },
        status: { label: 'Status', detection: true },
        active: { label: 'Active', detection: true },
        default_pool: { label: 'Default Pool' },
      },
    },
    volume: {
      label: 'Volume',
      excludedTools: { all: true },
      configuration: {
        // Identity
        uuid: { label: 'UUID' },
        external_id: { label: 'External ID' },
        name: { label: 'Name', detection: true },
        display_name: { label: 'Display Name', detection: true },
        volume_name: { label: 'Volume Name', detection: true },
        type: { label: 'Type' },
        volume_type: { label: 'Volume Type' },
        category: { label: 'Category' },
        unit_number: { label: 'Unit Number' },
        wwn: { label: 'WWN' },
        fiber_wwn: { label: 'Fiber WWN' },
        device_name: { label: 'Device' },
        // State
        status: { label: 'Status', detection: true },
        status_message: { label: 'Status Message' },
        active: { label: 'Active', detection: true },
        online: { label: 'Online', detection: true },
        read_only: { label: 'Read-Only', detection: true },
        removable: { label: 'Removable' },
        is_multi_attach: { label: 'Multi-Attach' },
        root_volume: { label: 'Root Volume', detection: true },
        resizeable: { label: 'Resizeable' },
        // Sizing / IO
        max_storage: {
          label: 'Max Storage',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
          detection: true,
        },
        used_storage: {
          label: 'Used Storage',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        configurable_iops: { label: 'Configurable IOPS', detection: true },
        max_iops: { label: 'Max IOPS', unit: UNIT.count, decimal: 0 },
        // Source / profile
        source: { label: 'Source' },
        source_id: { label: 'Source ID' },
        storage_profile: { label: 'Storage Profile' },
        storage_server: { label: 'Storage Server' },
        disk_type: { label: 'Disk Type' },
        disk_mode: { label: 'Disk Mode' },
        // Kubernetes
        namespace: { label: 'Namespace' },
        claim_name: { label: 'Claim Name' },
        // Hierarchy / tenancy
        ref_type: { label: 'Ref Type' },
        ref_id: { label: 'Ref ID' },
        zone_name: { label: 'Zone' },
        pool_name: { label: 'Pool' },
        mount_path: { label: 'Mount Path', detection: true },
        datastore_name: { label: 'Datastore', detection: true },
        tenant_name: { label: 'Tenant' },
        owner_name: { label: 'Owner' },
      },
      metrics: {
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Volume Used',
          customGroupLabel: 'Volume Used',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Volume Total',
          customGroupLabel: 'Volume Total',
        },
      },
      overview: {
        sections: {
          configuration: {
            Volume: {
              keys: [
                'name', 'pool_name', 'datastore_name',
                'type', 'category', 'device_name', 'status', 'zone_name',
                'mount_path', 'external_id', 'ref_type', 'ref_id',
              ],
            },
          },
        },
        graphs: [
          {
            label: 'Storage',
            partialMetrics: [
              { metric: 'capacity_used', type: 'area', stacked: false, order: 0, color: Color.morpheus.metrics.volume.used },
              { metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.volume.total },
            ],
          },
        ],
      },
    },
    datastore: {
      label: 'Datastore',
      aliases: true,
      parent: 'cluster',
      healthStatus: true,
      excludedTools: { all: true },
      configuration: {
        name: { label: 'Name', detection: true },
        type: { label: 'Type' },
        type_code: { label: 'Type Code' },
        status: { label: 'Status', detection: true },
        status_message: { label: 'Status Message' },
        online: { label: 'Online', detection: true },
        active: { label: 'Active', detection: true },
        allow_provision: { label: 'Allow Provisioning', detection: true },
        allow_read: { label: 'Allow Read', detection: true },
        allow_write: { label: 'Allow Write', detection: true },
        visibility: { label: 'Visibility' },
        default_store: { label: 'Default Store', detection: true },
        drs_enabled: { label: 'DRS Enabled', detection: true },
        // Capacity (critical - was the deficit blocking the storage overview)
        storage_size: {
          label: 'Storage Size',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
          detection: true,
        },
        free_space: {
          label: 'Free Space',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        used_space: {
          label: 'Used Space',
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 1,
        },
        // Identifiers
        external_id: { label: 'External ID' },
        external_path: { label: 'External Path' },
        unique_id: { label: 'Unique ID' },
        ref_type: { label: 'Ref Type' },
        ref_id: { label: 'Ref ID' },
        locations_count: { label: 'Locations', unit: UNIT.count, decimal: 0 },
        zone_name: { label: 'Zone' },
      },
      autoConfiguration: [
        'name', 'external_path',
        'storage_size', 'free_space', 'used_space',
        'type', 'type_code',
        'status', 'online', 'active', 'allow_provision', 'allow_read', 'allow_write',
        'visibility', 'default_store', 'drs_enabled',
        'external_id', 'ref_type', 'ref_id',
        'locations_count', 'zone_name',
      ],
      metrics: {
        capacity_used: {
          ...metricTypes.capacity,
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Datastore Used',
          customGroupLabel: 'Datastore Used',
        },
        capacity_total: {
          ...metricTypes.capacity,
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Datastore Total',
          customGroupLabel: 'Datastore Total',
        },
        capacity_free: { ...metricTypes.capacity, metric: 'capacity_free', label: 'Free' },
        capacity_used_percent: {
          ...metricTypes.percent,
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Datastore Used %',
          customGroupLabel: 'Datastore Used %',
        },
      },
      overview: {
        sections: {
          configuration: {
            Datastore: {
              keys: ['name', 'external_path', 'storage_size', 'free_space', 'used_space', 'type', 'type_code', 'status', 'online', 'active', 'zone_name'],
            },
          },
        },
        graphs: [
          {
            label: 'Storage',
            partialMetrics: [
              { metric: 'capacity_free', type: 'area', stacked: false, order: 0, color: Color.morpheus.metrics.datastore.free },
              { metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.morpheus.metrics.datastore.total },
            ],
          },
        ],
      },
    },
    network: {
      label: 'Network',
      excludedTools: { all: true },
      configuration: {
        // Identity
        name: { label: 'Name' },
        display_name: { label: 'Display Name' },
        network_name: { label: 'Logical Network' },
        network_id: { label: 'Logical Network ID' },
        type: { label: 'Type', detection: true },
        category: { label: 'Category' },
        visibility: { label: 'Visibility' },
        status: { label: 'Status', detection: true },
        active: { label: 'Active', detection: true },
        unique_id: { label: 'Unique ID' },
        internal_id: { label: 'Internal ID' },
        external_id: { label: 'External ID' },
        external_type: { label: 'External Type' },
        // Per-interface (host NICs)
        ip_address: { label: 'IP Address', detection: true },
        public_ip_address: { label: 'Public IP Address', detection: true },
        mac_address: { label: 'MAC Address' },
        primary_interface: { label: 'Primary Interface' },
        // IPv4
        cidr: { label: 'IPv4 CIDR', detection: true },
        netmask: { label: 'Netmask', detection: true },
        gateway: { label: 'IPv4 Gateway', detection: true },
        subnet_address: { label: 'Subnet', detection: true },
        dns_primary: { label: 'Primary IPv4 DNS', detection: true },
        dns_secondary: { label: 'Secondary IPv4 DNS', detection: true },
        dhcp_server: { label: 'DHCP', detection: true },
        ipv4_enabled: { label: 'IPv4 Enabled', detection: true },
        // IPv6
        cidr_ipv6: { label: 'IPv6 CIDR', detection: true },
        netmask_ipv6: { label: 'IPv6 Netmask', detection: true },
        gateway_ipv6: { label: 'IPv6 Gateway', detection: true },
        dns_primary_ipv6: { label: 'Primary IPv6 DNS', detection: true },
        dns_secondary_ipv6: { label: 'Secondary IPv6 DNS', detection: true },
        dhcp_server_ipv6: { label: 'IPv6 DHCP', detection: true },
        ipv6_enabled: { label: 'IPv6 Enabled', detection: true },
        // DHCP / mask
        dhcp_ip: { label: 'DHCP IP', detection: true },
        prefix_length: { label: 'Prefix Length', unit: UNIT.count, decimal: 0 },
        broadcast: { label: 'Broadcast' },
        // Switching
        bridge_name: { label: 'Bridge Name' },
        bridge_interface: { label: 'Bridge Interface' },
        interface_name: { label: 'Interface Name' },
        vswitch_name: { label: 'vSwitch' },
        vlan_id: { label: 'VLAN ID', detection: true },
        switch_id: { label: 'Switch ID', detection: true },
        fabric_id: { label: 'Fabric ID', detection: true },
        // Pools / zoning
        pool_name: { label: 'Pool' },
        pool_ipv6_name: { label: 'IPv6 Pool' },
        zone_pool: { label: 'Resource Pool' },
        cloud_name: { label: 'Cloud' },
        availability_zone: { label: 'Availability Zone' },
        // Policy
        network_role: { label: 'Network Role' },
        network_proxy: { label: 'Network Proxy' },
        network_domain: { label: 'Network Domain' },
        tftp_server: { label: 'TFTP Server' },
        boot_file: { label: 'Boot File' },
        enable_admin: { label: 'Enable Admin' },
        default_network: { label: 'Default Network' },
        assign_public_ip: { label: 'Assign Public IP' },
        allow_static_override: { label: 'Allow Static Override' },
        appliance_url_proxy_bypass: { label: 'Appliance URL Proxy Bypass' },
        // Counters
        tenant_count: { label: 'Tenants', unit: UNIT.count, decimal: 0 },
        subnet_count: { label: 'Subnets', unit: UNIT.count, decimal: 0 },
        // Tenancy
        tenant_name: { label: 'Tenant' },
        owner_name: { label: 'Owner' },
      },
    },
  },
};
