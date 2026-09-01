import { TapeLibraryChartGanttPage, ChartConfig } from './TapeLibraryChartGanttPage';
import { Request } from 'express';
import { Metric, FourGraphBox } from '@xormon/common/pageResponse.dto';
import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { TabFactory, MPDefault } from '../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Color } from '@const/color.constants';

/**
 * Abstract base class for Tape Library Drives Pages with Chart and Gantt diagram
 * Provides functionality for multiple drives with aggregated performance chart and operational Gantt diagram
 */
export abstract class TapeLibraryDrivesChartGanttPage extends TapeLibraryChartGanttPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get page title with logical library information
   */
  async getPageTitle(): Promise<string> {
    try {
      const logicalLibraryInfo = await this.getLogicalLibraryInfo();
      return `Drives Performance - ${logicalLibraryInfo?.name || this.itemId}`;
    } catch (error) {
      return `Drives Performance - ${this.itemId}`;
    }
  }

  /**
   * Get main tab title - override for custom title
   */
  protected getMainTabTitle(): string {
    return 'Drives usage';
  }

  /**
   * Get section header text - override for custom header
   */
  protected getSectionHeaderText(): string {
    return 'Aggregated Drive Performance and Operational Timeline';
  }

  /**
   * Get drive IDs for Gantt diagram - multiple drives from logical library
   */
  protected async getDriveIds(): Promise<string[]> {
    try {
      const drives = await this.getDrivesForLogicalLibrary();
      return drives.map(drive => drive.driveId || drive.item_id);
    } catch (error) {
      console.error(`[${this.constructor.name}] Error getting drive IDs:`, error);
      return [];
    }
  }

  /**
   * Get chart configuration for drive cartridge status using TabFactory
   * Can be overridden by subclasses for custom metrics
   */
  protected async getChartConfig(): Promise<ChartConfig | FourGraphBox | null> {
    try {
      const driveIds = await this.getDriveIds();

      if (driveIds.length === 0) {
        return null; // No drives available
      }

      // Create TabFactory for drive subsystem
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        (this as any).hwType, // Use hwType from subclass or fallback
        'drive',
        driveIds
      );

      // Add cartridge status tab
      tabFactory.addTab("Cartridge Status",
        { metric: "drive_has_cartridge", color: Color.metric.primary, default: MPDefault.LINE },
        "Cartridge Status", undefined, true
      );

      // Get the first tab (we only added one)
      const tabs = tabFactory.getTabs();
      if (tabs.length === 0) {
        return null;
      }

      const firstTab = tabs[0];
      const firstBox = firstTab.content[0] as FourGraphBox;

      // Return the FourGraphBox directly
      return firstBox;
    } catch (error) {
      console.error(`[${this.constructor.name}] Error creating chart config:`, error);
      return null;
    }
  }

  /**
   * Get drives for this logical library
   * Must be implemented by subclasses to handle specific data loading
   */
  protected abstract getDrivesForLogicalLibrary(): Promise<any[]>;

  /**
   * Get logical library information
   * Must be implemented by subclasses to handle specific data loading
   */
  protected abstract getLogicalLibraryInfo(): Promise<any>;
}