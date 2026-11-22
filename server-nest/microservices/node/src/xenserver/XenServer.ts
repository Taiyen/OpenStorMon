import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { XMLParser } from "fast-xml-parser";
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';

const scsiIdToWwn = (scsiId: unknown): string | undefined => {
  if (typeof scsiId !== 'string') return undefined;
  const raw = scsiId.trim();
  if (!raw || !/^[0-9a-fA-F]+$/.test(raw)) return undefined;
  const isPrefixedNaa = raw[0] === '3' && (raw.length === 33 || raw.length === 17);
  return UtilityFunctions.formatWWN(isPrefixedNaa ? raw.slice(1) : raw) || undefined;
};

// Converts a UUID from RFC 4122 format to the SMBIOS format for agent mapping
const rfc4122ToSmbiosUuid = (uuid: string): string | undefined => {
  const parts = uuid.toLowerCase().split('-');
  if (parts.length !== 5) return undefined;
  const reverseBytes = (hex: string) =>
    hex.match(/.{2}/g)?.reverse().join('') ?? hex;
  return [
    reverseBytes(parts[0]),
    reverseBytes(parts[1]),
    reverseBytes(parts[2]),
    parts[3],
    parts[4],
  ].join('-');
};

export class XenServer {
  private sessionRef: string | null = null;
  private pools: Record<string, PoolRecord> = null;
  private hosts: any = null;
  private hostsMetrics: any = null;
  private vms: any = null;
  private vmsMetrics: any = null;
  private vmsGuestMetrics: any = null;
  private storageRepositories: any = null;
  private pifs: any = null;
  private pifsMetrics: any = null;
  private pbds: any = null;
  private vdis: any = null;
  private vbds: any = null;
  // Array of XML strings – one per host in the pool
  private perf: any[] = null;

  static readonly METHODS = {
    SESSION: {
      method: 'session.login_with_password'
    },
    HOSTS: {
      method: 'host.get_all_records'
    },
    VMS: {
      method: 'VM.get_all_records'
    },
    PIF: {
      method: 'PIF.get_all_records'
    },
    PIF_METRICS: {
      method: 'PIF_metrics.get_all_records'
    },
    SR: {
      method: 'SR.get_all_records'
    },
    VDI: {
      method: 'VDI.get_all_records'
    },
    VM_GUEST_METRICS: {
      method: 'VM_guest_metrics.get_all_records'
    },
    VM_METRICS: {
      method: 'VM_metrics.get_all_records'
    },
    POOLS: {
      method: 'pool.get_all_records'
    },
    HOSTS_METRICS: {
      method: 'host_metrics.get_all_records'
    },
    HOSTS_CPU: {
      method: 'host_cpu.get_all_records'
    },
    PBD: {
      method: 'PBD.get_all_records'
    },
    VBD: {
      method: 'VBD.get_all_records'
    },
  } as const;

  static hwType = 'xenserver';

  DEFAULT_TIMEOUT = 30000;

  constructor(
    private username: string,
    private password: string,
    private endpoint: string,
    private protocol: string,
    private token: string,
    private hostcfg_id: string,
    private logger?: ServiceLogger
  ) {
  }

  /**
   * Returns all host addresses in the pool. Must be called after fetchAllData().
   */
  getAllHostAddresses(): string[] {
    if (!this.hosts) return [];
    return Object.values(this.hosts).map((h: any) => h.address);
  }

  /**
   * Returns the current endpoint (host address) this instance communicates with.
   */
  getEndpoint(): string {
    return this.endpoint;
  }

  /**
   * Updates the endpoint (host address) and resets the session.
   * Useful when the pool master changes and the instance must point to the new master.
   */
  setEndpoint(newEndpoint: string): void {
    this.endpoint = newEndpoint;
    this.sessionRef = null;
  }

  /**
   * Probes a list of candidate host IPs to discover the current pool master.
   *
   * For each candidate the method performs a lightweight XAPI login:
   *  • Success        → the candidate IS the master; return immediately.
   *  • HOST_IS_SLAVE  → XAPI response contains the real master IP; try that IP
   *                     right away and, if reachable, return it.
   *  • Network / auth error → skip, try next candidate.
   *
   * Hosts that have already been tried (including master IPs discovered via
   * HOST_IS_SLAVE) are tracked in a Set so no IP is attempted twice.
   *
   * @param candidates  Ordered list of IPs to try (most-likely master first).
   * @param username    XAPI username.
   * @param password    XAPI password.
   * @param protocol    "http" or "https".
   * @param token       JWT / Bearer token.
   * @param hostcfg_id  Host-config ID (logging context).
   * @param logger      Optional ServiceLogger instance.
   * @returns The IP address of the current pool master, or `null` if none found.
   */
  static async resolveMaster(
    candidates: string[],
    username: string,
    password: string,
    protocol: string,
    token: string,
    hostcfg_id: string,
    logger?: ServiceLogger,
    options?: {
      probeTimeoutMs?: number;
      concurrency?: number;
      verifyDiscoveredMaster?: boolean;
    }
  ): Promise<string | null> {
    const probeTimeoutMs = options?.probeTimeoutMs ?? 4000;
    const concurrency = Math.max(1, Math.min(options?.concurrency ?? 6, 16));
    const verifyDiscoveredMaster = options?.verifyDiscoveredMaster ?? true;

    const orderedCandidates = [...new Set(candidates.filter(Boolean))];
    if (orderedCandidates.length === 0) {
      logger?.error?.('[resolveMaster] No candidates provided.');
      return null;
    }

    const verifyMaster = async (masterIp: string): Promise<boolean> => {
      const masterProbe = new XenServer(username, password, masterIp, protocol, token, hostcfg_id, logger);
      try {
        masterProbe.DEFAULT_TIMEOUT = probeTimeoutMs;
        await masterProbe.login();
        logger?.info?.(`[resolveMaster] Confirmed ${masterIp} as pool master.`);
        return true;
      } catch (masterErr) {
        logger?.error?.(`[resolveMaster] Discovered master ${masterIp} unreachable: ${masterErr.message}`);
        return false;
      } finally {
        masterProbe.logout().catch(() => { });
      }
    };

    let nextIndex = 0;
    let resolvedMaster: string | null = null;

    const worker = async (): Promise<void> => {
      while (!resolvedMaster) {
        const currentIndex = nextIndex++;
        if (currentIndex >= orderedCandidates.length) return;

        const candidate = orderedCandidates[currentIndex];
        logger?.info?.(`[resolveMaster] Probing candidate: ${candidate}`);

        const probe = new XenServer(username, password, candidate, protocol, token, hostcfg_id, logger);
        try {
          probe.DEFAULT_TIMEOUT = probeTimeoutMs;
          await probe.login();

          // Login succeeded – only the pool master accepts XAPI logins.
          if (!resolvedMaster) {
            resolvedMaster = candidate;
            logger?.info?.(`[resolveMaster] ${candidate} is the pool master.`);
          }
          return;
        } catch (error) {
          if (error.message?.startsWith('HOST_IS_SLAVE:')) {
            const masterIp = error.message.substring('HOST_IS_SLAVE:'.length).trim();
            logger?.info?.(`[resolveMaster] ${candidate} is a slave → master is ${masterIp}`);

            if (!masterIp) {
              continue;
            }

            // Check if another worker already resolved the master before verifying
            if (resolvedMaster) return;

            if (!verifyDiscoveredMaster || await verifyMaster(masterIp)) {
              if (!resolvedMaster) {
                resolvedMaster = masterIp;
              }
              return;
            }
          } else {
            logger?.error?.(`[resolveMaster] Candidate ${candidate} unreachable: ${error.message}`);
          }
        } finally {
          probe.logout().catch(() => { });
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(concurrency, orderedCandidates.length) },
      () => worker()
    );
    await Promise.all(workers);

    if (!resolvedMaster) {
      logger?.error?.('[resolveMaster] Could not find any reachable pool master.');
    }

    return resolvedMaster;
  }

  private makeURL(path: string, perf?: boolean): string {
    return `${this.protocol}://${this.endpoint}/${path}`;
  }

  /**
   * Parses positive integer from env variable.
   */
  private getPositiveIntFromEnv(name: string): number | null {
    const raw = process.env[name];
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Math.floor(parsed);
  }

  /**
   * Returns adaptive settings for RRD fetch fan-out.
   *
   * Defaults are intentionally conservative to keep code simple and protect
   * both network and XenServer endpoints under larger pools.
   *
   * Concurrency heuristic:
   *   - sqrt(hostCount), clamped to [2, 12]
   *   - hostCount <= 1 => 1
   *
   * Timeout heuristic:
   *   - default 8000ms (RRD should be fast; long waits block full cycle)
   *   - clamped to [2000, DEFAULT_TIMEOUT]
   *
   * Optional env overrides:
   *   - XENSERVER_RRD_CONCURRENCY
   *   - XENSERVER_RRD_TIMEOUT_MS
   */
  private getRrdFetchSettings(hostCount: number): { concurrency: number; timeoutMs: number; } {
    const envConcurrency = this.getPositiveIntFromEnv('XENSERVER_RRD_CONCURRENCY');
    const envTimeoutMs = this.getPositiveIntFromEnv('XENSERVER_RRD_TIMEOUT_MS');

    let concurrency: number;
    if (envConcurrency) {
      concurrency = Math.max(1, Math.min(envConcurrency, 16));
    } else if (hostCount <= 1) {
      concurrency = Math.max(1, hostCount);
    } else {
      concurrency = Math.max(2, Math.min(Math.ceil(Math.sqrt(hostCount)), 12));
    }

    const defaultTimeoutMs = 8000;
    const timeoutMsRaw = envTimeoutMs ?? defaultTimeoutMs;
    const timeoutMs = Math.max(2000, Math.min(timeoutMsRaw, this.DEFAULT_TIMEOUT));

    return { concurrency, timeoutMs };
  }

  private async makeRequest<T = any>(requestMethod: RequestMethod, xapiMethod: string, params: string[]): Promise<T> {
    if (xapiMethod === 'perf') {
      // actual unix time in seconds - 20 minutes
      const startTime = (Math.floor(Date.now() / 1000)) - 20 * 60;
      const basicAuth = Buffer
        .from(`${this.username}:${this.password}`)
        .toString('base64');
      // Fetch rrd_updates from the pool master (which is always this.endpoint now).
      // The pool master serves RRD data for itself and its resident VMs.
      const perfUrl = `${this.protocol}://${this.endpoint}/rrd_updates?&start=${startTime}&cf=AVERAGE&host=true`;
      const response = await RequestBuilder.simpleRequest({
        protocol: perfUrl.includes("https") ? PROTO.HTTPS : PROTO.HTTP,
        url: perfUrl,
        timeout: this.DEFAULT_TIMEOUT,
        method: RequestMethod.GET,
        headers: {
          Authorization: `Basic ${basicAuth}`,
        },
      },
        true,
        undefined,
        undefined,
        1
      );
      return response.body as T;
    }

    const path = this.makeURL('jsonrpc');
    const body = {
      method: xapiMethod,
      params: params,
      id: 1
    };
    const response = await RequestBuilder.simpleRequest({
      body: JSON.stringify(body),
      protocol: path.includes("https") ? PROTO.HTTPS : PROTO.HTTP,
      url: path,
      timeout: this.DEFAULT_TIMEOUT,
      method: requestMethod,
      headers: {
        authorization: `Bearer ${this.token}`,
      },
    },
      true,
      undefined,
      undefined,
      1
    );

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`Request to ${path} failed with status code ${response.statusCode}`);
    }

    return response.body as T;
  }

  async login(): Promise<string> {
    if (this.sessionRef) return this.sessionRef;

    const result = await this.makeRequest<string>(
      RequestMethod.POST,
      XenServer.METHODS.SESSION.method,
      [this.username, this.password]
    );
    const parsedResult = JSON.parse(result);

    // HOST_IS_SLAVE: XAPI returns error with the master's IP address
    // Error format: { "error": ["HOST_IS_SLAVE", "<master_ip>"] }
    // The user MUST provide the pool master IP directly. We do NOT auto-redirect.
    if (parsedResult.error && Array.isArray(parsedResult.error) && parsedResult.error[0] === 'HOST_IS_SLAVE') {
      const masterIp = parsedResult.error[1];
      this.logger?.info?.(`Host ${this.endpoint} is a slave. Pool master is: ${masterIp}`);
      throw new Error(`HOST_IS_SLAVE: ${masterIp}`);
    }

    if (parsedResult.error) {
      if (Array.isArray(parsedResult.error)) {
        const [errorCode, ...params] = parsedResult.error;
        const detail = params.length > 0 ? `: ${params.join(' - ')}` : '';
        throw new Error(`Login failed (${errorCode})${detail}`);
      }
      throw new Error(`Login failed: ${parsedResult.error}`);
    }

    this.sessionRef = parsedResult.result;
    return parsedResult.result;
  }

  /**
   * Logs out the current XAPI session. Safe to call even when no session exists.
   * Used to clean up probe sessions in resolveMaster to avoid session leaks.
   */
  async logout(): Promise<void> {
    if (!this.sessionRef) return;
    try {
      await this.makeRequest(
        RequestMethod.POST,
        'session.logout',
        [this.sessionRef]
      );
    } catch {
      // Best-effort logout - ignore errors (e.g. session already expired).
    } finally {
      this.sessionRef = null;
    }
  }

  async getHosts() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.HOSTS.method,
      [session]
    );
  }
  async getVMs() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.VMS.method,
      [session]
    );
  }

  async getPifs() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.PIF.method,
      [session]
    );
  }

  async getPifsMetrics() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.PIF_METRICS.method,
      [session]
    );
  }

  async getStorageRepositories() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.SR.method,
      [session]
    );
  }

  async getHostsMetrics() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.HOSTS_METRICS.method,
      [session]
    );
  }

  async getVmsMetrics() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.VM_METRICS.method,
      [session]
    );
  }

  async getPools() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.POOLS.method,
      [session]
    );
  }

  async getVirtualDisks() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.VDI.method,
      [session]
    );
  }

  async getVMsGuestMetrics() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.VM_GUEST_METRICS.method,
      [session]
    );
  }

  async getHostsCPUs() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.HOSTS_CPU.method,
      [session]
    );
  }

  async getPBD() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.PBD.method,
      [session]
    );
  }

  async getVBD() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      XenServer.METHODS.VBD.method,
      [session]
    );
  }

  async getPerf() {
    const session = await this.login();
    return this.makeRequest(
      RequestMethod.POST,
      'perf',
      [session]
    );
  }

  /**
   * Fetch RRD performance data from a specific host by its IP address.
   * Each XenServer host serves its own RRD data (host metrics + its resident VMs).
   * We call this for each slave host in the pool to get complete pool-wide metrics.
   */
  async getPerfFromHost(hostAddress: string, timeoutMs: number = this.DEFAULT_TIMEOUT): Promise<any> {
    const startTime = (Math.floor(Date.now() / 1000)) - 20 * 60;
    const basicAuth = Buffer
      .from(`${this.username}:${this.password}`)
      .toString('base64');
    const url = `${this.protocol}://${hostAddress}/rrd_updates?&start=${startTime}&cf=AVERAGE&host=true`;
    const response = await RequestBuilder.simpleRequest({
      protocol: url.includes("https") ? PROTO.HTTPS : PROTO.HTTP,
      url,
      timeout: timeoutMs,
      method: RequestMethod.GET,
      headers: {
        Authorization: `Basic ${basicAuth}`,
      },
    },
      true,
      undefined,
      undefined,
      1
    );

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`RRD request failed (${response.statusCode}) for host ${hostAddress}`);
    }

    if (typeof response.body !== 'string' || !response.body.includes('<xport')) {
      throw new Error(`Invalid RRD response body from host ${hostAddress}`);
    }

    return response.body;
  }

  /**
   * Safely parses a JSON-RPC response from XAPI and returns the `.result` property.
   * Throws a descriptive error on invalid JSON or when the response contains an XAPI error.
   */
  private parseXapiResponse(raw: any, label: string): any {
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new Error(`Failed to parse XAPI response for ${label}: ${e.message}`);
    }
    if (parsed.error) {
      const errDetail = Array.isArray(parsed.error) ? parsed.error.join(' - ') : String(parsed.error);
      throw new Error(`XAPI error in ${label}: ${errDetail}`);
    }
    if (parsed.result === undefined) {
      throw new Error(`XAPI response for ${label} has no .result property`);
    }
    return parsed.result;
  }

  async fetchAllData() {
    const poolsData = await this.getPools();
    const hostsData = await this.getHosts();
    const hostsMetricsData = await this.getHostsMetrics();
    const vmsData = await this.getVMs();
    const vmsMetricsData = await this.getVmsMetrics();
    const vmsGuestMetricsData = await this.getVMsGuestMetrics();
    const pifsData = await this.getPifs();
    const pifsMetricsData = await this.getPifsMetrics();
    const srData = await this.getStorageRepositories();
    const pbdData = await this.getPBD();
    const vdiData = await this.getVirtualDisks();
    const vbdData = await this.getVBD();

    this.pools = this.parseXapiResponse(poolsData, 'pool.get_all_records');
    this.hosts = this.parseXapiResponse(hostsData, 'host.get_all_records');
    this.hostsMetrics = this.parseXapiResponse(hostsMetricsData, 'host_metrics.get_all_records');
    this.vms = this.parseXapiResponse(vmsData, 'VM.get_all_records');
    this.vmsMetrics = this.parseXapiResponse(vmsMetricsData, 'VM_metrics.get_all_records');
    this.vmsGuestMetrics = this.parseXapiResponse(vmsGuestMetricsData, 'VM_guest_metrics.get_all_records');
    this.pifs = this.parseXapiResponse(pifsData, 'PIF.get_all_records');
    this.pifsMetrics = this.parseXapiResponse(pifsMetricsData, 'PIF_metrics.get_all_records');
    this.storageRepositories = this.parseXapiResponse(srData, 'SR.get_all_records');
    this.pbds = this.parseXapiResponse(pbdData, 'PBD.get_all_records');
    this.vdis = this.parseXapiResponse(vdiData, 'VDI.get_all_records');
    this.vbds = this.parseXapiResponse(vbdData, 'VBD.get_all_records');

    // Fetch RRD performance data from ALL hosts in the pool.
    // Each host serves its own RRD data (host metrics + resident VMs).
    // The pool master (this.endpoint) is fetched via getPerf().
    // Slave hosts are fetched individually via getPerfFromHost().
    const allHostAddresses = Object.values(this.hosts)
      .map((h: any) => h.address)
      .filter(Boolean);
    const perfDataArray: any[] = [];
    const { concurrency: rrdConcurrency, timeoutMs: rrdTimeoutMs } = this.getRrdFetchSettings(allHostAddresses.length);
    const worstCaseSeconds = Math.ceil((allHostAddresses.length / Math.max(1, rrdConcurrency)) * (rrdTimeoutMs / 1000));

    this.logger?.info?.(
      `RRD fetch settings: hosts=${allHostAddresses.length}, concurrency=${rrdConcurrency}, timeout=${rrdTimeoutMs}ms, worst_case≈${worstCaseSeconds}s`
    );

    let nextIndex = 0;

    const worker = async (): Promise<void> => {
      while (true) {
        const currentIndex = nextIndex++;
        if (currentIndex >= allHostAddresses.length) return;

        const hostAddress = allHostAddresses[currentIndex];
        try {
          const perfXml = await this.getPerfFromHost(hostAddress, rrdTimeoutMs);
          perfDataArray.push(perfXml);
          this.logger?.info?.(`RRD data fetched from host: ${hostAddress}`);
        } catch (error) {
          console.error(`Failed to fetch RRD from host ${hostAddress}: ${error.message}`);
          this.logger?.error?.(`Failed to fetch RRD from host ${hostAddress}: ${error.message}`);
        }
      }
    };

    await Promise.all(Array.from({ length: rrdConcurrency }, () => worker()));

    this.perf = perfDataArray;
  }

  async getArchitecture(activeSrUuids: Set<string> = new Set()) {
    const firstPool = Object.values(this.pools)[0];
    if (!firstPool) {
      throw new Error('No pool records found – cannot build architecture');
    }
    const poolUuid = firstPool.uuid;
    const archData: {
      item_id: string;
      label: string;
      hw_type: string;
      subsystem: string;
      parents: string[];
      hostcfg_id?: string;
      wwns?: string[];
      mapping_value?: string;
    }[] = [];
    const emittedVmUuids = new Set<string>();
    const emittedStorageUuids = new Set<string>();

    this.logger?.info?.(`Building architecture for full pool (master: ${this.endpoint})`);

    // Pool
    Object.entries(this.pools).forEach(([uuid, pool]: any) => {
      archData.push({
        item_id: pool.uuid,
        label: pool.name_label ?? 'Unknown',
        hw_type: XenServer.hwType,
        subsystem: "pool",
        parents: [],
        hostcfg_id: this.hostcfg_id,
      });
    });

    // ALL hosts in the pool
    Object.entries(this.hosts).forEach(([ref, host]: any) => {
      archData.push({
        item_id: host.uuid,
        label: host.name_label,
        hw_type: XenServer.hwType,
        subsystem: "host",
        parents: [poolUuid],
        hostcfg_id: this.hostcfg_id,
      });
    });

    // Build a ref->uuid map for hosts
    const hostRefToUuid: Record<string, string> = {};
    Object.entries(this.hosts).forEach(([ref, host]: any) => {
      hostRefToUuid[ref] = host.uuid;
    });

    const isEmittableVm = (vm: any) =>
      !!vm && !vm.is_a_template && !vm.is_control_domain && !!vm.uuid;

    const filterByActiveSr = activeSrUuids && activeSrUuids.size > 0;

    // SR -> hosts attached via PBD
    const srHost: Record<string, string[]> = {};

    Object.values(this.pbds).forEach((pbd: any) => {
      if (!pbd.currently_attached) return;

      const sr = this.storageRepositories[pbd.SR];
      const host = this.hosts[pbd.host];
      if (!sr || !host) return;

      srHost[sr.uuid] ??= [];
      if (!srHost[sr.uuid].includes(host.uuid)) {
        srHost[sr.uuid].push(host.uuid);
      }
    });

    // only for block based Storage repositories
    const srWwns: Record<string, string[]> = {};

    Object.values(this.pbds).forEach((pbd: any) => {
      const sr = this.storageRepositories[pbd.SR];
      if (!sr) return;

      const wwn = scsiIdToWwn(pbd.device_config?.SCSIid);
      if (!wwn) return;

      srWwns[sr.uuid] ??= [];
      if (!srWwns[sr.uuid].includes(wwn)) {
        srWwns[sr.uuid].push(wwn);
      }
    });

    Object.values(this.storageRepositories).forEach((sr: any) => {
      if (filterByActiveSr && !activeSrUuids.has(sr.uuid) && !this.isDataSr(sr)) return;
      if (!(srHost[sr.uuid] ?? []).length) return;
      emittedStorageUuids.add(sr.uuid);
    });

    const vmSr: Record<string, string[]> = {};

    Object.values(this.vbds).forEach((vbd: any) => {
      if (vbd.type !== 'Disk') return;

      const vdi = this.vdis[vbd.VDI];
      const vm = this.vms[vbd.VM];
      if (!vdi || vdi.is_a_snapshot || !isEmittableVm(vm)) return;

      const sr = this.storageRepositories[vdi.SR];
      if (!sr || !emittedStorageUuids.has(sr.uuid)) return;

      vmSr[vm.uuid] ??= [];
      if (!vmSr[vm.uuid].includes(sr.uuid)) {
        vmSr[vm.uuid].push(sr.uuid);
      }
    });

    // SRs are emitted before VMs: VM items list their SRs as parents, and the
    // architecture is saved in batches of 100 with an FK on item_relations.parent,
    // so a parent must never come after its child in archData.
    Object.values(this.storageRepositories).forEach((sr: any) => {
      if (!emittedStorageUuids.has(sr.uuid)) return;

      archData.push({
        item_id: sr.uuid,
        label: sr.name_label,
        hw_type: XenServer.hwType,
        subsystem: 'storage',
        // All parent hosts connected to this SR by PBD
        parents: [poolUuid, ...srHost[sr.uuid]],
        hostcfg_id: this.hostcfg_id,
        // Maps the SR onto the SAN LUN it lives on; absent for SRs without a LUN.
        ...(srWwns[sr.uuid]?.length ? { wwns: srWwns[sr.uuid] } : {}),
      });
    });

    // all VMs (non-template, non-control-domain)
    // Control domains (dom0) are internal XenServer management VMs that lack
    // user-visible performance data and should not appear in the menu
    Object.entries(this.vms).forEach(([ref, vm]: any) => {
      if (!isEmittableVm(vm)) return;
      const hostUuid = hostRefToUuid[vm.resident_on] ?? poolUuid;
      const parents = [...new Set([
        poolUuid,
        ...(hostUuid === poolUuid ? [] : [hostUuid]),
        ...(vmSr[vm.uuid] ?? []),
      ])];
      archData.push({
        item_id: vm.uuid,
        label: vm.name_label,
        hw_type: XenServer.hwType,
        subsystem: "vm",
        parents,
        hostcfg_id: this.hostcfg_id,
        mapping_value: rfc4122ToSmbiosUuid(vm.uuid),
      });
      emittedVmUuids.add(vm.uuid);
    });

    // ALL PIFs
    Object.entries(this.pifs).forEach(([ref, pif]: any) => {
      const hostUuid = hostRefToUuid[pif.host];
      if (!hostUuid) return;
      // A VLAN PIF carries the same `device as its physical parent, so without the
      // VLAN tag several interfaces of one host would share an identical label.
      const vlan = Number(pif.VLAN);
      const label = Number.isFinite(vlan) && vlan >= 0 ? `${pif.device}.${vlan}` : pif.device;
      archData.push({
        item_id: pif.uuid,
        label,
        hw_type: XenServer.hwType,
        subsystem: "lan",
        parents: [poolUuid, hostUuid],
        hostcfg_id: this.hostcfg_id,
      });
    });
    //ver 1
    /* Object.entries(this.storageRepositories).forEach(([uuid, sr]: any) => {
      console.log('parent0: ',sr)
      console.log('parent1: ',sr.host)
      console.log('parent2: ',this.hosts[sr.host] )
      archData.push({
        item_id: sr.uuid,
        label: sr.name_label,
        hw_type: XenServer.hwType,
        subsystem: "storage",
        parents: [this.hosts[sr.host].uuid],
        hostcfg_id: this.hostcfg_id,
      });

  }); */
    // ver2
    /* const srHostMap: Record<string, string[]> = {};
    Object.values(this.pbds).forEach((pbd: any) => {
      if (!pbd.currently_attached) return;

      const srRef = pbd.SR;
      const hostRef = pbd.host;

      const sr = this.storageRepositories[srRef];
      const host = this.hosts[hostRef];

      if (!sr || !host) return;

      if (!srHostMap[sr.uuid]) {
        srHostMap[sr.uuid] = [];
      }

      // No duplicities
      if (!srHostMap[sr.uuid].includes(host.uuid)) {
        srHostMap[sr.uuid].push(host.uuid);
      }
    }); */

    const srVdi: Record<string, string[]> = {};

    Object.values(this.vdis).forEach((vdi: any) => {
      if (vdi.is_a_snapshot) return;

      const sr = this.storageRepositories[vdi.SR];
      if (!sr) return;

      srVdi[sr.uuid] ??= [];
      srVdi[sr.uuid].push(vdi.uuid);
    });

    const vdiVm: Record<string, string[]> = {};

    Object.values(this.vbds).forEach((vbd: any) => {
      if (vbd.type !== 'Disk') return;

      const vdi = this.vdis[vbd.VDI];
      const vm = this.vms[vbd.VM];
      // Keep volume->VM parent mapping consistent with VM nodes emitted above
      if (!vdi || !isEmittableVm(vm) || !emittedVmUuids.has(vm.uuid)) return;

      vdiVm[vdi.uuid] ??= [];
      if (!vdiVm[vdi.uuid].includes(vm.uuid)) {
        vdiVm[vdi.uuid].push(vm.uuid);
      }
    });


    /* Object.values(this.storageRepositories).forEach((sr: any) => {
      const parents = srHostMap[sr.uuid];
      //  Ignore SR without host
      if (!parents || parents.length === 0) return;
      archData.push({
        item_id: sr.uuid,
        label: sr.name_label,
        hw_type: XenServer.hwType,
        subsystem: "storage",
        parents,
        hostcfg_id: this.hostcfg_id,
      });
    }); */
    Object.values(this.vdis).forEach((vdi: any) => {
      if (vdi.is_a_snapshot) return;

      const parentSr = this.storageRepositories[vdi.SR];
      if (!parentSr) return;


      if (!emittedStorageUuids.has(parentSr.uuid)) return;

      // Include VM parents via VBD mapping (a volume can be attached to multiple VMs)
      const vmParents = (vdiVm[vdi.uuid] ?? []).filter(vmUuid => emittedVmUuids.has(vmUuid));
      const parents = [...new Set([parentSr.uuid, ...vmParents].filter(Boolean))];

      archData.push({
        item_id: vdi.uuid,
        label: vdi.name_label,
        hw_type: XenServer.hwType,
        subsystem: 'volume',
        parents,
        hostcfg_id: this.hostcfg_id,
      });
    });

    return archData;
  }

  private isDataSr(sr: any): boolean {
    return !!sr && !['iso', 'udev', 'tmpfs'].includes(sr.type) && sr.content_type !== 'iso';
  }

  private toBool(value: any): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') return value === 'true' || value === '1';
    return false;
  }

  private getPifType(pif: any): string {
    if (Array.isArray(pif.bond_master_of) && pif.bond_master_of.length > 0) return 'Bond';
    if (pif.bond_slave_of && pif.bond_slave_of !== 'OpaqueRef:NULL') return 'Bond slave';
    if (Number(pif.VLAN) >= 0) return 'VLAN';
    if (this.toBool(pif.physical)) return 'Physical';
    return 'Virtual';
  }

  async getConfiguration(activeSrUuids: Set<string> = new Set()) {
    let configObject = {};

    // ALL hosts in the pool
    const transformedHostData = (Object.entries(this.hosts) as [string, any][]).map(([ref, host]) => ({
      [host.uuid]: {
        name_label: host.name_label,
        xen_version: host.software_version?.xen ?? 'Unknown',
        cpu_count: host.cpu_info?.cpu_count ?? null,
        socket_count: host.cpu_info?.socket_count ?? null,
        cpu_model: host.cpu_info?.modelname ?? 'Unknown',
        ip_address: host.address,
        memory_actual: this.hostsMetrics[host.metrics]?.memory_total ?? null
      }
    }));

    // ALL VMs in the pool (non-template, non-control-domain)
    const transformedVmData = (Object.entries(this.vms) as [string, any][])
      .filter(([ref, vm]) => !vm.is_a_template && !vm.is_control_domain)
      .map(([ref, vm]) => {
        const guestMetrics = (vm.guest_metrics && vm.guest_metrics !== 'OpaqueRef:NULL')
          ? this.vmsGuestMetrics[vm.guest_metrics]
          : null;

        const osFull = [guestMetrics?.os_version?.name, guestMetrics?.os_version?.uname]
          .filter(Boolean)
          .join(' ')
          || 'Unknown';

        let vmRunningState;
        if (vm.power_state === 'Running') {
          vmRunningState = 'on';
        } else {
          vmRunningState = 'off';
        }

        return {
          [vm.uuid]: {
            name_label: vm.name_label ?? 'Unknown',
            memory_actual: this.vmsMetrics[vm.metrics]?.memory_actual ?? null,
            vcpu_number: this.vmsMetrics[vm.metrics]?.VCPUs_number ?? null,
            vcpu_at_startup: vm.VCPUs_at_startup ?? null,
            vcpu_max: vm.VCPUs_max ?? null,
            os: osFull,
            power_state_vm: vm.power_state,
            power_state: vmRunningState,
            ip_address: guestMetrics?.networks?.['0/ip'] ?? ''
          }
        };
      });

    const transformedPifData = (Object.entries(this.pifs) as [string, any][]).map(([ref, pif]) => {
      const metrics = (pif.metrics && pif.metrics !== 'OpaqueRef:NULL')
        ? this.pifsMetrics?.[pif.metrics]
        : null;

      // PIF_metrics.speed is in Mbit/s, LAN subsystem expects bits per second
      const speedMbits = metrics?.speed != null ? Number(metrics.speed) : NaN;
      const speed = Number.isFinite(speedMbits) && speedMbits > 0 ? speedMbits * 1000000 : null;

      const vlan = Number(pif.VLAN);

      return {
        [pif.uuid]: {
          mac_address: pif.MAC ?? '',
          ip_address: pif.IP ?? '',
          netmask: pif.netmask ?? '',
          gateway: pif.gateway ?? '',
          dns: pif.DNS ?? '',
          ip_configuration_mode: pif.ip_configuration_mode ?? '',
          vlan_id: Number.isFinite(vlan) && vlan >= 0 ? String(vlan) : '',
          mtu: pif.MTU != null && pif.MTU !== '' ? Number(pif.MTU) : null,
          speed,
          duplex: metrics?.duplex === undefined || metrics?.duplex === null
            ? ''
            : (this.toBool(metrics.duplex) ? 'Full' : 'Half'),
          carrier: metrics?.carrier === undefined || metrics?.carrier === null
            ? ''
            : (this.toBool(metrics.carrier) ? 'true' : 'false'),
          nic_type: this.getPifType(pif),
          management: this.toBool(pif.management) ? 'true' : 'false',
          attached: this.toBool(pif.currently_attached) ? 'true' : 'false',
          device_name: metrics?.device_name ?? '',
          vendor_name: metrics?.vendor_name ?? '',
        }
      };
    });

    const filterByActiveSr = activeSrUuids && activeSrUuids.size > 0;

    const srScsiId: Record<string, string> = {};
    Object.values(this.pbds).forEach((pbd: any) => {
      const scsiId = pbd?.device_config?.SCSIid;
      if (!pbd?.SR || typeof scsiId !== 'string' || !scsiId.trim()) return;
      if (!srScsiId[pbd.SR] || pbd.currently_attached) {
        srScsiId[pbd.SR] = scsiId.trim();
      }
    });

    const srConfig = Object.entries(this.storageRepositories)
      .filter(([, sr]: [string, any]) => !filterByActiveSr || activeSrUuids.has(sr.uuid) || this.isDataSr(sr))
      .map(([srRef, sr]: [string, any]) => ({
        [sr.uuid]: {
          label: sr.name_label,
          type: sr.type,
          shared: sr.shared ? 'true' : 'false',
          virtual_allocation: sr.virtual_allocation < 0 ? null : sr.virtual_allocation,
          physical_utilisation: sr.physical_utilisation < 0 ? null : sr.physical_utilisation,
          physical_size: sr.physical_size < 0 ? 'Unknown' : sr.physical_size,
          content_type: sr.content_type,
          sr_type: sr.type,
          ...(srScsiId[srRef] ? { scsi_id: srScsiId[srRef] } : {}),
        }
      }));

    const vdiConfig = Object.values(this.vdis)
      .filter((vdi: any) => {
        if (vdi.is_a_snapshot) return false;
        const parentSr = this.storageRepositories[vdi.SR];
        return !!parentSr && (!filterByActiveSr || activeSrUuids.has(parentSr.uuid) || this.isDataSr(parentSr));
      })
      .map((vdi: any) => ({
        [vdi.uuid]: {
          label: vdi.name_label,
          virtual_size: vdi.virtual_size,
          physical_utilisation: vdi.physical_utilisation,
          sharable: vdi.sharable,
          read_only: vdi.read_only,
        }
      }));

    [...srConfig, ...vdiConfig].forEach(o => Object.assign(configObject, o));

    transformedHostData.forEach(host => {
      Object.assign(configObject, host);
    });

    transformedVmData.forEach(vm => {
      Object.assign(configObject, vm);
    });

    transformedPifData.forEach(pif => {
      Object.assign(configObject, pif);
    });

    return configObject;
  }

  async getPerformance() {
    // this.perf is now an array of XML strings from all hosts in the pool
    const allPerfData: any = {
      xenserver: {
        host: {},
        vm: {},
        storage: {}
      },
    };

    const perfChunks = Array.isArray(this.perf) ? this.perf : [];

    for (const perfXml of perfChunks) {
      try {
        const jsonPerf = this.perfXmlToJson(perfXml);
        const legendData = jsonPerf?.xport?.meta?.legend?.entry;
        const rowData = jsonPerf?.xport?.data?.row;

        if (!legendData || !rowData) {
          this.logger?.error?.('Skipping invalid RRD payload: missing xport legend/rows.');
          continue;
        }

        const legendEntries = Array.isArray(legendData) ? legendData : [legendData];
        // Ensure rows is always an array (single row XML may parse as object)
        const rows = Array.isArray(rowData) ? rowData : [rowData];

        // Process ALL minute-level rows from rrd_updates
        for (const row of rows) {
          // Skip rows with NaN timestamp or invalid data
          if (!row || !row.t || isNaN(row.t)) continue;

          const dataMap = new Map();
          const values = Array.isArray(row.v) ? row.v : [row.v];
          legendEntries.forEach((legendEntry, index) => {
            dataMap.set(legendEntry, values[index]);
          });

          // Transform this row's data (one timestamp)
          const hostPerfData = this.transformPerfData(dataMap, row.t);

          // Merge into allPerfData – accumulate timestamps per entity (don't overwrite)
          for (const hostId of Object.keys(hostPerfData.xenserver.host)) {
            if (!allPerfData.xenserver.host[hostId]) {
              allPerfData.xenserver.host[hostId] = {};
            }
            Object.assign(allPerfData.xenserver.host[hostId], hostPerfData.xenserver.host[hostId]);
          }
          for (const vmId of Object.keys(hostPerfData.xenserver.vm)) {
            if (!allPerfData.xenserver.vm[vmId]) {
              allPerfData.xenserver.vm[vmId] = {};
            }
            Object.assign(allPerfData.xenserver.vm[vmId], hostPerfData.xenserver.vm[vmId]);
          }
          for (const srId of Object.keys(hostPerfData.xenserver.storage)) {
            if (!allPerfData.xenserver.storage[srId]) {
              allPerfData.xenserver.storage[srId] = {};
            }
            Object.assign(allPerfData.xenserver.storage[srId], hostPerfData.xenserver.storage[srId]);
          }
        }
      } catch (error) {
        this.logger?.error?.(`Skipping one invalid RRD XML payload: ${error.message}`);
      }
    }

    // Get full SR UUIDs from XAPI (no SSH needed) and resolve short IDs
    const srUuids = Object.values(this.storageRepositories).map((sr: any) => sr.uuid);
    this.completeStorageIds(allPerfData, srUuids);
    this.addStorageCapacityMetrics(allPerfData);

    return allPerfData;
  }

  /**
   * Extracts the set of SR UUIDs that have performance data in rrd_updates.
   * Call this after getPerformance() which resolves short IDs to full UUIDs.
   */
  getActiveSrUuids(perfData: any): Set<string> {
    const storageKeys = perfData?.xenserver?.storage ? Object.keys(perfData.xenserver.storage) : [];
    return new Set(storageKeys);
  }

  private addStorageCapacityMetrics(perfData: any): void {
    if (!this.storageRepositories) return;

    for (const sr of Object.values(this.storageRepositories) as any[]) {
      const srUuid = sr.uuid;

      if (!srUuid || sr.physical_size < 0 || sr.physical_utilisation < 0) {
        continue;
      }

      if (!perfData.xenserver.storage[srUuid]) {
        continue;
      }

      const capacityTotal = sr.physical_size;
      const capacityUsed = sr.physical_utilisation;
      const capacityFree = sr.physical_size - sr.physical_utilisation;
      const capacityUsedPercent = sr.physical_size > 0
        ? (sr.physical_utilisation / sr.physical_size) * 100
        : null;

      for (const timestamp of Object.keys(perfData.xenserver.storage[srUuid])) {
        const metrics = perfData.xenserver.storage[srUuid][timestamp];
        metrics.physical_capacity_total = capacityTotal;
        metrics.physical_capacity_used = capacityUsed;
        metrics.physical_capacity_free = capacityFree < 0 ? 0 : capacityFree;
        metrics.physical_capacity_used_percent = capacityUsedPercent;
      }
    }
  }

  completeStorageIds(perfData: any, srUuids: string[]): any {
    // Create map from first 8 chars of UUID to full UUID
    const srMap: any = {};
    for (const fullUuid of srUuids) {
      const shortId = fullUuid.slice(0, 8);
      srMap[shortId] = fullUuid;
    }
    // resolve storage ids
    const storage = perfData.xenserver.storage;
    for (const shortId of Object.keys(storage)) {
      const fullUuid = srMap[shortId];
      if (!fullUuid) {
        console.log('No full UUID found for shortId:', shortId);
        continue;
      }
      storage[fullUuid] = storage[shortId];
      delete storage[shortId];
    }
  }


  getStorageIdsPrefixes(perfData) {
    if (perfData?.xenserver?.storage) {
      return Object.keys(perfData.xenserver.storage);
    }
    return [];
  }

  transformPerfData(map: Map<string, string>, timestamp: number) {
    const result: any = {
      xenserver: {
        host: {},
        vm: {},
        storage: {}
      },
    };

    for (let [key, value] of map) {
      const [cf, entityType, entityId, metricName] = key.split(':');
      const parsedValue = parseFloat(value);

      // rrd_updates can contain NaN / missing values; ignore them to avoid
      // polluting aggregates (e.g. weighted latency) with NaN.
      if (!Number.isFinite(parsedValue)) {
        continue;
      }

      // hosts
      if (entityType === 'host') {
        //console.log('here: ', result.xenserver)
        if (!result.xenserver.host[entityId]) {
          result.xenserver.host[entityId] = {};
        }
        if (!result.xenserver.host[entityId][timestamp]) {
          result.xenserver.host[entityId][timestamp] = {};
        }
        const hostMetrics = result.xenserver.host[entityId][timestamp];

        // cpu
        if (metricName.match(/^cpu(\d+)$/)) {
          if (!hostMetrics['cpu_utilization_cores']) {
            hostMetrics['cpu_utilization_cores'] = 0;
            hostMetrics['cpu_cores'] = 0;
          }
          hostMetrics['cpu_utilization_cores'] += parsedValue;
          hostMetrics['cpu_cores'] += 1;
        }

        // memory in kib (need multiply by 1024 for bytes)
        if (metricName === 'memory_free_kib') hostMetrics['memory_free'] = parsedValue * 1024;
        if (metricName === 'memory_total_kib') hostMetrics['memory_total'] = parsedValue * 1024;

        // network
        if (metricName.match(/^pif_\w+_rx$/) && !metricName.startsWith('pif_aggr_')) {
          hostMetrics['netin'] = (hostMetrics['netin'] ?? 0) + parsedValue;
        }
        if (metricName.match(/^pif_\w+_tx$/) && !metricName.startsWith('pif_aggr_')) {
          hostMetrics['netout'] = (hostMetrics['netout'] ?? 0) + parsedValue;
        }
      }

      // storages (host-level, per storage UUID)
      if (entityType === 'host') {
        const storageMatch =
          metricName.match(
            /^(iowait|iops_total|iops_read|iops_write|io_throughput_total|io_throughput_read|io_throughput_write|read_latency|write_latency|read|write)_(.+)$/
          );

        if (storageMatch) {
          const metric = storageMatch[1];
          const storageId = storageMatch[2];
          if (!result.xenserver.storage[storageId]) {
            result.xenserver.storage[storageId] = {};
          }
          if (!result.xenserver.storage[storageId][timestamp]) {
            result.xenserver.storage[storageId][timestamp] = {};
          }
          // XAPI returns latency in microseconds, convert to milliseconds for display
          if (metric === 'read_latency' || metric === 'write_latency') {
            result.xenserver.storage[storageId][timestamp][metric] = parsedValue / 1000;
          } else {
            result.xenserver.storage[storageId][timestamp][metric] = parsedValue;
          }
        }
      }

      // vms
      if (entityType === 'vm') {
        if (!result.xenserver.vm[entityId]) {
          result.xenserver.vm[entityId] = {};
        }
        if (!result.xenserver.vm[entityId][timestamp]) {
          result.xenserver.vm[entityId][timestamp] = {};
        }
        const vmMetrics = result.xenserver.vm[entityId][timestamp];

        // cpu
        if (metricName.match(/^cpu(\d+)$/)) {
          if (!vmMetrics['cpu_utilization_cores']) {
            vmMetrics['cpu_utilization_cores'] = 0;
            vmMetrics['cpu_cores'] = 0;
          }
          vmMetrics['cpu_utilization_cores'] += parsedValue;
          vmMetrics['cpu_cores'] += 1;
        }

        // memory
        if (metricName === 'memory') vmMetrics['memory'] = parsedValue;
        if (metricName === 'memory_internal_free') vmMetrics['memory_internal_free'] = parsedValue * 1024;
        if (metricName === 'memory_target') vmMetrics['memory_target'] = parsedValue;

        // Network
        if (metricName.match(/^vif_\w+_rx$/) && !metricName.startsWith('vif_aggr_')) {
          vmMetrics['netin'] = (vmMetrics['netin'] ?? 0) + parsedValue;
        }
        if (metricName.match(/^vif_\w+_tx$/) && !metricName.startsWith('vif_aggr_')) {
          vmMetrics['netout'] = (vmMetrics['netout'] ?? 0) + parsedValue;
        }

        // VBD IOPS / throughput - aggregate across all VBDs for this VM, as XenServer does not provide built-in aggregates.
        const vbdAggregateMetrics = [
          'iops_total', 'iops_read', 'iops_write',
          'io_throughput_total', 'io_throughput_read', 'io_throughput_write',
          'read', 'write',
        ];
        if (metricName.startsWith('vbd_')) {
          // Sort by descending length so longer suffixes are tested first
          // (e.g. `io_throughput_read` before `read`), preventing false matches.
          const sortedVbdAggregateMetrics = [...vbdAggregateMetrics].sort((a, b) => b.length - a.length);
          for (const m of sortedVbdAggregateMetrics) {
            if (metricName.endsWith(`_${m}`)) {
              const key = `vbd_${m}`;
              vmMetrics[key] = (vmMetrics[key] ?? 0) + parsedValue;
              break; // each metric matches at most one aggregate bucket
            }
          }
        }

        // VBD per-device metrics needed for weighted latency average
        // Store with original key (e.g. vbd_xvda_read_latency, vbd_xvda_iops_read)
        const vbdPerDeviceMetrics = [
          'iowait', 'read_latency', 'write_latency',
          'iops_total', 'iops_read', 'iops_write',
        ];
        if (metricName.startsWith('vbd_')) {
          const sortedVbdPerDeviceMetrics = [...vbdPerDeviceMetrics].sort((a, b) => b.length - a.length);
          for (const m of sortedVbdPerDeviceMetrics) {
            if (metricName.endsWith(`_${m}`)) {
              vmMetrics[metricName] = parsedValue;
              break;
            }
          }
        }
      }
    }

    // host additional calculation
    for (const hostId in result.xenserver.host) {
      const hostMetrics: any = result.xenserver.host[hostId][timestamp];
      if ('memory_free' in hostMetrics && 'memory_total' in hostMetrics) {
        hostMetrics['memory_used'] = hostMetrics['memory_total'] - hostMetrics['memory_free'];
        hostMetrics['memory_used_percent'] = hostMetrics['memory_total'] > 0
          ? (hostMetrics['memory_used'] / hostMetrics['memory_total']) * 100
          : 0;
      }
      if ('cpu_utilization_cores' in hostMetrics && 'cpu_cores' in hostMetrics && hostMetrics['cpu_cores'] > 0) {
        hostMetrics['cpu_utilization_percent'] = hostMetrics['cpu_utilization_cores'] / hostMetrics['cpu_cores'] * 100;
      }
    }

    //vm additional calculation
    for (const vmId in result.xenserver.vm) {
      const vmMetrics: any = result.xenserver.vm[vmId][timestamp];
      // CPU percent
      if ('cpu_utilization_cores' in vmMetrics && 'cpu_cores' in vmMetrics && vmMetrics['cpu_cores'] > 0) {
        vmMetrics['cpu_utilization_percent'] = vmMetrics['cpu_utilization_cores'] / vmMetrics['cpu_cores'] * 100;
      }

      if ('memory' in vmMetrics && 'memory_internal_free' in vmMetrics) {
        vmMetrics['memory_used'] = vmMetrics['memory'] - vmMetrics['memory_internal_free'];
        vmMetrics['memory_used_percent'] = vmMetrics['memory'] > 0
          ? (vmMetrics['memory_used'] / vmMetrics['memory']) * 100
          : 0;
      }

      // weighted latency calculation
      let iowaitWeighted = 0, iowaitWeight = 0;
      let readLatencyWeighted = 0, readLatencyWeight = 0;
      let writeLatencyWeighted = 0, writeLatencyWeight = 0;

      // Helper: extract the device portion from a VBD metric name.
      // e.g. "vbd_xvda_iowait" → "xvda", "vbd_sm-xxxxx_read_latency" → "sm-xxxxx"
      const extractVbdDevice = (name: string, suffix: string): string => {
        // Remove "vbd_" prefix and "_<suffix>" postfix to get the device name.
        return name.slice('vbd_'.length, name.length - `_${suffix}`.length);
      };

      for (const metricName of Object.keys(vmMetrics)) {
        if (metricName.startsWith('vbd_') && metricName.endsWith('_iowait')) {
          const device = extractVbdDevice(metricName, 'iowait');
          // Prefer iops_total as weight; fall back to 1 when unavailable so
          // latency/iowait doesn't become NULL unnecessarily.
          const weight = vmMetrics[`vbd_${device}_iops_total`] > 0
            ? vmMetrics[`vbd_${device}_iops_total`]
            : 1;
          iowaitWeighted += vmMetrics[metricName] * weight;
          iowaitWeight += weight;
        }
        if (metricName.startsWith('vbd_') && metricName.endsWith('_read_latency')) {
          const device = extractVbdDevice(metricName, 'read_latency');
          // Prefer read IOPS as weight. If Xen does not expose split iops_* for
          // this row/device, use total IOPS; as last resort use equal weight.
          const weight = vmMetrics[`vbd_${device}_iops_read`] > 0
            ? vmMetrics[`vbd_${device}_iops_read`]
            : (vmMetrics[`vbd_${device}_iops_total`] > 0
              ? vmMetrics[`vbd_${device}_iops_total`]
              : 1);
          readLatencyWeighted += vmMetrics[metricName] * weight;
          readLatencyWeight += weight;
        }
        if (metricName.startsWith('vbd_') && metricName.endsWith('_write_latency')) {
          const device = extractVbdDevice(metricName, 'write_latency');
          // Prefer write IOPS as weight. If Xen does not expose split iops_* for
          // this row/device, use total IOPS; as last resort use equal weight.
          const weight = vmMetrics[`vbd_${device}_iops_write`] > 0
            ? vmMetrics[`vbd_${device}_iops_write`]
            : (vmMetrics[`vbd_${device}_iops_total`] > 0
              ? vmMetrics[`vbd_${device}_iops_total`]
              : 1);
          writeLatencyWeighted += vmMetrics[metricName] * weight;
          writeLatencyWeight += weight;
        }
      }

      if (iowaitWeight > 0) vmMetrics['vbd_iowait'] = iowaitWeighted / iowaitWeight;
      // XAPI returns latency in microseconds, convert to milliseconds for display
      if (readLatencyWeight > 0) vmMetrics['vbd_read_latency'] = (readLatencyWeighted / readLatencyWeight) / 1000;
      if (writeLatencyWeight > 0) vmMetrics['vbd_write_latency'] = (writeLatencyWeighted / writeLatencyWeight) / 1000;
    }

    return result;
  }

  /* async getHealthStatus(): Promise<{ data: Record<string, any>; status: any; }> {
    const STATUS = {
      OK: 'ok',
      WARNING: 'warning',
      CRITICAL: 'error',
      UNKNOWN: 'unknown'
    };

    let overallStatus = STATUS.OK;
    const healthStatusOutput: Record<string, any> = {};
    const errors: string[] = [];

    // Check hosts health status
    const hostsArray = Object.values(this.hosts) as any[];
    let hostHealthSummary = { total: 0, enabled: 0, disabled: 0, critical: 0 };

    for (const host of hostsArray) {
      hostHealthSummary.total++;

      if (host.enabled) {
        hostHealthSummary.enabled++;
      } else {
        hostHealthSummary.disabled++;
        hostHealthSummary.critical++;
        overallStatus = STATUS.CRITICAL;
        errors.push(`Host ${host.name_label} is disabled`);
      }

      // Check for restricted health checks
      if (host.other_config?.restrict_health_check) {
        errors.push(`Health checks restricted for ${host.name_label}`);
        overallStatus = STATUS.WARNING;
      }
    }

    // Check VMs health status
    const vmsArray = Object.values(this.vms) as any[];
    let vmHealthSummary = { total: 0, running: 0, halted: 0, paused: 0 };

    for (const vm of vmsArray) {
      // Skip templates
      if (vm.is_a_template) continue;

      vmHealthSummary.total++;

      if (vm.power_state === 'Running') {
        vmHealthSummary.running++;
      } else if (vm.power_state === 'Halted') {
        vmHealthSummary.halted++;
      } else if (vm.power_state === 'Paused') {
        vmHealthSummary.paused++;
        overallStatus = STATUS.WARNING;
        errors.push(`VM ${vm.name_label} is paused`);
      }
    }

    // Check Storage Repositories health status
    const srArray = Object.values(this.storageRepositories) as any[];
    let srHealthSummary = { total: 0, attached: 0, broken: 0 };

    for (const sr of srArray) {
      srHealthSummary.total++;

      if (sr.attached) {
        srHealthSummary.attached++;
      } else {
        srHealthSummary.broken++;
        overallStatus = STATUS.CRITICAL;
        errors.push(`Storage Repository ${sr.name_label} is not attached`);
      }
    }

    healthStatusOutput['hosts'] = hostHealthSummary;
    healthStatusOutput['vms'] = vmHealthSummary;
    healthStatusOutput['storage_repositories'] = srHealthSummary;

    const statusMessage = errors.length > 0
      ? errors.join('; ')
      : 'All systems operational';

    return {
      data: {
        [this.hostcfg_id]: {
          health_status_data: {
            overview: healthStatusOutput
          }
        }
      },
      status: {
        label: '',
        item_id: this.hostcfg_id,
        status: overallStatus,
        data: { message: statusMessage }
      }
    };
  } */

  transformHostData(data: Map<string, string>, timestamp: number,): HostMetricsDB {
    const result: HostMetricsDB = {
      xenserver: {
        host: {},
        vm: {}
      },
    };

    const hostsByUuid = new Map<string, Map<string, string>>();

    for (const [key, value] of data) {
      // format: AVERAGE:host:UUID:metric
      const parts = key.split(":");
      if (parts.length < 4 || parts[1] !== "host") continue;

      const hostUuid = parts[2];
      const metric = parts[3];

      if (!hostsByUuid.has(hostUuid)) {
        hostsByUuid.set(hostUuid, new Map());
      }

      hostsByUuid.get(hostUuid)!.set(metric, value);
    }

    for (const [hostUuid, hostMetrics] of hostsByUuid) {
      // count CPUs
      const cpuIndices = new Set<number>();
      for (const [metric] of hostMetrics) {
        // use only cpu0, cpu1, ...  (skip -C0, -C1)
        const match = metric.match(/^cpu(\d+)$/);
        if (match) {
          cpuIndices.add(parseInt(match[1]));
        }
      }

      const cpuCores = cpuIndices.size;

      // calculate CPU utilization
      let cpuUtilizationSum = 0;
      for (const idx of cpuIndices) {
        const cpuKey = `cpu${idx}`;
        const val = hostMetrics.get(cpuKey);
        if (val) {
          cpuUtilizationSum += parseFloat(val);
        }
      }

      const cpuUtilizationCores = cpuUtilizationSum;
      const cpuUtilizationPercent = cpuCores > 0 ? (cpuUtilizationSum / cpuCores) * 100 : 0;

      // memory
      const memoryFreeStr = hostMetrics.get("memory_free_kib");
      const memoryTotalStr = hostMetrics.get("memory_total_kib");

      const memoryFree = memoryFreeStr ? parseFloat(memoryFreeStr) : 0;
      const memoryTotal = memoryTotalStr ? parseFloat(memoryTotalStr) : 0;
      const memoryUsed = memoryTotal - memoryFree;

      // metrics object
      const metrics: HostMetrics = {
        cpu_cores: cpuCores,
        cpu_utilization_cores: parseFloat(cpuUtilizationCores.toFixed(4)),
        cpu_utilization_percent: parseFloat(cpuUtilizationPercent.toFixed(2)),
        memory_used: memoryUsed,
        memory_free: memoryFree,
        memory_total: memoryTotal,
      };

      // add to result
      if (!result.xenserver.host[hostUuid]) {
        result.xenserver.host[hostUuid] = {};
      }
      result.xenserver.host[hostUuid][timestamp] = metrics;
    }

    return result;
  }

  perfXmlToJson(xmlData) {
    const parser = new XMLParser({ ignoreAttributes: false, parseAttributeValue: true });
    const json = parser.parse(xmlData);
    //console.log('array legend: ', json.xport.meta.legend.entry)
    return json;
  }

  parseHostsIds(legend) {
    return [...new Set(
      legend
        .filter(s => s.includes(':host:'))
        .map(s => s.split(':')[2])
    )];
  }

  sumUniqueCpus(legend, valuesByLegend, { type, id }) {
    const seen = new Set();
    return legend.reduce((sum, l, idx) => {
      if (!l.includes(`:${type}:${id}:cpu`)) return sum;
      const m = l.match(/:cpu(\d+)$/);
      if (!m || seen.has(m[1])) return sum;
      seen.add(m[1]);
      return sum + Number(valuesByLegend[idx] ?? 0);
    }, 0);
  }
}

interface HostSummary {
  name_label: string;
  xen?: string;
  cpu_count?: number;
  socket_count?: number;
  modelname?: string;
  address?: string;
}

type HostsByUuid = Record<string, HostSummary>;

interface PoolRecord {
  uuid: string;
  name_label: string;
}

interface HostMetrics {
  cpu_cores: number;
  cpu_utilization_cores: number;
  cpu_utilization_percent: number;
  memory_used: number;
  memory_free: number;
  memory_total: number;
}

interface HostMetricsDB {
  xenserver: {
    host: {
      [hostUuid: string]: {
        [timestamp: number]: HostMetrics;
      };
    };
    vm: {
      [vmUuid: string]: {
        [timestamp: number]: HostMetrics;
      };
    };
  };
}