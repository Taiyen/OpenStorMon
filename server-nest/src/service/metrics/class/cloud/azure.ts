import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";

export const azure: ITechnologyHwType<IDefaultSubsystem> = {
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
      template: {
        inheritFromSummary: true
      },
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
};
