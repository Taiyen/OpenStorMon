import { createHash } from "crypto";
import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { limitConcurrency } from '../aws/ConcurrencyLimiter';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { STATUS } from "@const/healthStatus.constants";

// Caps concurrent per-item detail GETs during enrichment, and concurrent
// metric-curve batch POSTs, so a site with thousands of VMs doesn't fire
// thousands of simultaneous requests at the VRM.
const DETAIL_FETCH_CONCURRENCY = 20;
const METRIC_FETCH_CONCURRENCY = 5;
// Conservative cap on entries per objectmetric-curvedata/datastoresHistoryData
// POST body - the VRM API doesn't document a hard limit, so this mirrors
// CloudWatch's GetMetricData cap (see aws/MetricQueryBatcher.ts) as a safe default.
const MAX_METRIC_REQUESTS_PER_BATCH = 500;

// Not configurable in the device dialog for now; may become user-editable later.
export const FUSIONCOMPUTE_USER_TYPE = 2;
export const FUSIONCOMPUTE_API_VERSION = 'v8.0';

// FusionCompute VRM object metric IDs -> flat field names used for storage.
// Only the metrics actually surfaced by the legacy collector are mapped here;
// see the vendor "chapter6 OM" PDF for the full catalog.
const HOST_METRIC_MAP: Record<string, string> = {
  cpu_usage: 'cpu_utilization_percent',
  dom0_cpu_usage: 'dom0_cpu_utilization_percent',
  cpu_cores: 'cpu_cores',
  cpu_cores_wr: 'cpu_cores_wr',
  mem_usage: 'memory_used_percent',
  dom0_mem_usage: 'dom0_memory_used_percent',
  mem_total: 'memory_total',
  nic_byte_in: 'nic_byte_in',
  nic_byte_out: 'nic_byte_out',
  nic_pkg_send: 'nic_pkg_send',
  nic_pkg_rcv: 'nic_pkg_rcv',
  nic_byte_in_usage: 'nic_byte_in_usage_percent',
  nic_byte_out_usage: 'nic_byte_out_usage_percent',
  disk_io_in: 'disk_io_in',
  disk_io_out: 'disk_io_out',
  disk_io_read: 'disk_io_read',
  disk_io_write: 'disk_io_write',
  logic_disk_usage: 'disk_used_percent',
  // The legacy Perl RRD DS names for these were truncated ("U_cpu_usage",
  // "U_mem_usage"), but HW_FusionCompute.json + the Perl collector's own
  // %args keys confirm the real VRM metricId is "domU_cpu_usage"/"domU_mem_usage".
  domU_cpu_usage: 'domu_cpu_utilization_percent',
  domU_mem_usage: 'domu_memory_used_percent',
  // Cross-referenced from HW_FusionCompute.json's hostDynPerform unit (fields
  // not present in the legacy Perl RRD schema).
  domU_cpu_cores: 'domu_cpu_cores',
  domU_cpu_speed_total: 'domu_cpu_speed_total',
  hosts_cpu_speed_total: 'cpu_speed_total',
  hosts_vbyte_in: 'vm_nic_byte_in',
  hosts_vbyte_out: 'vm_nic_byte_out',
  hosts_vio_in: 'vm_disk_io_in',
  hosts_vio_out: 'vm_disk_io_out',
  logic_disk_total: 'disk_total',
  mem_swap_size: 'memory_swap_size',
  nic_drop_percent: 'nic_drop_percent',
  nic_pkg_rx_drop_speed: 'nic_pkg_rx_drop_speed',
  nic_pkg_tx_drop_speed: 'nic_pkg_tx_drop_speed',
  vm_mem_free: 'vm_memory_free',
  vm_mem_total: 'vm_memory_total',
  vm_mem_usage: 'vm_memory_used_percent',
  vm_run_num: 'vm_running_count',
};

const CLUSTER_METRIC_MAP: Record<string, string> = {
  cpu_usage: 'cpu_utilization_percent',
  mem_usage: 'memory_used_percent',
  logic_disk_usage: 'disk_used_percent',
  disk_io_in: 'disk_io_in',
  disk_io_out: 'disk_io_out',
  nic_byte_in_usage: 'nic_byte_in_usage_percent',
  nic_byte_out_usage: 'nic_byte_out_usage_percent',
  nic_byte_in: 'nic_byte_in',
  nic_byte_out: 'nic_byte_out',
  // Cross-referenced from HW_FusionCompute.json's clusterMonitors unit.
  domU_mem_total: 'domu_memory_total',
  domU_mem_usage: 'domu_memory_used_percent',
};

const VM_METRIC_MAP: Record<string, string> = {
  cpu_usage: 'cpu_utilization_percent',
  cpu_quantity: 'cpu_quantity',
  cores_per_socket: 'cores_per_socket',
  cpu_cores: 'cpu_cores',
  mem_usage: 'memory_used_percent',
  mem_total: 'memory_total',
  disk_usage: 'disk_used_percent',
  disk_io_in: 'disk_io_in',
  disk_io_out: 'disk_io_out',
  disk_req_in: 'disk_req_in',
  disk_req_out: 'disk_req_out',
  disk_rd_ios: 'disk_rd_ios',
  disk_wr_ios: 'disk_wr_ios',
  disk_iowr_ticks: 'disk_iowr_ticks',
  disk_iord_ticks: 'disk_iord_ticks',
  disk_rd_sectors: 'disk_rd_sectors',
  disk_wr_sectors: 'disk_wr_sectors',
  disk_tot_ticks: 'disk_tot_ticks',
  nic_byte_in: 'nic_byte_in',
  nic_byte_out: 'nic_byte_out',
  nic_byte_in_out: 'nic_byte_in_out',
  nic_rx_drop_pkt_speed: 'nic_rx_drop_pkt_speed',
  nic_tx_drop_pkt_speed: 'nic_tx_drop_pkt_speed',
  // Cross-referenced from HW_FusionCompute.json's vmDynamicIndicators unit.
  cpu_time_system_usage: 'cpu_time_system_usage_percent',
  cpu_time_user_usage: 'cpu_time_user_usage_percent',
  cpu_time_wait_usage: 'cpu_time_wait_usage_percent',
  // Unit unconfirmed in the JSON (no fieldUnit, unlike its `%`-labeled
  // siblings) - verify against the chapter6 OM PDF before assigning a UNIT.
  cpu_usage_in_host: 'cpu_utilization_in_host',
  mem_buffer: 'memory_buffer',
  mem_cache: 'memory_cache',
  // mem_free/mem_used dropped: confirmed live against a VRM that
  // objectmetric-curvedata always returns an empty curve for these on VMs
  // (mem_total too), and a HAR capture of the vendor's own web UI shows it
  // never even requests them for VMs - only mem_usage (memory_used_percent)
  // is charted. No listing/detail snapshot field exists to fall back to
  // either, so there is no real source for these values.
  // Distinct from mem_total in the JSON catalog ("Memery Info" [sic]) -
  // captured separately since its exact semantics vs. mem_total are unclear.
  mem_size: 'memory_size',
  nic_drop_percent: 'nic_drop_percent',
  nic_rx_drop_pkts: 'nic_rx_drop_pkts',
  nic_tx_drop_pkts: 'nic_tx_drop_pkts',
  swap_free: 'swap_free',
  swap_total: 'swap_total',
  swap_used: 'swap_used',
  vm_core_usage: 'vm_core_usage_percent',
};

const DATASTORE_METRIC_MAP: Record<string, string> = {
  ds_read_per_second: 'read_per_second',
  ds_write_per_second: 'write_per_second',
  ds_await: 'await',
  ds_svctm: 'svctm',
};

// HW_FusionCompute.json's "alarms" unit documents iAlarmLevel purely by its
// Chinese/English description (critical/major/minor/warning, in that order)
// with no explicit numeric mapping - this order is the vendor's own
// convention for alarm severity, but hasn't been confirmed against a live
// VRM response, unlike the metric field names above.
const ALARM_LEVEL_MAP: Record<string, string> = {
  '1': 'critical',
  '2': 'major',
  '3': 'minor',
  '4': 'warning',
};

interface MetricCurveRequest {
  urn: string;
  metricId: string;
  startTime: number;
  endTime: number;
  interval: number;
}

export class FusionCompute {
  private token: string | null = null;
  private sites: any[] = null;
  private clusters: Record<string, any[]> = {};
  private hosts: Record<string, any[]> = {};
  private vms: Record<string, any[]> = {};
  private datastores: Record<string, any[]> = {};
  private dvSwitches: Record<string, any[]> = {};
  private alarms: Record<string, any[]> = {};

  static hwType = 'fusioncompute';

  DEFAULT_TIMEOUT = 30000;

  constructor(
    private username: string,
    private password: string,
    private endpoint: string,
    private protocol: string,
    private hostcfg_id: string,
    private port: number,
    private userType: number = FUSIONCOMPUTE_USER_TYPE,
    private apiVersion: string = FUSIONCOMPUTE_API_VERSION,
    private logger?: ServiceLogger,
  ) {
  }

  getEndpoint(): string {
    return this.endpoint;
  }

  setEndpoint(newEndpoint: string): void {
    this.endpoint = newEndpoint;
    this.token = null;
  }

  private makeURL(path: string): string {
    return `${this.protocol}://${this.endpoint}:${this.port}${path}`;
  }

  private async requestRaw<T = any>(
    method: RequestMethod,
    path: string,
    body?: any,
    extraHeaders: Record<string, string> = {},
  ): Promise<{ body: T; headers: Record<string, string | string[]> }> {
    const url = this.makeURL(path);
    const headers = {
      Accept: `application/json;version=${this.apiVersion}`,
      'Accept-Language': 'en_US',
      'Content-Type': 'application/json',
      ...(this.token ? { 'X-Auth-Token': this.token } : {}),
      ...extraHeaders,
    };

    const response = await RequestBuilder.simpleRequest(
      {
        url,
        protocol: url.includes('https') ? PROTO.HTTPS : PROTO.HTTP,
        method,
        timeout: this.DEFAULT_TIMEOUT,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        headers,
      },
      true,
      false,
      undefined,
      1,
    );

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`Request to ${path} failed with status code ${response.statusCode}: ${response.body ?? ''}`);
    }

    return {
      body: response.body ? JSON.parse(response.body as unknown as string) : undefined,
      headers: response.headers ?? {},
    };
  }

  private async request<T = any>(
    method: RequestMethod,
    path: string,
    body?: any,
    extraHeaders: Record<string, string> = {},
  ): Promise<T> {
    const { body: responseBody } = await this.requestRaw<T>(method, path, body, extraHeaders);
    return responseBody;
  }

  async auth(): Promise<string> {
    const { body, headers } = await this.requestRaw<any>(
      RequestMethod.POST,
      '/service/session',
      undefined,
      {
        'X-Auth-User': this.username,
        // The VRM API requires the password to be SHA-256-hashed unless
        // X-ENCRIPT-ALGORITHM: 1 is sent to request plaintext transport.
        'X-ENCRIPT-ALGORITHM': '1',
        'X-Auth-Key': String(this.password),
        'X-Auth-UserType': String(this.userType),
        'X-Auth-AuthType': '0',
      },
    );

    // The real API returns the session token on the X-Auth-Token response header;
    // fall back to a token field in the JSON body in case it's ever echoed there too.
    const token = headers?.['x-auth-token'] ?? body?.token;
    if (!token) {
      throw new Error('FusionCompute auth() did not return a token');
    }
    this.token = token as string;
    return this.token;
  }

  /**
   * Probes a list of candidate VRM addresses in priority order (last-known-good
   * first, then the configured host), returning the first one that authenticates.
   * Mirrors XenServer.resolveMaster's probing pattern, simplified: FusionCompute's
   * VRM API has no documented "redirect to active node" response, so this is a
   * straightforward first-success-wins probe (active/standby VRM HA pairs still
   * benefit from trying the last-known-good address first).
   */
  static async resolveVrm(
    candidates: string[],
    username: string,
    password: string,
    protocol: string,
    hostcfg_id: string,
    port: number,
    userType: number = FUSIONCOMPUTE_USER_TYPE,
    logger?: ServiceLogger,
  ): Promise<string | null> {
    const orderedCandidates = [...new Set(candidates.filter(Boolean))];
    for (const candidate of orderedCandidates) {
      const probe = new FusionCompute(username, password, candidate, protocol, hostcfg_id, port, userType, FUSIONCOMPUTE_API_VERSION, logger);
      try {
        await probe.auth();
        logger?.info?.(`[resolveVrm] ${candidate} authenticated successfully.`);
        return candidate;
      } catch (error) {
        logger?.error?.(`[resolveVrm] Candidate ${candidate} unreachable/unauthenticated: ${error.message}`);
      }
    }
    logger?.error?.('[resolveVrm] Could not authenticate against any candidate VRM address.');
    return null;
  }

  async listSites(): Promise<any[]> {
    const response = await this.request<any>(RequestMethod.GET, '/service/sites');
    return response?.sites ?? response ?? [];
  }

  async listClusters(siteId: string): Promise<any[]> {
    const response = await this.request<any>(RequestMethod.GET, `/service/sites/${siteId}/clusters`);
    return response?.clusters ?? [];
  }

  async listHosts(siteId: string): Promise<any[]> {
    const response = await this.request<any>(RequestMethod.GET, `/service/sites/${siteId}/hosts`);
    return response?.hosts ?? [];
  }

  async listVMs(siteId: string): Promise<any[]> {
    const limit = 100;
    let offset = 0;
    const all: any[] = [];
    // FusionCompute's listVMs is paginated; the legacy Perl client only fetched a
    // single page. Loop until a short page signals we've reached the end.
    while (true) {
      const response = await this.request<any>(
        RequestMethod.GET,
        `/service/sites/${siteId}/vms?limit=${limit}&offset=${offset}`,
      );
      const page: any[] = response?.vms ?? [];
      all.push(...page);
      if (page.length < limit) break;
      offset += limit;
    }
    return all;
  }

  /**
   * The `/hosts` and `/vms` listing endpoints return a stripped-down summary
   * (confirmed against a live VRM: no `model`/`vendor` for hosts, and no
   * `vmConfig.cpu`/`vmConfig.memory`/`osOptions` for VMs) - those fields only
   * appear on the single-item detail endpoints below.
   */
  async getHostDetail(siteId: string, hostId: string): Promise<any> {
    return this.request<any>(RequestMethod.GET, `/service/sites/${siteId}/hosts/${hostId}`);
  }

  async getVmDetail(siteId: string, vmId: string): Promise<any> {
    return this.request<any>(RequestMethod.GET, `/service/sites/${siteId}/vms/${vmId}`);
  }

  async listDatastores(siteId: string): Promise<any[]> {
    const response = await this.request<any>(RequestMethod.GET, `/service/sites/${siteId}/datastores`);
    return response?.datastores ?? [];
  }

  async listDvSwitches(siteId: string): Promise<any[]> {
    const response = await this.request<any>(RequestMethod.GET, `/service/sites/${siteId}/dvswitchs`);
    return response?.dvSwitchs ?? [];
  }

  /**
   * The legacy Perl collector had this same endpoint (`getActiveAlarms`) but
   * nothing in this codebase ever wired it up. Body is intentionally empty -
   * the Perl client sent `{}` and the VRM API doesn't document any filter
   * fields for this endpoint.
   */
  async getActiveAlarms(siteId: string): Promise<any[]> {
    const response = await this.request<any>(RequestMethod.POST, `/service/sites/${siteId}/alarms/activeAlarms`, {});
    return response?.alarms ?? response?.items ?? (Array.isArray(response) ? response : []);
  }

  async getMetrics(siteId: string, requests: MetricCurveRequest[]): Promise<any> {
    if (!requests.length) return [];
    return this.request<any>(
      RequestMethod.POST,
      `/service/sites/${siteId}/monitors/objectmetric-curvedata`,
      requests,
    );
  }

  async getDatastoreMetrics(siteId: string, requests: MetricCurveRequest[]): Promise<any> {
    if (!requests.length) return [];
    return this.request<any>(
      RequestMethod.POST,
      `/service/sites/${siteId}/monitors/datastoresHistoryData`,
      requests,
    );
  }

  /**
   * Fetches full topology + static config for every site reachable from this VRM.
   * Performance metrics are fetched separately via getPerformance() since they
   * need the topology (URNs) resolved first.
   */
  async fetchAllData(): Promise<void> {
    this.sites = await this.listSites();

    for (const site of this.sites) {
      const siteId = this.siteId(site);
      [this.clusters[siteId], this.hosts[siteId], this.vms[siteId], this.datastores[siteId]] = await Promise.all([
        this.listClusters(siteId),
        this.listHosts(siteId),
        this.listVMs(siteId),
        this.listDatastores(siteId),
      ]);
      await this.enrichWithDetail(siteId, this.hosts[siteId], (id) => this.getHostDetail(siteId, id), 'host');
      await this.enrichWithDetail(siteId, this.vms[siteId], (id) => this.getVmDetail(siteId, id), 'vm');
      try {
        this.dvSwitches[siteId] = await this.listDvSwitches(siteId);
      } catch (error) {
        // Network virtualization API surface wasn't exercised by the legacy
        // collector at all; don't fail the whole fetch if it's unavailable.
        this.logger?.error?.(`Failed to list DVSs for site ${siteId}: ${error.message}`);
        this.dvSwitches[siteId] = [];
      }
      try {
        this.alarms[siteId] = await this.getActiveAlarms(siteId);
      } catch (error: any) {
        this.logger?.error?.(`Failed to fetch active alarms for site ${siteId}: ${error.message}`);
        this.alarms[siteId] = [];
      }
    }
  }

  /**
   * Merges each item's single-item detail response into the corresponding
   * listing entry (in place), for fields the listing endpoint omits (host
   * `model`/`vendor`, VM `vmConfig.cpu`/`vmConfig.memory`/`osOptions`).
   * Failures are logged and skipped so one bad item doesn't fail the fetch.
   */
  private async enrichWithDetail(
    siteId: string,
    items: any[],
    fetchDetail: (id: string) => Promise<any>,
    kind: string,
  ): Promise<void> {
    const limit = limitConcurrency(DETAIL_FETCH_CONCURRENCY);
    await Promise.all(items.map((item) => limit(async () => {
      const id = this.urnToId(item.urn);
      if (!id) return;
      try {
        const detail = await fetchDetail(id);
        Object.assign(item, detail);
      } catch (error: any) {
        this.logger?.error?.(`Failed to fetch ${kind} detail for ${id} in site ${siteId}: ${error.message}`);
      }
    })));
  }

  private siteId(site: any): string {
    return this.urnToId(site.urn) ?? site.id ?? site.uri;
  }

  private urnToId(urn: string, index: number = -1): string | undefined {
    if (!urn) return undefined;
    const parts = urn.split(':');
    return parts[index < 0 ? parts.length + index : index];
  }

  /**
   * VRM-native ids (the last segment of a URN, as returned by urnToId) are
   * short integers assigned locally per VRM/site, so they collide across
   * different FusionCompute instances. Identity keys (item_id, parent links,
   * metric sink keys) are instead built from the full URN hashed with
   * createHashKeyLong, mirroring the AWS/Kubernetes collectors. hostcfg_id is
   * folded into the hashed key too, since URNs are only unique within a
   * single VRM - without it, two different FusionCompute instances (hostcfgs)
   * could still produce colliding item_ids for their own site 1/host 1/etc.
   * Raw ids from urnToId are still used where the VRM API itself expects them
   * (detail endpoints, listing path segments).
   */
  private hashId(urn: string): string | undefined {
    return urn ? UtilityFunctions.createHashKeyLong(`${this.hostcfg_id}::${urn}`) : undefined;
  }

  getArchitecture(): {
    item_id: string;
    label: string;
    hw_type: string;
    subsystem: string;
    parents: string[];
    hostcfg_id?: string;
  }[] {
    const archData: {
      item_id: string;
      label: string;
      hw_type: string;
      subsystem: string;
      parents: string[];
      hostcfg_id?: string;
    }[] = [];

    for (const site of this.sites ?? []) {
      const siteId = this.siteId(site);
      const siteHashId = (this.hashId(site.urn) ?? this.hashId(siteId))!;

      archData.push({
        item_id: siteHashId,
        label: site.name ?? siteId,
        hw_type: FusionCompute.hwType,
        subsystem: 'site',
        parents: [],
        hostcfg_id: this.hostcfg_id,
      });

      for (const cluster of this.clusters[siteId] ?? []) {
        archData.push({
          item_id: this.hashId(cluster.urn)!,
          label: cluster.name,
          hw_type: FusionCompute.hwType,
          subsystem: 'cluster',
          parents: [siteHashId],
          hostcfg_id: this.hostcfg_id,
        });
      }

      // Keyed by raw (unhashed) host id since that's what vm.hostUrn/location
      // resolve to via urnToId; only the final parents array is hashed.
      const hostClusterUrn: Record<string, string> = {};
      for (const host of this.hosts[siteId] ?? []) {
        const hostId = this.urnToId(host.urn);
        if (hostId) hostClusterUrn[hostId] = host.clusterUrn;
        archData.push({
          item_id: this.hashId(host.urn)!,
          label: host.name,
          hw_type: FusionCompute.hwType,
          subsystem: 'host',
          parents: [this.hashId(host.clusterUrn), siteHashId].filter(Boolean) as string[],
          hostcfg_id: this.hostcfg_id,
        });
      }

      for (const vm of this.vms[siteId] ?? []) {
        const hostUrn = vm.hostUrn ?? vm.location;
        const hostId = this.urnToId(hostUrn);
        const clusterUrn = hostId ? hostClusterUrn[hostId] : undefined;
        const parents = [this.hashId(hostUrn), this.hashId(clusterUrn), siteHashId].filter(Boolean) as string[];
        archData.push({
          item_id: this.hashId(vm.urn)!,
          label: vm.name,
          hw_type: FusionCompute.hwType,
          subsystem: 'vm',
          parents,
          hostcfg_id: this.hostcfg_id,
        });
      }

      for (const ds of this.datastores[siteId] ?? []) {
        archData.push({
          item_id: this.hashId(ds.urn)!,
          label: ds.name,
          hw_type: FusionCompute.hwType,
          subsystem: 'datastore',
          parents: [siteHashId],
          hostcfg_id: this.hostcfg_id,
        });
      }

      for (const dvs of this.dvSwitches[siteId] ?? []) {
        archData.push({
          item_id: this.hashId(dvs.urn)!,
          label: dvs.name,
          hw_type: FusionCompute.hwType,
          subsystem: 'network',
          parents: [siteHashId],
          hostcfg_id: this.hostcfg_id,
        });
      }
    }

    return archData;
  }

  getConfiguration(): Record<string, any> {
    const config: Record<string, any> = {};

    for (const site of this.sites ?? []) {
      const siteId = this.siteId(site);

      for (const cluster of this.clusters[siteId] ?? []) {
        config[this.hashId(cluster.urn)!] = {
          name_label: cluster.name,
          // Confirmed against a live VRM (GET .../clusters): capacity is only
          // exposed as nested cpuResource/memResource objects, not the flat
          // clusters_cpu_cores/clusters_cpu_num keys guessed from
          // HW_FusionCompute.json's template field names. There is no
          // cluster-level core count in the live response.
          cpu_speed_total: cluster.cpuResource?.totalSizeMHz != null ? cluster.cpuResource.totalSizeMHz * 1_000_000 : undefined,
          cpu_allocated_mhz: cluster.cpuResource?.allocatedSizeMHz != null ? cluster.cpuResource.allocatedSizeMHz * 1_000_000 : undefined,
          memory_total: cluster.memResource?.totalSizeMB != null ? cluster.memResource.totalSizeMB * 1024 * 1024 : undefined,
          memory_allocated: cluster.memResource?.allocatedSizeMB != null ? cluster.memResource.allocatedSizeMB * 1024 * 1024 : undefined,
          // property_value is a plain varchar column - booleans/arrays must be
          // stringified before being handed to getConfiguration()'s consumers.
          ha_enabled: cluster.isEnableHa !== undefined ? (cluster.isEnableHa ? 'Yes' : 'No') : undefined,
          drs_enabled: cluster.isEnableDrs !== undefined ? (cluster.isEnableDrs ? 'Yes' : 'No') : undefined,
        };
      }

      for (const host of this.hosts[siteId] ?? []) {
        config[this.hashId(host.urn)!] = {
          name_label: host.name,
          ip_address: host.ip,
          // Confirmed against a live VRM (GET .../hosts/{id}, merged in by
          // enrichWithDetail): the listing endpoint has no CPU model string at
          // all - `vendor`+`model` (from the detail endpoint) is the closest
          // available descriptor.
          cpu_model: [host.vendor, host.model].filter(Boolean).join(' ') || undefined,
          cpu_count: host.cpuQuantity,
          memory_total: host.memQuantityMB ? host.memQuantityMB * 1024 * 1024 : undefined,
          status: host.status,
          is_maintaining: host.isMaintaining !== undefined ? (host.isMaintaining ? 'Yes' : 'No') : undefined,
          version: host.version,
          hypervisor: host.hypervisor,
          arch: host.arch,
          cpu_vendor: host.cpuVendor,
          os_vendor: host.osVendor,
          ntp_servers: [host.ntpIp1, host.ntpIp2, host.ntpIp3].filter(Boolean).join(', ') || undefined,
          gpu_capacity: host.gpuCapacity,
          datastore_total: host.dataStoreResource?.totalSizeGB ? host.dataStoreResource.totalSizeGB * 1024 * 1024 * 1024 : undefined,
          datastore_used: host.dataStoreResource?.usedSizeGB ? host.dataStoreResource.usedSizeGB * 1024 * 1024 * 1024 : undefined,
          multi_path_mode: host.multiPathMode,
          is_failover_host: host.isFailOverHost !== undefined ? (host.isFailOverHost ? 'Yes' : 'No') : undefined,
        };
      }

      for (const vm of this.vms[siteId] ?? []) {
        config[this.hashId(vm.urn)!] = {
          name_label: vm.name,
          status: vm.status,
          // vm.ip doesn't exist; the VM's IP lives on its first NIC.
          ip_address: vm.vmConfig?.nics?.[0]?.ip,
          mac_address: vm.vmConfig?.nics?.map((n: any) => n.mac).filter(Boolean).join(','),
          // vmConfig.cpu/memory and osOptions are only present on the
          // single-item detail response (merged in by enrichWithDetail), not
          // on the /vms listing - these key paths themselves were correct.
          cpu_quantity: vm.vmConfig?.cpu?.quantity,
          memory_actual: vm.vmConfig?.memory?.quantityMB ? vm.vmConfig.memory.quantityMB * 1024 * 1024 : undefined,
          os: vm.osOptions?.osType ?? vm.osOptions?.guestOsType,
          snapshot_count: vm.params?.snapshotNum !== undefined ? Number(vm.params.snapshotNum) : undefined,
          dr_status: vm.drStatus,
          rpo_status: vm.rpoStatus,
          init_sync_status: vm.initSyncStatus,
          group: vm.group,
          tools_version: vm.toolsVersion,
          pv_driver_status: vm.pvDriverStatus,
          tools_install_status: vm.toolInstallStatus,
          is_template: vm.isTemplate !== undefined ? (vm.isTemplate ? 'Yes' : 'No') : undefined,
          is_link_clone: vm.isLinkClone !== undefined ? (vm.isLinkClone ? 'Yes' : 'No') : undefined,
          create_time: vm.createTimeUTC ?? vm.createTime,
        };
      }

      for (const ds of this.datastores[siteId] ?? []) {
        config[this.hashId(ds.urn)!] = {
          label: ds.name,
          // Confirmed against a live VRM: the field is `storageType`, not `type`.
          type: ds.storageType,
          physical_size: (ds.actualCapacityGB ?? ds.capacityGB) ? (ds.actualCapacityGB ?? ds.capacityGB) * 1024 * 1024 * 1024 : undefined,
          cluster_size: ds.clusterSize,
          storage_unit_name: ds.suName,
          host_connect_protocols: Array.isArray(ds.hostConnectProtocols) ? ds.hostConnectProtocols.join(', ') || undefined : ds.hostConnectProtocols,
          lock_type: ds.dsLockType,
          refresh_time: ds.refreshTime,
        };
      }

      for (const dvs of this.dvSwitches[siteId] ?? []) {
        config[this.hashId(dvs.urn)!] = {
          label: dvs.name,
          type: dvs.type,
          mtu: dvs.mtu,
          port_group_count: dvs.portGroupNum,
          igmp_snooping: dvs.isIgmpSnooping !== undefined ? (dvs.isIgmpSnooping ? 'Yes' : 'No') : undefined,
          qos_type: dvs.qosType,
        };
      }
    }

    return config;
  }

  /**
   * The VRM's `urnByName` alarm field is documented (HW_FusionCompute.json)
   * only as "Alarm Object" with no format spec; going by the platform's own
   * "urn:...(name)" convention used elsewhere, the URN is whatever precedes
   * the first "(". Falls back to undefined (caller then attributes the
   * alarm to the site) rather than guessing further.
   */
  private alarmObjectUrn(urnByName: string | undefined): string | undefined {
    if (!urnByName) return undefined;
    const urn = urnByName.split('(')[0]?.trim();
    return urn || undefined;
  }

  /**
   * VRM alarm timestamp fields (dtOccurTime/dtArrivedTime/...) aren't
   * documented with a unit; treated as epoch milliseconds (Huawei's other
   * OM APIs use ms), falling back to seconds for smaller values and to
   * passing the raw value through if it's already a date string.
   */
  private alarmTimeToIso(value: any): string {
    if (typeof value === 'number') {
      const ms = value > 1e12 ? value : value * 1000;
      return new Date(ms).toISOString();
    }
    if (typeof value === 'string' && /^\d+$/.test(value)) {
      return this.alarmTimeToIso(Number(value));
    }
    const date = value ? new Date(value) : new Date();
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  }

  /**
   * Transforms active alarms fetched during fetchAllData() into the
   * `SaveEvent` shape expected by ServiceClient.saveEvents(), attributing
   * each alarm to the FusionCompute item it references (falling back to the
   * site) so alarms show up alongside that item's other data.
   */
  /**
   * Health status for sites, clusters and hosts. Status is derived from the
   * active VRM alarms of the object (critical/major -> error, minor/warning ->
   * warning) and, for hosts, from the host's own reported status. A cluster or
   * site inherits the worst status of its children.
   */
  getHealthStatus(): { item_id: string; status: string; data: string; type: string }[] {
    const rank: Record<string, number> = { [STATUS.OK]: 0, [STATUS.WARNING]: 1, [STATUS.CRITICAL]: 2 };
    const worst = (a: string, b: string) => (rank[b] > rank[a] ? b : a);
    const result: { item_id: string; status: string; data: string; type: string }[] = [];

    for (const site of this.sites ?? []) {
      const siteId = this.siteId(site);
      const siteHashId = (this.hashId(site.urn) ?? this.hashId(siteId))!;

      // item_id -> { status, messages }
      const items = new Map<string, { status: string; messages: string[] }>();
      const ensure = (id: string) => {
        if (!items.has(id)) items.set(id, { status: STATUS.OK, messages: [] });
        return items.get(id)!;
      };
      const raise = (id: string, status: string, message: string) => {
        const item = ensure(id);
        item.status = worst(item.status, status);
        if (message) item.messages.push(message);
      };

      const clusterIds = new Set<string>();
      for (const cluster of this.clusters[siteId] ?? []) {
        const id = this.hashId(cluster.urn)!;
        clusterIds.add(id);
        ensure(id);
      }
      ensure(siteHashId);

      for (const host of this.hosts[siteId] ?? []) {
        const id = this.hashId(host.urn)!;
        ensure(id);
        const hostStatus = String(host.status ?? '').toLowerCase();
        if (hostStatus === 'fault') {
          raise(id, STATUS.CRITICAL, `Host status is ${host.status}`);
        } else if (hostStatus && hostStatus !== 'normal') {
          raise(id, STATUS.WARNING, `Host status is ${host.status}`);
        }
      }

      for (const alarm of this.alarms[siteId] ?? []) {
        const objectUrn = this.alarmObjectUrn(alarm.urnByName);
        const id = (objectUrn ? this.hashId(objectUrn) : undefined) ?? siteHashId;
        if (!items.has(id)) continue; // alarms on VMs/datastores/etc. are not HS items
        const level = String(alarm.iAlarmLevel);
        const status = level === '1' || level === '2' ? STATUS.CRITICAL : STATUS.WARNING;
        raise(id, status, `${ALARM_LEVEL_MAP[level] ?? level}: ${alarm.svAlarmName ?? ''} ${alarm.svAlarmCause ?? ''}`.trim());
      }

      // propagate host status to its cluster and the site
      for (const host of this.hosts[siteId] ?? []) {
        const hostItem = items.get(this.hashId(host.urn)!)!;
        const clusterId = this.hashId(host.clusterUrn);
        if (clusterId && items.has(clusterId)) {
          raise(clusterId, hostItem.status, hostItem.status === STATUS.OK ? '' : `Host ${host.name} is ${hostItem.status}`);
        }
      }
      for (const clusterId of clusterIds) {
        const c = items.get(clusterId)!;
        if (c.status !== STATUS.OK) raise(siteHashId, c.status, '');
      }

      for (const [id, item] of items) {
        result.push({ item_id: id, status: item.status, data: item.messages.join('\n'), type: 'health' });
      }
    }

    return result;
  }

  getEvents(): { item_id: string; time: string; type: string; data: string[] }[] {
    const events: { item_id: string; time: string; type: string; data: string[] }[] = [];

    for (const site of this.sites ?? []) {
      const siteId = this.siteId(site);
      const siteHashId = this.hashId(site.urn) ?? this.hashId(siteId);

      for (const alarm of this.alarms[siteId] ?? []) {
        const objectUrn = this.alarmObjectUrn(alarm.urnByName);
        const itemId = (objectUrn ? this.hashId(objectUrn) : undefined) ?? siteHashId;
        if (!itemId) continue;

        events.push({
          item_id: itemId,
          time: this.alarmTimeToIso(alarm.dtOccurTime ?? alarm.dtArrivedTime ?? alarm.dtUpdateTime),
          type: 'fusioncompute_alarm',
          data: [
            alarm.svAlarmName,
            ALARM_LEVEL_MAP[String(alarm.iAlarmLevel)] ?? String(alarm.iAlarmLevel ?? ''),
            alarm.svAlarmCause,
            alarm.svAdditionalInfo,
            alarm.svMoc,
          ].map((value) => value ?? ''),
        });
      }
    }

    return events;
  }

  /**
   * Fetches recent performance metrics (last 20 minutes) for hosts, VMs, clusters
   * and datastores across all sites, and transforms them into the
   * `{ fusioncompute: { cluster, host, vm, datastore } }` shape expected by
   * ServiceClient.saveJSON2 (keyed by [item_id][timestamp] = { ...metrics }).
   */
  async getPerformance(): Promise<any> {
    const result: any = {
      fusioncompute: { cluster: {}, host: {}, vm: {}, datastore: {} },
    };

    const endTime = Math.floor(Date.now() / 1000);
    const startTime = endTime - 20 * 60;
    const interval = 60;

    for (const site of this.sites ?? []) {
      const siteId = this.siteId(site);

      await this.collectMetrics(
        siteId,
        this.clusters[siteId] ?? [],
        CLUSTER_METRIC_MAP,
        result.fusioncompute.cluster,
        startTime,
        endTime,
        interval,
      );
      await this.collectMetrics(
        siteId,
        this.hosts[siteId] ?? [],
        HOST_METRIC_MAP,
        result.fusioncompute.host,
        startTime,
        endTime,
        interval,
      );
      // cpu_cores/memory_total come back with an empty curve (VRM never records
      // history for them on hosts - confirmed live), but the same values are
      // already present on the /hosts listing snapshot we fetch for inventory.
      // Also surfaces overcommitment-ratio and count/uptime fields that only
      // ever exist as a listing snapshot, never as curve-data.
      this.injectSnapshotFields(
        this.hosts[siteId] ?? [],
        (host) => ({
          cpu_cores: host.cpuTotalCores,
          memory_total: host.memTotalSizeMB != null ? host.memTotalSizeMB * 1024 * 1024 : undefined,
          memory_used: host.memUsedSizeMB != null ? host.memUsedSizeMB * 1024 * 1024 : undefined,
          cpu_mux_ratio: parseFloat(host.cpuMuxRatio),
          memory_mux_ratio: parseFloat(host.memMuxRatio),
          cpu_overcommitment_ratio: host.cpuOverCommitmentRatio,
          memory_overcommitment_ratio: host.memoryOverCommitmentRatio,
          vm_count: host.vmCount,
          running_time: host.runningTime,
        }),
        result.fusioncompute.host,
        endTime,
      );
      this.addCpuUtilizationCores(result.fusioncompute.host);
      await this.collectMetrics(
        siteId,
        this.vms[siteId] ?? [],
        VM_METRIC_MAP,
        result.fusioncompute.vm,
        startTime,
        endTime,
        interval,
      );
      // cpu_quantity/memory_total come back with an empty curve (VRM never
      // records history for them on VMs - confirmed live), but the same
      // values are already present on the VM config snapshot we fetch for
      // inventory (vmConfig.cpu.quantity/vmConfig.memory.quantityMB).
      this.injectSnapshotFields(
        this.vms[siteId] ?? [],
        (vm) => ({
          cpu_quantity: vm.vmConfig?.cpu?.quantity,
          cores_per_socket: vm.vmConfig?.cpu?.coresPerSocket,
          // quantity is the total vCPU count; coresPerSocket only describes
          // how those vCPUs are grouped into sockets.
          cpu_cores: vm.vmConfig?.cpu?.quantity,
          memory_total: vm.vmConfig?.memory?.quantityMB != null ? vm.vmConfig.memory.quantityMB * 1024 * 1024 : undefined,
        }),
        result.fusioncompute.vm,
        endTime,
      );
      this.addCpuUtilizationCores(result.fusioncompute.vm);
      await this.collectDatastoreMetrics(siteId, this.datastores[siteId] ?? [], result.fusioncompute.datastore, startTime, endTime, interval);
      this.addDatastoreLatency(result.fusioncompute.datastore);
      // Capacity (used/free/total), thin-provisioning rate, and actual
      // (physical) capacity/free space only exist on the /datastores listing
      // snapshot, never as curve-data.
      this.injectSnapshotFields(
        this.datastores[siteId] ?? [],
        (ds) => {
          // capacityGB/freeSizeGB are documented by Huawei as unreliable for
          // thin-provisioned datastores; actualCapacityGB/actualFreeSizeGB
          // are the fields populated in that case, and match what the
          // FusionCompute management console displays as "used".
          const capacityGB = ds.actualCapacityGB ?? ds.capacityGB;
          const freeGB = ds.actualFreeSizeGB ?? ds.freeSizeGB;
          const usedGB = capacityGB != null && freeGB != null ? capacityGB - freeGB : undefined;
          return {
            used: usedGB != null ? usedGB * 1024 * 1024 * 1024 : undefined,
            free: freeGB != null ? freeGB * 1024 * 1024 * 1024 : undefined,
            total: capacityGB != null ? capacityGB * 1024 * 1024 * 1024 : undefined,
            capacity_used_percent: capacityGB && usedGB != null ? (usedGB / capacityGB) * 100 : undefined,
            thin_rate: parseFloat(ds.thinRate),
            actual_capacity: ds.actualCapacityGB != null ? ds.actualCapacityGB * 1024 * 1024 * 1024 : undefined,
            actual_free: ds.actualFreeSizeGB != null ? ds.actualFreeSizeGB * 1024 * 1024 * 1024 : undefined,
          };
        },
        result.fusioncompute.datastore,
        endTime,
      );
    }

    return result;
  }

  private async collectMetrics(
    siteId: string,
    items: any[],
    metricMap: Record<string, string>,
    sink: Record<string, Record<number, Record<string, number>>>,
    startTime: number,
    endTime: number,
    interval: number,
  ): Promise<void> {
    if (!items.length) return;

    const requests: MetricCurveRequest[] = [];
    for (const item of items) {
      for (const metricId of Object.keys(metricMap)) {
        requests.push({ urn: item.urn, metricId, startTime, endTime, interval });
      }
    }

    const batches: MetricCurveRequest[][] = [];
    for (let i = 0; i < requests.length; i += MAX_METRIC_REQUESTS_PER_BATCH) {
      batches.push(requests.slice(i, i + MAX_METRIC_REQUESTS_PER_BATCH));
    }

    const limit = limitConcurrency(METRIC_FETCH_CONCURRENCY);
    await Promise.all(batches.map((batch) => limit(async () => {
      try {
        const response = await this.getMetrics(siteId, batch);
        this.mergeCurveResponse(response, metricMap, sink);
      } catch (error: any) {
        this.logger?.error?.(`Failed to fetch metrics batch for site ${siteId}: ${error.message}`);
      }
    })));
  }

  private async collectDatastoreMetrics(
    siteId: string,
    datastores: any[],
    sink: Record<string, Record<number, Record<string, number>>>,
    startTime: number,
    endTime: number,
    interval: number,
  ): Promise<void> {
    if (!datastores.length) return;

    // The composite request urn (hostUrn-dsUrn) only exists to disambiguate
    // per-host I/O requests to the VRM; identity is still the datastore
    // itself, so map each composite urn back to the plain datastore urn
    // before merging results, keeping the merged sink key in line with the
    // datastore's item_id (hashId(ds.urn)) rather than a hash of the composite.
    const compositeUrnToDsUrn: Record<string, string> = {};
    const ioRequests: MetricCurveRequest[] = [];
    for (const ds of datastores) {
      const hostUrns: string[] = Array.isArray(ds.hosts) ? ds.hosts : [];
      for (const hostUrn of hostUrns) {
        const compositeUrn = `${hostUrn}-${ds.urn}`;
        compositeUrnToDsUrn[compositeUrn] = ds.urn;
        for (const metricId of Object.keys(DATASTORE_METRIC_MAP)) {
          ioRequests.push({ urn: compositeUrn, metricId, startTime, endTime, interval });
        }
      }
    }

    const batches: MetricCurveRequest[][] = [];
    for (let i = 0; i < ioRequests.length; i += MAX_METRIC_REQUESTS_PER_BATCH) {
      batches.push(ioRequests.slice(i, i + MAX_METRIC_REQUESTS_PER_BATCH));
    }

    const limit = limitConcurrency(METRIC_FETCH_CONCURRENCY);
    await Promise.all(batches.map((batch) => limit(async () => {
      try {
        const ioResponse = await this.getDatastoreMetrics(siteId, batch);
        const entries: any[] = Array.isArray(ioResponse) ? ioResponse : ioResponse?.items ?? ioResponse?.curveDatas ?? ioResponse?.data ?? [];
        for (const entry of entries) {
          entry.urn = compositeUrnToDsUrn[entry.urn] ?? entry.urn;
        }
        this.mergeCurveResponse(ioResponse, DATASTORE_METRIC_MAP, sink);
      } catch (error: any) {
        this.logger?.error?.(`Failed to fetch datastore I/O metrics batch for site ${siteId}: ${error.message}`);
      }
    })));
  }

  /**
   * Merges a FusionCompute objectmetric-curvedata-style response (an array of
   * `{ urn, metricId, curveData: [{ time, value }] }`, or equivalent) into the
   * `sink[uuid][timestamp][field] = value` shape.
   */
  private mergeCurveResponse(
    response: any,
    metricMap: Record<string, string>,
    sink: Record<string, Record<number, Record<string, number>>>,
  ): void {
    // Confirmed against a live VRM response: entries live under `items`, and
    // each entry's points live under `metricValue` (not `curveDatas`/`curveData`
    // as originally guessed from the vendor PDF).
    const entries: any[] = Array.isArray(response) ? response : response?.items ?? response?.curveDatas ?? response?.data ?? [];
    for (const entry of entries) {
      const uuid = this.hashId(entry.urn);
      const field = metricMap[entry.metricId];
      if (!uuid || !field) continue;

      const points: any[] = entry.metricValue ?? entry.curveData ?? entry.points ?? [];
      for (const point of points) {
        const value = parseFloat(point.value);
        if (!Number.isFinite(value)) continue;

        sink[uuid] ??= {};
        sink[uuid][point.time] ??= {};
        sink[uuid][point.time][field] = value;
      }
    }
  }

  /**
   * Adds `cpu_utilization_cores = cpu_utilization_percent / 100 * cpu_cores`
   * (cores in use) to every VM/host timestamp bucket that has both source values.
   * The VRM's own per-core VM metric (vm_core_usage) is a percentage and comes
   * back empty, so this is derived from the overall utilization.
   */
  private addCpuUtilizationCores(sink: Record<string, Record<number, Record<string, number>>>): void {
    for (const buckets of Object.values(sink)) {
      for (const bucket of Object.values(buckets)) {
        if (Number.isFinite(bucket.cpu_utilization_percent) && Number.isFinite(bucket.cpu_cores)) {
          bucket.cpu_utilization_cores = bucket.cpu_utilization_percent / 100 * bucket.cpu_cores;
        }
      }
    }
  }

  /**
   * Adds `latency = svctm + await` to every datastore timestamp bucket that
   * has both source values.
   */
  private addDatastoreLatency(sink: Record<string, Record<number, Record<string, number>>>): void {
    for (const buckets of Object.values(sink)) {
      for (const bucket of Object.values(buckets)) {
        if (Number.isFinite(bucket.await) && Number.isFinite(bucket.svctm)) {
          bucket.latency = bucket.await + bucket.svctm;
        }
      }
    }
  }

  /**
   * Merges fields sourced from a listing snapshot (not curve-data) into the
   * sink, applied to every timestamp bucket already populated for that item
   * (falling back to `fallbackTimestamp` if none exist yet). Never overwrites
   * a value a real curve-data response already supplied, so this also serves
   * as a fallback for metricIds the VRM records via listing but never via
   * objectmetric-curvedata (e.g. host cpu_cores/memory_total).
   */
  private injectSnapshotFields(
    items: any[],
    fieldsFn: (item: any) => Record<string, number | undefined>,
    sink: Record<string, Record<number, Record<string, number>>>,
    fallbackTimestamp: number,
  ): void {
    for (const item of items) {
      const uuid = this.hashId(item.urn);
      if (!uuid) continue;

      const fields = Object.entries(fieldsFn(item)).filter(([, value]) => Number.isFinite(value));
      if (!fields.length) continue;

      const timestamps = Object.keys(sink[uuid] ?? {}).map(Number);
      for (const ts of timestamps.length ? timestamps : [fallbackTimestamp]) {
        sink[uuid] ??= {};
        sink[uuid][ts] ??= {};
        for (const [field, value] of fields) {
          sink[uuid][ts][field] ??= value as number;
        }
      }
    }
  }
}
