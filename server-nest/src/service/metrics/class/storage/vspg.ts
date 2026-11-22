import { CHART_TYPE, METRIC_AGGREGATE } from '@const/pageResponse.constants';
import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageConfigurations, storagePages } from './common/configurations';
import { storageMetrics } from './common/metrics';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const vspg: ITechnologyHwType<IStorageSubsystem> = {
  label: 'HDS VSP-G',
  heatmap: true,
  pages: [
    StoragePages.totals,
    StoragePages.heatmap,
    StoragePages.configuration,
    StoragePages.capacity,
    StoragePages.healthStatus,
    StoragePages.mapping
  ],
  subsystems: {
    device: {
      label: "Device",
      pingable: true,
      healthStatus: true,
      totals: {},
      single: {},
      customTables: {
        localmirror: {
          label: "Local Mirrors",
          properties: [
            { source_volume: storageConfigurations.source_volume },
            { target_volume: storageConfigurations.target_volume },
            { status: storageConfigurations.status },
            { transition_status: storageConfigurations.transition_status },
            { consistency_group_id: storageConfigurations.consistency_group_id },
            { copy_mode: storageConfigurations.copy_mode },
            { replication_type: storageConfigurations.replication_type },
          ],
        },
        journal: {
          label: "Journals",
          properties: [
            { journal_id: storageConfigurations.journal_id },
            { consistency_group_id: storageConfigurations.consistency_group_id },
            { mirror_unit: storageConfigurations.mirror_unit },
            { status: storageConfigurations.status },
            { capacity_used_percent: storageConfigurations.capacity_used_percent },
            { queue_depth: storageConfigurations.queue_depth },
            { count_active_paths: storageConfigurations.count_active_paths },
            { capacity_total: storageConfigurations.capacity_total },
            { volume_count: storageConfigurations.volume_count },
            { first_volume_id: storageConfigurations.first_volume_id },
            { queue_marker: storageConfigurations.queue_marker }

          ],
        },
        quorum_disk: {
          label: "Quorum disks",
          properties: [
            { quorum_disk_id: storageConfigurations.quorum_disk_id },
            { volume_id: storageConfigurations.volume_id },
            { remote_storage: storageConfigurations.remote_storage },
            { remote_storage_serial_number: storageConfigurations.remote_storage_serial_number },
            { resp_t_r_sla: storageConfigurations.resp_t_sla },
            { status: storageConfigurations.status }

          ],
        },
        remote_path_group: {
          label: "Remote path group",
          properties: [
            { remote_storage: storageConfigurations.remote_storage },
            { remote_storage_serial_number: storageConfigurations.remote_storage_serial_number },
            { path_group_id: storageConfigurations.path_group_id },
            { port_type: storageConfigurations.port_type },
            { status: storageConfigurations.status },
            { num_of_paths: storageConfigurations.num_of_paths },
            { min_num_of_paths: storageConfigurations.min_num_of_paths },
            { round_trip_time_ms: storageConfigurations.round_trip_time_ms },
            { remote_io_timeout_sec: storageConfigurations.remote_io_timeout_sec }

          ],
        }

      },
      excluded: {
        global_table: ['source_volume', 'target_volume', 'status', 'transition_status', 'consistency_group_id', 'copy_mode', 'replication_type', 'journal_id', 'mirror_unit', 'capacity_used_percent', 'queue_depth', 'count_active_paths', 'capacity_total', 'volume_count', 'first_volume_id', 'queue_marker', 'quorum_disk_id', 'remote_storage_serial_number', 'remote_storage', 'resp_t_r_sla', 'volume_id', 'path_group_id', 'port_type', 'num_of_paths', 'min_num_of_paths', 'round_trip_time_ms', 'remote_io_timeout_sec'],
      },
      configuration: {
        node_name: storageConfigurations.node_name,
        model: storageConfigurations.model,
        serial: storageConfigurations.serial,
        ipa: storageConfigurations.ctla,
        ipb: storageConfigurations.ctlb,
        version: storageConfigurations.version,
        ip_address: storageConfigurations.ip_address,
        source_volume: storageConfigurations.source_volume,
        target_volume: storageConfigurations.target_volume,
        status: storageConfigurations.status,
        transition_status: storageConfigurations.transition_status,
        consistency_group_id: storageConfigurations.consistency_group_id,
        copy_mode: storageConfigurations.copy_mode,
        replication_type: storageConfigurations.replication_type,
        journal_id: storageConfigurations.journal_id,
        mirror_unit: storageConfigurations.mirror_unit,
        capacity_used_percent: storageConfigurations.capacity_used_percent,
        queue_depth: storageConfigurations.queue_depth,
        count_active_paths: storageConfigurations.count_active_paths,
        capacity_total: {
          ...storageConfigurations.capacity_total,
          type: "number"
        },
        volume_count: storageConfigurations.volume_count,
        first_volume_id: storageConfigurations.first_volume_id,
        queue_marker: storageConfigurations.queue_marker,
        quorum_disk_id: storageConfigurations.quorum_disk_id,
        volume_id: storageConfigurations.volume_id,
        remote_storage: storageConfigurations.remote_storage,
        remote_storage_serial_number: storageConfigurations.remote_storage_serial_number,
        resp_t_r_sla: storageConfigurations.resp_t_r_sla,
        path_group_id: storageConfigurations.path_group_id,
        port_type: storageConfigurations.port_type,
        num_of_paths: storageConfigurations.num_of_paths,
        min_num_of_paths: storageConfigurations.min_num_of_paths,
        round_trip_time_ms: storageConfigurations.round_trip_time_ms,
        remote_io_timeout_sec: storageConfigurations.remote_io_timeout_sec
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
        capacity_total: storageMetrics.capacity_total,
        capacity_used: storageMetrics.capacity_used,
        capacity_used_percent: storageMetrics.capacity_used_percent,
        capacity_free: storageMetrics.capacity_free,
        virtual_capacity_total: storageMetrics.virtual_capacity_total,
      },
      overview: defaultOverview,
      template: defaultTemplate,
    },
    cpu: {
      label: 'CPU',
      totals: {
        cpu: {
          label: 'Total',
          tabs: {
            total: {
              ...storageTabs.totals.cpu.sum_sys,
              metrics: [
                {
                  ...storageMetrics.cpu_system,
                  type: CHART_TYPE.area,
                  aggregate: METRIC_AGGREGATE.avg,
                  stacked: false,
                  order: 0,
                },
              ],
            },
            sys: storageTabs.totals.cpu.sys,
          },
        },
      },
      single: {
        cpu_system: storageTabs.single.cpu.cpu_system,
        write_pending: storageTabs.single.cache.write_pending,
        cache_usage: storageTabs.single.cache.cache_usage_percent
      },
    },
    node: {
      label: 'Node',
      totals: {
        cpu: {
          label: 'Temperature',
          tabs: {
            temperature: storageTabs.totals.temperature.temperature
          },
        },
      },
      single: {
        temperature: storageTabs.single.temperature.temperature

      },
    },
    tier: {
      label: 'Tier',
      totals: {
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
            raw_capacity_sum: storageTabs.totals.capacity.raw_capacity_total_vspg,
            raw_capacity_used: storageTabs.totals.capacity.raw_capacity_used
          }
        },
      },
      single: {
        //capacity: this.tabs.single.capacity.total_aggregated,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        //free: this.tabs.single.capacity.free,
        raw_capacity_total: storageTabs.single.capacity.raw_capacity_total_vspg,
        raw_capacity_used: storageTabs.single.capacity.raw_capacity_used

      }
    },
    raid_group: {
      label: 'RAID Group',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            aggregated_b: storageTabs.totals.io.aggregated_b,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            aggregated_b: storageTabs.totals.data.aggregated_b,
          },
        },
        //data: this.pages.totals.data,
        resp_t: storagePages.totals.resp_t,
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
        block_size: storagePages.totals.block_size,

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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        io_rate_b: storageTabs.single.io.io_rate_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
    pool: {
      label: 'Pool',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            aggregated_b: storageTabs.totals.io.aggregated_b,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            aggregated_b: storageTabs.totals.data.aggregated_b,
          },
        },
        //data: this.pages.totals.data,
        resp_t: storagePages.totals.resp_t,
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: storageTabs.totals.capacity.sum_capacity_virtual,
            total: {
              ...storageTabs.totals.capacity.total,
              label: 'Aggregated',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            free: storageTabs.totals.capacity.free,
            data_reduction_percent: storageTabs.totals.capacity.data_reduction_percent,

          },
        },
        block_size: storagePages.totals.block_size,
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
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        io_rate_b: storageTabs.single.io.io_rate_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        //capacity: this.tabs.single.capacity.total_aggregated,
        sum_capacity: storageTabs.single.capacity.sum_capacity_virtual,
        sum_physical_capacity: storageTabs.single.capacity.sum_physical_capacity,
        // capacity_used: this.tabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        physical_capacity_used_percent: storageTabs.single.capacity.physical_capacity_used_percent,
        data_reduction_percent: storageTabs.single.capacity.data_reduction_percent,
        //free: this.tabs.single.capacity.free,
        formatted_capacity_total: storageTabs.single.capacity.formatted_capacity_total_vspg,
        formatted_capacity_used: {
          ...storageTabs.single.capacity.capacity_used,
          label: 'Formatted used',
        },
        fmc_compression_saving: storageTabs.single.capacity.fmc_compression_saving,
        fmc_compression_percent: storageTabs.single.capacity.fmc_compression_percent,
        dkc_compression_saving: storageTabs.single.capacity.dkc_compression_saving,
        dkc_compression_percent: storageTabs.single.capacity.dkc_compression_percent,
        dkc_dedupe_saving: storageTabs.single.capacity.dkc_dedupe_saving,
        dkc_dedupe_percent: storageTabs.single.capacity.dkc_dedupe_percent,
        dkc_zpr_saving: storageTabs.single.capacity.dkc_zpr_saving,
        dkc_zpr_percent: storageTabs.single.capacity.dkc_zpr_percent,
        dedupe_compression: storageTabs.single.capacity.dedupe_compression

      }
    },
    volume: {
      label: 'Volume',
      parent: 'pool',
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write', 'data_rate'],
        'Latency': ['resp_t', 'resp_t_r', 'resp_t_w'],
        'Cache': ['r_cache_hit', 'w_cache_hit']
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            aggregated_b: storageTabs.totals.io.aggregated_b,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            aggregated_b: storageTabs.totals.data.aggregated_b,
          },
        },
        //data: this.pages.totals.data,
        resp_t: storagePages.totals.resp_t,
        cache: {
          label: 'Cache',
          tabs: {
            r_cache_hit: storageTabs.totals.cache.read_hit,
            w_cache_hit: storageTabs.totals.cache.write_hit,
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
        block_size: storagePages.totals.block_size,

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
        r_cache_hit: storageTabs.single.cache.r_cache_hit,
        w_cache_hit: storageTabs.single.cache.w_cache_hit,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        io_rate_b: storageTabs.single.io.io_rate_b,
        data_rate_b: storageTabs.single.data.data_rate_b,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
      }
    },
    port: {
      label: 'Port',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: {
              ...storageTabs.totals.io.aggregated,
              label: 'IO',
            },
            total_initiator: storageTabs.totals.io.initiator
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: {
              ...storageTabs.totals.data.aggregated,
              label: 'Data',
            },
            total_initiator: storageTabs.totals.data.initiator
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            total_initiator: storageTabs.totals.resp_t.initiator
          }
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total
          },
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        block_size: storageTabs.single.block_size.block_size,
        initiator_io_rate: storageTabs.single.io.initiator_io_rate,
        initiator_data_rate: storageTabs.single.data.initiator_data_rate,
        initiator_resp_t: storageTabs.single.resp_t.initiator_resp_t,
      }

    },
    cache: {
      label: 'Cache',
      metrics: {
        cpu_system: storageMetrics.cpu_system, // workaround for grafana, this subsystem contains this metric
      },
      totals: {
        total: {
          label: 'Total',
          tabs: {
            write_pending: storageTabs.totals.cache.write_pending,
            cache_usage: storageTabs.totals.cache.cache_usage

          },
        },
      },
      single: {
        cpu_system: {
          ...storageTabs.single.cpu.cpu_system,
          label: 'CPU'
        },
        write_pending: storageTabs.single.cache.write_pending,
        cache_usage: storageTabs.single.cache.cache_usage_percent
      },
    },
    host: {
      label: 'Host',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.aggregated
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            resp_t: storageTabs.totals.resp_t.total
          },
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total
          },
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        block_size: storageTabs.single.block_size.block_size,
      }
    },
    host_group: {
      label: 'Host Group',
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.aggregated
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.aggregated
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            resp_t: storageTabs.totals.resp_t.total
          },
        },
        block_size: {
          label: 'Block Size',
          tabs: {
            total: storageTabs.totals.block_size.total
          },
        }
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        resp_t: storageTabs.single.resp_t.resp_t,
        block_size: storageTabs.single.block_size.block_size,
      }
    },
  }
};
