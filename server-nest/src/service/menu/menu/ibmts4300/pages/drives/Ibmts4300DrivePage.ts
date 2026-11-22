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
 * IBM TS4300 Drive Page
 * Displays individual drive information with chart and Gantt diagram
 */
export class Ibmts4300DrivePage extends TapeLibraryDriveChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4300;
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
      const driveTotalsTab = await this.createDriveTotalTab("Drive Statistics", "drive_has_cartridge", Color.metric.primary);
      if (driveTotalsTab) {
        tabs.push(driveTotalsTab);
      }

      // // Tab 2: Drive Performance - has_cartridge chart
      // const performanceTab = await this.createPerformanceTab();
      // if (performanceTab) {
      //   tabs.push(performanceTab);
      // }

      // // Tab 3: Utilization Percentage - utilization_percent chart with legend
      // const utilizationTab = await this.createUtilizationTab();
      // if (utilizationTab) {
      //   tabs.push(utilizationTab);
      // }

      return tabs;

    } catch (error) {
      // console.error(`[Ibmts4300DrivePage] Error generating content:`, error);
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
      //console.error(`[Ibmts4300DrivePage] Error creating Gantt tab:`, error);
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
      //console.error(`[Ibmts4300DrivePage] Error creating ${tabTitle} tab:`, error);
      return null;
    }
  }


  /**
   * Create Tab 2: Drive Performance with has_cartridge chart
   */
  private async createPerformanceTab(): Promise<Tab<Box> | null> {
    try {
      const performanceTab: Tab<Box> = {
        title: 'Overview',
        content: []
      };

      // Add section header
      performanceTab.content.push({
        type: BOX_TYPE.TextBox,
        text: 'Drive Cartridge Status',
        styleClass: TEXT_STYLE_CLASS.h2
      } as TextBox);

      // Add has_cartridge chart
      const chart = await (this as any).createChart();
      if (chart) {
        performanceTab.content.push(chart);
      } else {
        performanceTab.content.push({
          type: BOX_TYPE.TextBox,
          text: 'No drive performance data available'
        } as TextBox);
      }

      return performanceTab;

    } catch (error) {
      //console.error(`[Ibmts4300DrivePage] Error creating performance tab:`, error);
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
      //console.error(`[Ibmts4300DrivePage] Error creating utilization tab:`, error);
      return null;
    }
  }

  /**
   * Get drive information using repository
   */
  protected async getDriveInfo(): Promise<any> {
    try {
      //console.log(`[Ibmts4300DrivePage] Loading drive info for: ${this.itemId}`);

      // Use repository to get item info
      const itemInfo = await this.repository.getItemInfo(this.itemId);

      if (!itemInfo) {
        //console.warn(`[Ibmts4300DrivePage] No drive info found for: ${this.itemId}`);
        return null;
      }

      //console.log(`[Ibmts4300DrivePage] Found drive info:`, itemInfo);

      return {
        id: itemInfo.item_id,
        location: itemInfo.label,
        driveName: itemInfo.label,
        ...itemInfo
      };

    } catch (error) {
      //console.error(`[Ibmts4300DrivePage] Error loading drive info:`, error);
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
      //console.error(`[Ibmts4300DrivePage] Error creating chart config:`, error);
      return null;
    }
  }



  /**
   * Create utilization explanation legend for TS4300
   */
  private createUtilizationLegend(): Box | null {
    try {
      const table = new Table();
      table
        .addHeader({ value: 'Drive State', property: 'state' })
        .addHeader({ value: 'Utilization %', property: 'percentage', number: true })
        .addHeader({ value: 'Description', property: 'description' });

      // TS4300 utilization mapping with colors matching Gantt chart
      const utilizationStates = [
        { state: 'unloaded', percentage: 0, description: 'No activity and not mounted', color: Color.tape.status.unloaded },
        { state: 'online', percentage: 5, description: 'Logged in and empty - minimal utilization', color: Color.tape.status.online },
        { state: 'ready', percentage: 75, description: 'No activity but mounted - ready for work', color: Color.tape.status.ready },
        { state: 'loading', percentage: 90, description: 'Loading operations - high activity', color: Color.tape.status.loading },
        { state: 'unloading', percentage: 90, description: 'Unloading operations - high activity', color: Color.tape.status.unloading },
        { state: 'cleaning', percentage: 60, description: 'Cleaning activity - moderate utilization', color: Color.tape.status.cleaning },
        { state: 'locating', percentage: 85, description: 'Positioning operations - high activity', color: Color.tape.status.locating },
        { state: 'rewinding', percentage: 85, description: 'Positioning operations - high activity', color: Color.tape.status.rewinding },
        { state: 'reading', percentage: 100, description: 'Data transfer - maximum utilization', color: Color.tape.status.reading },
        { state: 'writing', percentage: 100, description: 'Data transfer - maximum utilization', color: Color.tape.status.writing },
        { state: 'erasing', percentage: 95, description: 'Media management - very high activity', color: Color.tape.status.erasing },
        { state: 'formatting', percentage: 95, description: 'Media management - very high activity', color: Color.tape.status.formatting },
        { state: 'calibrating', percentage: 70, description: 'Maintenance operations - moderate-high', color: Color.tape.status.calibrating },
        { state: 'updating', percentage: 70, description: 'Maintenance operations - moderate-high', color: Color.tape.status.updating }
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
      //console.error(`[Ibmts4300DrivePage] Error creating utilization legend:`, error);
      return null;
    }
  }
}