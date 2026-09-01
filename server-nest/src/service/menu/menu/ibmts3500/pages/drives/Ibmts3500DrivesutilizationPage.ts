import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryDrivesChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDrivesChartGanttPage';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { TabFactory, MPDefault } from '@xormon/service/menu/menu/TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';
import { DriveGanttTable } from '@xormon/service/menu/menu/DriveGanttTable';

/**
 * IBM TS3500 Drives Utilization Page
 * Displays drives utilization with chart and Gantt diagram for a specific logical library
 */
export class Ibmts3500DrivesutilizationPage extends TapeLibraryDrivesChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS3500;
  }

  /**
   * Get drives for this logical library using repository
   */
  protected async getDrivesForLogicalLibrary(): Promise<any[]> {
    try {
      // Use repository to get drives for this logical library, pass hwType for filtering
      const drives = await this.repository.getDrives(this.itemId, this.hwType);
      return drives;
    } catch (error) {
      return [];
    }
  }

  /**
   * Get logical library information using repository
   */
  protected async getLogicalLibraryInfo(): Promise<any> {
    try {
      // Use repository to get item info
      const itemInfo = await this.repository.getItemInfo(this.itemId);

      if (!itemInfo) {
        return null;
      }

      return {
        id: itemInfo.item_id,
        name: itemInfo.label,
        ...itemInfo
      };
    } catch (error) {
      return null;
    }
  }

  /**
   * Override getContent to create separate tabs
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Tab 1: Performance & Operations - Gantt diagram with legend
      const ganttTab = await this.createGanttTab();
      if (ganttTab) {
        tabs.push(ganttTab);
      }

      return tabs;
    } catch (error) {
      return [{
        title: 'Error',
        content: [{
          type: 'TextBox',
          text: `Error loading data: ${error.message}`
        } as any]
      }];
    }
  }

  /**
   * Create Tab 1: Performance & Operations with Gantt diagram and legend
   */
  private async createGanttTab(): Promise<Tab<Box> | null> {
    try {
      const ganttTab: Tab<Box> = {
        title: 'Drive Usage',
        content: []
      };

      // Add section header
      ganttTab.content.push({
        type: 'TextBox',
        text: 'Drives Operational Timeline',
        styleClass: 'h2'
      } as any);

      // Add Gantt diagram
      const ganttDiagram = await (this as any).createDriveGanttDiagram();
      if (ganttDiagram) {
        ganttTab.content.push(ganttDiagram);
      } else {
        ganttTab.content.push({
          type: 'TextBox',
          text: 'No drive utilization data available'
        } as any);
      }

      return ganttTab;
    } catch (error) {
      return null;
    }
  }
}
