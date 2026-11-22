import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { Color } from '@const/color.constants';
import { MenuLink } from "@dto/menuResponse.dto";
import { kubernetesBase } from './common/shared';

export const openshift: ITechnologyHwType<IDefaultSubsystem> = {
  label: "Red Hat OpenShift",
  order: 3,
  subsystems: {
    cluster: {
      ...kubernetesBase.subsystems.cluster,
      eventTables: [{
        ...kubernetesBase.subsystems.cluster.eventTables?.[0],
        type: 'ocp_event',
      }]
    },
    node: kubernetesBase.subsystems.node,
    project: {
      ...kubernetesBase.subsystems.namespace,
      label: "Project",
    },
    pod: {
      ...kubernetesBase.subsystems.pod,
      parent: "project",
    },
    container: kubernetesBase.subsystems.container,
    deployment: {
      ...kubernetesBase.subsystems.deployment,
      parent: "project",
    },
    replicaset: {
      ...kubernetesBase.subsystems.replicaset,
      parent: "project",
    },
    statefulset: {
      ...kubernetesBase.subsystems.statefulset,
      parent: "project",
    },
    daemonset: {
      ...kubernetesBase.subsystems.daemonset,
      parent: "project",
    },
    cronjob: {
      ...kubernetesBase.subsystems.cronjob,
      parent: "project",
    },
    job: {
      ...kubernetesBase.subsystems.job,
      parent: "project",
    },
    vm: {
      label: "VM",
      aliases: true,
      parent: "node",
      top: {
        CPU: ["cpu_utilization_cores", "cpu_utilization_percent"],
        Memory: ["memory_usage", "memory_used"],
        Data: ["read", "write"],
        IO: ["read_io", "write_io"],
        Latency: ["read_latency", "write_latency"],
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            System: { keys: ["status", "machine", "architecture", "os", "cpu", "memory"] },
          },
        },
        graphs: [
          {
            label: "CPU %",
            partialMetrics: [
              {
                metric: "cpu_utilization_percent",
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
                metric: "cpu_utilization_cores",
                type: "line",
                stacked: false,
                color: Color.palette.redDark,
              },
              {
                metric: "cpu",
                type: "line",
                stacked: false,
                color: Color.palette.black,
              },
            ],
          },
          {
            label: "Memory",
            partialMetrics: [
              {
                metric: "memory_used",
                type: "area",
                stacked: true,
                color: Color.palette.red,
                order: 0
              },
              {
                metric: "memory_free",
                type: "area",
                stacked: true,
                color: Color.palette.green,
                order: 1
              },
              {
                metric: "memory_total",
                type: "line",
                stacked: false,
                color: Color.palette.black,
                order: 2
              },
            ],
          },
          {
            label: "Data",
            partialMetrics: [
              {
                metric: "read",
                type: "line",
                stacked: false,
                color: Color.metric.data.throughput.read,
                order: 1
              },
              {
                metric: "write",
                type: "line",
                stacked: false,
                color: Color.metric.data.throughput.write,
                order: -1
              },
            ],
          },
          {
            label: "IO",
            partialMetrics: [
              {
                metric: "read_io",
                type: "line",
                stacked: false,
                color: Color.metric.iops.read,
                order: 1
              },
              {
                metric: "write_io",
                type: "line",
                stacked: false,
                color: Color.metric.iops.write,
                order: -1
              },
            ],
          },
          {
            label: "Latency",
            partialMetrics: [
              {
                metric: "read_latency",
                type: "line",
                stacked: false,
                color: Color.metric.data.latency.read,
                order: 1
              },
              {
                metric: "write_latency",
                type: "line",
                stacked: false,
                color: Color.metric.data.latency.write,
                order: -1
              },
            ],
          },
        ]
      },
      heatmap: [
        {
          label: "CPU",
          key: "cpu_utilization_percent",
          percent: "cpu_utilization_percent",
        },
        {
          label: "Memory",
          key: "memory_usage",
          percent: "memory_usage",
        },
      ],
      metrics: {
        cpu: {
          ...metricTypes.cpu_core,
          metric: "cpu",
          longLabel: "CPU Configured",
          label: "Configured",
        },
        cpu_utilization_cores: {
          ...metricTypes.cpu_core,
          metric: "cpu_utilization_cores",
          longLabel: "CPU",
          label: "CPU",
        },
        cpu_utilization_percent: {
          ...metricTypes.cpu_percent,
          metric: "cpu_utilization_percent",
          label: "CPU %",
          longLabel: "CPU %",
        },
        memory_total: {
          ...metricTypes.memory,
          metric: "memory_total",
          longLabel: "Memory Total",
          label: "Total",
        },
        memory_used: {
          ...metricTypes.memory,
          metric: "memory_used",
          longLabel: "Memory Used",
          label: "Used",
        },
        memory_free: {
          ...metricTypes.memory,
          metric: "memory_free",
          longLabel: "Memory Free",
          label: "Free",
        },
        memory_usage: {
          ...metricTypes.percent,
          metric: "memory_usage",
          label: "Memory %",
          longLabel: "Memory %",
        },
        read: {
          ...metricTypes.throughput,
          metric: "read",
          label: "Data Read",
        },
        write: {
          ...metricTypes.throughput,
          metric: "write",
          label: "Data Write",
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
        read_latency: {
          ...metricTypes.latency,
          metric: "read_latency",
          label: "Read Latency",
        },
        write_latency: {
          ...metricTypes.latency,
          metric: "write_latency",
          label: "Write Latency",
        },
        network_receive_bytes: {
          ...metricTypes.throughput,
          metric: "network_receive_bytes",
          label: "Network In",
        },
        network_transmit_bytes: {
          ...metricTypes.throughput,
          metric: "network_transmit_bytes",
          label: "Network Out",
        },
      },
      configuration: {
        namespace: {
          label: "Namespace",
        },
        cluster: {
          label: "Cluster",
        },
        architecture: {
          label: "Architecture",
        },
        os: {
          label: "OS",
        },
        machine: {
          label: "Machine",
        },
        status: {
          label: "Status",
        },
        memory: {
          ...metricTypes.memory,
          label: "Memory",
        },
        cpu: {
          ...metricTypes.cpu_core,
          label: "CPU",
        },
      },
    },
    storageclass: kubernetesBase.subsystems.storageclass,
    persistentvolume: kubernetesBase.subsystems.persistentvolume,
  },
  topology: {
    isRootLevel: true,
    menuItem: new MenuLink('Openshift', 'openshift' + '/topology', 'topology'),
    topologies: {
      'kubernetes-storage': {
        label: 'Storage',
        subsystems: ['cluster', 'statefulset', 'deployment', 'replicaset', 'daemonset', 'cronjob', 'job', 'pod', 'project']
      }
    },
  }
};
