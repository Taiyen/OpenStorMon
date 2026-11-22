import { XMLParser } from "fast-xml-parser";
import { RequestMethod } from "@xormon/request/request.builder";
import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { limitConcurrency, type ConcurrencyLimit } from "../helpers/ConcurrencyLimiter";
import { DEBUG_BODIES, DEBUG_REQUESTS, describeRequest, elapsed, formatBytes, formatDuration } from "../helpers/DebugLog";
import {
  PALO_ALTO_API_CONCURRENCY,
  PALO_ALTO_API_RETRY_DELAY_MS,
  PALO_ALTO_API_TRANSIENT_RETRIES,
} from "../PaloAltoConstants";
import { PanOsAuthenticationError, panOsAuthenticationHeaders } from "./PanOsAuthentication";
import type {
  PanOsDataplaneResources,
  PanOsCompatibilityErrorCategory,
  PanOsCompatibilityState,
  PanOsCertificateInfo,
  PanOsGlobalProtectStatus,
  PanOsHardwareSensor,
  PanOsHaLink,
  PanOsHaPerformance,
  PanOsHaState,
  PanOsInterface,
  PanOsInterfaceCounters,
  PanOsManagementResources,
  PanOsLicenseInfo,
  PanOsLoggingStatus,
  PanOsNatPool,
  PanOsRoutingSummary,
  PanOsRoutingPeer,
  PanOsTrafficHealth,
  PanOsHaReadiness,
  PanOsPolicyStatistic,
  PanOsSessionInfo,
  PanOsSystemInfo,
  PanOsVersionInfo,
  PanOsVpnSource,
  PanOsVpnFlow,
  PanOsVpnTunnel,
  TaskInfo,
} from "../Types";

type XmlRecord = Record<string, unknown>;

export class PanOsApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly apiCode?: string
  ) {
    super(message);
    this.name = "PanOsApiError";
  }
}

/** PAN-OS XML transport using X-PAN-KEY authentication. */
export class PanOsXmlApi {
  private readonly parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    trimValues: true,
    parseTagValue: false,
  });
  private readonly baseUrl: string;
  private readonly compatibility: PanOsCompatibilityState;

  constructor(
    private readonly taskInfo: TaskInfo,
    private readonly serviceClient: ServiceClient,
    private readonly logger: ServiceLogger,
    compatibility?: PanOsCompatibilityState,
    private readonly apiLimit: ConcurrencyLimit = limitConcurrency(PALO_ALTO_API_CONCURRENCY)
  ) {
    const port = taskInfo.data.port || 443;
    this.baseUrl = `https://${taskInfo.data.host}:${port}/api/`;
    this.compatibility = compatibility || { restResources: {}, xmlOperations: {} };
  }

  getCompatibilityState(): PanOsCompatibilityState {
    return this.compatibility;
  }

  async discoverVersion(): Promise<PanOsVersionInfo> {
    const result = await this.request({ type: "version" });
    const version = result.version === undefined
      ? result
      : this.record(result.version, "version");
    return {
      swVersion: this.text(version["sw-version"]),
      model: this.text(version.model),
      serial: this.text(version.serial),
    };
  }

  /** Debug probe: one read-only `<show>` command; request() logs its URL, result and body. */
  async probe(command: string): Promise<void> {
    if (!command.startsWith("<show>")) throw new PanOsApiError(`PAN-OS probe refused, not a show command: ${command}`);
    await this.request({ type: "op", cmd: command });
  }

  async getSystemInfo(command: string): Promise<PanOsSystemInfo> {
    const result = await this.request({ type: "op", cmd: command });
    const system = this.record(result.system, "system");
    return {
      hostname: this.text(system.hostname),
      deviceName: this.text(system.devicename),
      family: this.text(system.family),
      model: this.text(system.model),
      serial: this.text(system.serial),
      swVersion: this.text(system["sw-version"]),
      ipAddress: this.text(system["ip-address"]),
      netmask: this.text(system.netmask),
      defaultGateway: this.text(system["default-gateway"]),
      macAddress: this.text(system["mac-address"]),
      uptime: this.text(system.uptime),
      appVersion: this.text(system["app-version"]),
      appReleaseDate: this.text(system["app-release-date"]),
      threatVersion: this.text(system["threat-version"]),
      threatReleaseDate: this.text(system["threat-release-date"]),
      avVersion: this.text(system["av-version"]),
      avReleaseDate: this.text(system["av-release-date"]),
      wildfireVersion: this.text(system["wildfire-version"]),
      wildfireReleaseDate: this.text(system["wildfire-release-date"]),
      urlFilteringVersion: this.text(system["url-filtering-version"]),
      globalProtectClientVersion: this.firstText(system, ["global-protect-client-package-version", "global-protect-client-package"]),
      deviceCertificateStatus: this.text(system["device-certificate-status"]),
      advancedRouting: this.text(system["advanced-routing"]),
      platformFamily: this.text(system["platform-family"]),
      vmLicense: this.text(system["vm-license"]),
      vmCapacityTier: this.text(system["vm-cap-tier"]),
      vmCores: this.firstText(system, ["vm-cpu-count", "vm-cores"]),
      vmMemory: this.firstText(system, ["vm-memory", "vm-mem"]),
      multiVsys: this.text(system["multi-vsys"]),
      operationalMode: this.text(system["operational-mode"]),
    };
  }

  async getManagementResources(command: string | readonly string[]): Promise<PanOsManagementResources> {
    const result = await this.op(command, "managementResources");
    // The simulator wraps data that real PAN-OS returns as text in <result>.
    const raw = this.text(result["resource-monitor"] ?? result["#text"]);
    const simplifiedCpu = this.number(raw.match(/Cpu\(s\):\s*([\d.]+)%\s*used/i)?.[1]);
    const idleCpu = this.number(raw.match(/%?Cpu\(s\):[^\n]*?([\d.]+)\s*%?id\b/i)?.[1]);
    const simplifiedMemory = this.number(raw.match(/Mem:\s*([\d.]+)%\s*used/i)?.[1]);
    const memoryTotal = this.number(raw.match(/(?:MiB\s+)?Mem\s*:\s*([\d.]+)\s*[kmgt]?\s*total/i)?.[1]);
    const memoryUsed = this.number(raw.match(/(?:MiB\s+)?Mem\s*:[^\n]*?([\d.]+)\s*[kmgt]?\s*used/i)?.[1]);
    const memoryAvailable = this.number(raw.match(/([\d.]+)\s*(?:[kmgt]?\s*)?avail\s+Mem/i)?.[1]);
    const memoryPercent = simplifiedMemory ?? (
      memoryTotal && memoryTotal > 0
        ? ((memoryTotal - (memoryAvailable ?? Math.max(0, memoryTotal - (memoryUsed ?? 0)))) / memoryTotal) * 100
        : undefined
    );
    return {
      cpuUsedPercent: simplifiedCpu ?? (idleCpu === undefined ? undefined : Math.max(0, Math.min(100, 100 - idleCpu))),
      memoryUsedPercent: memoryPercent === undefined ? undefined : Math.max(0, Math.min(100, memoryPercent)),
    };
  }

  async getDataplaneResources(command: string | readonly string[]): Promise<PanOsDataplaneResources[]> {
    const result = await this.op(command, "dataplaneResources");
    const monitor = this.record(result["resource-monitor"], "resource-monitor");
    const processors = this.record(monitor["data-processors"], "data-processors");
    const direct = this.entries(processors.entry).map(entry => ({ key: "", entry }));
    const nested = direct.length ? direct : Object.entries(processors)
      .filter(([, value]) => value && typeof value === "object")
      .map(([key, entry]) => ({ key, entry: entry as XmlRecord }));
    return nested.map(({ key, entry }) => {
      const utilization = this.findEntries(this.findValue(entry, new Set(["resource-utilization"])))
        .reduce((values, item) => {
          const name = this.firstText(item, ["name"]).toLowerCase();
          const value = this.firstNumber(item, ["value"]);
          if (name && value !== undefined) values.set(name, value);
          return values;
        }, new Map<string, number>());
      return {
        name: this.text(entry.name) || key,
        slot: this.text(entry.slot),
        cpuLoadPercent: this.number(entry["cpu-load"]) ?? this.averageNumbers(this.findValue(entry, new Set(["cpu-load-average"]))),
        packetBufferPercent: this.number(entry["packet-buffer"])
          ?? utilization.get("packet buffer (average)")
          ?? this.averageNumbers(this.findValue(entry, new Set(["packet-buffer-average"]))),
        packetDescriptorPercent: this.firstNumber(entry, ["packet-descriptor", "packet-descriptor-used-percent", "packet-descriptor-average"])
          ?? utilization.get("packet descriptor (average)"),
        onChipDescriptorPercent: this.firstNumber(entry, ["on-chip-descriptor", "on-chip-descriptor-used-percent", "on-chip-descriptor-average"])
          ?? utilization.get("packet descriptor (on-chip) (average)"),
        flowLookupPercent: this.firstNumber(entry, ["flow-lookup", "flow-lookup-percent", "flow-lookup-average"]),
        flowFastpathPercent: this.firstNumber(entry, ["flow-fastpath", "flow-fastpath-percent", "flow-fastpath-average"]),
        flowSlowpathPercent: this.firstNumber(entry, ["flow-slowpath", "flow-slowpath-percent", "flow-slowpath-average"]),
      };
    });
  }

  async getSessionInfo(command: string | readonly string[]): Promise<PanOsSessionInfo> {
    const result = await this.op(command, "sessions");
    const session = result.session === undefined ? result : this.record(result.session, "session");
    return {
      active: this.number(session["num-active"]),
      maximum: this.number(session["num-max"]),
      tcp: this.number(session["num-tcp"]),
      udp: this.number(session["num-udp"]),
      icmp: this.number(session["num-icmp"]),
      cps: this.number(session.cps),
      packetRate: this.firstNumber(session, ["packet-rate", "pps", "packets-per-second"]),
      throughputKbps: this.firstNumber(session, ["throughput-kbps", "kbps", "throughput"]),
      sslProxy: this.firstNumber(session, ["num-ssl-proxy", "ssl-proxy-sessions"]),
      sslDecrypt: this.firstNumber(session, ["num-ssl-decrypt", "ssl-decrypted-sessions", "num-decrypted"]),
    };
  }

  async getInterfaces(command: string | readonly string[]): Promise<PanOsInterface[]> {
    const result = await this.op(command, "interfaces");
    // Real PAN-OS separates logical <ifnet> data from physical <hw> data.
    const simulated = this.containerEntries(result.interfaces);
    if (simulated.length) {
      return simulated
        .map(entry => this.interfaceFromEntry(entry))
        .filter(item => this.monitorableInterface(item.name));
    }

    const logical = this.containerEntries(result.ifnet);
    const hardware = new Map(
      this.containerEntries(result.hw).map(entry => [this.firstText(entry, ["name"]), entry])
    );
    const combined = new Map<string, XmlRecord>(hardware);
    for (const entry of logical) {
      const name = this.firstText(entry, ["name"]);
      if (name) combined.set(name, { ...hardware.get(name), ...entry });
    }
    return [...combined.entries()]
      .map(([name, entry]) => this.interfaceFromEntry(entry, name))
      .filter(item => this.monitorableInterface(item.name));
  }

  async getInterfaceCounters(command: string | readonly string[]): Promise<PanOsInterfaceCounters[]> {
    const result = await this.op(command, "interfaceCounters");
    const simulated = this.containerEntries(result.interfaces);
    const hardware = this.containerEntries(result.hw);
    const logical = this.findEntries(result.ifnet);
    const selected = new Map<string, XmlRecord>();
    for (const entry of [...simulated, ...hardware]) {
      const name = this.firstText(entry, ["name"]);
      if (name) selected.set(name, entry);
    }
    for (const entry of logical) {
      const name = this.firstText(entry, ["name"]);
      if (name && (this.logicalInterfaceName(name) || !selected.has(name))) selected.set(name, entry);
    }
    return [...selected.values()]
      .map(entry => ({
        name: this.text(entry.name),
        ibytes: this.number(entry.ibytes),
        obytes: this.number(entry.obytes),
        ipackets: this.number(entry.ipackets),
        opackets: this.number(entry.opackets),
        ierrors: this.number(entry.ierrors),
        oerrors: this.number(entry.oerrors),
        idrops: this.number(entry.idrops),
        odrops: this.number(entry.odrops),
      }))
      .filter(item => this.monitorableInterface(item.name));
  }

  async getHaState(command: string | readonly string[]): Promise<PanOsHaState> {
    const result = await this.op(command, "haState");
    const enabled = this.firstText(result, ["enabled"]);
    if (/^(no|false|off|disabled|0)$/i.test(enabled)) {
      return { mode: "disabled", groupId: "", members: [] };
    }
    const group = this.record(result.group, "HA group");
    const local = this.record(group["local-info"], "HA local-info");
    const peer = this.record(group["peer-info"], "HA peer-info");
    const runningSync = this.firstText(group, ["running-sync"]);
    return {
      mode: this.text(group.mode),
      groupId: this.text(group["group-id"]),
      members: [
        {
          role: "local",
          serial: this.firstText(local, ["serial", "serial-num", "serial-number"]),
          state: this.text(local.state),
          runningSync: this.firstText(local, ["running-sync"]) || runningSync,
        },
        {
          role: "peer",
          serial: this.firstText(peer, ["serial", "serial-num", "serial-number"]),
          state: this.text(peer.state),
          runningSync: this.firstText(peer, ["running-sync"]) || runningSync,
        },
      ],
    };
  }

  async getHaTransitions(command: string | readonly string[]): Promise<PanOsHaPerformance> {
    const result = await this.op(command, "haTransitions");
    const explicit = this.firstNumber(result, ["transition-count", "transitions-count", "total-transitions", "transitions"]);
    const byState = this.sumDirectNumbers(this.findValue(result, new Set(["transition-stats"])));
    const raw = this.text(result["#text"]);
    return {
      transitions: explicit ?? byState ?? this.number(raw.match(/(?:transition(?:s)?(?:\s+count)?)[^\d]*(\d+)/i)?.[1]),
    };
  }

  async getHaFlaps(command: string | readonly string[]): Promise<PanOsHaPerformance> {
    const result = await this.op(command, "haFlaps");
    const raw = this.text(result["#text"]);
    const flapStats = this.findValue(result, new Set(["flap-stats"]));
    const countedFlaps = this.sumNumbersByKeys(flapStats, ["preempt-flap-cnt", "nonfunc-flap-cnt"]);
    return {
      flaps: this.firstNumber(result, ["flap-count", "flaps-count", "total-flaps", "flaps"])
        ?? countedFlaps
        ?? this.number(raw.match(/(?:flap(?:s)?(?:\s+count)?)[^\d]*(\d+)/i)?.[1]),
    };
  }

  async getHaControlLinkStatistics(command: string | readonly string[]): Promise<PanOsHaPerformance> {
    const result = await this.op(command, "haControlLink");
    const raw = this.text(result["#text"]);
    const rawNumber = (pattern: RegExp): number | undefined => this.number(raw.match(pattern)?.[1]);
    return {
      controlPacketsReceived: this.firstNumber(result, ["packets-received", "rx-packets", "received", "messages-rx"])
        ?? rawNumber(/(?:packets\s+received|rx\s+packets)[^\d]*(\d+)/i),
      controlPacketsSent: this.firstNumber(result, ["packets-sent", "tx-packets", "sent", "messages-tx"])
        ?? rawNumber(/(?:packets\s+sent|tx\s+packets)[^\d]*(\d+)/i),
      controlPacketsDropped: this.firstNumber(result, ["packets-dropped", "dropped-packets", "drops"])
        ?? rawNumber(/(?:packets\s+dropped|dropped\s+packets|drops)[^\d]*(\d+)/i),
      controlErrors: this.firstNumber(result, ["errors", "error-count", "packet-errors"])
        ?? this.sumNumbersByKeys(result, [
          "error-msg-rx", "error-msg-tx", "connection-failures", "connection-tries-failures",
          "hello-failures", "hello-timeouts", "ping-error-msgs", "ping-failures", "ping-timeouts",
        ])
        ?? rawNumber(/(?:packet\s+errors|errors)[^\d]*(\d+)/i),
    };
  }

  async getVpnTunnels(command: string | readonly string[], source: PanOsVpnSource): Promise<PanOsVpnTunnel[]> {
    const result = await this.op(command, `vpn:${source}`);
    const tunnels = result.tunnels && typeof result.tunnels === "object" ? (result.tunnels as XmlRecord) : result;
    const entries = this.entries(tunnels.entry);
    const candidates = entries.length ? entries : this.findEntries(tunnels);
    return candidates
      .map(entry => {
        const tunnelName = this.firstText(entry, ["tunnel-name", "tunnel"]);
        const ikeGateway = this.firstText(entry, ["gateway", "ike-gateway", "gw"]);
        const name = source === "ike"
          ? ikeGateway || this.firstText(entry, ["name"])
          : tunnelName || this.firstText(entry, ["name"]);
        const state = this.firstText(entry, ["state", "status", "active"])
          || (source === "ike" || source === "ipsec" ? "active" : "");
        return {
          name,
          vsys: this.firstText(entry, ["vsys", "virtual-system"]) || "shared",
          state,
          tunnelInterface: this.firstText(entry, ["tunnel-interface", "tunnel_if", "interface"]),
          peer: this.firstText(entry, ["peer", "peer-address", "remote-gateway", "remote-ip", "remote"]),
          encapsulation: this.firstText(entry, ["encapsulation", "protocol", "proto"]),
          source,
          tunnelName: tunnelName || undefined,
          ikeGateway: ikeGateway || undefined,
          rxBytes: this.firstNumber(entry, ["bytes-received", "rx-bytes", "decap-bytes", "ibytes"]),
          txBytes: this.firstNumber(entry, ["bytes-sent", "tx-bytes", "encap-bytes", "obytes"]),
          rxPackets: this.firstNumber(entry, ["packets-received", "rx-packets", "decap-packets", "ipackets"]),
          txPackets: this.firstNumber(entry, ["packets-sent", "tx-packets", "encap-packets", "opackets"]),
          uptimeSeconds: this.firstNumber(entry, ["uptime-seconds", "established-seconds", "lifetime-current", "age"]),
          rekeys: this.firstNumber(entry, ["rekeys", "rekey-count", "key-install-count"]),
          errors: this.firstNumber(entry, ["errors", "error-count", "packet-errors"]),
          drops: this.firstNumber(entry, ["drops", "packets-dropped", "drop-count"]),
          lastEstablishedAt: this.firstText(entry, ["last-established-at", "last-established", "established-at", "last-success-at"]) || undefined,
        };
      })
      .filter(item => Boolean(item.name));
  }

  async getVpnFlows(command: string | readonly string[]): Promise<PanOsVpnFlow[]> {
    const result = await this.op(command, "vpnFlow");
    const flow = result.flow && typeof result.flow === "object" ? result.flow as XmlRecord : result;
    const entries = this.entries(flow.entry);
    const candidates = entries.length ? entries : this.findEntries(flow);
    const structured = candidates
      .map(entry => ({
        name: this.firstText(entry, ["name", "tunnel-name"]),
        state: this.firstText(entry, ["state", "status"]),
        monitor: this.firstText(entry, ["monitor", "monitor-status"]) || undefined,
        tunnelInterface: this.firstText(entry, [
          "tunnel-interface", "tunnel-if", "tunnel_if", "tunnel-i-f", "interface",
        ]),
      }))
      .filter(item => Boolean(item.name && item.tunnelInterface));
    if (structured.length) return structured;

    return this.vpnFlowsFromText(this.text(flow["#text"] ?? result["#text"] ?? result.flow));
  }

  async getLicenses(command: string | readonly string[]): Promise<PanOsLicenseInfo[]> {
    const result = await this.op(command, "licenses");
    return this.domainEntries(result, "licenses")
      .map(entry => {
        const expired = this.firstText(entry, ["expired"]);
        return {
          name: this.firstText(entry, ["name", "feature"]),
          feature: this.firstText(entry, ["feature", "description"]),
          expiresAt: this.firstText(entry, ["expires", "expiration", "expiry"]),
          status: this.firstText(entry, ["status", "state"]) ||
            (/^(no|false|0)$/i.test(expired) ? "active" : /^(yes|true|1)$/i.test(expired) ? "expired" : ""),
        };
      })
      .filter(item => Boolean(item.name));
  }

  async getCertificates(command: string | readonly string[]): Promise<PanOsCertificateInfo[]> {
    const result = await this.op(command, "certificates");
    const nested = this.domainEntries(result, "certificates");
    const entries = nested.length || !this.firstText(result, ["certificate-name", "name", "not-valid-after", "expires", "expiry", "status"])
      ? nested
      : [result];
    return entries
      .map(entry => ({
        name: this.firstText(entry, ["name", "certificate-name"]) || "device-certificate",
        subject: this.firstText(entry, ["subject", "common-name"]),
        expiresAt: this.firstText(entry, ["expires", "not-valid-after", "not_valid_after", "expiry"]),
        status: this.firstText(entry, ["validity", "status", "state"]),
      }))
      .filter(item => Boolean(item.name));
  }

  async getHardware(command: string | readonly string[]): Promise<PanOsHardwareSensor[]> {
    const result = await this.op(command, "hardware");
    const simulated = result.sensors === undefined ? [] : this.domainEntries(result, "sensors");
    const groups: Array<{ key: string; type: string; valueKeys: string[]; unit: string }> = [
      { key: "thermal", type: "temperature", valueKeys: ["degrees-c", "degreesc"], unit: "°C" },
      { key: "fans", type: "fan", valueKeys: ["rpm", "rpms"], unit: "RPM" },
      { key: "fan-tray", type: "fan", valueKeys: [], unit: "" },
      { key: "power", type: "voltage", valueKeys: ["volts"], unit: "V" },
      { key: "power-supply", type: "other", valueKeys: [], unit: "" },
    ];
    const entries = simulated.length
      ? simulated.map(entry => ({ entry, type: "", valueKeys: ["value", "reading", "degrees-c", "degreesc", "rpm", "rpms", "volts"], unit: "", presenceOnly: undefined as boolean | undefined }))
      : groups.flatMap(group => this.findEntries(result[group.key]).map(entry => ({ entry, ...group, presenceOnly: !group.valueKeys.length })));
    return entries
      .map(({ entry, type, valueKeys, unit, presenceOnly }) => {
        const alarm = this.firstText(entry, ["alarm"]);
        const value = this.firstNumber(entry, valueKeys);
        // The flat <sensors> list has no groups: a sensor without a reading (power supply) is presence-only.
        const withoutReading = presenceOnly ?? value === undefined;
        return {
          name: this.firstText(entry, ["name", "description"]),
          type: this.firstText(entry, ["type", "sensor-type"]) || type,
          status: this.firstText(entry, ["status", "state"]) ||
            (/^(no|false|0)$/i.test(alarm) ? "ok" : /^(yes|true|1)$/i.test(alarm) ? "failed" : ""),
          value,
          unit: this.firstText(entry, ["unit", "units"]) || unit,
          ...(withoutReading ? { presenceOnly: true } : {}),
        };
      })
      .filter(item => Boolean(item.name));
  }

  async getRoutingSummary(command: string | readonly string[]): Promise<PanOsRoutingSummary> {
    const result = await this.op(command, "routingSummary");
    const summary = this.childRecord(result, "routes");
    const explicit = {
      total: this.firstNumber(summary, ["total", "total-routes"]),
      active: this.firstNumber(summary, ["active", "active-routes"]),
      connected: this.firstNumber(summary, ["connected"]),
      static: this.firstNumber(summary, ["static"]),
      bgp: this.firstNumber(summary, ["bgp"]),
      ospf: this.firstNumber(summary, ["ospf"]),
    };
    if (Object.values(explicit).some(value => value !== undefined)) return explicit;

    const json = this.firstText(result, ["json"]);
    let entries: XmlRecord[] = [];
    if (json) {
      try {
        entries = this.routeRecords(JSON.parse(json));
      } catch {
        throw new PanOsApiError("PAN-OS advanced-routing response contains malformed JSON");
      }
    } else {
      const routingTable = this.findValue(result, new Set(["routing-table"]));
      entries = this.findEntries(routingTable ?? result);
    }
    const protocol = (entry: XmlRecord): string => this.firstText(entry, ["protocol", "type", "route-type"]).toLowerCase();
    const flags = (entry: XmlRecord): string => this.firstText(entry, ["flags"]);
    const matches = (entry: XmlRecord, name: string, flag: string): boolean =>
      protocol(entry).includes(name) || new RegExp(`(^|[\\s?])${flag}(\\s|$)`, "i").test(flags(entry));
    return {
      total: entries.length,
      active: entries.filter(entry => /(^|\s)A(\s|$)/i.test(flags(entry)) || /^(active|true|yes|1)$/i.test(this.firstText(entry, ["active"]))).length,
      connected: entries.filter(entry => matches(entry, "connect", "C")).length,
      static: entries.filter(entry => matches(entry, "static", "S")).length,
      bgp: entries.filter(entry => matches(entry, "bgp", "B")).length,
      ospf: entries.filter(entry => matches(entry, "ospf", "O")).length,
    };
  }

  async getRoutingPeers(command: string | readonly string[], protocol: "bgp" | "ospf"): Promise<PanOsRoutingPeer[]> {
    const result = await this.op(command, `routingPeers:${protocol}`);
    const entries = this.domainEntries(result, protocol === "bgp" ? "peers" : "neighbors");
    return entries.map(entry => {
      const peerAddress = this.firstText(entry, ["peer-address", "neighbor-address", "neighbor", "address"]);
      return {
        protocol,
        name: this.firstText(entry, ["name", "peer-name", "neighbor-name", "peer"]) || peerAddress,
        vsys: this.firstText(entry, ["vsys", "virtual-system"]) || "shared",
        virtualRouter: this.firstText(entry, ["virtual-router", "logical-router", "vr"]) || "default",
        peerAddress,
        routerId: this.firstText(entry, ["router-id", "peer-router-id"]),
        remoteAs: this.firstNumber(entry, ["remote-as", "peer-as", "as-number"]),
        state: this.firstText(entry, ["state", "status", "peer-state"]),
        establishedSeconds: this.firstNumber(entry, ["established-seconds", "established-time", "up-time", "uptime", "status-duration"]),
        prefixesReceived: this.firstNumber(entry, ["prefixes-received", "received-prefixes", "prefix-received"])
          ?? this.sumNumbersByKeys(entry, ["incoming-total"]),
        prefixesAccepted: this.firstNumber(entry, ["prefixes-accepted", "accepted-prefixes"])
          ?? this.sumNumbersByKeys(entry, ["incoming-accepted"]),
        prefixesAdvertised: this.firstNumber(entry, ["prefixes-advertised", "advertised-prefixes", "prefix-sent"])
          ?? this.sumNumbersByKeys(entry, ["outgoing-advertised"]),
        updatesReceived: this.firstNumber(entry, ["updates-received", "updates-in", "msg-update-in"]),
        updatesSent: this.firstNumber(entry, ["updates-sent", "updates-out", "msg-update-out"]),
        flapCount: this.firstNumber(entry, ["flap-count", "flaps", "transition-count", "status-flap-counts"]),
      };
    }).filter(peer => Boolean(peer.name));
  }

  async getTrafficHealth(command: string | readonly string[]): Promise<PanOsTrafficHealth> {
    const result = await this.op(command, "trafficHealth");
    const entries = this.domainEntries(result, "counters").map(entry => ({
      name: this.firstText(entry, ["name", "counter"]),
      category: this.firstText(entry, ["category"]),
      aspect: this.firstText(entry, ["aspect"]),
      severity: this.firstText(entry, ["severity"]),
      value: this.firstNumber(entry, ["value", "count"]) || 0,
    })).filter(counter => Boolean(counter.name));
    const dropped = entries.filter(counter => /drop|discard/.test(
      `${counter.name} ${counter.category} ${counter.aspect} ${counter.severity}`.toLowerCase()
    ));
    const sum = (selected: typeof entries): number | undefined => {
      return selected.length ? selected.reduce((total, counter) => total + counter.value, 0) : undefined;
    };
    const searchable = (counter: typeof entries[number]) =>
      `${counter.name} ${counter.category} ${counter.aspect} ${counter.severity}`.toLowerCase();
    const isResource = (counter: typeof entries[number]) => /resource|buffer|memory|capacity/.test(searchable(counter));
    const isFirewall = (counter: typeof entries[number]) => /firewall|policy|rule/.test(searchable(counter));
    const resourceDrops = dropped.filter(isResource);
    const firewallDrops = dropped.filter(counter => !isResource(counter) && isFirewall(counter));
    const flowDrops = dropped.filter(counter => !isResource(counter) && !isFirewall(counter) && /flow|session/.test(searchable(counter)));
    const categorized = new Set([...resourceDrops, ...firewallDrops, ...flowDrops]);
    const otherDrops = dropped.filter(counter => !categorized.has(counter));
    return {
      counters: entries,
      packetsDropped: sum(dropped),
      firewallDrops: sum(firewallDrops),
      flowDrops: sum(flowDrops),
      resourceDrops: sum(resourceDrops),
      // An empty residual is zero when the endpoint returned drop counters.
      otherDrops: dropped.length ? (sum(otherDrops) ?? 0) : undefined,
    };
  }

  async getHaReadiness(command: string | readonly string[]): Promise<PanOsHaReadiness> {
    const result = await this.op(command, "haReadiness");
    const syncConfigured = this.firstText(result, ["sync-conf", "sync_conf"]);
    return {
      linkMonitoringState: this.firstText(result, ["link-monitoring-state", "link-monitoring"]),
      pathMonitoringState: this.firstText(result, ["path-monitoring-state", "path-monitoring"]),
      stateSynchronizationState: this.firstText(result, ["state-synchronization-state", "state-sync", "synchronization-state"])
        || (/^(true|yes|1)$/i.test(syncConfigured) ? "synchronized" : /^(false|no|0)$/i.test(syncConfigured) ? "not synchronized" : syncConfigured),
      sessionsSynchronized: this.firstNumber(result, ["sessions-synchronized", "synchronized-sessions"]),
      sessionsPending: this.firstNumber(result, ["sessions-pending", "pending-sessions", "sessions-not-synchronized"]),
    };
  }

  async getPolicyStatistics(command: string | readonly string[], fallbackVsys = "shared"): Promise<PanOsPolicyStatistic[]> {
    const result = await this.op(command, "policyStatistics");
    const root = this.childRecord(result, "rule-hit-count");
    const vsysContainer = this.childRecord(root, "vsys");
    // PAN-OS 11.1 responses use <vsys><entry>; retain support for the
    // intermediate <vsys><vsys-name><entry> shape seen on some versions.
    const directVsysEntries = this.entries(vsysContainer.entry);
    const namedVsysEntries = this.entries(this.childRecord(vsysContainer, "vsys-name").entry);
    const vsysEntries = directVsysEntries.length ? directVsysEntries : namedVsysEntries;
    const rules = vsysEntries.flatMap(vsysEntry => {
      const vsys = this.text(vsysEntry.name) || fallbackVsys;
      const ruleBases = this.entries(this.childRecord(vsysEntry, "rule-base").entry);
      return ruleBases.flatMap(ruleBase => {
        const rulebase = this.text(ruleBase.name) || "security";
        return this.entries(this.childRecord(ruleBase, "rules").entry)
          .map(entry => this.policyStatistic(entry, vsys, rulebase));
      });
    });
    if (rules.length) return rules.filter(rule => Boolean(rule.name));
    return this.domainEntries(result, "rules")
      .map(entry => this.policyStatistic(entry, fallbackVsys, "security"))
      .filter(rule => Boolean(rule.name));
  }

  private policyStatistic(entry: XmlRecord, vsys: string, rulebase: string): PanOsPolicyStatistic {
    return {
      name: this.firstText(entry, ["name", "rule", "rule-name"]),
      vsys: this.firstText(entry, ["vsys", "virtual-system"]) || vsys,
      rulebase: this.firstText(entry, ["rulebase", "rule-base", "type"]) || rulebase,
      hitCount: this.firstNumber(entry, ["hit-count", "hits", "count"]),
      lastHitAt: this.firstNumber(entry, ["last-hit-timestamp"]),
      firstHitAt: this.firstNumber(entry, ["first-hit-timestamp"]),
      lastResetAt: this.firstNumber(entry, ["last-reset-timestamp"]),
      createdAt: this.firstNumber(entry, ["rule-creation-timestamp"]),
      modifiedAt: this.firstNumber(entry, ["rule-modification-timestamp"]),
    };
  }

  async getNatPools(command: string | readonly string[]): Promise<PanOsNatPool[]> {
    const result = await this.op(command, "natPools");
    const structured = this.domainEntries(result, "pools")
      .map(entry => {
        const used = this.firstNumber(entry, ["used", "used-count"]);
        const available = this.firstNumber(entry, ["available", "usable", "available-count"]);
        return {
          name: this.firstText(entry, ["name", "pool"]),
          vsys: this.firstText(entry, ["vsys", "virtual-system"]) || "shared",
          used,
          available,
          usedPercent: this.firstNumber(entry, ["used-percent", "utilization"]) ??
            (used !== undefined && available !== undefined && used + available > 0 ? (used / (used + available)) * 100 : undefined),
        };
      })
      .filter(item => Boolean(item.name));
    if (structured.length) return structured;

    const raw = this.text(result["#text"]);
    const vsys = this.normalizeVsys(raw.match(/\bVSYS\s+(\d+)\b/i)?.[1] || "shared");
    return raw.split(/\r?\n/).flatMap(line => {
      const match = line.match(/^(.+?)\s{2,}(Dynamic IP(?:\/Port)?)\s+(\d+)\s+(\d+)\b/i);
      if (!match) return [];
      const used = this.number(match[3]);
      const available = this.number(match[4]);
      return [{
        name: match[1].trim(),
        vsys,
        used,
        available,
        usedPercent: used !== undefined && available !== undefined && used + available > 0
          ? (used / (used + available)) * 100
          : undefined,
      }];
    });
  }

  async getLoggingStatus(command: string | readonly string[]): Promise<PanOsLoggingStatus> {
    const result = await this.op(command, "logging");
    const logging = this.childRecord(result, "logging");
    const raw = this.text(result["#text"]);
    const panlogs = raw.match(/^.*?\s+(\d+(?:\.\d+)?)%\s+\/opt\/panlogs(?:\s|$)/im);
    return {
      diskUsedPercent: this.firstNumber(logging, ["disk-used-percent", "used-percent"]) ?? this.number(panlogs?.[1]),
      logsPerSecond: this.firstNumber(logging, ["logs-per-second", "logging-rate"]),
      forwardingStatus: this.firstText(logging, ["forwarding-status", "status"]),
      queueDepth: this.firstNumber(logging, ["queue-depth", "queued-logs", "forwarding-queue"]),
      forwardingFailures: this.firstNumber(logging, ["forwarding-failures", "failed-forwards", "send-failures"]),
      droppedLogs: this.firstNumber(logging, ["dropped-logs", "logs-dropped", "drop-count"]),
      forwardingLatencyMs: this.firstNumber(logging, ["forwarding-latency-ms", "latency-ms", "send-latency-ms"]),
      trafficLogsPerSecond: this.firstNumber(logging, ["traffic-logs-per-second", "traffic-log-rate"]),
      threatLogsPerSecond: this.firstNumber(logging, ["threat-logs-per-second", "threat-log-rate"]),
      systemLogsPerSecond: this.firstNumber(logging, ["system-logs-per-second", "system-log-rate"]),
      configLogsPerSecond: this.firstNumber(logging, ["config-logs-per-second", "config-log-rate"]),
    };
  }

  async getHaLinks(command: string | readonly string[]): Promise<PanOsHaLink[]> {
    const result = await this.op(command, "haLinks");
    const group = result.group && typeof result.group === "object" && !Array.isArray(result.group)
      ? result.group as XmlRecord
      : undefined;
    const peer = group?.["peer-info"] && typeof group["peer-info"] === "object" && !Array.isArray(group["peer-info"])
      ? group["peer-info"] as XmlRecord
      : undefined;
    const connections = peer ? Object.entries(peer).flatMap(([key, value]) => {
      if (!/^conn-ha\d(?:-backup)?$/i.test(key) || !value || typeof value !== "object" || Array.isArray(value)) return [];
      const state = this.firstText(value as XmlRecord, ["conn-status", "status", "state"]);
      if (!state) return [];
      return [{ name: key.replace(/^conn-/i, "").toUpperCase(), localState: state, peerState: state }];
    }) : [];
    if (connections.length) return connections;
    return this.domainEntries(result, "links")
      .map(entry => ({
        name: this.firstText(entry, ["name", "link"]),
        localState: this.firstText(entry, ["local-state", "local"]),
        peerState: this.firstText(entry, ["peer-state", "peer"]),
      }))
      .filter(item => Boolean(item.name));
  }

  async getGlobalProtect(command: string | readonly string[]): Promise<PanOsGlobalProtectStatus[]> {
    const result = await this.op(command, "globalProtect");
    const nested = this.domainEntries(result, "global-protect");
    const gateway = result.Gateway ?? result.gateway;
    const entries = nested.length ? nested : this.entries(gateway);
    return entries
      .map(entry => {
        const activeTunnels = this.firstNumber(entry, ["active-tunnels", "current-tunnels", "currentusers"]);
        const maximumTunnels = this.firstNumber(entry, ["maximum-tunnels", "max-tunnels"]);
        return {
          gateway: this.firstText(entry, ["name", "gateway"]) || "all-gateways",
          activeTunnels,
          maximumTunnels,
          usedPercent: this.firstNumber(entry, ["used-percent", "utilization"]) ??
            (activeTunnels !== undefined && maximumTunnels ? (activeTunnels / maximumTunnels) * 100 : undefined),
          authenticationFailures: this.firstNumber(entry, ["authentication-failures", "auth-failures"]),
          currentUsers: this.firstNumber(entry, ["current-users", "active-users", "users", "currentusers"]),
          successfulConnections: this.firstNumber(entry, ["successful-connections", "connection-successes", "success-count"]),
          failedConnections: this.firstNumber(entry, ["failed-connections", "connection-failures", "failure-count"]),
          loginEvents: this.firstNumber(entry, ["login-events", "logins", "login-count"]),
          logoutEvents: this.firstNumber(entry, ["logout-events", "logouts", "logout-count"]),
          ipsecTunnels: this.firstNumber(entry, ["ipsec-tunnels", "ipsec-users"]),
          sslTunnels: this.firstNumber(entry, ["ssl-tunnels", "ssl-users"]),
          tunnelSetupMilliseconds: this.firstNumber(entry, ["tunnel-setup-ms", "connection-time-ms", "setup-time-ms"]),
          clientVersions: this.firstText(entry, ["client-versions", "app-versions", "versions"]) || undefined,
        };
      })
      .filter(item => Boolean(item.gateway));
  }

  private async op(command: string | readonly string[], operationId: string): Promise<XmlRecord> {
    const candidates = Array.isArray(command) ? [...command] : [command];
    const cached = this.compatibility.xmlOperations[operationId]?.variant;
    const ordered = [...new Set(cached && candidates.includes(cached) ? [cached, ...candidates] : candidates)];
    let lastError: PanOsApiError | undefined;
    for (const candidate of ordered) {
      try {
        const result = await this.request({ type: "op", cmd: candidate });
        this.compatibility.xmlOperations[operationId] = {
          status: "supported", variant: candidate, checkedAt: this.now(),
        };
        return result;
      } catch (error) {
        lastError = error instanceof PanOsApiError
          ? error
          : new PanOsApiError(error instanceof Error ? error.message : String(error));
        if (this.classify(lastError) !== "unsupported") break;
      }
    }
    const category = this.classify(lastError);
    this.compatibility.xmlOperations[operationId] = {
      status: category === "unsupported"
        ? "unsupported"
        : ["authentication", "permissions"].includes(category) ? "denied" : "unknown",
      checkedAt: this.now(),
      errorCategory: category,
      message: lastError?.message,
    };
    throw lastError || new PanOsApiError(`PAN-OS XML operation ${operationId} failed`);
  }

  private classify(error?: PanOsApiError): PanOsCompatibilityErrorCategory {
    if (error?.httpStatus === 401) return "authentication";
    if (error?.httpStatus === 403) return "permissions";
    if (error?.httpStatus === 408 || error?.httpStatus === 429 || (error?.httpStatus || 0) >= 500) return "transient";
    if (error?.httpStatus === 400 || error?.httpStatus === 404 || ["3", "5", "7", "17"].includes(error?.apiCode || "")) return "unsupported";
    if (error?.message.includes("malformed XML") || error?.message.includes("missing result")) return "malformed";
    return "unknown";
  }

  private now(): number {
    return Math.floor(Date.now() / 1000);
  }

  private async request(parameters: Record<string, string>): Promise<XmlRecord> {
    let authenticationHeaders: Record<string, string>;
    try {
      authenticationHeaders = panOsAuthenticationHeaders(this.taskInfo.data);
    } catch (error) {
      if (error instanceof PanOsAuthenticationError) throw new PanOsApiError(error.message, 401);
      throw error;
    }

    const query = new URLSearchParams(parameters);
    const url = `${this.baseUrl}?${query.toString()}`;
    const headers = { Accept: "application/xml", ...authenticationHeaders };
    const request = describeRequest(RequestMethod.GET, url, headers);
    const started = Date.now();
    let response;
    let attempt = 0;
    for (; ; attempt++) {
      const attemptStarted = Date.now();
      response = await this.apiLimit(() => this.serviceClient.apiTest(url, RequestMethod.GET, headers));
      if (!this.isTransientStatus(response.statusCode) || attempt >= PALO_ALTO_API_TRANSIENT_RETRIES) break;
      this.logger.debug(`PAN-OS XML request ${request} -> attempt ${attempt + 1}: HTTP ${response.statusCode ?? "-"}`
        + `${response.error ? ` (${response.error})` : ""} after ${formatDuration(elapsed(attemptStarted))}, `
        + `retrying in ${PALO_ALTO_API_RETRY_DELAY_MS} ms`, DEBUG_REQUESTS);
      await this.retryDelay();
    }
    const body = String(response.message || "");
    const logResponse = (outcome: string): void => {
      this.logger.debug(
        `PAN-OS XML request ${request} -> ${outcome}, HTTP ${response.statusCode ?? "-"}`
        + `${response.error ? `, transport error: ${response.error}` : ""}, `
        + `${formatBytes(Buffer.byteLength(body))}, ${formatDuration(elapsed(started))}`
        + (attempt ? `, ${attempt + 1} attempts` : ""),
        DEBUG_REQUESTS
      );
      this.logger.debug(`PAN-OS XML ${parameters.type} response: ${body}`, DEBUG_BODIES);
    };
    let parsed: XmlRecord;
    try {
      parsed = this.record(this.parser.parse(body), "XML response");
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      logResponse("malformed XML");
      throw new PanOsApiError(`PAN-OS returned malformed XML (${response.statusCode || "no HTTP status"}): ${detail}`, response.statusCode);
    }

    const envelope = this.record(parsed.response, "response");
    const apiStatus = this.text(envelope.status);
    const apiCode = this.text(envelope.code);
    if ((response.statusCode || 0) < 200 || (response.statusCode || 0) >= 300 || apiStatus !== "success") {
      const message = this.errorMessage(envelope) || response.error || `PAN-OS API request failed`;
      logResponse(`${apiStatus || "failed"}${apiCode ? ` (API code ${apiCode})` : ""}: ${message}`);
      throw new PanOsApiError(
        `${message} (HTTP ${response.statusCode || "unknown"}, API code ${apiCode || "unknown"})`,
        response.statusCode,
        apiCode
      );
    }

    logResponse("success");
    const result = envelope.result;
    if (result && typeof result === "object" && !Array.isArray(result)) return result as XmlRecord;
    if (result !== undefined && result !== null) return { "#text": result };
    throw new PanOsApiError("PAN-OS XML response is missing result");
  }

  private isTransientStatus(statusCode?: number): boolean {
    return statusCode === 408 || statusCode === 429 || (statusCode || 0) >= 500;
  }

  private retryDelay(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, PALO_ALTO_API_RETRY_DELAY_MS));
  }

  private errorMessage(envelope: XmlRecord): string {
    const msg = envelope.msg;
    if (typeof msg === "string") return msg;
    if (!msg || typeof msg !== "object") return "";
    const line = (msg as XmlRecord).line;
    if (Array.isArray(line))
      return line
        .map(value => this.text(value))
        .filter(Boolean)
        .join("; ");
    return this.text(line);
  }

  private record(value: unknown, label: string): XmlRecord {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new PanOsApiError(`PAN-OS XML response is missing ${label}`);
    }
    return value as XmlRecord;
  }

  private text(value: unknown): string {
    if (value === null || value === undefined) return "";
    return String(value);
  }

  private number(value: unknown): number | undefined {
    if (value === null || value === undefined || value === "") return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private entries(value: unknown): XmlRecord[] {
    if (Array.isArray(value)) {
      return value.filter(item => item && typeof item === "object") as XmlRecord[];
    }
    if (value && typeof value === "object") return [value as XmlRecord];
    return [];
  }

  private containerEntries(value: unknown): XmlRecord[] {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    return this.entries((value as XmlRecord).entry);
  }

  private interfaceFromEntry(entry: XmlRecord, fallbackName = ""): PanOsInterface {
    const name = this.firstText(entry, ["name"]) || fallbackName;
    const rawVsys = this.firstText(entry, ["vsys", "virtual-system"]);
    return {
      name,
      vsys: this.normalizeVsys(rawVsys),
      zone: this.firstText(entry, ["zone"]),
      kind: this.interfaceKind(name, this.firstText(entry, ["type", "mode"])),
      state: this.firstText(entry, ["state", "status"]),
      speedMbps: this.firstNumber(entry, ["speed"]),
      duplex: this.firstText(entry, ["duplex"]),
      mac: this.firstText(entry, ["mac", "mac-address"]),
      ip: this.firstText(entry, ["ip"]),
      aggregateGroup: this.firstText(entry, ["aggregate-group", "aggregate-interface", "ae-group"]) || undefined,
    };
  }

  private vpnFlowsFromText(value: string): PanOsVpnFlow[] {
    const rows: PanOsVpnFlow[] = [];
    let pending: string[] = [];
    let nameIndex = 1;
    let stateIndex = 2;
    let monitorIndex = 3;
    const statePattern = /^(?:active|inactive|inactiv|init|up|down)$/i;
    const interfacePattern = /^tunnel[.]\d+$/i;

    for (const rawLine of String(value || "").split(/\r?\n/)) {
      const tokens = rawLine.trim().split(/\s+/).filter(Boolean);
      if (!tokens.length) continue;
      if (tokens[0].toLowerCase() === "id" && tokens.includes("name") && tokens.includes("state")) {
        nameIndex = tokens.indexOf("name");
        stateIndex = tokens.indexOf("state");
        monitorIndex = tokens.indexOf("monitor");
        pending = [];
        continue;
      }
      if (/^\d+$/.test(tokens[0])) pending = tokens;
      else if (pending.length && /^\s/.test(rawLine) && !/^-+$/.test(tokens[0])) pending.push(...tokens);
      else { pending = []; continue; }

      const tunnelInterface = pending.find(token => interfacePattern.test(token));
      if (tunnelInterface) {
        if (pending[nameIndex] && statePattern.test(pending[stateIndex] || "")) {
          rows.push({ name: pending[nameIndex], state: pending[stateIndex],
            monitor: monitorIndex >= 0 ? pending[monitorIndex] : undefined, tunnelInterface });
        }
        pending = [];
      }
    }
    return rows;
  }

  private normalizeVsys(value: string): string {
    const normalized = String(value || "").trim();
    if (!normalized) return "shared";
    return /^\d+$/.test(normalized) ? `vsys${normalized}` : normalized;
  }

  private logicalInterfaceName(name: string): boolean {
    return name.includes(".") || /^(ae|aggregate|tunnel|vlan|loopback)/i.test(name);
  }

  private monitorableInterface(name: string): boolean {
    const normalized = String(name || "").trim();
    if (!normalized) return false;
    return !/^(?:ha\d(?:[-/].*)?|hsci|vlan|loopback(?:[.].*)?|tunnel)$/i.test(normalized);
  }

  private interfaceKind(name: string, rawKind: string): PanOsInterface["kind"] {
    const kind = String(rawKind || "").toLowerCase();
    // ae1.100 is a subinterface despite its aggregate-looking name.
    if (kind === "aggregate") return "aggregate";
    if (kind === "tunnel") return "tunnel";
    if (kind === "vlan") return "vlan";
    if (kind === "physical") return "physical";
    if (/^tunnel[.]/i.test(name)) return "tunnel";
    if (name.includes(".") || /^vlan[.]/i.test(name)) return "vlan";
    if (/^ae\d/i.test(name)) return "aggregate";
    return "physical";
  }

  private averageNumbers(value: unknown): number | undefined {
    const numbers = this.collectNumbers(value);
    return numbers.length ? numbers.reduce((sum, item) => sum + item, 0) / numbers.length : undefined;
  }

  private collectNumbers(value: unknown): number[] {
    if (value === undefined || value === null || value === "") return [];
    if (typeof value !== "object") {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? [parsed] : [];
    }
    if (Array.isArray(value)) return value.flatMap(item => this.collectNumbers(item));
    const record = value as XmlRecord;
    if (record.value !== undefined) return this.collectNumbers(record.value);
    return Object.values(record).flatMap(item => this.collectNumbers(item));
  }

  private sumDirectNumbers(value: unknown): number | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const values = Object.values(value as XmlRecord)
      .map(item => this.number(item))
      .filter((item): item is number => item !== undefined);
    return values.length ? values.reduce((sum, item) => sum + item, 0) : undefined;
  }

  private sumNumbersByKeys(value: unknown, keys: string[]): number | undefined {
    const expected = new Set(keys.map(key => key.toLowerCase()));
    const values: number[] = [];
    const visit = (item: unknown): void => {
      if (!item || typeof item !== "object") return;
      if (Array.isArray(item)) {
        item.forEach(visit);
        return;
      }
      for (const [key, child] of Object.entries(item as XmlRecord)) {
        if (expected.has(key.toLowerCase())) {
          const parsed = this.number(child);
          if (parsed !== undefined) values.push(parsed);
        } else {
          visit(child);
        }
      }
    };
    visit(value);
    return values.length ? values.reduce((sum, item) => sum + item, 0) : undefined;
  }

  private routeRecords(value: unknown): XmlRecord[] {
    if (!value || typeof value !== "object") return [];
    if (Array.isArray(value)) return value.flatMap(item => this.routeRecords(item));
    const record = value as XmlRecord;
    if (["destination", "prefix", "network"].some(key => record[key] !== undefined)) return [record];
    return Object.values(record).flatMap(item => this.routeRecords(item));
  }

  private childRecord(result: XmlRecord, key: string): XmlRecord {
    const child = result[key];
    return child && typeof child === "object" && !Array.isArray(child) ? child as XmlRecord : result;
  }

  private domainEntries(result: XmlRecord, key: string): XmlRecord[] {
    const container = this.childRecord(result, key);
    const direct = this.entries(container.entry);
    return direct.length ? direct : this.findEntries(container);
  }

  private findEntries(value: unknown): XmlRecord[] {
    if (!value || typeof value !== "object") return [];
    if (Array.isArray(value)) return value.flatMap(item => this.findEntries(item));
    const record = value as XmlRecord;
    const direct = this.entries(record.entry);
    if (direct.length) return direct;
    return Object.values(record).flatMap(item => this.findEntries(item));
  }

  private firstText(record: XmlRecord, keys: string[]): string {
    const value = this.findValue(record, new Set(keys.map(key => key.toLowerCase())));
    return this.text(value);
  }

  private firstNumber(record: XmlRecord, keys: string[]): number | undefined {
    return this.number(this.findValue(record, new Set(keys.map(key => key.toLowerCase()))));
  }

  private findValue(value: unknown, keys: Set<string>): unknown {
    if (!value || typeof value !== "object") return undefined;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = this.findValue(item, keys);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    const record = value as XmlRecord;
    for (const [key, item] of Object.entries(record)) {
      if (keys.has(key.toLowerCase()) && item !== undefined && item !== null && item !== "") return item;
    }
    for (const item of Object.values(record)) {
      const found = this.findValue(item, keys);
      if (found !== undefined) return found;
    }
    return undefined;
  }
}
