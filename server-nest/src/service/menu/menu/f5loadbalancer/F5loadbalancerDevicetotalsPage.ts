import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { Box, Page } from '@dto/pageResponse.dto';
import { MPDefault, TabFactory } from '../TabFactory';
import { Summary } from '../Summary';
import { LanSimplePage, buildLanCpuMemoryTabs } from '../Lan';

/**
 * Per-device Totals page for F5 BIG-IP. Same port layout as LanDevicetotalsPage, but
 * only with metrics F5 really collects: ports have single `errors`/`discards` counters
 * (no error_in/out, discards_in/out), VLANs have only data and Port Channels have no
 * errors/discards at all. Ends with the load balancer tabs (device data /
 * connections / HTTP, virtual servers, pools).
 */
export class F5loadbalancerDevicetotalsPage extends LanSimplePage {
  withItemId: boolean = true;

  async getPage() {
    const deviceId = this.itemId;

    const physicalPorts = await this.objectItemsRepository.find({
      where: { subsystem: 'physical', parents: { parent: deviceId } },
    });
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.F5LOADBALANCER, 'physical', physicalPorts.map(p => p.item_id));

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

    // ── Error (ports only, single counters) ───────────────────────────────────
    factory.addSubtab('Error', 'lan-error',    'Errors',   { metric: 'errors',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards', 'Discards', { metric: 'discards', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── System ────────────────────────────────────────────────────────────────
    const cpuMemTabs = await buildLanCpuMemoryTabs(this.objectItemsRepository, { parentDeviceId: deviceId });
    for (const tab of cpuMemTabs) {
      factory.addContentSubtab('System', tab.tabId ?? tab.title, tab.title, tab.content as Box[]);
    }

    // ── Port Channel (no errors/discards) ─────────────────────────────────────
    const pcItems = await this.objectItemsRepository.find({
      where: { subsystem: 'portchannel', parents: { parent: deviceId } },
    });
    if (pcItems.length > 0) {
      factory.setItems(pcItems.map(i => i.item_id));
      factory.setSubsystem('portchannel');
      factory.addSubtab('Port Channel', 'lan-pc-in-bits',          'In [b]',      { metric: 'bits_data_in',    default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-out-bits',         'Out [b]',     { metric: 'bits_data_out',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-in-bytes',         'In [B]',      { metric: 'data_in',         default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-out-bytes',        'Out [B]',     { metric: 'data_out',        default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-in-util',          'In [%]',      { metric: 'utilization_in',  default: MPDefault.LINE         }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-out-util',         'Out [%]',     { metric: 'utilization_out', default: MPDefault.LINE         }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-unicast-pkts-in',  'Packets In',  { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-unicast-pkts-out', 'Packets Out', { metric: 'unicast_pkts_out',default: MPDefault.AREA_STACKED }, { setAggregated: true });
    }

    // ── VLAN (data only) ──────────────────────────────────────────────────────
    const vlanItems = await this.objectItemsRepository.find({
      where: { subsystem: 'vlan', parents: { parent: deviceId } },
    });
    if (vlanItems.length > 0) {
      factory.setItems(vlanItems.map(i => i.item_id));
      factory.setSubsystem('vlan');
      factory.addSubtab('VLAN', 'lan-vlan-in-bits',   'In [b]',  { metric: 'bits_data_in',  default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-out-bits',  'Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-in-bytes',  'In [B]',  { metric: 'data_in',       default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-out-bytes', 'Out [B]', { metric: 'data_out',      default: MPDefault.AREA_STACKED }, { setAggregated: true });
    }

    // ── Load Balancer (device-wide) ───────────────────────────────────────────
    factory.setItems([deviceId]);
    factory.setSubsystem('device');
    // Single device - Data in and Data out as two lines in one chart (same as the
    // Summary "Data" graph).
    factory.addSubtab('Load Balancer', 'f5-data', 'Data', [
      { metric: 'bits_data_in', default: MPDefault.LINE, order: 0 },
      { metric: 'bits_data_out', default: MPDefault.LINE, order: 1 },
    ]);
    factory.addSubtab('Load Balancer', 'f5-client-connections', 'Client Connections', { metric: 'client_connections', default: MPDefault.LINE });
    factory.addSubtab('Load Balancer', 'f5-server-connections', 'Server Connections', { metric: 'server_connections', default: MPDefault.LINE });
    factory.addSubtab('Load Balancer', 'f5-http-requests', 'HTTP Requests', { metric: 'http_requests', default: MPDefault.LINE });

    // ── Virtual Server ────────────────────────────────────────────────────────
    const virtualServers = await this.objectItemsRepository.find({
      where: { subsystem: 'virtualserver', parents: { parent: deviceId } },
    });
    if (virtualServers.length > 0) {
      factory.setItems(virtualServers.map(i => i.item_id));
      factory.setSubsystem('virtualserver');
      factory.addSubtab('Virtual Server', 'f5-vs-connections', 'Connections', { metric: 'active_connections', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Virtual Server', 'f5-vs-data-in', 'Data In', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Virtual Server', 'f5-vs-data-out', 'Data Out', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    }

    // ── Pool ──────────────────────────────────────────────────────────────────
    const pools = await this.objectItemsRepository.find({
      where: { subsystem: 'pool', parents: { parent: deviceId } },
    });
    if (pools.length > 0) {
      factory.setItems(pools.map(i => i.item_id));
      factory.setSubsystem('pool');
      factory.addSubtab('Pool', 'f5-pool-connections', 'Connections', { metric: 'active_connections', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Pool', 'f5-pool-available-members', 'Available Members', { metric: 'available_members', default: MPDefault.LINE }, { setAggregated: true });
    }

    const summary = await (new Summary(this.itemId, this.request)).genSafe();
    this.page = new Page('Totals', [...(summary ? [summary] : []), ...factory.getTabs()]);
    return this.page;
  }
}
