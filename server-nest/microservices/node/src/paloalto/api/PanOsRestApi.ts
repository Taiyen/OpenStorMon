import { RequestMethod } from "@xormon/request/request.builder";
import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { limitConcurrency, type ConcurrencyLimit } from "../helpers/ConcurrencyLimiter";
import { DEBUG_BODIES, DEBUG_REQUESTS, describeRequest, elapsed, formatBytes, formatDuration } from "../helpers/DebugLog";
import {
  PALO_ALTO_API_CONCURRENCY,
  PALO_ALTO_API_RETRY_DELAY_MS,
  PALO_ALTO_API_TRANSIENT_RETRIES,
  PALO_ALTO_REST_MAX_ENTRIES,
  PALO_ALTO_REST_PAGE_SIZE,
} from "../PaloAltoConstants";
import { PanOsAuthenticationError, panOsAuthenticationHeaders } from "./PanOsAuthentication";
import type {
  PanOsConfigurationInventory,
  PanOsCompatibilityErrorCategory,
  PanOsCompatibilityState,
  PanOsIkeGatewayConfig,
  PanOsInterfaceConfig,
  PanOsInterfaceKind,
  PanOsIpsecTunnelConfig,
  PanOsMonitorProfileConfig,
  PanOsVirtualRouterConfig,
  PanOsVsysConfig,
  PanOsZoneConfig,
  TaskInfo,
} from "../Types";

type JsonRecord = Record<string, unknown>;

export class PanOsRestApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly apiCode?: string,
    readonly category: PanOsCompatibilityErrorCategory = "unknown"
  ) {
    super(message);
    this.name = "PanOsRestApiError";
  }
}

export class PanOsRestApi {
  private readonly baseUrl: string;
  private readonly compatibility: PanOsCompatibilityState;
  private readonly operationTails = new Map<string, Promise<void>>();

  constructor(
    private readonly taskInfo: TaskInfo,
    private readonly serviceClient: ServiceClient,
    private readonly logger: ServiceLogger,
    compatibility?: PanOsCompatibilityState,
    private readonly apiLimit: ConcurrencyLimit = limitConcurrency(PALO_ALTO_API_CONCURRENCY)
  ) {
    const port = taskInfo.data.port || 443;
    this.baseUrl = `https://${taskInfo.data.host}:${port}`;
    this.compatibility = compatibility || { restResources: {}, xmlOperations: {} };
  }

  getCompatibilityState(): PanOsCompatibilityState {
    return this.compatibility;
  }

  /** Debug probe: reads one resource (all pages) for the log only; returns the number of entries. */
  async probe(swVersion: string, resource: string, parameters: Record<string, string> = {}): Promise<number> {
    const version = this.compatibility.restVersion || this.restVersions(swVersion)[0];
    return (await this.entries(version, resource, parameters)).length;
  }

  async getInventory(swVersion: string): Promise<PanOsConfigurationInventory> {
    const restVersions = this.restVersions(swVersion);
    const issues: PanOsConfigurationInventory["issues"] = [];
    const supportedThisRun = new Set<string>();
    const vsysEntries = await this.safeEntries(
      "vsys",
      restVersions,
      ["Device/VirtualSystems"],
      {},
      "virtual systems",
      issues,
      supportedThisRun
    );
    const vsys = this.normalizeVsys(vsysEntries);
    const scopes = vsys.length ? vsys.map(item => item.name) : ["vsys1"];
    // Keep one REST version for the complete inventory snapshot.
    const inventoryVersions = [this.compatibility.restVersion || restVersions[0]];
    const deviceQuery = {};
    const [physical, aggregates, vlans, tunnels, routers, ipsec, ike, monitors, zonesByScope] = await Promise.all([
      this.safeEntries("ethernetInterfaces", inventoryVersions, ["Network/EthernetInterfaces"], deviceQuery, "ethernet interfaces", issues, supportedThisRun),
      this.safeEntries("aggregateInterfaces", inventoryVersions, ["Network/AggregateEthernetInterfaces"], deviceQuery, "aggregate interfaces", issues, supportedThisRun),
      this.safeEntries("vlanInterfaces", inventoryVersions, ["Network/VLANInterfaces"], deviceQuery, "VLAN interfaces", issues, supportedThisRun),
      // Keep the misspelled resource as a fallback.
      this.safeEntries("tunnelInterfaces", inventoryVersions, ["Network/TunnelInterfaces", "Network/TunnelIntefaces"], deviceQuery, "tunnel interfaces", issues, supportedThisRun),
      this.safeEntries("virtualRouters", inventoryVersions, ["Network/VirtualRouters"], deviceQuery, "virtual routers", issues, supportedThisRun),
      this.safeEntries("ipsecTunnels", inventoryVersions, ["Network/IPSecTunnels"], deviceQuery, "IPsec tunnels", issues, supportedThisRun),
      this.safeEntries("ikeGateways", inventoryVersions, ["Network/IKEGatewayNetworkProfiles"], deviceQuery, "IKE gateways", issues, supportedThisRun),
      this.safeEntries("monitorProfiles", inventoryVersions, ["Network/MonitorNetworkProfiles"], deviceQuery, "monitor profiles", issues, supportedThisRun),
      Promise.all(scopes.map(async scope => ({
        scope,
        entries: await this.safeEntries(
          "zones",
          inventoryVersions,
          ["Network/Zones"],
          { location: "vsys", vsys: scope },
          `zones in ${scope}`,
          issues,
          supportedThisRun
        ),
      }))),
    ]);
    const fallbackScope = scopes.length === 1 ? scopes[0] : "shared";
    const interfaces = [
      ...this.normalizeInterfaces(physical, fallbackScope, "physical"),
      ...this.normalizeInterfaces(vlans, fallbackScope, "vlan"),
      // A nested AE unit is authoritative over a duplicate VLANInterfaces row.
      ...this.normalizeInterfaces(aggregates, fallbackScope, "aggregate"),
      ...this.normalizeInterfaces(tunnels, fallbackScope, "tunnel"),
    ];

    const inventory: PanOsConfigurationInventory = {
      restVersion: this.compatibility.restVersion || restVersions[0],
      collectedAt: Math.floor(Date.now() / 1000),
      vsys,
      interfaces: this.unique(
        interfaces,
        item => `${item.vsys}:${item.name}`
      ),
      zones: this.unique(
        zonesByScope.flatMap(item => this.normalizeZones(item.entries, item.scope)),
        item => `${item.vsys}:${item.name}`
      ),
      virtualRouters: this.unique(
        this.normalizeVirtualRouters(routers, fallbackScope),
        item => `${item.vsys}:${item.name}`
      ),
      ipsecTunnels: this.unique(
        this.normalizeIpsecTunnels(ipsec, fallbackScope),
        item => `${item.vsys}:${item.name}`
      ),
      ikeGateways: this.unique(
        this.normalizeIkeGateways(ike, fallbackScope),
        item => `${item.vsys}:${item.name}`
      ),
      monitorProfiles: this.unique(
        this.normalizeMonitorProfiles(monitors),
        item => item.name
      ),
      issues,
    };
    const objectCount =
      inventory.vsys.length +
      inventory.interfaces.length +
      inventory.zones.length +
      inventory.virtualRouters.length +
      inventory.ipsecTunnels.length;
    if (!objectCount) throw new PanOsRestApiError(`PAN-OS REST returned no inventory objects`);
    return inventory;
  }

  private async safeEntries(
    operationId: string,
    versions: string[],
    resources: string[],
    query: Record<string, string>,
    label: string,
    issues: NonNullable<PanOsConfigurationInventory["issues"]>,
    supportedThisRun: Set<string>
  ): Promise<JsonRecord[]> {
    return this.withOperationLock(operationId, async () => {
      const cached = this.compatibility.restResources[operationId];
      const orderedResources = this.preferred(cached?.variant, resources);
      const orderedVersions = this.preferred(cached?.apiVersion || this.compatibility.restVersion, versions);
      let lastError = new PanOsRestApiError("unknown error");
      outer: for (const version of orderedVersions) {
        for (const resource of orderedResources) {
          try {
            const entries = await this.entries(version, resource, query);
            this.compatibility.restVersion = version;
            this.compatibility.restResources[operationId] = {
              status: "supported", variant: resource, apiVersion: version, checkedAt: this.now(),
            };
            supportedThisRun.add(operationId);
            return entries;
          } catch (error) {
            lastError = error instanceof PanOsRestApiError
              ? error
              : new PanOsRestApiError(error instanceof Error ? error.message : String(error));
            if (lastError.category !== "unsupported") break outer;
          }
        }
      }
      const status = lastError.category === "unsupported"
        ? "unsupported"
        : ["authentication", "permissions"].includes(lastError.category) ? "denied" : "unknown";
      // Endpoint support is device-wide, not scoped to one VSYS.
      if (!supportedThisRun.has(operationId)) {
        this.compatibility.restResources[operationId] = {
          status, checkedAt: this.now(), errorCategory: lastError.category, message: lastError.message,
        };
      }
      this.logger.debug(`Optional PAN-OS REST resource ${label} unavailable: ${lastError.message}`, 1);
      issues.push({
        resource: resources[0], scope: query.vsys || (query.location === "device" ? "device" : undefined),
        message: `${label}: ${lastError.message}`,
        category: lastError.category, httpStatus: lastError.httpStatus, apiCode: lastError.apiCode,
      });
      return [];
    });
  }

  private async entries(version: string, resource: string, parameters: Record<string, string>): Promise<JsonRecord[]> {
    let authenticationHeaders: Record<string, string>;
    try {
      authenticationHeaders = panOsAuthenticationHeaders(this.taskInfo.data);
    } catch (error) {
      if (error instanceof PanOsAuthenticationError) {
        throw new PanOsRestApiError(error.message, 401, undefined, "authentication");
      }
      throw error;
    }
    const firstPage = await this.entriesPage(version, resource, parameters, authenticationHeaders);
    const entries = [...firstPage.entries];
    const totalCount = firstPage.totalCount;
    if (entries.length > PALO_ALTO_REST_MAX_ENTRIES || (totalCount ?? 0) > PALO_ALTO_REST_MAX_ENTRIES) {
      throw new PanOsRestApiError(
        `PAN-OS REST resource ${resource} exceeds the safety limit of ${PALO_ALTO_REST_MAX_ENTRIES} objects`,
        undefined,
        undefined,
        "malformed"
      );
    }

    // Some PAN-OS versions reject pagination parameters for complete results.
    if (totalCount === undefined || entries.length >= totalCount) return entries;
    if (!entries.length) {
      throw new PanOsRestApiError(
        `PAN-OS REST resource ${resource} reports ${totalCount} objects but returned an empty first page`,
        undefined,
        undefined,
        "malformed"
      );
    }

    const pageSignatures = new Set([this.pageSignature(firstPage.entries)]);
    while (entries.length < totalCount) {
      const remaining = totalCount - entries.length;
      const page = await this.entriesPage(version, resource, {
        ...parameters,
        offset: String(entries.length),
        limit: String(Math.min(PALO_ALTO_REST_PAGE_SIZE, remaining)),
      }, authenticationHeaders);
      if (!page.entries.length) {
        throw new PanOsRestApiError(
          `PAN-OS REST pagination for ${resource} stopped at ${entries.length} of ${totalCount} objects`,
          undefined,
          undefined,
          "malformed"
        );
      }
      const signature = this.pageSignature(page.entries);
      if (pageSignatures.has(signature)) {
        throw new PanOsRestApiError(
          `PAN-OS REST resource ${resource} repeated a page; offset pagination is not supported by this endpoint`,
          undefined,
          undefined,
          "unsupported"
        );
      }
      pageSignatures.add(signature);
      entries.push(...page.entries);
      if (entries.length > PALO_ALTO_REST_MAX_ENTRIES) {
        throw new PanOsRestApiError(
          `PAN-OS REST resource ${resource} exceeds the safety limit of ${PALO_ALTO_REST_MAX_ENTRIES} objects`,
          undefined,
          undefined,
          "malformed"
        );
      }
    }
    return entries.slice(0, totalCount);
  }

  private async entriesPage(
    version: string,
    resource: string,
    parameters: Record<string, string>,
    authenticationHeaders: Record<string, string>
  ): Promise<{ entries: JsonRecord[]; totalCount?: number }> {
    const query = new URLSearchParams(parameters);
    const queryString = query.toString();
    const apiVersion = version === "9.0" ? version : `v${version}`;
    const url = `${this.baseUrl}/restapi/${apiVersion}/${resource}${queryString ? `?${queryString}` : ""}`;
    const headers = { Accept: "application/json", ...authenticationHeaders };
    const request = describeRequest(RequestMethod.GET, url, headers);
    const started = Date.now();
    let response;
    let attempt = 0;
    for (; ; attempt++) {
      const attemptStarted = Date.now();
      response = await this.apiLimit(() => this.serviceClient.apiTest(url, RequestMethod.GET, headers));
      if (!this.isTransientStatus(response.statusCode) || attempt >= PALO_ALTO_API_TRANSIENT_RETRIES) break;
      this.logger.debug(`PAN-OS REST request ${request} -> attempt ${attempt + 1}: HTTP ${response.statusCode ?? "-"}`
        + `${response.error ? ` (${response.error})` : ""} after ${formatDuration(elapsed(attemptStarted))}, `
        + `retrying in ${PALO_ALTO_API_RETRY_DELAY_MS} ms`, DEBUG_REQUESTS);
      await this.retryDelay();
    }
    const body = String(response.message || "");
    const logResponse = (outcome: string): void => {
      this.logger.debug(
        `PAN-OS REST request ${request} -> ${outcome}, HTTP ${response.statusCode ?? "-"}`
        + `${response.error ? `, transport error: ${response.error}` : ""}, `
        + `${formatBytes(Buffer.byteLength(body))}, ${formatDuration(elapsed(started))}`
        + (attempt ? `, ${attempt + 1} attempts` : ""),
        DEBUG_REQUESTS
      );
      this.logger.debug(`PAN-OS REST ${resource} response: ${body}`, DEBUG_BODIES);
    };
    let envelope: JsonRecord;
    try {
      envelope = this.record(JSON.parse(body), "JSON response");
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const category = (response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300
        ? this.classify(response.statusCode)
        : "malformed";
      logResponse("malformed JSON");
      throw new PanOsRestApiError(`PAN-OS REST returned malformed JSON: ${detail}`, response.statusCode, undefined, category);
    }
    if ((response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300 || this.text(envelope["@status"]) !== "success") {
      const apiCode = this.text(envelope["@code"] ?? envelope.code);
      logResponse(`${this.text(envelope["@status"]) || "failed"}${apiCode ? ` (API code ${apiCode})` : ""}: ${this.text(envelope.message) || response.error || "request failed"}`);
      throw new PanOsRestApiError(
        `${this.text(envelope.message) || response.error || "PAN-OS REST request failed"} (HTTP ${response.statusCode || "unknown"})`,
        response.statusCode,
        apiCode,
        this.classify(response.statusCode, apiCode)
      );
    }
    const result = this.record(envelope.result, "result");
    const entries = this.records(result.entry);
    const totalCount = this.number(result["@total-count"] ?? result["total-count"] ?? result.totalCount);
    logResponse(`success, ${entries.length}${totalCount !== undefined ? `/${totalCount}` : ""} entries`);
    return { entries, totalCount };
  }

  private pageSignature(entries: JsonRecord[]): string {
    return entries.map(entry => this.text(entry["@name"] ?? entry.name) || JSON.stringify(entry)).join("\u0000");
  }

  private async withOperationLock<T>(operationId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.operationTails.get(operationId) || Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const tail = previous.catch(() => undefined).then(() => gate);
    this.operationTails.set(operationId, tail);
    await previous.catch(() => undefined);
    try {
      return await operation();
    } finally {
      release();
      if (this.operationTails.get(operationId) === tail) this.operationTails.delete(operationId);
    }
  }

  private isTransientStatus(statusCode?: number): boolean {
    return statusCode === 408 || statusCode === 429 || (statusCode || 0) >= 500;
  }

  private retryDelay(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, PALO_ALTO_API_RETRY_DELAY_MS));
  }

  private normalizeVsys(entries: JsonRecord[]): PanOsVsysConfig[] {
    return entries
      .map(entry => ({
        name: this.text(entry["@name"] || entry.name),
        displayName: this.text(entry["display-name"]),
        importedInterfaces: this.stringList(this.at(entry, "import", "network", "interface")),
      }))
      .filter(item => Boolean(item.name));
  }

  private normalizeInterfaces(entries: JsonRecord[], fallbackVsys: string, kind: PanOsInterfaceKind): PanOsInterfaceConfig[] {
    return entries.flatMap(entry => {
      const parent = this.normalizeInterface(entry, fallbackVsys, kind);
      if (!parent) return [];
      if (kind !== "physical" && kind !== "aggregate") return [parent];

      // Ethernet subinterfaces are nested units, unlike vlan.N interfaces.
      const units = [
        ...this.records(this.at(entry, "layer3", "units", "entry")),
        ...this.records(this.at(entry, "layer2", "units", "entry")),
      ];
      const subinterfaces = units
        .map(unit => this.normalizeInterface(unit, parent.vsys, "vlan", parent.name, kind))
        .filter((item): item is PanOsInterfaceConfig => Boolean(item));
      return [parent, ...subinterfaces];
    });
  }

  private normalizeInterface(
    entry: JsonRecord,
    fallbackVsys: string,
    kind: PanOsInterfaceKind,
    parentInterface = "",
    parentKind?: "physical" | "aggregate",
  ): PanOsInterfaceConfig | undefined {
    const name = this.text(entry["@name"] || entry.name).trim();
    if (!name || /^(?:ha\d(?:[-/].*)?|hsci|vlan|loopback(?:[.].*)?|tunnel)$/i.test(name)) return undefined;
    const layer3 = this.object(this.at(entry, "layer3"));
    const ipAddresses = this.namedList(layer3?.ip ?? entry.ip);
    const ipv6Addresses = this.namedList(
      this.at(layer3 || entry, "ipv6", "address")
      ?? this.at(layer3 || entry, "ipv6", "addresses")
    );
    const resolvedParent = parentInterface || this.text(entry["parent-interface"]);
    const isSubinterface = Boolean(resolvedParent);
    const interfaceType: NonNullable<PanOsInterfaceConfig["interfaceType"]> = isSubinterface
      ? "subinterface"
      : kind === "aggregate" ? "aggregate"
        : kind === "tunnel" ? "tunnel"
          : kind === "vlan" ? "vlan" : "physical";
    return {
      name,
      vsys: this.text(entry["@vsys"] || entry.vsys) || fallbackVsys,
      kind: kind as PanOsInterfaceConfig["kind"],
      interfaceType,
      parentKind: isSubinterface ? parentKind : undefined,
      ipAddresses,
      ipv6Addresses,
      mtu: this.number(layer3?.mtu ?? entry.mtu),
      comment: this.text(entry.comment),
      parentInterface: resolvedParent,
      aggregateGroup: this.text(entry["aggregate-group"] ?? layer3?.["aggregate-group"]) || undefined,
      subinterfaceId: isSubinterface ? name.slice(resolvedParent.length + 1) : undefined,
      vlanTag: this.number(entry.tag),
      ipv4Assignment: this.ipv4Assignment(layer3 || entry, ipAddresses),
      netflowProfile: this.text(entry["netflow-profile"] ?? layer3?.["netflow-profile"]),
      managementProfile: this.text(entry["interface-management-profile"] ?? layer3?.["interface-management-profile"]),
      configuredLinkState: this.text(entry["link-state"]),
      sdwanEnabled: this.boolean(this.at(entry, "sdwan-link-settings", "enable")),
    };
  }

  private ipv4Assignment(entry: JsonRecord, addresses: string[]): PanOsInterfaceConfig["ipv4Assignment"] {
    if (entry["dhcp-client"] !== undefined) return "dhcp";
    if (entry.pppoe !== undefined) return "pppoe";
    return addresses.length ? "static" : undefined;
  }

  private normalizeZones(entries: JsonRecord[], fallbackVsys: string): PanOsZoneConfig[] {
    return entries
      .map(entry => ({
        name: this.text(entry["@name"] || entry.name),
        vsys: this.text(entry["@vsys"] || entry.vsys) || fallbackVsys,
        interfaces: this.stringList(this.at(entry, "network", "layer3")),
      }))
      .filter(item => Boolean(item.name));
  }

  private normalizeVirtualRouters(entries: JsonRecord[], fallbackVsys: string): PanOsVirtualRouterConfig[] {
    return entries
      .map(entry => ({
        name: this.text(entry["@name"] || entry.name),
        vsys: this.text(entry["@vsys"] || entry.vsys) || fallbackVsys,
        interfaces: this.stringList(entry.interface),
      }))
      .filter(item => Boolean(item.name));
  }

  private normalizeIpsecTunnels(entries: JsonRecord[], fallbackVsys: string): PanOsIpsecTunnelConfig[] {
    return entries
      .map(entry => ({
        name: this.text(entry["@name"] || entry.name),
        vsys: this.text(entry["@vsys"] || entry.vsys) || fallbackVsys,
        tunnelInterface: this.text(entry["tunnel-interface"]),
        ikeGateways: this.namedList(this.at(entry, "auto-key", "ike-gateway")),
        disabled: this.boolean(entry.disabled),
        monitorEnabled: this.boolean(this.at(entry, "tunnel-monitor", "enable")),
      }))
      .filter(item => Boolean(item.name));
  }

  private normalizeIkeGateways(entries: JsonRecord[], fallbackVsys: string): PanOsIkeGatewayConfig[] {
    return entries
      .map(entry => ({
        name: this.text(entry["@name"] || entry.name),
        vsys: this.text(entry["@vsys"] || entry.vsys) || fallbackVsys,
        protocolVersion: this.text(this.at(entry, "protocol", "version")),
        localInterface: this.text(this.at(entry, "local-address", "interface")),
      }))
      .filter(item => Boolean(item.name));
  }

  private normalizeMonitorProfiles(entries: JsonRecord[]): PanOsMonitorProfileConfig[] {
    return entries
      .map(entry => ({
        name: this.text(entry["@name"] || entry.name),
        interval: this.number(entry.interval),
        threshold: this.number(entry.threshold),
        action: this.text(entry.action),
      }))
      .filter(item => Boolean(item.name));
  }

  private restVersions(swVersion: string): string[] {
    const match = String(swVersion || "").match(/^(\d+)\.(\d+)/);
    if (!match) throw new PanOsRestApiError(`Cannot derive REST API version from PAN-OS ${swVersion || "unknown"}`);
    const detected = `${match[1]}.${match[2]}`;
    // The "11.1 & Later" API still uses v11.0 in REST paths.
    const documented = Number(match[1]) >= 11 ? "11.0" : detected;
    const known = ["11.0", "10.2", "10.1", "10.0", "9.1", "9.0"];
    const detectedTuple = [Number(match[1]), Number(match[2])];
    const atMostDetected = (version: string) => {
      const [major, minor] = version.split(".").map(Number);
      return major < detectedTuple[0] || (major === detectedTuple[0] && minor <= detectedTuple[1]);
    };
    return this.preferred(this.compatibility.restVersion, [
      documented,
      detected,
      ...known.filter(atMostDetected),
    ]);
  }

  private preferred(value: string | undefined, candidates: readonly string[]): string[] {
    return [...new Set(value && candidates.includes(value) ? [value, ...candidates] : candidates)];
  }

  private classify(httpStatus?: number, apiCode?: string): PanOsCompatibilityErrorCategory {
    if (httpStatus === 401) return "authentication";
    if (httpStatus === 403) return "permissions";
    if (httpStatus === 400 || httpStatus === 404 || httpStatus === 501 || ["3", "5", "7", "12", "17"].includes(apiCode || "")) return "unsupported";
    if (httpStatus === 408 || httpStatus === 429 || (httpStatus || 0) >= 500) return "transient";
    return "unknown";
  }

  private now(): number {
    return Math.floor(Date.now() / 1000);
  }

  private record(value: unknown, label: string): JsonRecord {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new PanOsRestApiError(`PAN-OS REST response is missing ${label}`);
    return value as JsonRecord;
  }

  private records(value: unknown): JsonRecord[] {
    if (Array.isArray(value)) return value.filter(item => item && typeof item === "object") as JsonRecord[];
    if (value && typeof value === "object") return [value as JsonRecord];
    return [];
  }

  private at(record: JsonRecord, ...path: string[]): unknown {
    let value: unknown = record;
    for (const key of path) {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      value = (value as JsonRecord)[key];
    }
    return value;
  }

  private object(value: unknown): JsonRecord | undefined {
    return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : undefined;
  }

  private stringList(value: unknown): string[] {
    if (Array.isArray(value)) return value.flatMap(item => this.stringList(item)).filter(Boolean);
    if (value && typeof value === "object") {
      const record = value as JsonRecord;
      if (record.member !== undefined) return this.stringList(record.member);
      if (record["@name"] !== undefined) return [this.text(record["@name"])].filter(Boolean);
    }
    return this.text(value) ? [this.text(value)] : [];
  }

  private namedList(value: unknown): string[] {
    const container = this.object(value);
    if (container?.entry !== undefined) return this.namedList(container.entry);
    if (container?.member !== undefined) return this.stringList(container.member);
    return this.records(value)
      .map(item => this.text(item["@name"] || item.name))
      .filter(Boolean);
  }

  private boolean(value: unknown): boolean | undefined {
    if (typeof value === "boolean") return value;
    const normalized = this.text(value).trim().toLowerCase();
    if (["yes", "true", "on", "enabled", "1"].includes(normalized)) return true;
    if (["no", "false", "off", "disabled", "0"].includes(normalized)) return false;
    return undefined;
  }

  private text(value: unknown): string {
    if (value === undefined || value === null) return "";
    return String(value);
  }

  private number(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private unique<T>(items: T[], key: (item: T) => string): T[] {
    return [...new Map(items.map(item => [key(item), item])).values()];
  }
}
