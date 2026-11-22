import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from "../../Classes";
import { MetricGranularity } from "@const/metricGranularity.constants";
import { metricTypes } from "../../Definitions";

export const aws: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Amazon Web Services',
  order: 1,
  granularity: MetricGranularity.FIVE_MINUTES,
  subsystems: {
    region: {
      label: 'Region',
      customLinks: true,
      excludedTools: {
        all: true
      },
    },
    ec2: {
      label: "Elastic Compute Cloud",
      aliases: true,
      customLinks: true,
      top: {
        'CPU': ['CPUUtilization']
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['Hypervisor', 'CoreCount', 'VirtualizationType', 'LaunchTime', 'InstanceType', 'State', 'StateReason', 'Name', 'hostcfg_uuid'] },
            'Network': { keys: ['ip_address', 'Zone', 'PublicDnsName'] }
          }
        },
        graphs: [
          {
            label: 'CPU',
            partialMetrics: [
              {
                metric: 'CpuCount',
                type: 'line',
                stacked: false,
              },
              {
                metric: 'CpuCoresUtilization',
                type: 'line',
                stacked: false
              },
            ]
          },
          {
            label: 'CPU %',
            partialMetrics: [
              {
                metric: 'CPUUtilization',
                type: 'line',
                stacked: false
              },
            ]
          },
          {
            label: 'Data',
            partialMetrics: [
              {
                metric: 'DiskReadBytes',
                type: 'line',
                stacked: false
              },
              {
                metric: 'DiskWriteBytes',
                type: 'line',
                stacked: false
              },
            ]
          },
          {
            label: 'IO',
            partialMetrics: [
              {
                metric: 'DiskReadOps',
                type: 'line',
                stacked: false
              },
              {
                metric: 'DiskWriteOps',
                type: 'line',
                stacked: false
              },
            ]
          },
          {
            label: 'LAN',
            partialMetrics: [
              {
                metric: 'NetworkIn',
                type: 'line',
                stacked: false
              },
              {
                metric: 'NetworkOut',
                type: 'line',
                stacked: false
              },
            ]
          },
        ]
      },
      heatmap: [{
        label: 'CPU',
        key: 'CPUUtilization',
        percent: 'CPUUtilization'
      }],
      configuration: {
        'ip_address': {
          label: 'IP Address'
        },
        'PublicDnsName': {
          label: 'Public DNS'
        },
        'InstanceType': {
          label: 'Type',
          detection: true,
        },
        'VirtualizationType': {
          label: 'Virtualization'
        },
        'LaunchTime': {
          label: 'Launch Time',
        },
        "State": {
          label: 'State'
        },
        "VCpus": {
          label: 'vCPUs',
        },
        "MemoryBytes": {
          label: 'Memory',
          unit: UNIT.bytes,
          shortcut: SHORTCUT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        power_state: {
          label: 'Power State',
        }
      },
      metrics: {
        'CpuCount': {
          metric: 'CpuCount',
          longLabel: 'CPU Cores Available',
          label: 'Available',
          ...metricTypes.cpu_core,
        },
        'CpuCoresUtilization': {
          metric: 'CpuCoresUtilization',
          longLabel: 'CPU Cores Utilization',
          label: 'Utilization',
          ...metricTypes.cpu_core,
        },
        'CPUUtilization': {
          metric: 'CPUUtilization',
          longLabel: 'CPU %',
          label: 'CPU',
          ...metricTypes.percent,
        },
        'DiskReadBytes': {
          metric: 'DiskReadBytes',
          label: 'Data Read',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'DiskWriteBytes': {
          metric: 'DiskWriteBytes',
          label: 'Data Write',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'DiskWriteOps': {
          metric: 'DiskWriteOps',
          label: 'IO Write',
          unit: UNIT.IOPS,
          shortcut: SHORTCUT.IOPS,
        },
        'DiskReadOps': {
          metric: 'DiskReadOps',
          label: 'IO Read',
          unit: UNIT.IOPS,
          shortcut: SHORTCUT.IOPS,
        },
        'NetworkIn': {
          metric: 'NetworkIn',
          label: 'Network In',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'NetworkOut': {
          metric: 'NetworkOut',
          label: 'Network Out',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
      }
    },
    ebs: {
      label: 'Elastic Block Store',
      configuration: {
        'Zone': {
          label: 'Region'
        },
        'item_id': {
          label: 'Volume ID'
        },
        'Size': {
          label: 'Size',
          unit: UNIT.bytes,
          shortcut: SHORTCUT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        'State': {
          label: 'State'
        },
        'VolumeType': {
          label: 'Type'
        },
      },
      metrics: {
        'VolumeReadBytes': {
          ...metricTypes.throughput,
          metric: 'VolumeReadBytes',
          label: 'Data Read',
        },
        'VolumeWriteBytes': {
          ...metricTypes.throughput,
          metric: 'VolumeWriteBytes',
          label: 'Data Write',
        },
        'VolumeReadOps': {
          ...metricTypes.iops,
          metric: 'VolumeReadOps',
          label: 'IO Read',
        },
        'VolumeWriteOps': {
          ...metricTypes.iops,
          metric: 'VolumeWriteOps',
          label: 'IO Write',
        },
      }
    },
    lambda: {
      label: 'Lambda',
      configuration: {
        'region': {
          label: 'Region'
        },
        'lambda_id': {
          label: 'Lambda ID'
        },
        'handler': {
          label: 'Handler'
        },
        'runtime': {
          label: 'Runtime'
        },
        'memory': {
          label: 'Memory',
          ...metricTypes.memory
        }
      },
      metrics: {
        'Invocations': {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          metric: 'Invocations',
          label: 'Invocations',
        },
        'Errors': {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          metric: 'Errors',
          label: 'Errors',
        },
        'Throttles': {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          metric: 'Throttles',
          label: 'Throttles',
        },
        'Duration': {
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
          metric: 'Duration',
          label: 'Duration',
        },
        'ConcurrentExecutions': {
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
          metric: 'ConcurrentExecutions',
          label: 'Concurrent Executions',
        },
      }
    },
    rds: {
      label: 'Relational Database Service ',
      configuration: {
        'zone': {
          label: 'Region'
        },
        'storage': {
          label: 'Storage Size',
          unit: UNIT.bytes,
          shortcut: SHORTCUT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        'engine': {
          label: 'Engine'
        },
        'status': {
          label: 'Status'
        },
        'class': {
          label: 'Class'
        },
        'storageType': {
          label: 'Storage Type'
        },
        'name': {
          label: 'name'
        },
        'instance_id': {
          label: 'Instance ID '
        },
      },
      metrics: {
        'CPUUtilization': {
          metric: 'CPUUtilization',
          longLabel: 'CPU %',
          label: 'CPU',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        'BurstBalance': {
          metric: 'BurstBalance',
          longLabel: 'Burst Balance %',
          label: 'Burst Balance',
          unit: UNIT.percent,
          shortcut: SHORTCUT.percent,
        },
        'DatabaseConnections': {
          metric: 'DatabaseConnections',
          label: 'Connections',
          longLabel: 'Database Connections',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
        'DiskQueueDepth': {
          metric: 'DiskQueueDepth',
          label: 'Queue',
          longLabel: 'Disk Queue Depth',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
        'FreeableMemory': {
          metric: 'FreeableMemory',
          longLabel: 'Free Memory',
          label: 'Free',
          unit: UNIT.bytes,
          shortcut: SHORTCUT.bytes,
        },
        'FreeStorageSpace': {
          metric: 'FreeStorageSpace',
          longLabel: 'Free Storage',
          label: 'Free',
          unit: UNIT.bytes,
          shortcut: SHORTCUT.bytes,
        },
        'NetworkReceiveThroughput': {
          metric: 'NetworkReceiveThroughput',
          label: 'Network Read',
          longLabel: 'Read',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'NetworkTransmitThroughput': {
          metric: 'NetworkTransmitThroughput',
          label: 'Write',
          longLabel: 'Network Write',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'ReadThroughput': {
          metric: 'ReadThroughput',
          label: 'Read',
          longLabel: 'Data Read',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'WriteThroughput': {
          metric: 'WriteThroughput',
          label: 'Write',
          longLabel: 'Data Write',
          unit: UNIT.bytes_per_second,
          shortcut: SHORTCUT.bytes_per_second,
        },
        'WriteIOPS': {
          metric: 'WriteIOPS',
          label: 'Write',
          longLabel: 'IO Write',
          unit: UNIT.IOPS,
          shortcut: SHORTCUT.IOPS,
        },
        'ReadIOPS': {
          metric: 'ReadIOPS',
          label: 'Read',
          longLabel: 'IO Read',
          unit: UNIT.IOPS,
          shortcut: SHORTCUT.IOPS,
        },
        'ReadLatency': {
          metric: 'ReadLatency',
          label: 'Read',
          longLabel: 'Read Latency',
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
        },
        'WriteLatency': {
          metric: 'WriteLatency',
          label: 'Write',
          longLabel: 'Write Latency',
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
        },
      }
    },
    api: {
      label: 'API Gateway',
      configuration: {
        'region': {
          label: 'Region'
        },
        'sourceKey': {
          label: 'Source Key'
        },
        'description': {
          label: 'Description'
        },
      },
      metrics: {
        'Count': {
          metric: 'Count',
          label: 'Request',
          longLabel: 'Api Request',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
        'Latency': {
          metric: 'Latency',
          label: 'Latency',
          longLabel: 'Latency',
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
        },
        'IntegrationLatency': {
          metric: 'Integration Latency',
          label: 'Integration Latency',
          longLabel: 'Integration Latency',
          unit: UNIT.millisecond,
          shortcut: SHORTCUT.millisecond,
        },
        '5XXError': {
          metric: '5XXError',
          label: '5XX Error',
          longLabel: '5XX Error',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
        '4XXError': {
          metric: '4XXError',
          label: '4XX Error',
          longLabel: '4XX Error',
          unit: UNIT.count,
          shortcut: SHORTCUT.count,
        },
      }
    }
  }
};
