import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";

export const gcloud: ITechnologyHwType<IDefaultSubsystem> = {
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
      template: {
        inheritFromSummary: true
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
        },
        power_state: {
          label: 'Power State',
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
};
