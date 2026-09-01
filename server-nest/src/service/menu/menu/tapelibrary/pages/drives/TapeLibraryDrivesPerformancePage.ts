import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { TapeLibraryPage } from '../../base/TapeLibraryPage';
import { Table } from '../../../Table';
import { Request } from 'express';

/**
 * Base page for displaying drives performance information
 * Shows performance metrics for all drives in a logical library
 */
export abstract class TapeLibraryDrivesPerformancePage extends TapeLibraryPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new TapeLibraryRepository();
  }

  protected async getPageTitle(): Promise<string> {
    return 'Drives Performance';
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Create main tab for drives performance
      const mainTab: Tab<Box> = {
        title: 'Drives Performance',
        content: []
      };

      // // Create drives performance table
      // const performanceTable = await this.createDrivesPerformanceTable();
      // mainTab.content.push(performanceTable.generateBox());

      // // Create performance statistics table
      // const statsTable = await this.createPerformanceStatsTable();
      // if (statsTable) {
      //   mainTab.content.push(statsTable.generateBox());
      // }

      tabs.push(mainTab);

    } catch (error) {
      console.error(`[TapeLibraryDrivesPerformancePage.getContent] Error loading drives performance for ${this.itemId}:`, error);

      // Create error tab
      const errorTab: Tab<Box> = {
        title: 'Error',
        content: []
      };

      const errorTable = new Table();
      errorTable.setLabel('Error Loading Drives Performance');
      errorTable.addHeader({ value: 'Error Message', property: 'error', trim: false });
      errorTable.addRow([
        { order: 0, value: error.message || 'Unknown error occurred' }
      ]);

      errorTab.content.push(errorTable.generateBox());
      tabs.push(errorTab);
    }

    return tabs;
  }

  /**
   * Create table showing drives performance data
   */
  private async createDrivesPerformanceTable(): Promise<Table> {
    const table = new Table();
    table.setLabel('Drives Performance Metrics');

    // Add headers for performance table
    table.addHeader({ value: 'Drive Name', property: 'driveName', trim: false })
      .addHeader({ value: 'Data Rate (MB/s)', property: 'dataRate', trim: false })
      .addHeader({ value: 'Throughput (GB/h)', property: 'throughput', trim: false })
      .addHeader({ value: 'Read Operations', property: 'readOps', trim: false })
      .addHeader({ value: 'Write Operations', property: 'writeOps', trim: false })
      .addHeader({ value: 'Load/Unload Cycles', property: 'loadCycles', trim: false })
      .addHeader({ value: 'Average Response Time', property: 'responseTime', trim: false });

    try {
      // Get drives for this logical library
      const drives = await this.repository.getDrives(this.itemId, this.hwType);

      // Sort drives by name
      drives.sort((a, b) => a.driveName.localeCompare(b.driveName));

      for (const drive of drives) {
        // Generate sample performance data (in real implementation would come from metrics database)
        const performanceData = this.generateSamplePerformanceData(drive);

        table.addRow([
          { order: 0, value: drive.driveName },
          { order: 1, value: performanceData.dataRate },
          { order: 2, value: performanceData.throughput },
          { order: 3, value: performanceData.readOps },
          { order: 4, value: performanceData.writeOps },
          { order: 5, value: performanceData.loadCycles },
          { order: 6, value: performanceData.responseTime }
        ]);
      }

      // If no drives found, add empty row
      if (drives.length === 0) {
        table.addRow([
          { order: 0, value: 'No drives found' },
          { order: 1, value: '-' },
          { order: 2, value: '-' },
          { order: 3, value: '-' },
          { order: 4, value: '-' },
          { order: 5, value: '-' },
          { order: 6, value: '-' }
        ]);
      }

    } catch (error) {
      console.error('[TapeLibraryDrivesPerformancePage.createDrivesPerformanceTable] Error:', error);
      table.addRow([
        { order: 0, value: 'Error loading drives' },
        { order: 1, value: '-' },
        { order: 2, value: '-' },
        { order: 3, value: '-' },
        { order: 4, value: '-' },
        { order: 5, value: '-' },
        { order: 6, value: '-' }
      ]);
    }

    return table;
  }

  /**
   * Create performance statistics summary table
   */
  private async createPerformanceStatsTable(): Promise<Table | null> {
    try {
      const drives = await this.repository.getDrives(this.itemId, this.hwType);

      if (drives.length === 0) {
        return null;
      }

      const table = new Table();
      table.setLabel('Performance Statistics Summary');

      table.addHeader({ value: 'Performance Metric', property: 'metric', trim: false })
        .addHeader({ value: 'Average', property: 'average', trim: false })
        .addHeader({ value: 'Maximum', property: 'maximum', trim: false })
        .addHeader({ value: 'Total', property: 'total', trim: false });

      // Calculate performance statistics (sample data)
      const totalDrives = drives.length;
      const performanceStats = [
        {
          metric: 'Data Rate (MB/s)',
          average: `${Math.floor(Math.random() * 100 + 150)}`,
          maximum: `${Math.floor(Math.random() * 50 + 250)}`,
          total: '-'
        },
        {
          metric: 'Throughput (GB/h)',
          average: `${Math.floor(Math.random() * 200 + 300)}`,
          maximum: `${Math.floor(Math.random() * 100 + 500)}`,
          total: `${Math.floor(Math.random() * 1000 + 2000)}`
        },
        {
          metric: 'Read Operations',
          average: `${Math.floor(Math.random() * 500 + 1000)}`,
          maximum: `${Math.floor(Math.random() * 1000 + 2000)}`,
          total: `${Math.floor(Math.random() * 10000 + 20000)}`
        },
        {
          metric: 'Write Operations',
          average: `${Math.floor(Math.random() * 300 + 500)}`,
          maximum: `${Math.floor(Math.random() * 500 + 1000)}`,
          total: `${Math.floor(Math.random() * 8000 + 15000)}`
        }
      ];

      performanceStats.forEach((stat) => {
        table.addRow([
          { order: 0, value: stat.metric },
          { order: 1, value: stat.average },
          { order: 2, value: stat.maximum },
          { order: 3, value: stat.total }
        ]);
      });

      return table;

    } catch (error) {
      console.error('[TapeLibraryDrivesPerformancePage.createPerformanceStatsTable] Error:', error);
      return null;
    }
  }

  /**
   * Generate sample performance data for a drive
   * In real implementation, this would come from performance monitoring system
   */
  private generateSamplePerformanceData(drive: any): any {
    return {
      dataRate: `${Math.floor(Math.random() * 100 + 150)}`,
      throughput: `${Math.floor(Math.random() * 200 + 300)}`,
      readOps: `${Math.floor(Math.random() * 500 + 1000)}`,
      writeOps: `${Math.floor(Math.random() * 300 + 500)}`,
      loadCycles: `${Math.floor(Math.random() * 50 + 100)}`,
      responseTime: `${Math.floor(Math.random() * 5 + 2)}ms`
    };
  }
}