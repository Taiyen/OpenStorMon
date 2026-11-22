import type { Architecture } from '@dto/architecture.dto';
import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import type {
  PanOsFetchedData,
  PanOsHaMember,
  PanOsHardwareSensor,
  PanOsInterface,
  PanOsInterfaceConfig,
  PanOsInterfaceCounters,
} from '../Types';
import type {
  PaloAltoConfiguration,
  PaloAltoHealthRow,
  PaloAltoPerformance,
  PaloAltoProcessorContext,
  PaloAltoStatus,
} from './ProcessorTypes';

export abstract class BaseProcessor {
  constructor(protected readonly context: PaloAltoProcessorContext) {}

  protected get hostcfgId(): string { return this.context.hostcfgId; }
  protected get hostalias(): string { return this.context.hostalias; }
  protected get timestamp(): number { return this.context.timestamp; }
  protected get counters() { return this.context.counters; }
  protected get previousHaTracking() { return this.context.previousHaTracking; }
  protected get previousConfigurationTracking() { return this.context.previousConfigurationTracking; }

  protected interfaceMetrics(item: PanOsInterface, current: PanOsInterfaceCounters): Record<string, number | undefined> {
    const id = this.interfaceId(item);
    const dataIn = this.counters.rate(id, 'ibytes', current.ibytes);
    const dataOut = this.counters.rate(id, 'obytes', current.obytes);
    const bitsIn = dataIn === undefined ? undefined : dataIn * 8;
    const bitsOut = dataOut === undefined ? undefined : dataOut * 8;
    const packetsIn = this.counters.rate(id, 'ipackets', current.ipackets);
    const packetsOut = this.counters.rate(id, 'opackets', current.opackets);
    const capacityMbps = item.speedMbps || item.parentSpeedMbps;
    const capacity = capacityMbps ? capacityMbps * 1_000_000 : undefined;
    return {
      bits_data_in: bitsIn,
      bits_data_out: bitsOut,
      data_in: dataIn,
      data_out: dataOut,
      utilization_in: bitsIn !== undefined && capacity ? (bitsIn / capacity) * 100 : undefined,
      utilization_out: bitsOut !== undefined && capacity ? (bitsOut / capacity) * 100 : undefined,
      unicast_pkts_in: packetsIn,
      unicast_pkts_out: packetsOut,
      error_in: this.counters.rate(id, 'ierrors', current.ierrors),
      error_out: this.counters.rate(id, 'oerrors', current.oerrors),
      discards_in: this.counters.rate(id, 'idrops', current.idrops),
      discards_out: this.counters.rate(id, 'odrops', current.odrops),
    };
  }

  protected addPerf(performance: PaloAltoPerformance, subsystem: string, itemId: string, values: Record<string, number | undefined>): void {
    const metrics = Object.fromEntries(
      Object.entries(values).filter((entry): entry is [string, number] => entry[1] !== undefined && Number.isFinite(entry[1]))
    );
    if (!Object.keys(metrics).length) return;
    if (!performance[subsystem]) performance[subsystem] = {};
    if (!performance[subsystem][itemId]) performance[subsystem][itemId] = {};
    performance[subsystem][itemId][String(this.timestamp)] = metrics;
  }

  protected addHealth(rows: PaloAltoHealthRow[], configuration: PaloAltoConfiguration, itemId: string, label: string, status: PaloAltoStatus, reason: string): void {
    rows.push({ item_id: itemId, label, type: 'health', status, data: reason });
    configuration[itemId] = { label, type: 'health', status, data: reason };
  }

  protected interfaceId(item: PanOsInterface): string {
    return ObjectHierarchyHelper.interfaceItemId(this.hostcfgId, item.vsys, item.name, item.kind);
  }

  protected scopedNode(subsystem: string, scope: string, name: string, deviceId: string, label = name): Architecture {
    const parents = [deviceId];
    if (scope && scope !== 'shared') parents.push(ObjectHierarchyHelper.vsysItemId(this.hostcfgId, scope));
    return {
      item_id: ObjectHierarchyHelper.scopedItemId(this.hostcfgId, subsystem, scope, name),
      label, hw_type: 'paloalto', subsystem, object_id: `${scope}:${name}`, parents, hostcfg_id: this.hostcfgId,
    } as Architecture;
  }

  protected deviceChildNode(subsystem: string, name: string, deviceId: string): Architecture {
    return {
      item_id: ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, subsystem, name),
      label: name, hw_type: 'paloalto', subsystem, object_id: name, parents: [deviceId], hostcfg_id: this.hostcfgId,
    } as Architecture;
  }

  protected interfaceSubsystem(kind: string): string {
    if (kind === 'aggregate') return 'portchannel';
    if (kind === 'vlan') return 'vlan';
    if (kind === 'tunnel') return 'tunnel';
    return 'physical';
  }

  protected effectiveInterfaces(data: PanOsFetchedData): PanOsInterface[] {
    const result = new Map<string, PanOsInterface>();
    for (const item of data.interfaces) {
      const config = this.interfaceConfiguration(data, item);
      const vsys = config?.vsys || item.vsys;
      result.set(`${vsys}:${item.name}`, {
        ...item,
        vsys,
        kind: config?.kind || item.kind,
        zone: item.zone || this.zoneForInterface(data, vsys, item.name),
        ip: item.ip || (config?.ipAddresses || []).join(', '),
        aggregateGroup: config?.aggregateGroup || item.aggregateGroup,
        parentInterface: config?.parentInterface || item.parentInterface,
      });
    }
    for (const config of data.inventory?.interfaces || []) {
      const key = `${config.vsys}:${config.name}`;
      if (result.has(key)) continue;
      result.set(key, {
        name: config.name,
        vsys: config.vsys,
        zone: this.zoneForInterface(data, config.vsys, config.name),
        kind: config.kind,
        state: 'unknown',
        duplex: '',
        mac: '',
        ip: config.ipAddresses.join(', '),
        aggregateGroup: config.aggregateGroup,
        parentInterface: config.parentInterface,
      });
    }
    for (const item of result.values()) {
      if (item.kind === 'tunnel') {
        if (data.issues.some(issue => issue.domain === 'interfaces')) item.state = 'unknown';
        if (this.stateIsUnknown(item.state)) {
          const uniqueInterface = [...result.values()].filter(candidate => candidate.name === item.name).length === 1;
          Object.assign(item, this.tunnelInterfaceState(data, item, uniqueInterface));
        }
      }
      if (item.kind !== 'vlan' || item.speedMbps !== undefined) continue;
      const config = this.interfaceConfiguration(data, item);
      if (config?.interfaceType !== 'subinterface' || !config.parentInterface) continue;
      item.parentSpeedMbps = result.get(`${item.vsys}:${config.parentInterface}`)?.speedMbps;
    }
    return [...result.values()];
  }

  private tunnelInterfaceState(data: PanOsFetchedData, item: PanOsInterface, uniqueInterface: boolean): Pick<PanOsInterface, 'state' | 'stateReason'> {
    const flows = uniqueInterface && !data.issues.some(issue => issue.domain === 'vpnFlow')
      ? (data.vpnFlows || []).filter(flow => flow.tunnelInterface === item.name) : [];
    if (flows.length) {
      const monitors = flows.map(flow => String(flow.monitor || '').trim().toLowerCase());
      // IPsec SA state and tunnel-interface monitoring are independent in PAN-OS.
      if (monitors.every(state => state === 'off' || state === 'up')) {
        return { state: 'up', stateReason: monitors.every(state => state === 'off')
          ? 'Tunnel monitoring is disabled; IPsec connectivity is reported separately'
          : 'Tunnel monitor is up' };
      }
      if (monitors.every(state => state === 'down')) return { state: 'down', stateReason: 'Tunnel monitor is down' };
      return { state: 'unknown', stateReason: 'Tunnel monitor state is unavailable or inconsistent' };
    }
    const configs = this.currentIpsecConfigurations(data).filter(config =>
      config.vsys === item.vsys && config.tunnelInterface === item.name
    );
    if (configs.length && configs.every(config => config.disabled === true)) {
      return { state: 'unknown', stateReason: 'Associated IPsec tunnels are administratively disabled; interface state is unavailable' };
    }
    if (configs.length && configs.every(config => config.disabled !== true && config.monitorEnabled === false)) {
      return { state: 'up', stateReason: 'Tunnel monitoring is disabled in configuration; IPsec connectivity is reported separately' };
    }
    return { state: 'unknown', stateReason: 'Tunnel interface state is unavailable; no conclusive tunnel monitoring data' };
  }

  protected currentIpsecConfigurations(data: PanOsFetchedData): NonNullable<PanOsFetchedData['inventory']>['ipsecTunnels'] {
    const issues = data.inventory?.issues || [];
    if (data.issues.some(issue => issue.domain === 'inventory') && !issues.length) return [];
    return (data.inventory?.ipsecTunnels || []).filter(config => !issues.some(issue =>
      /(?:^|\/)(?:inventory|IPSecTunnels|VirtualSystems)$/i.test(issue.resource)
      && (!issue.scope || issue.scope === 'device' || issue.scope === config.vsys)
    ));
  }

  protected canonicalInterfaceMetrics<T extends {
    item: PanOsInterface;
    subsystem: string;
    metrics: Record<string, number | undefined>;
  }>(items: T[], allowTunnelFallback: boolean): T[] {
    const nonTunnel = items.filter(item => item.subsystem !== 'tunnel');
    const candidates = nonTunnel.length || !allowTunnelFallback
      ? nonTunnel
      : items.filter(item => item.subsystem === 'tunnel');
    const names = new Set(candidates.map(item => item.item.name));
    return candidates.filter(({ item, subsystem }) => {
      if (subsystem === 'physical' && item.aggregateGroup && names.has(item.aggregateGroup)) return false;
      if (subsystem === 'vlan' && item.parentInterface && names.has(item.parentInterface)) return false;
      return true;
    });
  }

  /** Rule counts for the device; undefined when the hit counts could not be read (no false zero). */
  protected policySummary(data: PanOsFetchedData): { total: number; unused: number; hits: number } | undefined {
    if (data.issues.some(issue => issue.domain === 'policyStatistics')) return undefined;
    return {
      total: data.policyStatistics.length,
      unused: data.policyStatistics.filter(policy => policy.hitCount === 0).length,
      hits: data.policyStatistics.reduce((sum, policy) => sum + (policy.hitCount || 0), 0),
    };
  }

  /** Sensors with a reading; presence-only ones (fan tray, power supply) feed device health only. */
  protected sensorObjects(data: PanOsFetchedData): PanOsHardwareSensor[] {
    return data.hardware.filter(sensor => !sensor.presenceOnly);
  }

  protected sensorCategory(sensor: PanOsHardwareSensor): 'temperature' | 'fan' | 'power' | 'voltage' | 'other' {
    const type = (sensor.type || '').toLowerCase();
    if (type === 'temperature' || type === 'fan' || type === 'power' || type === 'voltage' || type === 'other') return type;
    const raw = [sensor.type, sensor.name].filter(Boolean).join(' ').toLowerCase();
    const unit = (sensor.unit || '').toLowerCase();
    if (raw.includes('temp') || raw.includes('thermal') || ['c', '°c', 'celsius'].includes(unit)) return 'temperature';
    if (raw.includes('fan')) return 'fan';
    if (raw.includes('power') || raw.includes('psu')) return 'power';
    if (raw.includes('volt')) return 'voltage';
    return 'other';
  }

  protected vsysNames(data: PanOsFetchedData, interfaces: PanOsInterface[]): string[] {
    return [...new Set([
      ...interfaces.map(item => item.vsys),
      ...data.vpnTunnels.map(item => item.vsys),
      ...data.routingPeers.map(item => item.vsys),
      ...data.natPools.map(item => item.vsys),
      ...data.policyStatistics.map(item => item.vsys),
      ...(data.inventory?.vsys || []).map(item => item.name),
    ])].filter(Boolean).sort();
  }

  protected zoneForInterface(data: PanOsFetchedData, vsys: string, interfaceName: string): string {
    return data.inventory?.zones.find(zone => zone.vsys === vsys && zone.interfaces.includes(interfaceName))?.name || '';
  }

  protected virtualRouterForInterface(data: PanOsFetchedData, vsys: string, interfaceName: string): string {
    return data.inventory?.virtualRouters.find(router => router.vsys === vsys && router.interfaces.includes(interfaceName))?.name || '';
  }

  protected vpnIsUp(state: string): boolean {
    return ['active', 'up', 'established'].includes(String(state || '').toLowerCase());
  }

  protected stateIsUnknown(state: string): boolean {
    return ['', 'unknown', 'n/a', 'not-available'].includes(String(state || '').trim().toLowerCase());
  }

  protected haMemberOk(member: PanOsHaMember): boolean {
    const state = String(member.state || '').trim().toLowerCase();
    if (!new Set(['active', 'passive', 'active-primary', 'active-secondary']).has(state)) return false;
    const sync = String(member.runningSync || '').trim().toLowerCase();
    if (!sync) return true;
    return !/not.?synchron|out.?of.?sync|unknown|failed|failure|error|^(no|false)$/.test(sync);
  }

  protected haMemberActive(state: string): boolean {
    return ['active', 'active-primary', 'active-secondary'].includes(String(state || '').trim().toLowerCase());
  }

  protected haMemberActiveValue(state: string): number | undefined {
    const normalized = String(state || '').trim().toLowerCase();
    if (['active', 'active-primary', 'active-secondary'].includes(normalized)) return 1;
    if (['passive', 'passive-primary', 'passive-secondary'].includes(normalized)) return 0;
    return undefined;
  }

  protected haMemberReachable(state: string): boolean | undefined {
    const normalized = String(state || '').trim().toLowerCase();
    if (!normalized || this.stateIsUnknown(normalized)) return undefined;
    if (['active', 'passive', 'active-primary', 'active-secondary', 'passive-primary', 'passive-secondary'].includes(normalized)) return true;
    if (['down', 'failed', 'failure', 'unreachable', 'disconnected'].includes(normalized)) return false;
    return undefined;
  }

  protected routingPeerIsUp(protocol: string, state: string): boolean {
    const normalizedProtocol = String(protocol || '').trim().toLowerCase();
    const normalizedState = String(state || '').trim().toLowerCase();
    if (normalizedProtocol === 'bgp') return normalizedState === 'established';
    if (normalizedProtocol === 'ospf') return normalizedState === 'full' || normalizedState.startsWith('full/');
    return ['established', 'full', 'up'].includes(normalizedState);
  }

  protected haMemberSynchronized(value: string): boolean | undefined {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return undefined;
    if (/not.?synchron|out.?of.?sync|unknown|failed|failure|error|^(no|false)$/.test(normalized)) return false;
    return /synchron|in.?sync|running|^(yes|true|ok)$/.test(normalized) ? true : undefined;
  }

  protected haLinkMetric(name: string): string | undefined {
    const normalized = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return new Set(['ha1', 'ha1_backup', 'ha2', 'ha2_backup', 'ha3', 'ha4', 'ha4_backup']).has(normalized)
      ? `${normalized}_link_up`
      : undefined;
  }

  protected vpnOperationalState(vpn: PanOsFetchedData['vpnTunnels'][number]): string {
    return !this.stateIsUnknown(vpn.state) ? vpn.state : vpn.ipsecState || vpn.state;
  }

  protected interfaceConfiguration(data: PanOsFetchedData, item: PanOsInterface): PanOsInterfaceConfig | undefined {
    const candidates = (data.inventory?.interfaces || []).filter(candidate => candidate.name === item.name);
    const exact = candidates.find(candidate => candidate.vsys === item.vsys);
    if (exact) return exact;
    if (candidates.length === 1) return candidates[0];
    const importedVsys = data.inventory?.vsys.filter(vsys => vsys.importedInterfaces.includes(item.name)) || [];
    if (importedVsys.length !== 1) return undefined;
    return candidates.find(candidate => candidate.vsys === importedVsys[0].name);
  }

  protected interfaceTypeLabel(config: PanOsInterfaceConfig | undefined, fallbackKind: string): string {
    if (config?.interfaceType === 'subinterface') {
      return config.parentKind === 'aggregate'
        ? 'Aggregate Ethernet subinterface'
        : config.parentKind === 'physical' ? 'Ethernet subinterface' : 'Subinterface';
    }
    if (config?.interfaceType === 'aggregate' || fallbackKind === 'aggregate') return 'Aggregate Ethernet';
    if (config?.interfaceType === 'vlan') return 'VLAN interface';
    if (config?.interfaceType === 'tunnel' || fallbackKind === 'tunnel') return 'Tunnel interface';
    return fallbackKind === 'physical' ? 'Ethernet interface' : fallbackKind;
  }

  protected max(values: Array<number | undefined>): number | undefined {
    const available = values.filter((value): value is number => value !== undefined);
    return available.length ? Math.max(...available) : undefined;
  }

  protected sum(values: Array<number | undefined>): number | undefined {
    const available = values.filter((value): value is number => value !== undefined);
    return available.length ? available.reduce((sum, value) => sum + value, 0) : undefined;
  }

  protected stateOk(value: string): boolean {
    return ['active', 'connected', 'established', 'full', 'installed', 'ok', 'running', 'synchronized', 'up', 'valid', 'success']
      .includes(String(value || '').trim().toLowerCase());
  }

  protected daysUntil(value?: string): number | undefined {
    if (!value) return undefined;
    const timestamp = Date.parse(value.trim().replace(/^(\d{4})\/(\d{2})\/(\d{2})/, '$1-$2-$3'));
    return Number.isFinite(timestamp) ? (timestamp - this.timestamp * 1000) / 86_400_000 : undefined;
  }

  protected textNumber(value?: number): string { return value === undefined ? '' : String(value); }

  protected formatDuration(seconds?: number): string {
    if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
    const total = Math.floor(seconds);
    const days = Math.floor(total / 86_400);
    const hours = Math.floor((total % 86_400) / 3_600);
    const minutes = Math.floor((total % 3_600) / 60);
    const parts: string[] = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    parts.push(`${minutes}m`);
    return parts.join(' ');
  }

  protected formatUptime(value: string): string {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const seconds = raw.match(/^(\d+(?:\.\d+)?)\s*seconds?$/i);
    if (seconds) return this.formatDuration(Number(seconds[1]));
    const clock = raw.match(/^(?:(\d+)\s+days?,?\s*)?(\d+):(\d+):(\d+)$/i);
    if (!clock) return raw;
    return this.formatDuration(Number(clock[1] || 0) * 86_400 + Number(clock[2]) * 3_600 + Number(clock[3]) * 60 + Number(clock[4]));
  }

  protected contentAgeDays(value?: string): number | undefined {
    if (!value || ['unknown', 'n/a', '0'].includes(value.trim().toLowerCase())) return undefined;
    const timestamp = Date.parse(value.trim().replace(/^(\d{4})\/(\d{2})\/(\d{2})/, '$1-$2-$3'));
    return Number.isFinite(timestamp) ? Math.max(0, (this.timestamp * 1000 - timestamp) / 86_400_000) : undefined;
  }

  protected ageSeconds(value?: string): number | undefined {
    if (!value) return undefined;
    const timestamp = Date.parse(value.trim().replace(/^(\d{4})\/(\d{2})\/(\d{2})/, '$1-$2-$3'));
    return Number.isFinite(timestamp) ? Math.max(0, this.timestamp - timestamp / 1000) : undefined;
  }
}
