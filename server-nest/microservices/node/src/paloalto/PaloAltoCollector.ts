import type { ServiceLogger } from "../ts-modules/ServiceLogger";
import { PanOsCommands } from "./api/PanOsCommands";
import { PALO_ALTO_MAX_POLICY_OBJECTS } from "./PaloAltoConstants";
import { DEBUG_REQUESTS, elapsed, formatDuration } from "./helpers/DebugLog";
import type { PanOsRestApi } from "./api/PanOsRestApi";
import type { PanOsXmlApi } from "./api/PanOsXmlApi";
import type {
  PanOsCollectionDomain,
  PanOsCollectionIssue,
  PanOsConfigurationInventory,
  PanOsFetchedData,
  PanOsHaPerformance,
  PanOsRuntimeCache,
  PanOsSystemInfo,
  PanOsVpnTunnel,
} from "./Types";

export type DomainOutcome = "fetched" | "cached" | "failed" | "disabled";

const REST_CACHE_SECONDS = 60 * 60;
const REST_FAILURE_RETRY_SECONDS = 5 * 60;
const DOMAIN_CACHE_SECONDS: Partial<Record<PanOsCollectionDomain, number>> = {
  licenses: 6 * 60 * 60,
  certificates: 6 * 60 * 60,
  hardware: 20 * 60,
  routing: 20 * 60,
  bgpPeers: 5 * 60,
  ospfPeers: 5 * 60,
  trafficHealth: 60,
  nat: 5 * 60,
  logging: 5 * 60,
  haLinks: 5 * 60,
  haReadiness: 60,
  haTransitions: 5 * 60,
  haFlaps: 5 * 60,
  haControlLink: 5 * 60,
  globalProtect: 5 * 60,
  // Policy counters must be observed every poll to calculate valid rates.
  policyStatistics: 0,
};

export class PaloAltoCollector {
  constructor(
    private readonly api: PanOsXmlApi,
    private readonly restApi: PanOsRestApi,
    private readonly logger: ServiceLogger,
    disabledDomains = "",
    debug?: string
  ) {
    this.disabledDomains = new Set(String(disabledDomains || "").split(",").map(value => value.trim()).filter(Boolean));
    // While debugging, every domain is read from the device in every run.
    this.bypassCache = Number(debug) >= DEBUG_REQUESTS;
  }

  private readonly disabledDomains: Set<string>;
  private readonly bypassCache: boolean;

  /** One-line result of the last collect(): domains fetched / cached / failed, for the run log. */
  summary = "";
  /** Result of every domain in the last collect() (connection test reports them one by one). */
  outcomes = new Map<string, DomainOutcome>();

  async collect(
    systemInfo: PanOsSystemInfo,
    cachedInventory?: PanOsConfigurationInventory,
    cachedRuntime?: PanOsRuntimeCache
  ): Promise<PanOsFetchedData> {
    const issues: PanOsCollectionIssue[] = [];
    const now = Math.floor(Date.now() / 1000);
    const runtimeCollectedAt = { ...(cachedRuntime?.collectedAt || {}) };
    const collectStarted = Date.now();
    if (this.bypassCache) {
      this.logger.debug("Debug mode: caches are bypassed, every domain and the REST inventory are read from the device", DEBUG_REQUESTS);
    }
    const outcomes = new Map<string, DomainOutcome>();
    this.outcomes = outcomes;
    const track = (domain: string, outcome: DomainOutcome, detail: string): void => {
      outcomes.set(domain, outcome);
      this.logger.debug(`PAN-OS ${domain}: ${detail}`, DEBUG_REQUESTS);
    };
    const safe = async <T>(domain: PanOsCollectionDomain, label: string, operation: () => Promise<T>, fallback: T): Promise<T> => {
      const started = Date.now();
      try {
        const value = await operation();
        track(domain, "fetched", `fetched in ${formatDuration(elapsed(started))}`);
        return value;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Optional PAN-OS collector ${label} failed: ${message}`);
        track(domain, "failed", `failed after ${formatDuration(elapsed(started))}`);
        issues.push({ domain, message });
        return fallback;
      }
    };

    const cadenced = async <T>(
      domain: PanOsCollectionDomain,
      label: string,
      operation: () => Promise<T>,
      cached: T | undefined,
      fallback: T
    ): Promise<T> => {
      if (this.disabledDomains.has(domain)
        || (["bgpPeers", "ospfPeers"].includes(domain) && this.disabledDomains.has("routingPeers"))) {
        track(domain, "disabled", "disabled in configuration");
        return fallback;
      }
      const interval = DOMAIN_CACHE_SECONDS[domain] || 0;
      // Migration fallback for state saved before BGP and OSPF were separated.
      const collectedAt = runtimeCollectedAt[domain]
        ?? (["bgpPeers", "ospfPeers"].includes(domain) ? runtimeCollectedAt.routingPeers : undefined);
      if (!this.bypassCache && cached !== undefined && collectedAt !== undefined && now - collectedAt < interval) {
        track(domain, "cached", `cached (age ${now - collectedAt} s, refreshed every ${interval} s)`);
        return cached;
      }
      const started = Date.now();
      try {
        const value = await operation();
        runtimeCollectedAt[domain] = now;
        track(domain, "fetched", `fetched in ${formatDuration(elapsed(started))}`);
        return value;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Optional PAN-OS collector ${label} failed: ${message}`);
        track(domain, "failed", `failed after ${formatDuration(elapsed(started))}${cached !== undefined ? ", using the previous value" : ""}`);
        issues.push({ domain, message });
        return cached ?? fallback;
      }
    };

    const collectInventory = async (): Promise<PanOsConfigurationInventory | undefined> => {
      let inventory = cachedInventory;
      const previousAttemptFailed = Boolean(inventory?.issues?.length);
      const inventoryAgeFrom = previousAttemptFailed
        ? inventory?.refreshAttemptedAt ?? inventory?.collectedAt
        : inventory?.collectedAt;
      const inventoryTtl = previousAttemptFailed ? REST_FAILURE_RETRY_SECONDS : REST_CACHE_SECONDS;
      if (this.bypassCache || !inventory || inventoryAgeFrom === undefined || now - inventoryAgeFrom >= inventoryTtl) {
        const started = Date.now();
        try {
          const receivedInventory = await this.restApi.getInventory(systemInfo.swVersion);
          track("inventory", "fetched", `REST inventory fetched in ${formatDuration(elapsed(started))}`);
          const refreshedInventory = { ...receivedInventory, refreshAttemptedAt: now };
          inventory = cachedInventory
            ? this.mergeInventory(cachedInventory, refreshedInventory)
            : refreshedInventory;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.error(`Optional PAN-OS collector REST configuration inventory failed: ${message}`);
          track("inventory", "failed", `REST inventory failed after ${formatDuration(elapsed(started))}`);
          issues.push({ domain: "inventory", message });
          if (cachedInventory) {
            inventory = {
              ...cachedInventory,
              refreshAttemptedAt: now,
              issues: [{ resource: "inventory", message }],
            };
          }
        }
      } else {
        track("inventory", "cached", `REST inventory cached (age ${now - inventoryAgeFrom} s, refreshed every ${inventoryTtl} s)`);
      }
      if (inventory?.issues?.length && !issues.some(issue => issue.domain === "inventory")) {
        issues.push({
          domain: "inventory",
          message: inventory.issues.map(issue => `${issue.resource}: ${issue.message}`).join("; "),
        });
      }
      return inventory;
    };

    // VSYS discovery is required by the remaining REST resources.
    const inventoryPromise = collectInventory();
    const policyStatisticsPromise = cadenced(
      "policyStatistics",
      "policy statistics",
      async () => {
        if (!this.api.getPolicyStatistics) return [];
        const inventory = await inventoryPromise;
        const scopes = [...new Set(inventory?.vsys.map(item => item.name).filter(Boolean) || [])];
        if (!scopes.length) scopes.push("vsys1");
        const perScope = await Promise.all(scopes.map(scope =>
          this.api.getPolicyStatistics(PanOsCommands.policyStatistics(scope), scope)
        ));
        return perScope.flat();
      },
      cachedRuntime?.policyStatistics,
      []
    );

    const [
      management, dataplanes, sessions,
      interfaces, interfaceCounters, ha,
      ike, ipsec, tunnels, vpnFlows,
      licenses, certificates, hardware,
      routing, natPools, logging,
      bgpPeers, ospfPeers, trafficHealth,
      haLinks, haReadiness, globalProtect, collectedPolicyStatistics,
      haTransitions, haFlaps, haControlLink,
      inventory,
    ] = await Promise.all([
      safe("management", "management resources", () => this.api.getManagementResources(PanOsCommands.managementResources), undefined),
      safe("dataplane", "dataplane resources", () => this.api.getDataplaneResources(PanOsCommands.dataplaneResources), []),
      safe("sessions", "sessions", () => this.api.getSessionInfo(PanOsCommands.sessionInfo), undefined),
      safe("interfaces", "interface inventory", () => this.api.getInterfaces(PanOsCommands.interfaceInventory), cachedRuntime?.interfaces || []),
      safe("interfaceCounters", "interface counters", () => this.api.getInterfaceCounters(PanOsCommands.interfaceCounters), []),
      safe("ha", "HA state", () => this.api.getHaState(PanOsCommands.haState), cachedRuntime?.ha),
      safe("vpnIke", "IKE VPN state", () => this.api.getVpnTunnels(PanOsCommands.vpnIkeSummary, "ike"), []),
      safe("vpnIpsec", "IPsec VPN state", () => this.api.getVpnTunnels(PanOsCommands.vpnIpsecSummary, "ipsec"), []),
      safe("vpnTunnels", "VPN tunnel state", () => this.api.getVpnTunnels(PanOsCommands.vpnTunnels, "tunnel"), []),
      safe("vpnFlow", "VPN flow state", () => this.api.getVpnFlows?.(PanOsCommands.vpnFlow) ?? Promise.resolve([]), []),
      cadenced("licenses", "licenses", () => this.api.getLicenses(PanOsCommands.licenses), cachedRuntime?.licenses, []),
      cadenced("certificates", "certificates", () => this.api.getCertificates(PanOsCommands.certificates), cachedRuntime?.certificates, []),
      cadenced("hardware", "hardware sensors", () => this.api.getHardware(PanOsCommands.hardware), cachedRuntime?.hardware, []),
      cadenced("routing", "routing summary", () => this.api.getRoutingSummary(this.advancedRoutingEnabled(systemInfo.advancedRouting) ? PanOsCommands.advancedRouting : PanOsCommands.routing), cachedRuntime?.routing, undefined),
      cadenced("nat", "NAT pools", () => this.api.getNatPools(PanOsCommands.natPools), cachedRuntime?.natPools, []),
      cadenced("logging", "logging status", () => this.api.getLoggingStatus(PanOsCommands.logging), cachedRuntime?.logging, undefined),
      cadenced("bgpPeers", "BGP peers", () => this.api.getRoutingPeers?.(PanOsCommands.routingBgpPeers, "bgp") ?? Promise.resolve([]), cachedRuntime?.routingPeers?.filter(peer => peer.protocol === "bgp"), []),
      cadenced("ospfPeers", "OSPF neighbors", () => this.api.getRoutingPeers?.(PanOsCommands.routingOspfNeighbors, "ospf") ?? Promise.resolve([]), cachedRuntime?.routingPeers?.filter(peer => peer.protocol === "ospf"), []),
      cadenced("trafficHealth", "traffic health counters", () => this.api.getTrafficHealth?.(PanOsCommands.trafficHealth) ?? Promise.resolve(undefined), cachedRuntime?.trafficHealth, undefined),
      cadenced("haLinks", "HA links", () => this.api.getHaLinks(PanOsCommands.haLinks), cachedRuntime?.haLinks, []),
      cadenced("haReadiness", "HA readiness", () => this.api.getHaReadiness?.(PanOsCommands.haReadiness) ?? Promise.resolve(undefined), cachedRuntime?.haReadiness, undefined),
      cadenced("globalProtect", "GlobalProtect", () => this.api.getGlobalProtect(PanOsCommands.globalProtect), cachedRuntime?.globalProtect, []),
      policyStatisticsPromise,
      cadenced("haTransitions", "HA transitions", () => this.api.getHaTransitions?.(PanOsCommands.haTransitions) ?? Promise.resolve({}), cachedRuntime?.haTransitions ?? this.haSection(cachedRuntime?.haPerformance, ["transitions"]), undefined),
      cadenced("haFlaps", "HA flap statistics", () => this.api.getHaFlaps?.(PanOsCommands.haFlaps) ?? Promise.resolve({}), cachedRuntime?.haFlaps ?? this.haSection(cachedRuntime?.haPerformance, ["flaps"]), undefined),
      cadenced("haControlLink", "HA control-link statistics", () => this.api.getHaControlLinkStatistics?.(PanOsCommands.haControlLink) ?? Promise.resolve({}), cachedRuntime?.haControlLink ?? this.haSection(cachedRuntime?.haPerformance, ["controlPacketsReceived", "controlPacketsSent", "controlPacketsDropped", "controlErrors"]), undefined),
      inventoryPromise,
    ]);

    this.summary = this.collectSummary(outcomes, elapsed(collectStarted));
    const routingPeers = [...bgpPeers, ...ospfPeers];
    const policyStatistics = collectedPolicyStatistics.slice(0, PALO_ALTO_MAX_POLICY_OBJECTS);
    if (collectedPolicyStatistics.length > PALO_ALTO_MAX_POLICY_OBJECTS) {
      issues.push({
        domain: "policyLimit",
        message: `PAN-OS returned ${collectedPolicyStatistics.length} policies; XorMon retained the first ${PALO_ALTO_MAX_POLICY_OBJECTS} in rule order`,
      });
    }
    const haPerformance = this.mergeHaPerformance(
      cachedRuntime?.haPerformance,
      haTransitions,
      haFlaps,
      haControlLink
    );

    const vpnSourceFailed = issues.some(issue =>
      issue.domain === "vpnIke" || issue.domain === "vpnIpsec" || issue.domain === "vpnTunnels"
    );
    const vpnTunnels = this.mergeVpn(
      [...(vpnSourceFailed ? (cachedRuntime?.vpnTunnels || []).map(item => ({
        name: item.name, vsys: item.vsys, state: "unknown", source: "tunnel" as const,
        tunnelInterface: item.tunnelInterface, peer: item.peer, encapsulation: item.encapsulation,
        tunnelName: item.tunnelName, ikeGateway: item.ikeGateway,
      })) : []), ...ike, ...ipsec, ...tunnels],
      inventory
    );

    return {
      systemInfo, management, dataplanes, sessions, interfaces, interfaceCounters, ha,
      licenses, certificates, hardware, routing, routingPeers, trafficHealth, natPools, logging, haLinks, haReadiness,
      haPerformance, haTransitions, haFlaps, haControlLink, globalProtect, policyStatistics,
      vpnTunnels, vpnFlows, inventory, runtimeCollectedAt, issues,
    };
  }

  private collectSummary(outcomes: Map<string, DomainOutcome>, durationMs: number): string {
    const domains = [...outcomes.entries()];
    const count = (outcome: DomainOutcome) => domains.filter(([, value]) => value === outcome).length;
    const failed = domains.filter(([, value]) => value === "failed").map(([domain]) => domain);
    return `Collect: ${domains.length} domains – ${count("fetched")} fetched, ${count("cached")} cached, `
      + `${failed.length} failed${failed.length ? ` [${failed.join(", ")}]` : ""}`
      + `${count("disabled") ? `, ${count("disabled")} disabled` : ""} (${formatDuration(durationMs)})`;
  }

  private advancedRoutingEnabled(value?: string): boolean {
    return ["on", "yes", "true", "enabled"].includes(String(value || "").trim().toLowerCase());
  }

  private mergeVpnState(previous: string | undefined, current: string): string {
    const states = [previous, current].map(value => String(value || "").trim().toLowerCase());
    if (states.some(value => ["active", "up", "established"].includes(value))) return "active";
    return states.find(value => !["", "unknown", "n/a", "not-available"].includes(value)) || "unknown";
  }

  private mergeHaPerformance(...sources: Array<PanOsHaPerformance | undefined>): PanOsHaPerformance | undefined {
    const merged: PanOsHaPerformance = {};
    for (const source of sources) {
      for (const [key, value] of Object.entries(source || {})) {
        if (value !== undefined && Number.isFinite(value)) {
          (merged as Record<string, number>)[key] = value;
        }
      }
    }
    return Object.keys(merged).length ? merged : undefined;
  }

  private haSection(
    source: PanOsHaPerformance | undefined,
    keys: Array<keyof PanOsHaPerformance>
  ): PanOsHaPerformance | undefined {
    if (!source) return undefined;
    const section: PanOsHaPerformance = {};
    for (const key of keys) {
      const value = source[key];
      if (value !== undefined) section[key] = value;
    }
    return Object.keys(section).length ? section : undefined;
  }

  private mergeVpn(runtime: PanOsVpnTunnel[], inventory?: PanOsConfigurationInventory): PanOsVpnTunnel[] {
    const result = new Map<string, PanOsVpnTunnel>();
    const keyOf = (vsys: string, name: string) => `${vsys}:${name}`;
    const configuredTunnel = (name: string, vsys: string) => {
      const candidates = (inventory?.ipsecTunnels || [])
        .filter(config => config.name === name || name.startsWith(`${config.name}:`))
        .sort((a, b) => b.name.length - a.name.length);
      const scoped = candidates.filter(config => config.vsys === vsys);
      const matching = scoped.length ? scoped : vsys === "shared" || !vsys ? candidates : [];
      const longest = matching.filter(config => config.name.length === matching[0]?.name.length);
      return longest.length === 1 ? longest[0] : undefined;
    };
    const configuredGateway = (name: string, vsys: string) => {
      const candidates = (inventory?.ipsecTunnels || []).filter(config => config.ikeGateways.includes(name));
      return candidates.find(config => config.vsys === vsys) || (candidates.length === 1 ? candidates[0] : undefined);
    };

    // IKE gateways and phase-2 SAs enrich configured tunnels; they are not
    // separate tunnel objects.
    for (const item of runtime.filter(item => item.source === "tunnel")) {
      const runtimeName = item.tunnelName || item.name;
      const config = configuredTunnel(runtimeName, item.vsys);
      const tunnelName = config?.name || runtimeName;
      const vsys = config?.vsys || item.vsys;
      const key = keyOf(vsys, tunnelName);
      const previous = result.get(key);
      const proxy = Boolean(config && tunnelName !== runtimeName);
      result.set(key, {
        ...previous,
        ...item,
        name: tunnelName,
        vsys,
        state: this.mergeVpnState(previous?.state, item.state),
        tunnelInterface: item.tunnelInterface || previous?.tunnelInterface || "",
        peer: item.peer || previous?.peer || "",
        encapsulation: item.encapsulation || previous?.encapsulation || "",
        rxBytes: (proxy ? undefined : item.rxBytes) ?? previous?.rxBytes,
        txBytes: (proxy ? undefined : item.txBytes) ?? previous?.txBytes,
        rxPackets: (proxy ? undefined : item.rxPackets) ?? previous?.rxPackets,
        txPackets: (proxy ? undefined : item.txPackets) ?? previous?.txPackets,
        counterSamples: proxy ? [...(previous?.counterSamples || []), item] : previous?.counterSamples,
      });
    }
    for (const config of inventory?.ipsecTunnels || []) {
      const key = keyOf(config.vsys, config.name);
      const previous = result.get(key);
      result.set(key, {
        name: config.name,
        vsys: config.vsys,
        state: previous?.state || "unknown",
        tunnelInterface: previous?.tunnelInterface || config.tunnelInterface,
        peer: previous?.peer || "",
        encapsulation: previous?.encapsulation || "ipsec",
        source: previous?.source || "tunnel",
        tunnelName: config.name,
        ikeGateway: config.ikeGateways[0] || previous?.ikeGateway,
        ikeState: previous?.ikeState,
        ipsecState: previous?.ipsecState,
        counterSamples: previous?.counterSamples,
        rxBytes: previous?.rxBytes,
        txBytes: previous?.txBytes,
        rxPackets: previous?.rxPackets,
        txPackets: previous?.txPackets,
        uptimeSeconds: previous?.uptimeSeconds,
        rekeys: previous?.rekeys,
        errors: previous?.errors,
        drops: previous?.drops,
        lastEstablishedAt: previous?.lastEstablishedAt,
      });
    }

    for (const item of runtime.filter(item => item.source === "ipsec")) {
      const runtimeName = item.tunnelName || item.name;
      const config = configuredTunnel(runtimeName, item.vsys);
      const tunnelName = config?.name || runtimeName;
      const vsys = config?.vsys || item.vsys;
      const key = keyOf(vsys, tunnelName);
      const previous = result.get(key);
      // Ignore unmatched phase-2 rows when REST inventory is available.
      if (!previous && inventory) continue;
      result.set(key, {
        ...(previous || item),
        name: tunnelName,
        vsys,
        tunnelName,
        state: previous?.state || "unknown",
        ipsecState: this.mergeVpnState(previous?.ipsecState, item.state),
        peer: previous?.peer || item.peer,
        rxBytes: previous?.rxBytes,
        txBytes: previous?.txBytes,
        rxPackets: previous?.rxPackets,
        txPackets: previous?.txPackets,
        counterSamples: [...(previous?.counterSamples || []), item],
      });
    }

    for (const item of runtime.filter(item => item.source === "ike")) {
      const gateway = item.ikeGateway || item.name;
      const configured = configuredGateway(gateway, item.vsys);
      const tunnelName = item.tunnelName || configured?.name;
      if (!tunnelName) continue;
      const vsys = configured?.vsys || item.vsys;
      const key = keyOf(vsys, tunnelName);
      const previous = result.get(key);
      if (!previous) continue;
      result.set(key, {
        ...previous,
        ikeGateway: gateway,
        ikeState: item.state || previous.ikeState || "unknown",
        peer: previous.peer || item.peer,
      });
    }
    return [...result.values()].sort((a, b) => `${a.vsys}:${a.name}`.localeCompare(`${b.vsys}:${b.name}`));
  }

  private mergeInventory(
    cached: PanOsConfigurationInventory,
    refreshed: PanOsConfigurationInventory
  ): PanOsConfigurationInventory {
    const failures = refreshed.issues || [];
    const matchingFailures = (name: string) => failures.filter(issue => issue.resource.includes(name));
    const failureScopes = (name: string) => {
      const matching = matchingFailures(name);
      return {
        failed: matching.length > 0,
        all: matching.some(issue => !issue.scope || issue.scope === "device"),
        scopes: new Set(matching.map(issue => issue.scope).filter(scope => scope && scope !== "device") as string[]),
      };
    };
    const failedResource = (name: string) => failureScopes(name).failed;
    const mergeUnique = <T extends { vsys: string; name: string }>(base: T[], overlay: T[]): T[] => {
      const merged = new Map(base.map(item => [`${item.vsys}:${item.name}`, item]));
      for (const item of overlay) merged.set(`${item.vsys}:${item.name}`, item);
      return [...merged.values()];
    };
    const interfaceKinds: Array<[string, PanOsConfigurationInventory["interfaces"][number]["kind"]]> = [
      ["EthernetInterfaces", "physical"],
      ["AggregateEthernetInterfaces", "aggregate"],
      ["VLANInterfaces", "vlan"],
      ["TunnelInterface", "tunnel"],
    ];
    let interfaces = [...refreshed.interfaces];
    for (const [resource, kind] of interfaceKinds) {
      const failure = failureScopes(resource);
      if (!failure.failed) continue;
      interfaces = interfaces.filter(item =>
        item.kind !== kind || (!failure.all && !failure.scopes.has(item.vsys))
      );
      interfaces.push(...cached.interfaces.filter(item =>
        item.kind === kind && (failure.all || failure.scopes.has(item.vsys))
      ));
    }
    const vsysDiscoveryFailed = failedResource("Device/VirtualSystems");
    const mergeScoped = <T extends { vsys: string; name: string }>(fresh: T[], old: T[]): T[] => {
      if (!vsysDiscoveryFailed) return fresh;
      return mergeUnique(old, fresh);
    };
    interfaces = mergeScoped(interfaces, cached.interfaces);
    const choose = <T>(resource: string, fresh: T, old: T): T => failedResource(resource) ? old : fresh;
    const chooseScoped = <T extends { vsys: string; name: string }>(resource: string, fresh: T[], old: T[]): T[] => {
      const failure = failureScopes(resource);
      if (failure.all) return old;
      if (!failure.failed) return mergeScoped(fresh, old);
      const successfulScopes = fresh.filter(item => !failure.scopes.has(item.vsys));
      const cachedFailedScopes = old.filter(item => failure.scopes.has(item.vsys));
      return mergeScoped(mergeUnique(successfulScopes, cachedFailedScopes), old);
    };
    return {
      ...refreshed,
      refreshAttemptedAt: refreshed.refreshAttemptedAt ?? Math.floor(Date.now() / 1000),
      vsys: choose("Device/VirtualSystems", refreshed.vsys, cached.vsys),
      interfaces,
      zones: chooseScoped("Network/Zones", refreshed.zones, cached.zones),
      virtualRouters: chooseScoped("Network/VirtualRouters", refreshed.virtualRouters, cached.virtualRouters),
      ipsecTunnels: chooseScoped("Network/IPSecTunnels", refreshed.ipsecTunnels, cached.ipsecTunnels),
      ikeGateways: chooseScoped("Network/IKEGateway", refreshed.ikeGateways, cached.ikeGateways),
      monitorProfiles: choose("Network/Monitor", refreshed.monitorProfiles, cached.monitorProfiles),
    };
  }
}
