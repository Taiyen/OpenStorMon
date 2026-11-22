import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { DataAvailability, ServiceClient } from "../ts-modules/ServiceClient";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { HealthStatusItem } from "@dto/healthStatus.dto";
import { STATUS } from "@const/healthStatus.constants";
import {
  DEBUG_REQUESTS, JUNIPER_FETCH_INTERVAL_SECONDS, JUNIPER_SLOW_FETCH_RATIO,
  elapsed, formatBytes, formatDuration,
} from "./helpers/DebugLog";
import { JunosRpcClient, RpcParams, RpcResponse } from "./helpers/JunosRpcClient";
import {
  chassisSerial, extractText, isPhysicalPortName, masterRouteEngine, parseJunosVersion, perReElements,
} from "./helpers/JunosXml";

export interface BaseProps {
  hostcfg_id: string;
  hostalias: string;
  microservice: string;
  debug: string;
  apiHost: string;
  apiUsername: string;
  apiPassword: string;
  apiPort: number;
  proto: string;
}

export interface TaskInfo {
  jwt: string;
  task: string;
  data: BaseProps;
}

interface ArchitectureData {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  parents: string[];
  hostcfg_id: string;
  //interfaces?: ArchItemInterface[];
}

/**
 * Per-fetch snapshot of cumulative counters (packets/errors/discards),
 * persisted between task runs via serviceClient.getData()/saveData() so
 * the next run can compute a rate from the delta. `timestamp` is unix
 * seconds of the fetch that produced these counter values.
 */
interface CounterSnapshot {
  timestamp: number;
  values: Record<string, Record<string, number>>;
}

export class FetchTask extends Task {
  private serviceClient: ServiceClient;
  private logger: ServiceLogger;
  private architecture: ArchitectureData[] = [];
  private technology = "juniper";
  private deviceId: string;

  // Junos REST API client (shared with TestTask); its stats feed collectSummary().
  private rpc: JunosRpcClient;
  // The connection probe's get-software-information reply, reused by
  // collectSoftwareInformation instead of requesting it a second time.
  private softwareReply?: RpcResponse;

  // VLAN L3 interfaces (irb.N / vlan.N) by unit name (see collectL3Unit()).
  private l3Units: Record<string, {
    admin_status: string;
    operational_status: string;
    ip_address?: string;
    counters: Record<string, number | undefined>;
  }> = {};

  // Port channel -> LACP members not collecting/distributing (see collectLacpInformation()).
  private lacpInactiveMembers: Record<string, string[]> = {};

  // Counter-rate cycle state (see counterRate()).
  private previousCounters: CounterSnapshot | null = null;
  private currentCounterValues: Record<string, Record<string, number>> = {};
  private counterTimestamp = 0;


  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    let conf: Record<string, Record<string, string[]>> = {};
    let perf = {};

    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as BaseProps,
    };

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true, // colored output
      taskInfo.data.debug
    );
    this.logger = logger;
    logger.debug(`Task data: ${JSON.stringify({ ...taskInfo.data, apiPassword: '***' })}`, DEBUG_REQUESTS);

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.rpc = new JunosRpcClient(taskInfo.data, logger);
    const fetchStarted = Date.now();
    await this.serviceClient.startJob();
    logger.info(`Fetch started (debug=${taskInfo.data.debug || 0})`);

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;
    let connected = false;

    try {
      // Connection probe — report reachability/auth before collecting, and
      // stop here on failure instead of parsing empty RPC replies.
      const connectionStarted = Date.now();
      const conn = await this.testConnection();
      this.softwareReply = conn.response;
      connected = conn.ok;
      logger.info(`Connection: ${conn.ok ? 'ok' : 'failed'} – ${conn.message} (${formatDuration(elapsed(connectionStarted))})`);
      await this.serviceClient.isConnected(conn.ok, conn.message);
      if (!conn.ok) {
        logger.error(`${taskInfo.data.hostalias} ${conn.message}`);
        await this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
        return;
      }

      this.deviceId = this.deviceItemId();

      // Restore last run's counter baseline so counterRate() can compute
      // deltas; each task run is a separate one-shot invocation, so this
      // baseline has to be persisted server-side rather than in memory.
      this.counterTimestamp = Math.floor(Date.now() / 1000);
      const previousSaved = (await this.serviceClient.getData()) as { counters?: CounterSnapshot; } | null;
      this.previousCounters = previousSaved?.counters ?? null;
      logger.debug(this.previousCounters
        ? `Collector state loaded (counter baseline of ${Object.keys(this.previousCounters.values ?? {}).length} items, `
          + `${formatBytes(Buffer.byteLength(JSON.stringify(previousSaved)))}, `
          + `${this.counterTimestamp - this.previousCounters.timestamp} s old)`
        : 'No collector state saved yet; counter rates start with the next run', DEBUG_REQUESTS);


      // collect all conf/perf data, extend existing datastructures
      await this.collectChassisInventory(conf, perf);

      // Not parsed from any endpoint — the host xormon uses to reach the
      // device. Junos doesn't expose a clean "management IP" via
      // get-chassis-inventory/get-interface-information without parsing
      // per-logical-interface addresses, which we don't collect.
      conf['device'][this.deviceId]['ip_address'] = (this.data.data as BaseProps).apiHost;

      await this.collectSoftwareInformation(conf, perf);
      await this.collectRouteEngineInformation(conf, perf);
      await this.collectInterfaceInformation(conf, perf);
      await this.collectLacpInformation(conf);
      await this.collectVlanInformation(conf, perf);
      // LAN topology (after interfaces: neighbors are attached to the collected ports)
      await this.collectLldpLocalInfo(conf);
      await this.collectLldpNeighbors(conf);
      await this.collectSnmpLocation(conf);
      this.setPortCounts(conf);
      logger.info(this.collectSummary(conf));

      await this.architectureFromConf(conf);
      await this.requireSuccessfulSave('architecture', this.serviceClient.saveArchitecture(this.architecture),
        `${this.architecture.length} nodes`);

      const healthStatus = this.buildHealthStatus(conf);
      await this.requireSuccessfulSave('health status', this.serviceClient.saveStatus(healthStatus),
        `${healthStatus.length} rows`);

      const confData = this.configurationFromConf(conf);
      await this.requireSuccessfulSave('configuration', this.serviceClient.saveConfJSON(confData),
        `${Object.keys(confData).length} items`);

      const perfData = this.performanceFromPerf(perf);
      const perfItems = Object.values<any>(perfData[this.technology])
        .reduce((sum, items) => sum + Object.keys(items).length, 0);
      await this.requireSuccessfulSave('performance', this.serviceClient.saveJSON2(perfData), `${perfItems} items`);

      // Persist this run's raw counters as next run's baseline — only once
      // everything above saved, so a failed run doesn't advance the baseline.
      const collectorState = {
        counters: {
          timestamp: this.counterTimestamp,
          values: this.currentCounterValues
        } as CounterSnapshot,
      };
      await this.requireSuccessfulSave('collector state', this.serviceClient.saveData(collectorState),
        formatBytes(Buffer.byteLength(JSON.stringify(collectorState))));

      status = JOB_STATUS.successful;
      await this.serviceClient.hasData(DataAvailability.Yes, 'Juniper data collected');
    } catch (error) {
      logger.error(`${taskInfo.data.hostalias} fetch failed: ${error?.message ?? error}`);
      // A failure after the connection was verified doesn't change the reported connection.
      if (!connected) {
        await this.serviceClient.isConnected(false, `${error?.message ?? error}`);
      }
      await this.serviceClient.hasData(DataAvailability.No, `Data collection failed: ${error?.message ?? error}`);
    } finally {
      // Before endJob(): it closes the logger streams.
      const durationMs = elapsed(fetchStarted);
      logger.info(`Fetch finished: ${status} in ${formatDuration(durationMs)}`);
      if (durationMs > JUNIPER_FETCH_INTERVAL_SECONDS * 1000 * JUNIPER_SLOW_FETCH_RATIO) {
        logger.info(`WARNING: the fetch took ${formatDuration(durationMs)}, more than `
          + `${Math.round(JUNIPER_SLOW_FETCH_RATIO * 100)} % of the ${JUNIPER_FETCH_INTERVAL_SECONDS / 60} min fetch interval`);
      }
      await this.serviceClient.endJob(status);
      this.client.shutdown();
    }
  }

  /**
   * One info line after collection: items per subsystem and what the RPC
   * requests cost, e.g. `Collected: physical 48, portchannel 2, vlan 12,
   * LLDP neighbors 5 (8 RPC requests, 1.4 MB, skipped: get-lldp-local-info)`.
   */
  private collectSummary(conf): string {
    const counts = ['physical', 'portchannel', 'vlan']
      .map(subsystem => `${subsystem} ${Object.keys(conf[subsystem] ?? {}).length}`);
    const neighbors = Object.values<any>(conf['physical'] ?? {}).filter(port => port['lldp_neighbor_mac'] || port['lldp_neighbor_port']).length;
    const { requests, bytes, skipped } = this.rpc.stats;
    return `Collected: ${counts.join(', ')}, LLDP neighbors ${neighbors} `
      + `(${requests} RPC requests, ${formatBytes(bytes)}${skipped.length ? `, skipped: ${skipped.join(', ')}` : ''})`;
  }


  /**
   * Awaits a save, logs its HTTP status and throws unless it's 2xx, so a
   * failed save ends the job as error instead of successful (same as the
   * f5loadbalancer/paloalto collectors).
   */
  private async requireSuccessfulSave(
    label: string,
    operation: Promise<{ statusCode?: number; error?: unknown; message?: unknown; }>,
    summary?: string,
  ): Promise<void> {
    const started = Date.now();
    const result = await operation;
    const details = [summary, formatDuration(elapsed(started))].filter(Boolean).join(', ');
    this.logger.info(`save ${label}: HTTP ${result?.statusCode ?? 'unknown'} (${details})`);
    if (typeof result?.statusCode === 'number' && UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      return;
    }
    const detail = result?.error || result?.message || 'missing response status';
    throw new Error(`Failed to save ${label}: ${String(detail)} (HTTP ${result?.statusCode ?? 'unknown'})`);
  }

  private async architectureFromConf(conf): Promise<void> {
    const chassisItemId = this.deviceId;
    this.architecture.push({
      item_id: chassisItemId,
      label: this.data.data.hostalias,
      hw_type: this.technology,
      subsystem: "device",
      parents: [],
      hostcfg_id: this.data.data.hostcfg_id,
    });
    for (const ifaceName of Object.keys(conf["portchannel"] ?? {})) {
      this.architecture.push({
        item_id: this.interfaceItemId("portchannel", ifaceName),
        label: ifaceName,
        hw_type: this.technology,
        subsystem: "portchannel",
        parents: [chassisItemId],
        hostcfg_id: this.data.data.hostcfg_id,
      });
    }
    for (const ifaceName of Object.keys(conf["vlan"] ?? {})) {
      this.architecture.push({
        item_id: this.interfaceItemId("vlan", ifaceName),
        label: ifaceName,
        hw_type: this.technology,
        subsystem: "vlan",
        parents: [chassisItemId],
        hostcfg_id: this.data.data.hostcfg_id,
      });
    }
    // Ports: parents are the device + the port channel the port is a member of.
    for (const [ifaceName, port] of Object.entries<any>(conf["physical"] ?? {})) {
      const portchannel = port["portchannel"];
      this.architecture.push({
        item_id: this.portItemId(ifaceName),
        label: ifaceName,
        hw_type: this.technology,
        subsystem: "physical",
        parents: portchannel && conf["portchannel"]?.[portchannel]
          ? [chassisItemId, this.interfaceItemId("portchannel", portchannel)]
          : [chassisItemId],
        hostcfg_id: this.data.data.hostcfg_id,
      });
    }
  }

  /**
   * Re-keys conf (subsystem -> item -> props) into the item_id -> props
   * shape expected by saveConfJSON, using the same item_ids as the architecture.
   */
  private configurationFromConf(conf): Record<string, any> {
    const chassisItemId = this.deviceId;
    const configuration: Record<string, any> = {
      [chassisItemId]: conf["device"][this.deviceId],
    };

    for (const ifaceName of Object.keys(conf["physical"] ?? {})) {
      configuration[this.portItemId(ifaceName)] = conf["physical"][ifaceName];
    }
    for (const ifaceName of Object.keys(conf["portchannel"] ?? {})) {
      configuration[this.interfaceItemId("portchannel", ifaceName)] = conf["portchannel"][ifaceName];
    }
    for (const vlanName of Object.keys(conf["vlan"] ?? {})) {
      configuration[this.interfaceItemId("vlan", vlanName)] = conf["vlan"][vlanName];
    }

    return configuration;
  }

  /**
   * Wraps perf (subsystem -> item_id -> metric -> value) into the
   * hw_type -> subsystem -> item_id -> timestamp -> metric shape expected by saveJSON2.
   */
  private performanceFromPerf(perf): Record<string, any> {
    const timestamp = this.counterTimestamp;

    const subsystems: Record<string, any> = {};
    for (const subsystem of Object.keys(perf)) {
      if (!Object.keys(perf[subsystem]).length) {
        continue; // e.g. no port channels on this device
      }
      subsystems[subsystem] = {};
      for (const itemId of Object.keys(perf[subsystem])) {
        subsystems[subsystem][itemId] = {
          [timestamp]: perf[subsystem][itemId],
        };
      }
    }

    return { [this.technology]: subsystems };
  }

  /**
   * One HealthStatusItem per port, port channel and VLAN, plus the device itself —
   * a per-item status array rather than a single aggregated value. There's no separate route_engine
   * item (its data is folded onto the device item, see
   * collectRouteEngineInformation), so the Route Engine status is the
   * device's own status (see routeEngineHealth). Interfaces are rated by
   * linkHealth: admin-up but down is WARNING for ports and VLAN L3 interfaces,
   * CRITICAL for port channels; an empty or unexpected state is UNKNOWN.
   * The device's own status does not roll up port statuses (one unconnected
   * port must not flag the device).
   */
  private buildHealthStatus(conf): HealthStatusItem[] {
    const statuses: HealthStatusItem[] = [];
    // `data` below is a plain string (the raw Status Reason text), not the
    // `object` HealthStatusItem.data is typed as. `as unknown as HealthStatusItem`
    // is a trick to get past that type mismatch, not a real fix — the actual
    // fix would be widening HealthStatusItem.data in common/healthStatus.dto.ts.

    const push = (itemId: string, label: string, health: { status: string; reason?: string; }) =>
      statuses.push({
        item_id: itemId,
        label,
        status: health.status,
        ...(health.reason ? { data: health.reason } : {}),
      } as unknown as HealthStatusItem);

    // Ports: admin-up but down is WARNING (also an unused switch port).
    for (const [ifaceName, iface] of Object.entries<any>(conf['physical'] ?? {})) {
      push(this.portItemId(ifaceName), ifaceName, this.linkHealth(iface, STATUS.WARNING));
    }

    // Port channels: admin-up but down is CRITICAL (the whole bundle is down);
    // LACP members not collecting/distributing is WARNING (reduced capacity).
    for (const [ifaceName, portchannel] of Object.entries<any>(conf['portchannel'] ?? {})) {
      const link = this.linkHealth(portchannel, STATUS.CRITICAL);
      const inactive = this.lacpInactiveMembers[ifaceName] ?? [];
      const health = link.status === STATUS.OK && inactive.length
        ? { status: STATUS.WARNING, reason: `LACP members not collecting/distributing: ${inactive.join(', ')}` }
        : link;
      push(this.interfaceItemId('portchannel', ifaceName), ifaceName, health);
    }

    // VLANs: rated by their L3 interface (irb.N / vlan.N); a pure L2 VLAN
    // (no L3 interface) has no state of its own and is OK.
    for (const [vlanName, vlan] of Object.entries<any>(conf['vlan'] ?? {})) {
      const health = vlan['l3_interface'] && vlan['admin_status'] !== undefined
        ? this.linkHealth(vlan, STATUS.WARNING, `L3 interface ${vlan['l3_interface']}`)
        : { status: STATUS.OK };
      push(this.interfaceItemId('vlan', vlanName), vlanName, health);
    }

    // Device status reflects the device itself (Route Engine) only — a down
    // port is reported on its own port row and must not degrade the device.
    push(this.deviceId, this.data.data.hostalias, this.routeEngineHealth(conf['device']?.[this.deviceId]?.['status']));

    return statuses;
  }

  /**
   * Health of an interface from its admin/operational status: administratively
   * down = OK (intentionally disabled), admin-up and up = OK, admin-up and down =
   * `downStatus`, anything else (empty or unexpected value) = UNKNOWN.
   */
  private linkHealth(iface: any, downStatus: string, label = 'Admin up'): { status: string; reason?: string; } {
    const admin = String(iface?.['admin_status'] ?? '').toLowerCase();
    const oper = String(iface?.['operational_status'] ?? '').toLowerCase();
    if (admin === 'down') {
      return { status: STATUS.OK };
    }
    if (admin === 'up' && oper === 'up') {
      return { status: STATUS.OK };
    }
    if (admin === 'up' && oper === 'down') {
      return { status: downStatus, reason: `${label}, operationally down` };
    }
    return {
      status: STATUS.UNKNOWN,
      reason: `Unknown state (admin: ${iface?.['admin_status'] ?? 'n/a'}, operational: ${iface?.['operational_status'] ?? 'n/a'})`,
    };
  }

  /**
   * Device health from the (master) Routing Engine status: OK = OK; Testing /
   * Present (booting, or not fully up) = WARNING; Failed / Absent = CRITICAL;
   * missing or unexpected = UNKNOWN.
   */
  private routeEngineHealth(rawStatus: any): { status: string; reason?: string; } {
    const status = String(rawStatus ?? '').toLowerCase();
    if (status === 'ok') {
      return { status: STATUS.OK };
    }
    const reason = `Route Engine status: ${rawStatus ?? 'n/a'}`;
    if (status === 'testing' || status === 'present') {
      return { status: STATUS.WARNING, reason };
    }
    if (status === 'failed' || status === 'absent') {
      return { status: STATUS.CRITICAL, reason };
    }
    return { status: STATUS.UNKNOWN, reason };
  }

  /**
   * - serial number
   */
  private async collectChassisInventory(conf, perf): Promise<void> {
    this.logger.debug("collectChassisInventory", DEBUG_REQUESTS);

    let data = await this.APIFetchRPC('get-chassis-inventory');
    // SRX cluster / Virtual Chassis: the first node's (node0 / member0) chassis.
    // Serial is informational only (item_id doesn't depend on it).
    const inventory = perReElements(data, 'chassis-inventory')[0]?.node;
    conf['device'] ??= {};
    conf['device'][this.deviceId] ??= {};
    conf['device'][this.deviceId]['serial'] = chassisSerial(inventory);
  }

  /**
   * Converts a cumulative counter (packets/errors/discards) into a
   * per-second rate, using the previous run's snapshot in
   * `this.previousCounters`. Returns null when there's no baseline yet,
   * the counter rolled over (device reboot/interface reset), or the
   * previous sample is stale (more than 400s old, e.g. a missed cycle) —
   * a gap on the graph beats a misleading spike or an average smeared
   * over a longer, unknown window. Always records `current` into
   * `this.currentCounterValues` as this run's baseline for next time.
   */
  private counterRate(itemId: string, metric: string, current: number | null | undefined): number | null {
    if (current == null || !Number.isFinite(current)) {
      return null;
    }
    this.currentCounterValues[itemId] ??= {};
    this.currentCounterValues[itemId][metric] = current;

    const prev = this.previousCounters?.values?.[itemId]?.[metric];
    if (typeof prev !== 'number') {
      return null;
    }

    const dt = this.counterTimestamp - this.previousCounters.timestamp;
    if (dt <= 0 || dt > 400) {
      return null;
    }
    if (current < prev) {
      // Counter reset (interface flap/device reboot) rather than a real drop.
      return null;
    }
    return (current - prev) / dt;
  }

  /**
   * Phys interface: conf + perf Data, IO
   */
  private async collectInterfaceInformation(conf, perf): Promise<void> {
    this.logger.debug("collectInterfaceInformation", DEBUG_REQUESTS);

    // Without `extensive` (or at least `detail`) Junos only returns the
    // input/output bps/pps gauges in <traffic-statistics> — no byte/packet
    // counters and no <input-error-list>/<output-error-list>, so every rate
    // below would be empty.
    let data = await this.APIFetchRPC('get-interface-information', 'xml', { extensive: true });

    const interfaceInformation = this.requireReplyElement(
      data?.["rpc-reply"]?.["interface-information"]?.[0], 'get-interface-information', 'interface-information');
    const physicalInterfaces: any[] = interfaceInformation["physical-interface"] ?? [];

    const confRawGovern: Record<string, string> = {
      'name': 'name',
      'admin_status': 'admin-status',
      'operational_status': 'oper-status',
      //'speed': 'speed', // computed below into bits/sec instead of copied as Junos's raw "1000mbps" string
      'mac_address': 'current-physical-address',
      'hardware_physical_address': 'hardware-physical-address',
    };

    // Junos only exposes these as cumulative since-boot counters; run
    // through counterRate() to turn them into per-second rates. data_in/
    // data_out are computed from the input-bytes/output-bytes counters,
    // rather than from Junos's own input-bps/output-bps gauge.
    const perfCounterGovern: Record<string, string> = {
      'data_in': 'input-bytes',
      'data_out': 'output-bytes',
      //-> below computed bits_data_in/bits_data_out
      'unicast_pkts_in': 'input-packets',
      'unicast_pkts_out': 'output-packets',
      'error_in': 'input-errors',
      'error_out': 'output-errors',
      'discards_in': 'input-discards',
      'discards_out': 'output-drops',
    };

    conf['physical'] ??= {};
    perf['physical'] ??= {};
    conf['portchannel'] ??= {};
    perf['portchannel'] ??= {};
    const skipped: string[] = [];
    for (const physicalInterface of physicalInterfaces) {
      const ifaceName = String(this.extractText(physicalInterface['name']?.[0]) ?? '');
      // Junos also lists aggregates (ae, reth), irb/vlan and internal pseudo
      // interfaces (lo0, fxp0, em0, gre, lsi, ...) as <physical-interface>.
      // Real front-panel ports become 'physical' items, aggregates
      // 'portchannel' items; the rest is dropped. Aggregates carry their
      // members' traffic, so only 'physical' goes into the device rollup below.
      const subsystem = this.isPhysicalPortName(ifaceName) ? 'physical'
        : this.isPortchannelName(ifaceName) ? 'portchannel'
          : undefined;
      // irb (ELS) / vlan (legacy EX) are not items themselves; their logical
      // units (irb.10, vlan.20) are VLAN L3 interfaces, kept for collectVlanInformation.
      if (ifaceName === 'irb' || ifaceName === 'vlan') {
        for (const unit of physicalInterface['logical-interface'] ?? []) {
          this.collectL3Unit(unit);
        }
      }
      if (!subsystem) {
        skipped.push(ifaceName);
        continue;
      }
      const ifaceItemId = this.interfaceItemId(subsystem, ifaceName);

      conf[subsystem][ifaceName] = {};
      for (const saveName of Object.keys(confRawGovern)) {
        const rawName = confRawGovern[saveName];
        conf[subsystem][ifaceName][saveName] = this.extractText(physicalInterface[rawName]?.[0]);
      }

      // LAG membership: a member port's logical unit is in the "aenet" family,
      // naming its bundle ("ae0.0"). Works for static LAGs too, unlike LACP.
      if (subsystem === 'physical') {
        const bundle = (physicalInterface['logical-interface'] ?? [])
          .flatMap((unit: any) => unit?.['address-family'] ?? [])
          .filter((family: any) => this.extractText(family?.['address-family-name']?.[0]) === 'aenet')
          .map((family: any) => this.extractText(family?.['ae-bundle-name']?.[0]))
          .find((name: any) => name);
        if (bundle) {
          conf['physical'][ifaceName]['portchannel'] = String(bundle).replace(/\.\d+$/, '');
        }
      }

      // Junos reports speed as a string like "1000mbps"; save it as a plain
      // bits/sec number instead so the Port configuration table (whose
      // 'speed' column is typed as metricTypes.network_speed, unit
      // bits_per_second) renders it as a number with a unit rather than raw text.
      // An autonegotiating port reports <speed>Auto</speed>; its actual speed is
      // the negotiated link-partner speed (e.g. "1000 Mbps", extensive output
      // only, present once negotiation completed).
      const rawSpeed = this.extractText(physicalInterface['speed']?.[0]);
      const negotiatedSpeed = this.extractText(
        physicalInterface['ethernet-autonegotiation']?.[0]?.['link-partner-speed']?.[0]);
      const speedBitsPerSec = this.parseSpeedBitsPerSec(rawSpeed) ?? this.parseSpeedBitsPerSec(negotiatedSpeed);
      conf[subsystem][ifaceName]['speed'] = speedBitsPerSec;

      // Drives the LAN heatmap's port eligibility filter (Heatmap.ts isLanHeatmapEligiblePort):
      // link up -> 'used'.
      conf[subsystem][ifaceName]['working_state'] =
        conf[subsystem][ifaceName]['admin_status'] === 'up' && conf[subsystem][ifaceName]['operational_status'] === 'up'
          ? 'used'
          : 'unused';

      const perfSource = {
        ...physicalInterface["traffic-statistics"]?.[0],
        ...physicalInterface["input-error-list"]?.[0],
        ...physicalInterface["output-error-list"]?.[0],
      };

      perf[subsystem][ifaceItemId] = {};
      for (const perfName of Object.keys(perfCounterGovern)) {
        const rawName = perfCounterGovern[perfName];
        const rawValue = this.extractText(perfSource?.[rawName]?.[0]);
        perf[subsystem][ifaceItemId][perfName] = this.counterRate(ifaceItemId, perfName, Number(rawValue));
      }

      // data_in/data_out are bytes/sec; bits_data_in/out are the same rate in bits/sec.
      // counterRate() returns null (not 0) when there's no rate yet — don't
      // let Number(null) === 0 coerce that into a false zero-throughput reading.
      const rawDataIn = perf[subsystem][ifaceItemId]['data_in'];
      const rawDataOut = perf[subsystem][ifaceItemId]['data_out'];
      const dataIn = rawDataIn == null ? undefined : Number(rawDataIn);
      const dataOut = rawDataOut == null ? undefined : Number(rawDataOut);
      const bitsDataIn = dataIn !== undefined && Number.isFinite(dataIn) ? dataIn * 8 : undefined;
      const bitsDataOut = dataOut !== undefined && Number.isFinite(dataOut) ? dataOut * 8 : undefined;
      perf[subsystem][ifaceItemId]['bits_data_in'] = bitsDataIn;
      perf[subsystem][ifaceItemId]['bits_data_out'] = bitsDataOut;

      // utilization% = bits/sec ÷ link speed in bits/sec (speedBitsPerSec, computed above).
      if (speedBitsPerSec) {
        perf[subsystem][ifaceItemId]['utilization_in'] = bitsDataIn !== undefined ? (bitsDataIn / speedBitsPerSec) * 100 : undefined;
        perf[subsystem][ifaceItemId]['utilization_out'] = bitsDataOut !== undefined ? (bitsDataOut / speedBitsPerSec) * 100 : undefined;
      }
    }
    if (skipped.length) {
      this.logger.debug(`collectInterfaceInformation: skipped non-port interfaces: ${skipped.join(', ')}`, DEBUG_REQUESTS);
    }

    // Port channel members and how many of them carry traffic (link up). LACP
    // bundles get a precise count from collectLacpInformation, which overrides this.
    for (const [portchannelName, portchannel] of Object.entries<any>(conf['portchannel'])) {
      const members = Object.entries<any>(conf['physical'])
        .filter(([, port]) => port['portchannel'] === portchannelName);
      portchannel['members'] = members.map(([name]) => name).join(', ');
      portchannel['working_member_count'] = members.filter(([, port]) => port['working_state'] === 'used').length;
    }

    // Roll interface totals up onto the device item: the fleet-wide LAN
    // "Data"/"Packet" pages (no item_id) aggregate by device-level items,
    // not ports, so the device needs its own copy of these sums.
    const rollupFields = [
      'bits_data_in', 'bits_data_out',
      'data_in', 'data_out',
      'unicast_pkts_in', 'unicast_pkts_out',
      'error_in', 'error_out',
      'discards_in', 'discards_out',
    ];
    perf['device'] ??= {};
    perf['device'][this.deviceId] ??= {};

    for (const field of rollupFields) {
      let sum = 0;
      let hasValue = false;

      for (const ifaceItemId of Object.keys(perf['physical'])) {
        const rawValue = perf['physical'][ifaceItemId][field];
        if (rawValue == null) continue; // counterRate() null = no rate yet, not a real 0
        const value = Number(rawValue);
        if (Number.isFinite(value)) {
          sum += value;
          hasValue = true;
        }
      }

      if (hasValue) {
        perf['device'][this.deviceId][field] = sum;
      }
    }

    //console.dir(physicalInterfaces, { depth: null });
  }

  /**
   * One irb.N / vlan.N logical unit from get-interface-information: status,
   * first IPv4 address and its cumulative traffic counters (a logical unit has
   * bytes/packets only, no error lists). collectVlanInformation attaches it to
   * the VLAN bound to it.
   */
  private collectL3Unit(unit: any): void {
    const unitName = this.extractText(unit?.['name']?.[0]);
    if (!unitName) {
      return;
    }
    // Logical unit flags: iff-up = up, iff-down = administratively disabled.
    // An empty <if-config-flags/> parses to '' rather than an object.
    const rawFlags = unit?.['if-config-flags']?.[0];
    const flags = rawFlags && typeof rawFlags === 'object' ? rawFlags : {};
    const ipv4 = (unit?.['address-family'] ?? [])
      .filter((family: any) => this.extractText(family?.['address-family-name']?.[0]) === 'inet')
      .flatMap((family: any) => family?.['interface-address'] ?? [])
      .map((address: any) => this.extractText(address?.['ifa-local']?.[0]))
      .find((address: any) => address);
    const traffic = unit?.['traffic-statistics']?.[0] ?? {};
    const counter = (element: string) => {
      const value = this.extractText(traffic[element]?.[0]);
      return this.isNumeric(value) ? Number(value) : undefined;
    };

    this.l3Units[unitName] = {
      admin_status: 'iff-down' in flags ? 'down' : 'up',
      operational_status: 'iff-up' in flags ? 'up' : 'down',
      ip_address: ipv4,
      counters: {
        'input-bytes': counter('input-bytes'),
        'output-bytes': counter('output-bytes'),
        'input-packets': counter('input-packets'),
        'output-packets': counter('output-packets'),
      },
    };
  }

  /**
   * VLANs from get-vlan-information (extensive): one 'vlan' item per VLAN with
   * its tag, member ports and L3 interface (irb.N / vlan.N). A VLAN with an L3
   * interface also gets that unit's status, IP address and traffic rates
   * (collected by collectInterfaceInformation). Member ports get
   * 'vlan_id_list' / 'vlan_name_list', like the other LAN types' ports.
   * Two reply formats: ELS switches (l2ng-l2ald-vlan-instance-group, l2ng-l2rtb-*)
   * and legacy EX (vlan, vlan-*). Optional like LLDP: routers and firewalls
   * without Ethernet switching don't support this RPC.
   */
  private async collectVlanInformation(conf, perf): Promise<void> {
    this.logger.debug("collectVlanInformation", DEBUG_REQUESTS);

    const data = await this.optionalRPC('get-vlan-information', 'VLAN information', { extensive: true });
    if (!data) {
      return;
    }

    const vlanInformation = data?.['rpc-reply']?.['vlan-information']?.[0];
    const els = vlanInformation?.['l2ng-l2ald-vlan-instance-group'];
    const vlans: any[] = els ?? vlanInformation?.['vlan'] ?? [];
    const field = (node: any, elsName: string, legacyName: string): string | undefined =>
      this.extractText(this.findElement(node, els ? elsName : legacyName)) || undefined;

    conf['vlan'] ??= {};
    perf['vlan'] ??= {};
    for (const node of vlans) {
      const name = field(node, 'l2ng-l2rtb-vlan-name', 'vlan-name');
      if (!name) {
        continue;
      }
      // Legacy EX reports an untagged VLAN (e.g. "default") with tag 0.
      const tag = field(node, 'l2ng-l2rtb-vlan-tag', 'vlan-tag');
      const vlanId = tag && tag !== '0' ? tag : undefined;
      // ELS: routing instance name ("default-switch"); legacy vlan-instance is only a numeric index.
      const instance = els ? field(node, 'l2ng-l2rtb-name', '') : undefined;
      // "vlan.20 (UP)" on legacy EX -> "vlan.20"
      const l3Interface = field(node, 'l2ng-l2rtb-vlan-l3-interface', 'vlan-l3-interface')?.split(/\s+/)[0];
      // "ge-0/0/1.0*" (* = active member) -> "ge-0/0/1"; legacy EX lists "None" for no members.
      const members = [...new Set(
        this.findElements(node, els ? 'l2ng-l2rtb-vlan-member-interface' : 'vlan-member-interface')
          .map(member => this.stripUnit(String(this.extractText(member) ?? '').replace(/\*$/, '').trim()))
          .filter(member => member && member !== 'None'),
      )];

      const vlan: Record<string, any> = {
        name,
        vlan_id: vlanId,
        routing_instance: instance,
        members: members.join(', '),
        l3_interface: l3Interface,
      };
      conf['vlan'][name] = vlan;

      for (const member of members) {
        const port = conf['physical']?.[member] ?? conf['portchannel']?.[member];
        if (port) {
          port['vlan_id_list'] = [port['vlan_id_list'], vlanId].filter(Boolean).join(' ') || undefined;
          port['vlan_name_list'] = [port['vlan_name_list'], name].filter(Boolean).join(' ');
        }
      }

      const l3 = l3Interface ? this.l3Units[l3Interface] : undefined;
      if (!l3) {
        continue;
      }
      vlan['admin_status'] = l3.admin_status;
      vlan['operational_status'] = l3.operational_status;
      vlan['ip_address'] = l3.ip_address;

      const itemId = this.interfaceItemId('vlan', name);
      const dataIn = this.counterRate(itemId, 'data_in', l3.counters['input-bytes']);
      const dataOut = this.counterRate(itemId, 'data_out', l3.counters['output-bytes']);
      perf['vlan'][itemId] = {
        data_in: dataIn,
        data_out: dataOut,
        bits_data_in: dataIn == null ? undefined : dataIn * 8,
        bits_data_out: dataOut == null ? undefined : dataOut * 8,
        unicast_pkts_in: this.counterRate(itemId, 'unicast_pkts_in', l3.counters['input-packets']),
        unicast_pkts_out: this.counterRate(itemId, 'unicast_pkts_out', l3.counters['output-packets']),
      };
    }
  }

  /** First element named `name` anywhere below `node` (xml2js shape), e.g. a field nested in vlan-detail. */
  private findElement(node: any, name: string): any {
    return this.findElements(node, name)[0];
  }

  /** All elements named `name` anywhere below `node` (xml2js shape). */
  private findElements(node: any, name: string): any[] {
    if (!node || typeof node !== 'object') {
      return [];
    }
    const found: any[] = [];
    for (const [key, value] of Object.entries(node)) {
      if (key === '$') {
        continue;
      }
      for (const child of Array.isArray(value) ? value : [value]) {
        if (key === name) {
          found.push(child);
        } else {
          found.push(...this.findElements(child, name));
        }
      }
    }
    return found;
  }

  /**
   * LACP state of the port channels found by collectInterfaceInformation:
   * 'lacp' / 'lacp_mode' (actor activity), members (adds any not already known
   * from the aenet family) and 'working_member_count' = members whose LACP
   * mux state is collecting + distributing. Members that aren't are kept for
   * the port channel's health status row.
   * Skipped when there are no port channels; optional like LLDP, since a
   * static LAG has no LACP and the fetch must not fail because of it.
   */
  private async collectLacpInformation(conf): Promise<void> {
    this.logger.debug("collectLacpInformation", DEBUG_REQUESTS);

    if (!Object.keys(conf['portchannel'] ?? {}).length) {
      return;
    }

    const data = await this.optionalRPC('get-lacp-interface-information', 'LACP information');
    if (!data) {
      return;
    }

    const text = (node: any, element: string): string | undefined =>
      this.extractText(node?.[element]?.[0]) || undefined;

    for (const lag of data?.['rpc-reply']?.['lacp-interface-information'] ?? []) {
      const aggregateName = text(lag?.['lag-lacp-header']?.[0], 'aggregate-name');
      const portchannel = conf['portchannel'][aggregateName];
      if (!portchannel) {
        continue;
      }

      // One lag-lacp-state per member and role (Actor = this device, Partner = the peer).
      const actors = (lag['lag-lacp-state'] ?? [])
        .filter((state: any) => String(text(state, 'lacp-role') ?? '').toLowerCase() === 'actor');
      const muxState: Record<string, string> = {};
      for (const protocol of lag['lag-lacp-protocol'] ?? []) {
        muxState[this.stripUnit(text(protocol, 'name'))] = String(text(protocol, 'lacp-mux-state') ?? '').toLowerCase();
      }

      const members: string[] = [];
      const working: string[] = [];
      for (const actor of actors) {
        const member = this.stripUnit(text(actor, 'name'));
        if (!member || members.includes(member)) {
          continue;
        }
        members.push(member);
        const isWorking = muxState[member] !== undefined
          ? muxState[member].includes('collecting distributing')
          : text(actor, 'lacp-collecting') === 'Yes' && text(actor, 'lacp-distributing') === 'Yes';
        if (isWorking) {
          working.push(member);
        }
        if (conf['physical'][member] && !conf['physical'][member]['portchannel']) {
          conf['physical'][member]['portchannel'] = aggregateName;
        }
      }

      const knownMembers = portchannel['members'] ? portchannel['members'].split(', ') : [];
      portchannel['members'] = [...new Set([...knownMembers, ...members])].join(', ');
      portchannel['lacp'] = 'enabled';
      portchannel['lacp_mode'] = [...new Set(actors.map((actor: any) => String(text(actor, 'lacp-activity') ?? '').toLowerCase()))]
        .filter(Boolean).join(', ') || undefined;
      portchannel['working_member_count'] = working.length;
      this.lacpInactiveMembers[aggregateName] = members.filter(member => !working.includes(member));
    }
  }

  /**
   * LAN topology, local side: the device's LLDP chassis ID as 'lldpLocChassisId'
   * — what LAN topology (Topology.getLanSwitches) matches other devices'
   * 'lldp_neighbor_mac' against to find this device.
   * LLDP is optional (not configured, or not supported on the platform), so a
   * failed RPC only skips topology data instead of failing the fetch.
   */
  private async collectLldpLocalInfo(conf): Promise<void> {
    this.logger.debug("collectLldpLocalInfo", DEBUG_REQUESTS);

    const data = await this.optionalRPC('get-lldp-local-info', 'LLDP local info (topology)');
    if (!data) {
      return;
    }

    const chassisId = this.extractText(data?.['rpc-reply']?.['lldp-local-info']?.[0]?.['lldp-local-chassis-id']?.[0]);
    if (chassisId) {
      conf['device'][this.deviceId]['lldpLocChassisId'] = this.normalizeChassisId(chassisId);
    }
  }

  /**
   * LAN topology, remote side: per port, the first LLDP neighbor as
   * 'lldp_neighbor_mac' (its chassis ID), 'lldp_neighbor_port' and
   * 'lldp_neighbor_name' — the same properties the other LAN collectors store,
   * read by Topology.getLanSwitches. Optional like collectLldpLocalInfo.
   */
  private async collectLldpNeighbors(conf): Promise<void> {
    this.logger.debug("collectLldpNeighbors", DEBUG_REQUESTS);

    const data = await this.optionalRPC('get-lldp-neighbors-information', 'LLDP neighbors (topology)');
    if (!data) {
      return;
    }

    const neighbors: any[] = data?.['rpc-reply']?.['lldp-neighbors-information']?.[0]?.['lldp-neighbor-information'] ?? [];
    const text = (neighbor: any, element: string): string | undefined =>
      this.extractText(neighbor?.[element]?.[0]) || undefined;

    for (const neighbor of neighbors) {
      // Newer switches report the port in lldp-local-port-id ("ge-0/0/0"), older
      // ones in lldp-local-interface with the unit ("ge-0/0/0.0").
      const localPort = this.stripUnit(text(neighbor, 'lldp-local-port-id') ?? text(neighbor, 'lldp-local-interface'));
      const port = conf['physical']?.[localPort];
      if (!port || port['lldp_neighbor_mac'] || port['lldp_neighbor_port']) {
        continue; // not a monitored port, or already has its first neighbor
      }

      // Remote port: the port ID when it is an interface name; otherwise (e.g.
      // Junos' default locally assigned ifIndex) the port description, which
      // carries the interface name. The brief output has the description only.
      const portIdSubtype = String(text(neighbor, 'lldp-remote-port-id-subtype') ?? '').toLowerCase();
      const remotePortId = text(neighbor, 'lldp-remote-port-id');
      const remotePort = portIdSubtype.startsWith('interface name') && remotePortId
        ? remotePortId
        : text(neighbor, 'lldp-remote-port-description') ?? remotePortId;

      const remoteChassisId = text(neighbor, 'lldp-remote-chassis-id');
      port['lldp_neighbor_mac'] = remoteChassisId ? this.normalizeChassisId(remoteChassisId) : undefined;
      port['lldp_neighbor_port'] = this.stripUnit(remotePort);
      port['lldp_neighbor_name'] = text(neighbor, 'lldp-remote-system-name');
    }
  }

  /**
   * Device 'sysLocation' (the SNMP system location, shown in the global LAN
   * Configuration's Switches table) from the device's own MIB-II value.
   * Optional: with SNMP not configured the RPC fails or the value is empty.
   */
  private async collectSnmpLocation(conf): Promise<void> {
    this.logger.debug("collectSnmpLocation", DEBUG_REQUESTS);

    const data = await this.optionalRPC('get-snmp-object', 'SNMP system location', { 'snmp-object-name': 'sysLocation.0' });
    if (!data) {
      return;
    }

    const objects: any[] = data?.['rpc-reply']?.['snmp-object-information']?.[0]?.['snmp-object'] ?? [];
    const location = objects.find(object => this.extractText(object?.['name']?.[0]) === 'sysLocation.0');
    conf['device'][this.deviceId]['sysLocation'] = this.extractText(location?.['object-value']?.[0]) || undefined;
  }

  /**
   * Device port counts for the global LAN Configuration's Switches table, from
   * the collected ports (same meaning as the other LAN collectors):
   * total_ports = physical ports, unused_ports = those not 'used' (admin or
   * link down), isl_ports = those with an LLDP neighbor — left out when the
   * LLDP neighbors RPC was skipped, so a missing LLDP isn't reported as 0.
   */
  private setPortCounts(conf): void {
    const ports = Object.values<any>(conf['physical'] ?? {});
    const device = conf['device'][this.deviceId];
    device['total_ports'] = ports.length;
    device['unused_ports'] = ports.filter(port => port['working_state'] !== 'used').length;
    device['isl_ports'] = this.rpc.stats.skipped.includes('get-lldp-neighbors-information')
      ? undefined
      : ports.filter(port => port['lldp_neighbor_mac'] || port['lldp_neighbor_port']).length;
  }

  /** Chassis ID in the form the other LAN collectors store it: lower-case, ':'-separated. */
  private normalizeChassisId(chassisId: string): string {
    return String(chassisId).trim().toLowerCase().replace(/\s+/g, ':');
  }

  /** "ge-0/0/1.0" -> "ge-0/0/1", "ae0.0" -> "ae0"; leaves other names (e.g. "Gi1/0/1") untouched. */
  private stripUnit(ifaceName: string | undefined): string | undefined {
    if (!ifaceName) {
      return ifaceName;
    }
    const base = ifaceName.replace(/\.\d+$/, '');
    return this.isPhysicalPortName(base) || this.isPortchannelName(base) ? base : ifaceName;
  }

  /**
   *
   */
  private async collectSoftwareInformation(conf, perf): Promise<void> {
    this.logger.debug("collectSoftwareInformation", DEBUG_REQUESTS);

    // Same RPC as the connection probe: reuse its reply instead of requesting it again.
    const data = this.softwareReply
      ? await this.rpc.parseReply('get-software-information', this.softwareReply)
      : await this.APIFetchRPC('get-software-information');

    // SRX cluster / Virtual Chassis reply once per node/member; the device item
    // takes the first one (node0 / member0) — host name, model and version.
    const softwareInformation = this.requireReplyElement(
      perReElements(data, 'software-information')[0]?.node, 'get-software-information', 'software-information');

    const confRawGovern: Record<string, string> = {
      'hostname': 'host-name',
      'model': 'product-model',
      'product_name': 'product-name',
    };

    for (const confName of Object.keys(confRawGovern)) {
      const rawName = confRawGovern[confName];
      conf["device"][this.deviceId][confName] = this.extractText(softwareInformation[rawName]?.[0]);
    }
    // Chassis model, upper-cased (e.g. "mx240" -> "MX240").
    const model = conf["device"][this.deviceId]['model'];
    conf["device"][this.deviceId]['model'] = typeof model === 'string' ? model.toUpperCase() : model;

    conf["device"][this.deviceId]['package_info'] = this.extractText(softwareInformation['package-information']?.[0]?.['name']?.[0]);

    const osVersion = this.parseJunosVersion(softwareInformation);
    conf["device"][this.deviceId]['os_version'] = osVersion;
    // Duplicated as 'version': the fleet-wide LAN configuration page
    // (server-nest/src/service/menu/menu/Lan.ts) reads that generic
    // property name off every vendor's device item — kept as a separate
    // key rather than renaming os_version, so the per-device page (which
    // uses os_version) and shared table naming don't have to be unified.
    conf["device"][this.deviceId]['version'] = osVersion;

    //console.dir(data, { depth: null });
  }

  /**
   *
   */
  private async collectRouteEngineInformation(conf, perf): Promise<void> {
    this.logger.debug("collectRouteEngineInformation", DEBUG_REQUESTS);

    let data = await this.APIFetchRPC('get-route-engine-information');

    // The master RE (of node0 / member0 on an SRX cluster / Virtual Chassis),
    // see JunosXml.masterRouteEngine; matches collectSoftwareInformation.
    this.requireReplyElement(perReElements(data, 'route-engine-information')[0]?.node,
      'get-route-engine-information', 'route-engine-information');
    const selected = masterRouteEngine(data);
    const routeEngineDetails = selected.re;
    if (selected.count > 1) {
      this.logger.debug(`collectRouteEngineInformation: ${selected.count} REs, using `
        + `${selected.reName ? `${selected.reName} ` : ''}slot ${this.extractText(routeEngineDetails?.['slot']?.[0]) ?? '-'}`, DEBUG_REQUESTS);
    }

    const confRawGovern: Record<string, string> = {
      'status': 'status',
      're_model': 'model', // Routing Engine model (e.g. RE-S-1800x4); the chassis 'model' comes from get-software-information
      'start_time': 'start-time',
      'up_time': 'up-time',
      'last_reboot_reason': 'last-reboot-reason',
    };

    const perfRawGovern: Record<string, string> = {
      //'memory_system_total': 'memory-system-total',
      //'memory_system_total_used': 'memory-system-total-used',
      'memory_used_percent': 'memory-system-total-util',
      //'memory_control_plane': 'memory-control-plane',
      //'memory_control_plane_used': 'memory-control-plane-used',
      //'memory_control_plane_util': 'memory-control-plane-util',
      //'memory_data_plane': 'memory-data-plane',
      //'memory_data_plane_used': 'memory-data-plane-used',
      //'memory_data_plane_util': 'memory-data-plane-util',
      'cpu_user': 'cpu-user',
      'cpu_background': 'cpu-background',
      'cpu_system': 'cpu-system',
      'cpu_interrupt': 'cpu-interrupt',
      'cpu_idle': 'cpu-idle',
    };

    conf['device'] ??= {};
    conf['device'][this.deviceId] ??= {};
    for (const confName of Object.keys(confRawGovern)) {
      const rawName = confRawGovern[confName];
      conf['device'][this.deviceId][confName] = this.extractText(routeEngineDetails?.[rawName]?.[0]);
    }

    // The element text is free-form and version dependent ("6 hours, 29 minutes,
    // 30 seconds", "2014-03-26 13:15:20 UTC"); the numeric value is in the
    // junos:seconds attribute. up_time is stored as whole days, like the other
    // LAN types ('Days up'); start_time as a unix timestamp.
    const upSeconds = this.junosSeconds(routeEngineDetails?.['up-time']?.[0]);
    conf['device'][this.deviceId]['up_time'] = upSeconds === undefined ? undefined : Math.floor(upSeconds / 86400);
    conf['device'][this.deviceId]['start_time'] = this.junosSeconds(routeEngineDetails?.['start-time']?.[0]);

    perf['device'] ??= {};
    perf['device'][this.deviceId] ??= {};
    // Perf values go to numeric columns: only finite numbers, anything else is no data.
    for (const perfName of Object.keys(perfRawGovern)) {
      const rawName = perfRawGovern[perfName];
      const value = this.extractText(routeEngineDetails?.[rawName]?.[0]);
      perf['device'][this.deviceId][perfName] = this.isNumeric(value) ? Number(value) : undefined;
      //console.log(perfName);
    }
    // Memory % differs by platform family: some report memory-system-total-util
    // (plus total/used), others only memory-dram-size + memory-buffer-utilization.
    // Fallbacks: total-util -> used/total*100 -> buffer-utilization.
    if (!this.isNumeric(perf['device'][this.deviceId]['memory_used_percent'])) {
      const memTotal = Number(this.extractText(routeEngineDetails?.['memory-system-total']?.[0]));
      const memUsed = Number(this.extractText(routeEngineDetails?.['memory-system-total-used']?.[0]));
      const bufferUtil = this.extractText(routeEngineDetails?.['memory-buffer-utilization']?.[0]);
      perf['device'][this.deviceId]['memory_used_percent'] =
        memTotal > 0 && Number.isFinite(memUsed)
          ? (memUsed / memTotal) * 100
          : this.isNumeric(bufferUtil) ? Number(bufferUtil) : undefined;
    }

    // Alongside the user/system/background/interrupt/idle breakdown, also
    // report a single CPU % usage figure (100 - idle), for pages that show
    // one CPU number rather than the full breakdown.
    // No cpu-idle (or a non-numeric one) means no data, not NaN.
    const cpuIdle = perf['device'][this.deviceId]['cpu_idle'];
    perf['device'][this.deviceId]['cpu_usage'] = this.isNumeric(cpuIdle) ? 100 - Number(cpuIdle) : undefined;

    //console.dir(data, { depth: null });
  }

  //
  //------------------------------------------------------------------
  //

  /**
   * item_id = full MD5 of `${hostcfg_id}|${subsystem}|${key}`: unique per hostcfg, independent of
   * the chassis serial (RMA, missing/duplicate serials) and of the '/' and '.'
   * characters in Junos interface names.
   */
  private hashItemId(subsystem: string, key: string = ''): string {
    return UtilityFunctions.createHashKeyLong(`${this.data.data.hostcfg_id}|${subsystem}|${key}`);
  }

  private deviceItemId(): string {
    return this.hashItemId('device');
  }

  private portItemId(ifaceName: string): string {
    return this.interfaceItemId('physical', ifaceName);
  }

  /** item_id of a 'physical', 'portchannel' or 'vlan' item. */
  private interfaceItemId(subsystem: string, ifaceName: string): string {
    return this.hashItemId(subsystem, ifaceName);
  }

  /**
   * xml2js parses an element with attributes (e.g. <start-time junos:seconds="...">text</start-time>)
   * into { _: 'text', $: { ... } } instead of a plain string. Unwrap that case; otherwise pass through.
   * Strings are trimmed: Junos XML often wraps text in newlines (<status>\nOK\n</status>).
   */
  private extractText(value: any): any {
    return extractText(value);
  }

  /**
   * Numeric junos:seconds attribute of an element (xml2js puts attributes under `$`), or undefined.
   * Some replies (seen in SRX cluster output) carry it without the namespace prefix.
   */
  private junosSeconds(value: any): number | undefined {
    const seconds = value?.['$']?.['junos:seconds'] ?? value?.['$']?.['seconds'];
    return this.isNumeric(seconds) ? Number(seconds) : undefined;
  }

  private isNumeric(value: any): boolean {
    return value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));
  }

  /** Junos version of a <software-information> element (see JunosXml.parseJunosVersion). */
  private parseJunosVersion(softwareInformation: any): string | undefined {
    return parseJunosVersion(softwareInformation);
  }

  /**
   * Real front-panel ports only, by Junos naming (type-fpc/pic/port), e.g.
   * ge-0/0/0, xe-1/2/3, et-0/0/48. Aggregates (ae, reth), irb/vlan and
   * internal/virtual interfaces don't match.
   */
  private isPhysicalPortName(ifaceName: string): boolean {
    return isPhysicalPortName(ifaceName);
  }

  /** Aggregated Ethernet bundles: ae0, ae12, ... and reth0 (SRX chassis cluster redundant Ethernet). */
  private isPortchannelName(ifaceName: string): boolean {
    return /^(ae|reth)\d+$/.test(ifaceName);
  }

  /** Parses a Junos speed string like "1000mbps" or "10gbps" into bits/sec. */
  private parseSpeedBitsPerSec(speed: string): number | undefined {
    const match = String(speed ?? '').match(/^([\d.]+)\s*(kbps|mbps|gbps|bps)?$/i);
    if (!match) {
      return undefined;
    }
    const multipliers: Record<string, number> = { bps: 1, kbps: 1e3, mbps: 1e6, gbps: 1e9 };
    return Number(match[1]) * multipliers[(match[2] ?? 'bps').toLowerCase()];
  }

  /** Connection probe (see JunosRpcClient.testConnection); its reply is reused for get-software-information. */
  private async testConnection() {
    return this.rpc.testConnection();
  }

  /** A checked, parsed RPC reply (see JunosRpcClient.fetch). */
  private async APIFetchRPC(procedure: string, format: 'xml' | 'json' = 'xml', params: RpcParams = {}) {
    return this.rpc.fetch(procedure, format, params);
  }

  /** Throws a descriptive error when an RPC reply lacks the element a collect* method needs. */
  private requireReplyElement<T>(value: T | undefined, procedure: string, element: string): T {
    if (value == null) {
      throw new Error(`${procedure}: reply has no <${element}>`);
    }
    return value;
  }

  /**
   * An RPC whose data is optional (LACP, VLAN, LLDP): returns undefined when it
   * fails — feature not configured or not supported on the platform — and logs
   * that on info level instead of failing the whole fetch.
   */
  private async optionalRPC(procedure: string, label: string, params: RpcParams = {}): Promise<any> {
    try {
      return await this.APIFetchRPC(procedure, 'xml', params);
    } catch (error) {
      this.rpc.stats.skipped.push(procedure);
      this.logger.info(`${label} not available, skipping: ${error?.message ?? error}`);
      return undefined;
    }
  }

}
