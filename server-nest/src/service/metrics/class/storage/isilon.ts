import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { storageDataTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const isilon: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Isilon',
  heatmap: false,
  pages: [
    StoragePages.totals,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        cluster_name: storageConfigurations.cluster_name,
        apiVersion: storageConfigurations.apiVersion,
        cluster_guid: storageConfigurations.cluster_guid,
        version: storageConfigurations.version,
        ip_address: storageConfigurations.ip_address
      },
      metrics: {
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['cluster_name', 'apiVersion', 'cluster_guid', 'version', '<vendor>'] },
            'Network': { keys: ['ip_address'] }
          },
          healthStatus: true,
          capacity: true,
          environment: ['node', 'pool']
        },
        simpleGraphs: [
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' }
        ]
      },
      template: storageDataTemplate
    },
    cpu: {
      label: 'CPU',
      totals: {
        cpu: {
          label: 'Total',
          tabs: {
            total: storageTabs.totals.cpu.sum_sys,
            busy: {
              ...storageTabs.totals.busy.sum_busy,
              label: 'Busy Total',
            },
            busy_aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Busy Aggregated',
            },
            sys: storageTabs.totals.cpu.sys,
            user: storageTabs.totals.cpu.user,
            idle: storageTabs.totals.cpu.idle,
          },
        },
      },
      single: {
        cpu: storageTabs.single.cpu.sum_sys,
        cpu_busy: storageTabs.single.cpu.cpu_busy,
        cpu_system: storageTabs.single.cpu.cpu_system,
        cpu_user: storageTabs.single.cpu.cpu_user,
        cpu_idle: storageTabs.single.cpu.cpu_idle,
      },
    },
    node: {
      label: 'Node',
      totals: {
        data: storagePages.totals.data,
        nfs: {
          label: 'Protocol',
          tabs: {
            nfs: storageTabs.totals.protocol.nfs,
            nfs4: storageTabs.totals.protocol.nfs4,
            smb1: storageTabs.totals.protocol.smb1,
            smb2: storageTabs.totals.protocol.smb2,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              label: 'Total',
            },
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        nfs: storageTabs.single.protocol.nfs,
        nfs4: storageTabs.single.protocol.nfs4,
        smb1: storageTabs.single.protocol.smb1,
        smb2: storageTabs.single.protocol.smb2,
        capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,

      },
      configuration: {
        model: storageConfigurations.model,
        product: storageConfigurations.product,
        configuration: storageConfigurations.configuration,
        serial: storageConfigurations.serial
      },
    },
    pool: {
      label: 'Pool',
      totals: {
        data: storagePages.totals.data,
        nfs: {
          label: 'Protocol',
          tabs: {
            nfs: storageTabs.totals.protocol.nfs,
            nfs4: storageTabs.totals.protocol.nfs4,
            smb1: storageTabs.totals.protocol.smb1,
            smb2: storageTabs.totals.protocol.smb2,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_isilon,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
          },
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        nfs: storageTabs.single.protocol.nfs,
        nfs4: storageTabs.single.protocol.nfs4,
        smb1: storageTabs.single.protocol.smb1,
        smb2: storageTabs.single.protocol.smb2,
        capacity: storageTabs.single.capacity.sum_capacity_isilon,
        used: storageTabs.single.capacity.used_isilon,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
    },
    drive: {
      label: 'Drive',
      totals: {
        data: storagePages.totals.data,
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total
          },
        },
        busy: {
          label: 'Busy',
          tabs: {
            total: storageTabs.totals.busy.sum_busy,
            aggregated: {
              ...storageTabs.totals.busy.total,
              label: 'Aggregated',
            },
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.used
          }
        }
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t: storageTabs.single.resp_t.resp_t,
        cpu_busy: storageTabs.single.cpu.cpu_busy,
        capacity_used: storageTabs.single.capacity.capacity_used
      },
    },
    port: {
      label: 'Port',
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write
      },
    },
    quota: {
      label: 'Quota',
      excluded: {
        global_table: ['hard_quota', 'soft_quota', 'advisory_quota'],
      },
      configuration: {
        hard_quota: {
          label: 'Hard Quota',
          detection: true,
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 2,
        },
        soft_quota: {
          label: 'Soft Quota',
          detection: true,
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 2,
        },
        advisory_quota: {
          label: 'Advisory Quota',
          detection: true,
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
          decimal: 2,
        },
      },
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            logical_capacity_used: storageTabs.totals.capacity.logical_capacity_used,
            physical_capacity_used: storageTabs.totals.capacity.physical_capacity_used,
            effective_ratio: storageTabs.totals.capacity.effective_ratio,
            data_reduction_ratio: storageTabs.totals.capacity.data_reduction_ratio
          }
        }
      },
      single: {
        capacity: storageTabs.single.capacity.capacity_quota,
        hard_used_percent: storageTabs.single.capacity.hard_used_percent_quota,
        soft_used_percent: storageTabs.single.capacity.soft_used_percent_quota,
        advisory_used_percent: storageTabs.single.capacity.advisory_used_percent_quota,
        effective: storageTabs.single.capacity.effective_ratio,
        data_reduction: storageTabs.single.capacity.data_reduction_ratio,
      },
    },
  },
};
