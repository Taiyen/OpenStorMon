import { ClassKey } from '@const/class.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { Page } from '@dto/pageResponse.dto';
import { Lan } from '@xormon/service/metrics/Classes';
import { addLanPortchannelSubtabs, addLanVlanSubtabs } from '../../Lan';
import { Summary } from '../../Summary';
import { MPDefault, TabFactory } from '../../TabFactory';
import type { MetricWithDefault } from '../../TabFactory';
import { PaloaltoBasePage } from '../base/PaloaltoPageBase';

type MetricSubtabDefinition = {
  label: string;
  metrics: MetricWithDefault[];
};

type MetricDefinition = {
  label?: string;
  metrics?: MetricWithDefault[];
  subTabs?: MetricSubtabDefinition[];
};

export class PaloaltoDevicetotalsPage extends PaloaltoBasePage {
  withItemId = true;

  async getPage(): Promise<Page> {
    const physicalPorts = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.PALOALTO,
        subsystem: 'physical',
        parents: { parent: this.itemId },
      },
    });
    const factory = new TabFactory(
      ClassKey.LAN,
      HwTypeKey.PALOALTO,
      'physical',
      physicalPorts.map(port => port.item_id),
    );
    const single = Lan.technology[HwTypeKey.PALOALTO]?.subsystems?.device?.single as Record<string, MetricDefinition> | undefined;

    this.addTraffic(factory);
    factory.setItems([this.itemId]);
    factory.setSubsystem('device');
    this.addSystem(factory);
    this.addDefinition(factory, 'System', single?.content_freshness, 'content-freshness', 'Content Freshness');
    this.addDefinition(factory, 'System', single?.configuration_changes, 'configuration-changes', 'Detected Inventory Change');
    this.addFirewall(factory, single);
    this.addDefinitions(factory, 'Routing', single?.routing, 'routing');
    this.addDefinition(factory, 'NAT', single?.nat, 'nat', 'Used %');
    this.addVpn(factory, single);
    this.addDefinitions(factory, 'Logging', single?.logging, 'logging');
    await addLanPortchannelSubtabs(factory, this.objectItemsRepository, this.itemId);
    await addLanVlanSubtabs(factory, this.objectItemsRepository, this.itemId);
    await this.addHa(factory);
    await this.addVsys(factory);

    const summary = await new Summary(this.itemId, this.request).genSafe();
    this.page = new Page('Totals', [...(summary ? [summary] : []), ...factory.getTabs()]);
    return this.page;
  }

  private addTraffic(factory: TabFactory): void {
    const aggregate = { setAggregated: true, skipNull: true };
    this.addContextualSubtab(factory, 'Data', 'paloalto-totals-data-in-bits', 'In [b]',
      { metric: 'bits_data_in', label: 'In', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Data', 'paloalto-totals-data-out-bits', 'Out [b]',
      { metric: 'bits_data_out', label: 'Out', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Data', 'paloalto-totals-data-in-bytes', 'In [B]',
      { metric: 'data_in', label: 'In', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Data', 'paloalto-totals-data-out-bytes', 'Out [B]',
      { metric: 'data_out', label: 'Out', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Data', 'paloalto-totals-data-in-utilization', 'In [%]',
      { metric: 'utilization_in', label: 'In', default: MPDefault.LINE }, aggregate);
    this.addContextualSubtab(factory, 'Data', 'paloalto-totals-data-out-utilization', 'Out [%]',
      { metric: 'utilization_out', label: 'Out', default: MPDefault.LINE }, aggregate);

    this.addContextualSubtab(factory, 'Packet', 'paloalto-totals-packet-in', 'In',
      { metric: 'unicast_pkts_in', label: 'In', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Packet', 'paloalto-totals-packet-out', 'Out',
      { metric: 'unicast_pkts_out', label: 'Out', default: MPDefault.AREA_STACKED }, aggregate);

    this.addContextualSubtab(factory, 'Error', 'paloalto-totals-error-in', 'Errors In',
      { metric: 'error_in', label: 'In', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Error', 'paloalto-totals-error-out', 'Errors Out',
      { metric: 'error_out', label: 'Out', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Error', 'paloalto-totals-discards-in', 'Discards In',
      { metric: 'discards_in', label: 'In', default: MPDefault.AREA_STACKED }, aggregate);
    this.addContextualSubtab(factory, 'Error', 'paloalto-totals-discards-out', 'Discards Out',
      { metric: 'discards_out', label: 'Out', default: MPDefault.AREA_STACKED }, aggregate);
  }

  private addSystem(factory: TabFactory): void {
    const options = { setAggregated: false, skipNull: true };
    factory.addSubtab('System', 'paloalto-totals-management-cpu', 'Management CPU',
      { metric: 'management_cpu_usage', default: MPDefault.LINE }, options);
    factory.addSubtab('System', 'paloalto-totals-management-memory', 'Management Memory',
      { metric: 'memory_used_percent', default: MPDefault.LINE }, options);
    factory.addSubtab('System', 'paloalto-totals-dataplane-cpu', 'Data Plane CPU',
      { metric: 'dataplane_cpu_usage', default: MPDefault.LINE }, options);
    factory.addSubtab('System', 'paloalto-totals-packet-buffer', 'Packet Buffer',
      { metric: 'packet_buffer_used_percent', default: MPDefault.LINE }, options);
  }

  private addFirewall(factory: TabFactory, single?: Record<string, MetricDefinition>): void {
    const sessionLabels: Record<string, string> = {
      Total: 'Session',
      Percent: 'Session %',
    };
    this.addDefinitions(factory, 'Firewall', single?.sessions, 'session', sessionLabels);
    this.addDefinitions(factory, 'Firewall', single?.traffic_health, 'drop', {
      Total: 'Drop Total',
      Category: 'Drop Category',
    });
    this.addDefinitions(factory, 'Firewall', single?.policy, 'policy', {
      Rules: 'Policy Rules',
      Hits: 'Policy Hits',
    });
  }

  private addVpn(factory: TabFactory, single?: Record<string, MetricDefinition>): void {
    this.addDefinitions(factory, 'VPN', single?.vpn, 'vpn');
    this.addDefinitions(factory, 'VPN', single?.globalprotect, 'globalprotect', {
      Tunnel: 'GlobalProtect Tunnel',
      'Used %': 'GlobalProtect Used %',
    });
  }

  private async addHa(factory: TabFactory): Promise<void> {
    const members = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.PALOALTO,
        subsystem: 'hamember',
        parents: { parent: this.itemId },
      },
    });
    if (!members.length) return;

    factory.setItems(members.map(member => member.item_id));
    factory.setSubsystem('hamember');
    const definitions = Lan.technology[HwTypeKey.PALOALTO]?.subsystems?.hamember?.single as Record<string, MetricDefinition> | undefined;
    for (const [key, definition] of Object.entries(definitions || {})) {
      if (definition.subTabs?.length) {
        const labels = Object.fromEntries(definition.subTabs.map(subtab => [
          subtab.label,
          `${definition.label || key} – ${subtab.label}`,
        ]));
        this.addDefinitions(factory, 'HA', definition, `ha-${key}`, labels);
      } else {
        this.addDefinition(factory, 'HA', definition, `ha-${key}`, definition.label || key);
      }
    }
  }

  /** Traffic of each VSYS in one graph (one line per VSYS); skipped on single-VSYS boxes. */
  private async addVsys(factory: TabFactory): Promise<void> {
    const vsysItems = await this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.PALOALTO,
        subsystem: 'vsys',
        parents: { parent: this.itemId },
      },
    });
    if (vsysItems.length <= 1) return;

    factory.setItems(vsysItems.map(item => item.item_id));
    factory.setSubsystem('vsys');
    const options = { setAggregated: true, skipNull: true };
    factory.addSubtab('VSYS', 'paloalto-totals-vsys-data-in-bits', 'In [b]',
      { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, options);
    factory.addSubtab('VSYS', 'paloalto-totals-vsys-data-out-bits', 'Out [b]',
      { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, options);
    factory.addSubtab('VSYS', 'paloalto-totals-vsys-packet-in', 'Packet In',
      { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, options);
    factory.addSubtab('VSYS', 'paloalto-totals-vsys-packet-out', 'Packet Out',
      { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, options);
  }

  private addDefinitions(
    factory: TabFactory,
    group: string,
    definition: MetricDefinition | undefined,
    idPrefix: string,
    labels: Record<string, string> = {},
  ): void {
    if (!definition) return;
    if (definition.subTabs?.length) {
      for (const subtab of definition.subTabs) {
        this.addContextualSubtab(
          factory,
          group,
          `paloalto-totals-${idPrefix}-${this.slug(subtab.label)}`,
          labels[subtab.label] || subtab.label,
          subtab.metrics,
          { skipNull: true },
        );
      }
      return;
    }
    this.addDefinition(factory, group, definition, idPrefix, definition.label || idPrefix);
  }

  private addDefinition(
    factory: TabFactory,
    group: string,
    definition: MetricDefinition | undefined,
    id: string,
    label: string,
  ): void {
    if (!definition?.metrics?.length) return;
    this.addContextualSubtab(
      factory,
      group,
      `paloalto-totals-${id}`,
      label,
      definition.metrics,
      { skipNull: true },
    );
  }

  private addContextualSubtab(
    factory: TabFactory,
    group: string,
    tabId: string,
    title: string,
    definitions: MetricWithDefault[] | MetricWithDefault,
    options: { setAggregated?: boolean; skipNull?: boolean },
  ): void {
    const requested = Array.isArray(definitions) ? definitions : [definitions];
    const labels = new Map(requested
      .filter(metric => metric.metric && metric.label)
      .map(metric => [metric.metric!, metric.label!]));
    const box = factory.buildBox(definitions, BOX_TYPE.FourGraphBox, undefined, options);
    box.metrics = box.metrics.map(metric => ({
      ...metric,
      label: labels.get(metric.metric) || metric.label,
    }));
    factory.addContentSubtab(group, tabId, title, [box]);
  }

  private slug(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  }
}
