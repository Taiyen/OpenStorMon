/**
 * Cloudian HyperStore – types & configuration
 *
 * Data source: Prometheus (PromQL) exposed by Cloudian's HyperIQ appliance.
 */

// ============================================================================
// CONFIGURATION
// ============================================================================

/**
 * Configuration properties for the Cloudian device.
 * Filled from the host configuration and passed in via the task payload.
 */
export interface CloudianProps {
  // Identity (common to all devices)
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  debug: string;
  fetch?: string;

  // Prometheus connection
  prometheusHost: string;
  prometheusProtocol?: 'http' | 'https'; // default 'https'; the port follows from it

  // Authorization: HTTP Basic, the only mode HyperIQ's Prometheus offers.
  apiUsername?: string;
  apiPassword?: string;

  // Transport
  timeout?: number;                     // request timeout in ms, default 30000
}

/** Task information passed to FetchTask / TestTask. */
export interface TaskInfo {
  jwt: string;
  task: string;
  data: CloudianProps;
}

// ============================================================================
// PROMETHEUS RESPONSE (instant query /api/v1/query)
// Kept local to avoid cross-device imports; shape mirrors openshift/types/Api.ts
// ============================================================================

export interface PrometheusMetric {
  __name__?: string;
  instance?: string;
  job?: string;
  [label: string]: string | undefined;
}

export interface PrometheusResult {
  metric: PrometheusMetric;
  /** [ unix_ts, value ] for instant queries */
  value: [number, string];
}

export interface PrometheusResponse {
  status: string;               // 'success' | 'error'
  data: {
    resultType: string;         // 'vector' | 'matrix' | 'scalar' | 'string'
    result: PrometheusResult[];
  };
  errorType?: string;
  error?: string;
}

// ============================================================================
// COLLECTED DATA
// ============================================================================

/** One node discovered from the metrics (inventory). */
export interface CloudianNode {
  /** Node name from labels (nodename), the primary node identity. */
  nodename: string;
  /** Prometheus `instance` label, e.g. "10.0.0.11:9100". */
  instance?: string;
  /** Host part of the instance (without port). */
  host?: string;
  /** Cluster this node belongs to. */
  cluster?: string;
  /** Datacenter this node belongs to. */
  datacenter?: string;
  /** Region label, when present. */
  region?: string;
  /** Node type/role (nodetype label). */
  nodetype?: string;
  /** OS name from node_uname_info (`sysname`), e.g. "Linux". */
  sysname?: string;
  /** Kernel release from node_uname_info (`release`). */
  release?: string;
  /** Scrape reachability (from `up`): true = up. */
  up?: boolean;
}

/** One S3 bucket discovered from the metrics (inventory). */
export interface CloudianBucket {
  /** Bucket name, the primary bucket identity. */
  bucketname: string;
  /** Cluster the bucket belongs to. */
  cluster?: string;
  /** Owning user (canonical user id from the labels). */
  user?: string;
  /** Owning group / tenant. */
  group?: string;
  /** Storage policy assigned to the bucket. */
  policyname?: string;
}

/** Health severity, matching the platform's `Status` enum values. */
export type HealthLevel = 'ok' | 'warning' | 'error' | 'unknown';

/** Health of one node: its scrape state combined with the state of its services. */
export interface NodeHealth {
  node: CloudianNode;
  status: HealthLevel;
  /** Human-readable reason, e.g. "Service down: cassandra". */
  detail: string;
  /** Services of this node with no running process. */
  stopped: string[];
}

/** One HyperStore service on one node (health only – no metrics are stored). */
export interface CloudianService {
  /** Service name from the `groupname` label, e.g. "cassandra". */
  service: string;
  /** Node the service runs on. */
  nodename: string;
  /** Cluster the node belongs to. */
  cluster?: string;
  /** Datacenter the node belongs to. */
  datacenter?: string;
  /** Running processes: 0 means the service is down, undefined that the exporter
   *  reported nothing at all for it (the whole group is missing). */
  procs?: number;
}

/** One group / tenant owning buckets (inventory). */
export interface CloudianGroup {
  /** Group name from the labels, the primary group identity. */
  groupname: string;
  /** Cluster the group belongs to. */
  cluster?: string;
}

/** One S3 user owning buckets (inventory). */
export interface CloudianUser {
  /** User name (admin_system_* `user`, hs_user* `contentaccessoruserid`). */
  username: string;
  /** Owning group / tenant. */
  group?: string;
  /** Cluster the user belongs to. */
  cluster?: string;
}

/** One block device of one node (inventory). */
export interface CloudianDrive {
  /** Block device name without /dev, e.g. "sdb" or "nvme0n1". */
  device: string;
  /** Node the drive belongs to. */
  nodename: string;
  /** Cluster the node belongs to. */
  cluster?: string;
  /** True when the drive backs a HyperStore data mountpoint. */
  dataDisk?: boolean;
  /** /dev/disk/by-path address, e.g. "pci-0000:03:00.0-scsi-0:0:4:0". Stable
   *  across reboots and device renumbering, so it identifies the slot. */
  path?: string;
  /** Disk model reported by the kernel, e.g. "Virtual_disk". */
  model?: string;
}

export interface CloudianCollectedData {
  collectionTimestamp: string;
  /** Raw instant-query results keyed by QueryDef.key. */
  queryResults: Record<string, PrometheusResult[]>;
  /** Node/instance inventory derived from the query results. */
  nodes: CloudianNode[];
  /** Bucket inventory derived from the query results. */
  buckets: CloudianBucket[];
  /** Group inventory derived from the bucket inventory. */
  groups: CloudianGroup[];
  /** User inventory derived from the bucket inventory. */
  users: CloudianUser[];
  /** Service inventory derived from the process exporter. */
  services: CloudianService[];
  /** Drive inventory derived from the query results. */
  drives: CloudianDrive[];
}
