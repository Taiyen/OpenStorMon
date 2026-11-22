import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { Page } from '@dto/pageResponse.dto';
import { MPDefault, TabFactory } from '../TabFactory';
import { Summary } from '../Summary';
import { LanSimplePage, addLanVlanSubtabs, addLanPortchannelSubtabs } from '../Lan';

export class FirewallciscoDevicetotalsPage extends LanSimplePage {
  withItemId: boolean = true;

  async getPage() {
    const deviceId = this.itemId;

    const physicalPorts = await this.objectItemsRepository.find({
      where: { subsystem: 'physical', parents: { parent: deviceId } },
    });
    const portIds = physicalPorts.map(p => p.item_id);

    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FIREWALLCISCO, 'physical', portIds);

    // ── Data ──────────────────────────────────────────────────────────────────
    factory.addSubtab('Data', 'lan-data-in-bits',   'In [b]',  { metric: 'bits_data_in',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bits',  'Out [b]', { metric: 'bits_data_out',  default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-bytes',  'In [B]',  { metric: 'data_in',        default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bytes', 'Out [B]', { metric: 'data_out',       default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-util',   'In [%]',  { metric: 'utilization_in', default: MPDefault.LINE         }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-util',  'Out [%]', { metric: 'utilization_out',default: MPDefault.LINE         }, { setAggregated: true });

    // ── Packet ────────────────────────────────────────────────────────────────
    factory.addSubtab('Packet', 'lan-unicast-pkts-in',  'In',  { metric: 'unicast_pkts_in',  default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Packet', 'lan-unicast-pkts-out', 'Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── Error ─────────────────────────────────────────────────────────────────
    factory.addSubtab('Error', 'lan-error-in',    'Errors In',    { metric: 'error_in',    default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-error-out',   'Errors Out',   { metric: 'error_out',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards-in', 'Discards In',  { metric: 'discards_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards-out','Discards Out', { metric: 'discards_out',default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── System ────────────────────────────────────────────────────────────────
    const cpuItems = await this.objectItemsRepository.find({
      where: { subsystem: 'cpu', hw_type: HwTypeKey.FIREWALLCISCO, parents: { parent: deviceId } },
    });
    if (cpuItems.length > 0) {
      factory.setItems(cpuItems.map(d => d.item_id));
      factory.setSubsystem('cpu');
      factory.addSubtab('System', 'firewallcisco-cpu-usage', 'CPU', { metric: 'cpu_usage', default: MPDefault.LINE }, { parent: { label: 'Firewall', subsystem: 'device' }, setAggregated: true });
    }

    const memItems = await this.objectItemsRepository.find({
      where: { subsystem: 'memory', parents: { parent: deviceId } },
    });
    if (memItems.length > 0) {
      factory.setItems(memItems.map(d => d.item_id));
      factory.setSubsystem('memory');
      factory.addSubtab('System', 'firewallcisco-memory-used-percent', 'Memory', { metric: 'memory_used_percent', default: MPDefault.LINE }, { parent: { label: 'Firewall', subsystem: 'device' }, setAggregated: true });
    }

    // ── Firewall ──────────────────────────────────────────────────────────────
    const firewallItems = await this.objectItemsRepository.find({
      where: { subsystem: 'firewall', parents: { parent: deviceId } },
    });
    if (firewallItems.length > 0) {
      factory.setItems(firewallItems.map(d => d.item_id));
      factory.setSubsystem('firewall');
      factory.addSubtab('Firewall', 'fw-active-connections', 'Active Connections', { metric: 'active_connections', default: MPDefault.LINE }, { setAggregated: true });
      factory.addSubtab('Firewall', 'fw-connection-rate',    'Connection Rate',    { metric: 'connection_rate',    default: MPDefault.LINE }, { setAggregated: true });
      factory.addSubtab('Firewall', 'fw-max-connections',    'Max Connections',    { metric: 'max_connections',    default: MPDefault.LINE }, { setAggregated: true });
      factory.addSubtab('Firewall', 'fw-nat-translations',   'NAT Translations',   { metric: 'nat_translations',   default: MPDefault.LINE }, { setAggregated: true });
      factory.addSubtab('Firewall', 'fw-packets-dropped',    'Packets Dropped',    { metric: 'packets_dropped',    default: MPDefault.LINE }, { setAggregated: true });
      factory.addSubtab('Firewall', 'fw-firewall-drops',     'Firewall Drops',     { metric: 'firewall_drops',     default: MPDefault.LINE }, { setAggregated: true });
    }

    // ── VPN ───────────────────────────────────────────────────────────────────
    const vpnItems = await this.objectItemsRepository.find({
      where: { subsystem: 'vpn', parents: { parent: deviceId } },
    });
    if (vpnItems.length > 0) {
      factory.setItems(vpnItems.map(d => d.item_id));
      factory.setSubsystem('vpn');
      factory.addSubtab('VPN', 'vpn-ipsec-tunnels', 'IPsec Tunnels', { metric: 'ipsec_tunnels', default: MPDefault.LINE },         { setAggregated: true });
      factory.addSubtab('VPN', 'vpn-sessions',      'VPN Sessions',  { metric: 'vpn_sessions',  default: MPDefault.LINE },         { setAggregated: true });
      factory.addSubtab('VPN', 'vpn-ipsec-rx-bits', 'IPsec RX',      { metric: 'ipsec_rx_bits', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VPN', 'vpn-ipsec-tx-bits', 'IPsec TX',      { metric: 'ipsec_tx_bits', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    }

    // ── Port Channel / VLAN (shared with lancisco/lanothers) ─────────────────
    await addLanPortchannelSubtabs(factory, this.objectItemsRepository, deviceId);
    await addLanVlanSubtabs(factory, this.objectItemsRepository, deviceId);

    const summary = await (new Summary(this.itemId, this.request)).genSafe();
    this.page = new Page('Totals', [...(summary ? [summary] : []), ...factory.getTabs()]);
    return this.page;
  }
}
