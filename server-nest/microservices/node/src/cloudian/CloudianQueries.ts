/**
 * Cloudian – PromQL query catalog.
 *
 * Cloudian HyperStore observability (HyperIQ) exposes metrics through Prometheus.
 * This catalog holds only real, working queries (host metrics via node_exporter
 * plus HyperStore admin_system_* / hs_* metrics). Add a query here only once it
 * actually returns data on the target endpoint.
 */

export type QueryPhase = 'architecture' | 'health' | 'configuration' | 'performance';

export interface QueryDef {
  /** Stable key used in the collected-data map. */
  key: string;
  /** PromQL instant expression. */
  promql: string;
  /** Which collection phase this query feeds. */
  phase: QueryPhase;
  /** Human-readable description. */
  help: string;
}

/**
 * Rate window for counter-based queries. Kept as a constant so it is easy to
 * tune once we know the scrape interval of the target Prometheus.
 */
const RATE_WINDOW = '5m';

/**
 * Scrape job carrying the HyperStore nodes' node_exporter and filesystem metrics.
 * HyperIQ's own dashboards scope every host query this way; matching them keeps
 * our numbers comparable and stops a second scrape job on the same node from
 * double-counting the `sum by` gauges.
 */
const HYPERSTORE_JOB = 'job=~".*hyperstore"';

/**
 * Scrape job of the process exporter that watches the HyperStore services, and
 * the filter dropping HyperIQ's own exporters (`iq_*` groups) – both taken from
 * HyperIQ's Services dashboard.
 */
const SERVICES_JOB = 'job=~".*services"';
const HYPERSTORE_SERVICES = 'groupname!~"iq_.*"';

/**
 * Label matcher that keeps only whole block devices (sda, nvme0n1) and drops
 * partitions, loop and device-mapper entries. Same expression HyperIQ uses in
 * its own Disk Info dashboard.
 */
const WHOLE_DISKS = 'device=~"[a-z]*[a-z]|nvme[0-9]*n[0-9]*"';

/**
 * Per-drive capacity of the HyperStore data mountpoints. node_filesystem_* reports
 * the partition (/dev/sdb1), rewritten here to the whole disk (sdb) so it lines up
 * with node_disk_*.
 *
 * Otherwise identical to the per-node fs_size_bytes / fs_avail_bytes - same metric,
 * job filter and mountpoint join - and differs only by grouping on `device`, so a
 * node's capacity IS the sum of its drives by construction. Only the stop-write
 * reserve exists at node level alone, hence drives have used + free = total while
 * nodes have used + reserved + free = total.
 *
 * Consequence, decided 2026-09-23 and left alone: a disk backing no HyperStore
 * mountpoint gets no capacity at all - typically the OS and the Cassandra disk.
 * Including them (either the cassandra join or no join) was measured at 1190.5G
 * resp. 1285G against the node's 1035.6G, breaking the equality above for two
 * totals the Capacity page prints one tab apart. Metadata capacity is not lost -
 * it is collected separately as metadata_capacity_*.
 */
function driveFilesystem(metric: string): string {
  return (
    'sum by (nodename, cluster, device) (' +
    `label_replace(${metric}{${HYPERSTORE_JOB}} and on (mountpoint) hyperstore_mountpoint_info, ` +
    '"device", "$1", "device", "/dev/(nvme[0-9]+n[0-9]+|[a-z]+)p?[0-9]*"))'
  );
}

export const CLOUDIAN_QUERIES: QueryDef[] = [
  // --- Architecture / inventory (node_exporter) ------------------------------
  {
    key: 'node_info',
    promql: 'node_uname_info',
    phase: 'architecture',
    help: 'Per-node OS/kernel info; used to enumerate the node inventory (labels: instance, nodename).',
  },

  // --- Health (node_exporter) ------------------------------------------------
  {
    key: 'target_up',
    promql: 'up',
    phase: 'health',
    help: 'Scrape target reachability per instance/job (1 = up, 0 = down).',
  },

  // --- Configuration (HyperStore build info) ---------------------------------
  {
    key: 'version_info',
    promql: 'hyperstore_version_info',
    phase: 'configuration',
    help: 'HyperStore build info. The version is carried in the `version` label, not the sample value (confirmed: 8.2.5).',
  },
  {
    key: 'backend_ip',
    promql: 'hyperstore_backend_ip_address',
    phase: 'configuration',
    help: "Node's backend (internal) IP, carried in the `backend` label. The only address HyperIQ exports – `instance` is rewritten to localhost for most jobs.",
  },
  {
    key: 'os_info',
    promql: 'node_os_info',
    phase: 'configuration',
    help: 'Distribution of the node. `pretty_name` reads "Rocky Linux 8.9 (Green Obsidian)", where node_uname_info only gives the kernel.',
  },

  // --- Configuration / capacity (node_exporter) ------------------------------
  // Capacity, scoped to HyperStore data mountpoints exactly like Cloudian's own
  // HyperIQ dashboards do: `and on (mountpoint) hyperstore_mountpoint_info`
  // restricts the filesystems to object-data disks, and job=~".*hyperstore"
  // keeps only HyperStore nodes. Their capacity pie is
  // Used + Available + System = total size.
  {
    key: 'fs_size_bytes',
    promql: `sum by (nodename, cluster) (node_filesystem_size_bytes{${HYPERSTORE_JOB}} and on (mountpoint) hyperstore_mountpoint_info)`,
    phase: 'configuration',
    help: 'Total size of HyperStore data filesystems per node.',
  },
  {
    key: 'fs_avail_bytes',
    promql: `sum by (nodename, cluster) (node_filesystem_avail_bytes{${HYPERSTORE_JOB}} and on (mountpoint) hyperstore_mountpoint_info)`,
    phase: 'configuration',
    help: 'Available bytes on HyperStore data filesystems per node (before subtracting the system reserve).',
  },
  {
    key: 'fs_system_bytes',
    promql: `sum by (nodename, cluster) (node_filesystem_size_bytes{${HYPERSTORE_JOB}} * on (cluster, nodename) group_left () ((100 - command_config_stopwrite_threshold) / 100) and on (mountpoint) hyperstore_mountpoint_info)`,
    phase: 'configuration',
    help: 'System reserve per node: the share of capacity kept free by the stop-write threshold (Grafana legend "System").',
  },

  // --- Filesystems (configuration only, no time series) ----------------------
  // The object-data mountpoints, scoped with the same hyperstore_mountpoint_info
  // join the node capacity uses, so this table sums exactly to a node's
  // capacity_total. Excluding by path instead (mountpoint!~"/|/boot|/run.*", as
  // HyperIQ's panel does) is leaky: PromQL regexes are fully anchored, so "/boot"
  // does not exclude "/boot/efi", and /var/lib/cassandra stays in as well.
  // Used and used% are derived in the collector from size and available, the same
  // way the node and drive figures are – no third query for a third view of the
  // same two numbers.
  {
    key: 'filesystem_size_bytes',
    promql: `sum by (nodename, cluster, mountpoint) (node_filesystem_size_bytes{${HYPERSTORE_JOB}} and on (mountpoint) hyperstore_mountpoint_info)`,
    phase: 'configuration',
    help: 'Size of each data filesystem, per node and mountpoint.',
  },
  {
    key: 'filesystem_avail_bytes',
    promql: `sum by (nodename, cluster, mountpoint) (node_filesystem_avail_bytes{${HYPERSTORE_JOB}} and on (mountpoint) hyperstore_mountpoint_info)`,
    phase: 'configuration',
    help: 'Available bytes of each data filesystem, per node and mountpoint.',
  },

  // --- Metadata capacity (Cassandra mountpoints), device level ---------------
  // Object metadata lives on the Cassandra disks, which the hyperstore_mountpoint
  // scoping deliberately excludes – so until now they were invisible. Metadata
  // filling up halts the cluster just as surely as the data disks do. Same join
  // pattern as the data capacity, only against cassandra_mountpoint_info.
  // Grouped per node: Cassandra runs on every node, so the useful question is
  // WHICH node's metadata disk is filling up. The device total is summed from
  // these in the collector, so it cannot drift from the per-node figures.
  {
    key: 'metadata_size_bytes',
    promql: `sum by (nodename, cluster) (node_filesystem_size_bytes{${HYPERSTORE_JOB}} and on (mountpoint) cassandra_mountpoint_info)`,
    phase: 'configuration',
    help: 'Size of the Cassandra (metadata) filesystems per node.',
  },
  {
    key: 'metadata_avail_bytes',
    promql: `sum by (nodename, cluster) (node_filesystem_avail_bytes{${HYPERSTORE_JOB}} and on (mountpoint) cassandra_mountpoint_info)`,
    phase: 'configuration',
    help: 'Available bytes on the Cassandra (metadata) filesystems per node.',
  },

  // --- Performance (node_exporter) -------------------------------------------
  // All host queries are scoped to the HyperStore scrape job, same as HyperIQ's
  // own dashboards. Without it a second scrape job on the same node would make
  // the `sum by` gauges count twice.
  // One query per CPU mode: cpu_busy is derived as 100 - idle, and the remaining
  // modes give the per-node breakdown (user / system / iowait / steal). Replaces a
  // separate idle-only query, so the catalog does not grow.
  {
    key: 'cpu_by_mode',
    promql: `avg by (nodename, cluster, mode) (rate(node_cpu_seconds_total{${HYPERSTORE_JOB}}[${RATE_WINDOW}])) * 100`,
    phase: 'performance',
    help: 'Per-node CPU time share by mode (0..100 each). cpu_busy = 100 - idle, which includes iowait and steal, matching how cpu_busy is defined elsewhere in XorMon. HyperIQ\'s panel uses irate, which samples only the last two scrapes and under-reports a bursty load; rate averages the whole window and suits a 5-minute storage interval.',
  },
  {
    key: 'mem_total_bytes',
    promql: `sum by (nodename, cluster) (node_memory_MemTotal_bytes{${HYPERSTORE_JOB}})`,
    phase: 'performance',
    help: 'Total memory per node.',
  },
  // Memory is split the same way HyperIQ's own panels split it: page cache and
  // buffers are reported separately rather than counted as used, so
  // used + cached + buffers + free adds up to total. Using MemAvailable instead
  // would put ~8 GB of reclaimable cache into "used" and disagree with their
  // dashboard by several percent.
  {
    key: 'mem_used_bytes',
    promql: `sum by (nodename, cluster) (node_memory_MemTotal_bytes{${HYPERSTORE_JOB}} - node_memory_MemFree_bytes{${HYPERSTORE_JOB}} - node_memory_Cached_bytes{${HYPERSTORE_JOB}} - node_memory_Buffers_bytes{${HYPERSTORE_JOB}})`,
    phase: 'performance',
    help: 'Used memory per node, excluding reclaimable page cache and buffers (total - free - cached - buffers).',
  },
  {
    key: 'mem_free_bytes',
    promql: `sum by (nodename, cluster) (node_memory_MemFree_bytes{${HYPERSTORE_JOB}})`,
    phase: 'performance',
    help: 'Free memory per node (MemFree, cache not included).',
  },
  {
    key: 'mem_cached_bytes',
    promql: `sum by (nodename, cluster) (node_memory_Cached_bytes{${HYPERSTORE_JOB}})`,
    phase: 'performance',
    help: 'Page cache per node — reclaimable, so not counted as used.',
  },
  {
    key: 'mem_buffers_bytes',
    promql: `sum by (nodename, cluster) (node_memory_Buffers_bytes{${HYPERSTORE_JOB}})`,
    phase: 'performance',
    help: 'Block-device buffers per node — reclaimable, so not counted as used.',
  },
  // Cloudian tags each NIC with deviceAltName=frontend|backend: client S3 traffic
  // versus internal replication/repair/rebalance. Following the codebase suffix
  // convention the plain keys are the FRONT-end and _b is the BACK-end
  // (network_rx_b is labelled "In BE"). Answering "is this node busy because of
  // users or because the cluster is healing itself" needs both.
  {
    key: 'net_recv_bytes',
    promql: `sum by (nodename, cluster) (rate(node_network_receive_bytes_total{${HYPERSTORE_JOB},device!="lo",deviceAltName="frontend"}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Front-end (client) network receive throughput per node (bytes/s).',
  },
  {
    key: 'net_sent_bytes',
    promql: `sum by (nodename, cluster) (rate(node_network_transmit_bytes_total{${HYPERSTORE_JOB},device!="lo",deviceAltName="frontend"}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Front-end (client) network transmit throughput per node (bytes/s).',
  },
  {
    key: 'net_recv_bytes_b',
    promql: `sum by (nodename, cluster) (rate(node_network_receive_bytes_total{${HYPERSTORE_JOB},device!="lo",deviceAltName="backend"}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Back-end (inter-node) network receive throughput per node (bytes/s). Empty on installs with no separate backend NIC.',
  },
  {
    key: 'net_sent_bytes_b',
    promql: `sum by (nodename, cluster) (rate(node_network_transmit_bytes_total{${HYPERSTORE_JOB},device!="lo",deviceAltName="backend"}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Back-end (inter-node) network transmit throughput per node (bytes/s).',
  },

  // --- Service health (process exporter) ------------------------------------
  // HyperIQ's own panel is `count(cpu_seconds_total) - sum(num_procs)`, which
  // only says THAT something is short, not where. Both metrics come from this one
  // exporter and carry the same series set (verified: nine groups, one series
  // each), so the subtraction buys nothing over reading the process count per
  // node directly – and this way a down service names its node.
  {
    key: 'service_procs',
    promql: `namedprocess_namegroup_num_procs{${SERVICES_JOB}, ${HYPERSTORE_SERVICES}}`,
    phase: 'health',
    help: 'Running processes per HyperStore service (label groupname) and node; 0 means the service is down.',
  },

  // ==========================================================================
  // Cloudian HyperStore metrics (admin_system_* / hs_*).
  // ==========================================================================

  // --- Capacity / objects (admin_system_*, cluster-wide gauges) --------------
  {
    key: 'used_bytes_logical',
    promql: 'sum(admin_system_bytecount)',
    phase: 'configuration',
    help: 'Total logical bytes stored across the system.',
  },
  {
    key: 'object_count',
    promql: 'sum(admin_system_objectcount)',
    phase: 'configuration',
    help: 'Total number of stored objects.',
  },

  // --- Delete queues (redismon), per cluster ---------------------------------
  // queue_name MUST be matched exactly: besides batchDelete and consistentDelete
  // the exporter also publishes a pre-summed "batchDelete+consistentDelete" series
  // (and a "crr" one), so an unfiltered sum would count the same backlog twice.
  {
    key: 'delete_queue_batch',
    promql: 'sum by (cluster) (hs_redismon_queue_length{queue_name="batchDelete"})',
    phase: 'performance',
    help: 'Objects waiting in the batch delete queue, summed over the cluster.',
  },
  {
    key: 'delete_queue_consistent',
    promql: 'sum by (cluster) (hs_redismon_queue_length{queue_name="consistentDelete"})',
    phase: 'performance',
    help: 'Objects waiting in the consistent delete queue, summed over the cluster.',
  },

  // --- Object size distribution, per cluster ---------------------------------
  // A histogram of S3 WRITE REQUEST sizes, not of stored objects: Cloudian counts
  // putObject and uploadPart, so a large multipart upload lands in the band of its
  // PART size, and deletes are never subtracted. `le` buckets are cumulative, so
  // the per-band counts are differences between neighbouring buckets – computed in
  // the collector, where it stays readable.
  // `increase` rather than the raw counter, which would drop to zero on every
  // exporter restart and read as if the objects had vanished.
  //
  // NOT `rate`, which every other counter here uses - and the reason is scale, not
  // resets: increase(v[5m]) IS rate(v[5m]) * 300, the same reset-corrected
  // computation, so both are equally safe. The difference is that this one stores
  // objects per 5-minute window instead of per second, which on a real workload is
  // the readable end (measured: 1.11 vs 0.0037). The value is therefore tied to
  // RATE_WINDOW - change that constant and the whole history silently rescales.
  {
    key: 'object_size_buckets',
    promql: `sum by (cluster, le) (increase(hs_s3_objectsize_count_bucket[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Write requests per cumulative object-size bucket (label le) over the rate window.',
  },

  // --- Per-group detail (one series per group/tenant) ------------------------
  // Labelled per (group, user), collapsed to (group, cluster) - a group's figure is
  // the sum over its users. This is Cloudian's own accounting and the group row
  // takes capacity_used and object_total from it rather than from summing buckets;
  // see generatePerformance for the measurements behind that.
  {
    key: 'group_used_bytes',
    promql: 'sum by (group, cluster) (admin_system_bytecount)',
    phase: 'configuration',
    help: 'Per-group logical bytes stored, as accounted by Cloudian itself.',
  },
  {
    key: 'group_object_count',
    promql: 'sum by (group, cluster) (admin_system_objectcount)',
    phase: 'configuration',
    help: 'Per-group object count, as accounted by Cloudian itself.',
  },

  // S3 volume per group straight from Cloudian's own user accounting rather than
  // summed from the buckets: hs_user* carries BOTH contentaccessoruserid and
  // groupid, so the same series answers the group and the user level and a group
  // is the sum of its users by construction. Measured equal to the bucket-labelled
  // family to the byte (upload 183347489489, download 203717889813), so the levels
  // still reconcile; this only makes our figures the ones HyperIQ's panels show.
  {
    key: 'group_upload_bytes',
    promql: `sum by (groupid, cluster) (rate(hs_userUpload_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 upload throughput per group (bytes/s), from Cloudian\'s user accounting.',
  },
  {
    key: 'group_download_bytes',
    promql: `sum by (groupid, cluster) (rate(hs_userDownload_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 download throughput per group (bytes/s), from Cloudian\'s user accounting.',
  },
  {
    key: 'group_transactions',
    promql: `sum by (groupid, cluster) (rate(hs_userUpload_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 requests per group (req/s). Twin of hs_requestBodySize_count, so it maps onto request_rate, not onto the s3_*_ops columns.',
  },

  // --- Per-user detail (one series per S3 user) ------------------------------
  // admin_system_* label the user as `user`, hs_user* as `contentaccessoruserid`;
  // the values line up, only the names differ. Both families emit one extra series
  // with the label empty (traffic not attributable to a user) - measured at 0 for
  // bytes - which the inventory guard drops.
  {
    key: 'user_used_bytes',
    promql: 'sum by (user, group, cluster) (admin_system_bytecount)',
    phase: 'configuration',
    help: 'Per-user logical bytes stored, as accounted by Cloudian itself.',
  },
  {
    key: 'user_object_count',
    promql: 'sum by (user, group, cluster) (admin_system_objectcount)',
    phase: 'configuration',
    help: 'Per-user object count, as accounted by Cloudian itself.',
  },
  {
    key: 'user_upload_bytes',
    promql: `sum by (contentaccessoruserid, groupid, cluster) (rate(hs_userUpload_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 upload throughput per user (bytes/s).',
  },
  {
    key: 'user_download_bytes',
    promql: `sum by (contentaccessoruserid, groupid, cluster) (rate(hs_userDownload_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 download throughput per user (bytes/s).',
  },
  {
    key: 'user_transactions',
    promql: `sum by (contentaccessoruserid, groupid, cluster) (rate(hs_userUpload_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 requests per user (req/s). The hs_user* family has only bytes and counts - no duration histogram - so the s3_*_ops and latency columns are summed from the buckets instead.',
  },

  // --- Per-bucket detail (one series per bucket) -----------------------------
  // The raw admin_system_bucket* metrics also carry user/group/instance/nodename
  // labels, so they are collapsed to (bucketname, cluster) here.
  {
    key: 'bucket_list',
    promql: 'admin_system_bucketlist',
    phase: 'configuration',
    help: 'Bucket inventory. Labels give the owner (user, group) and the storage policy (policyname).',
  },
  {
    key: 'bucket_used_bytes',
    promql: 'sum by (bucketname, cluster) (admin_system_bucketbytecount)',
    phase: 'configuration',
    help: 'Per-bucket logical bytes.',
  },
  {
    key: 'bucket_raw_bytes',
    promql: 'sum by (bucketname, cluster) (admin_system_rawbucketbytecount)',
    phase: 'configuration',
    help: 'Per-bucket raw bytes (includes replication / EC overhead).',
  },
  {
    key: 'bucket_object_count',
    promql: 'sum by (bucketname, cluster) (admin_system_bucketobjectcount)',
    phase: 'configuration',
    help: 'Per-bucket object count.',
  },
  {
    key: 'bucket_transactions',
    promql: `sum by (bucketname, cluster) (rate(hs_requestBodySize_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket S3 transaction rate (req/s).',
  },
  {
    key: 'bucket_upload_bytes',
    promql: `sum by (bucketname, cluster) (rate(hs_requestBodySize_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket upload throughput (bytes/s).',
  },
  {
    key: 'bucket_download_bytes',
    promql: `sum by (bucketname, cluster) (rate(hs_responseBodySize_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket download throughput (bytes/s).',
  },
  {
    key: 'bucket_get_ops',
    promql: `sum by (bucketname, cluster) (rate(hs_get_request_duration_microseconds_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket S3 GET operations per second.',
  },
  {
    key: 'bucket_put_ops',
    promql: `sum by (bucketname, cluster) (rate(hs_put_request_duration_microseconds_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket S3 PUT operations per second.',
  },
  {
    key: 'bucket_get_latency_us',
    promql: `sum by (bucketname, cluster) (rate(hs_get_request_duration_microseconds_sum[${RATE_WINDOW}])) / sum by (bucketname, cluster) (rate(hs_get_request_duration_microseconds_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket average S3 GET latency (microseconds).',
  },
  {
    key: 'bucket_put_latency_us',
    promql: `sum by (bucketname, cluster) (rate(hs_put_request_duration_microseconds_sum[${RATE_WINDOW}])) / sum by (bucketname, cluster) (rate(hs_put_request_duration_microseconds_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket average S3 PUT latency (microseconds).',
  },
  {
    key: 'bucket_errors_4xx',
    promql: `sum by (bucketname, cluster) (rate(hs_http_requests_total{http_status=~"4.."}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket rate of HTTP 4xx responses (client/authorization errors).',
  },
  {
    key: 'bucket_errors_5xx',
    promql: `sum by (bucketname, cluster) (rate(hs_http_requests_total{http_status=~"5.."}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-bucket rate of HTTP 5xx responses (server errors).',
  },

  // --- S3 workload, grouped per node ----------------------------------------
  // Everything here is grouped by (nodename, cluster, datacenter) and rolled UP in
  // the collector, so a datacenter is the sum of its nodes, a cluster the sum of
  // its datacenters and the device the sum of its clusters. They cannot disagree.
  //
  // Total operations come from hs_http_requests_total, i.e. ALL HTTP requests,
  // health probes included. That is what HyperIQ's own "Total S3 Requests" and
  // "S3 Operations per Node" panels count, and it is the same series the 4xx/5xx
  // splits come from, so successful = total - 4xx - 5xx adds up exactly. Their
  // per-operation-type panels DO filter healthCheck out, but those answer a
  // different question: which calls are made, not how much traffic there is.
  {
    key: 's3_requests',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_http_requests_total[${RATE_WINDOW}]))`,
    phase: 'performance',
    // Stored as request_rate, NOT as s3_ops_rate: it counts every HTTP request the
    // endpoint served, while s3_ops_rate is GET + PUT. Two populations, see s3Row().
    //
    // hs_http_requests_total also carries series with NO bucketname label - traffic
    // belonging to no bucket at all (health probes, endpoint-level calls). Grouping
    // by nodename keeps them; the per-bucket queries group by bucketname and drop
    // them. The sum over all buckets is therefore LOWER than the cluster figure by
    // exactly that amount. Verified on the reference install, where the only series
    // with traffic was precisely the one without a bucketname.
    help: 'All S3 HTTP requests per node (req/s), health probes and non-bucket traffic included - HyperIQ counts the same way.',
  },
  {
    key: 's3_errors_4xx',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_http_requests_total{http_status=~"4.."}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Rate of HTTP 4xx responses per node (client / authorization errors).',
  },
  {
    key: 's3_errors_5xx',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_http_requests_total{http_status=~"5.."}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Rate of HTTP 5xx responses per node; 503 in particular means the node is overloaded.',
  },
  {
    key: 's3_get_ops',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_get_request_duration_microseconds_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 GET operations per second per node.',
  },
  {
    key: 's3_put_ops',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_put_request_duration_microseconds_count[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 PUT operations per second per node.',
  },
  // Latency arrives as the histogram's SUM and COUNT separately, never as a ready
  // ratio: a parent level divides the summed sums by the summed counts, which IS
  // the op-weighted average. Dividing in PromQL would force us to average ratios
  // instead, and one idle node with a single slow request would drag the cluster.
  {
    key: 's3_get_latency_sum_us',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_get_request_duration_microseconds_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Numerator of the GET latency average per node (microseconds per second).',
  },
  {
    key: 's3_put_latency_sum_us',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_put_request_duration_microseconds_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Numerator of the PUT latency average per node (microseconds per second).',
  },
  // Throughput from the request/response body sizes rather than hs_userUpload /
  // hs_userDownload: those carry user and group but NOT nodename, and the bucket
  // level already uses these two, so the whole tree stays on one source.
  {
    key: 's3_upload_bytes_rate',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_requestBodySize_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 upload throughput per node (bytes/s).',
  },
  {
    key: 's3_download_bytes_rate',
    promql: `sum by (nodename, cluster, datacenter) (rate(hs_responseBodySize_sum[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'S3 download throughput per node (bytes/s).',
  },

  // --- Per-drive identity (node_disk_info) -----------------------------------
  // `path` is the /dev/disk/by-path address (PCI + SCSI target), which survives
  // reboots and device renumbering, unlike `sde`. No `wwn` or `serial` here —
  // these are virtual disks and do not expose them.
  {
    key: 'drive_info',
    promql: `node_disk_info{${HYPERSTORE_JOB},${WHOLE_DISKS}}`,
    phase: 'configuration',
    help: 'Per-drive identity: labels carry path (by-path slot address), model and revision.',
  },

  // --- Per-drive detail (node_disk_*, one series per node + block device) -----
  // WHOLE_DISKS keeps only whole block devices (sda, nvme0n1) and drops the
  // partitions and device-mapper entries that would otherwise double-count.
  {
    key: 'drive_read_io',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_reads_completed_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive read operations per second.',
  },
  {
    key: 'drive_write_io',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_writes_completed_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive write operations per second.',
  },
  {
    key: 'drive_read_bytes',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_read_bytes_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive read throughput (bytes/s).',
  },
  {
    key: 'drive_write_bytes',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_written_bytes_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive write throughput (bytes/s).',
  },
  {
    key: 'drive_read_latency_s',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_read_time_seconds_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}])) / sum by (nodename, cluster, device) (rate(node_disk_reads_completed_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive average read service time (seconds). NaN while the drive is idle.',
  },
  {
    key: 'drive_write_latency_s',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_write_time_seconds_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}])) / sum by (nodename, cluster, device) (rate(node_disk_writes_completed_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive average write service time (seconds). NaN while the drive is idle.',
  },
  {
    key: 'drive_busy',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_io_time_seconds_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}])) * 100`,
    phase: 'performance',
    help: 'Per-drive utilisation (percent of wall-clock time with I/O in flight).',
  },
  {
    key: 'drive_queue',
    promql: `sum by (nodename, cluster, device) (rate(node_disk_io_time_weighted_seconds_total{${HYPERSTORE_JOB},${WHOLE_DISKS}}[${RATE_WINDOW}]))`,
    phase: 'performance',
    help: 'Per-drive average queue depth (weighted I/O time).',
  },
  {
    key: 'drive_capacity_total',
    promql: driveFilesystem('node_filesystem_size_bytes'),
    phase: 'configuration',
    help: 'Per-drive filesystem size of the HyperStore data mountpoints (bytes).',
  },
  {
    key: 'drive_capacity_avail',
    promql: driveFilesystem('node_filesystem_avail_bytes'),
    phase: 'configuration',
    help: 'Per-drive available bytes on the HyperStore data mountpoints.',
  },
];
