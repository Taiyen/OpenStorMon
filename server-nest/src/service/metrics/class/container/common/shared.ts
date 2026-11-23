import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import { IDefaultSubsystem, IOverviewDefinition, ITechnologyHwType } from '@metrics/Classes';
import { metricTypes } from '@metrics/Definitions';
import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';
import { MenuLink } from "@dto/menuResponse.dto";

export const defaultNodeOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      System: {
        keys: ["architecture", "kubeletVersion", "containerRuntimeVersion", "osImage"]
      },
      Network: {
        keys: ["ip_address"]
      }
    },
  },
  graphs: [
    {
      label: "CPU %",
      partialMetrics: [
        {
          metric: "cpu_usage",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
        },
      ],
    },
    {
      label: "CPU",
      partialMetrics: [
        {
          metric: "cpu",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
        },
        {
          metric: "cpu_capacity",
          type: "line",
          stacked: false,
          color: Color.palette.black,
        },
      ],
    },
    {
      label: "Memory %",
      partialMetrics: [
        {
          metric: "memory_usage",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
        },
      ],
    },
    {
      label: "Memory",
      partialMetrics: [
        {
          metric: "memory",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
        },
        {
          metric: "memory_capacity",
          type: "line",
          stacked: false,
          color: Color.palette.black,
        },
      ],
    },
    {
      label: "Containers Data",
      partialMetrics: [
        {
          metric: "container_fs_writes_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.data.throughput.write,
          order: -1,
        },
        {
          metric: "container_fs_reads_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.data.throughput.read,
          order: 1,
        },
      ],
    },
    {
      label: "Containers IO",
      partialMetrics: [
        {
          metric: "container_fs_writes",
          type: "line",
          stacked: false,
          color: Color.metric.iops.write,
          order: -1,
        },
        {
          metric: "container_fs_reads",
          type: "line",
          stacked: false,
          color: Color.metric.iops.read,
          order: 1,
        },
      ],
    },
    {
      label: "Containers Latency",
      partialMetrics: [
        {
          metric: "container_fs_write_latency",
          type: "line",
          stacked: false,
          color: Color.metric.data.latency.write,
          order: 1,
        },
        {
          metric: "container_fs_read_latency",
          type: "line",
          stacked: false,
          color: Color.metric.data.latency.read,
          order: -1,
        },
      ],
    },
    {
      label: "Containers LAN",
      partialMetrics: [
        {
          metric: "container_network_receive_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.network.throughput.read,
          order: -1,
        },
        {
          metric: "container_network_transmit_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.network.throughput.write,
          order: 1,
        },
      ],
    },
    {
      label: "Containers Size",
      partialMetrics: [
        {
          metric: "container_fs_usage_bytes",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
        },
        {
          metric: "ephemeral_storage_capacity",
          type: "line",
          stacked: false,
          color: Color.palette.black,
        },
      ],
    },
  ],
};

export const defaultPodOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      Pod: {
        keys: ["status", "nodeName", "restartPolicy", "startTime"]
      },
      Network: {
        keys: ["hostIP", "podIP"]
      }
    },
  },
  graphs: [
    {
      label: "CPU",
      partialMetrics: [
        {
          metric: "cpu",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
          order: 0,
        },
        {
          metric: "cpu_request",
          type: "line",
          stacked: false,
          color: Color.palette.gray,
          order: 1,
        },
        {
          metric: "cpu_limit",
          type: "line",
          stacked: false,
          color: Color.palette.black,
          order: 2,
        },
      ],
    },
    {
      label: "Memory",
      partialMetrics: [
        {
          metric: "memory",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
          order: 0,
        },
        {
          metric: "memory_request",
          type: "line",
          stacked: false,
          color: Color.palette.gray,
          order: 1,
        },
        {
          metric: "memory_limit",
          type: "line",
          stacked: false,
          color: Color.palette.black,
          order: 2,
        },
      ],
    },
    {
      label: "Processes",
      partialMetrics: [
        {
          metric: "container_processes",
          type: "line",
          stacked: false,
          color: Color.palette.redDark,
        },
      ],
    },
    {
      label: "Data",
      partialMetrics: [
        {
          metric: "container_fs_reads_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.data.throughput.read,
          order: 1,
        },
        {
          metric: "container_fs_writes_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.data.throughput.write,
          order: -1,
        },
      ],
    },
    {
      label: "IO",
      partialMetrics: [
        {
          metric: "container_fs_writes",
          type: "line",
          stacked: false,
          color: Color.metric.iops.write,
          order: -1,
        },
        {
          metric: "container_fs_reads",
          type: "line",
          stacked: false,
          color: Color.metric.iops.read,
          order: 1,
        },
      ],
    },
    {
      label: "LAN",
      partialMetrics: [
        {
          metric: "container_network_receive_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.network.throughput.read,
          order: -1,
        },
        {
          metric: "container_network_transmit_bytes",
          type: "line",
          stacked: false,
          color: Color.metric.network.throughput.write,
          order: 1,
        },
      ],
    }
  ],
  performanceTable: {
    label: "Containers Utilization (for selected time period on the top right)",
    subsystem: "container",
    metrics: ["cpu", "memory", "container_fs_writes", "container_fs_reads", "container_fs_writes_bytes", "container_fs_reads_bytes"],
  },
};

export const kubernetesBase: ITechnologyHwType<IDefaultSubsystem> = {
  label: "Kubernetes",
  order: 2,
  status: {
    explicit: 'cluster',
    calculated: ['node']
  },
  subsystems: {
    cluster: {
      label: "Cluster",
      excludedTools: {
        all: true,
        alerting: false,
        tags: false,
      },
      eventTables: [{
        label: 'Events',
        type: 'kube_event',
        columns: ['Reason', 'Message', 'Type', 'Involved Object']
      }],
      metrics: {
        events: {
          metric: "events",
          label: "Events",
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        }
      }
    },
    node: {
      label: "Node",
      pingable: true,
      template: {
        inheritFromSummary: true
      },
      overview: defaultNodeOverview,
      parent: "cluster",
      advisor: {
        metrics: ["cpu", "memory", "memory_usage"],
      },
      configuration: {
        osImage: {
          label: "OS Image",
        },
        architecture: {
          label: "Architecture",
        },
        kubeletVersion: {
          label: "Kubelet version",
          detection: true,
        },
        containerRuntimeVersion: {
          label: "Container Runtime Version",
          detection: true,
        },
        ip_address: {
          label: "IP Address",
        }
      },
      heatmap: [
        {
          label: "CPU",
          key: "cpu_usage",
          percent: "cpu_usage",
        },
        {
          label: "Memory",
          key: "memory_usage",
          percent: "memory_usage",
        },
      ],
      metrics: {
        cpu_usage: {
          ...metricTypes.cpu_percent,
          metric: "cpu_usage",
          longLabel: "CPU %",
          label: "CPU %",
        },
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        cpu_allocatable: {
          ...metricTypes.cpu_core,
          metric: "cpu_allocatable",
          label: "Allocatable",
          longLabel: "CPU Allocatable",
        },
        cpu_capacity: {
          ...metricTypes.cpu_core,
          metric: "cpu_capacity",
          label: "Capacity",
          longLabel: "CPU Capacity",
        },
        memory_usage: {
          ...metricTypes.percent,
          metric: "memory_usage",
          label: "Usage",
          longLabel: "Memory Usage",
        },
        memory: {
          ...metricTypes.memory,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
        memory_allocatable: {
          ...metricTypes.memory,
          metric: "memory_allocatable",
          label: "Allocatable",
          longLabel: "Memory Allocatable",
        },
        memory_capacity: {
          ...metricTypes.memory,
          metric: "memory_capacity",
          label: "Capacity",
          longLabel: "Memory Capacity",
        },
        pods: {
          metric: "pods",
          label: "Used",
          longLabel: "Pods Used",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        pods_allocatable: {
          metric: "pods_allocatable",
          label: "Allocatable",
          longLabel: "Pods Allocatable",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        pods_capacity: {
          metric: "pods_capacity",
          label: "Capacity",
          longLabel: "Pods Capacity",
          unit: UNIT.quantity,
          shortcut: SHORTCUT.quantity,
        },
        container_fs_writes: {
          ...metricTypes.iops,
          metric: "container_fs_writes",
          label: "Write",
          longLabel: "Write IO",
        },
        container_fs_reads: {
          ...metricTypes.iops,
          metric: "container_fs_reads",
          label: "Read",
          longLabel: "Read IO",
        },
        container_fs_writes_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_writes_bytes",
          label: "Write",
          longLabel: "Data Write",
        },
        container_fs_reads_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_reads_bytes",
          label: "Read",
          longLabel: "Data Read",
        },
        container_fs_write_latency: {
          ...metricTypes.latency,
          metric: "container_fs_write_latency",
          label: "Write",
          longLabel: "Write Latency",
        },
        container_fs_read_latency: {
          ...metricTypes.latency,
          metric: "container_fs_read_latency",
          label: "Read",
          longLabel: "Read Latency",
        },
        container_network_receive_bytes: {
          ...metricTypes.throughput,
          metric: "container_network_receive_bytes",
          label: "In",
        },
        container_network_transmit_bytes: {
          ...metricTypes.throughput,
          metric: "container_network_transmit_bytes",
          label: "Out",
        },
        container_fs_usage_bytes: {
          ...metricTypes.capacity_volume,
          metric: "container_fs_usage_bytes",
          label: "Used",
        },
        ephemeral_storage_capacity: {
          ...metricTypes.capacity_volume,
          metric: "ephemeral_storage_capacity",
          label: "Ephemeral Storage Capacity",
        },
        ephemeral_storage_capacity_usage: {
          ...metricTypes.capacity_volume,
          metric: "ephemeral_storage_capacity_usage",
          label: "Ephemeral Storage Capacity Usage",
        },
      },
    },
    namespace: {
      label: "Namespace",
      parent: "cluster",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
        container_fs_writes: {
          ...metricTypes.iops,
          metric: "container_fs_writes",
          label: "Write",
          longLabel: "Write IO",
        },
        container_fs_reads: {
          ...metricTypes.iops,
          metric: "container_fs_reads",
          label: "Read",
          longLabel: "Read IO",
        },
        container_fs_writes_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_writes_bytes",
          label: "Write",
          longLabel: "Data Write",
        },
        container_fs_reads_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_reads_bytes",
          label: "Read",
          longLabel: "Data Read",
        },
        container_network_receive_bytes: {
          ...metricTypes.throughput,
          metric: "container_network_receive_bytes",
          label: "In",
        },
        container_network_transmit_bytes: {
          ...metricTypes.throughput,
          metric: "container_network_transmit_bytes",
          label: "Out",
        },
      },
    },
    deployment: {
      label: "Deployment",
      parent: "namespace",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
      }
    },
    replicaset: {
      label: "ReplicaSet",
      parent: "namespace",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
      }
    },
    statefulset: {
      label: "StatefulSet",
      parent: "namespace",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
      }
    },
    daemonset: {
      label: "DaemonSet",
      parent: "namespace",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
      }
    },
    cronjob: {
      label: "Cron Job",
      parent: "namespace",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
      }
    },
    job: {
      label: "Job",
      parent: "namespace",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
      }
    },
    pod: {
      label: "Pod",
      aliases: true,
      parent: "namespace",
      template: {
        inheritFromSummary: true
      },
      overview: defaultPodOverview,
      cleanup: 60 * 60 * 6, // 6 hours
      top: {
        CPU: ["cpu"],
        Memory: ["memory"],
      },
      configuration: {
        podIP: {
          label: "Pod IP Address",
        },
        hostIP: {
          label: "Host IP Address",
        },
        restartPolicy: {
          label: "Restart Policy",
        },
        startTime: {
          label: "Start Time",
        },
        status: {
          label: "Status",
        },
        nodeName: {
          label: "Node",
        }
      },
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        cpu_request: {
          ...metricTypes.cpu_core,
          metric: "cpu_request",
          label: "Request",
          longLabel: "CPU Request",
        },
        cpu_limit: {
          ...metricTypes.cpu_core,
          metric: "cpu_limit",
          label: "Limit",
          longLabel: "CPU Limit",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
        memory_request: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory_request",
          label: "Allocatable",
          longLabel: "Memory Allocatable",
        },
        memory_limit: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory_limit",
          label: "Limit",
          longLabel: "Memory Limit",
        },
        container_processes: {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          defaultPrecision: 0,
          metric: "container_processes",
          label: "Processes",
        },
        container_fs_writes: {
          ...metricTypes.iops,
          metric: "container_fs_writes",
          label: "Write",
          longLabel: "Write IO",
        },
        container_fs_reads: {
          ...metricTypes.iops,
          metric: "container_fs_reads",
          label: "Read",
          longLabel: "Read IO",
        },
        container_fs_writes_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_writes_bytes",
          label: "Write",
          longLabel: "Data Write",
        },
        container_fs_reads_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_reads_bytes",
          label: "Read",
          longLabel: "Data Read",
        },
        container_network_receive_bytes: {
          ...metricTypes.throughput,
          metric: "container_network_receive_bytes",
          label: "In",
        },
        container_network_transmit_bytes: {
          ...metricTypes.throughput,
          metric: "container_network_transmit_bytes",
          label: "Out",
        },
      },
    },
    container: {
      label: "Container",
      aliases: true,
      cleanup: 60 * 60 * 6, // 6 hours
      parent: "pod",
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          label: "Used",
          longLabel: "CPU Used",
        },
        cpu_request: {
          ...metricTypes.cpu_core,
          metric: "cpu_request",
          label: "Request",
          longLabel: "CPU Request",
        },
        cpu_limit: {
          ...metricTypes.cpu_core,
          metric: "cpu_limit",
          label: "Limit",
          longLabel: "CPU Limit",
        },
        memory: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory",
          label: "Used",
          longLabel: "Memory Used",
        },
        memory_request: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory_request",
          label: "Allocatable",
          longLabel: "Memory Allocatable",
        },
        memory_limit: {
          ...metricTypes.memory,
          defaultPrefix: UNIT_PREFIX.mebi,
          defaultPrecision: 0,
          metric: "memory_limit",
          label: "Limit",
          longLabel: "Memory Limit",
        },
        container_fs_writes: {
          ...metricTypes.iops,
          metric: "container_fs_writes",
          label: "Write",
          longLabel: "Write IO",
        },
        container_fs_reads: {
          ...metricTypes.iops,
          metric: "container_fs_reads",
          label: "Read",
          longLabel: "Read IO",
        },
        container_fs_writes_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_writes_bytes",
          label: "Write",
          longLabel: "Data Write",
        },
        container_fs_reads_bytes: {
          ...metricTypes.throughput,
          metric: "container_fs_reads_bytes",
          label: "Read",
          longLabel: "Data Read",
        },
        container_fs_write_latency: {
          ...metricTypes.latency,
          metric: "container_fs_write_latency",
          label: "Write",
          longLabel: "Write Latency",
        },
        container_fs_read_latency: {
          ...metricTypes.latency,
          metric: "container_fs_read_latency",
          label: "Read",
          longLabel: "Read Latency",
        },
      },
    },
    storageclass: {
      label: "Storage Class",
      excludedTools: {
        all: true,
      },
      configuration: {
        provisioner: {
          label: "Provisioner",
        },
        reclaimPolicy: {
          label: "Reclaim Policy",
        },
        volumeBindingMode: {
          label: "Volume Binding Mode",
        },
        allowVolumeExpansion: {
          label: "Allow Volume Expansion",
        },
      }
    },
    persistentvolume: {
      label: "Persistent Volume",
      excludedTools: {
        all: true,
      },
      configuration: {
        capacity: {
          ...metricTypes.capacity_volume,
          label: "Capacity",
        },
        volumeMode: {
          label: "Volume Mode",
        },
        status: {
          label: "Status",
        },
        storageClassName: {
          label: "Storage Class",
        },
      }
    }
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('Kubernetes', 'kubernetes' + '/topology', 'topology'),
    topologies: {
      'kubernetes-storage': {
        label: 'Storage',
        subsystems: ['cluster', 'statefulset', 'deployment', 'replicaset', 'daemonset', 'cronjob', 'job', 'pod', 'namespace'],
      }
    },
  }
};
