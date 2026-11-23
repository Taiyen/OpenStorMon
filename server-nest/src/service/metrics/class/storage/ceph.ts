import { StoragePages } from '@xormon/service/menu/menu/Stor';
import { ITechnologyHwType } from '../../Classes';
import { IStorageSubsystem } from './common/types';
import { storageMetrics } from './common/metrics';
import { storageConfigurations, storagePages } from './common/configurations';
import { defaultOverview, defaultTemplate } from './common/shared';
import { storageTabs } from './common/tabs';

export const ceph: ITechnologyHwType<IStorageSubsystem> = {
  label: 'Ceph',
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
        capacity_free: storageMetrics.capacity_free,
      },
      configuration: {
        version: storageConfigurations.version,
        ip_address: storageConfigurations.ip_address,
      },
      overview: {
        ...defaultOverview,
        sections: {
          ...defaultOverview.sections,
          configuration: {
            ...defaultOverview.sections.configuration,
            'System': { keys: ['version', '<vendor>'] }
          }
        }
      },
      template: {
        ...defaultTemplate,
        label: 'Ceph Overview',
        graphs: defaultTemplate.graphs!.filter(g => g.label !== 'Pools Latency') // pool.single has no resp_t
      }
    },
    // system: {
    //   label: 'System',
    //   single: {},
    //   totals: {
    //     capacity: {
    //       label: 'Capacity',
    //       tabs: {
    //         capacity: this.tabs.totals.capacity.sum_capacity,
    //         used: this.tabs.totals.capacity.used,
    //       },
    //     }
    //   }
    // },
    pool: {
      label: 'Pool',
      configuration: {
        active_pgs: storageConfigurations.active_pgs,
        unclean_pgs: storageConfigurations.unclean_pgs,
        inactive_pgs: storageConfigurations.inactive_pgs,
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io,
            aggregated: storageTabs.totals.io.aggregated,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.sum_data,
            aggregated: storageTabs.totals.data.aggregated,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          },
        },
        block_size: {
          label: 'Block size',
          tabs: {
            total: storageTabs.totals.block_size.total,
            read: storageTabs.totals.block_size.read,
            write: storageTabs.totals.block_size.write,
          },
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            sum_used_quota: storageTabs.totals.capacity.sum_used_quota,
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent
          },
        },
        placement_group: {
          label: 'Placement groups',
          tabs: {
            pgoup: storageTabs.totals.pg.pgoup,
            sum: storageTabs.totals.pg.sum,
          },

        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        used: storageTabs.single.capacity.used_quota,
        block_size: storageTabs.single.block_size.block_size,
        block_size_r: storageTabs.single.block_size.block_size_r,
        block_size_w: storageTabs.single.block_size.block_size_w,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        pgroup: storageTabs.single.count.pgoup,
        stale: storageTabs.single.count.stale,
      }
    },
    volume: {
      label: "Volume",
      top: {
        'IO': ['read_io', 'write_io', 'io_rate'],
        'Data': ['read', 'write', 'data_rate'],
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io_rate,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
          },
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.total,
            read: storageTabs.totals.resp_t.read,
            write: storageTabs.totals.resp_t.write
          }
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
        block_size_w: storageTabs.single.block_size.block_size_w
      },
      metrics: {
        io_rate: storageMetrics.io_rate,
        data_rate: storageMetrics.data_rate,
        read: storageMetrics.read,
        write: storageMetrics.write,
        read_io: storageMetrics.read_io,
        write_io: storageMetrics.write_io,
        resp_t: storageMetrics.resp_t,
        block_size: storageMetrics.block_size,
        block_size_r: storageMetrics.block_size_r,
        block_size_w: storageMetrics.block_size_w
      },
    },
    osd: {
      label: 'OSD',
      configuration: {
        ceph_daemon: storageConfigurations.ceph_daemon,
        hostname: storageConfigurations.hostname,
        ceph_version: storageConfigurations.ceph_version,
        back_iface: storageConfigurations.back_iface,
        front_iface: storageConfigurations.front_iface,
        cluster_addr: storageConfigurations.cluster_addr,
        public_addr: storageConfigurations.public_addr,
        device_class: storageConfigurations.device_class,
        objectstore: storageConfigurations.objectstore,
      },
      totals: {
        io: {
          label: 'IO',
          tabs: {
            total: storageTabs.totals.io.sum_io_rate,
            read: storageTabs.totals.io.read,
            write: storageTabs.totals.io.write,
            mod: storageTabs.totals.io.sum_mod
          }
        },
        data: {
          label: 'Data',
          tabs: {
            total: storageTabs.totals.data.total,
            read: storageTabs.totals.data.read,
            write: storageTabs.totals.data.write,
            data_in: storageTabs.totals.data.data_in,
            data_out: storageTabs.totals.data.data_out,
            data_rw_in: storageTabs.totals.data.data_rw_in,
            data_rw_out: storageTabs.totals.data.data_rw_out,
          },
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            sum_resp_t: storageTabs.totals.resp_t.total,
            resp_t_r: storageTabs.totals.resp_t.resp_t_r,
            resp_t_w: storageTabs.totals.resp_t.resp_t_w,
            resp_t_rw: storageTabs.totals.resp_t.resp_t_rw,
            resp_t_prep_r: storageTabs.totals.resp_t.resp_t_prep_r,
            resp_t_prep_w: storageTabs.totals.resp_t.resp_t_prep_w,
            resp_t_prep_rw: storageTabs.totals.resp_t.resp_t_prep_rw,
            resp_t_proc_r: storageTabs.totals.resp_t.resp_t_proc_r,
            resp_t_proc_w: storageTabs.totals.resp_t.resp_t_proc_w,
            resp_t_proc_rw: storageTabs.totals.resp_t.resp_t_proc_rw
          }
        },
        capacity: {
          label: 'Capacity',
          tabs: {
            capacity: {
              ...storageTabs.totals.capacity.sum_capacity,
              label: 'Total',
            },
            used: storageTabs.totals.capacity.used,
            used_percent: storageTabs.totals.capacity.used_percent,
            placegroup: storageTabs.totals.pg.num
          },
        },
      },
      single: {
        io_rate: storageTabs.single.io.io_rate,
        data_rate: storageTabs.single.data.data_rate,
        read_io: storageTabs.single.io.read_io,
        write_io: storageTabs.single.io.write_io,
        mod_io: storageTabs.single.io.mod,
        read: storageTabs.single.data.read,
        write: storageTabs.single.data.write,
        resp_t_r: storageTabs.single.resp_t.resp_t_r,
        resp_t_w: storageTabs.single.resp_t.resp_t_w,
        used: storageTabs.single.capacity.capacity_used,
        capacity_used_percent: storageTabs.single.capacity.capacity_used_percent,
        data_in: storageTabs.single.data.data_in,
        data_out: storageTabs.single.data.data_out,
        data_rw_in: storageTabs.single.data.data_rw_in,
        data_rw_out: storageTabs.single.data.data_rw_out,
        mod: storageTabs.single.resp_t.resp_t_rw,
        resp_t_prep_r: storageTabs.single.resp_t.resp_t_prep_r,
        resp_t_prep_w: storageTabs.single.resp_t.resp_t_prep_w,
        resp_t_prep_rw: storageTabs.single.resp_t.resp_t_prep_rw,
        resp_t_proc_r: storageTabs.single.resp_t.resp_t_proc_r,
        resp_t_proc_w: storageTabs.single.resp_t.resp_t_proc_w,
        resp_t_proc_rw: storageTabs.single.resp_t.resp_t_proc_rw,
        sum_capacity: storageTabs.single.capacity.sum_capacity,
        numpg: storageTabs.single.count.pg
      }
    },
    rgw: {
      label: 'RGW',
      configuration: {
        ceph_daemon: storageConfigurations.ceph_daemon,
        hostname: storageConfigurations.hostname,
        ceph_version: storageConfigurations.ceph_version,
      },
      totals: {
        cache: {
          label: 'Cache',
          tabs: {
            hit: storageTabs.totals.cache.hit,
            miss: storageTabs.totals.cache.miss,
            keystone_hit: storageTabs.totals.cache.keystone_hit,
            keystone_miss: storageTabs.totals.cache.keystone_miss,
          }
        },
        get: {
          label: "Get",
          tabs: {
            get: storageTabs.totals.count.get, // count
            get_size: storageTabs.totals.count.get_size,
          }
        },
        put: {
          label: "Put",
          tabs: {
            put: storageTabs.totals.count.put, // count
            put_size: storageTabs.totals.count.put_size,
          }
        },
        request: {
          label: "Request",
          tabs: {
            request: storageTabs.totals.count.request, // number of req.
            request_failed: storageTabs.totals.count.request_failed,
          }
        },
      },
      single: {
        hit: storageTabs.single.cache.hit,
        miss: storageTabs.single.cache.miss,
        keystone_hit: storageTabs.single.cache.keystone_hit,
        keystone_miss: storageTabs.single.cache.keystone_miss,
        get: storageTabs.single.count.get,
        get_size: storageTabs.single.count.get_size,
        put: storageTabs.single.count.put,
        put_size: storageTabs.single.count.put_size,
        request: storageTabs.single.count.request,
        request_failed: storageTabs.single.count.request_failed,
      }
    },
    mds: {
      label: 'MDS',
      totals: {
        request: {
          label: "Request",
          tabs: {
            request: storageTabs.totals.count.request, // number of req.
            request_forward: storageTabs.totals.count.request_forward,
            request_client: storageTabs.totals.count.request_client,
          }
        },
        latency: {
          label: "Latency",
          tabs: {
            mds: storageTabs.totals.resp_t.mds,
            server: storageTabs.totals.resp_t.server,
            dir: storageTabs.totals.resp_t.dir,
          }
        },
        directory: {
          label: "Directory",
          tabs: {
            sum_directory: storageTabs.totals.count.sum_directory,
          }
        },
        inode: {
          label: "Inode",
          tabs: {
            sum_inodes: storageTabs.totals.count.sum_inodes,
            inodes: storageTabs.totals.count.inodes,
            caps: storageTabs.totals.count.caps,
          }
        },
      },
      single: {
        request: storageTabs.single.count.request,
        request_forward: storageTabs.single.count.request_forward,
        request_client: storageTabs.single.count.request_client,
        mds: storageTabs.single.resp_t.mds,
        server: storageTabs.single.resp_t.server,
        dir: storageTabs.single.resp_t.dir,
        sum_directory: storageTabs.single.count.sum_directory,
        sum_inodes: storageTabs.single.count.sum_inodes,
        inodes: storageTabs.single.count.inodes,
        caps: storageTabs.single.count.caps,
      },
    },
    objecter: {
      label: 'OBJECTER',
      totals: {
        ops: {
          label: 'OPS',
          tabs: {
            total: storageTabs.totals.ops.sum_ops,
            aggregated: storageTabs.totals.ops.aggregated,
            read: storageTabs.totals.ops.read,
            write: storageTabs.totals.ops.write,
          },
        }
      },
      single: {
        ops_rate: storageTabs.single.ops.ops_rate,
        read_ops: storageTabs.single.ops.read_ops,
        write_ops: storageTabs.single.ops.write_ops,
      }
    },
    bluestore: {
      label: 'BLUESTORE',
      totals: {
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.breakdown
          }
        }
      },
      single: {
        resp_t: storageTabs.single.resp_t.sum_breakdown
      }
    },
    rocksdb: {
      label: 'ROCKSDB',
      totals: {
        get: {
          label: "GET",
          tabs: {
            get: storageTabs.totals.count.get // count
          }
        },
        resp_t: {
          label: 'Latency',
          tabs: {
            total: storageTabs.totals.resp_t.database
          }
        },
        trans: {
          label: 'Transaction',
          tabs: {
            sync: storageTabs.totals.trans.sync,
            submit: storageTabs.totals.trans.submit
          }
        }
      },
      single: {
        resp_t: storageTabs.single.count.total,
        get: storageTabs.single.count.get,
        submit: storageTabs.single.count.submit,
        sync: storageTabs.single.count.sync
      }
    },
  },
};
