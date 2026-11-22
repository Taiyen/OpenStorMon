import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { Color } from '@const/color.constants';
import { metricTypes } from '@metrics/Definitions';
import { IMetrics } from './types';

export const storageMetrics: IMetrics = {
  io_rate: {
    ...metricTypes.iops,
    metric: 'io_rate',
    label: 'IO',
    color: Color.palette.redDark
  },
  read_io: {
    ...metricTypes.iops,
    metric: 'read_io',
    label: 'IO Read',
    color: Color.metric.read
  },
  write_io: {
    ...metricTypes.iops,
    metric: 'write_io',
    label: 'IO Write',
    color: Color.metric.write
  },
  io_rate_b: {
    ...metricTypes.iops,
    metric: 'io_rate_b',
    label: 'IO Rate',
    longLabel: 'IO Rate BE',
    color: Color.palette.redDark
  },
  read_io_b: {
    ...metricTypes.iops,
    metric: 'read_io_b',
    label: 'Read IO',
    longLabel: 'Read IO BE',
    color: Color.metric.read
  },
  write_io_b: {
    ...metricTypes.iops,
    metric: 'write_io_b',
    label: 'Write IO',
    longLabel: 'Write IO BE',
    color: Color.metric.write
  },
  un_read_io: {
    ...metricTypes.iops,
    metric: 'un_read_io',
    label: 'Unaligned IO Read',
    color: Color.metric.read
  },
  un_write_io: {
    ...metricTypes.iops,
    metric: 'un_write_io',
    label: 'Unaligned IO Write',
    color: Color.metric.write
  },
  io_pending: {
    ...metricTypes.iops,
    metric: 'io_pending',
    label: 'IO Pending',
    color: Color.metric.read
  },
  data_rate: {
    ...metricTypes.throughput,
    metric: 'data_rate',
    label: 'Data',
    color: Color.metric.read
  },
  read: {
    ...metricTypes.throughput,
    metric: 'read',
    label: 'Read',
    longLabel: 'Data Read',
    color: Color.metric.read
  },
  write: {
    ...metricTypes.throughput,
    metric: 'write',
    label: 'Write',
    longLabel: 'Data Write',
    color: Color.metric.write
  },
  data_rate_b: {
    ...metricTypes.throughput,
    metric: 'data_rate_b',
    label: 'Data Rate',
    longLabel: 'Data rate BE',
    color: Color.palette.redDark
  },
  read_b: {
    ...metricTypes.throughput,
    metric: 'read_b',
    label: 'Read',
    longLabel: "Read BE",
    color: Color.metric.read
  },
  write_b: {
    ...metricTypes.throughput,
    metric: 'write_b',
    label: 'Write',
    longLabel: 'Write BE',
    color: Color.metric.write
  },
  resp_t: {
    ...metricTypes.latency,
    metric: 'resp_t',
    label: 'Latency',
    color: Color.palette.redDark
  },
  resp_t_r: {
    ...metricTypes.latency,
    metric: 'resp_t_r',
    label: 'Latency Read',
    color: Color.metric.read
  },
  resp_t_w: {
    ...metricTypes.latency,
    metric: 'resp_t_w',
    label: 'Latency Write',
    color: Color.metric.write
  },
  resp_t_b: {
    ...metricTypes.latency,
    metric: 'resp_t_b',
    label: 'Latency BE',
    color: Color.palette.redDark
  },
  resp_t_r_b: {
    ...metricTypes.latency,
    metric: 'resp_t_r_b',
    label: 'Latency Read BE',
    color: Color.metric.read
  },
  resp_t_w_b: {
    ...metricTypes.latency,
    metric: 'resp_t_w_b',
    label: 'Latency Write BE',
    color: Color.metric.write
  },
  resp_t_commit: {
    ...metricTypes.latency,
    metric: 'commit_resp_t',
    label: 'Latency commit',
    color: Color.palette.blue
  },
  resp_t_submit: {
    ...metricTypes.latency,
    metric: 'submit_resp_t',
    label: 'Latency submit',
    color: Color.palette.greenDark
  },
  resp_t_throt: {
    ...metricTypes.latency,
    metric: 'throttle_resp_t',
    label: 'Latency throttle',
    color: Color.palette.green
  },
  resp_t_get: {
    ...metricTypes.latency,
    metric: 'get_resp_t',
    label: 'Latency get',
    color: Color.palette.red
  },
  get_resp_t: {
    ...metricTypes.latency,
    metric: 'get_resp_t',
    label: 'Latency GET',
    color: Color.metric.read
  },
  put_resp_t: {
    ...metricTypes.latency,
    metric: 'put_resp_t',
    label: 'Latency PUT',
    color: Color.metric.write
  },
  post_resp_t: {
    ...metricTypes.latency,
    metric: 'post_resp_t',
    label: 'Latency POST',
    color: Color.metric.write
  },
  unknown_resp_t: {
    ...metricTypes.latency,
    metric: 'unknown_resp_t',
    label: 'Latency Unknown',
    color: Color.metric.read
  },
  delete_resp_t: {
    ...metricTypes.latency,
    metric: 'delete_resp_t',
    label: 'Latency DELETE',
    color: Color.metric.read
  },
  resp_t_sync: {
    ...metricTypes.latency,
    metric: 'sync_resp_t',
    label: 'Latency sync',
    color: Color.palette.blue
  },
  resp_t_reply: {
    ...metricTypes.latency,
    metric: 'reply_resp_t',
    label: 'Reply',
    color: Color.palette.red
  },
  resp_t_jflush: {
    ...metricTypes.latency,
    metric: 'jflush_resp_t',
    label: 'Journaler flush',
    color: Color.palette.green
  },
  resp_t_open: {
    ...metricTypes.latency,
    metric: 'open_resp_t',
    label: 'Open',
    color: Color.palette.red
  },
  resp_t_rename: {
    ...metricTypes.latency,
    metric: 'rename_resp_t',
    label: 'Rename',
    color: Color.palette.blueDark
  },
  resp_t_create: {
    ...metricTypes.latency,
    metric: 'create_resp_t',
    label: 'Create',
    color: Color.palette.greenDark
  },
  resp_t_mknode: {
    ...metricTypes.latency,
    metric: 'mknode_resp_t',
    label: 'Make node',
    color: Color.palette.green
  },
  resp_t_gflock: {
    ...metricTypes.latency,
    metric: 'gflock_resp_t',
    label: 'Get file lock',
    color: Color.palette.orange
  },
  resp_t_getattr: {
    ...metricTypes.latency,
    metric: 'resp_t_getattr',
    label: 'Get attribute',
    color: Color.palette.blueLight
  },
  resp_t_sattr: {
    ...metricTypes.latency,
    metric: 'sattr_resp_t',
    label: 'Set attribute',
    color: Color.palette.green
  },
  resp_t_mkdir: {
    ...metricTypes.latency,
    metric: 'mkdir_resp_t',
    label: 'Make',
    color: Color.palette.red
  },
  resp_t_readdir: {
    ...metricTypes.latency,
    metric: 'readdir_resp_t',
    label: 'Read',
    color: Color.palette.blueDark
  },
  resp_t_rmdir: {
    ...metricTypes.latency,
    metric: 'rmdir_resp_t',
    label: 'Remove',
    color: Color.palette.green
  },
  other_resp_t: {
    ...metricTypes.latency,
    metric: 'other_resp_t',
    label: 'Latency Other',
    color: Color.metric.read
  },
  cache_hit: {
    metric: 'cache_hit',
    label: 'Cache hit',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks,
    color: Color.metric.read
  },
  cache_miss: {
    metric: 'cache_miss',
    label: 'Cache miss',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks,
    color: Color.metric.read
  },
  cache_hit_k: {
    metric: 'cache_hit_keystone',
    label: 'Keystone hit',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks,
    color: Color.metric.read
  },
  cache_miss_k: {
    metric: 'cache_miss_keystone',
    label: 'Keystone miss',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks,
    color: Color.metric.read
  },
  cache_size: {
    metric: 'cache_size',
    label: 'Cache Size',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.read
  },
  cache_hit_ratio: {
    metric: 'cache_hit_ratio',
    label: 'Cache hit ratio',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.read
  },
  cache_prefetch_hit: {
    metric: 'cache_prefetch_hit',
    label: 'Cache pre fetch hit',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks,
    color: Color.metric.read
  },
  cache_prefetch_miss: {
    metric: 'cache_prefetch_miss',
    label: 'Cache pre fetch miss',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks,
    color: Color.metric.read
  },
  cache_l2_size: {
    metric: 'cache_l2_size',
    label: 'L2 Cache Size',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.read
  },
  cache_l2_read: {
    metric: 'cache_l2_read',
    label: 'L2 Cache Read',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
    color: Color.metric.read,
  },
  cache_l2_write: {
    metric: 'cache_l2_write',
    label: 'L2 Cache Write',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
    color: Color.metric.write,
  },
  r_cache_hit: {
    metric: 'r_cache_hit',
    label: 'Read Cache Hit',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.read
  },
  w_cache_hit: {
    metric: 'w_cache_hit',
    label: 'Write Cache Hit',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.write
  },
  cache_usage: {
    metric: 'cache_usage',
    label: 'Cache Usage',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.redDark
  },
  r_cache_usage: {
    metric: 'r_cache_usage',
    label: 'Read Cache Usage',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.write
  },
  w_cache_usage: {
    metric: 'w_cache_usage',
    label: 'Write Cache Usage',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.read
  },
  cache_dirty: {
    metric: 'cache_dirty',
    label: 'Cache Dirty Data',
    longLabel: 'Write cache data not yet flushed to disk',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.write
  },
  cache_usage_percent: {
    metric: 'cache_usage_percent',
    label: 'Cache Usage',
    longLabel: "Cache Usage",
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.palette.redDark
  },
  r_cache_usage_percent: {
    metric: 'r_cache_usage_percent',
    label: 'Cache Read Usage',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.read
  },
  w_cache_usage_percent: {
    metric: 'w_cache_usage_percent',
    label: 'Cache Write Usage',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.write
  },
  r_cache_miss_sec: {
    metric: 'r_cache_miss_sec',
    label: 'Block Cache Read Misses Misses/s',
    unit: UNIT.misses_per_second,
    shortcut: SHORTCUT.misses_per_second,
    color: Color.metric.read
  },
  w_cache_miss_sec: {
    metric: 'w_cache_miss_sec',
    label: 'Block Cache Write Misses Misses/s',
    unit: UNIT.misses_per_second,
    shortcut: SHORTCUT.misses_per_second,
    color: Color.metric.write
  },
  r_cache_hit_sec: {
    metric: 'r_cache_hit_sec',
    label: 'Block Cache Read Hits Hits/s',
    unit: UNIT.hits_per_second,
    shortcut: SHORTCUT.hits_per_second,
    color: Color.palette.red
  },
  w_cache_hit_sec: {
    metric: 'w_cache_hit_sec',
    label: 'Block Cache Write Hits Hits/s',
    unit: UNIT.hits_per_second,
    shortcut: SHORTCUT.hits_per_second,
    color: Color.palette.blue
  },
  block_size: {
    ...metricTypes.block_size,
    metric: 'block_size',
    label: 'Block Size',
    color: Color.metric.read,
  },
  block_size_r: {
    ...metricTypes.block_size,
    metric: 'block_size_r',
    label: 'Block Size Read',
    color: Color.metric.read
  },
  block_size_w: {
    ...metricTypes.block_size,
    metric: 'block_size_w',
    label: 'Block Size Write',
    color: Color.metric.write
  },
  block_size_b: {
    ...metricTypes.block_size,
    metric: 'block_size_b',
    label: 'Block Size back-end',
    color: Color.metric.read,
  },
  block_size_r_b: {
    ...metricTypes.block_size,
    metric: 'block_size_r_b',
    label: 'Block Size Read back-end',
    color: Color.metric.read
  },
  block_size_w_b: {
    ...metricTypes.block_size,
    metric: 'block_size_w_b',
    label: 'Block Size Write back-end',
    color: Color.metric.write
  },
  sum_io: {
    ...metricTypes.iops,
    metric: 'sum_io',
    label: 'IO Sum',
    color: Color.palette.redDark
  },
  cpu_system: {
    ...metricTypes.percent,
    metric: 'cpu_system',
    label: 'System',
    longLabel: 'CPU System',
    color: Color.metric.read
  },
  cpu_busy: {
    ...metricTypes.percent,
    metric: 'cpu_busy',
    label: 'Busy',
    color: Color.palette.redDark
  },
  cpu_user: {
    ...metricTypes.percent,
    metric: 'cpu_user',
    label: 'User',
    longLabel: 'CPU User',
    color: Color.metric.read
  },
  cpu_used: {
    ...metricTypes.percent,
    metric: 'cpu_used',
    label: 'Used',
    longLabel: 'CPU Used',
    color: Color.metric.read
  },
  cpu_wait: {
    ...metricTypes.percent,
    metric: 'cpu_wait',
    longLabel: 'CPU Wait',
    label: 'Wait',
    color: Color.metric.read
  },
  cpu_idle: {
    ...metricTypes.percent,
    metric: 'cpu_idle',
    label: 'Idle',
    longLabel: 'CPU Idle',
    color: Color.metric.read,
  },
  cpu_other: {
    ...metricTypes.percent,
    metric: 'cpu_other',
    label: 'Other',
    longLabel: 'CPU Other',
    color: Color.metric.read,
  },
  cpu_compress: {
    ...metricTypes.percent,
    metric: 'cpu_compress',
    label: 'Compress',
    longLabel: 'CPU Compress',
    color: Color.metric.read,
  },
  cpu_steal: {
    ...metricTypes.percent,
    metric: 'cpu_steal',
    longLabel: 'CPU Steal',
    label: 'Steal',
    color: Color.metric.read,
  },
  cpu_softirq: {
    ...metricTypes.percent,
    metric: 'cpu_softirq',
    longLabel: 'CPU Softirq',
    label: 'Softirq',
    color: Color.metric.read,
  },
  cpu_interrupt: {
    ...metricTypes.percent,
    metric: 'cpu_interrupt',
    longLabel: 'CPU Interrupt',
    label: 'Interrupt',
    color: Color.metric.read,
  },
  cpu_nice: {
    ...metricTypes.percent,
    metric: 'cpu_nice',
    longLabel: 'CPU Nice',
    label: 'Nice',
    color: Color.metric.read,
  },
  cpu_hiq: {
    ...metricTypes.percent,
    metric: 'cpu_hiq',
    longLabel: 'CPU Hiq',
    label: 'Hiq',
    color: Color.metric.read,
  },
  cpu_siq: {
    ...metricTypes.percent,
    metric: 'cpu_siq',
    longLabel: 'CPU Siq',
    label: 'Siq',
    color: Color.metric.read,
  },
  cpu_iowait: {
    ...metricTypes.percent,
    metric: 'cpu_iowait',
    longLabel: 'CPU Iowait',
    label: 'iowait',
    color: Color.metric.read,
  },
  cpu_load_1m: {
    ...metricTypes.load,
    metric: 'cpu_load_1m',
    longLabel: 'Load in one-minute averages',
    label: 'Load 1m',
    color: Color.metric.read,
  },
  cpu_load_5m: {
    ...metricTypes.load,
    metric: 'cpu_load_5m',
    longLabel: 'Load in five-minute averages',
    label: 'Load 5m',
    color: Color.metric.read,
  },
  cpu_gpu_util_percent: {
    ...metricTypes.percent,
    metric: 'gpu_util_percent',
    longLabel: 'Total',
    label: 'Total',
    color: Color.metric.total,
  },
  cpu_mfb_load: {
    ...metricTypes.percent,
    metric: 'cpu_mfb_load',
    label: 'MFB Load',
    longLabel: 'CPU MFB Load',
    color: Color.metric.read,
  },
  cpu_mmb_load: {
    ...metricTypes.percent,
    metric: 'cpu_mmb_load',
    label: 'MMB Load',
    longLabel: 'CPU MMB Load',
    color: Color.metric.read,
  },
  compression_saving: {
    ...metricTypes.capacity_volume,
    metric: 'compression_saving',
    label: 'Compression',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.redDark
  },
  dedupe_saving: {
    ...metricTypes.capacity_volume,
    metric: 'dedupe_saving',
    label: 'Deduplication',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.redDark
  },
  dedupe_saving_percent: {
    metric: 'dedupe_saving_percent',
    label: 'Deduplication',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  total_saving: {
    metric: 'total_saving',
    label: 'Total Savings',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  ops_rate: {
    ...metricTypes.ops,
    metric: 'ops_rate',
    label: 'OPS Rate',
    longLabel: "OPS Rate",
    color: Color.palette.redDark
  },
  disk_resp_t_w: {
    ...metricTypes.latency,
    metric: 'disk_resp_t_w',
    label: 'Disk Write Latency',
    color: Color.metric.write,
  },
  disk_stripe_resp_t_w: {
    ...metricTypes.latency,
    metric: 'disk_stripe_resp_t_w',
    label: 'Disk Stripe Write Latency',
    color: Color.metric.write,
  },
  disk_resp_t_r: {
    ...metricTypes.latency,
    metric: 'disk_resp_t_r',
    label: 'Disk Read Latency',
    color: Color.metric.read,
  },
  disk_resp_t: {
    ...metricTypes.latency,
    metric: 'disk_resp_t',
    label: 'Disk Latency',
    color: Color.metric.read,
  },
  port_resp_t_w: {
    ...metricTypes.latency,
    metric: 'port_resp_t_w',
    label: 'Port Write Latency',
    color: Color.metric.write,
  },
  port_resp_t_r: {
    ...metricTypes.latency,
    metric: 'port_resp_t_r',
    label: 'Port Read Latency',
    color: Color.metric.read,
  },
  port_resp_t: {
    ...metricTypes.latency,
    metric: 'port_resp_t',
    label: 'Port Latency',
    color: Color.metric.read,
  },
  read_ops: {
    ...metricTypes.ops,
    metric: 'read_ops',
    label: 'OPS Read',
    color: Color.metric.read
  },
  write_ops: {
    ...metricTypes.ops,
    metric: 'write_ops',
    label: 'OPS Write',
    color: Color.metric.write
  },
  other_ops_rate: {
    metric: 'other_ops_rate',
    label: 'OPS Other',
    unit: UNIT.OPS, //ops_per_second
    shortcut: SHORTCUT.OPS, //ops_per_second
    defaultPrecision: 0,
    color: Color.palette.greenDark
  },
  nfs_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs_ops_rate',
    label: 'NFS OPS Rate',
    color: Color.palette.redDark
  },
  nfs_other_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs_other_ops_rate',
    label: 'NFS Other OPS Rate',
    color: Color.palette.brown
  },
  nfs_read_ops: {
    ...metricTypes.ops,
    metric: 'nfs_read_ops',
    label: 'NFS OPS Read',
    color: Color.metric.read,
  },
  nfs_write_ops: {
    ...metricTypes.ops,
    metric: 'nfs_write_ops',
    label: 'NFS OPS Write',
    color: Color.metric.write,
  },
  cifs_ops_rate: {
    ...metricTypes.ops,
    metric: 'cifs_ops_rate',
    label: 'CIFS OPS Rate',
    color: Color.metric.read,
  },
  cifs_other_ops_rate: {
    ...metricTypes.ops,
    metric: 'cifs_other_ops_rate',
    label: 'CIFS Other OPS Rate',
    color: Color.metric.read,
  },
  cifs_read_ops: {
    ...metricTypes.ops,
    metric: 'cifs_read_ops',
    label: 'CIFS OPS Read',
    color: Color.metric.read,
  },
  cifs_write_ops: {
    ...metricTypes.ops,
    metric: 'cifs_write_ops',
    label: 'CIFS OPS Write',
    color: Color.metric.write
  },
  nfs_read_io: {
    ...metricTypes.iops, // powerstore returns in iops for nfs
    metric: 'nfs_read_io',
    label: 'NFS IO Read',
    color: Color.metric.read,
  },
  nfs_write_io: {
    ...metricTypes.iops, // powerstore returns in iops for nfs
    metric: 'nfs_write_io',
    label: 'NFS IO Write',
    color: Color.metric.write,
  },
  nfs_read: {
    ...metricTypes.throughput,
    metric: 'nfs_read',
    label: 'NFS Data Read',
    color: Color.metric.read,
  },
  nfs_write: {
    ...metricTypes.throughput,
    metric: 'nfs_write',
    label: 'NFS Data Write',
    color: Color.metric.write
  },
  nfs_data_rate: {
    ...metricTypes.throughput,
    metric: 'nfs_data_rate',
    label: 'NFS Data Rate',
    color: Color.metric.read,
  },
  nfs_resp_t: {
    ...metricTypes.latency,
    metric: 'nfs_resp_t',
    label: 'NFS Latency',
    color: Color.metric.read,
  },
  nfs_resp_t_r: {
    ...metricTypes.latency,
    metric: 'nfs_resp_t_r',
    label: 'NFS Latency Read',
    color: Color.metric.read,
  },
  nfs_resp_t_w: {
    ...metricTypes.latency,
    metric: 'nfs_resp_t_w',
    label: 'NFS Latency Write',
    color: Color.metric.write,
  },
  cifs_resp_t: {
    ...metricTypes.latency,
    metric: 'cifs_resp_t',
    label: 'CIFS Latency',
    color: Color.metric.read,
  },
  cifs_resp_t_r: {
    ...metricTypes.latency,
    metric: 'cifs_resp_t_r',
    label: 'CIFS Latency Read',
    color: Color.metric.read,
  },
  cifs_resp_t_w: {
    ...metricTypes.latency,
    metric: 'cifs_resp_t_w',
    label: 'CIFS Latency write',
    color: Color.metric.write,
  },
  cifs_read: {
    ...metricTypes.throughput,
    metric: 'cifs_read',
    label: 'CIFS Data Read',
    color: Color.metric.read,
  },
  cifs_write: {
    ...metricTypes.throughput,
    metric: 'cifs_write',
    label: 'CIFS Data Write',
    color: Color.metric.write,
  },
  cifs_data_rate: {
    ...metricTypes.throughput,
    metric: 'cifs_data_rate',
    label: 'CIFS Data Rate',
    color: Color.metric.read,
  },
  nfs4_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs4_ops_rate',
    label: 'NFS4 OPS Rate',
    color: Color.metric.read,
  },
  smb_read_ops: {
    ...metricTypes.ops,
    metric: 'smb_read_ops',
    label: 'SMB Read OPS',
    color: Color.metric.read,
  },
  smb_write_ops: {
    ...metricTypes.ops,
    metric: 'smb_write_ops',
    label: 'SMB Write OPS',
    color: Color.metric.write,
  },
  smb_ops_rate: {
    ...metricTypes.ops,
    metric: 'smb_ops_rate',
    label: 'SMB OPS Rate',
    color: Color.metric.read,
  },
  smb_read_io: {
    ...metricTypes.iops, // powerstore returns in iops for smb
    metric: 'smb_read_io',
    label: 'SMB IO Read',
    color: Color.metric.read,
  },
  smb_write_io: {
    ...metricTypes.iops, // powerstore returns in iops for smb
    metric: 'smb_write_io',
    label: 'SMB IO Write',
    color: Color.metric.write,
  },
  smb_read: {
    ...metricTypes.throughput,
    metric: 'smb_read',
    label: 'SMB Data Read',
    color: Color.metric.read,
  },
  smb_write: {
    ...metricTypes.throughput,
    metric: 'smb_write',
    label: 'SMB Data Write',
    color: Color.metric.write,
  },
  smb_data_rate: {
    ...metricTypes.throughput,
    metric: 'smb_data_rate',
    label: 'SMB Data Rate',
    color: Color.metric.read,
  },
  smb_resp_t_r: {
    ...metricTypes.latency,
    metric: 'smb_resp_t_r',
    label: 'SMB Latency Read',
    color: Color.metric.read,
  },
  smb_resp_t_w: {
    ...metricTypes.latency,
    metric: 'smb_resp_t_w',
    label: 'SMB Latency Write',
    color: Color.metric.write,
  },
  smb_resp_t: {
    ...metricTypes.latency,
    metric: 'smb_resp_t',
    label: 'SMB Latency',
    color: Color.metric.read,
  },
  smb1_ops_rate: {
    ...metricTypes.ops,
    metric: 'smb1_ops_rate',
    label: 'SMB1 OPS Rate',
    color: Color.metric.read,
  },
  smb2_ops_rate: {
    ...metricTypes.ops,
    metric: 'smb2_ops_rate',
    label: 'SMB2 OPS Rate',
    color: Color.metric.read,
  },
  s3_read_ops: {
    ...metricTypes.ops,
    metric: 's3_read_ops',
    label: 'S3 Read OPS',
    color: Color.metric.read,
  },
  s3_write_ops: {
    ...metricTypes.ops,
    metric: 's3_write_ops',
    label: 'S3 Write OPS',
    color: Color.metric.write,
  },
  s3_ops_rate: {
    ...metricTypes.ops,
    metric: 's3_ops_rate',
    label: 'S3 OPS Rate',
    color: Color.metric.read,
  },
  s3_resp_t_r: {
    ...metricTypes.latency,
    metric: 's3_resp_t_r',
    label: 'S3 Latency Read',
    color: Color.metric.read,
  },
  s3_resp_t_w: {
    ...metricTypes.latency,
    metric: 's3_resp_t_w',
    label: 'S3 Latency Write',
    color: Color.metric.write,
  },
  s3_resp_t: {
    ...metricTypes.latency,
    metric: 's3_resp_t',
    label: 'S3 Latency',
    color: Color.metric.read,
  },
  loss_sig: {
    metric: 'loss_sig',
    label: 'Loss Signal',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.metric.read,
  },
  loss_sync: {
    metric: 'loss_sync',
    label: 'Loss Sync',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.palette.redDark
  },
  link_fail: {
    metric: 'link_fail',
    label: 'Link Failure',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.palette.redDark
  },
  buffer_error: {
    metric: 'buffer_error',
    label: 'Buffer Error',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.palette.redDark
  },
  crc: {
    metric: 'crc',
    label: 'CRC Errors',
    unit: UNIT.crc_errors_per_second,
    shortcut: SHORTCUT.crc_errors_per_second,
    color: Color.palette.redDark
  },
  buffer_zero_r: {
    metric: 'buffer_zero_r',
    label: 'Buffer Zero read',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    //color: Color.palette.redDark
  },
  buffer_zero_w: {
    metric: 'buffer_zero_w',
    label: 'Buffer Zero write',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    //color: Color.palette.redDark
  },
  b2b: {
    metric: 'b2b',
    label: 'B2B',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.read,
  },
  write_pending_percent: {
    metric: 'write_pending_percent',
    label: 'Write Pending',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  temperature: {
    metric: 'temperature',
    label: 'Temperature',
    unit: UNIT.temperature,
    shortcut: SHORTCUT.temperature,
    color: Color.palette.redDark
  },
  replication_rate: {
    ...metricTypes.throughput,
    metric: 'replication_rate',
    label: 'Replication',
    longLabel: 'Replication Rate',
    color: Color.metric.read
  },
  read_replication: {
    ...metricTypes.throughput,
    metric: 'read_replication',
    label: 'Read Replicaton',
    color: Color.metric.read,
  },
  write_replication: {
    ...metricTypes.throughput,
    metric: 'write_replication',
    label: 'Write Replicaton',
    color: Color.metric.write
  },
  copy_job_read: {
    ...metricTypes.throughput,
    metric: 'copy_job_read',
    label: 'Read Copy Job',
    color: Color.metric.read
  },
  copy_job_write: {
    ...metricTypes.throughput,
    metric: 'copy_job_write',
    label: 'Write Copy Job',
    color: Color.metric.write
  },
  data_job_read: {
    ...metricTypes.throughput,
    metric: 'data_job_read',
    label: 'Read Data Job',
    color: Color.metric.read
  },
  data_job_write: {
    ...metricTypes.throughput,
    metric: 'data_job_write',
    label: 'Write Data Job',
    color: Color.metric.write
  },
  sync: {
    metric: 'submit_transaction_sync',
    label: 'Transaction sync',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.blue
  },
  submit: {
    metric: 'submit_transaction',
    label: 'Transaction submit',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.green
  },
  get: {
    metric: 'get',
    label: 'Get',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.red
  },
  get_size: {
    metric: 'get_b',
    label: 'Get size',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  put: {
    metric: 'put',
    label: 'Put',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.red
  },
  put_size: {
    metric: 'put_b',
    label: 'Put size',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  stream_rate: {
    metric: 'stream_rate',
    label: 'Stream Rate',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.read
  },
  stream_write_replication: {
    metric: 'stream_write_replication',
    label: 'Stream Write Repl Rate',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.write
  },
  stream_read_replication: {
    ...metricTypes.throughput,
    metric: 'stream_read_replication',
    label: 'Stream Read Repl Rate',
    color: Color.metric.read
  },
  stream_replication_rate: {
    ...metricTypes.throughput,
    metric: 'stream_replication_rate',
    label: 'Stream Repl Rate',
    color: Color.metric.read
  },
  stream_job_rate: {
    metric: 'stream_job_rate',
    label: 'Stream Job Rate',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
  },
  logical_data_read: {
    ...metricTypes.throughput,
    metric: 'logical_data_read',
    label: 'Logical Read',
  },
  logical_data_write: {
    ...metricTypes.throughput,
    metric: 'logical_data_write',
    label: 'Logical Write',
  },
  logical_data_rate: {
    ...metricTypes.throughput,
    metric: 'logical_data_rate',
    label: 'Logical Data Rate',
  },
  logical_copy_job_read: {
    ...metricTypes.throughput,
    metric: 'logical_copy_job_read',
    label: 'Logical Copy Read',
    color: Color.metric.read
  },
  logical_copy_job_write: {
    ...metricTypes.throughput,
    metric: 'logical_copy_job_write',
    label: 'Logical Copy Write',
    color: Color.metric.write
  },
  logical_data_job_read: {
    ...metricTypes.throughput,
    metric: 'logical_data_job_read',
    label: 'Logical Data Read',
    color: Color.metric.read
  },
  logical_data_job_write: {
    ...metricTypes.throughput,
    metric: 'logical_data_job_write',
    label: 'Logical Data Write',
    color: Color.metric.write
  },
  //iowait: { -> cpu_iowait
  //  metric: 'iowait',
  //  label: 'Io Wait',
  //  unit: UNIT.percent,
  //  shortcut: SHORTCUT.percent,
  //},
  system_memory_total: {
    ...metricTypes.memory,
    metric: 'system_memory_total',
    label: 'Total',
    longLabel: 'Memory System Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.total
  },
  system_memory_used: {
    ...metricTypes.memory,
    metric: 'system_memory_used',
    label: 'Used',
    longLabel: 'Memory System Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  onheap_memory_total: {
    ...metricTypes.memory,
    metric: 'onheap_memory_total',
    label: 'Total',
    longLabel: "Memory Onheap Total",
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.total

  },
  onheap_memory_used: {
    ...metricTypes.memory,
    metric: 'onheap_onheap_used',
    label: 'Used',
    longLabel: 'Memory On-heap Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  offheap_memory_total: {
    ...metricTypes.memory,
    metric: 'offheap_memory_total',
    label: 'Total',
    longLabel: 'Memory Off-heap total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.black

  },
  offheap_memory_used: {
    ...metricTypes.memory,
    metric: 'offheap_memory_used',
    label: 'Used',
    longLabel: 'Memory Off-heap Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  memory_used: {
    ...metricTypes.memory,
    metric: 'memory_used',
    label: 'Used',
    longLabel: 'Memory Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  memory_free: {
    ...metricTypes.memory,
    metric: 'memory_free',
    label: 'Free',
    longLabel: 'Memory Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.green
  },
  memory_total: {
    ...metricTypes.memory,
    metric: 'memory_total',
    label: 'Total',
    longLabel: 'Memory Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  memory_cached: {
    ...metricTypes.memory,
    metric: 'memory_cached',
    label: 'Cached',
    longLabel: 'Memory Cached',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.cyan
  },
  memory_buffer: {
    ...metricTypes.memory,
    metric: 'memory_buffer',
    label: 'Buffer',
    longLabel: 'Memory Buffer',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.blue
  },
  memory_reserved: {
    ...metricTypes.memory,
    metric: 'memory_reserved',
    label: 'Reserved',
    longLabel: 'Memory Reserverd',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.black
  },
  memory_active: {
    ...metricTypes.memory,
    metric: 'memory_active',
    label: 'Active',
    longLabel: 'Memory Active',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.redDark
  },
  memory_inactive: {
    ...metricTypes.memory,
    metric: 'memory_inactive',
    label: 'Inactive',
    longLabel: 'Memory Inactive',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.blueDark
  },
  memory_laundry: {
    ...metricTypes.memory,
    metric: 'memory_laundry',
    label: 'Laundry',
    longLabel: 'Memory Laundry',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.orange
  },
  memory_wired: {
    ...metricTypes.memory,
    metric: 'memory_wired',
    label: 'Wired',
    longLabel: 'Memory Wired',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.brown,
  },
  memory_cache: {
    ...metricTypes.memory,
    metric: 'memory_cache',
    label: 'Cache',
    longLabel: 'Memory Cache',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.blueLight
  },
  memory_other: {
    ...metricTypes.memory,
    metric: 'memory_other',
    label: 'Reserved',
    longLabel: 'Memory Reserved',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.gray
  },
  memory_gpu_util_percent: {
    metric: 'memory_gpu_util_percent',
    label: 'Memory Util GPU %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.palette.totalBlue
  },
  memory_gpu_free: {
    metric: 'memory_gpu_free',
    label: 'Memory Free GPU %',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.green
  },
  memory_gpu_used: {
    metric: 'memory_gpu_used',
    label: 'Memory Used GPU %',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.totalRed
  },
  memory_gpu_total: {
    metric: 'memory_gpu_total',
    label: 'Memory Total GPU %',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.black
  },
  memory_util_percent: {
    metric: 'memory_util_percent',
    label: 'Memory Util',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.palette.totalBlue
  },
  memory_used_percent: {
    ...metricTypes.percent,
    metric: 'memory_used_percent',
    label: 'Memory Used',
    color: Color.palette.red
  },
  nvram_memory_total: {
    ...metricTypes.memory,
    metric: 'nvram_memory_total',
    label: 'Total',
    longLabel: "Memory NVRAM Total",
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.total
  },
  nvram_memory_used: {
    ...metricTypes.memory,
    metric: 'nvram_memory_used',
    label: 'Used',
    longLabel: 'Memory NVRAM Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  nvram_memory_free: {
    ...metricTypes.memory,
    metric: 'nvram_memory_free',
    label: 'Free',
    longLabel: 'Memory NVRAM Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.green
  },
  swap_out: {
    metric: 'swap_out',
    label: 'Swap Out',
    unit: UNIT.pages_per_second,
    shortcut: SHORTCUT.pages_per_second,
    color: Color.palette.red
  },
  swap_free: {
    metric: 'swap_free',
    label: 'Swap free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.green
  },
  swap_used: {
    metric: 'swap_used',
    label: 'Swap Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  utilization: {
    metric: 'utilization',
    label: 'Utilization',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.metric.read
  },
  read_error: {
    metric: 'read_error',
    label: 'Read Error',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.metric.read
  },
  write_error: {
    metric: 'write_error',
    label: 'Write Error',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.metric.write
  },
  error_rate: {
    metric: 'error_rate',
    label: 'Error Rate',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
    color: Color.metric.read
  },
  read_drop: {
    metric: 'read_drop',
    label: 'Read Drop',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
    color: Color.metric.read
  },
  write_drop: {
    metric: 'write_drop',
    label: 'Write Drop',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
    color: Color.metric.write
  },
  drop_rate: {
    metric: 'drop_rate',
    label: 'Drop Rate',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
    color: Color.metric.read
  },
  read_packet: {
    metric: 'read_packet',
    label: 'Read Packet',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  write_packet: {
    metric: 'write_packet',
    label: 'Write Packet',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  packet_rate: {
    metric: 'packet_rate',
    label: 'Packet Rate',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  error_packet_rate: {
    metric: 'error_packet_rate',
    label: 'Error Rate',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  error_packet_rx: {
    metric: 'error_packet_rx',
    label: 'Error Rx',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  error_packet_tx: {
    metric: 'error_packet_tx',
    label: 'Error Tx',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  drop_packet_rate: {
    metric: 'drop_packet_rate',
    label: 'Drop Packet Rate',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  drop_packet_rx: {
    metric: 'drop_packet_rx',
    label: 'Drop Packet RX',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  drop_packet_tx: {
    metric: 'drop_packet_tx',
    label: 'Drop Packet TX',
    unit: UNIT.packets_per_second,
    shortcut: SHORTCUT.packets_per_second,
  },
  local_write_io: {
    ...metricTypes.iops,
    metric: 'local_write_io',
    label: 'Local Write IO',
  },
  mirrored_write_io: {
    ...metricTypes.iops,
    metric: 'mirrored_write_io',
    label: 'Mirrored Write IO',
  },
  local_write: {
    ...metricTypes.throughput,
    metric: 'local_write',
    label: 'Local Write',
  },
  mirrored_write: {
    ...metricTypes.throughput,
    metric: 'mirrored_write',
    label: 'Mirrored Write',
  },
  local_resp_t_w: {
    ...metricTypes.latency,
    metric: 'local_resp_t_w',
    label: 'Local Latency Write',
  },
  mirrored_resp_t_w: {
    ...metricTypes.latency,
    metric: 'mirrored_resp_t_w',
    label: 'Mirrored Latency Write',
  },
  san_resp_t_r: {
    ...metricTypes.latency,
    metric: 'san_resp_t_r',
    label: 'SAN Latency Read',
  },
  san_local_resp_t_w: {
    ...metricTypes.latency,
    metric: 'san_local_resp_t_w',
    label: 'SAN Local Latency Write',
  },
  san_mirrored_resp_t_w: {
    ...metricTypes.latency,
    metric: 'san_mirrored_resp_t_w',
    label: 'SAN Mirrored Latency Write',
  },
  service_resp_t_r: {
    ...metricTypes.latency,
    metric: 'service_resp_t_r',
    label: 'Service Latency Read',
  },
  service_local_resp_t_w: {
    ...metricTypes.latency,
    metric: 'service_local_resp_t_w',
    label: 'Service Local Latency Write',
  },
  service_mirrored_resp_t_w: {
    ...metricTypes.latency,
    metric: 'service_mirrored_resp_t_w',
    label: 'Service Mirrored Latency Write',
  },
  queue_resp_t_r: {
    ...metricTypes.latency,
    metric: 'queue_resp_t_r',
    label: 'Queue Latency Read',
  },
  queue_local_resp_t_w: {
    ...metricTypes.latency,
    metric: 'queue_local_resp_t_w',
    label: 'Queue Local Latency Write',
  },
  queue_mirrored_resp_t_w: {
    ...metricTypes.latency,
    metric: 'queue_mirrored_resp_t_w',
    label: 'Queue Mirrored Latency Write',
  },
  san_resp_t_w: {
    ...metricTypes.latency,
    metric: 'san_resp_t_w',
    label: 'SAN Latency Write',
  },
  service_resp_t_w: {
    ...metricTypes.latency,
    metric: 'service_resp_t_w',
    label: 'Service Latency Write',
  },
  queue_resp_t_w: {
    ...metricTypes.latency,
    metric: 'queue_resp_t_w',
    label: 'Queue Latency Write',
  },
  w_cache_hit_io: {
    metric: 'w_cache_hit_io',
    label: 'Write Cache Hit IO',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  r_cache_hit_io: {
    metric: 'r_cache_hit_io',
    label: 'Read Cache Hit IO',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  initiator_io_rate: {
    ...metricTypes.iops,
    metric: 'initiator_io_rate',
    label: 'Initiator IO Rate',
  },
  initiator_data_rate: {
    ...metricTypes.throughput,
    metric: 'initiator_data_rate',
    label: 'Initiator Data Rate',
  },
  initiator_resp_t: {
    ...metricTypes.latency,
    metric: 'initiator_resp_t',
    label: 'Initiator Latency',
  },
  //Capacity section
  capacity_total: {
    ...metricTypes.capacity,
    metric: 'capacity_total',
    label: 'Total',
    longLabel: 'Capacity Total',
    color: Color.palette.black
  },
  capacity_used: {
    ...metricTypes.capacity,
    metric: 'capacity_used',
    label: 'Used',
    longLabel: 'Capacity Used',
    color: Color.palette.red
  },
  capacity_free: {
    ...metricTypes.capacity,
    metric: 'capacity_free',
    label: 'Free',
    longLabel: 'Capacity Free',
    color: Color.palette.green
  },
  capacity_reserved: {
    ...metricTypes.capacity,
    metric: 'capacity_reserved',
    label: 'Reserved',
    longLabel: 'Capacity Reserved',
    color: Color.palette.orange
  },
  capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'capacity_used_percent',
    label: 'Capacity Used',
    longLabel: 'Capacity Used %',
    color: Color.palette.redDark,
  },
  capacity_overallocation_percent: {
    ...metricTypes.percent,
    metric: 'capacity_overallocation_percent',
    label: 'Capacity Overallocation',
    longLabel: 'Capacity Overallocation %',
    maxY: true,
  },
  logical_capacity_total: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_total',
    label: 'Logical Total',
    longLabel: 'Logical Capacity Total',
    color: Color.palette.black
  },
  logical_capacity_used: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_used',
    label: 'Logical Used',
    longLabel: 'Logical Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  logical_capacity_free: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_free',
    label: 'Logical Free',
    longLabel: 'Logical Capacity Free',
    color: Color.palette.green
  },
  logical_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'logical_capacity_used_percent',
    label: 'Logical Used',
    longLabel: 'Logical Capacity Used %',
    color: Color.palette.redDark,
  },
  logical_capacity_provisioned: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_provisioned',
    label: 'Logical Provisioned',
    longLabel: 'Logical Provisioned Capacity',
  },
  logical_capacity_overprovisioned: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_overprovisioned',
    label: 'Logical Overprovisioned',
    longLabel: 'Logical Overprovisioned Capacity',
  },
  logical_capacity_real: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_real',
    label: 'Logical Real',
    longLabel: 'Logical Real Capacity',
    color: Color.palette.blue,
  },
  thin_saving_capacity: {
    ...metricTypes.capacity,
    metric: 'thin_saving_bytes',
    label: 'Thin Savings',
    longLabel: 'Thin Savings',
    color: Color.palette.green,
  },
  logical_capacity_used_before_reduction: {
    ...metricTypes.capacity,
    metric: 'logical_capacity_used_before_reduction',
    label: 'Before Reduction',
    longLabel: 'Used Capacity Before Reduction',
    color: Color.palette.orange,
  },
  child_pool_capacity_total: {
    ...metricTypes.capacity,
    metric: 'child_pool_capacity_total',
    label: 'Child Pool',
    longLabel: 'Child Pool Capacity',
    color: Color.palette.blue
  },
  physical_capacity_total: {
    ...metricTypes.capacity,
    metric: 'physical_capacity_total',
    label: 'Total',
    longLabel: 'Capacity Physical Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.total
  },
  physical_capacity_used: {
    ...metricTypes.capacity,
    metric: 'physical_capacity_used',
    label: 'Used',
    longLabel: 'Capacity Physical Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  physical_capacity_free: {
    ...metricTypes.capacity,
    metric: 'physical_capacity_free',
    label: 'Free',
    longLabel: 'Capacity Physical Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  effective_capacity_total: {
    ...metricTypes.capacity,
    metric: 'effective_capacity_total',
    label: 'Capacity Effective Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.metric.total
  },
  effective_capacity_used: {
    ...metricTypes.capacity,
    metric: 'effective_capacity_used',
    label: 'Capacity Effective Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  effective_capacity_free: {
    ...metricTypes.capacity,
    metric: 'effective_capacity_free',
    label: 'Capacity Effective Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  effective_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'effective_capacity_used_percent',
    label: 'Capacity Effective Used',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.palette.redDark,
  },
  format_reserved_capacity_used: {
    ...metricTypes.capacity,
    metric: 'format_reserved_capacity_used',
    label: 'Reserved',
    longLabel: 'Format Reserved Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  fmc_compression_saving: {
    metric: 'fmc_compression_saving',
    label: 'FMC Compression',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  fmc_compression_percent: {
    metric: 'fmc_compression_percent',
    label: 'FMC Compression',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  dkc_compression_saving: {
    metric: 'dkc_compression_saving',
    label: 'DKC Compression',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  dkc_compression_percent: {
    metric: 'dkc_compression_percent',
    label: 'DKC Compression %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  dkc_dedupe_saving: {
    metric: 'dkc_dedupe_saving',
    label: 'DKC Deduplication',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  dkc_dedupe_percent: {
    metric: 'dkc_dedupe_percent',
    label: 'DKC Deduplication',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  dkc_zpr_saving: {
    metric: 'dkc_zpr_saving',
    label: 'DKC ZPR',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  dkc_zpr_percent: {
    metric: 'dkc_zpr_percent',
    label: 'DKC ZPR',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  snapshot_capacity_used: {
    ...metricTypes.capacity,
    metric: 'snapshot_capacity_used',
    label: 'Snapshot',
    longLabel: "Snapshot Capacity Used",
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  snapshot_capacity_free: {
    ...metricTypes.capacity,
    metric: 'snapshot_capacity_free',
    label: 'Snapshot free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  snapshot_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'snapshot_capacity_used_percent',
    label: 'Snapshot Capacity Used %',
  },
  snapshot_reserve_used_percent: {
    ...metricTypes.percent,
    metric: 'snapshot_reserve_used_percent',
    label: 'Snapshot Reserve Used %',
  },
  capacity_data_in: {
    metric: 'capacity_data_in',
    label: 'Data In',
    longLabel: 'Capacity Data In',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  capacity_logical_usage: {
    metric: 'capacity_logical_usage',
    label: 'Logical Usage',
    longLabel: 'Capacity Logical Usage',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  capacity_data_written: {
    metric: 'capacity_data_written',
    label: 'Data Written',
    longLabel: 'Capacity Data Written',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  capacity_data_reduction: {
    metric: 'capacity_data_reduction',
    label: 'Data Reduction',
    longLabel: 'Capacity Data Reduction',
    unit: UNIT.multiples,
    shortcut: SHORTCUT.multiples,
  },
  capacity_storage_consumed: {
    metric: 'capacity_storage_consumed',
    label: 'Storage Consumed',
    longLabel: 'Capacity Storage Consumed',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  spare_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'spare_capacity_used_percent',
    label: 'Spare Used',
    // longLabel: 'Capacity Spare %',
  },
  capacity_allocated: {
    ...metricTypes.capacity,
    metric: 'capacity_allocated',
    label: 'Allocated',
    longLabel: 'Capacity Allocated'
  },
  capacity_failed: {
    ...metricTypes.capacity,
    metric: 'capacity_failed',
    label: 'Failed',
    longLabel: 'Capacity Failed',
  },
  user_capacity_allocated: {
    ...metricTypes.capacity,
    metric: 'user_capacity_allocated',
    label: 'Allocated User',
    longLabel: 'Capacity Allocated User'
  },
  snapshot_capacity_allocated: {
    ...metricTypes.capacity,
    metric: 'snapshot_capacity_allocated',
    label: 'Allocated Snapshot',
    longLabel: 'Capacity Allocated Snapshot'
  },
  user_capacity_total: {
    ...metricTypes.capacity,
    metric: 'user_capacity_total',
    label: 'Total',
    longLabel: 'Capacity User Total',
  },
  user_capacity_used: {
    ...metricTypes.capacity,
    metric: 'user_capacity_used',
    label: 'Used',
    longLabel: 'Capacity User Used'
  },
  user_capacity_free: {
    ...metricTypes.capacity,
    metric: 'user_capacity_free',
    label: 'Free',
    longLabel: 'Capacity User Free',
  },
  user_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'user_capacity_used_percent',
    label: 'Used User',
    longLabel: 'Capacity User Used',
  },
  sum_capacity_used: {
    ...metricTypes.capacity,
    metric: 'sum_capacity_used',
    label: 'Used Total',
    longLabel: 'Capacity Total Used',
  },
  sum_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'sum_capacity_used_percent',
    label: 'Used Total',
    longLabel: 'Capacity Total Used',
  },
  capacity_used_replication: {
    ...metricTypes.capacity,
    metric: 'capacity_used_replication',
    label: 'Used Replication',
    longLabel: 'Capacity Replication Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  capacity_used_data: {
    ...metricTypes.capacity,
    metric: 'capacity_used_data',
    label: 'Used Data',
    longLabel: 'Capacity Data Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  capacity_oversubscr: {
    ...metricTypes.capacity,
    metric: 'capacity_oversubscr',
    label: 'Oversubscription',
    longLabel: 'Capacity Oversubscription ',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  unused_capacity_total: {
    ...metricTypes.capacity,
    metric: 'unused_capacity_total',
    label: 'Unused',
    longLabel: 'Capacity Unused',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  spare_capacity_total: {
    ...metricTypes.capacity,
    metric: 'spare_capacity_total',
    label: 'Spare',
    longLabel: 'Capacity Spare',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  spare_capacity_used: {
    ...metricTypes.capacity,
    metric: 'spare_capacity_used',
    label: 'Spare Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  spare_capacity_free: {
    ...metricTypes.capacity,
    metric: 'spare_capacity_free',
    label: 'Spare Capacity Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.green
  },
  raw_capacity_used: {
    ...metricTypes.capacity,
    metric: 'raw_capacity_used',
    label: 'Used',
    longLabel: 'Raw Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  raw_capacity_free: {
    ...metricTypes.capacity,
    metric: 'raw_capacity_free',
    label: 'Free',
    unit: UNIT.bytes,
    longLabel: 'Raw Capacity Free',
    shortcut: SHORTCUT.bytes,
  },
  virtual_capacity_total: {
    ...metricTypes.capacity,
    metric: 'virtual_capacity_total',
    label: 'Virtual',
    longLabel: 'Capacity Virtual',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.brownDark
  },
  virtual_capacity_used: {
    ...metricTypes.capacity,
    metric: 'virtual_capacity_used',
    label: 'Used',
    longLabel: 'Capacity Virtual Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  virtual_capacity_free: {
    ...metricTypes.capacity,
    metric: 'virtual_capacity_free',
    label: 'Free',
    longLabel: 'Capacity Virtual Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  raw_capacity_total: {
    ...metricTypes.capacity,
    metric: 'raw_capacity_total',
    label: 'Total',
    longLabel: 'Raw Capacity Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.black
  },
  raw_raid_capacity_total: {
    ...metricTypes.capacity,
    metric: 'raw_raid_capacity_total',
    label: 'Total',
    longLabel: 'Raw Raid Capacity Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  raw_raid_capacity_used: {
    ...metricTypes.capacity,
    metric: 'raw_raid_capacity_used',
    label: 'Used',
    longLabel: 'Raw Raid Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.red
  },
  raw_raid_capacity_free: {
    ...metricTypes.capacity,
    metric: 'raw_raid_capacity_free',
    label: 'Free',
    longLabel: 'Raw Raid Capacity Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.green
  },
  raw_replication_capacity_used: {
    ...metricTypes.capacity,
    metric: 'raw_replication_capacity_used',
    label: 'Replication',
    longLabel: 'Raw Replication Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  raw_snapshot_capacity_used: {
    ...metricTypes.capacity,
    metric: 'raw_snapshot_capacity_used',
    label: 'Snapshot',
    longLabel: 'Raw Snapshot Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  raw_data_capacity_used: {
    ...metricTypes.capacity,
    metric: 'raw_data_capacity_used',
    label: 'Data',
    longLabel: 'Raw Data Capacity used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  raw_child_pool_capacity_used: {
    ...metricTypes.capacity,
    metric: 'raw_child_pool_capacity_used',
    label: 'Child Pool',
    longLabel: 'Raw Child Pool Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  metadata_capacity_used: {
    ...metricTypes.capacity,
    metric: 'metadata_capacity_used',
    label: 'Used',
    longLabel: 'Metadata Capacity Used',
  },
  metadata_capacity_free: {
    ...metricTypes.capacity,
    metric: 'metadata_capacity_free',
    label: 'Free',
    longLabel: 'Metadata Capacity Free',
  },
  metadata_capacity_total: {
    ...metricTypes.capacity,
    metric: 'metadata_capacity_total',
    label: 'Total',
    longLabel: 'Metadata Capacity Total',
  },
  metadata_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'metadata_capacity_used_percent',
    label: 'Metadata Used',
    longLabel: 'Metadata Capacity Used %',
    color: Color.palette.redDark,
  },
  metadata_resp_t: {
    ...metricTypes.latency,
    metric: 'metadata_resp_t',
    label: 'Metadata Latency',
    color: Color.metric.read,
  },
  format_raid_capacity_total: {
    ...metricTypes.capacity,
    metric: 'format_raid_capacity_total',
    label: 'Total',
    longLabel: 'Format Raid Capacity Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  format_raid_capacity_used: {
    ...metricTypes.capacity,
    metric: 'format_raid_capacity_used',
    label: 'Used',
    longLabel: 'Format Raid Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  format_raid_capacity_free: {
    ...metricTypes.capacity,
    metric: 'format_raid_capacity_free',
    label: 'Free',
    longLabel: 'Format Raid Capacity Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  format_replication_capacity_used: {
    ...metricTypes.capacity,
    metric: 'format_replication_capacity_used',
    label: 'Replication',
    longLabel: 'Format Replication Capacity Free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  format_snapshot_capacity_used: {
    ...metricTypes.capacity,
    metric: 'format_snapshot_capacity_used',
    label: 'Snapshot',
    longLabel: 'Format Snapshot Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  format_data_capacity_used: {
    ...metricTypes.capacity,
    metric: 'format_data_capacity_used',
    label: 'Data',
    longLabel: 'Format Data Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  format_child_pool_capacity_used: {
    ...metricTypes.capacity,
    metric: 'format_child_pool_capacity_used',
    label: 'Child Pool',
    longLabel: 'Format Child Pool Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  user_data_used: {
    ...metricTypes.capacity,
    metric: 'user_data_used',
    label: 'User Data Used',
    longLabel: 'Capacity Data User Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  tier1_capacity_total: {
    ...metricTypes.capacity,
    metric: 'tier1_capacity_total',
    label: 'Capacity Tier 1',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  tier0_capacity_total: {
    ...metricTypes.capacity,
    metric: 'tier0_capacity_total',
    label: 'Capacity Tier 0',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  tier2_capacity_total: {
    ...metricTypes.capacity,
    metric: 'tier2_capacity_total',
    label: 'Capacity Tier 2',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  reduction_involved_capacity_total: {
    metric: 'reduction_involved_capacity_total',
    label: 'Compression & Deduplication',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  replication_capacity_total: {
    ...metricTypes.capacity,
    metric: 'replication_capacity_total',
    label: 'Replication',
    longLabel: 'Replication Capacity Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  physical_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'physical_capacity_used_percent',
    label: 'Phys Capacity Used',
    longLabel: 'Phys Capacity Used %',
    color: Color.palette.redDark
  },
  thin_saving: {
    metric: 'thin_saving',
    label: 'Thin Provisioning',
    longLabel: 'Thin Provisioning %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  iscsi_resp_t: {
    metric: 'iscsi_resp_t',
    label: 'Latency',
    longLabel: 'iSCSI Latency',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  iscsi_resp_t_r: {
    metric: 'iscsi_resp_t_r',
    label: 'Latency read',
    longLabel: 'iSCSI Latency Read',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  iscsi_resp_t_w: {
    metric: 'iscsi_resp_t_w',
    label: 'Latency write',
    longLabel: 'iSCSI Latency Write',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  fc_resp_t: {
    metric: 'fc_resp_t',
    label: 'Latency',
    longLabel: 'FC Latency',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  fc_resp_t_r: {
    metric: 'fc_resp_t_r',
    label: 'Latency read',
    longLabel: 'FC Latency Read',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  fc_resp_t_w: {
    metric: 'fc_resp_t_w',
    label: 'Latency write',
    longLabel: 'FC Latency Write',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  rebalance_rate: {
    metric: 'rebalance_rate',
    label: 'Rebalance Rate',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
    color: Color.palette.redDark,
  },
  rebuild_rate: {
    metric: 'rebuild_rate',
    label: 'Rebuild Rate',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
    color: Color.palette.redDark,
  },
  rebalance_pending: {
    metric: 'rebalance_pending',
    label: 'Rebalance Pending Capacity',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.redDark,
  },
  rebuild_pending: {
    metric: 'rebuild_pending',
    label: 'Rebuild Pending Capacity',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
    color: Color.palette.redDark,
  },
  relocation_ops_rate: {
    metric: 'relocation_ops_rate',
    label: 'Relocation OPS Rate',
    unit: UNIT.OPS,
    shortcut: SHORTCUT.OPS,
  },
  reclaim_size: {
    metric: 'reclaim_size',
    label: 'Reclaim Size',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  replication_in: {
    metric: 'replication_in',
    label: 'Replication In',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  replication_out: {
    metric: 'replication_out',
    label: 'Replication Out',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  replication_total: {
    metric: 'replication_total',
    label: 'Replication Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  replication_lag: {
    metric: 'replication_lag',
    label: 'Replication Lag',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  replication_out_io: {
    ...metricTypes.iops,
    metric: 'replication_out_io',
    label: 'Replication IO Out',
  },
  replication_cycle_time: {
    metric: 'replication_cycle_time',
    label: 'Cycle Time',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  replication_resp_t: {
    metric: 'replication_resp_t',
    label: 'Replication Latency',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  replication_pending: {
    metric: 'replication_pending',
    label: 'Write Pending',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
  },
  replication_app_resp_t: {
    metric: 'replication_app_resp_t',
    label: 'Apply Latency',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  replication_in_resp_t: {
    metric: 'replication_in_resp_t',
    label: 'Replication In Latency',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  replication_out_resp_t: {
    metric: 'replication_out_resp_t',
    label: 'Replication Out Latency',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  replication_journal_total: {
    metric: 'replication_journal_total',
    label: 'Replication Journal Total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  replication_journal_used: {
    metric: 'repl_journal_used',
    label: 'Replication Journal Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  // housekeep_status: {
  //   metric: 'housekeep_status',
  //   label: 'Status',
  //   longLabel: 'Housekeep Status',
  //   unit: UNIT.status_in_running_or_not_running,
  //   shortcut: SHORTCUT.status_in_running_or_not_running,
  // },
  housekeep_pend_data: {
    metric: 'housekeep_pend_data',
    label: 'Pending Data',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  dedupe_ratio: {
    metric: 'dedupe_ratio',
    label: 'Dedupe Ratio',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
  },
  compaction_ratio: {
    metric: 'compaction_ratio',
    label: 'Compaction Ratio',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
  },
  compression_ratio: {
    metric: 'compression_ratio',
    label: 'Compression Ratio',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
  },
  sw_compression_ratio: {
    metric: 'sw_compression_ratio',
    label: 'SW Compression',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
  },
  sw_compression_saving: {
    metric: 'sw_compression_saving',
    label: 'SW Compression',
    longLabel: 'SW Compression savings %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  hw_compression_ratio: {
    metric: 'hw_compression_ratio',
    label: 'HW Compression',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
  },
  hw_compression_saving: {
    metric: 'hw_compression_saving',
    label: 'HW Compression',
    longLabel: 'HW Compression savings %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  disk_size: {
    ...metricTypes.capacity,
    metric: 'disk_size',
    label: 'Size On Disk',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  dedupe_ratio_percent: {
    metric: 'dedupe_ratio_percent',
    label: 'Ratio',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  network_rx: {
    ...metricTypes.throughput,
    metric: 'network_rx',
    label: 'In',
    longLabel: 'Network In',
  },
  network_tx: {
    ...metricTypes.throughput,
    metric: 'network_tx',
    label: 'Out',
    longLabel: 'Network Out',
  },
  network_rate: {
    ...metricTypes.throughput,
    metric: 'network_rate',
    label: 'Network',
  },
  network_rx_b: {
    ...metricTypes.throughput,
    metric: 'network_rx_b',
    label: 'In BE',
  },
  network_tx_b: {
    ...metricTypes.throughput,
    metric: 'network_tx_b',
    label: 'Out BE',
  },
  network_rate_b: {
    ...metricTypes.throughput,
    metric: 'network_rate_b',
    label: 'Network BE',
  },
  network_util: {
    metric: 'network_util',
    label: 'Net Util',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    defaultPrecision: 1
  },
  network_util_rx: {
    metric: 'network_util_rx',
    label: 'Util In',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    defaultPrecision: 1
  },
  network_util_tx: {
    metric: 'network_util_tx',
    label: 'Util Out',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    defaultPrecision: 1
  },
  phase: {
    metric: 'phase',
    label: 'Cleaning Phase',
    unit: UNIT.phase,
    shortcut: SHORTCUT.phase,
  },
  read_net: {
    metric: 'read_net',
    label: 'Read Net',
    unit: UNIT.net_per_second,
    shortcut: SHORTCUT.net_per_second,
  },
  write_net: {
    metric: 'write_net',
    label: 'Write Net',
    unit: UNIT.net_per_second,
    shortcut: SHORTCUT.net_per_second,
  },
  net_rate: {
    metric: 'net_rate',
    label: 'Net Rate',
    unit: UNIT.net_per_second,
    shortcut: SHORTCUT.net_per_second,
  },
  outbound_pre_comp: {
    metric: 'outbound_pre_comp',
    label: 'Outbound Pre Comp',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  inbound_pre_comp: {
    metric: 'inbound_pre_comp',
    label: 'Inbound Pre Comp',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  outbound_net: {
    metric: 'outbound_net',
    label: 'Outbound Network',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  inbound_net: {
    metric: 'inbound_net',
    label: 'Inbound Network',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  s3_rx: {
    metric: 's3_rx',
    label: 'S3 Rx',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  s3_tx: {
    metric: 's3_tx',
    label: 'S3 Tx',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  s3_total: {
    metric: 's3_total',
    label: 'S3 Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  s3_ingested: {
    metric: 's3_ingested',
    label: 'S3 Ingest',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  s3_retrieved: {
    metric: 's3_retrieved',
    label: 'S3 Retrieve',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  s3_ops_successful: {
    metric: 's3_ops_successful',
    label: 'S3 Successful',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  s3_ops_failed: {
    metric: 's3_ops_failed',
    label: 'S3 Failed',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  s3_ops_unauthorized: {
    metric: 's3_ops_unauthorized',
    label: 'S3 Unauthorized',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  sofs_read: {
    metric: 'sofs_read',
    label: 'SOFS Read',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  sofs_write: {
    metric: 'sofs_write',
    label: 'SOFS Write',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  sofs_data_rate: {
    metric: 'sofs_data_rate',
    label: 'SOFS Data Rate',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  swift_total: {
    metric: 'swift_total',
    label: 'Swift Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  swift_ingested: {
    metric: 'swift_ingested',
    label: 'Swift Ingest',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  swift_retrieved: {
    metric: 'swift_retrieved',
    label: 'Swift Retrieve',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second
  },
  swift_ops_successful: {
    metric: 'swift_ops_successful',
    label: 'Swift Successful',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  swift_ops_failed: {
    metric: 'swift_ops_failed',
    label: 'Swift Failed',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  swift_ops_unauthorized: {
    metric: 'swift_ops_unauthorized',
    label: 'Swift Unauthorized',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  ilm_queue_all: {
    metric: 'ilm_queue_all',
    label: 'ILM Queue All',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  ilm_queue_client: {
    metric: 'ilm_queue_client',
    label: 'ILM Queue Client',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  ilm_queue_background: {
    metric: 'ilm_queue_background',
    label: 'ILM Queue Background',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  ilm_queue_eval_rate: {
    metric: 'ilm_queue_eval_rate',
    label: 'ILM queue Eval Rate',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  ilm_scan_rate: {
    metric: 'ilm_scan_rate',
    label: 'ILM Queue Scan Rate',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  lb_total: {
    metric: 'lb_total',
    label: 'Load Balancer Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  lb_rx: {
    metric: 'lb_rx',
    label: 'Load Balancer In',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  lb_tx: {
    metric: 'lb_tx',
    label: 'Load Balancer Out',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  lb_request_rate: {
    metric: 'lb_request_rate',
    label: 'Load Balancer Request Rate',
    unit: UNIT.IOPS,
    shortcut: SHORTCUT.IOPS,
  },
  lb_error_rate: {
    metric: 'lb_error_rate',
    label: 'Load Balancer Error Rate',
    unit: UNIT.errors_per_second,
    shortcut: SHORTCUT.errors_per_second,
  },
  get_request_rate: {
    metric: 'get_request_rate',
    label: 'GET Request Rate',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  post_request_rate: {
    metric: 'post_request_rate',
    label: 'POST Request Rate',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  unknown_request_rate: {
    metric: 'unknown_request_rate',
    label: 'Unknown Request Rate',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  request_rate: {
    metric: 'request_rate',
    label: 'Request Rate',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  total_comp_factor: {
    metric: 'total_comp_factor',
    label: 'Total',
    longLabel: 'Total Comp Factor',
    unit: UNIT.compression_factor,
    shortcut: SHORTCUT.compression_factor
  },
  global_comp_factor: {
    metric: 'global_comp_factor',
    label: 'Global',
    longLabel: 'Global Comp Factor',
    unit: UNIT.compression_factor,
    shortcut: SHORTCUT.compression_factor
  },
  local_comp_factor: {
    metric: 'local_comp_factor',
    label: 'Local',
    longLabel: 'Local Comp Factor',
    unit: UNIT.compression_factor,
    shortcut: SHORTCUT.compression_factor
  },
  cfc_dirty: {
    metric: 'cfc_dirty',
    label: 'Cfc Dirty',
    unit: UNIT.count,
    shortcut: SHORTCUT.count
  },
  del_ack: {
    metric: 'del_ack',
    label: 'Del Ack',
    unit: UNIT.count,
    shortcut: SHORTCUT.count
  },
  livemount_capacity_used: {
    metric: 'livemount_capacity_used',
    label: 'Livemount',
    longLabel: 'Livemount Capacity Used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  cdp_capacity_used: {
    ...metricTypes.capacity,
    metric: 'cdp_capacity_used',
    label: 'CDP',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  system_capacity_used: {
    ...metricTypes.capacity,
    metric: 'system_capacity_used',
    label: 'Used',
    longLabel: 'Capacity System used',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  system_capacity_free: {
    ...metricTypes.capacity,
    metric: 'system_capacity_free',
    label: 'Free',
    longLabel: 'Capacity System free',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  system_capacity_total: {
    ...metricTypes.capacity,
    metric: 'system_capacity_total',
    label: 'Total',
    longLabel: 'Capacity System total',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  system_capacity_used_percent: {
    ...metricTypes.percent,
    metric: 'system_capacity_used_percent',
    label: 'System Capacity Used',
    color: Color.palette.redDark,
  },
  shared_space_capacity_used: {
    ...metricTypes.capacity,
    metric: 'shared_space_capacity_used',
    longLabel: 'Capacity Shared Space',
    label: 'Share Space',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  snapshot_capacity_pending: {
    ...metricTypes.capacity,
    metric: 'snapshot_capacity_pending',
    label: 'Pending Snapshot',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  volumes_capacity_used: {
    ...metricTypes.capacity,
    metric: 'volumes_capacity_used',
    label: 'capacity Volumes',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  slices: {
    metric: 'slices',
    label: 'Slices',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
  },
  rebuild_queue: {
    metric: 'rebuild_queue',
    label: 'Rebuild Queue',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
  },
  rebuild_writes_total: {
    metric: 'rebuild_writes_total',
    label: 'Rebuild Writes Total',
    unit: UNIT.slices_per_second,
    shortcut: SHORTCUT.slices_per_second,
  },
  rebuild_writes_in: {
    metric: 'rebuild_writes_in',
    label: 'Rebuild Writes In',
    unit: UNIT.slices_per_second,
    shortcut: SHORTCUT.slices_per_second,
  },
  rebuild_writes_out: {
    metric: 'rebuild_writes_out',
    label: 'Rebuild Writes Out',
    unit: UNIT.slices_per_second,
    shortcut: SHORTCUT.slices_per_second,
  },
  rebuild_deletes_total: {
    metric: 'rebuild_deletes_total',
    label: 'Rebuild Deletes Total',
    unit: UNIT.slices_per_second,
    shortcut: SHORTCUT.slices_per_second,
  },
  rebuild_deletes_in: {
    metric: 'rebuild_deletes_in',
    label: 'Rebuild Deletes In',
    unit: UNIT.slices_per_second,
    shortcut: SHORTCUT.slices_per_second,
  },
  rebuild_deletes_out: {
    metric: 'rebuild_deletes_out',
    label: 'Rebuild Deletes Out',
    unit: UNIT.slices_per_second,
    shortcut: SHORTCUT.slices_per_second,
  },
  rebuild_bytes_total: {
    metric: 'rebuild_bytes_total',
    label: 'Rebuild bytes total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  rebuild_bytes_in: {
    metric: 'rebuild_bytes_in',
    label: 'Rebuild Bytes In',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  rebuild_bytes_out: {
    metric: 'rebuild_bytes_out',
    label: 'Rebuild Bytes Out',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  acknowledge_time: {
    metric: 'acknowledge_time',
    label: 'Acknowledge Time',
    unit: UNIT.millisecond,
    shortcut: SHORTCUT.millisecond,
  },
  scanned_srcs: {
    metric: 'scanned_srcs',
    label: 'Scanned Sources',
    unit: UNIT.sources_per_second,
    shortcut: SHORTCUT.sources_per_second,
  },
  tcp_timeouts: {
    metric: 'tcp_timeouts',
    label: 'TCP Timeouts',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
  },
  os_total: {
    metric: 'os_total',
    label: 'OS Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  os_r: {
    metric: 'os_r',
    label: 'OS Read',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  os_w: {
    metric: 'os_w',
    label: 'OS Write',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  client_total: {
    metric: 'client_total',
    label: 'Client Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  client_in: {
    metric: 'client_in',
    label: 'Client In',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  client_out: {
    metric: 'client_out',
    label: 'Client Out',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  slicestor_total: {
    metric: 'slicestor_total',
    label: 'Slicestor Total',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  slicestor_in: {
    metric: 'slicestor_in',
    label: 'Slicestor In',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  slicestor_out: {
    metric: 'slicestor_out',
    label: 'Slicestor Out',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  snapshot_capacity_physical: {
    ...metricTypes.capacity,
    metric: 'snapshot_capacity_physical',
    label: 'Physical',
    longLabel: 'Snapshot Capacity Physical',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  snapshot_capacity_ingested: {
    ...metricTypes.capacity,
    metric: 'snapshot_capacity_ingested',
    label: 'Ingested',
    longLabel: 'Snapshot Capacity Ingested',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  snapshot_capacity_reduction_percent: {
    ...metricTypes.percent,
    metric: 'snapshot_capacity_reduction_percent',
    label: 'Snapshot Reduction',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  cloud_physical: {
    ...metricTypes.capacity,
    metric: 'cloud_physical',
    label: 'Cloud Physical',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  cloud_ingested: {
    ...metricTypes.capacity,
    metric: 'cloud_ingested',
    label: 'Cloud Ingested',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  archive: {
    metric: 'archive',
    label: 'Archive',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  physical_ingest: {
    metric: 'physical_ingest',
    label: 'Physical Ingest',
    unit: UNIT.bytes_per_second,
    shortcut: SHORTCUT.bytes_per_second,
  },
  queue_length: {
    metric: 'queue_length',
    label: 'Queue Length',
    unit: UNIT.unit_per_second,
    shortcut: SHORTCUT.unit_per_second,
  },

  delete_queue_batch: {
    metric: 'delete_queue_batch',
    label: 'Batch Delete',
    longLabel: 'Batch Delete Queue Length',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  delete_queue_consistent: {
    metric: 'delete_queue_consistent',
    label: 'Consistent Delete',
    longLabel: 'Consistent Delete Queue Length',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_20k: {
    metric: 'object_size_20k',
    label: '< 20 KiB',
    longLabel: 'Object Size < 20 KiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_100k: {
    metric: 'object_size_100k',
    label: '20 KiB - 100 KiB',
    longLabel: 'Object Size 20 KiB - 100 KiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_256k: {
    metric: 'object_size_256k',
    label: '100 KiB - 256 KiB',
    longLabel: 'Object Size 100 KiB - 256 KiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_512k: {
    metric: 'object_size_512k',
    label: '256 KiB - 512 KiB',
    longLabel: 'Object Size 256 KiB - 512 KiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_1m: {
    metric: 'object_size_1m',
    label: '512 KiB - 1 MiB',
    longLabel: 'Object Size 512 KiB - 1 MiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_2m: {
    metric: 'object_size_2m',
    label: '1 MiB - 2 MiB',
    longLabel: 'Object Size 1 MiB - 2 MiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_4m: {
    metric: 'object_size_4m',
    label: '2 MiB - 4 MiB',
    longLabel: 'Object Size 2 MiB - 4 MiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_8m: {
    metric: 'object_size_8m',
    label: '4 MiB - 8 MiB',
    longLabel: 'Object Size 4 MiB - 8 MiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_size_8m_plus: {
    metric: 'object_size_8m_plus',
    label: '> 8 MiB',
    longLabel: 'Object Size > 8 MiB',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  data_reduction_ratio: {
    metric: 'data_reduction_ratio',
    label: 'Data Reduction Ratio',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
    defaultPrecision: 1
  },
  efficiency_ratio: {
    metric: 'efficiency_ratio',
    label: 'Efficiency Ratio',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
    defaultPrecision: 2
  },
  read_tps: {
    metric: 'read_tps',
    label: 'Read Transactions',
    ...metricTypes.transactions
  },
  write_tps: {
    metric: 'write_tps',
    label: 'Write Transactions',
    ...metricTypes.transactions
  },
  tps_rate: {
    metric: 'tps_rate',
    label: 'Transactions Rate',
    ...metricTypes.transactions
  },
  error_rate_tps: {
    metric: 'error_tps',
    label: 'Error Transactions Rate',
    ...metricTypes.transactions
  },
  disk_read: {
    ...metricTypes.throughput,
    metric: 'disk_read',
    label: 'Data Read',
    longLabel: 'Disk Read Rate'
  },
  disk_write: {
    ...metricTypes.throughput,
    metric: 'disk_write',
    label: 'Data Write',
    longLabel: 'Disk Write Rate'
  },
  disk_data_rate: {
    ...metricTypes.throughput,
    metric: 'disk_data_rate',
    label: 'Data Rate',
    longLabel: 'Disk Data Rate'
  },
  disk_read_io: {
    ...metricTypes.iops,
    metric: 'disk_read_io',
    label: 'IO Read',
    longLabel: 'Disk IO Read Rate'
  },
  disk_write_io: {
    ...metricTypes.iops,
    metric: 'disk_write_io',
    label: 'IO Write',
    longLabel: 'Disk IO Write Rate'
  },
  disk_io_rate: {
    ...metricTypes.iops,
    metric: 'disk_io_rate',
    label: 'IO Rate',
    longLabel: 'Disk IO Rate'
  },
  disk_geo_read: {
    ...metricTypes.throughput,
    metric: 'disk_geo_read',
    label: 'Geo Read',
  },
  disk_geo_write: {
    ...metricTypes.throughput,
    metric: 'disk_geo_write',
    label: 'Geo Write',
  },
  disk_geo_data_rate: {
    ...metricTypes.throughput,
    metric: 'disk_geo_data_rate',
    label: 'Geo Data Rate',
  },
  disk_user_read: {
    ...metricTypes.throughput,
    metric: 'disk_user_read',
    label: 'User Read',
  },
  disk_user_write: {
    ...metricTypes.throughput,
    metric: 'disk_user_write',
    label: 'User Write',
  },
  disk_user_data_rate: {
    ...metricTypes.throughput,
    metric: 'disk_user_data_rate',
    label: 'User Data Rate',
  },
  object_created: {
    metric: 'object_created',
    label: 'Object Created',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_deleted: {
    metric: 'object_deleted',
    label: 'Object Deleted',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  object_total: {
    metric: 'object_total',
    label: 'Object Total',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    defaultPrecision: 0
  },
  quota: {
    ...metricTypes.capacity,
    metric: 'quota',
    label: 'Quota',
  },
  soft_quota: {
    ...metricTypes.capacity,
    metric: 'soft_quota',
    label: 'Soft Quota',
  },
  hard_quota: {
    ...metricTypes.capacity,
    metric: 'hard_quota',
    label: 'Hard Quota'
  },
  advisory_quota: {
    ...metricTypes.capacity,
    metric: 'advisory_quota',
    label: 'Advisory Quota',
  },
  hard_logical_capacity_used_percent: {
    metric: 'hard_logical_capacity_used_percent',
    label: 'Hard Log Used %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    longLabel: 'Hard Logical Used %',
    maxY: true
  },
  hard_physical_capacity_used_percent: {
    metric: 'hard_physical_capacity_used_percent',
    label: 'Hard Phys Used %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    longLabel: 'Hard Physical Used %',
    maxY: true
  },
  soft_logical_capacity_used_percent: {
    metric: 'soft_logical_capacity_used_percent',
    label: 'Soft Log Used %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    longLabel: 'Soft Logical Used %',
    maxY: true
  },
  soft_physical_capacity_used_percent: {
    metric: 'soft_physical_capacity_used_percent',
    label: 'Soft Phys Used %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    longLabel: 'Soft Physical Used %',
    maxY: true
  },
  advisory_logical_capacity_used_percent: {
    metric: 'advisory_logical_capacity_used_percent',
    label: 'Advisory Log Used %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    longLabel: 'Advisory Logical Used %',
    maxY: true
  },
  advisory_physical_capacity_used_percent: {
    metric: 'advisory_physical_capacity_used_percent',
    label: 'Advisory Phys Used %',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    longLabel: 'Advisory Physical Used %',
    maxY: true
  },
  delta_size: {
    ...metricTypes.capacity,
    metric: 'delta_size',
    label: 'Delta Size'
  },
  size: {
    ...metricTypes.capacity,
    metric: 'size',
    label: 'Size',
  },
  file_data_rate: {
    ...metricTypes.throughput,
    metric: 'file_data_rate',
    longLabel: 'File Data Rate',
    label: 'File Total',
  },
  file_read: {
    ...metricTypes.throughput,
    metric: 'file_read',
    label: 'File Read',
    longLabel: 'File Data Read'
  },
  file_write: {
    ...metricTypes.throughput,
    metric: 'file_write',
    label: 'File Write',
    longLabel: 'File Data Write'
  },
  ops_resp_t: {
    ...metricTypes.latency,
    metric: 'ops_resp_t',
    label: 'OPS Latency',
  },
  ops_resp_t_r: {
    ...metricTypes.latency,
    metric: 'ops_resp_t_r',
    label: 'OPS Latency Read',
  },
  ops_resp_t_w: {
    ...metricTypes.latency,
    metric: 'ops_resp_t_w',
    label: 'OPS Latency Write',
  },
  nfs41_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs41_ops_rate',
    label: 'NFSv4.1 OPS Rate',
  },
  nfs41_read_ops: {
    ...metricTypes.ops,
    metric: 'nfs41_read_ops',
    label: 'NFSv4.1 OPS Read',
  },
  nfs41_write_ops: {
    ...metricTypes.ops,
    metric: 'nfs41_write_ops',
    label: 'NFSv4.1 OPS Write',
  },
  nfs41_data_rate: {
    ...metricTypes.throughput,
    metric: 'nfs41_data_rate',
    label: 'NFSv4.1 Data Rate',
  },
  nfs41_read: {
    ...metricTypes.throughput,
    metric: 'nfs41_read',
    label: 'NFSv4.1 Data Read',
  },
  nfs41_write: {
    ...metricTypes.throughput,
    metric: 'nfs41_write',
    label: 'NFSv4.1 Data Write',
  },
  nfs41_resp_t: {
    ...metricTypes.latency,
    metric: 'nfs41_resp_t',
    label: 'NFSv4.1 Latency',
  },
  nfs41_resp_t_r: {
    ...metricTypes.latency,
    metric: 'nfs41_resp_t_r',
    label: 'NFSv4.1 Latency Read',
  },
  nfs41_resp_t_w: {
    ...metricTypes.latency,
    metric: 'nfs41_resp_t_w',
    label: 'NFSv4.1 Latency Write',
  },
  nfs3_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs3_ops_rate',
    label: 'NFSv3 OPS Rate',
  },
  nfs3_read_ops: {
    ...metricTypes.ops,
    metric: 'nfs3_read_ops',
    label: 'NFSv3 OPS Read',
  },
  nfs3_write_ops: {
    ...metricTypes.ops,
    metric: 'nfs3_write_ops',
    label: 'NFSv3 OPS Write',
  },
  nfs3_data_rate: {
    ...metricTypes.throughput,
    metric: 'nfs3_data_rate',
    label: 'NFSv3 Data Rate',
  },
  nfs3_read: {
    ...metricTypes.throughput,
    metric: 'nfs3_read',
    label: 'NFSv3 Data Read',
  },
  nfs3_write: {
    ...metricTypes.throughput,
    metric: 'nfs3_write',
    label: 'NFSv3 Data Write',
  },
  nfs3_resp_t: {
    ...metricTypes.latency,
    metric: 'nfs3_resp_t',
    label: 'NFSv3 Latency',
  },
  nfs3_resp_t_r: {
    ...metricTypes.latency,
    metric: 'nfs3_resp_t_r',
    label: 'NFSv3 Latency Read',
  },
  nfs3_resp_t_w: {
    ...metricTypes.latency,
    metric: 'nfs3_resp_t_w',
    label: 'NFSv3 Latency Write',
  },
  smb2_read_ops: {
    ...metricTypes.ops,
    metric: 'smb2_read_ops',
    label: 'SMB2 OPS Read',
  },
  smb2_write_ops: {
    ...metricTypes.ops,
    metric: 'smb2_write_ops',
    label: 'SMB2 OPS Write',
  },
  smb2_data_rate: {
    ...metricTypes.throughput,
    metric: 'smb2_data_rate',
    label: 'SMB2 Data Rate',
  },
  smb2_read: {
    ...metricTypes.throughput,
    metric: 'smb2_read',
    label: 'SMB2 Data Read',
  },
  smb2_write: {
    ...metricTypes.throughput,
    metric: 'smb2_write',
    label: 'SMB2 Data Write',
  },
  smb2_resp_t: {
    ...metricTypes.latency,
    metric: 'smb2_resp_t',
    label: 'SMB2 Latency',
  },
  smb2_resp_t_r: {
    ...metricTypes.latency,
    metric: 'smb2_resp_t_r',
    label: 'SMB2 Latency Read',
  },
  smb2_resp_t_w: {
    ...metricTypes.latency,
    metric: 'smb2_resp_t_w',
    label: 'SMB2 Latency Write',
  },
  get_ops_rate: {
    metric: 'get_ops_rate',
    label: 'GET OPS Rate',
    unit: UNIT.OPS, //ops_per_second
    shortcut: SHORTCUT.OPS, //ops_per_second
  },
  put_ops_rate: {
    metric: 'put_ops_rate',
    label: 'PUT OPS Rate',
    unit: UNIT.OPS, //ops_per_second
    shortcut: SHORTCUT.OPS, //ops_per_second
  },
  delete_ops_rate: {
    metric: 'delete_ops_rate',
    label: 'DELETE OPS Rate',
    unit: UNIT.OPS, //ops_per_second
    shortcut: SHORTCUT.OPS, //ops_per_second
  },
  lun_read: {
    metric: 'lun_read',
    label: 'Read',
    longLabel: 'LUN Read ',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks_per_second,
    defaultPrecision: 1,
    color: Color.metric.read
  },
  lun_write: {
    metric: 'lun_write',
    label: 'Write',
    longLabel: 'LUN Write',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks_per_second,
    defaultPrecision: 1,
    color: Color.metric.write
  },
  lun_data_rate: {
    metric: 'lun_data_rate',
    label: 'Data',
    longLabel: 'LUN Data',
    unit: UNIT.blocks_per_second,
    shortcut: SHORTCUT.blocks_per_second,
    defaultPrecision: 1
  },
  lun_utilization: {
    metric: 'lun_utilization',
    label: 'Utilization',
    longLabel: 'LUN Util',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    defaultPrecision: 1
  },
  capacity_ingested: {
    ...metricTypes.capacity,
    metric: 'capacity_ingested',
    label: 'Ingested',
    unit: UNIT.bytes,
    shortcut: SHORTCUT.bytes,
  },
  hdfs_io_rate: {
    ...metricTypes.iops,
    metric: 'hdfs_io_rate',
    label: 'HDFS total',
    longLabel: 'HDFS IO Rate',
  },
  hdfs_read_io: {
    ...metricTypes.iops,
    metric: 'hdfs_read_io',
    label: 'HDFS Read',
    longLabel: 'HDFS IO Read',
  },
  hdfs_write_io: {
    ...metricTypes.iops,
    metric: 'hdfs_write_io',
    label: 'HDFS Write',
    longLabel: 'HDFS IO Write',
  },
  hdfs_data_rate: {
    ...metricTypes.throughput,
    metric: 'hdfs_data_rate',
    label: 'HDFS Total',
    longLabel: 'HDFS Data Rate',
  },
  hdfs_read: {
    ...metricTypes.throughput,
    metric: 'hdfs_read',
    label: 'HDFS Read',
    longLabel: 'HDFS Data Read',
  },
  hdfs_write: {
    ...metricTypes.throughput,
    metric: 'hdfs_write',
    label: 'HDFS Write',
    longLabel: 'HDFS Data Write',
  },
  object_data_rate: {
    ...metricTypes.throughput,
    metric: 'object_data_rate',
    label: 'Object Total',
    longLabel: 'Object Data Rate',
  },
  object_read: {
    ...metricTypes.throughput,
    metric: 'object_read',
    label: 'Object Read',
    longLabel: 'Object Data Read',
  },
  object_write: {
    ...metricTypes.throughput,
    metric: 'object_write',
    label: 'Object Write',
    longLabel: 'Object Data Write',
  },
  object_io_rate: {
    ...metricTypes.iops,
    metric: 'object_io_rate',
    label: 'Object Total',
    longLabel: 'Object IO Rate',
  },
  object_read_io: {
    ...metricTypes.iops,
    metric: 'object_read_io',
    label: 'Object Read',
    longLabel: 'Object IO Read',
  },
  object_write_io: {
    ...metricTypes.iops,
    metric: 'object_write_io',
    label: 'Object Write',
    longLabel: 'Object IO Write',
  },
  read_modify_write_io: {
    ...metricTypes.iops,
    metric: 'rw_ops_rate',
    label: 'RW Ops',
    longLabel: 'Read-Modify-Write IOPS',
  },
  fs_read: {
    ...metricTypes.throughput,
    metric: 'fs_read',
    label: 'FS Data Read',
    color: Color.metric.read,
  },
  fs_write: {
    ...metricTypes.throughput,
    metric: 'fs_write',
    label: 'FS Data Write',
    color: Color.metric.write
  },
  fs_data_rate: {
    ...metricTypes.throughput,
    metric: 'fs_data_rate',
    label: 'FS Data Rate',
    color: Color.metric.read,
  },
  fs_io_rate: {
    ...metricTypes.iops,
    metric: 'fs_io_rate',
    label: 'FS IO Rate',
    longLabel: 'FS IO Rate',
  },
  fs_read_io: {
    ...metricTypes.iops,
    metric: 'fs_read_io',
    label: 'FS IO Read',
    longLabel: 'FS IO Read Rate',
    color: Color.metric.read,
  },
  fs_write_io: {
    ...metricTypes.iops,
    metric: 'fs_write_io',
    label: 'FS IO Write',
    longLabel: 'FS IO Write Rate',
    color: Color.metric.write,
  },
  pprc_io_rate: {
    ...metricTypes.iops,
    metric: 'pprc_io_rate',
    label: 'PPRC total',
    longLabel: 'PPRC IO Rate',
  },
  pprc_read_io: {
    ...metricTypes.iops,
    metric: 'pprc_read_io',
    label: 'PPRC IO Read',
    //longLabel: 'PPRC IO Read',
  },
  pprc_write_io: {
    ...metricTypes.iops,
    metric: 'pprc_write_io',
    label: 'PPRC IO Write',
    //longLabel: 'PPRC IO Write',
  },
  pprc_data_rate: {
    ...metricTypes.throughput,
    metric: 'pprc_data_rate',
    label: 'PPRC Total',
    longLabel: 'PPRC Data Rate',
  },
  pprc_data_read: {
    ...metricTypes.throughput,
    metric: 'pprc_data_read',
    label: 'PPRC Data Read',
    //longLabel: 'PPRC Data Read',
  },
  pprc_data_write: {
    ...metricTypes.throughput,
    metric: 'pprc_data_write',
    label: 'PPRC Data Write',
    //longLabel: 'PPRC Data Write',
  },
  pprc_resp_t: {
    ...metricTypes.latency,
    metric: 'pprc_resp_t',
    label: 'PPRC Latency Total',
    //longLabel: 'PPRC Data Rate',
  },
  pprc_resp_t_r: {
    ...metricTypes.latency,
    metric: 'pprc_resp_t_r',
    label: 'PPRC Latency Read',
    //longLabel: 'PPRC Data Read',
  },
  pprc_resp_t_w: {
    ...metricTypes.latency,
    metric: 'pprc_resp_t_w',
    label: 'PPRC Latency Write',
    //longLabel: 'PPRC Data Write',
  },
  sfp_power_tx: {
    ...metricTypes.sfp_power,
    metric: 'sfp_power_tx',
    label: 'SFP Power Tx',
    defaultPrecision: 1
  },
  sfp_power_rx: {
    ...metricTypes.sfp_power,
    metric: 'sfp_power_rx',
    label: 'SFP Power Rx',
    defaultPrecision: 1
  },
  numpg: {
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    metric: 'numpg',
    label: 'Placement group',
    color: Color.metric.write,
  },
  pgroup: {
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    metric: 'total',
    label: 'Placement groups',
    color: Color.metric.write,
  },
  pg_active: {
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    metric: 'active',
    label: 'Active',
    color: Color.palette.green,
  },
  pg_inactive: {
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    metric: 'inactive',
    label: 'Inactive',
    color: Color.palette.red,
  },
  pg_unclean: {
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    metric: 'unclean',
    label: 'Unclean',
    color: Color.palette.orange,
  },
  stale: {
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    metric: 'stale',
    label: 'Placement groups state',
    color: Color.palette.green,
  },
  data_in: {
    ...metricTypes.throughput,
    metric: 'data_in_rate',
    label: 'Data IN',
    longLabel: 'Data IN',
    color: Color.metric.read
  },
  data_out: {
    ...metricTypes.throughput,
    metric: 'data_out_rate',
    label: 'Data OUT',
    longLabel: 'Data OUT',
    color: Color.metric.read
  },
  data_rw_in: {
    ...metricTypes.throughput,
    metric: 'mod_in_rate',
    label: 'Mod IN',
    longLabel: 'Mod IN',
    color: Color.metric.read
  },
  data_rw_out: {
    ...metricTypes.throughput,
    metric: 'mod_out_rate',
    label: 'Mod OUT',
    longLabel: 'Mod OUT',
    color: Color.metric.read
  },
  resp_t_rw: {
    ...metricTypes.latency,
    metric: 'rw_resp_t',
    label: 'Mod',
    longLabel: 'Mod',
    color: Color.metric.write
  },
  resp_t_prep_r: {
    ...metricTypes.latency,
    metric: 'prepare_resp_t_r',
    label: 'Prep read',
    longLabel: 'Prepare response time read',
    color: Color.metric.read
  },
  resp_t_prep_w: {
    ...metricTypes.latency,
    metric: 'prepare_resp_t_w',
    label: 'Prep write',
    longLabel: 'Prepare response time write',
    color: Color.metric.write
  },
  resp_t_prep_rw: {
    ...metricTypes.latency,
    metric: 'prepare_resp_t',
    label: 'Prep',
    longLabel: 'Prepare response time read-modify-write',
    color: Color.metric.write
  },
  resp_t_proc_r: {
    ...metricTypes.latency,
    metric: 'process_resp_t_r',
    label: 'Proc read',
    longLabel: 'Process response time read',
    color: Color.metric.read
  },
  resp_t_proc_w: {
    ...metricTypes.latency,
    metric: 'process_resp_t_w',
    label: 'Proc write',
    longLabel: 'Process response time write',
    color: Color.metric.write
  },
  resp_t_proc_rw: {
    ...metricTypes.latency,
    metric: 'process_resp_t',
    label: 'Proc',
    longLabel: 'Process response time read-modify-write',
    color: Color.metric.write
  },
  request: {
    metric: 'request',
    label: 'Request',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.read
  },
  forward_req: {
    metric: 'forward_request',
    label: 'Request forward',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.read
  },
  client_req: {
    metric: 'client_request',
    label: 'Request client',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.read
  },
  failed_req: {
    metric: 'failed_request',
    label: 'Request failed',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.read
  },
  commit: {
    metric: 'dir_commit',
    label: 'Commit',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.metric.read
  },
  merge: {
    metric: 'dir_merge',
    label: 'Merge',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.blue
  },
  fetch: {
    metric: 'dir_fech',
    label: 'Fetch',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.greenDark
  },
  split: {
    metric: 'dir_split',
    label: 'Split',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.green
  },
  inodes_pinned: {
    metric: 'inodes_pinned',
    label: 'Pinned',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.red
  },
  inodes_free: {
    metric: 'inodes_free',
    label: 'Free',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.blue
  },
  inodes_exported: {
    metric: 'inodes_exported',
    label: 'Exported',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.green
  },
  inodes_max: {
    metric: 'inodes_max',
    label: 'Max',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.green
  },
  inodes: {
    metric: 'inodes',
    label: 'Inodes',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.red
  },
  inodes_allocated: {
    metric: 'inodes_allocated',
    label: 'Allocated',
    longLabel: 'Inodes Allocated',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.red
  },
  inodes_with_caps: {
    metric: 'inodes_capabilities',
    label: 'Caps',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
    color: Color.palette.red
  },
  disk_busy: {
    metric: 'disk_busy',
    label: 'Busy',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
    color: Color.palette.red
  },
  disk_queue: {
    metric: 'disk_queue',
    label: 'Queue',
    unit: UNIT.count,
    shortcut: SHORTCUT.count,
  },
  data_reduction_percent: {
    metric: 'data_reduction_percent',
    label: 'Data Reduction',
    unit: UNIT.percent,
    shortcut: SHORTCUT.percent,
  },
  pre_compression_capacity_used: {
    ...metricTypes.capacity,
    metric: 'pre_compression_capacity_used',
    label: 'Pre-Compression',
    longLabel: 'Pre-Compression Capacity Used',
  },
  nsd_io_rate: {
    ...metricTypes.iops,
    metric: 'nsd_io_rate',
    label: 'IO',
    longLabel: 'NSD IO',
    color: Color.palette.redDark
  },
  nsd_read_io: {
    ...metricTypes.iops,
    metric: 'nsd_read_io',
    label: 'IO Read',
    longLabel: 'NSD IO Read',
    color: Color.metric.read
  },
  nsd_write_io: {
    ...metricTypes.iops,
    metric: 'nsd_write_io',
    label: 'IO Write',
    longLabel: 'NSD IO Write',
    color: Color.metric.write
  },
  nsd_data_rate: {
    ...metricTypes.throughput,
    metric: 'nsd_data_rate',
    label: 'Data',
    longLabel: 'NSD Data',
    color: Color.metric.read
  },
  get_data_rate: {
    ...metricTypes.throughput,
    metric: 'get_data_rate',
    label: 'Data GET',
    color: Color.metric.read
  },
  put_data_rate: {
    ...metricTypes.throughput,
    metric: 'put_data_rate',
    label: 'Data PUT',
    color: Color.metric.write
  },
  nsd_read: {
    ...metricTypes.throughput,
    metric: 'nsd_read',
    label: 'Read',
    longLabel: 'NSD Data Read',
    color: Color.metric.read
  },
  nsd_write: {
    ...metricTypes.throughput,
    metric: 'nsd_write',
    label: 'Write',
    longLabel: 'NSD Data Write',
    color: Color.metric.write
  },
  nsd_resp_t_r: {
    ...metricTypes.latency,
    metric: 'nsd_resp_t_r',
    label: 'Latency Read',
    longLabel: 'NSD Latency Read',
    color: Color.metric.read
  },
  nsd_resp_t_w: {
    ...metricTypes.latency,
    metric: 'nsd_resp_t_w',
    label: 'Latency Write',
    longLabel: 'NSD Latency Write',
    color: Color.metric.write
  },
  rebuild_scanned: {
    metric: 'rebuild_scanned',
    label: 'Scanned Rebuild',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  rebuild: {
    metric: 'rebuild',
    label: 'Rebuilt',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  repair_scanned: {
    metric: 'repair_scanned',
    label: 'Scanned Repair',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  repaired: {
    metric: 'repaired',
    label: 'Repaired',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  balance_scanned: {
    metric: 'balance_scanned',
    label: 'Scanned Balance',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  balanced: {
    metric: 'balanced',
    label: 'Balanced',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  purge_scanned: {
    metric: 'purge_scanned',
    label: 'Scanned Purge',
    unit: UNIT.keys,
    shortcut: SHORTCUT.keys,
  },
  s3_ttfb: {
    ...metricTypes.latency,
    metric: 's3_ttfb',
    label: 'S3 TTFB',
    longLabel: 'S3 TTFB',
  },
  s3_ttfb_ro: {
    ...metricTypes.latency,
    metric: 's3_ttfb_ro',
    label: 'S3 TTFB Read Only',
    longLabel: 'S3 TTFB Read Only',
  },
  request_error_rate: {
    metric: 'request_error_rate',
    label: 'Request Error Rate',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  error_code_4xx: {
    metric: 'error_code_4xx',
    label: 'Errors 4xx',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  error_code_5xx: {
    metric: 'error_code_5xx',
    label: 'Errors 5xx',
    unit: UNIT.requests_per_second,
    shortcut: SHORTCUT.requests_per_second,
  },
  orward_io_rate: {
    ...metricTypes.iops,
    metric: 'forward_io_rate',
    label: 'Forward total',
    longLabel: 'Forward IO Rate',
  },
  nfs2_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs2_ops_rate',
    label: 'NFSv2 OPS Rate',
  },
  nfs40_ops_rate: {
    ...metricTypes.ops,
    metric: 'nfs40_ops_rate',
    label: 'NFSv4.0 OPS Rate',
  },
  smb20_ops_rate: {
    ...metricTypes.ops,
    metric: 'smb20_ops_rate',
    label: 'SMBv2.0 OPS Rate',
  },
  smb21_ops_rate: {
    ...metricTypes.ops,
    metric: 'smb21_ops_rate',
    label: 'SMBv2.0 OPS Rate',
  },
  smb30_ops_rate: {
    ...metricTypes.ops,
    metric: 'smb30_ops_rate',
    label: 'SMBv3.0 OPS Rate',
  },
  total_reduction_ratio: {
    metric: 'total_reduction_ratio',
    label: 'Total Reduction Ratio',
    unit: UNIT.ratio,
    shortcut: SHORTCUT.ratio,
    defaultPrecision: 1
  }
};
