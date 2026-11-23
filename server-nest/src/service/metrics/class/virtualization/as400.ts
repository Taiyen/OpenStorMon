import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { IVirtualizationSubsystem } from './common/types';

export const as400: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'OS Agent (IBM i)',
  order: 44,
  subsystems: {
    server: {
      customLinks: true,
      pingable: true,
      label: 'Server',
      metrics: {
        jobs_in_system: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'jobs_in_system',
          label: 'JOBS total',
          longLabel: 'JOBS total',
        },
        active_jobs_in_system: {
          metric: 'active_jobs_in_system',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          label: 'JOBS active',
          longLabel: 'JOBS active',
        },
        active_threads_in_system: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'active_threads_in_system',
          longLabel: 'THREADS',
          label: 'THREADS',
        },
      },
      configuration: {
        version: {
          label: 'version',
          detection: true
        },
        version_date: {
          label: 'version_date'
        },
        ip_address: {
          label: 'Address'
        },
      },
      excluded: {
        reporter: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        alerting: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max'
        ],
        customGroup: [
          'cpu_utilization_cores_max',
          'cpu_utilization_percent_max',
          'cpu_cores'
        ]
      }
    },
    shrpool: {
      label: 'Shared Pool',
      parent: `server`,
      metrics: {
        threads: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'threads',
          longLabel: 'Threads',
          label: 'Threads',
        },
        database_pages: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'database_pages',
          longLabel: 'Database Pages',
          label: 'Database Pages',
        },
        non_database_pages: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'non_database_pages',
          longLabel: 'Non Database Pages',
          label: 'Non Database Pages',
        },
        database_faults: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'database_faults',
          longLabel: 'Database Faults',
          label: 'Database Faults',
        },
        non_database_faults: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'non_database_faults',
          longLabel: 'Non Database Faults',
          label: 'Non Database Faults',
        },
        size: {
          ...metricTypes.memory,
          metric: 'size',
          defaultPrecision: 1,
          defaultPrefix: UNIT_PREFIX.giga,
          longLabel: 'Memory Used',
          label: 'Memory Used',
        },
      },
      configuration: {
        paging_option: {
          label: 'paging_option'
        },
      },
    },
    lan: {
      label: 'LAN',
      parent: `server`,
      metrics: {
        total_bytes_recv: {
          ...metricTypes.throughput,
          metric: 'total_bytes_recv',
          label: 'Read',
        },
        total_bytes_sent: {
          ...metricTypes.throughput,
          metric: 'total_bytes_sent',
          label: 'Write',
        },
        total_packets_recv: {
          ...metricTypes.packets_per_second,
          metric: 'total_packets_recv',
          label: 'Read Packets',
        },
        total_packets_sent: {
          ...metricTypes.packets_per_second,
          metric: 'total_packets_sent',
          longLabel: 'Write Packets',
          label: 'Write',
        },
        total_inbound_packets_discarded: {
          ...metricTypes.packets_per_second,
          metric: 'total_inbound_packets_discarded',
          longLabel: 'Read Discarded',
          label: 'Read',
        },
        total_outbound_packets_discarded: {
          ...metricTypes.packets_per_second,
          metric: 'total_outbound_packets_discarded',
          longLabel: 'Write Discarded',
          label: 'Write',
        },
      },
      configuration: {
        line_type: {
          label: 'line_type'
        },
        mac_addr: {
          label: 'mac_addr'
        },
        status: {
          label: 'status'
        },
      },
    },
    asp: {
      label: 'ASP',
      parent: `server`,
      metrics: {
        mem_alloc: {
          ...metricTypes.memory,
          metric: 'mem_alloc',
          longLabel: 'ASP Used',
          label: 'ASP Used',
        },
        mem_free: {
          ...metricTypes.memory,
          metric: 'mem_free',
          longLabel: 'ASP FREE',
          label: 'ASP Free',
        },
        mem_alloc_perc: {
          ...metricTypes.percent,
          metric: 'mem_alloc_perc',
          longLabel: 'ASP MEM PERC',
          label: 'ASP MEM PERC',
        },
        io_to_memory: {
          ...metricTypes.iops,
          metric: 'io_to_memory',
          label: 'Read',
        },
        io_from_memory: {
          ...metricTypes.iops,
          metric: 'io_from_memory',
          label: 'Write',
        },
        data_to_memory: {
          ...metricTypes.throughput,
          metric: 'data_to_memory',
          label: 'Read',
        },
        data_from_memory: {
          ...metricTypes.throughput,
          metric: 'data_from_memory',
          label: 'Write',
        },
        disk_busy: {
          ...metricTypes.percent,
          metric: 'disk_busy',
          longLabel: 'Disk busy',
          label: 'Disk busy',
        },
        disk_io_aggreg: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'disk_io_aggreg',
          longLabel: 'Disk IO aggregated',
          label: 'Disk IO aggregated',
        },
        svc_time: {
          ...metricTypes.latency,
          metric: 'svc_time',
          longLabel: 'Disk service',
          label: 'SVC',
        },
        wait_time: {
          ...metricTypes.latency,
          metric: 'wait_time',
          longLabel: 'Disk wait',
          label: 'Wait',
        },
        latency_time: {
          ...metricTypes.latency,
          metric: 'latency_time',
          longLabel: 'Disk latency',
          label: 'Latency Total',
        },
      },
      configuration: {
        bubble: {
          label: 'bubble'
        },
        disk_serial: {
          label: 'disk_serial'
        },
      },
    },
    job: {
      label: 'JOB',
      parent: `server`,
      excludedTools: {
        all: true
      },
      metrics: {
        percent_used: {
          ...metricTypes.percent,
          metric: 'percent_used',
          defaultPrecision: 1,
          longLabel: 'CPU aggreg',
          label: 'CPU aggreg',
          minY: undefined
        },
        diskIO_total: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: 'diskIO_total',
          longLabel: 'IO TOP',
          label: 'IO TOP',
        },
        proctime_total: {
          ...metricTypes.cpu_core,
          defaultPrecision: 1,
          metric: 'proctime_total',
          longLabel: 'CPU TOP',
          label: 'CPU TOP',
        },
      },
      configuration: {
        jobtype: {
          label: 'jobtype'
        },
        job_user: {
          label: 'job_user'
        },
        jobfunction: {
          label: 'jobfunction'
        },
        jobstatus: {
          label: 'jobstatus'
        },
        jobnumber: {
          label: 'jobnumber'
        },
        jobname: {
          label: 'jobname'
        },
      },
    },
  },
};
