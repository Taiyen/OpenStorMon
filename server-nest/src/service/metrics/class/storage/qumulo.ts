import { CHART_TYPE, UNIT_PREFIX } from '@const/pageResponse.constants';
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { Color } from '@const/color.constants';
import { metricTypes } from '../../Definitions';
import { IStorageSubsystem } from './common/types';
import { storageTabs } from './common/tabs';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';

export const qumulo: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Qumulo',
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
  ],
  subsystems: {
    device: {
      label: "Device",
      template: {
        label: 'Qumulo Overview',
        graphs: [
          {
            label: 'IO', partialMetrics: [
              { metric: 'read_io', type: CHART_TYPE.line },
              { metric: 'write_io', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Data', partialMetrics: [
              { metric: 'read', type: CHART_TYPE.line },
              { metric: 'write', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Latency', partialMetrics: [
              { metric: 'resp_t_r', type: CHART_TYPE.line },
              { metric: 'resp_t_w', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Metadata Latency', partialMetrics: [
              { metric: 'metadata_resp_t', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Network', partialMetrics: [
              { metric: 'network_rx', type: CHART_TYPE.line },
              { metric: 'network_tx', type: CHART_TYPE.line }
            ]
          },
          {
            label: 'Capacity', partialMetrics: [
              { metric: 'capacity_used', type: CHART_TYPE.area, stacked: true, order: 1, color: Color.metric.data.capacity.used },
              { metric: 'capacity_free', type: CHART_TYPE.area, stacked: true, order: 2, color: Color.metric.data.capacity.free }
            ]
          }
        ]
      },
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {
        metadata_resp_t: storageTabs.single.resp_t.metadata_resp_t,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        network_rate: storageTabs.single.network.network_rate,
        network_rx: storageTabs.single.network.network_rx,
        network_tx: storageTabs.single.network.network_tx,
      },
      configuration: {
        cluster_name: storageConfigurations.cluster_name,
        cluster_uuid: storageConfigurations.cluster_uuid,
        model: storageConfigurations.model,
        serial: storageConfigurations.serial,
        version: storageConfigurations.version,
        build_id: storageConfigurations.build_id,
        build_date: storageConfigurations.build_date,
        ip_address: storageConfigurations.ip_address,
        flavor: storageConfigurations.flavor,
        max_drive_spares: storageConfigurations.max_drive_spares,
        max_drive_failures: storageConfigurations.max_drive_failures,
        remaining_drive_failures: storageConfigurations.remaining_drive_failures,
        max_node_failures: storageConfigurations.max_node_failures,
        remaining_node_failures: storageConfigurations.remaining_node_failures,
        restriper_status: storageConfigurations.restriper_status,
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_free: storageMetrics.capacity_free,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_total: storageMetrics.capacity_total,
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['cluster_name', 'cluster_uuid', 'model', 'serial', 'version', 'build_id', 'build_date', 'flavor'] },
            'Network': { keys: ['ip_address'] },
          },
          healthStatus: true,
          capacity: true,
          environment: ['node', 'port', 'quota', 'drive']
        },
        simpleGraphs: [
          { metric: 'io_rate', label: 'IO Rate' },
          { metric: 'read_io', label: 'IO Read' },
          { metric: 'write_io', label: 'IO Write' },
          { metric: 'data_rate', label: 'Data Rate' },
          { metric: 'read', label: 'Data Read' },
          { metric: 'write', label: 'Data Write' },
          { metric: 'resp_t', label: 'Latency' },
          { metric: 'resp_t_r', label: 'Latency Read' },
          { metric: 'resp_t_w', label: 'Latency Write' },
          { metric: 'network_rate', label: 'Net' },
          { metric: 'network_rx', label: 'Net In' },
          { metric: 'network_tx', label: 'Net Out' },
          { metric: 'metadata_resp_t', label: 'Metadata Latency' },
          { metric: 'capacity_used_percent', label: 'Capacity used %' },

        ],
        graphs: [
          {
            label: 'Capacity',
            partialMetrics: [{
              metric: 'capacity_used',
              type: 'area',
              stacked: true,
              color: Color.palette.red,
              order: 1,
            }, {
              metric: 'capacity_free',
              type: 'area',
              stacked: true,
              color: Color.palette.green,
              order: 2,
            }],
          },
        ],
      }

    },
    pool: {
      label: "Pool",
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            agg: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            resp_t_r: storageTabs.totals.resp_t.resp_t_r,
            resp_t_w: storageTabs.totals.resp_t.resp_t_w,
            metadata_resp_t_w: storageTabs.totals.resp_t.metadata_resp_t,
          },
        },
        sum_block_size: storagePages.totals.block_size,
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        resp_t: storageTabs.single.resp_t.resp_t,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        metadata_resp_t: storageTabs.single.resp_t.metadata_resp_t,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        capacity_used: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
      configuration: {},
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        resp_t_r: storageMetrics.resp_t_r,
        resp_t_w: storageMetrics.resp_t_w,
        capacity_total: storageMetrics.capacity_total,
        capacity_free: storageMetrics.capacity_free,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
      },
    },
    node: {
      label: "Node",
      configuration: {
        name: storageConfigurations.name,
        model: storageConfigurations.model,
        ip_address: storageConfigurations.ip_address,
        mac_address: storageConfigurations.mac_address,
        serial: storageConfigurations.serial,
        status: storageConfigurations.status,
      },
      totals: {},
      single: {},
      metrics: {},
    },
    drive: {
      label: "Drive",
      parent: 'node',
      configuration: {
        model: storageConfigurations.model,
        serial: storageConfigurations.serial,
        type: storageConfigurations.type,
        led_pattern: storageConfigurations.led_pattern,
        slot_type: storageConfigurations.slot_type,
        status: storageConfigurations.status,
        disk_capacity: {
          ...metricTypes.capacity,
          label: "HDD capacity",
          unit: UNIT.bytes,
          defaultPrefix: UNIT_PREFIX.gibi,
        },
        drive_bay: storageConfigurations.drive_bay,
      },
      totals: {},
      single: {},
      metrics: {},
    },
    port: {
      label: "Port",
      parent: 'node',
      configuration: {
        name: storageConfigurations.name,
        id: storageConfigurations.id,
        interface_name: storageConfigurations.interface_name,
        ip_address: storageConfigurations.ip_address,
        default_gateway: storageConfigurations.default_gateway,
        bonding_mode: storageConfigurations.bonding_mode,
        cable_status: storageConfigurations.cable_status,
        status: storageConfigurations.status,
        mtu: storageConfigurations.mtu,
      },
      totals: {
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          }
        },
      },
      single: {
        data_rate: storageTabs.single.data.data_rate,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
      },
      metrics: {
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
      },
    },
    quota: {
      label: "Quota",
      totals: {
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_used_quota: storageTabs.totals.capacity.sum_used_quota,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent
          },
        },
      },
      single: {
        used_quota: storageTabs.single.capacity.used_quota,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      },
      metrics: {}

    }
  }
};
