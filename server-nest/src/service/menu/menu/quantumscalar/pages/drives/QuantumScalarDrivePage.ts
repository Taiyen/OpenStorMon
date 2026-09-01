import { TapeLibraryDriveChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDriveChartGanttPage';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { Color } from '@const/color.constants';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';

/**
 * Quantum Scalar Drive Page
 * Displays individual drive information with chart and Gantt diagram
 * Similar to TS4500 implementation with Drive Usage and Drive Statistics tabs
 */
export class QuantumScalarDrivePage extends TapeLibraryDriveChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.QUANTUMSCALAR;
  }

  /**
   * Override getContent to create 2 tabs: Drive Usage and Drive Statistics
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Tab 1: Drive Usage - Gantt diagram with legend
      const ganttTab = await this.createGanttTab();
      if (ganttTab) {
        tabs.push(ganttTab);
      }

      // Tab 2: Drive Statistics - Drive performance metrics
      const driveTotalsTab = await this.createTotalTab("Drive Statistics", "drive_has_cartridge", Color.metric.primary);
      if (driveTotalsTab) {
        tabs.push(driveTotalsTab);
      }

      // Tab 3: Total Write - write throughput with 1h data
      const totalWriteTab = await this.createTotalTab("Total Write", "write_max", Color.metric.primary);
      if (totalWriteTab) {
        tabs.push(totalWriteTab);
      }

      // Tab 2: Total Read - read throughput with 1h data
      const totalReadTab = await this.createTotalTab("Total Read", "read_max", Color.metric.primary);
      if (totalReadTab) {
        tabs.push(totalReadTab);
      }


      // Tab 4: Total Data Rate - combined read + write with 1h data
      const totalDataRateTab = await this.createTotalTab("Total Data", "data_rate_max", Color.metric.primary);
      if (totalDataRateTab) {
        tabs.push(totalDataRateTab);
      }

      // Tab 7: Total Mounts - mount operations with 1h data
      const totalMountsTab = await this.createTotalTab("Total Mounts", "mounts_max", Color.metric.primary);
      if (totalMountsTab) {
        tabs.push(totalMountsTab);
      }

      return tabs;

    } catch (error) {
      //console.error(`[QuantumScalarDrivePage] Error generating content:`, error);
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
   * Create Tab 1: Drive Usage with Gantt diagram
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
      //console.error(`[QuantumScalarDrivePage] Error creating Gantt tab:`, error);
      return null;
    }
  }

  /**
 * Create Total tab with specific metric using 1h data
 */
  private async createTotalTab(tabTitle: string, metric: string, color: string): Promise<Tab<Box> | null> {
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

      // Create TabFactory for the specific metric with 1h data
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.hwType as any,
        'drive',
        [this.itemId]
      );

      // Add metric with 1h interval
      tabFactory.addTabWithInterval(tabTitle,
        {
          metric: metric,
          color: color,
          default: MPDefault.LINE
        },
        60, // Use 1h data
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
      //console.error(`[Ibmts4500DrivePage] Error creating ${tabTitle} tab:`, error);
      return null;
    }
  }
  /**
   * Get drive information using repository
   */
  protected async getDriveInfo(): Promise<any> {
    try {
      // Use repository to get item info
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
      //console.error(`[QuantumScalarDrivePage] Error loading drive info:`, error);
      return null;
    }
  }

  /**
   * Get chart configuration for drive cartridge status using TabFactory
   */
  protected getChartConfig(): any {
    try {
      // Create TabFactory for drive subsystem
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.hwType as any,
        'drive',
        [this.itemId]
      );

      // Add cartridge status tab
      tabFactory.addTab('Cartridge Status', [
        {
          metric: 'drive_has_cartridge',
          color: Color.metric.primary,
          default: MPDefault.LINE
        }
      ]);

      // Get the first tab (we only added one)
      const tabs = tabFactory.getTabs();
      if (tabs.length === 0) {
        return null;
      }

      const firstTab = tabs[0];
      const firstBox = firstTab.content[0];

      // Return the FourGraphBox directly
      return firstBox;
    } catch (error) {
      //console.error(`[QuantumScalarDrivePage] Error creating chart config:`, error);
      return null;
    }
  }
}