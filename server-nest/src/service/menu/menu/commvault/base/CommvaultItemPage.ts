import { CommvaultPage } from './CommvaultPage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { Request } from 'express';
import { TabFactory } from '../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { getMetricSetForSubsystem, MetricGraphConfig } from '../config/metrics';
import { Table } from '../../Table';
import { SUBSYSTEM_TO_METRIC_SET } from '../config/metrics';
import { CommvaultConfigurationHelper } from '../helpers/CommvaultConfigurationHelper';
import { CommvaultTransformHelper } from '../helpers/CommvaultTransformHelper';

/**
 * Item Page for individual items (Storage, MediaAgent, etc.)
 * Creates tabs with graphs based on metric configuration OR configuration views
 * Generic and configurable
 */
export class CommvaultItemPage extends CommvaultPage {
  private subsystem: string;
  private configTabs: string[];  // View names to display as tabs (e.g., ['details', 'properties'])

  constructor(
    subsystem: string,
    tabs: string[],  // View names for configuration tabs (e.g., ['details'])
    itemId?: string,
    request?: Request,
    groupId?: string
  ) {
    super(itemId, request, groupId);
    this.subsystem = subsystem;
    this.configTabs = tabs || [];
  }

  protected async getPageTitle(): Promise<string> {
    // Get item label
    if (!this.itemId) return 'Item';

    const item = await this.repository.getItemWithProperties(this.itemId);
    return item?.label || 'Item';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    if (!this.itemId) {
      const errorBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'No item ID provided'
      };
      return [{
        title: 'Error',
        content: [errorBox]
      }];
    }

    const tabs: Tab<Box>[] = [];

    // Priority 1: Check if this subsystem has metrics configured (GRAPHS FIRST!)
    const metricSet = getMetricSetForSubsystem(this.subsystem);

    if (metricSet && metricSet.item && metricSet.item.length > 0) {
      // Create graphs dynamically based on metric configuration
      const metricTabs = await this.createMetricTabs(metricSet.item);
      tabs.push(...metricTabs);
    }

    // Priority 2: Create configuration tabs if specified in configTabs (AFTER METRICS!)
    if (this.configTabs && this.configTabs.length > 0) {
      const configurationTabs = await this.createConfigurationTabs();
      if (configurationTabs.length > 0) {
        tabs.push(...configurationTabs);
      }
    }

    // If no tabs created
    if (tabs.length === 0) {
      const todoBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'Item details - no metrics available'
      };
      tabs.push({
        title: 'Overview',
        content: [todoBox]
      });
    }

    return tabs;
  }

  /**
   * Create configuration tabs from views (for items without metrics/graphs)
   * Method that automatically handles:
   * - Regular views with keys: ['key1', 'key2']
   * - Special views with sections: { section1: ['key1'], section2: ['key2'] }
   */
  private async createConfigurationTabs(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Load data for this specific item
      const loader = this.loaderFactory.getLoader(this.subsystem);
      const itemData = await loader.loadOne(this.itemId!);

      if (!itemData) {
        console.warn(`[CommvaultItemPage] No data found for item ${this.itemId}`);
        return tabs;
      }

      // Convert to array if needed (createTableFromView expects array)
      const dataArray = Array.isArray(itemData) ? itemData : [itemData];

      // Create tabs for each specified view
      for (const viewName of this.configTabs) {
        try {
          const view = CommvaultConfigurationHelper.getView(this.subsystem, viewName) as any;

          if (!view) {
            console.warn(`[CommvaultItemPage] View '${viewName}' not found for subsystem ${this.subsystem}`);
            continue;
          }

          // Detect view type: sections (special) or keys (regular)
          if (view.sections) {
            // Special view with sections (e.g., jobDetails)
            const tab = await this.createTabWithSections(view, itemData);
            if (tab) {
              tabs.push(tab);
            }
          } else {
            // Regular view with keys
            const table = this.createTableFromView(this.subsystem, viewName, dataArray);
            tabs.push({
              title: view.title,
              content: [table]
            });
          }
        } catch (error) {
          console.error(`[CommvaultItemPage] Error creating tab for view '${viewName}':`, error);
          // Skip invalid views but continue with others
        }
      }

      return tabs;
    } catch (error) {
      console.error(`[CommvaultItemPage] Error creating configuration tabs:`, error);
      return tabs;
    }
  }

  /**
   * Create tab from view with sections
   * Generic method for any view that uses sections instead of keys
   * E.g., jobDetails: {
   *   sections: {
   *     jobOverview: { title: 'Job Overview', keys: ['job_id', ...] },
   *     performanceData: { title: 'Performance & Data', keys: [...] }
   *   }
   * }
   */
  private async createTabWithSections(view: any, itemData: any): Promise<Tab<Box> | null> {
    try {
      if (!view.sections) {
        console.warn(`[CommvaultItemPage] View doesn't have sections`);
        return null;
      }

      const tab: Tab<Box> = {
        title: view.title,
        content: []
      };

      // Add each section - titles come from configuration
      for (const [sectionKey, section] of Object.entries(view.sections)) {
        const sectionConfig = section as any;

        // Support both new format (with title) and legacy format (array of keys)
        const sectionTitle = sectionConfig.title || this.formatSectionKey(sectionKey);
        const sectionKeys = sectionConfig.keys || sectionConfig;  // Fallback to array for legacy

        this.addSection(tab, sectionTitle, this.subsystem, sectionKeys as string[], itemData);
      }

      return tab;

    } catch (error) {
      console.error(`[CommvaultItemPage] Error creating tab with sections:`, error);
      return null;
    }
  }

  /**
   * Format section key to human-readable title (fallback for legacy configs)
   * E.g., 'jobOverview' -> 'Job Overview'
   */
  private formatSectionKey(key: string): string {
    return key
      .replace(/([A-Z])/g, ' $1')  // Add space before capital letters
      .replace(/^./, str => str.toUpperCase())  // Capitalize first letter
      .trim();
  }

  /**
   * Add a section with header and table to the tab
   */
  private addSection(tab: Tab<Box>, title: string, subsystem: string, keys: string[], jobData: any): void {
    tab.content.push({
      type: BOX_TYPE.TextBox,
      text: title,
      styleClass: TEXT_STYLE_CLASS.h2
    } as TextBox);

    const table = this.createSectionTable(subsystem, keys, jobData);
    tab.content.push(table.generateBox());
  }

  /**
   * Create a table for a section with specific keys using helper
   * Creates columnar layout (properties as columns, values as one row)
   */
  private createSectionTable(subsystem: string, keys: string[], jobData: any): Table {
    const table = new Table();

    // Get columns for these keys using helper
    const columns = CommvaultConfigurationHelper.getColumnsByKeys(subsystem, keys);

    // Add headers for each property (columnar layout)
    for (const column of columns) {
      table.addHeader({
        value: column.label,
        number: column.number,
        unit: column.unit,
        prefix: column.prefix,
        decimal: column.decimal,
        trim: column.trim
      });
    }

    // Create one row with all values
    const rowData: any[] = [];
    for (let i = 0; i < columns.length; i++) {
      const column = columns[i];
      const value = jobData[column.key];

      // Skip if no value
      if (value === undefined || value === null) {
        rowData.push({ order: i, value: null });
        continue;
      }

      // Transform value if needed
      let displayValue = value;
      let isNumber = column.number;
      if (column.transform) {
        const transformFn = (CommvaultTransformHelper as any)[column.transform];
        if (typeof transformFn === 'function') {
          displayValue = transformFn.call(CommvaultTransformHelper, value);
          isNumber = false;
        }
      }

      rowData.push({
        order: i,
        value: displayValue,
        number: isNumber
      });
    }

    table.addRow(rowData);
    return table;
  }

  /**
   * Create tabs with metrics graphs for individual item
   * Generic method that works with any metric configuration
   */
  private async createMetricTabs(metricConfigs: MetricGraphConfig[]): Promise<Tab<Box>[]> {
    try {
      if (!this.itemId) {
        throw new Error('No itemId provided');
      }

      // console.log(`[CommvaultItemPage] Creating metric tabs for item ${this.itemId}, subsystem: ${this.subsystem}, tabs: ${JSON.stringify(metricConfigs.map(t => t.title))}`);
      //console.log(`[CommvaultItemPage] TabFactory will look for metrics in table: metrics_${this.hwType}_${this.subsystem}`);

      // Create TabFactory for single item (no aggregation)
      // Subsystem comes from URL (e.g., 'sqlbackup'), which matches the metrics table name
      const tabFactory = new TabFactory(
        ClassKey.BACKUP,
        this.hwType as any,
        this.subsystem,
        [this.itemId]
      );

      // Dynamically add tabs based on metric configuration
      for (const tabConfig of metricConfigs) {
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
              false  // aggregated = false for individual items
            );
          } else {
            tabFactory.addTab(
              tabConfig.title,
              metricObj,
              undefined,
              undefined,
              false  // aggregated = false for individual items
            );
          }
        } else {
          // Multiple metrics in one tab (e.g., Capacity with free+used)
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
              false  // aggregated = false for individual items
            );
          } else {
            tabFactory.addTab(
              tabConfig.title,
              metrics,
              undefined,
              undefined,
              false  // aggregated = false for individual items
            );
          }
        }
      }

      // Get tabs from factory
      const tabs = tabFactory.getTabs();

      // Note: Current Jobs tab is only for MediaAgents, not for jobs
      // It will be handled separately in MediaAgent-specific page if needed

      return tabs;
    } catch (error) {
      console.error(`[CommvaultItemPage] Error creating metric tabs:`, error);
      const errorBox: TextBox = {
        type: BOX_TYPE.TextBox,
        text: 'Error loading item metrics'
      };
      return [{
        title: 'Error',
        content: [errorBox]
      }];
    }
  }
}

