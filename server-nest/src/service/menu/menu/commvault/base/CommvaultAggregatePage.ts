import { CommvaultPage } from './CommvaultPage';
import { Tab, Box, TableBox, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { Request } from 'express';
import { Table, ITableColumn } from '../../Table';
import { URL } from '../../URL';
import { CommvaultConfigurationHelper } from '../helpers/CommvaultConfigurationHelper';
import { CommvaultTransformHelper } from '../helpers/CommvaultTransformHelper';
import { determineStatusFromString, getStatusOrder } from '../helpers/CommvaultHealthStatusHelper';
import { TabFactory, MPDefault } from '../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { getMetricSetForSubsystem } from '../config/metrics';
import { hasItemPages, jobsCategories } from '../config/menu.config.v2';

/**
 * Aggregate Page for Storage Categories
 *
 * Handles:
 * - healthstatus: Shows table of all items in category
 * - totals:
 * - capacity:
 */
export class CommvaultAggregatePage extends CommvaultPage {
  private categoryKey: string;      // e.g., 'mediaagents'
  private subsystem: string;         // e.g., 'mediaagent'
  private pageType: 'healthstatus' | 'totals' | 'capacity';

  constructor(
    categoryKey: string,
    subsystem: string,
    pageType: 'healthstatus' | 'totals' | 'capacity',
    itemId?: string,
    request?: Request,
    groupId?: string
  ) {
    super(itemId, request, groupId);
    this.categoryKey = categoryKey;
    this.subsystem = subsystem;
    this.pageType = pageType;
  }

  protected async getPageTitle(): Promise<string> {
    if (this.pageType === 'healthstatus') {
      return 'HealthStatus';
    }
    if (this.pageType === 'capacity') {
      return 'Capacity';
    }
    return 'Totals';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    //console.log(`[CommvaultAggregatePage] Rendering ${this.pageType} for category: ${this.categoryKey}, subsystem: ${this.subsystem}, itemId: ${this.itemId}`);

    if (this.pageType === 'totals' || this.pageType === 'capacity') {
      // Create aggregated graphs for all storage items
      return await this.createTotalsTabs(this.pageType);
    }

    // HealthStatus: Show table of all items with custom formatting
    const deviceId = this.getDeviceId();
    const items = await this.repository.findBySubsystem(this.subsystem, deviceId);

    if (items.length === 0) {
      return [{
        title: 'HealthStatus',
        content: []
      }];
    }

    // Load properties for all items
    const itemIds = items.map(i => i.item_id);
    const propertiesMap = await this.repository.getPropertiesForItems(itemIds);

    // Combine items with properties
    const itemsWithProps = items.map(item => ({
      item_id: item.item_id,
      label: item.label,
      ...propertiesMap[item.item_id] || {}
    }));

    // Sort by status: error (red) first, then warning, ok, unknown
    const sortedItems = itemsWithProps.sort((a: any, b: any) => {
      const statusA = a.status_message || a.status || '';
      const statusB = b.status_message || b.status || '';
      const normalizedA = determineStatusFromString(statusA);
      const normalizedB = determineStatusFromString(statusB);
      return getStatusOrder(normalizedA) - getStatusOrder(normalizedB);
    });

    // Create custom table with formatted status
    const table = this.createHealthStatusTable(sortedItems);

    return [{
      title: 'HealthStatus',
      content: [table]
    }];
  }

  /**
   * Create tabs with aggregated graphs for Totals or Capacity page
   * Uses metric sets from configuration for flexibility
   */
  private async createTotalsTabs(pageType: 'totals' | 'capacity'): Promise<Tab<Box>[]> {
    try {
      // Get metric configuration for this subsystem
      const metricSet = getMetricSetForSubsystem(this.subsystem);

      // Check if the requested metric set exists
      const metricsConfig = metricSet?.[pageType];
      if (!metricSet || !metricsConfig || metricsConfig.length === 0) {
        //console.log(`[CommvaultAggregatePage] No ${pageType} metric set configured for subsystem: ${this.subsystem}`);
        const todoBox: TextBox = {
          type: BOX_TYPE.TextBox,
          text: `${pageType === 'capacity' ? 'Capacity' : 'Totals'} graphs not configured for ${this.subsystem}`
        };
        return [{
          title: pageType === 'capacity' ? 'Capacity' : 'Totals',
          content: [todoBox]
        }];
      }

      // Get all items for this subsystem
      const deviceId = this.getDeviceId();
      let itemIds: string[] = [];
      let items: any[] = [];

      if (this.categoryKey === 'jobs') {
        // For root jobs totals: load ALL jobs (across all types)
        // Jobs have parent = _jobs folder and subsystem by type (sqlbackup, vmbackup, etc.)
        const jobsFolderId = `${deviceId}_jobs`;

        // Load all job types
        const allJobTypes = Object.values(jobsCategories).map(cat => cat.subsystem);
        const allJobs: any[] = [];

        for (const jobType of allJobTypes) {
          const jobsOfType = await this.repository.findBySubsystem(jobType, jobsFolderId);
          allJobs.push(...jobsOfType);
        }

        items = allJobs;
        //console.log(`[CommvaultAggregatePage] Found ${items.length} total jobs across all types for root jobs totals`);
      } else if (Object.keys(jobsCategories).some(key => jobsCategories[key].subsystem === this.subsystem)) {
        // For job type totals (jobs-sqlbackup-totals): find items with subsystem matching job type
        // itemId from URL is device ID, but jobs have parent = _jobs folder
        const jobsFolderId = `${deviceId}_jobs`;
        items = await this.repository.findBySubsystem(this.subsystem, jobsFolderId);
        //console.log(`[CommvaultAggregatePage] Found ${items.length} job items for ${this.subsystem} totals`);
      } else {
        // Normal flow: get items from database (storage, etc.)
        items = await this.repository.findBySubsystem(this.subsystem, deviceId);
        //console.log(`[CommvaultAggregatePage] Found ${items.length} items for ${this.subsystem} totals`);
      }

      if (items.length === 0) {
        //console.log(`[CommvaultAggregatePage] No items found for ${this.categoryKey}`);
        const todoBox: TextBox = {
          type: BOX_TYPE.TextBox,
          text: 'No items found'
        };
        return [{
          title: 'Totals',
          content: [todoBox]
        }];
      }

      // Extract item IDs
      itemIds = items.map(item => item.item_id);

      //console.log(`[CommvaultAggregatePage] Creating graphs for ${itemIds.length} items using metric set (${pageType}): ${JSON.stringify(metricsConfig.map(t => t.title))}`);

      // Determine which subsystem to use for metrics table
      // For root jobs totals, metrics are in job-type specific tables (sqlbackup, vmbackup, etc.)
      // All job tables have the same structure, so we can use any job type subsystem
      // We'll use the subsystem of the first job (or 'sqlbackup' as fallback)
      let metricsSubsystem = this.subsystem;
      if (this.categoryKey === 'jobs' && items.length > 0) {
        // Get subsystem from first job item
        metricsSubsystem = items[0].subsystem || 'sqlbackup';
        //console.log(`[CommvaultAggregatePage] Using subsystem '${metricsSubsystem}' for metrics table (root jobs totals)`);
      }

      // Create TabFactory for aggregated graphs
      const tabFactory = new TabFactory(
        ClassKey.BACKUP,
        this.hwType as any,
        metricsSubsystem,  // Use job type subsystem (e.g., 'sqlbackup') not 'jobs'
        itemIds
      );

      // Dynamically add tabs based on metric configuration
      for (const tabConfig of metricsConfig) {
        // Determine if this tab should be aggregated
        // Use explicit config value if provided, otherwise default to true for totals/capacity
        const shouldAggregate = tabConfig.aggregated !== undefined
          ? tabConfig.aggregated
          : true;

        // Check if any metric has overrideInterval (for 1h data)
        const hasCustomInterval = tabConfig.metrics.some(m => (m as any).overrideInterval);
        const customInterval = hasCustomInterval ? (tabConfig.metrics[0] as any).overrideInterval : undefined;

        // Support both single metric and multiple metrics in one tab
        if (tabConfig.metrics.length === 1) {
          // Single metric tab
          const metricConfig = tabConfig.metrics[0];

          // Build metric object with optional properties
          const metricObj: any = {
            metric: metricConfig.metric,
            color: metricConfig.color,
            default: metricConfig.chartType as any
          };
          if (metricConfig.defaultPrefix) {
            metricObj.defaultPrefix = metricConfig.defaultPrefix;
          }
          if (metricConfig.stacked !== undefined) {
            metricObj.stacked = metricConfig.stacked;
          }
          if (metricConfig.order !== undefined) {
            metricObj.order = metricConfig.order;
          }

          // Use addTabWithInterval if metric has custom interval
          if ((metricConfig as any).overrideInterval) {
            tabFactory.addTabWithInterval(
              tabConfig.title,
              metricObj,
              (metricConfig as any).overrideInterval,
              tabConfig.title,
              undefined,
              shouldAggregate
            );
          } else {
            tabFactory.addTab(
              tabConfig.title,
              metricObj,
              undefined,
              undefined,
              shouldAggregate
            );
          }
        } else {
          // Multiple metrics in one tab
          const metrics = tabConfig.metrics.map(m => {
            const metricObj: any = {
              metric: m.metric,
              color: m.color,
              default: m.chartType as any
            };
            if (m.defaultPrefix) {
              metricObj.defaultPrefix = m.defaultPrefix;
            }
            if (m.stacked !== undefined) {
              metricObj.stacked = m.stacked;
            }
            if (m.order !== undefined) {
              metricObj.order = m.order;
            }
            return metricObj;
          });

          // Use addTabWithInterval if any metric has custom interval
          if (hasCustomInterval) {
            tabFactory.addTabWithInterval(
              tabConfig.title,
              metrics,
              customInterval,
              tabConfig.title,
              undefined,
              shouldAggregate
            );
          } else {
            tabFactory.addTab(
              tabConfig.title,
              metrics,
              undefined,
              undefined,
              shouldAggregate
            );
          }
        }
      }

      return tabFactory.getTabs();
    } catch (error) {
      //console.error(`[CommvaultAggregatePage] Error creating totals tabs:`, error);
      const errorBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'Error loading graphs'
      };
      return [{
        title: 'Error',
        content: [errorBox]
      }];
    }
  }

  /**
   * Create health status table with standard columns: Name | Status | Description
   * Health status data comes from hs-*.json files (loaded into properties by microservice)
   * Consistent with DeviceHealthStatusPage format
   */
  private createHealthStatusTable(data: any[]): TableBox {
    const table = new Table();

    // Add headers - fixed columns for health status
    table
      .addHeader({ value: 'Name', property: 'name', trim: true })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Description', property: 'description', trim: true });

    // Add rows
    data.forEach(item => {
      const row: ITableColumn[] = [];

      // Column 1: Name with URL (only if subsystem has item pages)
      const itemId = item.item_id || item._item_id;
      const itemLabel = item.label || item._item_label || itemId || 'N/A';

      // Check if this subsystem has item pages (itemTabs defined in config)
      const shouldHaveUrl = hasItemPages(this.categoryKey);
      const itemUrl = shouldHaveUrl && itemId ? URL.generate(this.hwType, this.subsystem, itemId) : undefined;

      row.push({
        order: 0,
        value: itemLabel,
        url: itemUrl ? [itemUrl] : undefined
      });

      // Column 2: Status with background color
      // Get status from properties (loaded from hs-*.json by microservice)
      const status = item.status || 'unknown';
      const statusValue = String(status);

      // Use status_message if available for better normalization, otherwise use status value
      const statusDescription = item.status_message || item.statusDescription || item.status_description || '';
      const statusForNormalization = statusDescription || statusValue;
      const normalizedStatus = determineStatusFromString(statusForNormalization);

      row.push({
        order: 1,
        value: statusValue,
        bgStatus: normalizedStatus as any
      });

      // Column 3: Description (from status_message field in hs-*.json)
      const description = item.status_message || item.status_description || 'N/A';
      row.push({
        order: 2,
        value: description
      });

      table.addRow(row);
    });

    // Convert Table to TableBox
    const tableBox = new TableBox();
    tableBox.header = table.getHeaders();
    tableBox.rows = table.getRows();

    return tableBox;
  }
}

