import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageDefaultConfiguration, storageConfigurations, storageDefaultPoolConfiguration, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { capacityOnlyTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const ibmcoss: ITechnologyHwType<IStorageSubsystem> = {
  heatmap: false,
  pages: [
    StoragePages.totals,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus
  ],
  label: 'IBM Cloud Object Storage System',
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      configuration: {
        ...storageDefaultConfiguration,
        hostname: storageConfigurations.hostname,
        ip_address: storageConfigurations.ip_address,
        node: storageConfigurations.node,
      },
      metrics: {
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_free: storageMetrics.capacity_free,
        capacity_used_percent: storageMetrics.capacity_used_percent,
      },
      template: capacityOnlyTemplate
    },
    pool: {
      label: "Pool",
      configuration: {
        ...storageDefaultPoolConfiguration,
      },
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
            },
            used: {
              ...storageTabs.totals.capacity.used,
            },
            used_percent: storageTabs.totals.capacity.used_percent,
            slices: {
              label: 'Slices',
              metrics: [
                {
                  ...storageMetrics.slices,
                  type: CHART_TYPE.area,
                  stacked: true,
                  order: 0,
                },
              ],
            },
          },
        },
        network: {
          label: 'Network',
          tabs: {
            total: {
              label: 'Total',
              metrics: [
                {
                  ...storageMetrics.network_rx,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 0,
                },
                {
                  ...storageMetrics.network_tx,
                  type: CHART_TYPE.line,
                  aggregate: METRIC_AGGREGATE.sum,
                  stacked: false,
                  order: 1,
                },
              ],
            },
            network_rate: storageTabs.totals.network.network_rate,
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_queue: storageTabs.totals.rebuild.rebuild_queue,
            rebuild_writes_total: storageTabs.totals.rebuild.rebuild_writes_total,
            rebuild_writes_in: storageTabs.totals.rebuild.rebuild_writes_in,
            rebuild_writes_out: storageTabs.totals.rebuild.rebuild_writes_out,
            rebuild_deletes_total: storageTabs.totals.rebuild.rebuild_deletes_total,
            rebuild_deletes_in: storageTabs.totals.rebuild.rebuild_deletes_in,
            rebuild_deletes_out: storageTabs.totals.rebuild.rebuild_deletes_out,
            rebuild_bytes_total: storageTabs.totals.rebuild.rebuild_bytes_total,
            rebuild_bytes_in: storageTabs.totals.rebuild.rebuild_bytes_in,
            rebuild_bytes_out: storageTabs.totals.rebuild.rebuild_bytes_out,
          },
        },
        acknowledge_time: {
          label: 'Acknowledge Time',
          tabs: {
            acknowledge_time: storageTabs.totals.resp_t.acknowledge_time,
          },
        },
        scanned_srcs: {
          label: 'Scanned Sources',
          tabs: {
            scanned_srcs: storageTabs.totals.data.scanned_srcs,
          },
        },
      },
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        slices: {
          label: 'Slices',
          metrics: [
            {
              ...storageMetrics.slices,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        network_rate: storageTabs.single.network.network_rate,
        network_rx: storageTabs.single.network.network_rx,
        network_tx: storageTabs.single.network.network_tx,
        rebuild_queue: storageTabs.single.rebuild.rebuild_queue,
        rebuild_writes_total: storageTabs.single.rebuild.rebuild_writes_total,
        rebuild_writes_in: storageTabs.single.rebuild.rebuild_writes_in,
        rebuild_writes_out: storageTabs.single.rebuild.rebuild_writes_out,
        rebuild_deletes_total: storageTabs.single.rebuild.rebuild_deletes_total,
        rebuild_deletes_in: storageTabs.single.rebuild.rebuild_deletes_in,
        rebuild_deletes_out: storageTabs.single.rebuild.rebuild_deletes_out,
        rebuild_bytes_total: storageTabs.single.rebuild.rebuild_bytes_total,
        rebuild_bytes_in: storageTabs.single.rebuild.rebuild_bytes_in,
        rebuild_bytes_out: storageTabs.single.rebuild.rebuild_bytes_out,
        acknowledge_time: storageTabs.single.resp_t.acknowledge_time,
        scanned_srcs: storageTabs.single.data.scanned_srcs,
      },
    },
    drive: {
      label: "Drive",
      totals: {
        data: storagePages.totals.data,
      },
      single: {
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
    },
    manager: {
      label: "Manager",
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            total: {
              ...storageTabs.totals.busy.total,
              label: 'CPU',
            },
          },
        },
        network: {
          label: 'Network',
          tabs: {
            total: {
              ...storageTabs.totals.network.network_rate,
              label: 'Total',
            },
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
            tcp_timeouts: storageTabs.totals.network.tcp_timeouts,
          },
        },
        os_disk: {
          label: 'OS disk',
          tabs: {
            os_total: storageTabs.totals.os.os_total,
            os_r: storageTabs.totals.os.os_r,
            os_w: storageTabs.totals.os.os_w,
          },
        },
        memory: {
          label: 'Memory',
          tabs: {
            system_memory: storageTabs.totals.memory.system_memory,
            onheap_memory: storageTabs.totals.memory.onheap_memory,
            offheap_memory: storageTabs.totals.memory.offheap_memory,
          },
        },
      },
      single: {
        cpu: {
          ...storageTabs.single.cpu.cpu_busy,
          label: 'CPU Total',
        },
        cpu_coss: {
          label: 'CPU',
          metrics: [
            {
              ...storageMetrics.cpu_system,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...storageMetrics.cpu_user,
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
            },
            {
              ...storageMetrics.cpu_wait,
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
            },
          ],
        },
        network_rate: storageTabs.single.network.network_rate,
        rx: storageTabs.single.network.network_rx,
        tx: storageTabs.single.network.network_tx,
        tcp_timeouts: storageTabs.single.network.tcp_timeouts,
        os_total: storageTabs.single.os.os_total,
        os_r: storageTabs.single.os.os_r,
        os_w: storageTabs.single.os.os_w,
        sum_memory_system: storageTabs.single.memory.sum_memory_system,
        sum_memory_onheap: storageTabs.single.memory.sum_memory_onheap,
        sum_memory_offheap: storageTabs.single.memory.sum_memory_offheap,
      },
    },
    accesser: {
      label: "Accesser",
      totals: {
        cpu: {
          label: 'CPU',
          tabs: {
            total: {
              ...storageTabs.totals.busy.total,
              label: 'CPU',
            },
          },
        },
        network: {
          label: 'Network',
          tabs: {
            total: {
              ...storageTabs.totals.network.network_rate,
              label: 'Total',
            },
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
            tcp_timeouts: storageTabs.totals.network.tcp_timeouts,

          },
        },
        os_disk: {
          label: 'OS Disk',
          tabs: {
            os_total: storageTabs.totals.os.os_total,
            os_r: storageTabs.totals.os.os_r,
            os_w: storageTabs.totals.os.os_w,
          },
        },
        memory: {
          label: 'Memory',
          tabs: {
            system_memory: storageTabs.totals.memory.system_memory,
            onheap_memory: storageTabs.totals.memory.onheap_memory,
            offheap_memory: storageTabs.totals.memory.offheap_memory,
          },
        },
        acknowledge_time: {
          label: 'Acknowledge Time',
          tabs: {
            acknowledge_time: storageTabs.totals.resp_t.acknowledge_time,
          },
        },
      },
      single: {
        cpu: {
          ...storageTabs.single.cpu.cpu_busy,
          label: 'CPU Total',
        },
        cpu_coss: {
          label: 'CPU',
          metrics: [
            {
              ...storageMetrics.cpu_system,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...storageMetrics.cpu_user,
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
            },
            {
              ...storageMetrics.cpu_wait,
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
            },
          ],
        },
        network_rate: storageTabs.single.network.network_rate,
        rx: storageTabs.single.network.network_rx,
        tx: storageTabs.single.network.network_tx,
        tcp_timeouts: storageTabs.single.network.tcp_timeouts,
        os_total: storageTabs.single.os.os_total,
        os_r: storageTabs.single.os.os_r,
        os_w: storageTabs.single.os.os_w,
        sum_memory_system: storageTabs.single.memory.sum_memory_system,
        sum_memory_onheap: storageTabs.single.memory.sum_memory_onheap,
        sum_memory_offheap: storageTabs.single.memory.sum_memory_offheap,
        acknowledge_time: storageTabs.single.resp_t.acknowledge_time,
      },
    },
    slicestor: {
      label: "Slicestor",
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            used: {
              label: 'Allocated',
              ...storageTabs.totals.capacity.used,
            },
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        cpu: {
          label: 'CPU',
          tabs: {
            total: {
              ...storageTabs.totals.busy.total,
              label: 'CPU',
            },
          },
        },
        network: {
          label: 'Network',
          tabs: {
            total: {
              ...storageTabs.totals.network.network_rate,
              label: 'Total',
            },
            rx: storageTabs.totals.network.network_rx,
            tx: storageTabs.totals.network.network_tx,
            tcp_timeouts: storageTabs.totals.network.tcp_timeouts,
          },
        },
        os_disk: {
          label: 'OS disk',
          tabs: {
            os_total: storageTabs.totals.os.os_total,
            os_r: storageTabs.totals.os.os_r,
            os_w: storageTabs.totals.os.os_w,
          },
        },
        memory: {
          label: 'Memory',
          tabs: {
            system_memory: storageTabs.totals.memory.system_memory,
            onheap_memory: storageTabs.totals.memory.onheap_memory,
            offheap_memory: storageTabs.totals.memory.offheap_memory,
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_writes_total: storageTabs.totals.rebuild.rebuild_writes_total,
            rebuild_writes_in: storageTabs.totals.rebuild.rebuild_writes_in,
            rebuild_writes_out: storageTabs.totals.rebuild.rebuild_writes_out,
            rebuild_deletes_total: storageTabs.totals.rebuild.rebuild_deletes_total,
            rebuild_deletes_in: storageTabs.totals.rebuild.rebuild_deletes_in,
            rebuild_deletes_out: storageTabs.totals.rebuild.rebuild_deletes_out,
            rebuild_bytes_total: storageTabs.totals.rebuild.rebuild_bytes_total,
            rebuild_bytes_in: storageTabs.totals.rebuild.rebuild_bytes_in,
            rebuild_bytes_out: storageTabs.totals.rebuild.rebuild_bytes_out,
          },
        },
        scanned_srcs: {
          label: 'Scanned Sources',
          tabs: {
            scanned_srcs: {
              label: 'Scanned Sources',
              metrics: [
                {
                  ...storageMetrics.scanned_srcs,
                  type: CHART_TYPE.line,
                  stacked: false,
                  order: 0,
                },
              ],
            }
          },
        },
      },
      single: {
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        used_percent: storageTabs.totals.capacity.used_percent,
        scanned_srcs: storageTabs.single.data.scanned_srcs,
        cpu: {
          ...storageTabs.single.cpu.cpu_busy,
          label: 'CPU Total',
        },
        cpu_coss: {
          label: 'CPU',
          metrics: [
            {
              ...storageMetrics.cpu_system,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
            {
              ...storageMetrics.cpu_user,
              type: CHART_TYPE.area,
              stacked: true,
              order: 1,
            },
            {
              ...storageMetrics.cpu_wait,
              type: CHART_TYPE.area,
              stacked: true,
              order: 2,
            },
          ],
        },
        network_rate: storageTabs.single.network.network_rate,
        rx: storageTabs.single.network.network_rx,
        tx: storageTabs.single.network.network_tx,
        tcp_timeouts: storageTabs.single.network.tcp_timeouts,
        os_total: storageTabs.single.os.os_total,
        os_r: storageTabs.single.os.os_r,
        os_w: storageTabs.single.os.os_w,
        sum_memory_system: storageTabs.single.memory.sum_memory_system,
        sum_memory_onheap: storageTabs.single.memory.sum_memory_onheap,
        sum_memory_offheap: storageTabs.single.memory.sum_memory_offheap,
        rebuild_writes_total: storageTabs.single.rebuild.rebuild_writes_total,
        rebuild_writes_in: storageTabs.single.rebuild.rebuild_writes_in,
        rebuild_writes_out: storageTabs.single.rebuild.rebuild_writes_out,
        rebuild_deletes_total: storageTabs.single.rebuild.rebuild_deletes_total,
        rebuild_deletes_in: storageTabs.single.rebuild.rebuild_deletes_in,
        rebuild_deletes_out: storageTabs.single.rebuild.rebuild_deletes_out,
        rebuild_bytes_total: storageTabs.single.rebuild.rebuild_bytes_total,
        rebuild_bytes_in: storageTabs.single.rebuild.rebuild_bytes_in,
        rebuild_bytes_out: storageTabs.single.rebuild.rebuild_bytes_out,
      },
    },
    vault: {
      label: "Vault",
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity_used: storageTabs.totals.capacity.used,
          },
        },
        rebuild: {
          label: 'Rebuild',
          tabs: {
            rebuild_writes_total: storageTabs.totals.rebuild.rebuild_writes_total,
            rebuild_writes_in: storageTabs.totals.rebuild.rebuild_writes_in,
            rebuild_writes_out: storageTabs.totals.rebuild.rebuild_writes_out,
            rebuild_deletes_total: storageTabs.totals.rebuild.rebuild_deletes_total,
            rebuild_deletes_in: storageTabs.totals.rebuild.rebuild_deletes_in,
            rebuild_deletes_out: storageTabs.totals.rebuild.rebuild_deletes_out,
            rebuild_bytes_total: storageTabs.totals.rebuild.rebuild_bytes_total,
            rebuild_bytes_in: storageTabs.totals.rebuild.rebuild_bytes_in,
            rebuild_bytes_out: storageTabs.totals.rebuild.rebuild_bytes_out,
          },
        },
        scanned_srcs: {
          label: 'Scanned Sources',
          tabs: {
            scanned_srcs: storageTabs.totals.data.scanned_srcs,
          },
        },
        accesser_throughput: {
          label: 'Accesser Throughput',
          tabs: {
            client_total: storageTabs.totals.data.client_total,
            client_in: storageTabs.totals.data.client_in,
            client_out: storageTabs.totals.data.client_out,
            slicestor_total: storageTabs.totals.data.slicestor_total,
            slicestor_in: storageTabs.totals.data.slicestor_in,
            slicestor_out: storageTabs.totals.data.slicestor_out,
          },
        },
      },
      single: {
        capacity_used: storageTabs.single.capacity.capacity_used,
        scanned_srcs: storageTabs.single.data.scanned_srcs,
        rebuild_writes_total: storageTabs.single.rebuild.rebuild_writes_total,
        rebuild_writes_in: storageTabs.single.rebuild.rebuild_writes_in,
        rebuild_writes_out: storageTabs.single.rebuild.rebuild_writes_out,
        rebuild_deletes_total: storageTabs.single.rebuild.rebuild_deletes_total,
        rebuild_deletes_in: storageTabs.single.rebuild.rebuild_deletes_in,
        rebuild_deletes_out: storageTabs.single.rebuild.rebuild_deletes_out,
        rebuild_bytes_total: storageTabs.single.rebuild.rebuild_bytes_total,
        rebuild_bytes_in: storageTabs.single.rebuild.rebuild_bytes_in,
        rebuild_bytes_out: storageTabs.single.rebuild.rebuild_bytes_out,
        client_total: {
          label: 'Client Total',
          metrics: [
            {
              ...storageMetrics.client_total,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        client_in: {
          label: 'Client In',
          metrics: [
            {
              ...storageMetrics.client_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        client_out: {
          label: 'Client Out',
          metrics: [
            {
              ...storageMetrics.client_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        slicestor_total: {
          label: 'Slicestor Total',
          metrics: [
            {
              ...storageMetrics.slicestor_total,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        slicestor_in: {
          label: 'Slicestor In',
          metrics: [
            {
              ...storageMetrics.slicestor_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        slicestor_out: {
          label: 'Slicestor Out',
          metrics: [
            {
              ...storageMetrics.slicestor_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        }
      },
    },
  }
};
