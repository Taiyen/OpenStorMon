import { TapeLibraryPage } from './TapeLibraryPage';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { Summary } from '@xormon/service/menu/menu/Summary';
import { DriveGanttTable, DriveGanttGroup } from '@xormon/service/menu/menu/DriveGanttTable';
import { Table } from '@xormon/service/menu/menu/Table';
import { TabFactory, MPDefault } from '@xormon/service/menu/menu/TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { RootFolderResolver } from '../utils/RootFolderResolver';
import { User } from '@xormon/service/users/User';
import { URL } from '@xormon/service/menu/menu/URL';
import { Settings } from '@xormon/service/configuration/Settings';

/**
 * Base class for Tape Library Device Overview Pages
 * Provides common functionality for device overview with Summary component and Gantt diagram
 */
export abstract class TapeLibraryDeviceOverviewPage extends TapeLibraryPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);

    // Initialize rootFolder based on hwType property
    this.initializeRootFolder();
  }

  /**
   * Initialize the correct rootFolder based on hwType
   */
  protected initializeRootFolder(): void {
    const hwType = (this as any).hwType;
    RootFolderResolver.setRootFolder(this, hwType);
  }

  /**
   * Get page title with device information
   */
  protected async getPageTitle(): Promise<string> {
    return `Device Overview`;
  }

  /**
   * Get content using 2 separate tabs: Gantt diagram and Summary component
   * When customStartEnd is set (date range refresh), return lightweight page with only Gantt tab
   */
  protected async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Lightweight response for date range refresh - only return StateTimeline data
      if (this.customStartEnd) {
        const ganttTab = await this.createGanttTab();
        if (ganttTab) {
          tabs.push(ganttTab);
        }
        return tabs;
      }

      // Full page load - all tabs
      // Tab 1: Device Overview - Summary component
      const summaryTab = await this.createSummaryTab();
      if (summaryTab) {
        tabs.push(summaryTab);
      }

      // Tab 2: Performance & Operations - Gantt diagram with legend
      const ganttTab = await this.createGanttTab();
      if (ganttTab) {
        tabs.push(ganttTab);
      }

      // Tab 3: Drive Totals - drives_total and drives_with_cartridge
      const totalsTab = await this.createDriveTotalsTab();
      if (totalsTab) {
        tabs.push(totalsTab);
      }

      return tabs;

    } catch (error) {
      //console.error(`[${this.constructor.name}] Error generating content:`, error);
      return [];
    }
  }

  /**
   * Create Tab 2: Performance & Operations with Gantt diagram and legend
   */
  private async createGanttTab(): Promise<Tab<Box> | null> {
    try {
      const ganttTab: Tab<Box> = {
        title: 'Drive Usage',
        content: []
      };

      // Add section header
      ganttTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Drives Operational Timeline',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Legend is now integrated into the Gantt diagram via Help system

      // Add Gantt diagram
      const ganttDiagram = await this.createDriveGanttDiagram();
      if (ganttDiagram) {
        ganttTab.content.push(ganttDiagram);
      } else {
        ganttTab.content.push({
          type: BOX_TYPE.TextBox,
          text: 'No drive utilization data available'
        } as TextBox);
      }

      return ganttTab;

    } catch (error) {
      //console.error(`[${this.constructor.name}] Error creating Gantt tab:`, error);
      return null;
    }
  }

  /**
   * Create Tab 3: Drive Totals with drives_total and drives_with_cartridge charts
   */
  private async createDriveTotalsTab(): Promise<Tab<Box> | null> {
    try {
      const totalsTab: Tab<Box> = {
        title: 'Drive Totals',
        content: []
      };

      // Add section header
      totalsTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Drive Count Statistics',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Use this.itemId directly as it's already the parent device ID
      const parentDeviceId = this.itemId;

      // Create TabFactory for device subsystem with drives_total and drives_with_cartridge metrics
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.hwType as any,
        'device',
        [parentDeviceId]
      );

      // Add combined chart with both metrics (two lines in one chart)
      tabFactory.addTab('Drive Statistics',
        [
          {
            metric: 'drives_total',
            color: Color.metric.data.capacity.total,
            default: MPDefault.LINE,
            label: 'Total Drives'
          },
          {
            metric: 'drives_with_cartridge',
            color: Color.metric.data.capacity.used,
            default: MPDefault.LINE,
            label: 'Used Drives'
          }
        ],
        'Drive count statistics over time - total drives vs drives with cartridges'
      );

      // Get generated tabs
      const charts = tabFactory.getTabs();
      if (charts && charts.length > 0) {
        // Add all charts to the tab content
        charts.forEach(chart => {
          if (chart.content) {
            totalsTab.content.push(...chart.content);
          }
        });
      } else {
        totalsTab.content.push({
          type: BOX_TYPE.TextBox,
          text: 'No drive totals data available'
        } as TextBox);
      }

      return totalsTab;

    } catch (error) {
      //console.error(`[${this.constructor.name}] Error creating drive totals tab:`, error);
      return null;
    }
  }

  /**
   * Create Tab 3: Device Overview with Summary component
   */
  private async createSummaryTab(): Promise<Tab<Box> | null> {
    try {
      // Use Summary component - it will automatically use overview definition from Tape.ts
      const summary = await (new Summary(this.itemId, this.request)).gen();
      if (summary) {
        // Convert summary to tab format
        const summaryTab: Tab<Box> = {
          title: 'Summary',
          content: [...summary.content] // Copy summary content
        };

        return summaryTab;
      }

      return null;

    } catch (error) {
      //console.error(`[${this.constructor.name}] Error creating summary tab:`, error);
      return null;
    }
  }

  /**
   * Get timezone for Gantt display
   * Priority: User timezone > GLOB_DEFAULT_TIMEZONE > Etc/UTC
   */
  private async getDisplayTimezone(): Promise<string> {
    try {
      // Try to get user-specific timezone
      if (this.request) {
        const user = await User.getUserByRequest(this.request);
        if (user?.timezone && user.timezone !== 'Etc/UTC') {
          return user.timezone;
        }
      }

      // Fallback to global default timezone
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
      // Get all drives for this device (from all logical libraries)
      const drives = await this.getDrives();
      const driveIds = drives.map(drive => drive.driveId || drive.item_id);

      if (driveIds.length === 0) {
        //console.warn(`[${this.constructor.name}] No drives found for Gantt diagram`);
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
        }
      ];

      // Generate API URL for refresh/date change
      const apiUrl = URL.generate(this.hwType, 'device-overview', this.itemId, undefined, undefined, this.group_id);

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
      //console.error(`[${this.constructor.name}] Error creating drive Gantt diagram:`, error);
      return null;
    }
  }



  /**
   * Get drives for this device (from all logical libraries)
   */
  private async getDrives(): Promise<any[]> {
    try {
      const allDrives: any[] = [];
      try {
        // Pass hwType to repository to filter drives by hardware type
        const drives = await this.repository.getDrives(this.itemId, this.hwType);
        allDrives.push(...drives);
      } catch (error) {
        //console.warn(`[${this.constructor.name}.getDrives] Error getting drives for logical library ${logicalLibrary.logicalLibraryId}:`, error);
      }


      return allDrives;

    } catch (error) {
      //console.error(`[${this.constructor.name}.getDrives] Error:`, error);
      return [];
    }
  }
}