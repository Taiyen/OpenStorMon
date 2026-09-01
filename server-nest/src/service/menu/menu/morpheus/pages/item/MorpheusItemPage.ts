import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { CHART_TYPE, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { MorpheusPage } from '../../base/MorpheusPage';
import { morpheusItemLabel } from '../../helpers/itemLabel';
import { ConfigurationTableWrapper, ConfigurationTable } from '../../../ConfigurationTable';
import { GraphBuilder } from '../../../GraphBuilder';
import { Summary } from '../../../Summary';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Color } from '@const/color.constants';
import { In } from 'typeorm';

export class MorpheusItemPage extends MorpheusPage {
  private buildSectionHeader(title: string): TextBox {
    const header = new TextBox();
    header.text = title;
    header.styleClass = 'h2';
    return header;
  }

  private getPrimaryTableTitle(subsystem: string): string {
    if (subsystem === 'vm') {
      return 'VM';
    }
    return subsystem.charAt(0).toUpperCase() + subsystem.slice(1);
  }

  private async getChildItemsBySubsystem(parentIds: string[], subsystems: string[]) {
    if (parentIds.length === 0) {
      return [];
    }
    return this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MORPHEUS,
        subsystem: In(subsystems),
        parents: { parent: In(parentIds) },
      },
      relations: { parents: true },
    });
  }

  private getHostParentIds(item: { parents?: Array<{ parent: string }> } | null | undefined): string[] {
    if (!item?.parents?.length) {
      return [];
    }
    // Keep only concrete host item_ids, skip host folders like *_hosts.
    return [...new Set(
      item.parents
        .map(parentRel => parentRel.parent)
        .filter(parentId => parentId.includes('_host_') && !parentId.endsWith('_hosts'))
    )];
  }

  /**
   * Build individual metric tabs (CPU, Memory, Storage, IO, LAN) for VM / Instance subsystems.
   * For instances the graphs aggregate child VM series; for VMs they use the item directly.
   */
  private buildMetricTabs(itemIds: string[], aggregated: boolean): Tab<Box>[] {
    const gb = (subsystem = 'vm') =>
      new GraphBuilder(ClassKey.VIRTUALIZATION, HwTypeKey.MORPHEUS, subsystem)
        .addItems(itemIds);

    const maybeAggregate = (builder: GraphBuilder) =>
      aggregated ? builder.setAggregated() : builder;

    // When aggregated is true, each metric must set aggregate (non-items) so the UI treats the graph as
    // metric-per-series; otherwise isMetricItems() is false, server-provided colors are ignored, and Total
    // picks a rotating palette color (e.g. orange). Percent CPU across VMs: avg; byte counters and IOPS: sum.
    const aggCpu = aggregated ? METRIC_AGGREGATE.avg : undefined;
    const aggSum = aggregated ? METRIC_AGGREGATE.sum : undefined;

    type ChartTypeValue = typeof CHART_TYPE[keyof typeof CHART_TYPE];
    type AggregateTypeValue = typeof METRIC_AGGREGATE[keyof typeof METRIC_AGGREGATE];
    type MetricRow = [string, ChartTypeValue, boolean, number, string, AggregateTypeValue | undefined];

    const buildGraphContent = (metrics: MetricRow[]): Box[] =>
      itemIds.length > 0
        ? [
            maybeAggregate(
              metrics.reduce(
                (builder, [metric, type, stacked, order, color, aggregate]) =>
                  builder.addMetric(metric, type, stacked, order, color, aggregate),
                gb(),
              ),
            ).generateGraph(),
          ]
        : [];

    const flatDefs: Array<{ title: string; tabId: string; metrics: MetricRow[] }> = [
      {
        title: 'Storage',
        tabId: 'storage',
        metrics: [
          ['capacity_used', CHART_TYPE.area, false, 0, Color.morpheus.metrics.storage.used, aggSum],
          ['capacity_total', CHART_TYPE.line, false, 1, Color.morpheus.metrics.storage.total, aggSum],
        ],
      },
      {
        title: 'IO',
        tabId: 'io',
        metrics: [
          ['read_iops', CHART_TYPE.line, false, -1, Color.metric.iops.read, aggSum],
          ['write_iops', CHART_TYPE.line, false, 1, Color.metric.iops.write, aggSum],
        ],
      },
      {
        title: 'LAN',
        tabId: 'lan',
        metrics: [
          ['received', CHART_TYPE.line, false, -1, Color.metric.network.throughput.read, aggSum],
          ['transmitted', CHART_TYPE.line, false, 1, Color.metric.network.throughput.write, aggSum],
        ],
      },
    ];

    // Same nesting pattern as MorpheusHostDetailPage: CPU % / Memory % are subtabs, not top-level tabs.
    return [
      {
        title: 'CPU',
        content: [],
        subTabs: [
          {
            title: 'CPU %',
            tabId: 'cpu-percent',
            content: buildGraphContent([
              ['cpu_usage_percent', CHART_TYPE.line, false, 0, Color.metric.primary, aggCpu],
            ]),
          },
          {
            title: 'CPU',
            tabId: 'cpu-breakdown',
            content: buildGraphContent([
              ['cpu_user_percent', CHART_TYPE.area, true, 0, Color.metric.cpu.used, aggCpu],
              ['cpu_system_percent', CHART_TYPE.area, true, 1, Color.metric.cpu.total, aggCpu],
            ]),
          },
        ],
      },
      {
        title: 'Memory',
        content: [],
        subTabs: [
          {
            title: 'Total',
            tabId: 'memory',
            content: buildGraphContent([
              ['memory_used', CHART_TYPE.area, true, 0, Color.metric.memory.used, aggSum],
              ['free_memory', CHART_TYPE.area, true, 1, Color.metric.memory.free, aggSum],
              ['memory_total', CHART_TYPE.line, false, 3, Color.metric.memory.available, aggSum],
            ]),
          },
          {
            title: 'Memory %',
            tabId: 'memory-percent',
            content: buildGraphContent([
              ['memory_used_percent', CHART_TYPE.line, false, 0, Color.metric.primary, aggCpu],
            ]),
          },
        ],
      },
      ...flatDefs.map(def => ({
        title: def.title,
        tabId: def.tabId,
        content: buildGraphContent(def.metrics),
      })),
    ];
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const item = await this.objectItemsRepository.findOne({
      where: { item_id: this.itemId },
      relations: { parents: true },
    });
    const subsystem = item?.subsystem || 'device';

    const tabs: Tab<Box>[] = [];

    if (subsystem === 'instance') {
      // Instance has no own metrics table -- Summary aggregates child VM series
      // via `childSubsystem: 'vm'` declared in technology.ts `instance.overview.graphs`.
      const summaryTab = await new Summary(this.itemId, this.request).gen();
      if (summaryTab) {
        tabs.push(summaryTab);
      }
    } else if (subsystem === 'vm') {
      const summaryTab = await new Summary(this.itemId, this.request).gen();
      if (summaryTab) {
        tabs.push(summaryTab);
      }
      tabs.push(...this.buildMetricTabs([this.itemId], false));
    } else {
      // Other subsystems keep the original Summary view
      const summaryTab = await new Summary(this.itemId, this.request).gen();
      if (summaryTab) {
        tabs.push(summaryTab);
      }
    }

    // --- Configuration tab (unchanged for all subsystems) ---
    const table = ConfigurationTableWrapper.create(
      [this.itemId],
      ClassKey.VIRTUALIZATION,
      subsystem,
      HwTypeKey.MORPHEUS
    );
    table.setAcl(this.request);
    table.disableItemUrl();
    const configContent: Box[] = [];
    configContent.push(this.buildSectionHeader(this.getPrimaryTableTitle(subsystem)));
    configContent.push(await table.generate());

    if (subsystem === 'instance' || subsystem === 'vm' || subsystem === 'host_interface') {
      const parentIdsForDirectLookup = subsystem === 'host_interface'
        ? this.getHostParentIds(item)
        : [this.itemId];
      const directStorageAndNetwork = await this.getChildItemsBySubsystem(parentIdsForDirectLookup, ['volume', 'network']);
      const vmChildren = subsystem === 'instance'
        ? await this.getChildItemsBySubsystem([this.itemId], ['vm'])
        : subsystem === 'host_interface'
          ? await this.getChildItemsBySubsystem(parentIdsForDirectLookup, ['vm'])
          : [];
      const vmIds = vmChildren.map(child => child.item_id);
      const vmStorageAndNetwork = vmIds.length > 0
        ? await this.getChildItemsBySubsystem(vmIds, ['volume', 'network'])
        : [];

      const mergedItems = [...directStorageAndNetwork, ...vmStorageAndNetwork];
      const storageIds = [...new Set(mergedItems.filter(i => i.subsystem === 'volume').map(i => i.item_id))];
      const networkIds = [...new Set(mergedItems.filter(i => i.subsystem === 'network').map(i => i.item_id))];

      if (storageIds.length > 0) {
        configContent.push(this.buildSectionHeader('Storage'));
        const storageTable = new ConfigurationTable(
          storageIds,
          ['name', 'pool_name', 'datastore_name', 'type', 'status', 'mount_path', 'zone_name']
        );
        storageTable.setItemLabel('Storage');
        storageTable.setAcl(this.request);
        storageTable.disableItemUrl();
        configContent.push(await storageTable.generate());
      }

      if (networkIds.length > 0) {
        configContent.push(this.buildSectionHeader('Network'));
        const networkTable = new ConfigurationTable(
          networkIds,
          ['name', 'network_name', 'type', 'ip_address', 'public_ip_address', 'mac_address', 'status', 'cidr', 'vlan_id']
        );
        networkTable.setItemLabel('Network');
        networkTable.setAcl(this.request);
        networkTable.disableItemUrl();
        configContent.push(await networkTable.generate());
      }

      if (storageIds.length === 0 && networkIds.length === 0) {
        const emptyHint = new TextBox();
        emptyHint.text = 'No storage or network configuration found';
        configContent.push(emptyHint);
      }
    }

    tabs.push({ title: 'Configuration', content: configContent });
    return tabs;
  }

  protected async getPageTitle(): Promise<string> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    return item ? morpheusItemLabel(item) : 'Item';
  }
}
