import { TapeLibraryDriveChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDriveChartGanttPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { DriveGanttTable } from '@xormon/service/menu/menu/DriveGanttTable';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';

/**
 * IBM TS3500 Drive Page
 * Displays individual drive information with chart and Gantt diagram
 */
export class Ibmts3500DrivePage extends TapeLibraryDriveChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS3500;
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

      // Tab 2: Drive Statistics
      const driveTotalsTab = await this.createDriveTotalTab("Drive Statistics", "drive_has_cartridge", Color.metric.primary);
      if (driveTotalsTab) {
        tabs.push(driveTotalsTab);
      }

      return tabs;
    } catch (error) {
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
        type: BOX_TYPE.TextBox,
        text: 'Drive Operational Timeline',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Add Gantt diagram
      const ganttDiagram = await (this as any).createDriveGanttDiagram();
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
      return null;
    }
  }

  /**
   * Create Drive Statistics tab
   */
  private async createDriveTotalTab(tabTitle: string, metric: string, color: string): Promise<Tab<Box> | null> {
    try {
      const totalTab: Tab<Box> = {
        title: tabTitle,
        content: []
      };

      // Add section header
      totalTab.content.push({
        type: BOX_TYPE.TextBox,
        text: `Drive ${tabTitle}`,
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Create TabFactory
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.hwType as any,
        'drive',
        [this.itemId]
      );

      tabFactory.addTab(tabTitle,
        {
          metric: metric,
          color: color,
          default: MPDefault.LINE
        },
        tabTitle, undefined, false
      );

      const tabs = tabFactory.getTabs();
      if (tabs.length > 0) {
        totalTab.content.push(...tabs[0].content);
      } else {
        totalTab.content.push({
          type: BOX_TYPE.TextBox,
          text: `No ${tabTitle.toLowerCase()} data available`
        } as TextBox);
      }

      return totalTab;
    } catch (error) {
      return null;
    }
  }

  /**
   * Get drive information using repository
   */
  protected async getDriveInfo(): Promise<any> {
    try {
      const itemInfo = await this.repository.getItemInfo(this.itemId);

      if (!itemInfo) {
        return null;
      }

      return {
        id: itemInfo.item_id,
        location: itemInfo.label,
        driveName: itemInfo.label,
        ...itemInfo
      };
    } catch (error) {
      return null;
    }
  }

  /**
   * Get chart configuration for drive cartridge status using TabFactory
   */
  protected getChartConfig(): any {
    try {
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.hwType as any,
        'drive',
        [this.itemId]
      );

      tabFactory.addTab('Cartridge Status', [
        {
          metric: 'drive_has_cartridge',
          color: Color.metric.primary,
          default: MPDefault.LINE
        }
      ]);

      const tabs = tabFactory.getTabs();
      if (tabs.length === 0) {
        return null;
      }

      const firstTab = tabs[0];
      const firstBox = firstTab.content[0];

      return firstBox;
    } catch (error) {
      return null;
    }
  }
}
