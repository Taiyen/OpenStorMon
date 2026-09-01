import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type HealthSubState,
  type PerformanceLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { FortigateFetchedData, FortigateProxySelector } from '../Types';

/**
 * VPN tunnel processor. Emits one ObjectItem per IPsec phase-2 selector
 * (proxyid pair). Health uses `proxyid.status` (`up`/`down`).
 *
 * SSL VPN sessions are intentionally NOT materialized as ObjectItems: the
 * per-user session list churns by design, so they would only add ephemeral,
 * non-actionable rows to search and health-status. Device-level SSL VPN state
 * (capability flag, conserve mode) is still derived from `vpnSslStats` in
 * DeviceProcessor.
 */
export class VpnTunnelProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'vpntunnel';

  override generateArchitecture(data: FortigateFetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const out: ArchitectureNode[] = [];
    for (const tun of data.vpnIpsec || []) {
      for (const sel of tun.proxyid || []) {
        const id = ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, tun.vdom, tun.name || '', sel.p2serial);
        const src = this.proxyString(sel.proxy_src);
        const dst = this.proxyString(sel.proxy_dst);
        const label = `${tun.name || 'ipsec'} (${src} <-> ${dst})`.trim();
        out.push(ObjectHierarchyHelper.createNode(id, label, VpnTunnelProcessor.SUBSYSTEM, String(sel.p2serial ?? tun.name), [deviceId]));
      }
    }
    return out;
  }

  override generateConfiguration(data: FortigateFetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const tun of data.vpnIpsec || []) {
      for (const sel of tun.proxyid || []) {
        const id = ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, tun.vdom, tun.name || '', sel.p2serial);
        out[id] = {
          vdom: this.str(tun.vdom),
          name: this.str(tun.name),
          remote_gateway: this.str(tun.rgwy),
          type: this.str(tun.type) || 'ipsec',
          p2serial: sel.p2serial != null ? String(sel.p2serial) : '',
          p2name: this.str(sel.p2name),
          proxy_src: this.proxyString(sel.proxy_src),
          proxy_dst: this.proxyString(sel.proxy_dst),
          tunnel_status: this.str(sel.status),
        };
      }
    }
    return out;
  }

  override generateHealthStatus(data: FortigateFetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const tun of data.vpnIpsec || []) {
      for (const sel of tun.proxyid || []) {
        const id = ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, tun.vdom, tun.name || '', sel.p2serial);
        const label = `${tun.name || 'ipsec'}`;
        const result = StatusMapper.mapIpsecTunnelState(sel.status);
        const subStates: HealthSubState[] = [{
          category: 'vpn',
          key: 'ipsec_tunnel',
          label: 'IPsec Tunnel',
          status: result.status,
          reason: result.reason,
        }];
        out.statuses.push({ item_id: id, label, status: result.status, data: result.reason });
        out.data[id] = this.hsEntryWithItems(label, subStates, result.reason);
      }
    }
    return out;
  }

  /**
   * Render a `proxy_src` / `proxy_dst` value as a comma-joined subnet list.
   * Accepts plain strings (legacy firmware) or arrays of selector objects.
   */
  private proxyString(value: string | FortigateProxySelector | FortigateProxySelector[] | undefined): string {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    const arr = Array.isArray(value) ? value : [value];
    const parts: string[] = [];
    for (const sel of arr) {
      if (!sel) continue;
      const subnet = typeof sel.subnet === 'string' ? sel.subnet : '';
      if (subnet) parts.push(subnet);
    }
    return parts.join(', ');
  }

  override generatePerformance(data: FortigateFetchedData, timestamp: number): PerformanceLayer {
    const perf: PerformanceLayer = {};
    for (const tun of data.vpnIpsec || []) {
      for (const sel of tun.proxyid || []) {
        const id = ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, tun.vdom, tun.name || '', sel.p2serial);
        // FortiOS reports cumulative byte counters per phase-2 selector.
        // Convert to per-second rates and then to bits.
        const rxRate = this.ratePerSec(id, 'incoming_bytes', sel.incoming_bytes ?? null);
        const txRate = this.ratePerSec(id, 'outgoing_bytes', sel.outgoing_bytes ?? null);
        this.addPerf(perf, VpnTunnelProcessor.SUBSYSTEM, id, timestamp, {
          ipsec_tx_bits: txRate != null ? txRate * 8 : null,
          ipsec_rx_bits: rxRate != null ? rxRate * 8 : null,
        });
      }
    }
    return perf;
  }
}
