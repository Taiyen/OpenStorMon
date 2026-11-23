import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { Page, Tab } from '@dto/pageResponse.dto';
import { Lan } from '@xormon/service/metrics/Classes';
import { MPDefault, TabFactory } from '../TabFactory';
import { LanSimplePage } from '../Lan';
import { isFortigateGraphTrafficPort } from './FortigateSummarySupport';
import { FortigateDevicesummaryPage } from './FortigateDevicesummaryPage';

/**
 * Consolidated per-device Totals page for FortiGate — merges the former
 * Data / Packet / System pages into one page with subtab groups, mirroring
 * LanDevicetotalsPage / FirewallciscoDevicetotalsPage / FortiswitchDevicetotalsPage.
 *
 * Data/Packet/Error only cover "uplink" ports (isFortigateGraphTrafficPort) —
 * internal LAN ports belong to a managed FortiSwitch and have their own Totals.
 *
 * System/Firewall/VPN are read from `Lan.technology.fortigate.subsystems.device.single`
 * (device-level, not per-port). `sessions` is flattened out of its nested
 * subTabs (Total/Percent) into two subtabs under Firewall, since a SubTab
 * cannot itself have subTabs.
 */
export class FortigateDevicetotalsPage extends LanSimplePage {
  withItemId: boolean = true;

  async getPage() {
    const deviceId = this.itemId;

    const allPorts = await this.objectItemsRepository.find({
      relations: { properties: true },
      where: { subsystem: 'physical', parents: { parent: deviceId } },
    });
    const portIds = allPorts.filter(isFortigateGraphTrafficPort).map(p => p.item_id);

    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTIGATE, 'physical', portIds);

    // ── Data (uplink ports only) ─────────────────────────────────────────────
    factory.addSubtab('Data', 'lan-data-in-bits',   'In [b]',  { metric: 'bits_data_in',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bits',  'Out [b]', { metric: 'bits_data_out',  default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-bytes',  'In [B]',  { metric: 'data_in',        default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bytes', 'Out [B]', { metric: 'data_out',       default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-util',   'In [%]',  { metric: 'utilization_in', default: MPDefault.LINE         }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-util',  'Out [%]', { metric: 'utilization_out',default: MPDefault.LINE         }, { setAggregated: true });

    // ── Packet (uplink ports only) ────────────────────────────────────────────
    factory.addSubtab('Packet', 'lan-unicast-pkts-in',  'In',  { metric: 'unicast_pkts_in',  default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Packet', 'lan-unicast-pkts-out', 'Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── Error (uplink ports only — FortiOS interfaces have no discard counters) ─
    factory.addSubtab('Error', 'lan-error-in',  'Errors In',  { metric: 'error_in',  default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-error-out', 'Errors Out', { metric: 'error_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── System / Firewall / VPN (device-level, from Lan.technology config) ────
    const singleDef = Lan.technology[HwTypeKey.FORTIGATE]?.['subsystems']?.['device']?.['single'];
    factory.setItems([deviceId]);
    factory.setSubsystem('device');

    const addSingleDefSubtab = (group: string, tabId: string, key: string, label?: string) => {
      const def = singleDef?.[key];
      if (!def) return;
      factory.addContentSubtab(group, tabId, label ?? def.label ?? key, [
        factory.buildBox(def.metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: false }),
      ]);
    };

    // System
    addSingleDefSubtab('System', 'lan-system-cpu',            'cpu');
    addSingleDefSubtab('System', 'lan-system-cpu-cores',      'cpu_cores');
    addSingleDefSubtab('System', 'lan-system-memory',         'memory');
    addSingleDefSubtab('System', 'lan-system-memory-percent', 'memory_percent');

    // Firewall — Sessions flattened out of its nested subTabs (Total/Percent), + Setup Rate
    const sessionsDef = singleDef?.['sessions'];
    for (const st of sessionsDef?.subTabs ?? []) {
      const label = st.label === 'Total' ? 'Sessions' : st.label === 'Percent' ? 'Sessions %' : st.label;
      factory.addContentSubtab('Firewall', st.tabId ?? label, label, [
        factory.buildBox(st.metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: false }),
      ]);
    }
    addSingleDefSubtab('Firewall', 'lan-firewall-setup-rate', 'setup_rate', 'Setup Rate');

    // VPN
    addSingleDefSubtab('VPN', 'lan-vpn-ssl', 'ssl_vpn', 'SSL VPN');

    // Summary tab(s) first — FortiGate has its own post-processed Summary;
    // a Summary failure must not take the whole Total page down
    let summaryTabs: Tab[] = [];
    try {
      summaryTabs = (await new FortigateDevicesummaryPage(this.itemId, this.request, this.group_id).getPage())?.tabs ?? [];
    } catch (e) {
      console.error('[FortigateDevicetotalsPage] Summary error (' + this.itemId + '): ' + e);
    }
    this.page = new Page('Totals', [...summaryTabs, ...factory.getTabs()]);
    return this.page;
  }
}
