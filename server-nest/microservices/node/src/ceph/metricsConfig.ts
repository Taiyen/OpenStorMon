interface MetricConfigEntry {
  groupName: string;
  metricPattern: RegExp;
  metadataMetricName?: string; // Optional
  outputName: string;
  idLabels?: string[]; // Optional
  nameLabel?: string; // Optional
  idExtractor?: (labels: Record<string, string>) => string; // Optional
  nameExtractor?: (labels: Record<string, string>) => string; // Optional
  renameMap: Record<string, string>;
}

export const METRICS_CONFIG: Record<string, MetricConfigEntry> = {
  pool: {
    groupName: 'pool',
    metricPattern: /^(ceph_pool|ceph_pg)/,
    metadataMetricName: 'ceph_pool_metadata',
    idLabels: ['pool_id'],
    nameLabel: 'name',
    outputName: 'pool',
    renameMap: {
      "ceph_pool_rd": "read_io",
      "ceph_pool_wr": "write_io",
      "ceph_pool_rd_bytes": "read",
      "ceph_pool_wr_bytes": "write",
      "ceph_pool_max_avail": "capacity_free",
      "ceph_pool_stored": "capacity_used",
      "ceph_pool_quota_bytes": "quota",
      "ceph_pg_total": "total",
      "ceph_pg_active": "active",
      "ceph_pg_clean": "clean",
      "ceph_pg_stale": "stale"
    }
  },
  system: {
    groupName: 'system',
    metricPattern: /^(ceph_cluster)/,
    outputName: 'system',
    idLabels: [],
    nameLabel: '',
    renameMap: {
      "ceph_cluster_total_bytes": "capacity_total",
      "ceph_cluster_total_used_bytes": "capacity_used"
    }
  },
  volume: {
    groupName: 'volume',
    metricPattern: /^ceph_rbd_/,
    idExtractor: (labels) => `${labels['pool']}::${labels['image']}`,
    nameExtractor: (labels) => `${labels['pool']}::${labels['image']}`,
    outputName: 'volume',
    renameMap: {
      "ceph_rbd_read_latency_count": "resp_t_r",
      "ceph_rbd_write_latency_count": "resp_t_w",
      "ceph_rbd_read_ops": "read_io",
      "ceph_rbd_write_ops": "write_io",
      "ceph_rbd_read_bytes": "read",
      "ceph_rbd_write_bytes": "write"
    }
  },
  osd: {
    groupName: 'osd',
    metricPattern: /^ceph_osd/,
    metadataMetricName: 'ceph_osd_metadata',
    idLabels: ['instance_id', 'ceph_daemon'],
    nameLabel: 'ceph_daemon',
    outputName: 'osd',
    renameMap: {
      "ceph_osd_op_r_latency_count": "resp_t_r",
      "ceph_osd_op_r_prepare_latency_count": "prepare_resp_t_r",
      "ceph_osd_op_r_process_latency_count": "process_resp_t_r",
      "ceph_osd_op_w_latency_count": "resp_t_w",
      "ceph_osd_op_w_prepare_latency_count": "prepare_resp_t_w",
      "ceph_osd_op_w_process_latency_count": "process_resp_t_w",
      "ceph_osd_op_rw_latency_count": "rw_resp_t",
      "ceph_osd_op_rw_prepare_latency_count": "prepare_resp_t",
      "ceph_osd_op_rw_process_latency_count": "process_resp_t",
      "ceph_osd_commit_latency_ms": "commit_resp_t",
      "ceph_osd_op_r": "read_io",
      "ceph_osd_op_w": "write_io",
      "ceph_osd_op_r_out_bytes": "read",
      "ceph_osd_op_w_in_bytes": "write",
      "ceph_osd_op_rw": "rw_ops_rate",
      "ceph_osd_op_out_bytes": "data_out_rate",
      "ceph_osd_op_in_bytes": "data_in_rate",
      "ceph_osd_op_rw_out_bytes": "mod_out_rate",
      "ceph_osd_op_rw_in_bytes": "mod_in_rate",
      "ceph_osd_stat_bytes": "capacity_total",
      "ceph_osd_stat_bytes_used": "capacity_used",
      "ceph_osd_numpg": "numpg"
    }
  },
  rgw: {
    groupName: 'rgw',
    metricPattern: /^ceph_rgw/,
    metadataMetricName: 'ceph_rgw_metadata',
    idLabels: ['instance_id', 'ceph_daemon'],
    nameLabel: 'ceph_daemon',
    outputName: 'rgw',
    renameMap: {
      "ceph_rgw_req": "request",
      "ceph_rgw_get": "get",
      "ceph_rgw_put": "put",
      "ceph_rgw_failed_req": "failed_request",
      "ceph_rgw_get_b": "get_b",
      "ceph_rgw_put_b": "put_b",
      "ceph_rgw_cache_hit": "cache_hit",
      "ceph_rgw_cache_miss": "cache_miss",
      "ceph_rgw_keystone_token_cache_hit": "cache_hit_keystone",
      "ceph_rgw_keystone_token_cache_miss": "cache_miss_keystone"
    }
  },
  mds: {
    groupName: 'mds',
    metricPattern: /^ceph_mds/,
    metadataMetricName: 'ceph_mds_metadata',
    outputName: 'mds',
    idLabels: ['ceph_daemon'],
    nameLabel: 'ceph_daemon',
    renameMap: {
      "ceph_mds_log_jlat_count": "jflush_resp_t",
      "ceph_mds_server_req_create_latency_count": "create_resp_t",
      "ceph_mds_server_req_getattr_latency_count": "resp_t_getattr",
      "ceph_mds_server_req_getfilelock_latency_count": "gflock_resp_t",
      "ceph_mds_server_req_mkdir_latency_count": "mkdir_resp_t",
      "ceph_mds_server_req_mknod_latency_count": "mknode_resp_t",
      "ceph_mds_server_req_open_latency_count": "open_resp_t",
      "ceph_mds_server_req_readdir_latency_count": "readdir_resp_t",
      "ceph_mds_server_req_rename_latency_count": "rename_resp_t",
      "ceph_mds_server_req_rmdir_latency_count": "rmdir_resp_t",
      "ceph_mds_server_req_setattr_latency_count": "sattr_resp_t",
      "ceph_mds_reply_latency_count": "reply_resp_t",
      "ceph_mds_request": "request",
      "ceph_mds_server_handle_client_request": "client_request",
      "ceph_mds_forward": "forward_request",
      "ceph_mds_dir_commit": "dir_commit",
      "ceph_mds_dir_fetch": "dir_fetch",
      "ceph_mds_dir_merge": "dir_merge",
      "ceph_mds_dir_split": "dir_split",
      "ceph_mds_inodes": "inodes",
      "ceph_mds_inodes_pinned": "inodes_pinned",
      "ceph_mds_inodes_with_caps": "inodes_capabilities",
      "ceph_mds_exported_inodes": "inodes_exported",
      "ceph_mds_inode_max": "inodes_max"
    }
  },
  objecter: {
    groupName: 'objecter',
    metricPattern: /^ceph_objecter/,
    idLabels: ['ceph_daemon'],
    nameLabel: 'ceph_daemon',
    outputName: 'objecter',
    renameMap: {
      "ceph_objecter_op_r": "read_ops",
      "ceph_objecter_op_w": "write_ops",
      "ceph_objecter_op_rmw": "ops_rate"
    }
  },
  bluestore: {
    groupName: 'bluestore',
    metricPattern: /^ceph_bluestore/,
    outputName: 'bluestore',
    idLabels: ['ceph_daemon'],
    nameLabel: 'ceph_daemon',
    renameMap: {
      "ceph_bluestore_commit_lat_count": "commit_resp_t",
      "ceph_bluestore_read_lat_count": "resp_t_r",
      "ceph_bluestore_submit_lat_count": "submit_resp_t",
      "ceph_bluestore_throttle_lat_count": "throttle_resp_t"
    }
  },
  rocksdb: {
    groupName: 'rocksdb',
    metricPattern: /^ceph_rocksdb/,
    idLabels: ['ceph_daemon'],
    nameLabel: 'ceph_daemon',
    outputName: 'rocksdb',
    renameMap: {
      "ceph_rocksdb_get_latency_count": "get_resp_t",
      "ceph_rocksdb_submit_latency_count": "submit_resp_t",
      "ceph_rocksdb_submit_sync_latency_count": "sync_resp_t",
      "ceph_rocksdb_get": "get",
      "ceph_rocksdb_submit_transaction": "submit_transaction",
      "ceph_rocksdb_submit_transaction_sync": "submit_transaction_sync"
    }
  },
  bluefs: {
    groupName: 'bluefs',
    metricPattern: /^ceph_bluefs/,
    idLabels: ['ceph_daemon'],
    nameLabel: 'ceph_daemon',
    outputName: 'bluefs',
    renameMap: {
      "ceph_bluefs_db_total_bytes": "capacity_total",
      "ceph_bluefs_db_used_bytes": "capacity_used",
      "ceph_bluefs_slow_total_bytes": "slow_capacity_total",
      "ceph_bluefs_slow_used_bytes": "slow_capacity_used",
      "ceph_bluefs_wal_total_bytes": "wal_capacity_total",
      "ceph_bluefs_wal_used_bytes": "wal_capacity_used",
      "ceph_bluefs_num_files": "files",
      "ceph_bluefs_read_bytes": "read",
      "ceph_bluefs_write_bytes": "write",
      "ceph_bluefs_bytes_written_slow": "slow_capacity_written",
      "ceph_bluefs_bytes_written_sst": "sst_capacity_written",
      "ceph_bluefs_bytes_written_wal": "wal_capacity_written",
      "ceph_bluefs_log_bytes": "log_capacity_total",
      "ceph_bluefs_logged_bytes": "log_capacity_used",
      "ceph_bluefs_read_prefetch_bytes": "read_prefetch",
      "ceph_bluefs_read_random_bytes": "read_random",
      "ceph_bluefs_read_random_buffer_bytes": "read_random_buffer",
      "ceph_bluefs_read_random_disk_bytes": "read_random_disk"
    }
  }
};

/** Checks that affect device status / HW alerts when no Advanced settings override is set. */
export const DEFAULT_BASELINE_CHECKS = [
  'CEPHADM_FAILED_DAEMON',
  'OSD_DOWN',
  'OSD_FULL',
  'POOL_FULL',
  'PG_DAMAGED',
  'MON_DOWN',
  'MDS_ALL_DOWN',
  'PG_RECOVERY_FULL',
];

export const DEFAULT_IGNORED_HEALTH_CHECKS = ['CEPHADM_PAUSED'];

/** Hints for operators (documentation / optional health_extra_checks). */
export const SUGGESTED_OPTIONAL_EXTRA = [
  'PG_NOT_SCRUBBED',
  'PG_NOT_DEEP_SCRUBBED',
  'PG_DEGRADED',
  'SLOW_OPS',
  'POOL_NEAR_FULL',
];

export const HS_CONFIG = {
  healthStatus: {
    groupName: 'healthStatus',
    metricPattern: /^ceph_(health_status|osd_flag_.+|mgr_(metadata|module_status|module_can_run|status))/,
    outputName: 'health',
    renameMap: {
      "ceph_health_status": "Cluster health status",
      "ceph_osd_flag_noup": "OSD Flag noup",
      "ceph_osd_flag_noin": "OSD Flag noin",
      "ceph_osd_flag_nobackfill": "OSD Flag nobackfill",
      "ceph_osd_flag_nodeep_scrub": "OSD Flag nodeep-scrub",
      "ceph_osd_flag_nodown": "OSD Flag nodown",
      "ceph_osd_flag_noout": "OSD Flag noout",
      "ceph_osd_flag_norebalance": "OSD Flag norebalance",
      "ceph_osd_flag_norecover": "OSD Flag norecover",
      "ceph_osd_flag_noscrub": "OSD Flag noscrub",
      "ceph_mgr_metadata": "MGR metadata",
      "ceph_mgr_module_can_run": "MGR module runnable state",
      "ceph_mgr_module_status": "MGR module status",
      "ceph_mgr_status": "MGR status",
    },
  },
};

export const CONFIG_MAPPING = {
  pool: {
    groupName: 'pool',
    metricPattern: /^ceph_pg_(active|clean|total)|^ceph_pool_metadata/,
    outputName: 'pool',
    renameMap: {
      "ceph_pg_active": "active_pgs",
      "ceph_pg_clean": "clean_pgs",
      "ceph_pg_total": "sum", // sum
      "ceph_pool_metadata": {
        name: "name",
        type: "type",
        description: "description",
        compression_mode: "compression_mode"
      }
    }
  },
  osd: {
    groupName: 'osd',
    metricPattern: /^ceph_osd_metadata/,
    outputName: 'osd',
    renameMap: {
      "ceph_daemon": "ceph_daemon",
      "ceph_version": "ceph_version",
      "back_iface": "back_iface",
      "front_iface": "front_iface",
      "hostname": "hostname",
      "objectstore": "objectstore",
      "public_addr": "public_addr",
      "cluster_addr": "cluster_addr",
      "device_class": "device_class"
    }
  },
  mon: {
    groupName: 'mon',
    metricPattern: /^ceph_mon_metadata/,
    outputName: 'mon',
    renameMap: {
      "rank": "rank",
      "ceph_version": "ceph_version",
      "ceph_daemon": "ceph_daemon",
      "hostname": "hostname",
      "public_addr": "public_addr"
    }
  },
  rgw: {
    groupName: 'rgw',
    metricPattern: /^ceph_rgw_metadata/,
    outputName: 'rgw',
    renameMap: {
      "ceph_version": "ceph_version",
      "ceph_daemon": "ceph_daemon",
      "hostname": "hostname"
    }
  },
  mgr: {
    groupName: 'mgr',
    metricPattern: /^ceph_mgr_metadata/,
    outputName: 'mgr',
    renameMap: {
      "ceph_version": "ceph_version",
      "ceph_daemon": "ceph_daemon",
      "hostname": "hostname"
    }
  }
};
