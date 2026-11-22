import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';

export const docker: ITechnologyHwType<IDefaultSubsystem> = {
  label: "Docker",
  order: 1,
  subsystems: {
    host: {
      label: "Host",
      excludedTools: {
        all: true
      },
    },
    container: {
      label: "Container",
      parent: "host",
      aliases: true,
      heatmap: [
        {
          label: "CPU",
          key: "cpu_usage",
          percent: "cpu_usage",
        },
      ],
      metrics: {
        cpu_usage: {
          ...metricTypes.cpu_percent,
          metric: "cpu_usage",
          longLabel: "CPU %",
          label: "CPU %",
        },
        cpu_cores_usage: {
          ...metricTypes.cpu_core,
          metric: "cpu_cores_usage",
          label: "CPU",
        },
        memory_used: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: "memory_used",
          label: "Mem used",
        },
        memory_available: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: "memory_available",
          label: "Mem available",
        },
        memory_free: {
          ...metricTypes.memory,
          defaultPrecision: 1,
          metric: "memory_free",
          label: "Mem free",
        },
        read_bytes: {
          ...metricTypes.throughput,
          metric: "read_bytes",
          label: "Read",
        },
        write_bytes: {
          ...metricTypes.throughput,
          metric: "write_bytes",
          label: "Write",
        },
        read_io: {
          ...metricTypes.iops,
          metric: "read_io",
          label: "Read IO",
        },
        write_io: {
          ...metricTypes.iops,
          metric: "write_io",
          label: "Write IO",
        },
        rx_bytes: {
          ...metricTypes.throughput,
          metric: "rx_bytes",
          label: "In",
        },
        tx_bytes: {
          ...metricTypes.throughput,
          metric: "tx_bytes",
          label: "Out",
        },
        size_rw: {
          ...metricTypes.capacity_volume,
          metric: "size_rw",
          label: "Size RW",
        },
        size_root_fs: {
          ...metricTypes.capacity_volume,
          metric: "size_root_fs",
          label: "Size",
        },
      },
    },
    volume: {
      label: "Volume",
      parent: "host",
      metrics: {
        size: {
          ...metricTypes.capacity_volume,
          metric: "size",
          label: "Size",
        },
      },
    },
  },
};
