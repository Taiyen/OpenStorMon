import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TapeLibraryDrivesChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDrivesChartGanttPage';
import { Request } from 'express';
import { Tab, Box } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { TabFactory, MPDefault } from '@xormon/service/menu/menu/TabFactory';
import { ClassKey } from '@const/class.constants';
import { Color } from '@const/color.constants';
import { DriveGanttTable } from '@xormon/service/menu/menu/DriveGanttTable';

/**
 * IBM TS4500 Drives Utilization Page
 * Displays drives utilization with chart and Gantt diagram for a specific logical library
 */
export class Ibmts4500DrivesutilizationPage extends TapeLibraryDrivesChartGanttPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.IBMTS4500;
  }

  /**
   * Get drives for this logical library using repository
   */
  protected async getDrivesForLogicalLibrary(): Promise<any[]> {
    try {
      //console.log(`[Ibmts4500DrivesutilizationPage] Loading drives for logical library: ${this.itemId}`);

      // Use repository to get drives for this logical library, pass hwType for filtering
      const drives = await this.repository.getDrives(this.itemId, this.hwType);

      //console.log(`[Ibmts4500DrivesutilizationPage] Found ${drives.length} drives from repository:`, drives);

      return drives;

    } catch (error) {
      //console.error(`[Ibmts4500DrivesutilizationPage] Error loading drives:`, error);
      return [];
    }
  }

  /**
   * Get logical library information using repository
   */
  protected async getLogicalLibraryInfo(): Promise<any> {
    try {
      //console.log(`[Ibmts4500DrivesutilizationPage] Loading logical library info for: ${this.itemId}`);

      // Use repository to get item info
      const itemInfo = await this.repository.getItemInfo(this.itemId);

      if (!itemInfo) {
        //console.warn(`[Ibmts4500DrivesutilizationPage] No logical library info found for: ${this.itemId}`);
        return null;
      }

      //console.log(`[Ibmts4500DrivesutilizationPage] Found logical library info:`, itemInfo);

      return {
        id: itemInfo.item_id,
        name: itemInfo.label,
        ...itemInfo
      };

    } catch (error) {
      //console.error(`[Ibmts4500DrivesutilizationPage] Error loading logical library info:`, error);
      return null;
    }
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

      // Tab 2: Drive Performance - has_cartridge chart
      // const performanceTab = await this.createPerformanceTab();
      // if (performanceTab) {
      //   tabs.push(performanceTab);
      // }

      // // Tab 3: Utilization Percentage - utilization_percent chart with legend
      // const utilizationTab = await this.createUtilizationPercentageTab();
      // if (utilizationTab) {
      //   tabs.push(utilizationTab);
      // }

      return tabs;

    } catch (error) {
      //console.error(`[Ibmts4500DrivesutilizationPage] Error generating content:`, error);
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
        title: 'Drive usage',
        content: []
      };

      // Add section header
      ganttTab.content.push({
        type: 'TextBox',
        text: 'Drives Operational Timeline',
        styleClass: 'h2'
      } as any);

      // Legend is now integrated into the Gantt diagram via Help system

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
      //console.error(`[Ibmts4500DrivesutilizationPage] Error creating Gantt tab:`, error);
      return null;
    }
  }

  /**
   * Create Tab 2: Drive Performance with has_cartridge chart
   */
  private async createPerformanceTab(): Promise<Tab<Box> | null> {
    try {
      const performanceTab: Tab<Box> = {
        title: 'Summary',
        content: []
      };

      // Add section header
      performanceTab.content.push({
        type: 'TextBox',
        text: 'Drives Cartridge Status',
        styleClass: 'h2'
      } as any);

      // Add has_cartridge chart
      const chart = await (this as any).createChart();
      if (chart) {
        performanceTab.content.push(chart);
      } else {
        performanceTab.content.push({
          type: 'TextBox',
          text: 'No drive performance data available'
        } as any);
      }

      return performanceTab;

    } catch (error) {
      //console.error(`[Ibmts4500DrivesutilizationPage] Error creating performance tab:`, error);
      return null;
    }
  }

  /**
   * Create Tab 3: Utilization Percentage with utilization_percent chart and legend
   */
  private async createUtilizationPercentageTab(): Promise<Tab<Box> | null> {
    try {
      //console.log(`[Ibmts4500DrivesutilizationPage] createUtilizationPercentageTab called for itemId: ${this.itemId}`);

      const utilizationTab: Tab<Box> = {
        title: 'Utilization Percentage',
        content: []
      };

      // Add section header
      utilizationTab.content.push({
        type: 'TextBox',
        text: 'Drives Utilization Analysis',
        styleClass: 'h2'
      } as any);

      // Load utilization data (optional - tab will be created anyway for the legend)
      const utilizationData = await this.repository.getDriveUtilization(this.itemId);
      //        console.log(`[Ibmts4500DrivesutilizationPage] getDriveUtilization result:`, utilizationData);

      // Always create tab with at least the legend, even if no utilization data
      //console.log(`[Ibmts4500DrivesutilizationPage] Creating tab with legend (data availability: ${!!utilizationData})`);

      // Check if we have any drives
      const drives = await this.getDrivesForLogicalLibrary();
      //   console.log(`[Ibmts4500DrivesutilizationPage] Found ${drives.length} drives for charts`);

      // if (drives.length === 0) {
      //   //console.warn(`[Ibmts4500DrivesutilizationPage] No drives found - creating tab with legend only`);
      // }

      // Add utilization percentage chart (only if we have drives)
      if (drives.length > 0) {
        //console.log(`[Ibmts4500DrivesutilizationPage] Creating utilization chart...`);
        const utilizationChart = await this.createUtilizationChart();
        if (utilizationChart) {
          //console.log(`[Ibmts4500DrivesutilizationPage] Chart created successfully, adding to content`);
          utilizationTab.content.push(utilizationChart);
        } else {
          //console.warn(`[Ibmts4500DrivesutilizationPage] Chart creation returned null`);
        }
      } else {
        //console.log(`[Ibmts4500DrivesutilizationPage] Skipping chart creation - no drives available`);
      }

      // Add utilization explanation legend (always)
      //console.log(`[Ibmts4500DrivesutilizationPage] Creating utilization legend...`);
      const utilizationLegend = this.createUtilizationLegend();

      if (utilizationLegend !== null && utilizationLegend !== undefined) {
        // console.log(`[Ibmts4500DrivesutilizationPage] Adding legend to content`);
        utilizationTab.content.push(utilizationLegend);
      } else {
        // console.error(`[Ibmts4500DrivesutilizationPage] Utilization legend is null or undefined`);
      }

      // console.log(`[Ibmts4500DrivesutilizationPage] Tab content has ${utilizationTab.content.length} items`);

      return utilizationTab;

    } catch (error) {
      // console.error(`[Ibmts4500DrivesutilizationPage] Error creating utilization percentage tab:`, error);
      return null;
    }
  }

  /**
 * Create utilization percentage chart using drive_operation metric
 */
  private async createUtilizationChart(): Promise<Box | null> {
    try {
      //console.log(`[Ibmts4500DrivesutilizationPage] Getting drives for logical library...`);
      const drives = await this.getDrivesForLogicalLibrary();
      //console.log(`[Ibmts4500DrivesutilizationPage] Found ${drives.length} drives for chart`);

      if (drives.length === 0) {
        //console.log(`[Ibmts4500DrivesutilizationPage] No drives available for chart`);
        return null;
      }

      const driveIds = drives.map(drive => drive.driveId);
      //console.log(`[Ibmts4500DrivesutilizationPage] Drive IDs for TabFactory:`, driveIds);

      // Use TabFactory with proper aggregation support for drive utilization
      const tabFactory = new TabFactory(
        ClassKey.TAPE,
        HwTypeKey.IBMTS4500,
        'drive',
        driveIds
      );

      // Add aggregated line chart for drive utilization percentage
      tabFactory.addTab('Drive Utilization',
        {
          metric: 'utilization_percent',
          color: Color.metric.secondary,
          //default: MPDefault.LINE_AGGR  // Uses aggregate: METRIC_AGGREGATE.items
        },
        { label: 'Drive Utilization Percentage Over Time', setAggregated: true }  // setAggregated = true
      );

      const tabs = tabFactory.getTabs();
      if (tabs.length === 0) {
        return null;
      }

      // Return the chart box from the first tab
      return tabs[0].content[0];

    } catch (error) {
      //console.error(`[Ibmts4500DrivesutilizationPage] Error creating utilization chart:`, error);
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
      //console.error(`[Ibmts4500DrivesutilizationPage] Error creating utilization legend:`, error);
      return null;
    }
  }


}