/**
 * Cloudian – core class shared by TestTask and FetchTask.
 *
 * Wraps the Prometheus HTTP API (instant queries via /api/v1/query) using the
 * shared RequestBuilder. It can authenticate, run the PromQL catalog, build a
 * node inventory, and map node metrics into the backend architecture/perf model.
 */

import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import {
  CloudianProps,
  CloudianCollectedData,
  CloudianNode,
  CloudianBucket,
  CloudianGroup,
  CloudianUser,
  CloudianService,
  HealthLevel,
  NodeHealth,
  CloudianDrive,
  PrometheusResponse,
  PrometheusResult,
} from "./Types";
import { QueryDef, CLOUDIAN_QUERIES } from "./CloudianQueries";

/** Sample query used to verify authorization / reachability. */
const SAMPLE_QUERY = "up";

export class Cloudian {
  /**
   * HyperIQ installs both endpoints with no port choice of its own, so the scheme is
   * what varies between installs and the port follows from it. The form therefore
   * offers the protocol and no port field - the same shape DiDRAC, HPE iLO, HPE
   * OneView, Lenovo XClarity and Supermicro use.
   */
  private static readonly PORTS: Record<'http' | 'https', number> = { http: 3000, https: 3443 };
  private static readonly BASE_PATH = '/prometheus';

  private readonly host: string;
  private readonly protocol: 'http' | 'https';
  private readonly timeout: number;
  private readonly config: CloudianProps;
  private readonly logger?: ServiceLogger;

  constructor(config: CloudianProps, logger?: ServiceLogger) {
    this.config = config;
    this.logger = logger;
    this.host = config.prometheusHost;
    this.protocol = config.prometheusProtocol === 'http' ? 'http' : 'https';
    this.timeout = config.timeout ?? 30000;
  }

  /** TCP port the endpoint listens on, derived from the protocol. */
  get port(): number {
    return Cloudian.PORTS[this.protocol];
  }

  /** Base URL of the Prometheus endpoint (no trailing slash). */
  get baseUrl(): string {
    return `${this.protocol}://${this.host}:${Cloudian.PORTS[this.protocol]}${Cloudian.BASE_PATH}`;
  }

  /**
   * HTTP Basic, the only mode HyperIQ's Prometheus offers. Always sent, even when the
   * credentials are blank: an explicit 401 in the connection test beats a silent
   * anonymous request that fails later for a reason nobody can see.
   */
  private buildAuthHeaders(): Record<string, string> {
    const encoded = Buffer.from(`${this.config.apiUsername ?? ''}:${this.config.apiPassword ?? ''}`).toString('base64');
    return { authorization: `Basic ${encoded}` };
  }

  /**
   * Low-level GET returning parsed JSON from a Prometheus API path.
   * @param path path beginning with '/', e.g. '/api/v1/query?query=up'
   * @throws on non-2xx HTTP status or JSON parse failure
   */
  private async getJson<T>(path: string): Promise<T> {
    const url = `${this.baseUrl}${path}`;

    const response = await RequestBuilder.simpleRequest(
      {
        protocol: this.protocol === 'http' ? PROTO.HTTP : PROTO.HTTPS,
        url,
        method: RequestMethod.GET,
        timeout: this.timeout,
        headers: {
          accept: 'application/json',
          ...this.buildAuthHeaders(),
        },
      },
      true,
      undefined,
      undefined,
      1
    );

    const statusCode = response.statusCode ?? 0;
    if (statusCode < 200 || statusCode >= 300) {
      throw new Error(`HTTP ${statusCode} for ${url}`);
    }

    try {
      return JSON.parse(response.body ?? '{}') as T;
    } catch (e: any) {
      throw new Error(`Failed to parse response for ${path}: ${e.message}`);
    }
  }

  /**
   * Run a Prometheus instant query (/api/v1/query).
   * @param promql PromQL expression
   * @throws on HTTP error or Prometheus-level error status
   */
  async query(promql: string): Promise<PrometheusResponse> {
    this.log(`Prometheus query: ${promql}`, 2);

    const parsed = await this.getJson<PrometheusResponse>(
      `/api/v1/query?query=${encodeURIComponent(promql)}`
    );

    if (parsed.status !== 'success') {
      throw new Error(`Prometheus status '${parsed.status}': ${parsed.error ?? 'unknown error'}`);
    }

    this.log(`  -> ${parsed.data?.result?.length ?? 0} series`, 2);
    return parsed;
  }

  /**
   * Verify authorization / reachability by running a single sample query.
   * Never throws – returns a structured result for the TestTask.
   */
  async testConnection(): Promise<{ ok: boolean; message: string; series: number }> {
    try {
      const result = await this.query(SAMPLE_QUERY);
      const series = result.data?.result?.length ?? 0;
      return {
        ok: true,
        message: `Prometheus reachable at ${this.baseUrl} (sample query '${SAMPLE_QUERY}' returned ${series} series)`,
        series,
      };
    } catch (error: any) {
      return {
        ok: false,
        message: `Prometheus query failed: ${error.message}`,
        series: 0,
      };
    }
  }

  /**
   * Run a set of catalog queries. Each query is fault-tolerant: a failure yields
   * an empty result for that key and is logged, so one bad query never aborts the
   * whole collection.
   * @param defs queries to run (defaults to the full catalog)
   */
  async runQueries(defs: QueryDef[] = CLOUDIAN_QUERIES): Promise<Record<string, PrometheusResult[]>> {
    const out: Record<string, PrometheusResult[]> = {};

    for (const def of defs) {
      try {
        const response = await this.query(def.promql);
        out[def.key] = response.data?.result ?? [];
        const first = out[def.key][0];
        const labels = first ? Object.keys(first.metric).join(',') : '';
        const sampleVal = first?.value?.[1];
        this.log(
          `[query] ${def.key}: ${out[def.key].length} series` +
          (labels ? ` [labels: ${labels}]` : '') +
          (sampleVal !== undefined ? ` [sample: ${sampleVal}]` : ''),
          1
        );
      } catch (error: any) {
        out[def.key] = [];
        this.log(`[query] ${def.key} FAILED: ${error.message}`);
      }
    }

    return out;
  }

  /**
   * Derive the node inventory from query results. Nodes are keyed by
   * cluster + nodename (so identical node names under different clusters stay
   * distinct). `target_up` covers all nodes (with cluster/datacenter/region/
   * nodetype labels + reachability); `node_info` enriches the ones running
   * node_exporter.
   */
  private buildNodeInventory(results: Record<string, PrometheusResult[]>): CloudianNode[] {
    const byKey = new Map<string, CloudianNode>();

    const ingest = (series: PrometheusResult[] | undefined, isUp: boolean): void => {
      for (const r of series ?? []) {
        const m = r.metric;
        const nodename = m.nodename || m.instance;
        if (!nodename) continue;

        const key = Cloudian.nodeKey(m.cluster, nodename);
        let node = byKey.get(key);
        if (!node) {
          node = { nodename };
          byKey.set(key, node);
        }

        if (m.instance) {
          node.instance = m.instance;
          node.host = m.instance.split(':')[0];
        }
        if (m.cluster) node.cluster = m.cluster;
        if (m.datacenter) node.datacenter = m.datacenter;
        if (m.region) node.region = m.region;
        if (m.nodetype) node.nodetype = m.nodetype;
        if (m.sysname) node.sysname = m.sysname;
        if (m.release) node.release = m.release;
        if (isUp) node.up = node.up || r.value?.[1] === '1';
      }
    };

    ingest(results['target_up'], true);
    ingest(results['node_info'], false);

    // Keep only real Cloudian nodes: those carrying both cluster and datacenter
    // labels. This drops non-storage scrape targets (the Prometheus itself, the
    // HyperIQ appliance, load balancers). Skipped targets are logged, never
    // dropped silently.
    const all = Array.from(byKey.values());
    const nodes = all.filter((n) => n.cluster && n.datacenter);
    const skipped = all.filter((n) => !(n.cluster && n.datacenter));
    // Debug, not info: the skipped targets (the Prometheus itself, nginx, the HyperIQ
    // appliance) are a steady state, not an event, so at info this would repeat the
    // same line every five minutes forever.
    if (skipped.length > 0) {
      this.log(`[inventory] skipped ${skipped.length} non-node target(s) (missing cluster/datacenter): ${skipped.map((n) => n.nodename).join(', ')}`, 1);
    }

    return nodes;
  }

  /**
   * Bucket inventory. `bucket_list` carries the owner and storage-policy labels;
   * the per-bucket gauges are used as a fallback so a bucket that only shows up
   * in the byte/object counters is still discovered.
   */
  private buildBucketInventory(results: Record<string, PrometheusResult[]>): CloudianBucket[] {
    const byKey = new Map<string, CloudianBucket>();

    const ingest = (series: PrometheusResult[] | undefined): void => {
      for (const r of series ?? []) {
        const m = r.metric;
        const bucketname = m.bucketname;
        if (!bucketname) continue;

        const key = Cloudian.bucketKey(m.cluster, bucketname);
        let bucket = byKey.get(key);
        if (!bucket) {
          bucket = { bucketname };
          byKey.set(key, bucket);
        }

        if (m.cluster) bucket.cluster = m.cluster;
        if (m.user) bucket.user = m.user;
        if (m.group) bucket.group = m.group;
        if (m.policyname) bucket.policyname = m.policyname;
      }
    };

    ingest(results['bucket_list']);
    ingest(results['bucket_used_bytes']);
    ingest(results['bucket_object_count']);

    // The hs_* request counters are labelled per bucket too, and they can carry
    // names the admin exporter does not list (requests that are not scoped to a
    // bucket, or a bucket deleted since the last admin scrape). Those series are
    // dropped during mapping, so report them instead of losing them silently.
    const unmatched = new Set<string>();
    for (const r of results['bucket_transactions'] ?? []) {
      const bucketname = r.metric.bucketname;
      if (!bucketname) continue;
      const key = Cloudian.bucketKey(r.metric.cluster, bucketname);
      if (!byKey.has(key)) unmatched.add(bucketname);
    }
    if (unmatched.size > 0) {
      this.log(`[inventory] ${unmatched.size} bucket series not in the admin bucket list, ignored: ${Array.from(unmatched).join(', ')}`);
    }

    return Array.from(byKey.values());
  }

  /**
   * Group inventory, derived from the buckets rather than from the group gauges:
   * admin_system_bytecount also carries Cloudian's system group ("0", user
   * "admin"), which owns no buckets and would show up as an empty tree node.
   * Taking the groups off the bucket list means the tree and the bucket parents
   * cannot disagree either.
   */
  private buildGroupInventory(buckets: CloudianBucket[]): CloudianGroup[] {
    const byKey = new Map<string, CloudianGroup>();

    for (const bucket of buckets) {
      if (!bucket.group) continue;
      const key = Cloudian.groupKey(bucket.cluster, bucket.group);
      if (!byKey.has(key)) {
        byKey.set(key, { groupname: bucket.group, cluster: bucket.cluster });
      }
    }

    return Array.from(byKey.values());
  }

  /**
   * User inventory, taken off the bucket list for the same reason the groups are:
   * admin_system_bytecount also carries Cloudian's own "admin" user, which owns no
   * bucket. A user owning no bucket therefore never appears - its capacity is zero
   * anyway, and the tree and the bucket parents cannot disagree.
   */
  private buildUserInventory(buckets: CloudianBucket[]): CloudianUser[] {
    const byKey = new Map<string, CloudianUser>();

    for (const bucket of buckets) {
      if (!bucket.user) continue;
      const key = Cloudian.userKey(bucket.cluster, bucket.user);
      if (!byKey.has(key)) {
        byKey.set(key, { username: bucket.user, group: bucket.group, cluster: bucket.cluster });
      }
    }

    return Array.from(byKey.values());
  }

  /**
   * The HyperStore services every node is expected to run. Hard-coded on purpose:
   * the exporter drops a group ENTIRELY when nothing in it is running, so a
   * service that died is indistinguishable from one that never existed. Without a
   * list to check against, a dead cassandra would simply vanish from the table and
   * everything left would look healthy.
   */
  private static readonly EXPECTED_SERVICES = [
    'admin', 'cassandra', 'cloudians3', 'cmc', 'hyperstore',
    'iam', 'redis-credentials', 'redis-qos', 'redismon',
  ];

  /**
   * Service inventory: the expected list crossed with the node inventory, filled in
   * from the process exporter. A service the exporter did not report at all keeps
   * `procs` undefined and reads as "unknown" rather than silently disappearing.
   * Services outside the expected list are still reported if they turn up.
   */
  private buildServiceInventory(
    results: Record<string, PrometheusResult[]>,
    nodes: CloudianNode[],
  ): CloudianService[] {
    const knownNodes = new Map(nodes.map((n) => [Cloudian.nodeKey(n.cluster, n.nodename), n]));
    const byKey = new Map<string, CloudianService>();

    // Start from the expectation, so a missing service has a row to land in.
    for (const node of nodes) {
      for (const service of Cloudian.EXPECTED_SERVICES) {
        byKey.set(`${Cloudian.nodeKey(node.cluster, node.nodename)}::${service}`, {
          service,
          nodename: node.nodename,
          cluster: node.cluster,
          datacenter: node.datacenter,
        });
      }
    }

    for (const r of results['service_procs'] ?? []) {
      const { groupname, nodename } = r.metric;
      if (!groupname || !nodename) continue;

      const node = knownNodes.get(Cloudian.nodeKey(r.metric.cluster, nodename));
      if (!node) continue;

      const procs = Number(r.value?.[1]);
      if (!Number.isFinite(procs)) continue;

      byKey.set(`${Cloudian.nodeKey(node.cluster, nodename)}::${groupname}`, {
        service: groupname,
        nodename,
        cluster: node.cluster,
        datacenter: node.datacenter,
        procs,
      });
    }

    return Array.from(byKey.values()).sort((a, b) =>
      a.nodename.localeCompare(b.nodename) || a.service.localeCompare(b.service));
  }

  /**
   * Drive inventory: every whole block device reported by node_exporter, tagged
   * with whether it backs a HyperStore data mountpoint. Drives are matched to the
   * node inventory, so devices of non-Cloudian scrape targets are dropped.
   */
  private buildDriveInventory(
    results: Record<string, PrometheusResult[]>,
    nodes: CloudianNode[],
  ): CloudianDrive[] {
    const knownNodes = new Set(nodes.map((n) => Cloudian.nodeKey(n.cluster, n.nodename)));
    const byKey = new Map<string, CloudianDrive>();

    const ingest = (series: PrometheusResult[] | undefined, isDataDisk: boolean): void => {
      for (const r of series ?? []) {
        const m = r.metric;
        const device = m.device;
        const nodename = m.nodename;
        if (!device || !nodename) continue;
        if (!knownNodes.has(Cloudian.nodeKey(m.cluster, nodename))) continue;

        const key = Cloudian.driveKey(m.cluster, nodename, device);
        let drive = byKey.get(key);
        if (!drive) {
          drive = { device, nodename, cluster: m.cluster };
          byKey.set(key, drive);
        }
        if (isDataDisk) drive.dataDisk = true;
        if (m.path) drive.path = m.path;
        if (m.model) drive.model = m.model;
      }
    };

    ingest(results['drive_info'], false);
    ingest(results['drive_read_io'], false);
    ingest(results['drive_write_io'], false);
    ingest(results['drive_busy'], false);
    // Capacity series only exist for the HyperStore data mountpoints.
    ingest(results['drive_capacity_total'], true);

    return Array.from(byKey.values());
  }

  /**
   * Collect all data from Prometheus: run the query catalog and build
   * the node inventory. Returns a structured snapshot and logs a summary. This is
   * the first real pass – Cloudian-specific storage metrics are added once their
   * queries are provided (see the pending entries in CloudianQueries.ts).
   */
  async collectData(): Promise<CloudianCollectedData> {
    this.log('Starting data collection...', 1);

    const queryResults = await this.runQueries();
    const nodes = this.buildNodeInventory(queryResults);
    const buckets = this.buildBucketInventory(queryResults);
    const groups = this.buildGroupInventory(buckets);
    const users = this.buildUserInventory(buckets);
    const drives = this.buildDriveInventory(queryResults, nodes);
    const services = this.buildServiceInventory(queryResults, nodes);

    // Summary
    const upCount = nodes.filter((n) => n.up).length;
    const servicesDown = services.filter((s) => Cloudian.serviceStatus(s) === 'error').length;
    const servicesUnknown = services.filter((s) => s.procs === undefined).length;
    const totalSeries = Object.values(queryResults).reduce((sum, r) => sum + r.length, 0);
    this.log(`[summary] ${nodes.length} nodes (up: ${upCount}), ${groups.length} groups, ${users.length} users, ${buckets.length} buckets, ${drives.length} drives, ${services.length} services (down: ${servicesDown}, unknown: ${servicesUnknown}), ${totalSeries} series from ${Object.keys(queryResults).length} queries`);
    for (const n of nodes) {
      this.log(`[node] ${n.nodename} cluster=${n.cluster ?? '?'} region=${n.region ?? '?'} dc=${n.datacenter ?? '?'} type=${n.nodetype ?? '?'} up=${n.up ? 'yes' : 'no'}`, 1);
    }
    for (const g of groups) {
      this.log(`[group] ${g.groupname} cluster=${g.cluster ?? '?'}`, 1);
    }
    for (const u of users) {
      this.log(`[user] ${u.username} cluster=${u.cluster ?? '?'} group=${u.group ?? '?'}`, 1);
    }
    for (const b of buckets) {
      this.log(`[bucket] ${b.bucketname} cluster=${b.cluster ?? '?'} user=${b.user ?? '?'} group=${b.group ?? '?'} policy=${b.policyname ?? '?'}`, 1);
    }
    for (const d of drives) {
      this.log(`[drive] ${d.nodename}:${d.device} cluster=${d.cluster ?? '?'} data=${d.dataDisk ? 'yes' : 'no'} path=${d.path ?? '?'}`, 1);
    }
    for (const s of services) {
      this.log(`[service] ${s.nodename}:${s.service} procs=${s.procs ?? 'n/a'} status=${Cloudian.serviceStatus(s)}`, 1);
    }

    return {
      collectionTimestamp: new Date().toISOString(),
      queryResults,
      nodes,
      buckets,
      groups,
      users,
      drives,
      services,
    };
  }

  // --- Mapping into the backend metric model ---------------------------------

  /**
   * Node key used to match inventory entries with metric series. A node belongs
   * to exactly one datacenter, so cluster + nodename identifies it; keeping the
   * datacenter out of the key means a datacenter rename does not re-identify
   * the node.
   */
  private static nodeKey(cluster: string | undefined, nodename: string): string {
    return `${cluster ?? ''}::${nodename}`;
  }

  /** Bucket key used to match inventory entries with metric series. */
  private static bucketKey(cluster: string | undefined, bucketname: string): string {
    return `${cluster ?? ''}::${bucketname}`;
  }

  /** Group key used to match inventory entries with metric series. */
  private static groupKey(cluster: string | undefined, groupname: string): string {
    return `${cluster ?? ''}::${groupname}`;
  }

  /** User key used to match inventory entries with metric series. */
  private static userKey(cluster: string | undefined, username: string): string {
    return `${cluster ?? ''}::${username}`;
  }

  /** Drive key: a device name is only unique within its node. */
  private static driveKey(cluster: string | undefined, nodename: string, device: string): string {
    return `${cluster ?? ''}::${nodename}::${device}`;
  }

  /** Node key of the node a drive belongs to. */
  private static driveNodeKey(drive: CloudianDrive): string {
    return Cloudian.nodeKey(drive.cluster, drive.nodename);
  }

  /** Stable architecture item_id for a node (cluster + nodename scoped). */
  private nodeItemId(node: CloudianNode): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.node.${node.cluster ?? ''}.${node.nodename}`);
  }

  /** Stable architecture item_id for a bucket (cluster + bucketname scoped). */
  private bucketItemId(bucket: CloudianBucket): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.bucket.${bucket.cluster ?? ''}.${bucket.bucketname}`);
  }

  /** Stable architecture item_id for a group (cluster + group name scoped). */
  private groupItemId(group: CloudianGroup): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.group.${group.cluster ?? ''}.${group.groupname}`);
  }

  /** Stable architecture item_id for a user (cluster + user name scoped). */
  private userItemId(user: CloudianUser): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.user.${user.cluster ?? ''}.${user.username}`);
  }

  /** Stable architecture item_id for a drive (cluster + nodename + device scoped). */
  private driveItemId(drive: CloudianDrive): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.drive.${drive.cluster ?? ''}.${drive.nodename}.${drive.device}`);
  }

  /** Stable architecture item_id for a cluster. */
  private clusterItemId(cluster: string): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.cluster.${cluster}`);
  }

  /**
   * Stable architecture item_id for a datacenter, scoped by cluster – the same
   * datacenter name under two clusters yields two distinct tree items.
   */
  private datacenterItemId(cluster: string, datacenter: string): string {
    return UtilityFunctions.createHashKey(`${this.config.hostcfg_id}.datacenter.${cluster}.${datacenter}`);
  }

  /**
   * Single numeric value of a query that returns one unlabelled series
   * (cluster-wide gauges). Returns undefined for missing data or NaN.
   */
  private scalarValue(results: Record<string, PrometheusResult[]>, queryKey: string): number | undefined {
    const first = results[queryKey]?.[0];
    if (!first) return undefined;
    const value = Number(first.value?.[1]);
    return Number.isFinite(value) ? value : undefined;
  }

  /** Index a query's result series by node key (`cluster::nodename`). */
  private valuesByNode(results: Record<string, PrometheusResult[]>, queryKey: string): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const nodename = r.metric.nodename;
      if (!nodename) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(Cloudian.nodeKey(r.metric.cluster, nodename), value);
    }
    return map;
  }

  /**
   * Index a per-mode query by node, then by the `mode` label. valuesByNode cannot
   * be used here: several series share one node key and would overwrite each other.
   */
  private valuesByNodeMode(results: Record<string, PrometheusResult[]>, queryKey: string): Map<string, Record<string, number>> {
    const map = new Map<string, Record<string, number>>();
    for (const r of results[queryKey] ?? []) {
      const { nodename, mode } = r.metric;
      if (!nodename || !mode) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      const key = Cloudian.nodeKey(r.metric.cluster, nodename);
      const byMode = map.get(key) ?? {};
      byMode[mode] = value;
      map.set(key, byMode);
    }
    return map;
  }

  /**
   * Index a query's result series by node, taking a LABEL instead of the sample
   * value. Info-style metrics (node_os_info, hyperstore_backend_ip_address) carry
   * everything in labels and always sample 1, so valuesByNode is useless for them.
   */
  private labelByNode(results: Record<string, PrometheusResult[]>, queryKey: string, label: string): Map<string, string> {
    const map = new Map<string, string>();
    for (const r of results[queryKey] ?? []) {
      const nodename = r.metric.nodename;
      const value = r.metric[label];
      if (!nodename || !value) continue;
      map.set(Cloudian.nodeKey(r.metric.cluster, nodename), value);
    }
    return map;
  }

  /** Index a query's result series by bucket key (`cluster::bucketname`). */
  private valuesByBucket(results: Record<string, PrometheusResult[]>, queryKey: string): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const bucketname = r.metric.bucketname;
      if (!bucketname) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(Cloudian.bucketKey(r.metric.cluster, bucketname), value);
    }
    return map;
  }

  /**
   * Index a query's result series by node and mountpoint (`cluster::node::mount`).
   * Used only by the filesystem table, which is configuration, not a time series.
   */
  private valuesByMountpoint(results: Record<string, PrometheusResult[]>, queryKey: string): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const { nodename, mountpoint } = r.metric;
      if (!nodename || !mountpoint) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(`${Cloudian.nodeKey(r.metric.cluster, nodename)}::${mountpoint}`, value);
    }
    return map;
  }

  /** Index a query's result series by the `cluster` label alone. */
  private valuesByCluster(results: Record<string, PrometheusResult[]>, queryKey: string): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const cluster = r.metric.cluster;
      if (!cluster) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(cluster, value);
    }
    return map;
  }

  /**
   * Per-band write counts per cluster, from the cumulative `le` histogram buckets.
   * Each bucket counts everything up to its bound, so a band is the difference
   * from the previous bound; +Inf closes the last one. Bounds that the exporter
   * does not publish are simply absent from the result and skipped.
   */
  private objectSizeBands(results: Record<string, PrometheusResult[]>): Map<string, Record<string, number>> {
    const byCluster = new Map<string, Map<number, number>>();

    for (const r of results['object_size_buckets'] ?? []) {
      const { cluster, le } = r.metric;
      if (!cluster || !le) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      const bound = le === '+Inf' ? Infinity : Number(le);
      if (Number.isNaN(bound)) continue;

      const buckets = byCluster.get(cluster) ?? new Map<number, number>();
      buckets.set(bound, value);
      byCluster.set(cluster, buckets);
    }

    const out = new Map<string, Record<string, number>>();
    for (const [cluster, buckets] of byCluster) {
      const bounds = Array.from(buckets.keys()).sort((a, b) => a - b);
      const bands: Record<string, number> = {};
      let previous = 0;

      for (const bound of bounds) {
        const key = Cloudian.OBJECT_SIZE_KEYS[bound];
        const cumulative = buckets.get(bound) ?? 0;
        // Counters only grow, but `increase` extrapolates, so a neighbouring pair
        // can come back a hair out of order – clamp rather than store a negative.
        if (key) bands[key] = Math.max(0, cumulative - previous);
        previous = cumulative;
      }

      if (Object.keys(bands).length > 0) out.set(cluster, bands);
    }

    return out;
  }

  /** Index a query's result series by group key (`cluster::groupname`). */
  private valuesByGroup(results: Record<string, PrometheusResult[]>, queryKey: string, label = 'group'): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const group = r.metric[label];
      if (!group) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(Cloudian.groupKey(r.metric.cluster, group), value);
    }
    return map;
  }

  /**
   * Values keyed by user. The label name differs by family - admin_system_* says
   * `user`, hs_user* says `contentaccessoruserid` - so the caller names it. Series
   * with the label empty carry traffic not attributable to a user and are dropped.
   */
  private valuesByUser(results: Record<string, PrometheusResult[]>, queryKey: string, label = 'user'): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const username = r.metric[label];
      if (!username) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(Cloudian.userKey(r.metric.cluster, username), value);
    }
    return map;
  }

  /**
   * Index a query's result series by drive key (`cluster::nodename::device`).
   * The latency queries divide two rates, so an idle drive yields NaN – those
   * samples are dropped rather than stored as zero.
   */
  private valuesByDrive(results: Record<string, PrometheusResult[]>, queryKey: string): Map<string, number> {
    const map = new Map<string, number>();
    for (const r of results[queryKey] ?? []) {
      const { nodename, device } = r.metric;
      if (!nodename || !device) continue;
      const value = Number(r.value?.[1]);
      if (!Number.isFinite(value)) continue;
      map.set(Cloudian.driveKey(r.metric.cluster, nodename, device), value);
    }
    return map;
  }

  /**
   * Architecture tree: device -> cluster -> datacenter -> node -> drive, with
   * group -> bucket off the cluster as well. Every item lists the device as a parent
   * (menu and overview look children up by the device item_id) with the intermediate
   * level appended after it, and parents come before their children.
   *
   * No `object_id`: the save path derives it from hw_type and discards what a
   * collector sends. It marks the KIND of row, not the item.
   */
  generateArchitecture(data: CloudianCollectedData): any[] {
    const hostcfgId = this.config.hostcfg_id;
    const hwType = this.config.microservice;

    const arch: any[] = [
      {
        item_id: hostcfgId,
        label: this.config.hostalias,
        hw_type: hwType,
        subsystem: 'device',
        parents: [],
        hostcfg_id: hostcfgId,
      },
    ];

    const seenClusters = new Set<string>();
    const seenDatacenters = new Set<string>();

    for (const node of data.nodes) {
      const cluster = node.cluster;
      const datacenter = node.datacenter;
      // Inventory is filtered to nodes carrying both labels, so this is defensive.
      if (!cluster || !datacenter) continue;

      if (!seenClusters.has(cluster)) {
        seenClusters.add(cluster);
        arch.push({
          item_id: this.clusterItemId(cluster),
          label: cluster,
          hw_type: hwType,
          subsystem: 'cluster',
          parents: [hostcfgId],
          hostcfg_id: hostcfgId,
        });
      }

      const dcKey = `${cluster}::${datacenter}`;
      if (!seenDatacenters.has(dcKey)) {
        seenDatacenters.add(dcKey);
        arch.push({
          item_id: this.datacenterItemId(cluster, datacenter),
          label: datacenter,
          hw_type: hwType,
          subsystem: 'datacenter',
          parents: [hostcfgId, this.clusterItemId(cluster)],
          hostcfg_id: hostcfgId,
        });
      }

      arch.push({
        item_id: this.nodeItemId(node),
        label: node.nodename,
        hw_type: hwType,
        subsystem: 'node',
        parents: [hostcfgId, this.datacenterItemId(cluster, datacenter)],
        hostcfg_id: hostcfgId,
      });
    }

    // Drives hang off their node.
    const nodeIdByKey = new Map<string, string>();
    for (const node of data.nodes) {
      nodeIdByKey.set(Cloudian.nodeKey(node.cluster, node.nodename), this.nodeItemId(node));
    }
    for (const drive of data.drives) {
      const nodeId = nodeIdByKey.get(Cloudian.driveNodeKey(drive));
      // Inventory is already filtered to known nodes, so this is defensive.
      if (!nodeId) continue;
      arch.push({
        item_id: this.driveItemId(drive),
        label: `${drive.nodename}:${drive.device}`,
        hw_type: hwType,
        subsystem: 'drive',
        parents: [hostcfgId, nodeId],
        hostcfg_id: hostcfgId,
      });
    }

    // Groups are cluster-scoped, like the buckets they own. Emitted before the
    // buckets so a bucket's group parent always resolves.
    const groupIdByKey = new Map<string, string>();
    for (const group of data.groups) {
      const parents = [hostcfgId];
      if (group.cluster && seenClusters.has(group.cluster)) {
        parents.push(this.clusterItemId(group.cluster));
      }
      groupIdByKey.set(Cloudian.groupKey(group.cluster, group.groupname), this.groupItemId(group));
      arch.push({
        item_id: this.groupItemId(group),
        label: group.groupname,
        hw_type: hwType,
        subsystem: 'group',
        parents,
        hostcfg_id: hostcfgId,
      });
    }

    // Users sit between their group and their buckets. The cluster is listed as a
    // parent too, which is what makes the flat "every user of the cluster" folder
    // possible next to the per-group one - the menu asks for direct children of a
    // parent, so a user needs both.
    const userIdByKey = new Map<string, string>();
    for (const user of data.users) {
      const parents = [hostcfgId];
      if (user.cluster && seenClusters.has(user.cluster)) {
        parents.push(this.clusterItemId(user.cluster));
      }
      const ownerGroupId = user.group ? groupIdByKey.get(Cloudian.groupKey(user.cluster, user.group)) : undefined;
      if (ownerGroupId) parents.push(ownerGroupId);
      userIdByKey.set(Cloudian.userKey(user.cluster, user.username), this.userItemId(user));
      arch.push({
        item_id: this.userItemId(user),
        label: user.username,
        hw_type: hwType,
        subsystem: 'user',
        parents,
        hostcfg_id: hostcfgId,
      });
    }

    // Buckets are cluster-scoped, not node-scoped, and additionally belong to a
    // user. BOTH are listed as parents: the menu shows the buckets of a cluster
    // (every group together) as well as the buckets of a single user, and each of
    // those views is one query for the children of that parent. A bucket whose
    // owner label is empty keeps the cluster parent and simply shows under no user.
    for (const bucket of data.buckets) {
      const parents = [hostcfgId];
      if (bucket.cluster && seenClusters.has(bucket.cluster)) {
        parents.push(this.clusterItemId(bucket.cluster));
      }
      const ownerId = bucket.user ? userIdByKey.get(Cloudian.userKey(bucket.cluster, bucket.user)) : undefined;
      if (ownerId) parents.push(ownerId);
      arch.push({
        item_id: this.bucketItemId(bucket),
        label: bucket.bucketname,
        hw_type: hwType,
        subsystem: 'bucket',
        parents,
        hostcfg_id: hostcfgId,
      });
    }

    return arch;
  }

  /** Roll-up status from node up-counts. */
  private rollupStatus(up: number, total: number): 'ok' | 'warning' | 'error' {
    if (total === 0) return 'ok';
    if (up === total) return 'ok';
    return up === 0 ? 'error' : 'warning';
  }

  /** The more severe of two statuses. */
  private static worst(a: HealthLevel, b: HealthLevel): HealthLevel {
    const rank = { ok: 0, warning: 1, error: 2 };
    return rank[b] > rank[a] ? b : a;
  }

  /**
   * State of one service: no data at all is `unknown`, not an error – the exporter
   * may simply not report the group, and calling that an outage would cry wolf.
   */
  private static serviceStatus(service: CloudianService): HealthLevel {
    if (service.procs === undefined) return 'unknown';
    return service.procs < 1 ? 'error' : 'ok';
  }

  /** Health of one node: its scrape state plus the state of its services. */
  private nodeHealth(data: CloudianCollectedData): NodeHealth[] {
    return data.nodes.map((node) => {
      const nk = Cloudian.nodeKey(node.cluster, node.nodename);
      const services = data.services.filter((s) => Cloudian.nodeKey(s.cluster, s.nodename) === nk);
      const stopped = services.filter((s) => Cloudian.serviceStatus(s) === 'error').map((s) => s.service);

      if (node.up === false) {
        return { node, status: 'error' as HealthLevel, detail: 'Node down', stopped };
      }
      if (stopped.length > 0) {
        // A stopped HyperStore service is an outage of that function, not a
        // degradation, so it is an error rather than a warning.
        return { node, status: 'error' as HealthLevel, detail: `Service down: ${stopped.join(', ')}`, stopped };
      }
      return {
        node,
        status: 'ok' as HealthLevel,
        detail: services.length > 0 ? `Node up, ${services.length} services up` : 'Node up',
        stopped,
      };
    });
  }

  /**
   * Health status: ONE row, for the device – the convention of the whole Storage
   * class, where every hw_type resolves to `explicit: 'device'` and the collectors
   * match. Per-item rows exist only where a sub-item is something you subscribe to
   * on its own. Node and service state is rolled UP into this row and kept in full
   * in health_status_data, which is what the page renders.
   */
  generateHealthStatus(data: CloudianCollectedData): any[] {
    const health = this.nodeHealth(data);
    const up = health.filter((h) => h.node.up !== false).length;
    const stopped = data.services.filter((s) => Cloudian.serviceStatus(s) === 'error');
    const status = health.reduce<HealthLevel>((acc, h) => Cloudian.worst(acc, h.status), 'ok');

    let detail = `${up}/${health.length} nodes up`;
    if (stopped.length > 0) {
      detail += `, ${stopped.length} service(s) down: ${stopped.map((s) => `${s.nodename}/${s.service}`).join(', ')}`;
    }

    return [{
      name: 'Device',
      item_id: this.config.hostcfg_id,
      label: this.config.hostalias,
      status,
      data: detail,
    }];
  }

  /**
   * Health status DETAIL, stored as the `health_status_data` item property. This
   * is where everything health-related lives – the health_status table carries
   * only the rolled-up device status. One array per component kind, each rendered
   * as its own table on the device's Health Status page; the same channel
   * pureblade, ibmcoss, netapp and the tape libraries use.
   */
  generateHealthStatusData(data: CloudianCollectedData): Record<string, any> {
    return {
      [this.config.hostcfg_id]: {
        health_status_data: {
          // No per-node reason: which service is down is the next table's job, and
          // the only reason worth a sentence is the device's overall one.
          nodes: this.nodeHealth(data).map((h) => ({
            cluster: h.node.cluster ?? '',
            datacenter: h.node.datacenter ?? '',
            node: h.node.nodename,
            status: h.status,
          })),
          services: data.services.map((s) => ({
            cluster: s.cluster ?? '',
            datacenter: s.datacenter ?? '',
            node: s.nodename,
            service: s.service,
            status: Cloudian.serviceStatus(s),
            procs: s.procs ?? null,
          })),
        },
      },
    };
  }

  /**
   * Configuration JSON: a flat map keyed by item_id, each value holding that
   * item's config fields (same shape the other collectors emit). Only keys that
   * already exist in Storage.ts `configurations` are used.
   *
   * Everything here comes from labels and gauges the collection already fetches,
   * so the phase costs one extra query (the HyperStore version).
   */
  generateConfiguration(data: CloudianCollectedData): Record<string, any> {
    const results = data.queryResults;
    const out: Record<string, any> = {};

    // --- Device -------------------------------------------------------------
    const clusters = Array.from(new Set(data.nodes.map(n => n.cluster).filter(Boolean))).sort();
    const fsSize = this.valuesByNode(results, 'fs_size_bytes');
    const fsAvail = this.valuesByNode(results, 'fs_avail_bytes');
    const capTotal = Array.from(fsSize.values()).reduce((a, b) => a + b, 0);
    const capAvail = Array.from(fsAvail.values()).reduce((a, b) => a + b, 0);

    // No node_count / disk_count: the Summary's Environment section already counts
    // the items of every subsystem, so storing them again only duplicated it.
    const device: Record<string, any> = {
      node_name: this.config.hostalias,
      ip_address: this.host,
    };
    if (clusters.length > 0) device.cluster_name = clusters.join(', ');

    // The version lives in a label, not the sample value; take whichever label
    // looks like a version so a naming difference does not lose it.
    const versionSeries = results['version_info']?.[0]?.metric;
    if (versionSeries) {
      const version = versionSeries.version ?? versionSeries.build ?? versionSeries.release;
      if (version) device.version = version;
    }

    if (capTotal > 0) {
      device.capacity_total = capTotal;
      device.capacity_used = capTotal - capAvail;
      device.capacity_free = capAvail;
      device.capacity_used_percent = ((capTotal - capAvail) / capTotal) * 100;
    }
    // Filesystem table, stored as ONE property on the device rather than as items
    // per mountpoint: it is a static list nobody needs to address individually, and
    // the device Configuration page renders it itself. Not a metric – no time
    // series, no column anywhere.
    const fsMountAvail = this.valuesByMountpoint(results, 'filesystem_avail_bytes');
    const filesystems: Record<string, any>[] = [];

    for (const r of results['filesystem_size_bytes'] ?? []) {
      const { nodename, mountpoint } = r.metric;
      if (!nodename || !mountpoint) continue;

      // Filtered to the known nodes, so filesystems of non-Cloudian scrape targets
      // are dropped – the same guard the drive inventory uses.
      const node = data.nodes.find((n) => Cloudian.nodeKey(n.cluster, n.nodename) === Cloudian.nodeKey(r.metric.cluster, nodename));
      const size = Number(r.value?.[1]);
      if (!node || !Number.isFinite(size) || size <= 0) continue;

      const avail = fsMountAvail.get(`${Cloudian.nodeKey(r.metric.cluster, nodename)}::${mountpoint}`);

      filesystems.push({
        cluster: node.cluster ?? '',
        node: node.nodename,
        mountpoint,
        capacity_total: size,
        ...(avail !== undefined ? {
          capacity_free: avail,
          capacity_used: size - avail,
          capacity_used_percent: ((size - avail) / size) * 100,
        } : {}),
      });
    }

    filesystems.sort((a, b) => a.node.localeCompare(b.node) || a.mountpoint.localeCompare(b.mountpoint));
    // Wrapped in an OBJECT, not stored as a bare array: node-postgres turns a JS
    // array into a Postgres array literal ({...}) and only objects go through
    // JSON.stringify (pg/lib/utils.js prepareValue). A bare array therefore lands
    // in the property as unparseable text. Same shape as health_status_data.
    if (filesystems.length > 0) device.filesystems = { filesystems };

    out[this.config.hostcfg_id] = device;

    // --- Nodes --------------------------------------------------------------
    const memTotal = this.valuesByNode(results, 'mem_total_bytes');
    const backendIp = this.labelByNode(results, 'backend_ip', 'backend');
    const osPretty = this.labelByNode(results, 'os_info', 'pretty_name');
    for (const node of data.nodes) {
      const nk = Cloudian.nodeKey(node.cluster, node.nodename);
      const conf: Record<string, any> = { hostname: node.nodename };

      // HyperIQ rewrites `instance` to "localhost:9999" for every job but its own
      // agent, so the label is not a usable address. hyperstore_backend_ip_address
      // carries the real one; the instance host stays as a fallback for installs
      // without that metric, minus the localhost case that started all this.
      const ip = backendIp.get(nk) ?? (node.host && node.host !== 'localhost' ? node.host : undefined);
      if (ip) conf.ip_address = ip;

      if (node.nodetype) conf.node_type = node.nodetype;
      // The distribution ("Rocky Linux 8.9 (Green Obsidian)"), not the kernel.
      // node_uname_info only knows "Linux 4.18.0-…", which is kept as a fallback
      // for nodes whose exporter has no os_info collector.
      conf.os = osPretty.get(nk) ?? ([node.sysname, node.release].filter(Boolean).join(' ') || undefined);
      if (!conf.os) delete conf.os;
      const mt = memTotal.get(nk);
      if (mt !== undefined) conf.memory = mt;
      if (node.cluster) conf.cluster_name = node.cluster;

      out[this.nodeItemId(node)] = conf;
    }

    // --- Drives -------------------------------------------------------------
    const driveTotal = this.valuesByDrive(results, 'drive_capacity_total');
    const driveAvail = this.valuesByDrive(results, 'drive_capacity_avail');
    for (const drive of data.drives) {
      const dk = Cloudian.driveKey(drive.cluster, drive.nodename, drive.device);
      const conf: Record<string, any> = {
        name: drive.device,
        node_name: drive.nodename,
        // by-path address of the slot: survives reboots and renumbering, unlike
        // the sdX name. No wwn/serial is exposed by these (virtual) disks.
        ...(drive.path ? { drive_bay: drive.path } : {}),
        ...(drive.model ? { model: drive.model } : {}),
        // Only data disks back the object store. "System" therefore covers two
        // different things – the OS disk and the Cassandra (metadata) disk – and
        // neither carries a capacity here, because the capacity queries are scoped
        // to the HyperStore mountpoints. That is deliberate; see driveFilesystem()
        // in CloudianQueries.ts for what splitting the type would cost. Both kinds
        // are still collected for their I/O, and the metadata capacity is reported
        // on the node and the device as metadata_capacity_*.
        type: drive.dataDisk ? 'Data' : 'System',
      };

      const total = driveTotal.get(dk);
      const avail = driveAvail.get(dk);
      if (total !== undefined) {
        conf.capacity_total = total;
        if (avail !== undefined) {
          conf.capacity_used = total - avail;
          conf.capacity_free = avail;
          if (total > 0) conf.capacity_used_percent = ((total - avail) / total) * 100;
        }
      }

      out[this.driveItemId(drive)] = conf;
    }

    // Buckets have no configuration of their own: the owning group used to be
    // stored here, but it is a tree level now, so the group is read off the
    // bucket's position instead of being duplicated as a property.

    this.log(`[configuration] ${Object.keys(out).length} items, ${filesystems.length} filesystems (version: ${device.version ?? 'unknown'})`);
    return out;
  }

  /**
   * Per-node performance JSON, keyed for the backend:
   * { <hw_type>: { node: { <item_id>: { <ts>: { <metric>: value, label } } } } }
   * Metric keys match the `node` subsystem declared in Storage.ts.
   *
   * Disk I/O is stored on the DRIVE subsystem only – rolling it up would repeat the
   * drives one level higher without answering anything new.
   */
  generatePerformance(data: CloudianCollectedData): Record<string, any> {
    const ts = Math.floor(Date.now() / 1000);
    const results = data.queryResults;

    const cpuModes = this.valuesByNodeMode(results, 'cpu_by_mode');
    const memTotal = this.valuesByNode(results, 'mem_total_bytes');
    const memUsed = this.valuesByNode(results, 'mem_used_bytes');
    const memFree = this.valuesByNode(results, 'mem_free_bytes');
    const memCached = this.valuesByNode(results, 'mem_cached_bytes');
    const memBuffers = this.valuesByNode(results, 'mem_buffers_bytes');
    const netRxB = this.valuesByNode(results, 'net_recv_bytes_b');
    const netTxB = this.valuesByNode(results, 'net_sent_bytes_b');
    const metaSize = this.valuesByNode(results, 'metadata_size_bytes');
    const metaAvail = this.valuesByNode(results, 'metadata_avail_bytes');
    const netRx = this.valuesByNode(results, 'net_recv_bytes');
    const netTx = this.valuesByNode(results, 'net_sent_bytes');
    const fsSize = this.valuesByNode(results, 'fs_size_bytes');
    const fsAvail = this.valuesByNode(results, 'fs_avail_bytes');
    const fsSystem = this.valuesByNode(results, 'fs_system_bytes');

    const nodePerf: Record<string, any> = {};
    // `keys` carries the node keys of each level so the S3 roll-up can be built
    // from the per-node series rather than from the already-aggregated rows.
    const dcEntries = new Map<string, { cluster: string; datacenter: string; rows: Record<string, any>[]; keys: string[] }>();
    const clusterEntries = new Map<string, { rows: Record<string, any>[]; keys: string[] }>();

    for (const node of data.nodes) {
      const nk = Cloudian.nodeKey(node.cluster, node.nodename);
      const m: Record<string, any> = { label: node.nodename };
      const set = (key: string, val: number | undefined): void => {
        if (val !== undefined && Number.isFinite(val)) m[key] = val;
      };

      // cpu_busy is everything except idle. The per-mode breakdown is stored on the
      // node only - the level where "application, kernel or disks?" is actionable -
      // and is not rolled up to cluster or datacenter, same as storagegrid.node.
      // cpu_other carries nice+irq+softirq and cpu_idle closes the stack, so the six
      // bands total exactly 100%.
      const modes = cpuModes.get(nk);
      if (modes && modes.idle !== undefined) {
        const busy = 100 - modes.idle;
        set('cpu_busy', busy);
        set('cpu_user', modes.user);
        set('cpu_system', modes.system);
        set('cpu_wait', modes.iowait);
        set('cpu_steal', modes.steal);
        const named = (modes.user ?? 0) + (modes.system ?? 0) + (modes.iowait ?? 0) + (modes.steal ?? 0);
        set('cpu_other', Math.max(0, busy - named));
        set('cpu_idle', modes.idle);
      }

      // Split as HyperIQ splits it: cache and buffers on their own rather than inside
      // used, so used + cached + buffers + free = total and the four stack cleanly.
      const mt = memTotal.get(nk);
      const mu = memUsed.get(nk);
      set('memory_total', mt);
      set('memory_used', mu);
      set('memory_free', memFree.get(nk));
      set('memory_cached', memCached.get(nk));
      set('memory_buffer', memBuffers.get(nk));
      if (mt !== undefined && mu !== undefined && mt > 0) {
        set('memory_used_percent', (mu / mt) * 100);
      }

      const nRx = netRx.get(nk);
      const nTx = netTx.get(nk);
      set('network_rx', nRx);
      set('network_tx', nTx);
      if (nRx !== undefined || nTx !== undefined) {
        set('network_rate', (nRx ?? 0) + (nTx ?? 0));
      }

      // Back-end = internal replication / repair / rebalance. Absent where no NIC is
      // tagged deviceAltName="backend".
      const nRxB = netRxB.get(nk);
      const nTxB = netTxB.get(nk);
      set('network_rx_b', nRxB);
      set('network_tx_b', nTxB);
      if (nRxB !== undefined || nTxB !== undefined) {
        set('network_rate_b', (nRxB ?? 0) + (nTxB ?? 0));
      }

      // Object metadata lives on the Cassandra filesystems, which the data-capacity
      // scoping excludes – and metadata filling up halts the cluster just the same.
      const mSize = metaSize.get(nk);
      const mAvail = metaAvail.get(nk);
      if (mSize !== undefined) {
        set('metadata_capacity_total', mSize);
        if (mAvail !== undefined) {
          set('metadata_capacity_used', mSize - mAvail);
          set('metadata_capacity_free', mAvail);
          if (mSize > 0) set('metadata_capacity_used_percent', ((mSize - mAvail) / mSize) * 100);
        }
      }

      // S3 workload of this node: requests, operations, errors, throughput, latency.
      Object.assign(m, this.s3Row(results, [nk]));

      // Capacity model taken from Cloudian's own dashboards:
      //   total = size of the HyperStore data filesystems
      //   used  = size - available
      //   free  = available - system reserve  (their "Available" slice)
      const cap = fsSize.get(nk);
      const avail = fsAvail.get(nk);
      const systemReserve = fsSystem.get(nk);
      if (cap !== undefined) {
        set('capacity_total', cap);
        if (avail !== undefined) {
          const used = cap - avail;
          set('capacity_used', used);
          set('capacity_free', systemReserve !== undefined ? avail - systemReserve : avail);
          // The stop-write reserve, "System" in Cloudian's own pie. Keeps
          // used + reserved + free = total. capacity_reserved was added to the
          // registry for it: system_capacity_used is labelled "Used" and would
          // collide with capacity_used in the same legend.
          set('capacity_reserved', systemReserve);
          if (cap > 0) set('capacity_used_percent', (used / cap) * 100);
        }
      }

      // Per node, because the generic [query] log prints only the first series,
      // which may belong to a different node.
      this.log(`[perf] ${node.nodename} cpu_busy=${m.cpu_busy ?? '-'} memory_used_percent=${m.memory_used_percent ?? '-'} capacity_used_percent=${m.capacity_used_percent ?? '-'}`, 1);

      // Only include nodes that actually have host metrics (node_exporter).
      if (Object.keys(m).length > 1) {
        nodePerf[this.nodeItemId(node)] = { [ts]: m };
        if (node.cluster && node.datacenter) {
          const dcKey = `${node.cluster}::${node.datacenter}`;
          let dc = dcEntries.get(dcKey);
          if (!dc) {
            dc = { cluster: node.cluster, datacenter: node.datacenter, rows: [], keys: [] };
            dcEntries.set(dcKey, dc);
          }
          dc.rows.push(m);
          dc.keys.push(nk);

          let cl = clusterEntries.get(node.cluster);
          if (!cl) {
            cl = { rows: [], keys: [] };
            clusterEntries.set(node.cluster, cl);
          }
          cl.rows.push(m);
          cl.keys.push(nk);
        }
      }
    }

    // Roll node metrics up to datacenter and cluster level.
    const dcPerf: Record<string, any> = {};
    for (const [, v] of dcEntries) {
      const agg = { ...this.aggregateNodeMetrics(v.rows), ...this.s3Row(results, v.keys) };
      if (Object.keys(agg).length > 0) {
        dcPerf[this.datacenterItemId(v.cluster, v.datacenter)] = { [ts]: { label: v.datacenter, ...agg } };
      }
    }

    // Cluster level: the node roll-up plus the two things Cloudian reports per
    // cluster rather than per node – the delete backlogs and the size profile of
    // incoming writes. Both come straight from their own queries, not from the
    // nodes, so they are merged in after the aggregation.
    const deleteBatch = this.valuesByCluster(results, 'delete_queue_batch');
    const deleteConsistent = this.valuesByCluster(results, 'delete_queue_consistent');
    const objectSizes = this.objectSizeBands(results);

    const clusterPerf: Record<string, any> = {};
    for (const [cluster, v] of clusterEntries) {
      const row: Record<string, any> = { label: cluster, ...this.aggregateNodeMetrics(v.rows), ...this.s3Row(results, v.keys) };

      const batch = deleteBatch.get(cluster);
      const consistent = deleteConsistent.get(cluster);
      if (batch !== undefined) row.delete_queue_batch = batch;
      if (consistent !== undefined) row.delete_queue_consistent = consistent;
      Object.assign(row, objectSizes.get(cluster) ?? {});

      if (Object.keys(row).length > 1) {
        clusterPerf[this.clusterItemId(cluster)] = { [ts]: row };
      }
    }

    // Device level: whole-Cloudian stats. Used data and object count come from
    // the system-wide admin exporter gauges (authoritative, not aggregated).
    // Total capacity has no system-wide gauge, so it is rolled up from the node
    // filesystems – the only source available.
    const devicePerf: Record<string, any> = {};
    const deviceRow: Record<string, any> = { label: this.config.hostalias };

    const setDevice = (key: string, val: number | undefined): void => {
      if (val !== undefined && Number.isFinite(val)) deviceRow[key] = val;
    };

    setDevice('user_data_used', this.scalarValue(results, 'used_bytes_logical'));
    setDevice('object_total', this.scalarValue(results, 'object_count'));

    // S3 workload, summed from every node so the device figure is the sum of its
    // clusters by construction. Replaces the old whole-system queries, which asked
    // the same questions a second time and could drift from the levels below.
    Object.assign(deviceRow, this.s3Row(results, data.nodes.map((n) => Cloudian.nodeKey(n.cluster, n.nodename))));

    // Metadata totals are summed from the per-node values so the device figure and
    // the node figures cannot disagree.
    const metaSizeAll = Array.from(metaSize.values()).reduce((a, b) => a + b, 0);
    const metaAvailAll = Array.from(metaAvail.values()).reduce((a, b) => a + b, 0);
    if (metaSizeAll > 0) {
      setDevice('metadata_capacity_total', metaSizeAll);
      setDevice('metadata_capacity_used', metaSizeAll - metaAvailAll);
      setDevice('metadata_capacity_free', metaAvailAll);
      setDevice('metadata_capacity_used_percent', ((metaSizeAll - metaAvailAll) / metaSizeAll) * 100);
    }

    const allRows = Array.from(clusterEntries.values()).flatMap((v) => v.rows);
    const capAgg = this.aggregateNodeMetrics(allRows);
    for (const key of ['capacity_total', 'capacity_used', 'capacity_free', 'capacity_used_percent', 'capacity_reserved']) {
      if (typeof capAgg[key] === 'number') deviceRow[key] = capAgg[key];
    }

    if (Object.keys(deviceRow).length > 1) {
      devicePerf[this.config.hostcfg_id] = { [ts]: deviceRow };
    }

    // Bucket level: per-bucket capacity, object count and S3 workload. The rows
    // are kept per group as they are built, so the group level can be summed from
    // exactly the values the buckets store – the per-bucket stacked graph and the
    // group's figure are then the same number by construction.
    const bucketPerf: Record<string, any> = {};
    const bucketRowsByGroup = new Map<string, Record<string, any>[]>();
    const bucketRowsByUser = new Map<string, Record<string, any>[]>();
    const bucketUsed = this.valuesByBucket(results, 'bucket_used_bytes');
    const bucketRaw = this.valuesByBucket(results, 'bucket_raw_bytes');
    const bucketObjects = this.valuesByBucket(results, 'bucket_object_count');
    const bucketOps = this.valuesByBucket(results, 'bucket_transactions');
    const bucketGetOps = this.valuesByBucket(results, 'bucket_get_ops');
    const bucketPutOps = this.valuesByBucket(results, 'bucket_put_ops');
    const bucketUp = this.valuesByBucket(results, 'bucket_upload_bytes');
    const bucketDown = this.valuesByBucket(results, 'bucket_download_bytes');
    const bucketGetLat = this.valuesByBucket(results, 'bucket_get_latency_us');
    const bucketPutLat = this.valuesByBucket(results, 'bucket_put_latency_us');
    const bucket4xx = this.valuesByBucket(results, 'bucket_errors_4xx');
    const bucket5xx = this.valuesByBucket(results, 'bucket_errors_5xx');
    // The bucket latency queries already divide sum by count in PromQL, so what
    // arrives is microseconds; the latency metric type is milliseconds.
    const usToMs = (v: number | undefined): number | undefined => (v === undefined ? undefined : v / 1000);

    for (const bucket of data.buckets) {
      const bk = Cloudian.bucketKey(bucket.cluster, bucket.bucketname);
      const m: Record<string, any> = { label: bucket.bucketname };
      const set = (key: string, val: number | undefined): void => {
        if (val !== undefined && Number.isFinite(val)) m[key] = val;
      };

      set('capacity_used', bucketUsed.get(bk));
      set('raw_capacity_used', bucketRaw.get(bk));
      set('object_total', bucketObjects.get(bk));

      set('request_rate', bucketOps.get(bk));
      set('s3_ingested', bucketUp.get(bk));
      set('s3_retrieved', bucketDown.get(bk));
      const bIn = bucketUp.get(bk);
      const bOut = bucketDown.get(bk);
      if (bIn !== undefined || bOut !== undefined) set('s3_total', (bIn ?? 0) + (bOut ?? 0));

      const getOps = bucketGetOps.get(bk);
      const putOps = bucketPutOps.get(bk);
      set('s3_read_ops', getOps);
      set('s3_write_ops', putOps);
      if (getOps !== undefined || putOps !== undefined) {
        set('s3_ops_rate', (getOps ?? 0) + (putOps ?? 0));
      }

      const getLat = usToMs(bucketGetLat.get(bk));
      const putLat = usToMs(bucketPutLat.get(bk));
      set('s3_resp_t_r', getLat);
      set('s3_resp_t_w', putLat);
      // Combined GET+PUT latency, weighted by the operation mix.
      if (getLat !== undefined || putLat !== undefined) {
        const latOps = (getOps ?? 0) + (putOps ?? 0);
        if (latOps > 0) {
          set('s3_resp_t', ((getLat ?? 0) * (getOps ?? 0) + (putLat ?? 0) * (putOps ?? 0)) / latOps);
        }
      }

      const b4 = bucket4xx.get(bk);
      const b5 = bucket5xx.get(bk);
      set('error_code_4xx', b4);
      set('error_code_5xx', b5);
      if (b4 !== undefined || b5 !== undefined) set('request_error_rate', (b4 ?? 0) + (b5 ?? 0));

      if (Object.keys(m).length > 1) {
        bucketPerf[this.bucketItemId(bucket)] = { [ts]: m };
      }
      if (bucket.group) {
        const gk = Cloudian.groupKey(bucket.cluster, bucket.group);
        const rows = bucketRowsByGroup.get(gk) ?? [];
        rows.push(m);
        bucketRowsByGroup.set(gk, rows);
      }
      if (bucket.user) {
        const uk = Cloudian.userKey(bucket.cluster, bucket.user);
        const rows = bucketRowsByUser.get(uk) ?? [];
        rows.push(m);
        bucketRowsByUser.set(uk, rows);
      }
    }

    // Group and user levels. Both are built the same way by ownerRow(): the ten
    // columns only the buckets can answer are summed from them, and the six Cloudian
    // accounts for itself are laid over the top.
    //
    // Why not the bucket sum for capacity, measured 2026-09-24: the per-group counter
    // is live (31.60 -> 32.06 GB over six hours, in steps every ~15 min) while every
    // per-bucket counter - bytes, raw bytes, objects alike - read zero for the whole
    // of Prometheus' retention, because Cloudian's usage-reporting job is not enabled.
    // Summing it would put a flat zero next to a group holding 1590 objects.
    //
    // Why not the bucket sum for the S3 volume: hs_user* carries groupid AND
    // contentaccessoruserid, so one series answers both levels and a group is the sum
    // of its users by construction - and the numbers are the ones HyperIQ's own panels
    // show. Measured equal to the bucket-labelled family to the byte, so the levels
    // still reconcile.
    const groupPerf: Record<string, any> = {};
    const groupUsed = this.valuesByGroup(results, 'group_used_bytes');
    const groupObjects = this.valuesByGroup(results, 'group_object_count');
    const groupUp = this.valuesByGroup(results, 'group_upload_bytes', 'groupid');
    const groupDown = this.valuesByGroup(results, 'group_download_bytes', 'groupid');
    const groupTx = this.valuesByGroup(results, 'group_transactions', 'groupid');

    for (const group of data.groups) {
      const gk = Cloudian.groupKey(group.cluster, group.groupname);
      const m = this.ownerRow(group.groupname, bucketRowsByGroup.get(gk) ?? [], {
        used: groupUsed.get(gk),
        objects: groupObjects.get(gk),
        upload: groupUp.get(gk),
        download: groupDown.get(gk),
        transactions: groupTx.get(gk),
      });

      if (Object.keys(m).length > 1) {
        groupPerf[this.groupItemId(group)] = { [ts]: m };
      }
    }

    const userPerf: Record<string, any> = {};
    const userUsed = this.valuesByUser(results, 'user_used_bytes');
    const userObjects = this.valuesByUser(results, 'user_object_count');
    const userUp = this.valuesByUser(results, 'user_upload_bytes', 'contentaccessoruserid');
    const userDown = this.valuesByUser(results, 'user_download_bytes', 'contentaccessoruserid');
    const userTx = this.valuesByUser(results, 'user_transactions', 'contentaccessoruserid');

    for (const user of data.users) {
      const uk = Cloudian.userKey(user.cluster, user.username);
      const m = this.ownerRow(user.username, bucketRowsByUser.get(uk) ?? [], {
        used: userUsed.get(uk),
        objects: userObjects.get(uk),
        upload: userUp.get(uk),
        download: userDown.get(uk),
        transactions: userTx.get(uk),
      });

      if (Object.keys(m).length > 1) {
        userPerf[this.userItemId(user)] = { [ts]: m };
      }
    }

    // Drive level: per block device I/O plus the capacity of the HyperStore data
    // mountpoints (only data disks have capacity series).
    const drivePerf: Record<string, any> = {};
    const driveReadIo = this.valuesByDrive(results, 'drive_read_io');
    const driveWriteIo = this.valuesByDrive(results, 'drive_write_io');
    const driveRead = this.valuesByDrive(results, 'drive_read_bytes');
    const driveWrite = this.valuesByDrive(results, 'drive_write_bytes');
    const driveReadLat = this.valuesByDrive(results, 'drive_read_latency_s');
    const driveWriteLat = this.valuesByDrive(results, 'drive_write_latency_s');
    const driveBusy = this.valuesByDrive(results, 'drive_busy');
    const driveQueue = this.valuesByDrive(results, 'drive_queue');
    const driveCapTotal = this.valuesByDrive(results, 'drive_capacity_total');
    const driveCapAvail = this.valuesByDrive(results, 'drive_capacity_avail');

    for (const drive of data.drives) {
      const dk = Cloudian.driveKey(drive.cluster, drive.nodename, drive.device);
      const m: Record<string, any> = { label: `${drive.nodename}:${drive.device}` };
      const set = (key: string, val: number | undefined): void => {
        if (val !== undefined && Number.isFinite(val)) m[key] = val;
      };

      const rIo = driveReadIo.get(dk);
      const wIo = driveWriteIo.get(dk);
      set('read_io', rIo);
      set('write_io', wIo);
      if (rIo !== undefined || wIo !== undefined) set('io_rate', (rIo ?? 0) + (wIo ?? 0));

      const rB = driveRead.get(dk);
      const wB = driveWrite.get(dk);
      set('read', rB);
      set('write', wB);
      if (rB !== undefined || wB !== undefined) set('data_rate', (rB ?? 0) + (wB ?? 0));

      // node_disk service times are in seconds; the latency metrics are in ms.
      const sToMs = (v: number | undefined): number | undefined => (v === undefined ? undefined : v * 1000);
      const rLat = sToMs(driveReadLat.get(dk));
      const wLat = sToMs(driveWriteLat.get(dk));
      set('resp_t_r', rLat);
      set('resp_t_w', wLat);
      // Combined service time, weighted by the read/write operation mix.
      if (rLat !== undefined || wLat !== undefined) {
        const ops = (rIo ?? 0) + (wIo ?? 0);
        if (ops > 0) {
          set('resp_t', ((rLat ?? 0) * (rIo ?? 0) + (wLat ?? 0) * (wIo ?? 0)) / ops);
        }
      }

      set('disk_busy', driveBusy.get(dk));
      set('disk_queue', driveQueue.get(dk));

      const cap = driveCapTotal.get(dk);
      const avail = driveCapAvail.get(dk);
      if (cap !== undefined) {
        set('capacity_total', cap);
        if (avail !== undefined) {
          const used = cap - avail;
          set('capacity_used', used);
          set('capacity_free', avail);
          if (cap > 0) set('capacity_used_percent', (used / cap) * 100);
        }
      }

      if (Object.keys(m).length > 1) {
        drivePerf[this.driveItemId(drive)] = { [ts]: m };
      }
    }

    const out: Record<string, any> = {};
    if (Object.keys(devicePerf).length > 0) out.device = devicePerf;
    if (Object.keys(clusterPerf).length > 0) out.cluster = clusterPerf;
    if (Object.keys(dcPerf).length > 0) out.datacenter = dcPerf;
    if (Object.keys(nodePerf).length > 0) out.node = nodePerf;
    if (Object.keys(drivePerf).length > 0) out.drive = drivePerf;
    if (Object.keys(groupPerf).length > 0) out.group = groupPerf;
    if (Object.keys(userPerf).length > 0) out.user = userPerf;
    if (Object.keys(bucketPerf).length > 0) out.bucket = bucketPerf;

    if (Object.keys(out).length === 0) return {};
    return { [this.config.microservice]: out };
  }

  /**
   * Upper bound of each histogram bucket -> metric key. Taken from the bounds the
   * exporter actually publishes (20 KiB … 8 MiB, then +Inf).
   */
  private static readonly OBJECT_SIZE_KEYS: Record<number, string> = {
    20480: 'object_size_20k',
    102400: 'object_size_100k',
    262144: 'object_size_256k',
    524288: 'object_size_512k',
    1048576: 'object_size_1m',
    2097152: 'object_size_2m',
    4194304: 'object_size_4m',
    8388608: 'object_size_8m',
    [Infinity]: 'object_size_8m_plus',
  };

  /**
   * The S3 workload of a set of nodes, from the per-node series. Called with one
   * node for a node row, with a datacenter's nodes for a datacenter row and so on
   * up to the device, so every level is the sum of the level below it by
   * construction rather than by a second query that could drift.
   *
   * Volumes and operation counts add up. Latency does NOT: it is rebuilt from the
   * summed histogram sums divided by the summed counts, which is the exact
   * operation-weighted average. Averaging the nodes' own averages would let an
   * idle node with one slow request drag a whole cluster.
   */
  private s3Row(results: Record<string, PrometheusResult[]>, nodeKeys: string[]): Record<string, any> {
    const total = (queryKey: string): number | undefined => {
      const values = this.valuesByNode(results, queryKey);
      let sum = 0;
      let seen = false;
      for (const key of nodeKeys) {
        const value = values.get(key);
        if (value !== undefined) { sum += value; seen = true; }
      }
      return seen ? sum : undefined;
    };

    const out: Record<string, any> = {};
    const set = (key: string, value: number | undefined): void => {
      if (value !== undefined && Number.isFinite(value)) out[key] = value;
    };

    const ops = total('s3_requests');
    const err4xx = total('s3_errors_4xx');
    const err5xx = total('s3_errors_5xx');
    // request_rate and s3_ops_rate are two different populations and are NOT meant
    // to add up: request_rate is every HTTP request (health probes, 404s and
    // non-bucket traffic included, matching HyperIQ's own panel), s3_ops_rate is
    // GET + PUT, the only operations Cloudian times. The 4xx/5xx pair comes out of
    // the same series as request_rate, so those are exact subsets of it.
    set('request_rate', ops);
    set('error_code_4xx', err4xx);
    set('error_code_5xx', err5xx);
    if (err4xx !== undefined || err5xx !== undefined) {
      set('request_error_rate', (err4xx ?? 0) + (err5xx ?? 0));
    }

    const getOps = total('s3_get_ops');
    const putOps = total('s3_put_ops');
    set('s3_read_ops', getOps);
    set('s3_write_ops', putOps);
    if (getOps !== undefined || putOps !== undefined) {
      set('s3_ops_rate', (getOps ?? 0) + (putOps ?? 0));
    }

    // Histogram sums are microseconds per second; the latency metric type is ms.
    const getSum = total('s3_get_latency_sum_us');
    const putSum = total('s3_put_latency_sum_us');
    if (getOps) set('s3_resp_t_r', (getSum ?? 0) / getOps / 1000);
    if (putOps) set('s3_resp_t_w', (putSum ?? 0) / putOps / 1000);
    const allOps = (getOps ?? 0) + (putOps ?? 0);
    if (allOps > 0) set('s3_resp_t', ((getSum ?? 0) + (putSum ?? 0)) / allOps / 1000);

    const down = total('s3_download_bytes_rate');
    const up = total('s3_upload_bytes_rate');
    set('s3_retrieved', down);
    set('s3_ingested', up);
    if (down !== undefined || up !== undefined) set('s3_total', (down ?? 0) + (up ?? 0));

    return out;
  }

  /** Metrics summed when rolling nodes up to datacenter/cluster level. */
  private static readonly SUM_METRICS = [
    'memory_total', 'memory_used', 'memory_free', 'memory_cached', 'memory_buffer',
    'network_rx', 'network_tx', 'network_rate',
    'network_rx_b', 'network_tx_b', 'network_rate_b',
    'capacity_total', 'capacity_used', 'capacity_free', 'capacity_reserved',
    'metadata_capacity_total', 'metadata_capacity_used', 'metadata_capacity_free',
  ];

  /** Metrics averaged when rolling nodes up. */
  private static readonly AVG_METRICS = ['cpu_busy'];

  /**
   * Aggregate per-node metric rows into one parent-level row. Sums capacity /
   * throughput, averages CPU, and recomputes percentages from the sums.
   */
  private aggregateNodeMetrics(rows: Record<string, any>[]): Record<string, any> {
    const out: Record<string, any> = {};
    const numbers = (key: string): number[] =>
      rows.map((r) => r[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    for (const key of Cloudian.SUM_METRICS) {
      const vals = numbers(key);
      if (vals.length > 0) out[key] = vals.reduce((a, b) => a + b, 0);
    }
    for (const key of Cloudian.AVG_METRICS) {
      const vals = numbers(key);
      if (vals.length > 0) out[key] = vals.reduce((a, b) => a + b, 0) / vals.length;
    }

    // Percentages are derived from the summed totals, not averaged.
    if (typeof out.memory_total === 'number' && out.memory_total > 0 && typeof out.memory_used === 'number') {
      out.memory_used_percent = (out.memory_used / out.memory_total) * 100;
    }
    if (typeof out.capacity_total === 'number' && out.capacity_total > 0 && typeof out.capacity_used === 'number') {
      out.capacity_used_percent = (out.capacity_used / out.capacity_total) * 100;
    }
    if (typeof out.metadata_capacity_total === 'number' && out.metadata_capacity_total > 0 && typeof out.metadata_capacity_used === 'number') {
      out.metadata_capacity_used_percent = (out.metadata_capacity_used / out.metadata_capacity_total) * 100;
    }

    return out;
  }

  /**
   * Summed when rolling buckets up to their group. capacity_used and object_total
   * are deliberately absent - the group takes both from Cloudian's own per-group
   * accounting instead.
   */
  private static readonly BUCKET_SUM_METRICS = [
    'raw_capacity_used',
    'request_rate', 's3_ops_rate', 's3_read_ops', 's3_write_ops',
    'error_code_4xx', 'error_code_5xx', 'request_error_rate',
    's3_total', 's3_retrieved', 's3_ingested',
  ];

  /** Bucket latencies, rolled up as an average weighted by the operation count. */
  private static readonly BUCKET_WEIGHTED_METRICS: { metric: string; weight: string }[] = [
    { metric: 's3_resp_t', weight: 's3_ops_rate' },
    { metric: 's3_resp_t_r', weight: 's3_read_ops' },
    { metric: 's3_resp_t_w', weight: 's3_write_ops' },
  ];

  /**
   * One owner row - a group or a user - from the buckets it owns plus the figures
   * Cloudian accounts for itself. The bucket aggregate goes down first and the
   * direct values are laid over it, so the six columns Cloudian answers win and the
   * other ten (the three s3_*_ops, the three s3_resp_t*, the error codes and
   * raw_capacity_used) stay summed - hs_user* has only bytes and counts, no duration
   * histogram and no error breakdown, so there is no per-owner source for them.
   */
  private ownerRow(
    label: string,
    bucketRows: Record<string, any>[],
    direct: { used?: number; objects?: number; upload?: number; download?: number; transactions?: number },
  ): Record<string, any> {
    const m: Record<string, any> = { label };
    const set = (key: string, val: number | undefined): void => {
      if (val !== undefined && Number.isFinite(val)) m[key] = val;
    };

    Object.assign(m, this.aggregateBucketMetrics(bucketRows));

    set('capacity_used', direct.used);
    set('object_total', direct.objects);
    set('s3_ingested', direct.upload);
    set('s3_retrieved', direct.download);
    if (direct.upload !== undefined || direct.download !== undefined) {
      set('s3_total', (direct.upload ?? 0) + (direct.download ?? 0));
    }
    // request_rate, not s3_ops_rate: hs_userUpload_count is the twin of
    // hs_requestBodySize_count, which is what the bucket level stores as request_rate.
    set('request_rate', direct.transactions);

    return m;
  }

  /** Aggregate the per-bucket metric rows of one owner into an owner-level row. */
  private aggregateBucketMetrics(rows: Record<string, any>[]): Record<string, any> {
    const out: Record<string, any> = {};
    const numbers = (key: string): number[] =>
      rows.map((r) => r[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    for (const key of Cloudian.BUCKET_SUM_METRICS) {
      const vals = numbers(key);
      if (vals.length > 0) out[key] = vals.reduce((a, b) => a + b, 0);
    }

    for (const { metric, weight } of Cloudian.BUCKET_WEIGHTED_METRICS) {
      let weighted = 0;
      let total = 0;
      for (const r of rows) {
        const v = r[metric];
        const w = r[weight];
        if (typeof v === 'number' && typeof w === 'number' && w > 0) {
          weighted += v * w;
          total += w;
        }
      }
      if (total > 0) out[metric] = weighted / total;
    }

    return out;
  }

  /**
   * Log a message. Without a level it goes to info (always visible); with a level
   * it goes to debug and only shows when the device's debug level is at least
   * that high. Level 1 = per-query / per-item detail, level 2 = raw PromQL.
   */
  private log(message: string, level?: number): void {
    if (level === undefined) {
      this.logger?.info(message);
    } else {
      this.logger?.debug(message, level);
    }
  }
}
