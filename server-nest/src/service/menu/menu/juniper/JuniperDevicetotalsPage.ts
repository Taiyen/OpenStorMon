import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { Page, Tab } from '@dto/pageResponse.dto';
import { Lan } from '@xormon/service/metrics/Classes';
import { MPDefault, TabFactory } from '../TabFactory';
import { LanSimplePage } from '../Lan';
import { Summary } from '../Summary';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

/**
 * Consolidated per-device Totals page for Juniper — Data / Packet / Error /
 * System / Port Channel / VLAN subtab groups, same order as F5's DevicetotalsPage.
 *
 * Data/Packet/Error aggregate every physical interface of the device; Port
 * Channel and VLAN appear only when the device has such items.
 * System is read from `Lan.technology.juniper.subsystems.device.single`
 * (device-level: the route engine's CPU/memory is written onto the device
 * item itself, see FetchTask.ts collectRouteEngineInformation).
 */
export class JuniperDevicetotalsPage extends LanSimplePage {
  withItemId: boolean = true;

  async getPage() {
    const deviceId = this.itemId;

    const physicalPorts = await ACLCheck.filterObjectItemsWithRequest(this.request, await this.objectItemsRepository.find({
      where: { subsystem: 'physical', parents: { parent: deviceId } },
    }));
    const portIds = physicalPorts.map(p => p.item_id);

    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.JUNIPER, 'physical', portIds);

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

    // ── System (device-level, from Lan.technology config) ────────────────────
    const singleDef = Lan.technology[HwTypeKey.JUNIPER]?.['subsystems']?.['device']?.['single'];
    factory.setItems([deviceId]);
    factory.setSubsystem('device');

    const addSingleDefSubtab = (group: string, tabId: string, key: string) => {
      const def = singleDef?.[key];
      if (!def) return;
      const box = factory.buildBox(def.metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: false });
      // buildBox resolves each metric by name and uses its generic label
      // (e.g. "CPU User"); keep the short labels from the Juniper definition
      // (e.g. "User") so the CPU subtab doesn't repeat "CPU" in every series.
      for (const metric of box.metrics) {
        const label = def.metrics.find(m => m.metric === metric.metric)?.label;
        if (label) metric.label = label;
      }
      factory.addContentSubtab(group, tabId, def.label ?? key, [box]);
    };

    addSingleDefSubtab('System', 'lan-system-cpu',       'cpu');
    addSingleDefSubtab('System', 'lan-system-cpu-usage', 'cpu_usage');
    addSingleDefSubtab('System', 'lan-system-memory',    'memory');

    // ── Port Channel (ae* / reth*, same rates as the ports) ──────────────────
    const pcItems = await ACLCheck.filterObjectItemsWithRequest(this.request, await this.objectItemsRepository.find({
      where: { subsystem: 'portchannel', parents: { parent: deviceId } },
    }));
    if (pcItems.length > 0) {
      factory.setItems(pcItems.map(i => i.item_id));
      factory.setSubsystem('portchannel');
      factory.addSubtab('Port Channel', 'lan-pc-in-bits',          'In [b]',       { metric: 'bits_data_in',    default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-out-bits',         'Out [b]',      { metric: 'bits_data_out',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-in-bytes',         'In [B]',       { metric: 'data_in',         default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-out-bytes',        'Out [B]',      { metric: 'data_out',        default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-in-util',          'In [%]',       { metric: 'utilization_in',  default: MPDefault.LINE         }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-out-util',         'Out [%]',      { metric: 'utilization_out', default: MPDefault.LINE         }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-unicast-pkts-in',  'Packets In',   { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-unicast-pkts-out', 'Packets Out',  { metric: 'unicast_pkts_out',default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-error-in',         'Errors In',    { metric: 'error_in',        default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-error-out',        'Errors Out',   { metric: 'error_out',       default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-discards-in',      'Discards In',  { metric: 'discards_in',     default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('Port Channel', 'lan-pc-discards-out',     'Discards Out', { metric: 'discards_out',    default: MPDefault.AREA_STACKED }, { setAggregated: true });
    }

    // ── VLAN (L3 interface: data and packets, no speed or errors) ────────────
    const vlanItems = await ACLCheck.filterObjectItemsWithRequest(this.request, await this.objectItemsRepository.find({
      where: { subsystem: 'vlan', parents: { parent: deviceId } },
    }));
    if (vlanItems.length > 0) {
      factory.setItems(vlanItems.map(i => i.item_id));
      factory.setSubsystem('vlan');
      factory.addSubtab('VLAN', 'lan-vlan-in-bits',          'In [b]',      { metric: 'bits_data_in',    default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-out-bits',         'Out [b]',     { metric: 'bits_data_out',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-in-bytes',         'In [B]',      { metric: 'data_in',         default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-out-bytes',        'Out [B]',     { metric: 'data_out',        default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-unicast-pkts-in',  'Packets In',  { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
      factory.addSubtab('VLAN', 'lan-vlan-unicast-pkts-out', 'Packets Out', { metric: 'unicast_pkts_out',default: MPDefault.AREA_STACKED }, { setAggregated: true });
    }

    // ── Summary (first tab; replaces the separate Summary menu link) ─────────
    const tabs: Tab[] = [];
    const summary = await new Summary(deviceId, this.request, undefined, this.group_id).gen();
    if (summary) {
      tabs.push(summary);
    }
    tabs.push(...factory.getTabs());

    this.page = new Page('Totals', tabs);
    return this.page;
  }
}
