import { TapeLibraryPage } from './TapeLibraryPage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { DriveGanttTable, DriveGanttGroup } from '@xormon/service/menu/menu/DriveGanttTable';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { User } from '@xormon/service/users/User';
import { URL } from '@xormon/service/menu/menu/URL';
import { Settings } from '@xormon/service/configuration/Settings';

/**
 * Abstract base class for Tape Library Pages with Gantt diagrams
 * Provides common functionality for creating drive utilization Gantt diagrams
 */
export abstract class TapeLibraryGanttPage extends TapeLibraryPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get content with Gantt diagram
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Create utilization tab with Gantt diagram
      const utilizationTab = await this.createUtilizationTab();
      if (utilizationTab) {
        tabs.push(utilizationTab);
      }

      return tabs;

    } catch (error) {
      console.error(`[${this.constructor.name}] Error generating content:`, error);
      return [{
        title: 'Error',
        content: [{
          type: BOX_TYPE.TextBox,
          text: `Error loading utilization data: ${error.message}`
        } as TextBox]
      }];
    }
  }

  /**
   * Create utilization tab with Gantt diagram
   */
  private async createUtilizationTab(): Promise<Tab<Box> | null> {
    try {
      const utilizationTab: Tab<Box> = {
        title: this.getUtilizationTabTitle(),
        content: []
      };

      // Add section header
      utilizationTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Drive Operational Status - Timeline View',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Add Gantt diagram
      const ganttDiagram = await this.createDriveGanttDiagram();
      if (ganttDiagram) {
        utilizationTab.content.push(ganttDiagram);
      } else {
        utilizationTab.content.push({
          type: BOX_TYPE.TextBox,
          text: 'No drive utilization data available'
        } as TextBox);
      }

      return utilizationTab;

    } catch (error) {
      console.error(`[${this.constructor.name}] Error creating utilization tab:`, error);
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
      //console.log(`[${this.constructor.name}] Creating Gantt diagram for: ${this.itemId}`);

      // Get drive IDs from subclass implementation
      const driveIds = await this.getDriveIds();

      if (driveIds.length === 0) {
        console.warn(`[${this.constructor.name}] No drives found for Gantt diagram`);
        return null;
      }

      //console.log(`[${this.constructor.name}] Found ${driveIds.length} drives for Gantt diagram:`, driveIds);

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

      // Generate API URL for refresh/date change
      const apiUrl = URL.generate(this.hwType, 'gantt', this.itemId, undefined, undefined, this.group_id);

      // Create Gantt table with 5-minute intervals
      const ganttTable = new DriveGanttTable(groups, startEnd, 'Drive', 5);
      ganttTable.setDeviceType(this.hwType); // Set device type for proper state mapping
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
   * Get utilization tab title
   * Can be overridden by subclasses for custom titles
   */
  protected getUtilizationTabTitle(): string {
    return 'Utilization';
  }

  /**
   * Get drive IDs for Gantt diagram
   * Must be implemented by subclasses to provide specific drive IDs
   */
  protected abstract getDriveIds(): Promise<string[]>;
}