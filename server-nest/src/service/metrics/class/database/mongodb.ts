import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { Color } from "@const/color.constants";

export const mongodb: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'MongoDB',
  order: 3,
  status: {
    explicit: 'cluster'
  },
  subsystems: {
    collection: {
      label: 'Collection',
      top: {
        "collection": ["scans", "index_capacity_used", "logical_capacity_data", "latency_read", "latency_write", "io_rate", "total_time", "index_capacity_total", "latency_read_time", "latency_write_time"],
      },
      metrics: {
        storage_capacity_total: {
          metric: "storage_capacity_total",
          label: "Total",
          longLabel: "Storage Total",
          ...metricTypes.capacity_volume,
        },
        storage_capacity_used: {
          metric: "storage_capacity_used",
          label: "Used",
          longLabel: "Storage Used",
          ...metricTypes.capacity_volume,
        },
        storage_capacity_free: {
          metric: "storage_capacity_free",
          label: "Free",
          longLabel: "Storage Free",
          ...metricTypes.capacity_volume,
        },
        index_capacity_used: {
          metric: "index_capacity_used",
          label: "Used",
          longLabel: "Index Used",
          ...metricTypes.capacity_volume,
        },
        logical_capacity_data: {
          metric: "logical_capacity_data",
          label: "Data",
          longLabel: "Logical Data",
          ...metricTypes.capacity_volume,
        },
        logical_capacity_total: {
          metric: "logical_capacity_total",
          label: "Total",
          longLabel: "Logical Total",
          ...metricTypes.capacity_volume,
        },
        logical_capacity_free: {
          metric: "logical_capacity_free",
          label: "Free",
          longLabel: "Logical Free",
          ...metricTypes.capacity_volume,
        },
        avg_obj_size: {
          metric: "avg_obj_size",
          label: "avg_obj_size",
          ...metricTypes.capacity_volume,
        },
        orphan_docs: {
          metric: "orphan_docs",
          label: "orphan_docs",
          ...metricTypes.capacity_volume,
        },
        scans: {
          metric: "scans",
          label: "Scans",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        latency_read_time: {
          metric: "latency_read_time",
          label: "Read",
          longLabel: "Latency Read Time spent",
          ...metricTypes.duration,
        },
        latency_write_time: {
          metric: "latency_write_time",
          label: "Write",
          longLabel: "Latency Write Time spent",
          ...metricTypes.duration,
        },
        total_time: {
          metric: "total_time",
          label: "Total",
          longLabel: "Total Time spent",
          ...metricTypes.duration,
        },
        readLock_time: {
          metric: "readLock_time",
          label: "ReadLock",
          longLabel: "ReadLock Time spent",
          ...metricTypes.duration,
        },
        writeLock_time: {
          metric: "writeLock_time",
          label: "WriteLock",
          longLabel: "WriteLock Time spent",
          ...metricTypes.duration,
        },
        queries_time: {
          metric: "queries_time",
          label: "Query",
          ...metricTypes.duration,
        },
        getmore_time: {
          metric: "getmore_time",
          label: "Getmore",
          ...metricTypes.duration,
        },
        insert_time: {
          metric: "insert_time",
          label: "Insert",
          ...metricTypes.duration,
        },
        update_time: {
          metric: "update_time",
          label: "Update",
          ...metricTypes.duration,
        },
        remove_time: {
          metric: "remove_time",
          label: "Remove",
          ...metricTypes.duration,
        },
        commands_time: {
          metric: "commands_time",
          label: "Command",
          ...metricTypes.duration,
        },
        logical_capacity_used: {
          metric: "logical_capacity_used",
          label: "Used",
          longLabel: "Logical Used",
          ...metricTypes.capacity,
        },
        index_capacity_total: {
          metric: "index_capacity_total",
          label: "Total",
          longLabel: "Index Total",
          ...metricTypes.capacity,
        },
        index_capacity_free: {
          metric: "index_capacity_free",
          label: "Free",
          longLabel: "Index Free",
          ...metricTypes.capacity,
        },
        capacity_used: {
          metric: "capacity_used",
          label: "Used",
          longLabel: "Capacity Used",
          ...metricTypes.capacity,
        },
        capacity_free: {
          metric: "capacity_free",
          label: "Free",
          longLabel: "Capacity Free",
          ...metricTypes.capacity,
        },
        capacity_total: {
          metric: "capacity_total",
          label: "Total",
          longLabel: "Capacity Total",
          ...metricTypes.capacity,
        },
        latency_read: {
          metric: "latency_read",
          label: "Read",
          longLabel: "Latency Read",
          ...metricTypes.latency,
        },
        latency_write: {
          metric: "latency_write",
          label: "Write",
          longLabel: "Latency Write",
          ...metricTypes.latency,
        },
        io_write: {
          metric: "io_write",
          label: "Write",
          longLabel: "IO Write",
          ...metricTypes.iops
        },
        io_read: {
          metric: "io_read",
          label: "Read",
          longLabel: "IO Read",
          ...metricTypes.iops
        },
        io_rate: {
          metric: "io_rate",
          label: "Total",
          longLabel: "IO Rate",
          ...metricTypes.iops
        },
        transaction_latency_total: {
          metric: "transaction_latency_total",
          label: "Total",
          ...metricTypes.latency,
        },
        transaction_total: {
          metric: "transaction_total",
          label: "Total",
          ...metricTypes.iops,
        },
      },
    },
    db: {
      label: 'Instance',
      customLinks: true,
      aliases: true,
      healthStatus: true,
      top: {
        "db": ["logical_capacity_used", "latency_read", "latency_write", "io_rate", "total_time", "index_capacity_total"],
      },
      metrics: {
        latency_read_time: {
          metric: "latency_read_time",
          label: "Read",
          longLabel: "Latency Read Time spent",
          ...metricTypes.duration,
        },
        latency_write_time: {
          metric: "latency_write_time",
          label: "Write",
          longLabel: "Latency Write Time spent",
          ...metricTypes.duration,
        },
        total_time: {
          metric: "total_time",
          label: "Total",
          longLabel: "Total Time spent",
          ...metricTypes.duration,
        },
        readLock_time: {
          metric: "readLock_time",
          label: "ReadLock",
          longLabel: "ReadLock Time spent",
          ...metricTypes.duration,
        },
        writeLock_time: {
          metric: "writeLock_time",
          label: "WriteLock",
          longLabel: "WriteLock Time spent",
          ...metricTypes.duration,
        },
        queries_time: {
          metric: "queries_time",
          label: "Queries",
          ...metricTypes.duration,
        },
        getmore_time: {
          metric: "getmore_time",
          label: "Getmore",
          ...metricTypes.duration,
        },
        insert_time: {
          metric: "insert_time",
          label: "Insert",
          ...metricTypes.duration,
        },
        update_time: {
          metric: "update_time",
          label: "Update",
          ...metricTypes.duration,
        },
        remove_time: {
          metric: "remove_time",
          label: "Remove",
          ...metricTypes.duration,
        },
        commands_time: {
          metric: "commands_time",
          label: "Command",
          ...metricTypes.duration,
        },
        logical_capacity_used: {
          metric: "logical_capacity_used",
          label: "Used",
          longLabel: "Logical Used",
          ...metricTypes.capacity,
        },
        logical_capacity_data: {
          metric: "logical_capacity_data",
          label: "Data",
          longLabel: "Logical Data",
          ...metricTypes.capacity,
        },
        index_capacity_total: {
          metric: "index_capacity_total",
          label: "Total",
          longLabel: "Index Total",
          ...metricTypes.capacity,
        },
        index_capacity_used: {
          metric: "index_capacity_used",
          label: "Used",
          longLabel: "Index Used",
          ...metricTypes.capacity,
        },
        index_capacity_free: {
          metric: "index_capacity_free",
          label: "Free",
          longLabel: "Index Free",
          ...metricTypes.capacity,
        },
        capacity_used: {
          metric: "capacity_used",
          label: "Used",
          longLabel: "Capacity Used",
          ...metricTypes.capacity,
        },
        capacity_free: {
          metric: "capacity_free",
          label: "Free",
          longLabel: "Capacity Free",
          ...metricTypes.capacity,
        },
        capacity_total: {
          metric: "capacity_total",
          label: "Total",
          longLabel: "Capacity Total",
          ...metricTypes.capacity,
        },
        latency_read: {
          metric: "latency_read",
          label: "Read",
          longLabel: "Latency Read",
          ...metricTypes.latency,
        },
        latency_write: {
          metric: "latency_write",
          label: "Write",
          longLabel: "Latency Write",
          ...metricTypes.latency,
        },
        io_write: {
          metric: "io_write",
          label: "Write",
          longLabel: "IO Write",
          ...metricTypes.iops
        },
        io_read: {
          metric: "io_read",
          label: "Read",
          longLabel: "IO Read",
          ...metricTypes.iops
        },
        io_rate: {
          metric: "io_rate",
          label: "Total",
          longLabel: "IO Rate",
          ...metricTypes.iops
        },
        transaction_latency_total: {
          metric: "transaction_latency_total",
          label: "Total",
          ...metricTypes.latency,
        },
        transaction_total: {
          metric: "transaction_total",
          label: "Total",
          ...metricTypes.iops,
        },
      },
    },
    cluster: {
      label: 'Cluster',
      top: {
        "Cluster": ["connections_current", "connections_active", "mem_resident", "latency_read", "latency_write", "io_rate"],
      },
      configuration: {
        ip_address: {
          label: "IP Address",
        },
        host: {
          label: "Host",
        },
        version: {
          label: "Version",
        },
        atlas_version: {
          label: "Atlas Version",
        },
        memory: {
          label: "Memory",
          ...metricTypes.memory,
        },
        cores: {
          label: "Cores",
        },
        cpu_arch: {
          label: "CPU Arch",
        },
        uptime: {
          label: "Up since",
        },
        cpuFrequencyMHz: {
          label: "CPU Frequency",
          unit: UNIT.megabytes_per_second,
          shortcut: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.mebi,
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Configuration': { keys: ['host', 'version', 'atlas_version', 'memory', 'cores', 'cpu_arch', 'uptime'] },
            'Network': { keys: ['ip_address'] }
          },
        }, graphs: [
          {
            label: "Sessions",
            partialMetrics: [{
              metric: 'connections_current',
              type: 'line',
              stacked: false,
              color: Color.metric.primary
            }, {
              metric: 'connections_active',
              type: 'line',
              stacked: false,
              color: Color.metric.secondary
            }]
          }, {
            label: "IO",
            partialMetrics: [{
              metric: 'io_read',
              type: 'line',
              stacked: false,
              color: Color.metric.iops.read
            }, {
              metric: 'io_write',
              type: 'line',
              stacked: false,
              color: Color.metric.iops.write
            }],
          }, {
            label: "Latency",
            partialMetrics: [{
              metric: 'latency_read',
              type: 'line',
              stacked: false,
              color: Color.metric.data.latency.read
            }, {
              metric: 'latency_write',
              type: 'line',
              stacked: false,
              color: Color.metric.data.latency.write
            }],
          }, {
            label: "Network",
            partialMetrics: [{
              metric: 'network_in',
              type: 'line',
              stacked: false,
              color: Color.metric.network.throughput.read
            },
            {
              metric: 'network_out',
              type: 'line',
              stacked: false,
              color: Color.metric.network.throughput.write
            }],
          }, {
            label: "Time Spent Lock",
            partialMetrics: [{
              metric: 'total_time',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'db'
          }, {
            label: "Time Spent Lock",
            partialMetrics: [{
              metric: 'total_time',
              type: 'line',
              stacked: false
            }],
            childSubsystem: 'collection'
          },
        ],
        performanceTable: {
          subsystem: 'db',
          metrics: ['io_rate', 'latency_read', 'latency_write', 'transactions_total']
        }
      },
      metrics: {
        connections_active: {
          metric: "connections_active",
          label: "Active",
          longLabel: "Active Connections",
          ...metricTypes.session,
        },
        connections_total: {
          metric: "connections_total",
          label: "Connections",
          ...metricTypes.session,
        },
        connections_current: {
          metric: "connections_current",
          label: "Current",
          longLabel: "Current Connections",
          ...metricTypes.session,
        },
        connections_per_second: {
          metric: "connections_per_second",
          label: "Connections/s",
          ...metricTypes.session,
        },
        cpu_cache_size_bytes: {
          metric: "cpu_cache_size_bytes",
          label: "Cache size",
          ...metricTypes.memory,
        },
        mem_resident: {
          metric: "mem_resident",
          label: "Resident",
          longLabel: "Resident Memory",
          ...metricTypes.memory,
        },
        mem_virtual: {
          metric: "mem_virtual",
          label: "Virtual",
          longLabel: "Virtual Memory",
          ...metricTypes.memory,
        },
        current_allocated_bytes: {
          metric: "current_allocated_bytes",
          label: "Allocated",
          longLabel: "Allocated Memory",
          ...metricTypes.memory,
        },
        heap_size: {
          metric: "heap_size",
          label: "Heap",
          longLabel: "Heap Memory",
          ...metricTypes.memory,
        },
        peak_memory_usage: {
          metric: "peak_memory_usage",
          label: "Peak",
          longLabel: "Peak Memory",
          ...metricTypes.memory,
        },
        cpu_free: {
          metric: "cpu_free",
          label: "Cache Free",
          ...metricTypes.memory,
        },
        max_cpu_cache_size_bytes: {
          metric: "max_cpu_cache_size_bytes",
          label: "Cache",
          ...metricTypes.memory,
        },
        central_cache_free: {
          metric: "central_cache_free",
          label: "Central Cache",
          ...metricTypes.memory,
        },
        network_in: {
          metric: "network_in",
          label: "In",
          longLabel: "Network In",
          ...metricTypes.throughput,
        },
        network_out: {
          metric: "network_out",
          label: "Out",
          longLabel: "Network Out",
          ...metricTypes.throughput,
        },
        phys_network_in: {
          metric: "phys_network_in",
          label: "In",
          longLabel: "Physical Network In",
          ...metricTypes.throughput,
        },
        phys_network_out: {
          metric: "phys_network_out",
          label: "Out",
          longLabel: "Physical Network Out",
          ...metricTypes.throughput,
        },
        egress_network_in: {
          metric: "egress_network_in",
          label: "In",
          longLabel: "Egress Network In",
          ...metricTypes.throughput,
        },
        egress_network_out: {
          metric: "egress_network_out",
          label: "Out",
          longLabel: "Egress Network Out",
          ...metricTypes.throughput,
        },
        egress_phys_network_in: {
          metric: "egress_phys_network_in",
          label: "In",
          longLabel: "Egress Physical Network In",
          ...metricTypes.throughput,
        },
        egress_phys_network_out: {
          metric: "egress_phys_network_out",
          label: "Out",
          longLabel: "Egress Physical Network Out",
          ...metricTypes.throughput,
        },
        network_requests: {
          metric: "network_requests",
          label: "Request",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        asserts_regular: {
          metric: "asserts_regular",
          label: "Regular",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        asserts_warning: {
          metric: "asserts_warning",
          label: "Warning",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        asserts_msg: {
          metric: "asserts_msg",
          label: "Msg",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        asserts_user: {
          metric: "asserts_user",
          label: "User",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        asserts_rollovers: {
          metric: "asserts_rollovers",
          label: "Rollover",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        opcounters_insert: {
          metric: "opcounters_insert",
          label: "Insert",
          ...metricTypes.ops
        },
        opcounters_query: {
          metric: "opcounters_query",
          label: "Query",
          ...metricTypes.ops
        },
        opcounters_update: {
          metric: "opcounters_update",
          label: "Update",
          ...metricTypes.ops
        },
        opcounters_delete: {
          metric: "opcounters_delete",
          label: "Delete",
          ...metricTypes.ops
        },
        opcounters_getmore: {
          metric: "opcounters_getmore",
          label: "Get more",
          ...metricTypes.ops
        },
        opcounters_command: {
          metric: "opcounters_command",
          label: "Command",
          ...metricTypes.ops
        },
        latency_read: {
          metric: "latency_read",
          label: "Read",
          longLabel: "Latency Read",
          ...metricTypes.latency
        },
        latency_write: {
          metric: "latency_write",
          label: "Write",
          longLabel: "Latency Write",
          ...metricTypes.latency
        },
        io_read: {
          metric: "io_read",
          label: "Read",
          longLabel: "IO Read",
          ...metricTypes.iops
        },
        io_write: {
          metric: "io_write",
          label: "Write",
          longLabel: "IO Write",
          ...metricTypes.iops
        },
        io_rate: {
          metric: "io_rate",
          label: "Total",
          longLabel: "IO Rate",
          ...metricTypes.iops
        },
        command_latency: {
          metric: "command_latency",
          label: "Total",
          longLabel: "Command Latency",
          ...metricTypes.latency
        },
        command_rate: {
          metric: "command_rate",
          label: "Commands/s",
          ...metricTypes.ops
        },
        operator_match_text: {
          metric: "operator_match_text",
          label: "Match Text",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        operator_match_regex: {
          metric: "operator_match_regex",
          label: "Match Regex",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        stage_search: {
          metric: "stage_search",
          label: "Search",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        stage_search_beta: {
          metric: "stage_search_beta",
          label: "Search Beta",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        stage_search_meta: {
          metric: "stage_search_meta",
          label: "Search Meta",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        stage_search_vector: {
          metric: "stage_search_vector",
          label: "Search Vector",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
      },
    },
  }
};
