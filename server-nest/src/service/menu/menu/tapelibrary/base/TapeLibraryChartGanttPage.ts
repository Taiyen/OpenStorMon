import { TapeLibraryPage } from './TapeLibraryPage';
import { Tab, Box, TextBox, FourGraphBox, Metric } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { DriveGanttTable, DriveGanttGroup } from '@xormon/service/menu/menu/DriveGanttTable';
import { BOX_TYPE, TEXT_STYLE_CLASS, CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { User } from '@xormon/service/users/User';
import { URL } from '@xormon/service/menu/menu/URL';
import { Settings } from '@xormon/service/configuration/Settings';

/**
 * Abstract base class for Tape Library Pages with Chart and Gantt diagram combination
 * Provides flexible functionality for creating pages with both charts and Gantt diagrams
 */
export abstract class TapeLibraryChartGanttPage extends TapeLibraryPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get content with Chart and Gantt diagram
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Create main tab with chart and Gantt diagram
      const mainTab = await this.createMainTab();
      if (mainTab) {
        tabs.push(mainTab);
      }

      return tabs;

    } catch (error) {
      console.error(`[${this.constructor.name}] Error generating content:`, error);
      return [{
        title: 'Error',
        content: [{
          type: BOX_TYPE.TextBox,
          text: `Error loading data: ${error.message}`
        } as TextBox]
      }];
    }
  }

  /**
   * Create main tab with chart and Gantt diagram
   * When customStartEnd is set (date range refresh), return lightweight content with only Gantt diagram
   */
  private async createMainTab(): Promise<Tab<Box> | null> {
    try {
      const mainTab: Tab<Box> = {
        title: this.getMainTabTitle(),
        content: []
      };

      // Lightweight response for date range refresh - only Gantt diagram
      if (this.customStartEnd) {
        const ganttDiagram = await this.createDriveGanttDiagram();
        if (ganttDiagram) {
          mainTab.content.push(ganttDiagram);
        } else {
          mainTab.content.push({
            type: BOX_TYPE.TextBox,
            text: 'No drive utilization data available'
          } as TextBox);
        }
        return mainTab;
      }

      // Full page load - all content
      // Add section header
      mainTab.content.push({
        type: BOX_TYPE.TextBox,
        text: this.getSectionHeaderText(),
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Add chart if configured
      const chart = await this.createChart();
      if (chart) {
        mainTab.content.push(chart);
      }

      // Add Gantt diagram
      const ganttDiagram = await this.createDriveGanttDiagram();
      if (ganttDiagram) {
        mainTab.content.push(ganttDiagram);
      } else {
        mainTab.content.push({
          type: BOX_TYPE.TextBox,
          text: 'No drive utilization data available'
        } as TextBox);
      }

      return mainTab;

    } catch (error) {
      console.error(`[${this.constructor.name}] Error creating main tab:`, error);
      return null;
    }
  }

  /**
   * Create chart component
   * Can be overridden by subclasses to provide custom chart implementation
   */
  protected async createChart(): Promise<Box | null> {
    try {
      const chartConfig = await Promise.resolve(this.getChartConfig());
      if (!chartConfig) {
        return null; // No chart configured
      }

      // If chartConfig already contains a Box (from TabFactory), return it directly
      if ('type' in chartConfig) {
        return chartConfig as Box;
      }

      // Otherwise, create FourGraphBox from ChartConfig
      const { metrics, title, itemIds } = chartConfig;

      return {
        type: BOX_TYPE.FourGraphBox,
        metrics: metrics,
        uuids: itemIds,
        aggregated: false,
        label: title
      } as FourGraphBox;

    } catch (error) {
      console.error(`[${this.constructor.name}] Error creating chart:`, error);
      return null;
    }
  }

  /**
   * Get timezone for Gantt display
   */
  private async getDisplayTimezone(): Promise<string> {
    try {
      if (this.request) {
        const user = await User.getUserByRequest(this.request);
        if (user?.timezone && user.timezone !== 'Etc/UTC') {
          return user.timezone;
        }
      }
      const settings = await Settings.get({ keys: ['GLOB_DEFAULT_TIMEZONE'] });
      return settings['GLOB_DEFAULT_TIMEZONE'] || 'Etc/UTC';
    } catch (error) {
      return 'Etc/UTC';
    }
  }

  /**
   * Create drive Gantt diagram for operational status
   */
  private async createDriveGanttDiagram(): Promise<any> {
    try {
      const driveIds = await this.getDriveIds();

      if (driveIds.length === 0) {
        console.warn(`[${this.constructor.name}] No drives found for Gantt diagram`);
        return null;
      }

      // Get display timezone (from frontend refresh request or user settings)
      // If customStartEnd has timezone (from frontend refresh request), use it; otherwise get from user settings
      const timezone = this.customStartEnd?.timezone || await this.getDisplayTimezone();

      // Define time range - use customStartEnd if provided (from date picker), otherwise last 2 days
      const startEnd = this.customStartEnd || DriveGanttTable.generateLastHoursRange();

      // Define metrics to load
      const groups: DriveGanttGroup[] = [
        {
          metric: 'drive_operation',
          label: 'Drive Operation State'
        },
        {
          metric: 'drive_has_cartridge',
          label: 'Cartridge Loaded'
        }
      ];

      // Generate API URL for refresh/date change - subclasses override getRefreshPageType()
      const apiUrl = URL.generate(this.hwType, this.getRefreshPageType(), this.itemId, undefined, undefined, this.group_id);

      // Create Gantt table with 5-minute intervals
      const ganttTable = new DriveGanttTable(groups, startEnd, 'Drive', 5);
      ganttTable.setDeviceType(this.hwType);
      ganttTable.setGroupId(this.group_id);
      ganttTable.setStretch();
      ganttTable.addItemIds(driveIds);
      ganttTable.setTimezone(timezone);
      ganttTable.setApiUrl(apiUrl);

      return await ganttTable.genStateTimelineBox();

    } catch (error) {
      console.error(`[${this.constructor.name}] Error creating drive Gantt diagram:`, error);
      return null;
    }
  }

  /**
   * Get main tab title
   * Can be overridden by subclasses for custom titles
   */
  protected getMainTabTitle(): string {
    return 'Summary';
  }

  /**
   * Get section header text
   * Can be overridden by subclasses for custom headers
   */
  protected getSectionHeaderText(): string {
    return 'Drive Performance and Operational Status';
  }

  /**
   * Get page type used for Gantt refresh API URL when the user changes the date.
   * Subclasses should override this to return the page type their handler is registered under.
   */
  protected getRefreshPageType(): string {
    return 'drives-utilization';
  }

  /**
   * Get chart configuration
   * Must be implemented by subclasses to provide chart configuration
   * Return null if no chart should be displayed
   */
  protected abstract getChartConfig(): ChartConfig | null | Promise<ChartConfig | null> | FourGraphBox | Promise<FourGraphBox | null> | Promise<ChartConfig | FourGraphBox | null>;

  /**
   * Get drive IDs for Gantt diagram
   * Must be implemented by subclasses to provide specific drive IDs
   */
  protected abstract getDriveIds(): Promise<string[]>;
}

/**
 * Configuration interface for chart creation
 */
export interface ChartConfig {
  title: string;
  metrics: Metric[];
  itemIds: string[];
}