import { TapeLibraryDriveChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDriveChartGanttPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';

/**
 * IBM TS2900 Drive Page
 * Individual drive details and performance metrics
 */
export class Ibmts2900DrivePage extends TapeLibraryDriveChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS2900;
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Tab 1: Performance & Operations - Gantt diagram
      const ganttTab = await this.createGanttTab();
      if (ganttTab) {
        tabs.push(ganttTab);
      }

      // Tab 2: Drive Totals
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

  private async createGanttTab(): Promise<Tab<Box> | null> {
    try {
      const ganttTab: Tab<Box> = {
        title: 'Drive Usage',
        content: []
      };

      ganttTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Drive Operational Timeline',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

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

  private async createDriveTotalTab(tabTitle: string, metric: string, color: string): Promise<Tab<Box> | null> {
    try {
      const totalTab: Tab<Box> = {
        title: tabTitle,
        content: []
      };

      totalTab.content.push({
        type: BOX_TYPE.TextBox,
        text: `Drive ${tabTitle}`,
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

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

      return tabs[0].content[0];
    } catch (error) {
      return null;
    }
  }
}
