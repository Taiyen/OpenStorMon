import { UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnology } from "../Classes";
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from "../Definitions";

export class Cloud {
  static label: string = "Cloud";
  static order: number = 7;
  static technology: ITechnology<IDefaultSubsystem> = {
    azure: {
      label: 'Microsoft Azure',
      order: 5,
      subsystems: {
        mgroup: {
          label: "Managment Group",
          excludedTools: {
            all: true
          },
        },
        subscription: {
          label: "Subscription",
          customLinks: true,
          excludedTools: {
            all: true
          },
        },
        rgroup: {
          label: "Resource Group",
          excludedTools: {
            all: true
          },
        },
        vm: {
          label: "Azure Virtual Machine",
          aliases: true,
          top: {
            'CPU': ['cpu_util']
          },
          heatmap: [{
            label: 'CPU',
            key: 'cpu_util',
            percent: 'cpu_util'
          }],
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['os', 'disk_size', 'instance_size', 'status'] },
                'Network': { keys: ['ip_address', 'region'] }
              }
            },
            graphs: [
              {
                label: 'CPU %',
                partialMetrics: [{
                  metric: 'cpu_util',
                  type: 'line',
                  stacked: false
                }]
              },
              {
                label: 'Data',
                partialMetrics: [
                  {
                    metric: 'read_bytes',
                    type: 'line',
                    stacked: false
                  },
                  {
                    metric: 'write_bytes',
                    type: 'line',
                    stacked: false
                  },
                ]
              },
              {
                label: 'IO',
                partialMetrics: [
                  {
                    metric: 'read_ops',
                    type: 'line',
                    stacked: false
                  },
                  {
                    metric: 'write_ops',
                    type: 'line',
                    stacked: false
                  },
                ]
              },
              {
                label: 'LAN',
                partialMetrics: [
                  {
                    metric: 'received_bytes',
                    type: 'line',
                    stacked: false
                  },
                  {
                    metric: 'sent_bytes',
                    type: 'line',
                    stacked: false
                  },
                ]
              },
              {
                label: 'Memory',
                partialMetrics: [
                  {
                    metric: 'usedMemory',
                    type: 'area',
                    stacked: true
                  },
                  {
                    metric: 'FreeMemory',
                    type: 'area',
                    stacked: true
                  },
                ]
              },
            ]
          },
          configuration: {
            'ip_address': {
              label: 'IP Address'
            },
            'location': {
              label: 'Location',
              detection: true,
            },
            'instance_size': {
              label: 'Instance size',
              detection: true,
            },
            'disk_size': {
              label: 'Disk Size [GB]',
              detection: true,
            },
            'os': {
              label: 'Operation System',
              detection: true,
            },
            "state": {
              label: "Operational Status"
            }
          },
          metrics: {
            'cpu_util': {
              metric: 'cpu_util',
              longLabel: 'CPU %',
              label: 'CPU %',
              ...metricTypes.cpu_percent
            },
            'read_bytes': {
              metric: 'read_bytes',
              label: 'Data Read',
              unit: UNIT.bytes_per_second,
              shortcut: SHORTCUT.bytes_per_second,
            },
            'write_bytes': {
              metric: 'write_bytes',
              label: 'Data Write',
              unit: UNIT.bytes_per_second,
              shortcut: SHORTCUT.bytes_per_second,
            },
            'write_ops': {
              metric: 'write_ops',
              label: 'IO Write',
              unit: UNIT.IOPS,
              shortcut: SHORTCUT.IOPS,
            },
            'read_ops': {
              metric: 'read_ops',
              label: 'IO Read',
              unit: UNIT.IOPS,
              shortcut: SHORTCUT.IOPS,
            },
            'received_bytes': {
              metric: 'received_bytes',
              label: 'Network In',
              unit: UNIT.bytes_per_second,
              shortcut: SHORTCUT.bytes_per_second,
            },
            'sent_bytes': {
              metric: 'sent_bytes',
              label: 'Network Out',
              unit: UNIT.bytes_per_second,
              shortcut: SHORTCUT.bytes_per_second,
            },
            freeMemory: {
              ...metricTypes.memory,
              metric: "freeMemory",
              label: 'Free memory',
            },
            usedMemory: {
              ...metricTypes.memory,
              metric: "usedMemory",
              label: 'Used memory',
            },
          }
        },
        account: {
          label: "Azure Storage Account",
          aliases: true,
          configuration: {
            'publicNetworkAccess': {
              label: 'Public Network Access'
            },
            'location': {
              label: 'Location',
              detection: true,
            },
            'minimumTlsVersion': {
              label: 'Minimum Tls Version'
            },
            'provisioningState': {
              label: 'Provisioning State'
            },
            'performance': {
              label: 'Performance Type',
            },
            "kind": {
              label: "Kind"
            }
          },
          metrics: {
            'used_capacity': {
              metric: 'used_capacity',
              longLabel: 'Used Capacity',
              label: 'Used Capacity',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'account_transactions': {
              metric: 'account_transactions',
              longLabel: 'Transactions',
              label: 'Transactions',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'account_ingress': {
              metric: 'account_ingress',
              label: 'Ingress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'account_egress': {
              metric: 'account_egress',
              label: 'Egress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'account_suc_server_lat': {
              metric: 'account_suc_server_lat',
              label: 'Success Server Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'account_suc_e2e_lat': {
              metric: 'account_suc_e2e_lat',
              label: 'Success E2E Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'account_availibility': {
              metric: 'account_availibility',
              label: 'Availability %',
              ...metricTypes.percent
            },
            'blob_capacity': {
              metric: 'blob_capacity',
              longLabel: 'Blob Capacity',
              label: 'Blob Capacity',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'blob_count': {
              metric: 'blob_count',
              label: 'Blob Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'blob_container_count': {
              metric: 'blob_container_count',
              label: 'Blob Container Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'blob_transactions': {
              metric: 'blob_transactions',
              longLabel: 'Transactions',
              label: 'Transactions',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'blob_ingress': {
              metric: 'blob_ingress',
              label: 'Ingress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'blob_egress': {
              metric: 'blob_egress',
              label: 'Egress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'blob_suc_server_lat': {
              metric: 'blob_suc_server_lat',
              label: 'Success Server Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'blob_suc_e2e_lat': {
              metric: 'blob_suc_e2e_lat',
              label: 'Success E2E Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'blob_availibility': {
              metric: 'blob_availibility',
              label: 'Availability %',
              ...metricTypes.percent
            },
            'file_capacity': {
              metric: 'file_capacity',
              longLabel: 'File Capacity',
              label: 'File Capacity',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'file_count': {
              metric: 'file_count',
              label: 'File Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'file_share_capacity_quota': {
              metric: 'file_share_capacity_quota',
              label: 'File Share Capacity quota',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'file_share_count': {
              metric: 'file_share_count',
              label: 'File Share Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'file_share_snapshot_count': {
              metric: 'file_share_snapshot_count',
              longLabel: 'File Share Snapshot Count',
              label: 'File Share Snapshot Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'file_share_snapshot_size': {
              metric: 'file_share_snapshot_size',
              longLabel: 'File Share Snapshot Size',
              label: 'File Share Snapshot Size',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'file_transactions': {
              metric: 'file_transactions',
              longLabel: 'Transactions',
              label: 'Transactions',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'file_ingress': {
              metric: 'file_ingress',
              label: 'Ingress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'file_egress': {
              metric: 'file_egress',
              label: 'Egress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'file_suc_server_lat': {
              metric: 'file_suc_server_lat',
              label: 'Success Server Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'file_suc_e2e_lat': {
              metric: 'file_suc_e2e_lat',
              label: 'Success E2E Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'file_availibility': {
              metric: 'file_availibility',
              label: 'Availability %',
              ...metricTypes.percent
            },
            'queue_capacity': {
              metric: 'queue_capacity',
              longLabel: 'Queue Capacity',
              label: 'Queue Capacity',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'queue_count': {
              metric: 'queue_count',
              label: 'Queue Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'queue_message_count': {
              metric: 'queue_message_count',
              label: 'Queue Message Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'queue_transactions': {
              metric: 'queue_transactions',
              longLabel: 'Transactions',
              label: 'Transactions',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'queue_ingress': {
              metric: 'queue_ingress',
              label: 'Ingress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'queue_egress': {
              metric: 'queue_egress',
              label: 'Egress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'queue_suc_server_lat': {
              metric: 'queue_suc_server_lat',
              label: 'Success Server Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'queue_suc_e2e_lat': {
              metric: 'queue_suc_e2e_lat',
              label: 'Success E2E Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'queue_availibility': {
              metric: 'queue_availibility',
              label: 'Availability %',
              ...metricTypes.percent
            },
            'table_capacity': {
              metric: 'table_capacity',
              longLabel: 'Table Capacity',
              label: 'Table Capacity',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'table_count': {
              metric: 'table_count',
              label: 'Table Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'table_entity_count': {
              metric: 'table_entity_count',
              label: 'Table Entity Count',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'table_transactions': {
              metric: 'table_transactions',
              longLabel: 'Transactions',
              label: 'Transactions',
              unit: UNIT.count,
              shortcut: SHORTCUT.count,
            },
            'table_ingress': {
              metric: 'table_ingress',
              label: 'Ingress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'table_egress': {
              metric: 'table_egress',
              label: 'Egress',
              unit: UNIT.bytes,
              shortcut: SHORTCUT.bytes,
            },
            'table_suc_server_lat': {
              metric: 'table_suc_server_lat',
              label: 'Success Server Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'table_suc_e2e_lat': {
              metric: 'table_suc_e2e_lat',
              label: 'Success E2E Latency',
              unit: UNIT.millisecond,
              shortcut: SHORTCUT.millisecond,
            },
            'table_availibility': {
              metric: 'table_availibility',
              label: 'Availability %',
              ...metricTypes.percent
            },
          }
        },
      }
    },
    aws: {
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
    },
    gcloud: {
      label: 'Google Cloud',
      order: 3,
      subsystems: {
        project: {
          label: "Project",
          customLinks: true,
          excludedTools: {
            all: true
          },
        },
        region: {
          label: "Region",
          customLinks: true,
          excludedTools: {
            all: true
          },
        },
        compute: {
          label: "Cloud Compute",
          aliases: true,
          customLinks: true,
          top: {
            'CPU': ["cpu_util"],
            'IO': ["read_ops", "write_ops"],
            'Data': ["read_bytes", "write_bytes"],
            'Net': ["received_bytes", "sent_bytes"]
          },
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['cpuPlatform', 'diskSize', 'size', 'status', 'region'] },
                'Network': { keys: ['ip_address'] }
              }
            },
            graphs: [
              {
                label: 'CPU %',
                partialMetrics: [{
                  metric: 'cpu_util',
                  type: 'line',
                  stacked: false
                }]
              },
              {
                label: 'Data',
                partialMetrics: [
                  {
                    metric: 'read_bytes',
                    type: 'line',
                    stacked: false
                  },
                  {
                    metric: 'write_bytes',
                    type: 'line',
                    stacked: false
                  },
                ]
              },
              {
                label: 'IO',
                partialMetrics: [
                  {
                    metric: 'read_ops',
                    type: 'line',
                    stacked: false
                  },
                  {
                    metric: 'write_ops',
                    type: 'line',
                    stacked: false
                  },
                ]
              },
              {
                label: 'LAN',
                partialMetrics: [
                  {
                    metric: 'received_bytes',
                    type: 'line',
                    stacked: false
                  },
                  {
                    metric: 'sent_bytes',
                    type: 'line',
                    stacked: false
                  },
                ]
              },
            ]
          },
          heatmap: [{
            label: "CPU",
            key: "cpu_util",
            percent: "cpu_util"
          }],
          configuration: {
            name: {
              label: "Compute label"
            },
            status: {
              label: "State"
            },
            cpuPlatform: {
              label: "CPU Platform"
            },
            ip_address: {
              label: "IP Address"
            },
            size: {
              label: "Instance Size",
              detection: true,
            },
            diskSize: {
              label: "Disk Size [GB]",
              detection: true,
            },
            creationTimestamp: {
              label: "Created",
              unit: UNIT.timestamp
            },
            real_id: {
              label: "Instance ID"
            }
          },
          metrics: {
            cpu_util: {
              ...metricTypes.cpu_percent,
              metric: "cpu_util",
              longLabel: 'CPU %',
              label: 'CPU %',
            },
            read_bytes: {
              ...metricTypes.throughput,
              metric: "read_bytes",
              label: 'Data Read',
            },
            write_bytes: {
              ...metricTypes.throughput,
              metric: "write_bytes",
              label: 'Data Write',
            },
            read_ops: {
              ...metricTypes.iops,
              metric: "read_ops",
              label: 'IO Read',
            },
            write_ops: {
              ...metricTypes.iops,
              metric: "write_ops",
              label: 'IO Write',
            },
            received_bytes: {
              ...metricTypes.throughput,
              metric: "received_bytes",
              label: 'In',
            },
            sent_bytes: {
              ...metricTypes.throughput,
              metric: "sent_bytes",
              label: 'Out',
            }
          }
        },
        database: {
          label: "Cloud Database",
          top: {
            'CPU': ["cpu_util"],
            'Memory': ["mem_used"],
            'IO': ["read_ops", "write_ops"],
            'Net': ["received_bytes", "sent_bytes"]
          },
          heatmap: [{
            label: "CPU",
            key: "cpu_util",
            percent: "cpu_util"
          }],
          configuration: {
            name: {
              label: "Compute label"
            },
            region: {
              label: "Region"
            },
            status: {
              label: "State"
            },
            ip_address: {
              label: "IP Address"
            },
            databaseVersion: {
              label: "Database Version"
            },
            size: {
              label: "Instance Size"
            },
            dataDiskType: {
              label: "Disk Type"
            },
            dataDiskSizeGb: {
              label: "Disk Size [GB]"
            }
          },
          metrics: {
            cpu_util: {
              ...metricTypes.cpu_percent,
              metric: "cpu_util",
              label: 'CPU %',
            },
            disk_used: {
              ...metricTypes.memory,
              metric: "disk_used",
              label: 'Disk Utilization',
            },
            disk_quota: {
              ...metricTypes.memory,
              metric: "disk_quota",
              label: 'Capacity',
            },
            read_ops: {
              ...metricTypes.iops,
              metric: "read_ops",
              label: 'IO Read',
            },
            write_ops: {
              ...metricTypes.iops,
              metric: "write_ops",
              label: 'IO Write',
            },
            mem_total: {
              ...metricTypes.memory,
              metric: "mem_total",
              label: 'Total memory',
            },
            mem_used: {
              ...metricTypes.memory,
              metric: "mem_used",
              label: 'Used memory',
            },
            connections: {
              metric: "connections",
              label: 'Connections',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            received_bytes: {
              ...metricTypes.throughput,
              metric: "received_bytes",
              label: 'In',
            },
            sent_bytes: {
              ...metricTypes.throughput,
              metric: "sent_bytes",
              label: 'Out',
            },
            innodb_read: {
              ...metricTypes.throughput,
              metric: "innodb_read",
              label: 'InnoDB read',
            },
            innodb_write: {
              ...metricTypes.throughput,
              metric: "innodb_write",
              label: 'InnoDB write',
            },
            queries: {
              metric: "queries",
              label: 'Queries',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            questions: {
              metric: "questions",
              label: 'Questions',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            innodb_buffer_total: {
              metric: "innodb_buffer_total",
              label: 'InnoDB buffer total',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            innodb_buffer_free: {
              metric: "innodb_buffer_free",
              label: 'InnoDB buffer free',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            innodb_data_fsyncs: {
              metric: "innodb_data_fsyncs",
              label: 'InnoDB data fsyncs',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            innodb_os_fsyncs: {
              metric: "innodb_os_fsyncs",
              label: 'InnoDB OS fsyncs',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
            transaction_count: {
              metric: "transaction_count",
              label: 'Transactions',
              unit: UNIT.quantity,
              shortcut: SHORTCUT.quantity,
            },
          }
        }
      }
    },
    ibmcloud: {
      label: "IBM Cloud",
      order: 4,
      subsystems: {
        account: {
          label: "Account"
        },
        workspace: {
          label: "Power Workspace",
          customLinks: true,
          configuration: {
            created_at: {
              label: "Created At"
            },
            region: {
              label: "Region"
            },
            region_type: {
              label: "Region Type"
            },
            status: {
              label: "Workspace Status"
            },
            type: {
              label: "Workspace Type"
            },
          }
        },
        powerimage: {
          label: "Power Image",
          configuration: {
            architecture: {
              label: "Architecture"
            },
            container_format: {
              label: "Container Format"
            },
            disk_format: {
              label: "Disk Format"
            },
            endianness: {
              label: "Endianness"
            },
            hypervisor_type: {
              label: "Hypervisor Type"
            },
            image_type: {
              label: "Image Type"
            },
            os: {
              label: "Operating System"
            },
            state: {
              label: "Image State"
            },
            created_at: {
              label: "Created At"
            },
          }
        },
        vpc: {
          label: "Virtual Private Cloud",
          customLinks: true,
          configuration: {
            bandwith: {
              label: "Bandwith"
            },
            confidential: {
              label: "Confidential"
            },
            created_at: {
              label: "Created At"
            },
            secure_boot: {
              label: "Secure Boot"
            },
            image_id: {
              label: "image_id"
            },
            lifecycle_reasons: {
              label: "Lifecycle Reasons"
            },
            lifecycle_state: {
              label: "Lifecycle Status"
            },
            memory: {
              ...metricTypes.memory,
              label: "Memory"
            },
            profile_name: {
              label: "Profile Name"
            },
            startable: {
              label: "Startable"
            },
            status: {
              label: "Status"
            },
            status_reason: {
              label: "Status Reason"
            },
            network_bandwith: {
              label: "Network Bandwith"
            },
            volume_bandwith: {
              label: "Volume Bandwith"
            },
            vcpu_arch: {
              label: "CPU Architecture"
            },
            vcpus: {
              ...metricTypes.cpu_core,
              label: "Virtual Cores"
            },
            vcpu_manufacturer: {
              label: "CPU Manufacturer"
            },
          }
        },
        vpcimage: {
          label: "VPC Image",
          configuration: {
            minimum_provisioned_size: {
              label: "Minimum Provisioned Size"
            },
            os_name: {
              label: "OS Name"
            },
            os_arch: {
              label: "OS Architecture"
            },
            os_display_name: {
              label: "OS Display Name"
            },
            os_family: {
              label: "OS Family"
            },
            os_vendor: {
              label: "Os Vendor"
            },
            os_version: {
              label: "OS Version"
            },
            status: {
              label: "OS Status"
            },
          }
        },
        powervm: {
          label: "Power Cloud VM",
          customLinks: true,
          top: {
            'CPU': ['cpu_util'],
            'Memory': ['mem_used'],
            //'IO': ['read_iops', 'write_iops'],
            //'Data': ['read_data', 'write_data'],
            'LAN': ['send_bytes', 'received_bytes']
          },
          heatmap: [{
            label: 'CPU',
            key: 'cpu_util',
            percent: 'cpu_util'
          },
          {
            label: 'Memory',
            key: 'mem_util',
            total: 'mem_total',
            used: 'mem_used'
          }],
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['status', 'os', 'os_type', 'proccessors', 'memory', 'disk_size'] },
              }
            },
            graphs: []
          },
          configuration: {
            status: {
              label: "Status"
            },
            virtual_cores_assigned: {
              ...metricTypes.cpu_core,
              label: "Allocated Virtual Cores",
              type: "number"
            },
            virtual_cores_max: {
              ...metricTypes.cpu_core,
              label: "Max Virtual Cores",
              type: "number"
            },
            virtual_cores_min: {
              ...metricTypes.cpu_core,
              label: "Min Virtual Cores",
              type: "number"
            },
            proccessors: {
              ...metricTypes.cpu_core,
              label: "Running Processors",
              type: "number"
            },
            max_proc: {
              ...metricTypes.cpu_core,
              label: "Max Processors",
              type: "number"
            },
            min_proc: {
              ...metricTypes.cpu_core,
              label: "Min Processors",
              type: "number"
            },
            proc_type: {
              label: "Processor Type"
            },
            memory: {
              ...metricTypes.memory,
              label: "Current Memory",
              type: "number"
            },
            min_mem: {
              ...metricTypes.memory,
              label: "Min Memory",
              type: "number"
            },
            max_mem: {
              ...metricTypes.memory,
              label: "Max Memory",
              type: "number"
            },
            os: {
              label: "Operating System"
            },
            os_type: {
              label: "OS Type"
            },
            storage_pool: {
              label: "Storage Pool"
            },
            storage_pool_affinity: {
              label: "Storage Pool Affinity"
            },
            storage_type: {
              label: "Storage Type"
            },
            sys_type: {
              label: "System type"
            },
            disk_size: {
              label: "Disk Size"
            },
            host_id: {
              label: "Host ID"
            },
            created_at: {
              label: "Created At"
            },
            image_id: {
              label: "Image ID"
            },
            migratable: {
              label: "Migratable"
            },
            networks: {
              label: "Networks"
            },
          }
        }
      }
    },
    skytap: {
      label: "Skytap",
      order: 6,
      subsystems: {
        environment: {
          label: "Environment",
          configuration: {
            description: {
              label: "Description"
            },
            runstate: {
              label: "Run State"
            },
            rate_limited: {
              label: "Rate Limited"
            },
            last_run: {
              label: "Last Run"
            },
            suspend_on_idle: {
              label: "Suspend on Idle"
            },
            suspend_at_time: {
              label: "Suspend at Time"
            },
            vm_count: {
              label: "VM Count"
            },
            licensed_vm_count: {
              label: "Licensed VM Count"
            },
            storage: {
              label: "Storage"
            },
            network_count: {
              label: "Network Count"
            },
            multi_attach_storage_groups_count: {
              label: "Multi-Attach Storage Groups Count"
            },
            multi_attach_storage: {
              label: "Multi-Attach Storage"
            },
            created_at: {
              label: "Created At"
            },
            region: {
              label: "Region"
            },
            region_backend: {
              label: "Region Backend"
            },
            svms: {
              label: "SVMs"
            },
            can_save_as_template: {
              label: "Can Save as Template"
            },
            can_copy: {
              label: "Can Copy"
            },
            can_delete: {
              label: "Can Delete"
            },
            can_change_state: {
              label: "Can Change State"
            },
            can_share: {
              label: "Can Share"
            },
            can_edit: {
              label: "Can Edit"
            },
            label_count: {
              label: "Label Count"
            },
            label_category_count: {
              label: "Label Category Count"
            },
            can_tag: {
              label: "Can Tag"
            },
            can_change_owner: {
              label: "Can Change Owner"
            },
            tag_list: {
              label: "Tag List"
            },
            container_hosts_count: {
              label: "Container Hosts Count"
            },
            svms_by_architecture: {
              label: "SVMs by Architecture"
            },
            all_vms_support_suspend: {
              label: "All VMs Support Suspend"
            },
            shutdown_on_idle: {
              label: "Shutdown on Idle"
            },
            shutdown_at_time: {
              label: "Shutdown at Time"
            },
            environment_locked: {
              label: "Environment Locked"
            },
            can_lock: {
              label: "Can Lock"
            },
            environment_lock: {
              label: "Environment Lock"
            }
          }
        },
        vm: {
          label: "Virtual Machine",
          heatmap: [{
            label: "CPU",
            key: "cpu_util",
            percent: "cpu_util"
          }, {
            label: "Memory",
            key: "mem_util",
            total: "mem_total",
            used: "mem_used"
          }],
          overview: {
            sections: {
              configuration: {
                'System': { keys: ['guestOs', 'guestOS_version', 'cpus', 'memory'] },
                'Network': { keys: ['ip_address'] }
              }
            },
            graphs: []
          },
          configuration: {
            runstate: {
              label: "Run State"
            },
            rate_limited: {
              label: "Rate Limited"
            },
            policy_cpus_max: {
              label: "Policy CPUs Max"
            },
            policy_cpus_min: {
              label: "Policy CPUs Min"
            },
            policy_memory_max: {
              label: "Policy Memory Max",
              ...metricTypes.memory
            },
            policy_memory_min: {
              label: "Policy Memory Min",
              ...metricTypes.memory
            },
            policy_entitled_capacity_max: {
              label: "Policy Entitled Capacity Max"
            },
            policy_entitled_capacity_min: {
              label: "Policy Entitled Capacity Min"
            },
            cpus: {
              label: "CPUs"
            },
            settings_cpus_current: {
              label: "Current CPU Settings"
            },
            settings_memory_current: {
              label: "Current Memory Settings",
              ...metricTypes.memory
            },
            settings_memory_max: {
              label: "Max Memory Settings",
              ...metricTypes.memory
            },
            settings_memory_min: {
              label: "Min Memory Settings",
              ...metricTypes.memory
            },
            live_hardware_updates_enabled: {
              label: "Live Hardware Updates Enabled"
            },
            entitled_capacity_current: {
              label: "Current Entitled Capacity Settings"
            },
            entitled_capacity_max: {
              label: "Max Entitled Capacity Settings"
            },
            entitled_capacity_min: {
              label: "Min Entitled Capacity Settings"
            },
            supports_multicore: {
              label: "Supports Multicore"
            },
            cpus_per_socket: {
              label: "CPUs per Socket"
            },
            memory: {
              label: "Memory",
              ...metricTypes.memory
            },
            min_memory: {
              label: "Min Memory",
              ...metricTypes.memory
            },
            max_memory: {
              label: "Max Memory",
              ...metricTypes.memory
            },
            svms: {
              label: "SVMs"
            },
            guestOS: {
              label: "Guest OS"
            },
            max_cpus: {
              label: "Max CPUs"
            },
            vnc_keymap: {
              label: "VNC Keymap"
            },
            uuid: {
              label: "UUID"
            },
            disks: {
              label: "Disks"
            },
            disk_mapping_ids: {
              label: "Disk Mapping IDs"
            },
            disk_attachments: {
              label: "Disk Attachments"
            },
            storage: {
              label: "Storage"
            },
            upgradable: {
              label: "Upgradable"
            },
            time_sync_enabled: {
              label: "Time Sync Enabled"
            },
            rtc_start_time: {
              label: "RTC Start Time"
            },
            copy_paste_enabled: {
              label: "Copy Paste Enabled"
            },
            nested_virtualization: {
              label: "Nested Virtualization"
            },
            architecture: {
              label: "Architecture"
            },
            boot_option: {
              label: "Boot Option"
            },
            entitled_capacity: {
              label: "Entitled Capacity"
            },
            min_entitled_capacity: {
              label: "Min Entitled Capacity"
            },
            max_entitled_capacity: {
              label: "Max Entitled Capacity"
            },
            guestOS_version: {
              label: "Guest OS Version"
            },
            power_cpu_sharing_mode: {
              label: "Power CPU Sharing Mode"
            },
            pinning_type: {
              label: "Pinning Type"
            },
            power_machine_type: {
              label: "Power Machine Type"
            },
            power_model_number: {
              label: "Power Model Number"
            },
            power_serial_number: {
              label: "Power Serial Number"
            },
            asset_id: {
              label: "Asset ID"
            },
            hardware_version: {
              label: "Hardware Version"
            },
            max_hardware_version: {
              label: "Max Hardware Version"
            },
            interfaces: {
              label: "Interfaces"
            },
            license_types: {
              label: "License Types"
            },
            desktop_resizable: {
              label: "Desktop Resizable"
            },
            local_mouse_cursor: {
              label: "Local Mouse Cursor"
            },
            maintenance_lock_engaged: {
              label: "Maintenance Lock Engaged"
            },
            region_backend: {
              label: "Region Backend"
            },
            created_at: {
              label: "Created At"
            },
            supports_suspend: {
              label: "Supports Suspend"
            },
            can_change_object_state: {
              label: "Can Change Object State"
            },
            containers: {
              label: "Containers"
            },
            environment_locked: {
              label: "Environment Locked"
            },
            ip_address: {
              label: "IP Address"
            },
          }
        },
      }
    }
  }
}
