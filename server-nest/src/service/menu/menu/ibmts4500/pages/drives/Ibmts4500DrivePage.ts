import { TapeLibraryDriveChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDriveChartGanttPage';
import { Request } from 'express';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TabFactory, MPDefault } from '../../../TabFactory';
import { ClassKey } from '@const/class.constants';
import { Color } from '@const/color.constants';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { DriveGanttTable } from '@xormon/service/menu/menu/DriveGanttTable';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';

/**
 * IBM TS4500 Drive Page
 * Displays individual drive information with chart and Gantt diagram
 */
export class Ibmts4500DrivePage extends TapeLibraryDriveChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
  }

  /**
   * Override getContent to create 3 separate tabs with different content
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Tab 1: Performance & Operations - Gantt diagram with legend
      const ganttTab = await this.createGanttTab();
      if (ganttTab) {
        tabs.push(ganttTab);
      }

      // Tab 2: Drive Totals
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

      // Tab 5: Total Compressed Write - compressed write with 1h data
      const totalCompressedWriteTab = await this.createTotalTab("Total Compressed Write", "compressed_data_write_max", Color.metric.primary);
      if (totalCompressedWriteTab) {
        tabs.push(totalCompressedWriteTab);
      }

      // Tab 6: Total Compression Ratio - compression ratio with 1h data
      const totalCompressionRatioTab = await this.createTotalTab("Total Compression Ratio", "compression_ratio_max", Color.metric.primary);
      if (totalCompressionRatioTab) {
        tabs.push(totalCompressionRatioTab);
      }

      // Tab 7: Total Mounts - mount operations with 1h data
      const totalMountsTab = await this.createTotalTab("Total Mounts", "mounts_max", Color.metric.primary);
      if (totalMountsTab) {
        tabs.push(totalMountsTab);
      }

      // Tab 8: Total Cleans - cleaning operations with 1h data
      const totalCleansTab = await this.createTotalTab("Total Cleans", "cleans_max", Color.metric.primary);
      if (totalCleansTab) {
        tabs.push(totalCleansTab);
      }

      // Tab 9: Total Read Errors - read errors with 1h data
      const totalReadErrorsTab = await this.createTotalTab("Total Read Errors", "read_error_max", Color.metric.primary);
      if (totalReadErrorsTab) {
        tabs.push(totalReadErrorsTab);
      }

      // Tab 10: Total Write Errors - write errors with 1h data
      const totalWriteErrorsTab = await this.createTotalTab("Total Write Errors", "write_error_max", Color.metric.primary);
      if (totalWriteErrorsTab) {
        tabs.push(totalWriteErrorsTab);
      }

      // Tab 11: Total Uncorrected Errors - uncorrected errors with 1h data
      const totalUncorrectedErrorsTab = await this.createTotalTab("Total Uncorrected Errors", "uncorected_error_max", Color.metric.primary);
      if (totalUncorrectedErrorsTab) {
        tabs.push(totalUncorrectedErrorsTab);
      }

      return tabs;

    } catch (error) {
      //console.error(`[Ibmts4500DrivePage] Error generating content:`, error);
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

      // Legend is now integrated into the Gantt diagram via Help system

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
      //console.error(`[Ibmts4500DrivePage] Error creating Gantt tab:`, error);
      return null;
    }
  }


  /**
   * Create Tab 3: Utilization Percentage with utilization_percent chart and legend
   */
  private async createUtilizationTab(): Promise<Tab<Box> | null> {
    try {
      const utilizationTab: Tab<Box> = {
        title: 'Utilization Percentage',
        content: []
      };

      // Add section header
      utilizationTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Drive Utilization Analysis',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Create TabFactory for utilization chart
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        this.hwType as any,
        'drive',
        [this.itemId]
      );

      // Add utilization percentage chart
      tabFactory.addTab('Drive Utilization Percentage',
        {
          metric: 'utilization_percent',
          color: Color.metric.secondary,
          default: MPDefault.LINE
        },
        { label: 'Drive Utilization Percentage Over Time' }
      );

      const tabs = tabFactory.getTabs();
      if (tabs.length > 0) {
        utilizationTab.content.push(...tabs[0].content);
      }

      // Add utilization explanation legend
      const utilizationLegend = this.createUtilizationLegend();
      if (utilizationLegend) {
        utilizationTab.content.push(utilizationLegend);
      }

      return utilizationTab;

    } catch (error) {
      //console.error(`[Ibmts4500DrivePage] Error creating utilization tab:`, error);
      return null;
    }
  }

  /**
   * Get drive information using repository
   */
  protected async getDriveInfo(): Promise<any> {
    try {
      //console.log(`[Ibmts4500DrivePage] Loading drive info for: ${this.itemId}`);

      // Use repository to get item info
      const itemInfo = await this.repository.getItemInfo(this.itemId);

      if (!itemInfo) {
        //console.warn(`[Ibmts4500DrivePage] No drive info found for: ${this.itemId}`);
        return null;
      }

      //console.log(`[Ibmts4500DrivePage] Found drive info:`, itemInfo);

      return {
        id: itemInfo.item_id,
        location: itemInfo.label,
        driveName: itemInfo.label,
        ...itemInfo
      };

    } catch (error) {
      //console.error(`[Ibmts4500DrivePage] Error loading drive info:`, error);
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
      //console.error(`[Ibmts4500DrivePage] Error creating chart config:`, error);
      return null;
    }
  }




  /**
   * Create Drive Totals tab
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
        { label: tabTitle }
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
        { label: tabTitle }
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
   * Create utilization explanation legend for TS4500
   */
  private createUtilizationLegend(): Box | null {
    try {
      const table = new Table();
      table
        .addHeader({ value: 'Drive State', property: 'state', trim: true })
        .addHeader({ value: 'Utilization %', property: 'percentage', number: true, trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      // TS4500 utilization mapping with colors matching Gantt chart
      const utilizationStates = [
        { state: 'null', percentage: 0, description: 'Drive is not online', color: Color.tape.status.null },
        { state: 'empty', percentage: 0, description: 'No cartridge present', color: Color.tape.status.empty },
        { state: 'loading', percentage: 90, description: 'Cartridge loading and optimizing - high activity', color: Color.tape.status.loading },
        { state: 'ready', percentage: 70, description: 'Cartridge loaded and ready - medium utilization', color: Color.tape.status.ready },
        { state: 'unloading', percentage: 80, description: 'Cartridge unloading - high activity', color: Color.tape.status.unloading },
        { state: 'unloaded', percentage: 10, description: 'Cartridge ejected but still present - minimal', color: Color.tape.status.ejected }
      ];

      utilizationStates.forEach(state => {
        table.addRow([
          { order: 0, value: state.state },
          { order: 1, value: state.percentage },
          { order: 2, value: state.description }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      //  console.error(`[Ibmts4500DrivePage] Error creating utilization legend:`, error);
      return null;
    }
  }
}