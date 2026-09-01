import { FourGraphBox, Tab, Box, SubTab, MetricAggregate, Help } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';

export const MORPHEUS_CLUSTER_CPU_HELP: Help = {
  url: 'https://xormon.com/HPE-Morpheus-monitoring-metrics.php',
  text: 'Cluster CPU metrics',
};
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { MorpheusPage } from '../../base/MorpheusPage';
import { morpheusItemLabel } from '../../helpers/itemLabel';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ConfigurationTable } from '../../../ConfigurationTable';

export interface GraphTabDef {
  title: string;
  subsystem: string;
  label: string;
  parent?: {
    label: string;
    subsystem: string;
  };
  metrics: Array<{
    metric: string;
    type: string;
    stacked: boolean;
    order?: number;
    color?: string;
    aggregate?: MetricAggregate;
  }>;
}

/**
 * Shared helper for all Morpheus Totals pages.
 *
 * Subclasses must override `renderContent()` to build their own tab list. The base provides
 * reusable helpers for:
 *   - finding children via `findChildItems()` (default: parent = itemId, subsystem = childSubsystem)
 *   - building graph / sub-tabbed / config tabs from GraphTabDef factories (see graphDefs.ts)
 *   - computing a reasonable default METRIC_AGGREGATE for a given metric name
 */
export abstract class MorpheusTotalsBase extends MorpheusPage {
  protected abstract get childSubsystem(): string;
  protected abstract getTitlePrefix(): string;
  protected abstract get configProperties(): { label: string; properties: string[] };

  protected async findChildItems(): Promise<ObjectItem[]> {
    return this.objectItemsRepository.find({
      where: {
        hw_type: HwTypeKey.MORPHEUS,
        subsystem: this.childSubsystem,
        parents: { parent: this.itemId },
      },
      relations: { parents: true },
    });
  }

  /**
   * Totals pages use aggregated: true with multiple child UUIDs. Using METRIC_AGGREGATE.items makes
   * the UI treat the graph as per-item traces, so isMetricItems() is false and server colors are ignored
   * (Total becomes a palette color). Sum/avg yields metric-per-series mode so configured colors apply.
   */
  protected aggregateForTotalsMetric(metric: string): MetricAggregate {
    if (
      metric.endsWith('_percent') ||
      metric === 'cpu_usage_percent' ||
      metric === 'cpu_usage_peak_percent' ||
      metric === 'cpu_usage_avg_percent'
    ) {
      return METRIC_AGGREGATE.avg;
    }
    return METRIC_AGGREGATE.sum;
  }

  protected buildGraphBox(def: GraphTabDef, itemIds: string[]): FourGraphBox {
    const metrics = def.metrics.map(m => {
      const base = MetricsWrapper.getMetric(
        ClassKey.VIRTUALIZATION,
        HwTypeKey.MORPHEUS,
        def.subsystem,
        m.metric,
      );
      return {
        ...base,
        metric: m.metric,
        type: m.type as typeof CHART_TYPE[keyof typeof CHART_TYPE],
        stacked: m.stacked,
        order: m.order,
        color: m.color,
        aggregate: m.aggregate ?? this.aggregateForTotalsMetric(m.metric),
      };
    });

    return {
      type: BOX_TYPE.FourGraphBox,
      metrics,
      uuids: itemIds,
      aggregated: true,
      label: def.label,
      parent: def.parent,
    } as FourGraphBox;
  }

  protected buildGraphTab(def: GraphTabDef, itemIds: string[]): Tab<Box> {
    return {
      title: def.title,
      content: [this.buildGraphBox(def, itemIds)],
    };
  }

  /**
   * Build a tab that groups multiple graphs under sub-tabs. Each sub-tab can override
   * the itemIds (handy for "Per VM" vs "By Cluster" views on the same page).
   */
  protected buildSubTabbedTab(
    title: string,
    subTabs: Array<{ title: string; tabId?: string; def: GraphTabDef; itemIds: string[]; extraContent?: Box[]; help?: Help }>,
    help?: Help,
  ): Tab<Box> {
    const mapped: SubTab[] = subTabs.map(st => ({
      title: st.title,
      tabId: st.tabId,
      content: [this.buildGraphBox(st.def, st.itemIds), ...(st.extraContent ?? [])],
      help: st.help,
    }));
    return {
      title,
      content: [],
      subTabs: mapped,
      help,
    };
  }

  /** Build a Configuration tab with a single table of child items. */
  protected async buildConfigTab(
    label: string,
    itemIds: string[],
    properties: string[],
  ): Promise<Tab<Box>> {
    const table = new ConfigurationTable(itemIds, properties);
    table.setItemLabel(label);
    table.setAcl(this.request);
    table.setFilterEmpty();
    return { title: 'Configuration', content: [await table.generate()] };
  }

  protected async getPageTitle(): Promise<string> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    return `${this.getTitlePrefix()} ${item ? morpheusItemLabel(item) : this.itemId}`;
  }
}
