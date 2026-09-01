import { VeeamBRPage } from '../../base/VeeamBRPage';
import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { METRIC_SETS, SUBSYSTEM_TO_METRIC_SET } from '../../config/metrics';
import { repositoryCategories, jobCategories } from '../../config/menu.config';
import { VeeamBRJobTimelineHelper } from '../../helpers/VeeamBRJobTimelineHelper';

const HWTYPE = 'veeambr';

/**
 * Generic Graph page for VeeamBR
 * Generates tabs with graphs based on METRIC_SETS configuration
 */
export class VeeamBRGraphPage extends VeeamBRPage {
  private subsystem: string;
  private repoTypeFilter?: string; // 'backup' or 'objectstorage' for repository filtering

  constructor(
    subsystem: string,
    itemId?: string,
    request?: any,
    groupId?: string,
    repoTypeFilter?: string
  ) {
    super(itemId, request, groupId);
    this.subsystem = subsystem;
    this.repoTypeFilter = repoTypeFilter;
  }

  protected async getPageTitle(): Promise<string> {
    if (this.subsystem === 'device') {
      const deviceInfo = await this.repository.getDeviceInfo(this.getDeviceId());
      return deviceInfo?.label || 'Totals';
    }

    if (this.subsystem === 'repository' && this.repoTypeFilter) {
      const repoConfig = repositoryCategories[this.repoTypeFilter];
      if (repoConfig) {
        return `${repoConfig.label} - Capacity`;
      }
    }

    return `${this.subsystem} - Graphs`;
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    // Get item IDs for graphs
    const itemIds = await this.getItemIds();
    if (itemIds.length === 0) {
      return tabs;
    }

    // Get metric set configuration
    const metricSet = this.getMetricSetConfig();
    if (!metricSet) {
      return tabs;
    }

    // Determine which graphs to show (totals or capacity or item)
    const graphConfigs = this.getGraphConfigs(metricSet);
    if (!graphConfigs || graphConfigs.length === 0) {
      return tabs;
    }

    // Get subsystem for metrics table
    const metricsSubsystem = this.getMetricsSubsystem();

    // Create tabs from configuration
    const tabFactory = new TabFactory(
      ClassKey.BACKUP,
      HWTYPE as any,
      metricsSubsystem,
      itemIds
    );

    for (const config of graphConfigs) {
      const metrics = config.metrics.map(m => ({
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
        config.aggregated !== false // Default to aggregated
      );
    }

    tabs.push(...tabFactory.getTabs());

    // Append Job Timeline tabs for job-related subsystems
    const timelineTabs = await this.getJobTimelineTabs();
    tabs.push(...timelineTabs);

    return tabs;
  }

  /**
   * Generate Job Timeline table tabs based on current subsystem level.
   * - Jobs Totals: all jobs + per-type filtered tabs
   * - Job Type Totals: jobs of that specific type
   */
  private async getJobTimelineTabs(): Promise<Tab<Box>[]> {
    const deviceId = this.getDeviceId();

    if (this.subsystem === 'jobs') {
      return VeeamBRJobTimelineHelper.generateTotalsTimelineTabs(
        this.repository, deviceId
      );
    }

    if (VeeamBRJobTimelineHelper.isJobSubsystem(this.subsystem)) {
      const config = Object.values(jobCategories).find(c => c.subsystem === this.subsystem);
      return VeeamBRJobTimelineHelper.generateTypeTimelineTabs(
        this.repository, deviceId, this.subsystem, config?.timelineViews
      );
    }

    return [];
  }

  /**
   * Get item IDs for the graphs
   */
  private async getItemIds(): Promise<string[]> {
    const deviceId = this.getDeviceId();

    if (this.subsystem === 'device') {
      // For device totals, use the device ID itself
      return [deviceId];
    }

    if (this.subsystem === 'jobs') {
      // For jobs totals, get all job items across all job types
      const allJobItems: string[] = [];

      for (const [key, config] of Object.entries(jobCategories)) {
        const jobs = await this.repository.findBySubsystem(config.subsystem, deviceId);
        allJobItems.push(...jobs.map(j => j.item_id));
      }

      return allJobItems;
    }

    if (this.subsystem === 'repository' || this.subsystem === 'objectstorage' || this.subsystem === 'scaleoutrepository') {
      // Get repositories by subsystem
      if (this.repoTypeFilter) {
        const repoConfig = repositoryCategories[this.repoTypeFilter];
        if (repoConfig) {
          // Load repositories for this specific category by its subsystem
          const items = await this.repository.findBySubsystem(repoConfig.subsystem, deviceId);
          return items.map(r => r.item_id);
        }
      }

      // All repositories of this subsystem
      const items = await this.repository.findBySubsystem(this.subsystem, deviceId);
      return items.map(r => r.item_id);
    }

    // For other subsystems, get items by subsystem
    const items = await this.repository.findBySubsystem(this.subsystem, deviceId);
    return items.map(i => i.item_id);
  }

  /**
   * Get metric set configuration for the subsystem
   */
  private getMetricSetConfig(): any {
    // Try to get from SUBSYSTEM_TO_METRIC_SET mapping first
    const metricSetKey = SUBSYSTEM_TO_METRIC_SET[this.subsystem];
    if (metricSetKey && METRIC_SETS[metricSetKey]) {
      return METRIC_SETS[metricSetKey];
    }

    // Jobs totals (aggregated) - special case not in SUBSYSTEM_TO_METRIC_SET
    if (this.subsystem === 'jobs') {
      return METRIC_SETS.job;
    }

    return null;
  }

  /**
   * Get graph configurations based on page type
   */
  private getGraphConfigs(metricSet: any): any[] {
    // For device, use totals
    if (this.subsystem === 'device' && metricSet.totals) {
      return metricSet.totals;
    }

    // For jobs totals (aggregated), use totals
    if (this.subsystem === 'jobs' && metricSet.totals) {
      return metricSet.totals;
    }

    // For repository capacity pages (all repo types), use capacity config
    if (this.repoTypeFilter && metricSet.capacity) {
      return metricSet.capacity;
    }

    // For individual items, use item config
    if (metricSet.item) {
      return metricSet.item;
    }

    // Fallback to totals or capacity
    return metricSet.totals || metricSet.capacity || [];
  }

  /**
   * Get the subsystem name for metrics table
   */
  private getMetricsSubsystem(): string {
    // Jobs totals - metrics are aggregated from all job types, use first job type subsystem
    if (this.subsystem === 'jobs') {
      const firstJobCategory = Object.values(jobCategories)[0];
      return firstJobCategory?.subsystem || 'vmbackup';
    }

    // For all other subsystems, return as-is (metrics table name matches subsystem)
    return this.subsystem;
  }
}
