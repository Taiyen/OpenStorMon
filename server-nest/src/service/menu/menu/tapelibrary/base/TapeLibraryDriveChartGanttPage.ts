import { TapeLibraryChartGanttPage, ChartConfig } from './TapeLibraryChartGanttPage';
import { Request } from 'express';
import { Metric, FourGraphBox } from '@xormon/common/pageResponse.dto';
import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';

/**
 * Abstract base class for Tape Library Drive Pages with Chart and Gantt diagram
 * Provides functionality for individual drive with performance chart and operational Gantt diagram
 */
export abstract class TapeLibraryDriveChartGanttPage extends TapeLibraryChartGanttPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get page title with drive information
   */
  async getPageTitle(): Promise<string> {
    try {
      const driveInfo = await this.getDriveInfo();
      return `Drive Performance - ${driveInfo?.location || driveInfo?.driveName || this.itemId}`;
    } catch (error) {
      return `Drive Performance - ${this.itemId}`;
    }
  }

  /**
   * Get main tab title - override for custom title
   */
  protected getMainTabTitle(): string {
    return 'Drive Usage';
  }

  /**
   * Get section header text - override for custom header
   */
  protected getSectionHeaderText(): string {
    return 'Drive Performance Metrics and Operational Timeline';
  }

  /**
   * Override refresh page type - single drive pages are registered as 'drive' handler
   */
  protected getRefreshPageType(): string {
    return 'drive';
  }

  /**
   * Get drive IDs for Gantt diagram - single drive
   */
  protected async getDriveIds(): Promise<string[]> {
    return [this.itemId];
  }

  /**
   * Get chart configuration for drive performance metrics
   * Can be overridden by subclasses for custom metrics
   */
  protected getChartConfig(): ChartConfig | null | Promise<ChartConfig | null> | FourGraphBox | Promise<FourGraphBox | null> {
    // Chart configuration - can be overridden by subclasses
    return {
      title: 'Drive Performance Metrics',
      itemIds: [this.itemId],
      metrics: [
        {
          metric: 'drive_has_cartridge',
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
          label: 'Used Drive',
          color: Color.metric.primary
        } as Metric
      ]
    };
  }

  /**
   * Get drive information
   * Must be implemented by subclasses to handle specific data loading
   */
  protected abstract getDriveInfo(): Promise<any>;
}