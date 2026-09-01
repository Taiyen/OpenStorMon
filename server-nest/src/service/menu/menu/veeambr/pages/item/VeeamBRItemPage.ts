import { VeeamBRPage } from '../../base/VeeamBRPage';
import { Box, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { METRIC_SETS, SUBSYSTEM_TO_METRIC_SET } from '../../config/metrics';
import { VeeamBRJobTimelineHelper } from '../../helpers/VeeamBRJobTimelineHelper';

const HWTYPE = 'veeambr';

/**
 * Generic Item page - shows details of a specific item (repository, proxy, job, etc.)
 * Includes graphs for items that have metrics, plus Job Timeline detail tabs for job items.
 */
export class VeeamBRItemPage extends VeeamBRPage {
  private subsystem: string;

  constructor(subsystem: string, itemId?: string, request?: any, groupId?: string) {
    super(itemId, request, groupId);
    this.subsystem = subsystem;
  }

  protected async getPageTitle(): Promise<string> {
    if (!this.itemId) return this.subsystem;

    const item = await this.repository.getItemWithProperties(this.itemId);
    return item?.label || this.itemId;
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    if (!this.itemId) {
      const textBox = new TextBox();
      textBox.text = 'No item selected';
      return [{
        title: 'Details',
        content: [textBox]
      }];
    }

    const item = await this.repository.getItemWithProperties(this.itemId);

    if (!item) {
      const textBox = new TextBox();
      textBox.text = 'Item not found';
      return [{
        title: 'Details',
        content: [textBox]
      }];
    }

    const tabs: Tab<Box>[] = [];

    // Graph tabs (if available for this subsystem)
    const graphTabs = await this.createGraphTabs();
    tabs.push(...graphTabs);

    // Job Timeline detail tabs for job items
    if (VeeamBRJobTimelineHelper.isJobSubsystem(this.subsystem)) {
      const timelineTabs = await VeeamBRJobTimelineHelper.generateItemTimelineTabs(
        this.repository, this.subsystem, this.itemId
      );
      tabs.push(...timelineTabs);
    }

    return tabs;
  }

  /**
   * Create graph tabs based on METRIC_SETS configuration
   */
  private async createGraphTabs(): Promise<Tab<Box>[]> {
    // Check if this subsystem has metrics
    const metricSetKey = SUBSYSTEM_TO_METRIC_SET[this.subsystem];
    if (!metricSetKey) {
      return [];
    }

    const metricSet = METRIC_SETS[metricSetKey] as { item?: { title: string; metrics: any[] }[] };
    if (!metricSet || !metricSet.item) {
      return [];
    }

    // Create tabs from item configuration
    const tabFactory = new TabFactory(
      ClassKey.BACKUP,
      HWTYPE as any,
      this.subsystem,
      [this.itemId]
    );

    for (const config of metricSet.item) {
      const metrics = config.metrics.map((m: any) => ({
        metric: m.metric,
        color: m.color,
        default: m.chartType,
        stacked: m.stacked,
        order: m.order
      }));

      tabFactory.addTab(
        config.title,
        metrics,
        undefined,
        undefined,
        false // Not aggregated for individual items
      );
    }

    return tabFactory.getTabs();
  }
}
